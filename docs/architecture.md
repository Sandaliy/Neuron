# Architecture

Written as the parts are built.

## The data model

Sixteen tables. Seven hold authentication and registration state, seven are user-owned collection
tables, and two hold shared note types and rate-limit counters.

### A note is not a card

This is the decision everything else follows from.

A **note** is the fact: a word with its article, plural, translation, example. A **card** is one direction
of asking about that note, and each direction has its own schedule.

`die Sorgfalt` produces up to four cards: recognising it when read, recalling it from the translation,
producing it from nothing, and hearing it. Recognising a word and producing it are different skills that
grow at different rates. Putting them on one schedule gets both wrong: the easy direction is asked too
often and the hard one not often enough.

The cost is that one imported list of 5000 words can become 15000 cards. That is why directions open one
at a time rather than all at once, which is what the `ladder` setting on a deck describes. Later rungs open
from demonstrated FSRS stability; see "Progressive directions" in `algorithm.md` and below.

### Folders and decks share one hierarchy

The `decks` table has an immutable `kind`: `folder` or `deck`. Folders contain folders and decks;
decks are leaves and own notes and cards. Root accepts either kind. Repositories and sync reject deck
parents, folder-owned notes, deleted dependency chains and cycles. Database triggers enforce parent
and ownership kinds as a second barrier. Existing IDs and the ancestor `path` representation remain.
Moves update descendant paths, including tombstones, under the user's revision lock.

Folder settings are inherited defaults for descendant decks, including the existing language, level
and scheduling defaults. They do not make the folder itself a study set. Deck settings override the
nearest inherited value; there is no second hierarchy or settings inheritance mechanism.

### Deck languages

Every new Deck is created with a target language and a translation language (`targetLanguage` and
`nativeLanguage` in Deck settings). Listening, grammar fields, the card-generation prompt and later
additional translations on a Note depend on them, and none has a sensible default.

- A new Deck stores both as its own settings rather than inheriting them. The words in a Deck are in
  one language whatever Folder it sits in, so moving it or changing a Folder default later does not
  change them. The destination Folder's resolved languages prefill the choice; at the root, or in a
  Folder without them, the choices start empty and Create waits for both.
- The create dialog and `deckLanguagesSchema` require both on every path: online `POST /decks` sends
  them in `settings`, and the device-saved command sends them in its optional `settings` field (see
  `offline-collection.md`). The server refuses a Deck with one language and not the other.
- A request with no language at all is what an app installed before this rule sends, online or from
  its saved offline work. It is still accepted and makes a Deck without languages, so nothing queued
  on such a device is lost. `POST /sync` and settings edits are unchanged.
- Existing Decks were not migrated. A Deck that resolves both languages through its Folders keeps
  inheriting them. One that resolves neither or one shows a line on its screen with Set languages,
  which stores both as its own. Nothing is guessed, and Study, Practice and Import continue without
  them. Deck settings do not offer "not set" for a language a Deck owns with nothing to inherit.
- Import and the prompt read the resolved languages through `settingsFor`, as before.
- Tags & Sources uses the resolved target language for tag counts and the matching Note list.
  `GET /notes/categories` and `GET /notes` accept `tagLanguage`, including `unset` for a Deck
  without a configured language in its ancestry. Omitting it preserves unscoped reads for older clients.
  The server resolves the language along live parent links under RLS. The downloaded collection
  does the same from its Deck rows. Note tags remain exact strings on Notes and require no migration.

Migration 0012 classifies nodes with children as folders and leaves as decks. A legacy mixed node
keeps its ID, name and children as a folder; its own notes and cards move into a deterministic,
same-named child deck. A numeric suffix resolves a sibling-name collision if necessary. No note,
card, review or schedule is replaced. Deleted mixed nodes retain their deletion state; historical
operations are not inferred. Materialized paths are rebuilt from parent links, and changed entities
receive the user's next revision so existing clients can pull the transition.

### The review log is append only

Every answer is a row in `reviews`. Nothing ever updates or deletes one.

The state of a card is a **projection** of that log. Given the rows, `replay` in `packages/core` rebuilds
the stability, the difficulty, the state and the due date exactly. The card row is a cache of the answer,
kept because reading it is cheaper than recomputing it.

Three things follow:

**Syncing two devices stops being a conflict problem.** Answering the same card on a phone with no
network and then on a laptop produces two log entries, not two competing versions of one row. They merge
by being put in order.

**The algorithm can change retroactively.** FSRS-7 arriving means replaying the history, not losing it.

**The statistics are measured rather than accumulated.** Real retention and real answer times come from
the log, not from counters that drift.

None of that survives the log being editable, so it is not editable:

- the application role has `SELECT` and `INSERT` on `reviews`, and nothing else
- a trigger refuses `UPDATE` and `DELETE` for everyone, the database owner included

The two are separate on purpose. A privilege stops applying the moment a connection uses a different
role, and a trigger stops applying to nobody.

There is exactly one legitimate delete: erasing an account has to erase the log with it. That case
announces itself by setting `app.erasing_account` for the transaction, and the trigger lets it through.
Without the escape hatch the cascade from removing a user would hit the trigger and make deleting an
account impossible, which is a worse failure than the one being prevented.

### The round trip is proven, not assumed

Stability and difficulty are `double precision`, not `numeric`. The scheduler works in IEEE 754 doubles
throughout, and a decimal column would round on the way in and out. Two devices replaying the same log
would then disagree in the last digits, drift apart over months, and show different due dates for the
same card. That failure is silent for a long time, so it is tested loudly:

- the seed generates a review history first and derives every card state by replaying it, so it never
  writes a number it invented
- a test reads the log back out of the database, replays it, and asserts the card row matches exactly,
  including the due date and the full precision of stability
- it runs over 25 seeded cards and again over a card answered eight times through the repository layer

### Triage is a classification, not an answer

Migration 0018 adds `notes.triage`: null, `unsure` or `new`. Known needs no mark, because it is the
existing `known` status with its existing meaning. A triage decision writes the Note's status and mark,
one revision per batch, and nothing else: no Review, no Card row, no due date. Unsure and New keep the
Note `active`, so Study admits its Cards exactly as before. The mark is recorded for the wave admission
that follows in Phase 9.

Triage applies only to live Notes that are Studying or Known and whose Cards are all still new. A Note
with an answered Card, a Set aside or Draft Note, and a deleted one are skipped and reported back as
`studied`, `set_aside` or `missing`. The check runs under the account write lock that answers also take,
so a decision made offline cannot take a word that another device has started studying out of Study.
Restart learning returns Cards to new, which makes the Note eligible again; its Reviews stay.

`GET /notes/triage?deckId=` answers every eligible Note under a Folder or Deck in one response, in id
order (the order of the imported file), each with a precomputed face. `POST /notes/triage` takes up to
500 absolute decisions; sending the same ones again writes nothing and takes no revision.

## Two barriers around user data

### One, in the code

`createRepositories(db, userId)` is the only way in. No exported function takes a bare database handle,
and no repository method takes a user id. The user is supplied once and every statement afterwards
carries it. A query that forgot whose data it was reading is not something a reviewer has to catch,
because it is not something anyone can write.

Every statement runs inside a transaction that begins with

```sql
select set_config('app.user_id', $1, true)
```

as a bound parameter, not string interpolation into `SET LOCAL`, which takes no parameters. The third
argument makes the setting local to the transaction, so a pooled connection cannot carry one user's
identity into the next request.

### Two, in the database

Row level security is enabled and forced on `decks`, `notes`, `cards`, `reviews`, `study_presets`,
`import_batches`, `sync_conflicts` and `sync_receipts`. The policy is the same on each:

```sql
using       (user_id = current_setting('app.user_id', true))
with check  (user_id = current_setting('app.user_id', true))
```

`current_setting` with the second argument returns null instead of raising when nothing set it, and null
fails the comparison. A connection that never identified a user reads an empty database. Denied by
default is the behaviour we want, because that is the shape a bug takes: some path that skipped the
repository layer.

### The restricted roles

Neon hands out `neondb_owner`. That role can drop tables and carries `BYPASSRLS`, which means the
policies above would not apply to it at all. Enabling row level security while connecting as the owner
looks like protection and is none.

So there are three connection strings:

| Variable             | Role           | Used by                                                           |
| -------------------- | -------------- | ----------------------------------------------------------------- |
| `DATABASE_URL`       | `neuron_app`   | the api, the seed, anything at run time                           |
| `DATABASE_URL_AUTH`  | `neuron_auth`  | Better Auth, and nothing else                                     |
| `DATABASE_URL_OWNER` | `neondb_owner` | migrations, the seed's own setup, the benchmark, erasing accounts |

`neuron_app` can read and write rows and can do nothing else: no create, no drop, no ownership, no
`BYPASSRLS`, and on `reviews` no update or delete. The owner credential never goes near the deployed
server.

The roles are created without a password by migrations `0002_isolation.sql` and `0005_auth_isolation.sql`,
so nothing secret is committed. `pnpm --filter @neuron/api db:role` generates one for each, sets it,
checks that neither came out with `BYPASSRLS`, and writes both connection strings into `.env`. Running it
again rotates both passwords, which means the server needs the new values too.

Roles created through SQL do not appear in the Neon console and their password cannot be reset there. If
it is ever lost, drop and recreate the role in a new migration.

### Why authentication gets a role of its own

Phase 3 left the four Better Auth tables with no policy at all. The reason was real: signing in has to
find a user by email before there is a user to be, so a policy keyed on the current user locks everyone
out at the first step. The consequence was also real: the application role could rewrite any row in
`user`, including another person's email address, and read any row in `account`, where the argon2id
hashes are.

One role cannot tell the two paths apart. Any flag the application could set to announce "this statement
is part of signing in" is a flag the application could set at any other time, so it is not a barrier, it
is a comment. What does separate them is a credential the application does not hold.

Hence `neuron_auth`: the four auth tables in full, none of the collection, handed to Better Auth and to
nothing else. And `neuron_app`, narrowed on the same tables:

| Table          | What `neuron_app` may do                                         |
| -------------- | ---------------------------------------------------------------- |
| `user`         | read ten columns, write seven, on the row matching `app.user_id` |
| `session`      | nothing                                                          |
| `account`      | nothing                                                          |
| `verification` | nothing                                                          |

The ten readable columns are the preferences and the version counter. `email`, `name` and `image` are not
among them, so `select *` from that role now fails outright rather than returning something it should not
have. The seven writable ones are the preferences plus `current_rev` and `updated_at`. There is no policy
for `INSERT` and none for `DELETE`, so the application role cannot create an account or remove one
whatever a route handler tries.

The auth tables use `ENABLE ROW LEVEL SECURITY` without `FORCE`, unlike the collection. `FORCE` also binds
the table owner, and the owner is what applies migrations and runs the account erasure task. On Neon the
owner carries `BYPASSRLS` and steps over both settings anyway, so `FORCE` would buy nothing there and
would break the same work on a plain Postgres.

`note_types` is the other exception, and a smaller one. The three built in types belong to nobody, so
anyone may read a row with no owner and only the owner of a row may write one. The built in types are
therefore visible and untouchable.

### Leaving, and the only place a row is removed

Deleting an account does not delete anything. It replaces the name and the email with placeholders, drops
every credential and every session, marks the row with `deletion_requested_at`, and soft deletes the
collection. The person is signed out everywhere and cannot sign in again.

The rows go thirty days later, in `pnpm db:erase`, which holds the owner credential and runs from a
terminal rather than from a request. That is the only code in the project that removes a review.

The trigger that keeps the log append only used to let a delete through whenever `app.erasing_account` was
set to `on`, and any connection can set that string. The missing `DELETE` grant was the only thing
standing between application code and the review log, which is one barrier where the rest of the schema
has two. Now the flag is necessary and not sufficient: the deleting role also has to own the table.
`neuron_app` fails that test whatever it sets and whatever grant it somehow acquires, and a test says so.

## Soft deletion and restoration

Note browsing, including account-wide search and exact-Deck reads, requires a live Deck and a live
parent chain. The read follows parent links, including legacy rows with incomplete cached paths.
Collection deletion retains Notes for recovery; it does not make them searchable in the Library.

Deck deletion marks the selected deck and its live descendant decks. It does not delete notes or cards.
Both repository and sync deletion follow parent links, including legacy rows with incomplete paths.
Each collection deletion assigns a new server-owned `deletion_id` to the selected live row and its
live descendants. Already deleted rows keep their provenance. Restore requires a live original parent
chain and recovers the connected subtree with that exact operation ID. Independently deleted or
permanently removed descendants stay deleted. Legacy null provenance restores only the selected row.
Restore never changes parent or path. Retrying the same operation is harmless.

Cards carry `deleted_with_note`, a server-owned boolean that defaults to false. Normal and bulk note
deletion, import undo and sync note deletion set it only on cards that were live when their note was
deleted. Already-deleted cards keep every field unchanged. Independent card deletion, card reconciliation
and type conversion leave this flag false. Account collection deletion remains a separate lifecycle.
Migration 0011 adds the column and a constraint requiring a flagged card to be deleted. It performs no
historical attribution: existing deleted cards retain unknown provenance through the false default.

Note restore requires the original deck and its ancestors to be live. It restores the existing note and
only cards explicitly flagged as deleted with that note. Restored cards clear the flag. Independently
deleted and historical ambiguous cards stay deleted, even if all the note's cards are in that state.
No replacement cards are created. Card IDs, schedules, suspension/reset boundaries and immutable reviews
are preserved. Note/card restoration and its revision changes commit or roll back together under the
user's write lock and RLS context.

`POST /notes/:id/restore` returns `restored`, `cardsRestored` and `cardsRemainingDeleted`. The remaining
count includes independent and unknown card deletions; it does not claim they can be safely recovered.
Retries of an already-live note return `restored: false`, zero newly restored cards and the current
remaining count. Dependency failures use `restore_dependency` (409).

Sync restores deleted notes through the same helper and reports `noteRestorations` with those counts.
Restore transitions preserve saved metadata and hierarchy; a client must pull before sending subsequent
edits. Sync collection restoration uses the same operation-scoped helper. Updates to tombstoned cards conflict as
`deleted_remotely`, preventing stale edits from reviving removed semantic tests. Explicit card removals
in a sync batch are processed before parent-note deletions, so they retain independent provenance.
Sync checks live parents for creation and updates, maintains deck paths, and rejects invalid parent
dependencies atomically. Clients cannot propose the provenance flag and it is omitted from sync responses.
Pull exposes only `purged: true` for an irreversible tombstone, so another client can remove recovery
affordances without receiving the server-owned operation ID or purge timestamp.

Neither `deleted_at` nor `rev` identifies a logical deletion. Independent events can share a timestamp
or a sync batch revision. These fields remain timestamps and synchronization revisions, respectively.

## Product permanent deletion

`POST /decks/:id/purge` and `/notes/:id/purge` require `{ confirmed: true }` and only accept already
soft-deleted roots. Corresponding `purge-impact` reads calculate folders, decks, notes and cards on the
server. The write recalculates ownership under the user lock. Folder scope includes all descendants,
including independently deleted ones; deck scope includes its notes and cards; note scope includes
its cards. Parent links, not client counts, decide scope.

Permanent deletion stamps `purged_at`, keeps rows deleted, clears collection names/settings and note
fields/tags/source/rank, and cancels card restoration provenance. Recovery queries exclude these rows;
repository restores reject them and sync returns `deleted_remotely` for future changes. Pull includes
the irreversible tombstones with `purged: true`. Database triggers prevent clearing a purge or making it live again.
Conflict payloads for purged entities are redacted through narrow column grants and a trigger that
permits only empty payloads for already-purged sources. Conflict identity and reason are retained.

Cards retain their IDs, ownership, schedules and replay fields. Reviews are neither updated nor
deleted. Historical learning facts and referential integrity survive; this is product permanent
deletion, not account erasure. Account erasure remains the only operation allowed to remove reviews.

## The version counter

`user.current_rev` is a per user counter. Every write takes the next number and stamps it on the rows it
writes, both inside one transaction:

```sql
update "user" set current_rev = current_rev + 1 where id = $1 returning current_rev
```

The update takes a row lock, so two devices writing at the same moment queue up rather than both reading
the same number. A test runs eight concurrent writes and asserts the numbers are unique and contiguous,
because a client asking for "everything after the number I last saw" depends on nothing slipping between
two of them.

Every table that takes part in sync has an index on `(user_id, rev)`, `reviews` included since phase 4.

`GET /sync?since=` is one ordered read across all of them, merged by revision. A page always ends on a
revision boundary, because an operation can write several rows under one number. A revision larger than
the page is sent whole rather than split. A sync push shares one revision across its entity changes;
separate repository writes inside an outer transaction still allocate their own revisions.

### Server synchronization integrity

Sync Note creation uses the same opening-Card planner as the editor and importer, including inherited
Deck settings. Compatible edits use the shared history-aware reconciliation: surviving Card identities,
schedules, suspension, reset boundaries and immutable Reviews remain intact. Note moves carry all Cards,
including historical tombstones, into the destination Deck. These entity and derived-Card writes share
one transaction and revision. Pull holds the account revision head while reading the tables, preventing
a concurrent write from advancing the returned cursor past rows that were never read.

Sync has no destructive-edit confirmation field. Removing answered Cards, including those reset to zero
repetitions, fails with `cards_would_be_lost` and rolls back the batch. Raw sync Card removal has the same
history guard; a Review delivered in the batch also protects its Card. Confirmed destructive Note edits
remain on the normal editing endpoint. Parent collection deletion retains its existing soft-delete and
operation-scoped restoration behavior.

Migration 0017 adds account-scoped immutable `sync_receipts`. The receipt key hashes the canonical
validated entity delivery, including its original timestamp, before clock clamping. Receipts contain
outcome metadata, never Note fields or collection content. An exact retry returns `unchanged` without
reapplying a delete, restoration or edit, even after later changes or purge. A genuinely different
delivery still uses the existing timestamp-based last-write-wins rule. Rejected conflicts retain their
original outcome without duplicating conflict-log rows. Clients must retain the original delivery for
Retry; changing its timestamp or payload makes it a different operation. Receipt retention is indefinite
until account erasure; a later bounded retention policy needs a durable retry horizon first.

`POST /sync` preserves Review aggregate counts and adds `rejected` plus a result for every delivery:
`applied`, `duplicate` or `rejected`. Only the first two acknowledge durable storage. The Review batch
endpoint retains `results` and `skipped`, with explicit rejection reasons on skipped entries. Both use
the same timestamp clamping and server-authoritative scheduling path. Recoverable deleted Cards accept
late answers into immutable history and canonical projection without resurrection; new answers to
missing, foreign or purged Cards are rejected as `card_not_found`. Already-recorded ids remain duplicates
after deletion, cancellation, restart or purge. Reuse for a different Card, rating, duration or original
timestamp is rejected as `review_id_reused`. Nullable `reviews.submitted_at` preserves the original
timestamp across clamped retries; legacy rows cannot validate that original timestamp retroactively.

This is the Phase 8.0 server foundation. Phase 8.1 adds IndexedDB, shell updates and the read coordinator.
Phase 8.2 adds a narrow entity-revision rename command: `POST /decks/:id/rename` compares the original
observed entity revision under the account write lock, checks live ancestry, and records a command
digest/outcome in the existing immutable receipt table. Exact retries retain their original result;
unrelated account revision advances do not conflict. Phase 8.4's durable Review outbox also transports
append-only Undo; Practice synchronization and Card identities for offline-created Notes remain later work.

## The index decision, measured

A card reaches its deck through its note, so "what is due in this folder" was a join. The alternative was
to copy `deck_id` onto the card, which creates a second place where the same fact lives.

The choice was made by measuring, on 50000 cards across 200 decks, with
`pnpm --filter @neuron/api db:bench`. Median of five runs after a warm up:

| Query                                      | Joined through notes | Deck on the card |
| ------------------------------------------ | -------------------- | ---------------- |
| Cards due in a folder, limit 200           | 8.29 ms              | **2.72 ms**      |
| Card counts per deck, for the library tree | 43.83 ms             | **17.74 ms**     |

Both run on every app open, so the copy was added. The cost is that moving a note has to move its cards.
That happens in one place, `noteRepository.moveToDeck`, and a test moves a note with two cards and checks
both followed it.

Two other queries needed no decision:

| Query                                            | Time    | Plan                               |
| ------------------------------------------------ | ------- | ---------------------------------- |
| Cards due across the whole collection, limit 200 | 0.31 ms | index scan on `cards_user_due_idx` |
| Everything changed since a revision              | 0.24 ms | index scan on `cards_user_rev_idx` |

The counts query is the slowest thing in the schema at 17.74 ms, and it is a sequential scan by nature:
it aggregates over every card the user has. That is fine at 50000 and will not be at 500000. When it
stops being fine, the answer is a maintained counter per deck rather than a better index.

## Conventions

- new ids are UUID version 7, generated by the client, so a row created with no network keeps the identity it
  was born with and inserts still land at the right hand edge of the index. Persisted identities use the
  canonical PostgreSQL UUID format, including migration 0012's MD5-derived Deck IDs without RFC
  version/variant bits. Shared schemas validate that format and preserve IDs and references unchanged.
- every timestamp is `timestamptz`, never `timestamp`
- `snake_case` in the database, `camelCase` in TypeScript
- every row a user owns carries `user_id`, `created_at`, `updated_at`, `deleted_at` and `rev`
- deletes are soft everywhere; nothing in the application issues a `DELETE` against a user row

### Exceptions to the last two, and why

**`reviews` has no `updated_at` and no `deleted_at`.** The table is append only, so both columns would be
lies about what can happen to a row in it. It carries `user_id`, `reviewed_at` and `created_at`.
`reviewed_at` is when the person answered, taken from their device. `created_at` is when the row reached
the server. They differ after a session spent with no network, and the difference is the first thing
worth looking at when a sync problem needs explaining.

**`note_types` has no `rev` and no `user_id` on its built in rows.** They are shared by every account and
do not sync, because they are the same everywhere.

## Validation

`fields` on a note is `jsonb`, and Postgres will accept any shape at all in it. What makes a `vocab` note
actually have a term and a translation is a Zod schema in `packages/shared`, applied in the repository
layer before every write. That guarantee holds only because nothing else writes to the table, which is
the reason the repository layer is the only way in. The code comment where this happens says so.

What the database does enforce, in check constraints:

- a rating is one of the four words, a direction is one of the five, a state is one of the four
- difficulty is between 1 and 10, stability is above zero, `reps` and `lapses` are not negative and
  `lapses` never exceeds `reps`
- a new card has no memory state, and a card with a memory state is not new

That last one is the `NewCardState | ReviewedCardState` union from `packages/core` written out in SQL. A
row the TypeScript type could not describe cannot be stored either.

## Running the database

```
pnpm db:generate     write a migration from the schema
pnpm db:migrate      apply migrations, as the owner
pnpm db:verify-release verify the migration journal and both restricted roles
pnpm db:seed         fill the demo collection
```

and, in `apps/api`:

```
pnpm db:role         give both restricted roles a password, write their connection strings
pnpm db:test-db      create the throwaway database the tests empty
pnpm db:bench        rebuild the 50000 card fixture and print query plans
pnpm db:erase        remove accounts whose thirty days are up, and sweep the rate limiter
```

The migration runner is ours rather than `drizzle-kit migrate`, which reports a failure as an exit code
and nothing else. It runs the same files in the same order through the same journal, and prints what went
wrong. The test setup calls the same function.

### The api runs next to the database

The database is Neon in Frankfurt (`aws-eu-central-1`), so `apps/api/vercel.json` pins the functions to
`fra1`. Vercel's default is `iad1`, and production ran there until 2026-10-30: the `x-vercel-id` header
read `fra1::iad1`, meaning the request entered in Frankfurt, crossed to Washington, and every query then
crossed back. A query costs one round trip, and the routes are written as sequences of awaited queries
(transactions, RLS context, reads, writes), so the round trip multiplies.

Measured against the same Frankfurt endpoint at a 78 ms round trip, which is close to Washington to
Frankfurt: `POST /study/session` issues about 21 queries and took 2.4 s, `POST /reviews` 14 queries and
1.4 s, `GET /sync` 14 to 21 queries and 1.0 to 1.4 s, and a three-answer `POST /reviews/batch` 3.0 s. Inside
one region the round trip is a millisecond or two, so the same work is bounded by compute instead.

Check the header after a deploy: `curl -sI <api>/health | grep -i x-vercel-id` reads
`<edge>::fra1::<id>`, the middle part being where the function ran. If the database ever moves, this
setting moves with it.

### Production release ordering

Vercel's Git integration builds every pull request and automatically deploys `main`. A successful build
only proves that the code compiled; it does not apply a Drizzle migration, inspect the production
migration journal or call an application endpoint. `drizzle-kit check` likewise validates the local
migration files, not a remote database. A plain `select now()` proves only that a credential can reach
Postgres.

Production migrations therefore run after a protected `main` update in the trusted `Production
migrations` GitHub workflow. The workflow definition comes from `main`, does not run for pull request
events and does not check out pull request code. Only its migration and journal-verification steps receive
`DATABASE_URL_OWNER`, from the `production-migrations` environment restricted to protected branches. It
then verifies the exact migration journal. The independently started production build waits at its
restricted compatibility gate while this trusted workflow is applying migrations.

Pull requests validate the migration set and run the deliberately-behind regression against uniquely
named throwaway databases. A Preview build does not compare the proposed Drizzle schema with the shared
Preview database: doing so would require either mutating that database from pull request code or making
every migration pull request fail until somebody migrated Preview by hand. Preview remains owner-free,
and its runtime `/health` still reports an incompatible shared schema as unavailable.

The production API Vercel build independently derives the tables and columns required by the current
Drizzle schema and verifies them through its two restricted runtime connections. The same application-role
check is part of `/health`; `/db-check` adds the database time only after compatibility passes. A missing
required column therefore fails the production build and health instead of first appearing inside a user
mutation. If Vercel's automatic production build reaches this gate before migration completes, it waits
for the trusted workflow and retries only the missing-schema result for up to forty minutes within
Vercel's forty-five-minute build limit. A migration failure therefore leaves deployment failed, while the
normal deployment-before-migration race resolves without a second credential or a manual redeploy.
`DATABASE_URL_OWNER` remains absent from Vercel build and request environments.

The migration safety regression creates a uniquely named throwaway database, applies every migration
except the latest through the normal runner, proves release verification and `/health` fail, applies the
latest migration as the owner, then proves the journal, health, credentialed runtime connections and the
restricted role identities pass. The database is dropped after the test.

### Tests that need a database

They run against a throwaway database named by `DATABASE_URL_TEST`, and refuse to run if it points at the
same database as `DATABASE_URL`. Without it they skip with a message naming the variable, rather than
passing quietly.

The isolation tests go straight at the database as the restricted role rather than through the
repositories. That is the point: the repositories are the first barrier, row level security exists to
hold when the first barrier has a bug in it, and testing it through the code it is meant to be
independent of would prove nothing.

## The api

### Note-type conversion

`PATCH /notes/:id` converts a built-in note type only with fields valid for the target schema.
The editor prepares an empty target draft without autosave or field mappings and requires explicit Apply.
Unfinished same-type edits must finish saving first. Cancellation changes no stored data.

The shared planner matches direction and slot only within the same note type. Cross-type conversion
soft-deletes all old cards and creates the target's opening cards with new IDs and fresh schedules,
even when direction and slot coincide. Same-type edits retain surviving cards and their schedules.
Removing answered cards requires `discardCards: true`, including history before a card reset. The server
counts immutable review rows, not only the current `reps` value. Note type/fields,
card reconciliation and revision changes share one user-bound transaction. Unspecified note metadata
is retained. A failed conversion leaves no partial writes; the editor retains its draft for retry.

### Import duplicate updates

`PATCH /notes/:id` accepts `merge: true` with fields and the same note type, but no metadata changes.
The server checks that the normalized term has exactly one live same-type match and that it is the
requested note. Other note types are not targets. A merge fills only schema-defined blanks and missing
grammar leaves. Note updates take the user's revision-counter lock before reading current fields, so
concurrent additions cannot overwrite populated values. The normal shared card reconciliation path is
used, with any card removal refused for merge. Identical retries do not rewrite the note.

Import row IDs and decisions are retained for one in-page attempt, including Resume. Batch undo
soft-deletes only batch-created notes and cards. Merged additions to older notes stay; reviews are
immutable. There is no snapshot rollback or persisted reload-resume mechanism.

### One error shape

Every failure leaves the api as

```json
{ "error": { "code": "name_taken", "status": 409, "correlationId": "0199..." } }
```

The code is a translation key, not a sentence. An English string baked into a route handler is a string
that can only ever be shown to half the people using this, and nobody notices until the interface is
already built around it.

Nothing else crosses. Not a stack trace, not a driver message, not a column name: a database error naming
the constraint that failed is useful to us and is a map of the schema to anybody else. The detail goes to
the server log against `correlationId`, and the id goes to the client, so "it said something went wrong"
can be traced back to one request.

`42501`, a missing privilege, is answered as `not_found`. From the outside those are the same thing, and
they should be, because "you may not read that" confirms that it exists.

### The review endpoint does not believe the client

The client computes the new card state on the device. It has to: that is what makes the app work offline
and what makes the buttons feel instant. It also means a modified client could send any state it liked.

So the server loads the card, runs the same scheduler from `packages/core`, and stores its own answer.
What the client computed is compared and thrown away. When the two disagree past rounding, the response
carries `resync: true` and the client fetches that card again.

The review id comes from the client, which is what makes a retry harmless: inserting the same id twice
succeeds and changes nothing. This is not hypothetical. A phone on the underground sends an answer, loses
the connection before the reply, and sends again. Without the id one tap becomes two reviews and the
card's schedule moves somewhere neither the person nor the algorithm chose.

The fuzz generator is seeded from that id rather than from the clock, so a retry recomputes exactly what
the first attempt did and a client that seeds the same way lands its cards on the same days.

Study keeps a LIFO answer history only for its active session, including its completion state. Each local
Undo immediately restores the prior queue, card and counts; repeated Undo can reach the first answer
without waiting for transport. Answer and compensation requests are serialized with stable idempotent
event ids. A failed request retains its pending intent for Retry, and exiting Study ends this Undo scope.
`POST /reviews/undo` writes a compensation row that
names the immutable answer it cancels. The card projection subtracts that answer and canonically replays
the remaining events by answer time, server revision, and id. The captured predecessor state is replay evidence, not a
snapshot restored at the Undo timestamp, so a later answer is retained and recomputed against the history
that still contributes. The sync pull stream carries both the original and compensation rows.

### Rate limiting counts in Postgres

The in memory limiter from phase 0.5 is gone. Every serverless invocation may be a fresh instance, so an
attacker spread across instances got as many attempts as there happened to be instances.

The counters live in `rate_limits` and are spent through `rate_limit_take`, one function, one round trip,
atomic. The function runs as its owner and `neuron_app` has no privilege on the table, so application
code can spend from a bucket and can neither read the counters nor clear them. Keys are hashed, so a copy
of the table says how often something was tried and nothing about who.

Signing in is limited twice, once per address and once per account, because a script spread over a botnet
only tries a few times from each address. The wait doubles with every window that goes over: a typo costs
seconds and a list costs the afternoon.

## Known limitations

Things that do not work yet, on purpose, with the reason and the phase that closes them.

**Email is not delivered.** No domain, and a free mail service will only deliver to arbitrary addresses
from a verified one. What exists instead is the seam: a `Mailer` interface, a `LogMailer` that writes the
message to the server log, and `MAILER` to choose between them. Email verification and password reset by
link are implemented in full behind `AUTH_REQUIRE_EMAIL_VERIFICATION`, which defaults to false. Both are
driven end to end by tests that run with the flag on and read the token back out of the LogMailer, so the
code being switched on has already run. Turning it on is a domain, a provider and that one flag. Closed
in phase 11.

**Two details of the mail tokens are worth knowing before that day.** The reset token is a row, consumed
on use, and stored as a SHA-256 digest rather than in the clear, which Better Auth does not do on its
own. The verification token is a signed JWT rather than a row, so it expires but is not consumed; using
it twice gains nothing, because the handler returns before it would create a session, and the test says
so. If a strictly single use verification link is ever needed, it needs a row of its own.

**Registration is open, with two temporary guards.** `AUTH_REGISTRATION_OPEN` closes it with one switch
in the Vercel settings, and `AUTH_MAX_REGISTRATIONS_PER_DAY` caps successful registrations per address
per day at three. Both exist only because there is no email verification. Both become unnecessary in
phase 11 and should be removed then rather than left to rot.

**The password policy is a length floor and a small list.** Ten characters, no character class rules, and
a few dozen of the passwords a list attack starts with. A real check means a breach corpus, which is a
service call or a large file shipped to the browser. Worth doing in phase 11, when there is a mail sender
to warn somebody with.

**A recovery code is the whole credential, not a step towards one.** With no mail sender there is no way
to prove somebody owns an address, so recovery rests on something they hold. Anybody with one of the ten
codes is in the account, without the password. The screen that issues them says exactly that, in both
languages, and the text is a translation key rather than a sentence chosen by the server. This stops
being the only route back in phase 11.

**The codes for a lost phone are encrypted, not hashed.** The account recovery codes are argon2id hashes,
the same as a password, because nothing ever needs to read one back. The second set, issued when TOTP is
turned on, belongs to Better Auth's two factor plugin, which has to be able to list what is left and so
stores them symmetrically encrypted with `BETTER_AUTH_SECRET`. That is weaker, and it is the plugin's
design rather than a choice made here. Both sets are reachable only by the authentication role.

**Sign in with Google was removed on purpose in phase 4.5.** Not forgotten and not broken. Email and
password is the only way in. Putting it back means credentials from the Google Cloud console, a
`socialProviders` block in `src/auth.ts`, the account linking rules that decide whether a Google sign in
attaches to an existing password account or makes a second one, and a button on the sign in screen.
Nothing else in the schema needs to change: the `account` table already carries the provider columns.

**The conflict log is written and never read.** `sync_conflicts` records the version that lost a merge,
whole. The screen that offers "this is what your other device had" belongs with the interface. The rows
have to start being written now, because a conflict that was not recorded at the time cannot be recovered
afterwards.

**The browser app is the product surface.** `apps/web` now contains the React application, its shell,
authentication and recovery flows, writable library, note editor and browse screens, import flow, Today
screen, settings, and the component gallery. The Phase 6 note and import screens are shipped and covered
by maintained browser checks; collection, recovery, import and keyboard flows also passed real-iPhone
acceptance. Phase 7 Daily Study, persistent non-SRS Practice and language-scoped response modes are
complete through merged PR #41; the final physical-iPhone production pass accepted the learning,
navigation, keyboard and collection interactions. The defined note-list performance budget remains verified.
Vercel rewrites `/api/*` to the
Hono deployment so session cookies stay on one browser origin. Production uses the production api. A
preview derives the matching api branch URL from Vercel's generated web branch URL and refuses to build if
that mapping is unavailable. The old `/spike` page remains deleted.

**The PWA supports downloaded collection reading offline.** Phase 8.1 adds account-scoped, versioned
IndexedDB storage using whole revision-boundary pulls. Each page and cursor commit atomically;
interrupted initial hydration remains unavailable offline until a final page commits. Existing React
Query collection keys and shared schemas supply collection views. A remembered
account grants local reading and saving rename/Note content intent, while reconnection validates authorization before online
controls return. Explicit sign-out blocks automatic cookie reuse and revokes other open tabs.
Collection transport failures confirm connectivity through account validation even when browser hints
remain online. Aborted requests, HTTP errors and isolated mutation/sync failures retain their existing
handling. Handover cancels and invalidates reads while retaining cached entries and mounted Library/
Deck screens. Read-only capabilities reuse hierarchy rows, breadcrumbs, search/filtering and virtual
Note rows; Phase 8.3 mounts the familiar existing Note Editor for durable content drafts. In-session
control slots retain geometry while server-dependent controls unmount. Missing or unreadable local
snapshots never make stale online rows appear available offline. Account/validation generations prevent
late responses from restoring an ended account visit. Reachability and temporary API silence are
distinct from local availability and authenticated authority. Shared bounded validation survives
repeated foreground/check actions, uses recent transport progress and recovers automatically.
A passive joined check at 1.5 seconds of pending HTTP changes no presentation. Without successful
API progress, active HTTP permits local use at three seconds and standalone account silence at four,
without declaring offline; the account request remains eligible until its eight-second bound.
Matching authentication alone restores protected operations.

The versioned service worker precaches shell HTML, emitted assets and install metadata. It never
caches authenticated APIs and waits for old windows to close before activation. Storage/schema
failure preserves online browsing. Reconstruction checks the outbox atomically and refuses unresolved
work or an unreadable/future database; it preserves acknowledgement and resolution records.
Initial downloading is silent; readiness, failure categories, Retry, deliberate Rebuild and shell
update guidance live in Settings. No global message precedes page headers. Repeated account validation
joins the active visit instead of queuing downloads; ordinary focus does not retry a failed download.
An existing complete snapshot stays available during incremental pulls and transient failures.
Phase 8.2 can seed completed local reads into existing query entries while authoritative GETs continue.
Untouched provisional data never triggers autosave; learning readiness still requires authority. A cursor/outbox
version projection shares snapshot validation/scans without a second durable cache. Online presentation
retains its normal controls and geometry while required authority disables actions. Provisional freshness
is zero, so cancelled first reads retry on return. Cached queries avoid snapshot work; ordinary browse
snapshots omit unused Cards, and large validation batches yield to input/paint. Detail/Card-state reads
upgrade the same projection through a consistent snapshot including Cards. Unchanged account state does
not notify the global offline observers. The account-bound
outbox atomically saves existing Folder/Deck rename intent and its original row/revision. Matching
authenticated reconnection retries the immutable operation; Settings retains conflicts/rejections and
offers explicit recovery. Compatible database upgrades preserve records. Browser eviction can still
remove unsynchronized work. Existing Note content edits retain their observed Note revision and original
base; delivery freezes the exact command before sending, and further working edits form a new operation
after acknowledgement. A matching account/RLS transaction reuses shared validation and history-aware
Card planning, refuses all Card removals and stores an immutable digest/outcome receipt. Conflict recovery
retains both versions and requires explicit fresh-revision application. Note events patch one collection
row without whole-store scans or global notifications; mounted form state remains independent of reconciliation.
An already-admitted Study sitting now commits durable account-scoped Review/cancellation intents before
advance or exit. Exact causal delivery reconciles server history and schedules; rejected streams stay
recoverable. Phase 8.5 plans new offline sittings from complete validated downloads and committed local events
through the same shared deterministic planner as the API. A lazy worker owns collection cloning,
validation, replay and forecast work. Matching settings/revision and usable history permit conservative
new admission; uncertainty restricts it and never grants override. Provisional browse/content overlays
remain insufficient learning authority. Reload ends the visit-local Undo stack while retaining pending intents. Settings bounds optional synchronized receipt detail and keeps unresolved work visible.
New Notes are saved on the device and delivered once by id; the server still creates every Card.
Import application remains online-only. No new
SQL migration, IndexedDB version or Review event protocol is introduced by local Study planning. See [offline collection contracts](offline-collection.md) and [durable Study transport](offline-study.md).

**Preview data is separate and empty.** The long-lived Neon `preview` branch is schema-only, and its
`neuron_preview` database contains no production rows. Its application role, authentication role, and
Better Auth secret exist only in the api's Vercel Preview environment. Production credentials remain
scoped to Production. Preview deployments share this database for now. Per-pull-request database
branches are deferred until role provisioning and migrations can be automated without an owner
credential in a deployed application.

### Deck participation, session scope, and independent Practice

A leaf Deck stores `dailyStudyIncluded` in its existing settings JSON. Missing means included for both
existing and new Decks. The flag is not inherited from folders/account settings. Changing it updates
only the Deck; cards, due dates, Note Known/excluded state, Reviews, and Practice are untouched.
`POST /study/session` accepts optional `deckIds`. Omitted uses included live leaf Decks; an explicit
array is a temporary exact subset and may include paused Decks; an empty array means no selection.
Foreign, deleted, or non-leaf IDs are rejected. Legacy `deckId` subtree scope remains supported but
cannot be combined with `deckIds`. Explicit Deck scope filters candidates and workload logs before
forecasting. Default Daily Study forecasts all participating live Decks and accounts for today's
introductions across the account, including Decks subsequently paused. Optional `targetLanguage`
selects one effective inherited Deck/account language; omitted chooses the first stable language,
and null selects Decks without a target language. Language and direction filter this sitting's
candidates only after a shared plan establishes automatic admission. They never create independent
budgets. Responses include the chosen language, scope IDs, per-Deck summaries and the shared plan's
aggregate Ready count, never a sum of separately budgeted plans. Within-Deck new-card order remains
stable; streams merge by today's introduction count
plus within-Deck offset, preventing a large import from monopolizing admission without equal quotas.

`practice_runs` holds one versioned run per account and Deck: chosen fields, unseen/learning/known
Note statuses, queue, and round. The shared reducer is independent of FSRS. GET reconciles live
membership on the way out and writes nothing, so the version counts commands only and a Note changed
elsewhere never invalidates commands a device saved while away. `GET /decks/practice` returns every
live Deck's stored run for a downloaded collection. POST commands use operation IDs and expected
versions under the account lock. Each applied command writes an immutable `sync_receipts` row
(`practice:<id>`, deck and command digest, no content); an exact retry is answered with the present
state even after later commands, and a reused ID with another body is refused. A different expected
version, or a step the reducer refuses, returns 409. An answer, or its Undo, for a Note that has left
the pool is applied as a no-op, so deletions and edits elsewhere do not stop delivery. `replace` keeps
one device's whole run after the learner chose it; the run it replaces is written to `sync_conflicts`
first (entity `practiceRuns`). Device storage, delivery and conflict handling are described in
`offline-collection.md`.
Active Practice keeps a local LIFO stack of pre-answer states for this visit only. The versioned `undo`
command validates a single classification inverse, including the subsequent round boundary, and
reconciles it against live membership. It uses the same durable delivery and retry IDs as answers.
Completion permits Undo; leaving the visit, replacing the run, or adopting another device's run ends
its local history. The history is not an account-wide or persisted Undo catalogue.
Completion remains saved until explicit restart. Field changes explicitly restart the run. Practice
never writes Reviews or card schedules.

`POST /decks/:id/restart-learning` records an immutable operation receipt in `learning_restarts`, even
when no cards participate. Each participating live unsuspended card on an active Note receives an
append-only Review reset event, identified by `(user_id, restart_id, card_id)`. Projection starts a fresh
learning state at that event and retains subsequent answers; earlier history stays immutable. Receipts
make retries return the original scope/count after later edits or answers. Reset events cannot be Undo
targets and never count as answers or workload samples. Both new tables have forced account RLS;
application privileges on receipts allow only SELECT/INSERT. Migration 0015 introduces these contracts.

### Lexical grammar and compatibility

Vocab grammar remains an optional strict object inside Note fields, with no new scheduled directions.
German supports article, plural, gender, Präteritum, Partizip II, auxiliary (haben/sein), separable,
reflexive, comparative, superlative, legacy governed `case`, and `pattern`. The preposition POS is now
explicit because its characteristic governed case/complement is useful lexical material. `pattern` is
readable text with one characteristic complement per line, such as `auf + Akkusativ` or
`jemandem etwas geben`; it is not a syntax tree. The single-case enum remains accepted and editable.
Neither field is inferred from or overwrites the other; generators must keep them consistent.

English supports pastSimple, pastParticiple, plural, countability (countable/uncountable/both),
comparative, superlative, pattern, and the existing BrE/AmE variant. `term` is the base form. Predictable
regular morphology need not be stored. Legacy `irregular` and `uncountable` remain accepted unchanged,
discoverable and editable; there is no destructive migration or automatic splitting of combined forms.
New generation/manual entry uses the structured principal parts and countability. Stored legacy values
remain separate evidence; no automatic precedence is used to rewrite them.

The editor's Grammar disclosure starts collapsed for new Notes and open for stored grammar. Its fields
follow target language and POS, plus stored/edited fields retained through the editor session. Clearing
a boolean's positive value never removes its still-applicable control or collapses Grammar. Changing
context retains earlier stored fields for correction. Writes replace only the edited nested property.
The importer derives supported grammar keys from the shared schema, preserves legacy values and
boolean false, and removes nulls. Import preview exposes grammar independently of scheduled-card
preview. The single canonical generation prompt has German/English sections and explicitly prohibits
uncertain guesses.

Practice sides accept a supported field or a combination of up to six distinct supported fields. Existing
scalar choices are unchanged. Only populated choices are offered and every selected field must exist
for a Note to participate. Article plus term is composed as one phrase; additional values have quiet
human labels. Boolean values are explicit Yes/No, not raw paths or JSON. Changing choices requires an
explicit new run, while queue/status persistence and zero Review/schedule writes remain unchanged.

### Note learning and immediate feedback

`POST /notes/:id/study-again` reuses the immutable restart projection with a Note-scoped receipt
(migration 0016). It reactivates the Note and restarts its live unsuspended cards, preserving IDs and
Reviews. A repeated operation keeps its original scope and never resets later answers. Deck restart
continues to exclude Known Notes. Neither operation changes Practice. Ready and In review are derived
from eligible card schedules; only Known is a user-set learning exclusion.

Grammar remains visible in every vocab editor, including missing or unsupported Deck languages.
Inline setup updates the existing Deck settings and tree cache without remounting the editor or writing
a Note language. The Note draft survives language changes. My study decks denotes persistent
participation; Choose for this session denotes temporary scope.

Learning/relearning steps become available at their actual instant; reviews retain study-day admission
after the answer's study day. Today's confirmed answers hold unanswered directions of the same Note
until the next local study day. The shared admission rule drives session assembly, Today counts,
per-Deck summaries and next-review times without changing Card schedules or immutable Reviews.
Study advances locally and computes its immediate due result using the server's deterministic review
seed. Confirmed answers update cached plans and Deck counts at once. Today shows Updating while the
server reconciles workload-owned admission, and starting another plan waits for that result.

## Immediate interaction and server confirmation

Signed-in interactions publish knowable local state before waiting for transport. The network is not
an animation trigger or a prerequisite for typing, reveal, progress, or an optimistic participation
change. `entity-writes.ts` serializes overlapping entity writes within one query client; unrelated Notes
can save independently. This replaces the shared Note-wide mutation scope that made unrelated writes
wait behind each other.

`note-projection.ts` updates loaded detail records, every loaded browse page, and affected ancestor
counts from complete cached cards or bounded browse summaries containing each live Card state,
direction, due instant and suspension. Status, Restart learning, move and tag actions use the same inverse-patch
contract. A rollback restores only its changed fields and entities, preserving unrelated edits. Reset
projections preserve card IDs and suspended cards; the server still records and verifies immutable reset
and review events. Late autosave responses retain pending participation/reset intent. Server card
responses also reconcile browse card-stage summaries. Deck name/settings edits use `deck-projection.ts`
with field-scoped rollback, rather than replacing the whole cached tree.

Cancel obsolete reads before projection, pass AbortSignal through queries, and keep stale content visible
while reconciling. Small field writes must not await list/tree refetches or erase the visible screen.
Names, tags, and settings reconcile in place. After the final overlapping interaction settles, active
relevant queries refresh in the background and replace the projection with authoritative server content;
the existing cached rows remain visible while they do. Structural hierarchy and incomplete aggregate data
still require a best-effort server refresh; do not fabricate counts from an incomplete page. Workload-
backed Study admission remains server-owned: projected counts are feedback, and starting a new plan waits
for pending participation writes and fresh plan confirmation. Neither a rejected refresh nor a delayed
one turns an acknowledged write into a failed write.

Verification must hold requests unresolved and assert visible changes before releasing them, then test
failure/rollback and authoritative reconciliation. Include multiple pages, unrelated concurrent writes,
phone keyboard interaction and reduced motion. This is an online responsiveness contract, not an offline
queue or Phase 8 synchronization.

### Rich scheduled directions

Production uses the existing vocabulary term as its deterministic answer. Optional `acceptedAnswers`
contains explicit complete alternatives, edited one per line; punctuation within the term is not an
implicit alternatives syntax. Local feedback uses NFC, trimmed/collapsed whitespace and casing, with
Turkish/Azerbaijani dotted-I rules. Accents, umlauts, sharp s and meaningful spelling differences are
preserved. One edit or adjacent transposition on words of at least four characters can be close, never
correct. Feedback never chooses a rating: the learner explicitly selects Again, Hard, Good or Easy.

Listening uses the term and the Deck/account target language through browser speech synthesis.
The learner types the heard term; the same local accepted-answer comparison used by Production provides
feedback before an explicit FSRS rating. Meaning/context appears only after check or Show answer.
Playback starts on a user gesture, follows `voiceschanged`, supports replay and cancels when the card
leaves. Voice resolution prefers an exact compatible locale, then a compatible device locale and stable
system metadata, never an unrelated language. On Apple platforms, an exact-name exclusion removes
identified system effects. Albert remains an explicit ordinary-voice option but is never selected
automatically. Suitable compatible defaults win within the preferred locale; otherwise selection is
stable by exposed metadata. No Enhanced/Premium quality is inferred from browser properties. Setup
shows three recommended compatible voices plus the explicit selection, with other ordinary voices
behind More voices. A disappearing selection falls back deterministically. Setup exposes a device-local
voice preference and preview
for the active Study language. Preferences remain independent per language. Listening setup requires
a target language; a device without a compatible voice explains the limitation and still allows
typed/Show answer fallback. Language recovery opens individual Deck settings. Voice loss leaves typing
and Show answer available. There is
no speech recognition. Any direction a Note can produce can be opened by hand from the Note's Directions
section through the existing manual card endpoint; no existing card is replaced. Progressive opening is
described under "Progressive directions are opened by the server". Practice remains the independent
schedule-free mode.

Study Card display is session-local presentation state. Vocabulary meaning may prefer Translation or
Definition, falling back to Translation when needed. Optional populated supporting fields use quiet
human labels; grammar leaves are named and Pattern is a separate group. Recognition still tests
meaning, Recall/Typing test the term, and Listening checks the heard term. Display choices never reach
the planning/review API or change Card identity, direction, slot or schedule. Each advance and Undo
starts a new mounted interaction, including feedback, playback and reading content. Undo deliberately
reveals the restored Study answer without retaining another Card's draft or spelling result.

`studyAvailableAt` supplies the schedule eligibility boundary: learning steps use the precise due
instant, review cards use the start of their study day after the last answer. `dailyStudyAvailableAt`
also applies the next-day Note separation for unanswered sibling directions. Session and per-Deck
future availability display the effective boundary in local date/time, including after confirmed reviews.

### Explicit skills and participation

Leaf Deck settings expose explicit zero-stability ladder rungs for Recognition, Recall, Typing and
Listening. Saving these settings creates only missing eligible Cards on live, unpurged Notes in the
same user-bound transaction. The user revision lock serializes retries with Note/import planning;
existing identities, independently deleted directions, schedules and Reviews remain unchanged.
New Notes use the same ladder. Switching a skill on makes it an opening rung; later rungs open by
progression (below). New Cards still need workload-backed admission before Study. Folder settings remain
inherited defaults, not bulk activation.

### Progressive directions are opened by the server

`apps/api/src/db/repositories/progression.ts` is the only writer of Cards opened by the ladder. It runs in
three places, always inside a transaction that holds the account lock (the `user` row `for update`, the
same lock Review recording, Undo, manual opening and revision allocation serialize on):

- `reviews.record`, after the answer's projection, for that answer's Note. Retries of an applied answer
  return early and open nothing again.
- `reviews.undo`, for the undone answer's Note: a direction whose `unlocked_by_review_id` is the undone
  answer is soft-deleted (a sync tombstone) when the Note no longer qualifies and the Card has no Review
  row, no reset and no suspension. Otherwise it stays.
- `POST /study/session`, which sweeps the planned Decks before it reads. The sweep reads the Decks' Cards
  with their Note's type and status in one statement, evaluates them in memory, and takes the lock only
  when some Note qualifies; it then decides again on full rows and writes in batches of 500. A plan can
  therefore write Cards, and its `planningContext.revision` is read after the sweep.

Migration 0020 records provenance on every Card: `unlock_reason` (`opening`, `manual` or `ladder`; null on
Cards written before it) and `unlocked_by_review_id` (only for `ladder`, enforced by a check; not a
foreign key, because the Review log is erased on its own schedule). Duplicate prevention has two barriers:
the account lock around check-and-insert, and the partial unique key on (note, direction, slot) for live
Cards, which every progression and manual insert targets with `on conflict do nothing`. Manual opening
keeps its contract (201 with the Card, 409 `direction_unavailable` if the direction is already open), now
decided under the lock, so it can no longer fail with a unique violation when it races an answer that
qualifies the same direction. Devices never create these Cards; the ladder resolves from the Deck chain
only, exactly as opening Cards do (`settingsForDeck`).

Mark as known changes Note participation only. Return to study restores participation without changing
Card schedules. Restart learning uses the existing explicit reset event and preserves immutable Reviews.
Library Note counts include all live Notes, independently of participation, and exclude deleted/purged
rows. One account-bound grouped query supplies leaf counts; Folder totals roll up by ancestry.

Practice persists an optional response mode alongside its chosen fields. Old runs default to Self-check.
Typing requires one short text answer; Listening requires Term alone as its prompt. Unsupported Notes
are excluded during reconciliation. Listening checks the term plus accepted answers; its configured
Back is reveal context, not the typed target. Neither mode calls the Review API or writes Card schedules.

Local projections filter direction-specific Study summaries and move Note totals between ancestor chains.
A projected or replacement plan keeps cached content visible but shows Updating plan for an unconfirmed
estimate. Fresh Study admission remains blocked until authoritative reconciliation. A bulk move closes
its dialog immediately; affected rows/counts update locally and inverse patches restore them on failure.

Study and Deck Practice own explicit search-addressed browser history entries immediately after their
entry screen. Back and in-app exit return to that context; direct learning addresses replace themselves
with their entry route on exit. Pending Review blockers remain active during browser navigation.
Practice after Study completion and its Deck chooser also own history entries; leaving the chosen
Deck returns through the chooser to completion instead of losing the session's return context.
Deck and Note identities key their route screens, preventing local state from crossing entities.
The committed route also owns Practice setup/resume intent, including competing entry taps.

An authenticated-visit provider retains temporary Study language, direction, Card display, time and
scope through ordinary route changes. Ending the sitting clears one-off time, scope and override;
language, direction and display remain for the visit. Account identity remounts the provider. Live
Deck/language compatibility is reapplied against authoritative collections; temporary scope never
changes persistent Daily Study participation.

Confirmed Study plans may be reused for at most 15 seconds, bounded by the next due instant and local
study-day boundary. Starting with an older plan revalidates before entry. Configuration, Note/import
mutations and confirmed Review projections invalidate or gate plans; projections cannot authorize
readiness. Changing configuration cancels pending Start intent even if the canceled refetch resolves
with another query's successful result. The initial default plan starts alongside account and
collection reads; the server selects its language. Reuse requires matching account identity,
global revision, language, freshness and time boundaries. An invalidation during that request
disqualifies the late response even if query completion clears its stale flag. Older responses
without `planningContext` use the ordinary configured request. Card display is presentation-only
and never changes the planning key.

All planning reads share one existing user-bound repository transaction, retaining the restricted
role, transaction-local identity and repository ownership filters. Planning still writes no
schedules, Reviews or revisions. Server-Timing reports authentication, reads, computation and Note
hydration, plus `study_total` through transaction commit. Today, Library, Settings, Import and Note
route modules preload through the router, including search/identity wrappers. Missing route data
starts alongside code downloads. Deck navigation starts unfiltered Note pages and the
Practice summary before screen rendering; filters and pagination retain their own query keys.
Router-owned scroll restoration snapshots history entries and restores after the committed screen,
avoiding native restoration followed by a late route reset. Learning return still waits for list layout.

Practice pool and persistent-run reads begin together. A complete fresh unfiltered Note page can seed
the pool; the shared confirmed summary seeds the versioned store without a second run read. The first
ready snapshot already contains the confirmed run and pending-command replay, so setup cannot copy
default fields before hydration. Only acknowledged commands update the summary cache. Pending commands retain their stable IDs and replay
semantics. Encounter presentation resets before synchronous store publication, so a new Note cannot
inherit the previous answer face.
