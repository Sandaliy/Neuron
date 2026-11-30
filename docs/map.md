# Code map

Where things live. Open files from here instead of searching. One line per file or per group.

Dependencies flow one way: `apps` depend on `packages`, `packages` never depend on `apps`.
Test files sit next to the code they cover and are not listed separately.

## packages/core

Pure TypeScript, zero runtime dependencies. No I/O, no ambient clock, no uninjected randomness.
Runs identically in the browser offline and on the server during sync.

### FSRS scheduling (`src/fsrs/`)

| File            | Holds                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `types.ts`      | `CardState`, `Rating`, `ReviewLog`, `SchedulingState`, `newCard`, the `RATING` constants                    |
| `parameters.ts` | The 21 FSRS weights, `SchedulerConfig`, learning steps, desired retention, clamping                         |
| `math.ts`       | Raw memory formulas: forgetting curve, interval from stability, interval modifier                           |
| `memory.ts`     | Stability and difficulty updates: `initialStability`, `recallStability`, `nextDifficulty`, `postLapseFloor` |
| `scheduler.ts`  | The public surface: `review`, `preview`, `replay`, `retrievability`                                         |
| `random.ts`     | `createSeededRandom`, the injectable `RandomSource`                                                         |
| `events.ts`     | Canonical answer ordering and append-only cancellation projection                                           |

Reference implementation checks live in `differential.test.ts`, invariants in `properties.test.ts`,
a frozen output set in `snapshot.test.ts`.

### Workload management (`src/workload/`)

This is the part the project exists for. FSRS decides _when_, this decides _how much_.

| File             | Holds                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `types.ts`       | `WorkloadCard`, `WorkloadReview`, `DailyLoad`, card directions and states                     |
| `config.ts`      | `WorkloadConfig` and every default: horizon, throttle window, backlog trigger, balance window |
| `answer-time.ts` | Seconds by direction/state, a 95%-trimmed median blended with defaults                        |
| `forecast.ts`    | Minutes per day over the horizon, including reviews today's answers will generate             |
| `budget.ts`      | Per weekday minute budgets, carry over between days                                           |
| `throttle.ts`    | `marginalCostOfNewCard`, `newCardAllowance`. Admits new cards only if the forecast fits       |
| `balance.ts`     | Shifts a due date within a window to the least loaded day                                     |
| `backlog.ts`     | Detects a pile up, supports three orderings, builds a recovery plan                           |
| `session.ts`     | `buildSession`: assembles what the user actually sees in one sitting                          |
| `cards.ts`       | `freshCard`, `reviewCard`, the `CardShape` adapter between FSRS and workload types            |

### Supporting

| File                          | Holds                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `src/time/day.ts`             | Day boundaries in a named time zone with a configurable cutoff hour. Never assumes UTC |
| `src/simulation/learner.ts`   | Simulated student: answer speed, accuracy, whether they study today                    |
| `src/simulation/simulate.ts`  | Multi day run producing `SimulationResult`, absences, new card policies                |
| `src/index.ts`                | The barrel. Anything not exported here is private to the package                       |
| `demo/main.ts`                | Prints three scheduling scenarios to the console                                       |
| `sim/main.ts`, `sim/chart.ts` | Runs the simulator and writes the SVG charts in `docs/assets/`                         |

## packages/shared

Zod schemas and types used by both sides of the wire.

| File                           | Holds                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `src/rating.ts`                | `ratingSchema`, the four ratings                                                             |
| `src/uuid.ts`                  | UUID v7 generation and parsing. Time sortable ids                                            |
| `src/note-types.ts`            | The three built in note types (`vocab`, `basic`, `cloze`), their fields and card templates   |
| `src/note-fields.ts`           | Conditional editor sections and field access for all three note types                        |
| `src/content-quality.ts`       | Vocabulary context checks, search text and inspection wire schemas                           |
| `src/study-planner.ts`         | Shared deterministic Daily Study planning over core workload/FSRS inputs                     |
| `src/learning-plan.ts`         | Account plan settings and validation                                                         |
| `src/allocated-study.ts`       | Deterministic admission across language shares                                               |
| `src/card-plan.ts`             | The one note-to-card planner used by creation, import, preview and reconciliation            |
| `src/triage.ts`                | Triage choices over Note status, card faces, sweep order and next position, wire schemas     |
| `src/learning-waves.ts`        | Waves of 50 Notes per Deck, Unsure first inside a wave, as admission ranks and summaries     |
| `src/direction-progression.ts` | Progressive directions: per-Note ladder status and what opens now, shared by server and UI   |
| `src/note-recency.ts`          | Timestamp/ID browse ordering and captured recent-page cursors, separate from learning orders |
| `src/import-parse.ts`          | JSON, CSV, TSV, text and Anki-text parsing, mapping and row diagnostics                      |
| `src/prompt.ts`                | Reads and fills the three canonical card-generation prompt variants                          |
| `src/text.ts`                  | Term normalization, note identity and example-word checks                                    |
| `src/languages.ts`             | Supported language codes and CEFR levels                                                     |
| `src/deck-settings.ts`         | Collection settings schema, defaults, and inheritance from ancestor folders                  |
| `src/preferences.ts`           | Locale, theme, plan, time zone, day cutoff hour                                              |
| `src/password.ts`              | The password policy: ten character floor, the small list of the worst ones                   |
| `src/recovery-code.ts`         | The recovery code alphabet, grouping, and how a typed one is read back                       |
| `src/i18n/`                    | `en.ts`, `ru.ts` and `translate`. Every user visible string, in both languages               |

### The wire contract (`src/api/`)

Both ends validate against these, so a request the server would refuse is one the client refuses first,
offline, without a round trip to find out. The api's OpenAPI document is generated from the same
objects, which is what stops it drifting away from the code.

| File         | Holds                                                                         |
| ------------ | ----------------------------------------------------------------------------- |
| `common.ts`  | Ids, instants, cursors, page sizes: the pieces every other schema is built of |
| `errors.ts`  | Every error code, and the status each one is answered with                    |
| `decks.ts`   | Deck shapes, the tree with its counts, create, update, move, reorder          |
| `notes.ts`   | Note shapes, the browse query, create, update, bulk status                    |
| `cards.ts`   | Card shapes, the due query, unlocking a direction                             |
| `study.ts`   | Daily Study session requests/results, presets, and imports                    |
| `reviews.ts` | Submitting an answer, recent-answer Undo, batches, and what comes back        |
| `sync.ts`    | The revision stream, and what a client may push for each kind of row          |
| `account.ts` | Who is signed in, preferences, and leaving                                    |
| `auth.ts`    | Registering, signing in, recovery codes, TOTP, verification and reset         |

## packages/config

| File                                                         | Holds                                                  |
| ------------------------------------------------------------ | ------------------------------------------------------ |
| `tokens.css`                                                 | Design tokens. The only place a color value may appear |
| `eslint.base.js`, `prettier.config.js`, `tsconfig.base.json` | Shared tooling config                                  |

## apps/api

Hono on the Node runtime, deployed to Vercel Functions. Drizzle over Postgres on Neon.

### Entry and middleware

| File                    | Holds                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`          | The Vercel entry point. Creates the Hono instance, because the builder requires it here                                   |
| `src/create-app.ts`     | `registerRoutes` builds everything from the environment, `mountCollection` mounts the routes onto parts a test can supply |
| `src/dev.ts`            | Local start. Reads `.env` before anything else runs                                                                       |
| `src/env.ts`            | Environment parsing and validation                                                                                        |
| `src/auth.ts`           | Better Auth setup, over the authentication connection. Do not hand roll sessions or password hashing anywhere else        |
| `src/mailer.ts`         | The `Mailer` interface, `LogMailer`, and the variable that chooses. No provider is configured                             |
| `src/context.ts`        | `requireSession`: refuses anything without one, hands the rest their repositories                                         |
| `src/errors.ts`         | `ApiError`, the mapping from thrown things to codes, and the one response shape                                           |
| `src/validation.ts`     | `readBody`, `readQuery`, `readParams`. Nothing reaches a handler unparsed                                                 |
| `src/rate-limit.ts`     | The limiter, counting in Postgres. The four rules live here too                                                           |
| `src/serialise.ts`      | Rows into what goes over the wire, and the deck tree with its counts rolled up                                            |
| `src/note-cards.ts`     | Applies shared opening-card and edit-reconciliation plans to the database                                                 |
| `src/openapi.ts`        | The api described, generated from the schemas in `packages/shared`                                                        |
| `src/testing/server.ts` | The real routes over the real database, behind a stubbed session. Only the session is replaced                            |

### Authentication (`src/auth/`)

What Neuron adds to Better Auth. Everything here runs on the authentication connection, so none of it is
reachable from a route handler.

| File                 | Holds                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `plugin.ts`          | The Better Auth plugin: recovery endpoints, the registration guards, the password policy hook     |
| `recovery-codes.ts`  | Generating, hashing, counting and spending the ten account recovery codes                         |
| `hashing.ts`         | One set of argon2id parameters for every secret, and the constant time miss for unknown addresses |
| `registration.ts`    | The per address daily cap on successful registrations                                             |
| `totp-replay.ts`     | Which step a code came from, and claiming it so the same code cannot be used twice                |
| `reset-tokens.ts`    | Storing the password reset token as a digest instead of in the clear                              |
| `testing/harness.ts` | A real server, a real cookie jar, and the helpers the authentication tests share                  |

The tests next to these are the only ones that do not stub the session: `registration.test.ts`,
`sessions.test.ts`, `recovery.test.ts`, `totp.test.ts`, `email-verification.test.ts`,
`account-deletion.test.ts`, `admin-reset.test.ts`.

### Routes (`src/routes/`)

One file per resource. Every handler reaches the database only through the repositories the session
middleware put on the request, and answers only in the shape `src/errors.ts` decides.

| File         | Endpoints                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `decks.ts`   | The tree with its counts, create, rename, settings, move, reorder, soft delete, restore                            |
| `notes.ts`   | Browse with filters and a cursor, create (also `offline-create`), edit, move, bulk status, triage, delete, restore |
| `cards.ts`   | What is due, suspend, unsuspend, reset, and opening a direction under `/notes/:id/cards`                           |
| `study.ts`   | Daily Study, progress, Card history, presets and imports                                                           |
| `reviews.ts` | Answers, batches and append-only recent Undo. Recomputes rather than believing the client                          |
| `sync.ts`    | `GET /sync` by revision, `POST /sync` as one transaction                                                           |
| `account.ts` | Who is signed in, preferences, and leaving                                                                         |

`src/learning-progress.ts` derives activity, grouped progress, workload and recall from a read-only snapshot.

### Schema (`src/db/schema/`)

`index.ts` exports the tables, `USER_OWNED_TABLES`, `AUTH_TABLES`, `WRITE_ORDER` and the two
lists of `user` columns the application role may touch, so a new table cannot be silently left out of
the checks that prove isolation works.

| File                     | Tables                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.ts`                | `user`, `session`, `account`, `verification`, `two_factor`, `recovery_codes`, `registration_counts`. Reached over a second connection, as a role of their own |
| `decks.ts`               | `decks`. Immutable Folder/Deck kind discriminator; ancestors stored as an array for subtree queries                                                           |
| `notes.ts`               | `notes`. The fact, with all its fields                                                                                                                        |
| `note-types.ts`          | `note_types`. Built in types belong to nobody, so this has its own policy                                                                                     |
| `cards.ts`               | `cards`. One review direction of a note, with its FSRS state                                                                                                  |
| `reviews.ts`             | `reviews`. Append-only answers and cancellation events with captured predecessor state                                                                        |
| `study.ts`               | `study_presets`, `import_batches`                                                                                                                             |
| `sync.ts`                | `sync_conflicts` and immutable `sync_receipts`. Losing versions and exact-delivery outcomes                                                                   |
| `rate-limits.ts`         | `rate_limits`. Counters only, no user data, reachable through one function                                                                                    |
| `columns.ts`, `owned.ts` | Shared column builders: the id, timestamp and `user_id` columns every owned table carries                                                                     |

### Repositories (`src/db/repositories/`)

The only way into the database. No exported function takes a bare handle, no method takes a user id.
The user is supplied once when the set is built. Do not write ad hoc queries in route handlers.

| File                     | Holds                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `index.ts`               | `createRepositories(db, userId)`, the `Repositories` interface, `transaction`                             |
| `session.ts`             | `nameUser`, `transactionRunner`, `nextRev`. Names the user on the transaction so the policies can compare |
| `decks.ts`               | Deck tree operations, reorder, restore, `DeckCycle` and `DeckNotFound`                                    |
| `collection-renames.ts`  | Entity-revision rename commands, account write lock and immutable exact-delivery receipts                 |
| `notes.ts`               | Note create/edit, browse, duplicates, bulk actions, moves and restore, `UnknownNoteType`                  |
| `possible-duplicates.ts` | Read-only normalized-term groups and member pages over live account-owned collection ancestry             |
| `content-quality.ts`     | Read-only vocabulary counts and bounded pages with live ancestry                                          |
| `collection-notes.ts`    | Note content commands and device-created Notes: immutable retries, safe Card reconciliation               |
| `note-types.ts`          | The built in types, and turning a type id into the name the wire carries                                  |
| `cards.ts`               | Card reads including the due query, the per deck counts, suspend, reset                                   |
| `reviews.ts`             | Recording a review, idempotent by id, and reading a log that respects a reset                             |
| `study.ts`               | Presets, retry-safe import batches, summaries and batch undo                                              |
| `progression.ts`         | The only writer of ladder-opened Cards: after answers, on Undo, and the planning sweep, under the lock    |
| `triage.ts`              | Triage list under a Folder or Deck, and decisions applied under the write lock, never on studied Notes    |
| `sync.ts`                | The revision stream out, and the merge coming in                                                          |
| `account.ts`             | The user's own row: preferences, and soft deleting a collection                                           |
| `mapping.ts`             | Converts between database rows and `packages/core` types (`toReviewLog`, rating words)                    |

### Database plumbing (`src/db/`)

| File                                             | Holds                                                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| `client.ts`                                      | `createDb` for the application role, `createAuthDb` for Better Auth    |
| `health.ts`                                      | `readDatabaseTime`, used by `/db-check`                                |
| `compatibility.ts`                               | Runtime role and schema compatibility used by builds and health        |
| `stable-id.ts`                                   | Deterministic ids for seeded and built in rows                         |
| `system-note-types.ts`                           | The built in note type rows                                            |
| `tooling.ts`                                     | Shared helpers for the scripts below                                   |
| `migrate/main.ts`                                | Applies migrations                                                     |
| `release/`                                       | Verifies the migration journal and restricted release connections      |
| `seed/main.ts`, `seed/data.ts`                   | Seeds a database with sample decks and notes                           |
| `role/main.ts`                                   | Gives both restricted roles a password and writes their connections    |
| `erase/main.ts`                                  | The only code that removes a review. Runs as the owner, thirty days on |
| `admin/reset-password.ts`                        | `pnpm admin:reset-password`. The last way in, run by hand as the owner |
| `bench/main.ts`                                  | Measures the due query, which is how the index was chosen              |
| `test-db/main.ts`                                | Prepares the Neon `test` branch                                        |
| `testing/database.ts`, `testing/global-setup.ts` | Test harness. Wipes the test database before each run                  |
| `isolation.test.ts`                              | Proves what each role can and cannot reach, straight at the database   |

Migrations are in `drizzle/`, numbered. `0002_isolation.sql` is the row level security one,
`0005_auth_isolation.sql` is the split into two roles, and `0007_auth_rework.sql` puts the recovery codes
and the two factor secrets on the authentication side of that split.

`src/db/integrity/` owns the read-only, account-bound Database Integrity Doctor and its bounded replay.
Operator commands, coverage and limits are in `docs/database-integrity-doctor.md`.

## apps/web

React 19 on Vite, deployed as `neuron-web`. Every request goes to the origin the page came from.
`vercel.ts` sends `/api` to production in a production deployment and to the api preview for the same
Git branch in a preview deployment. The Vite proxy does the same in development. An absolute url to
the api anywhere in browser code would cost the session cookie.

### The frame (`src/app/`)

| File                   | Holds                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| `shell.tsx`            | The layout every signed in screen sits in, and the navigation bar along the bottom of a phone |
| `session-gate.tsx`     | Asks the api who is signed in, and tells apart no session, a recovery session, and no server  |
| `preferences-sync.tsx` | Adopts the account's theme and language, but only on a device that never chose                |
| `failure.tsx`          | What a thrown component and an unknown address look like. Never a stack trace                 |

### Screens (`src/features/`)

| Path                                            | Holds                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `auth/sign-up.tsx`                              | Registering, then the ten codes, which it does not navigate away from                             |
| `auth/sign-in.tsx`                              | Email and password, and the hand off to the second factor when there is one                       |
| `auth/recovery.tsx`                             | Signing in with a code, then the new password that session owes                                   |
| `auth/recovery-codes.tsx`                       | The codes, the warning, copy, download, and the box that has to be ticked. Held across a reload   |
| `auth/two-factor.tsx`                           | The six digit challenge, with the lost phone codes on the same screen                             |
| `auth/code-input.tsx`                           | One field, not six boxes: it takes a paste and submits itself when full                           |
| `auth/password-field.tsx`                       | The policy from `packages/shared`, judged when leaving the field rather than on every keystroke   |
| `settings/settings.tsx`                         | Theme, language, password, codes, the second factor, and leaving                                  |
| `settings/pending-renames.tsx`                  | Account-bound saved names, delivery status, original versions and explicit conflict recovery      |
| `settings/pending-notes.tsx`                    | Saved Note versions, delivery states and explicit conflict recovery                               |
| `settings/pending-creations.tsx`                | New Notes the server could not add: choose a Deck, copy, or archive                               |
| `settings/pending-reviews.tsx`                  | Grouped Study delivery status, one retry/recovery action and retained rejected-session recovery   |
| `settings/pending-practice.tsx`                 | Practice kept on two devices or for a missing Deck: leads to the choice or discards on request    |
| `settings/offline-access.tsx`, `saved-work.tsx` | Offline & sync: one status, decisions only, what works offline; when work counts as settled       |
| `settings/totp.tsx`                             | Enrollment in three steps that cannot be skipped, and removal                                     |
| `library/library.tsx`                           | Folder navigation and tree disclosure, leaf decks, creation, moves, defaults and soft deletion    |
| `library/library-tools.tsx`                     | The Library's search entry and its Recent, Tags & Sources and Checks buttons                      |
| `library/library-checks.tsx`                    | The Checks list, and `CheckBack` for the three check screens                                      |
| `library/search-scope.tsx`, `scope-select.tsx`  | Notes or Folders & Decks search switch; a labelled "Look in" scope select                         |
| `library/collection-search*.ts(x)`              | Collection name search, flat path index, measured results, history return and `useCollectionHead` |
| `library/note-categories.tsx`                   | Read-only Tags & Sources discovery, measured value rows and entry into filtered Notes             |
| `library/deck-dialogs.tsx`                      | Deck naming with required languages, move picker, language and level settings                     |
| `library/collection-picker.tsx`                 | Hierarchy-aware deck destination picker                                                           |
| `library/collection-path.tsx`                   | `CollectionBack` (Back to the parent) and `CollectionLocation` (the path line under a title)      |
| `today/today.tsx`                               | What is due, what is new, and the estimate that says "about"                                      |
| `progress/`                                     | Progress and workload report, Personal Learning Plan settings, and history in the Note editor     |
| `today/study.tsx`                               | Local Daily Study reveal/advance, interval previews, verified answers, Undo, and completion       |
| `today/practice.tsx`                            | Schedule-free configurable field practice with repeated learning rounds                           |
| `notes/note-list.tsx`                           | Virtualized note browse, search, filters, sorts and selection                                     |
| `notes/possible-duplicates.tsx`                 | Scoped duplicate inspection, account-visit return state and measured virtual rows                 |
| `notes/content-quality.tsx`                     | Vocabulary checks and filters; quality-rows.tsx holds measured editor-return rows                 |
| `notes/note-editor.tsx`                         | Online creation, durable existing-Note content autosave and Card preview                          |
| `notes/note-field.tsx`, `notes/note-header.tsx` | Shared field labels/value presentation and Note header/breadcrumbs for editing and reading        |
| `notes/read-only-note.tsx`                      | Conditional read-only field/header composition                                                    |
| `notes/note-selection.tsx`                      | Bulk known, move, tag and delete actions                                                          |
| `notes/card-preview.tsx`                        | The cards a note will keep, add or remove                                                         |
| `notes/triage.tsx`                              | Triage sweep, Undo, decisions list, completion and the Deck entry                                 |
| `notes/learning-wave.tsx`                       | The Deck's current wave from the default plan, and the `showsWave` rule Today shares              |
| `notes/note-directions.tsx`                     | A Note's directions: open, next, why locked, and Open now                                         |
| `import/import-screen.tsx`                      | Parse, map, preview, deduplicate, chunk, resume, finish and undo an import                        |
| `import/import-drafts.ts`                       | Local drafts/checkpoints; `use-import-draft.ts` owns autosave and navigation                      |
| `import/prompt-dialog.tsx`                      | Prompt variant, substituted deck context, example and clipboard action                            |

### The design system (`src/ui/`)

Radix primitives styled with the tokens. No prebuilt kit: they carry a look, and this should not have
one that somebody recognises. `docs/design-system.md` is the reference and `/dev/components` draws
every one of these in every state.

| File                                      | Holds                                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `button.tsx`                              | Primary, quiet, text, destructive. 44 px tall at the smallest, 48 when it fills a form  |
| `page-header.tsx`                         | Every screen's head: Back and actions, title, optional location and one description     |
| `read-only-slot.tsx`                      | Recognizable unavailable control regions without measured empty slots                   |
| `server-controls.tsx`                     | Stable server-action regions with accessible restrictions and contextual feedback       |
| `collection.tsx`                          | Shared opaque hierarchy surfaces and Folder/Deck identities for Library and pickers     |
| `disclosure.tsx`                          | The one inline disclosure and `Fold`, both growing on a grid track with a content fade  |
| `input.tsx`, `textarea.tsx`, `select.tsx` | The fields. Sixteen pixels of text, or iOS zooms the page on focus                      |
| `form-field.tsx`                          | The label, the hint, the error, and the wiring between them                             |
| `range.tsx`                               | A rail, a filled portion, one white disc. The fill is handed to css as `--track`        |
| `segmented.tsx`                           | Native radios with a thumb that slides. Replaces radios everywhere                      |
| `switch.tsx`, `checkbox.tsx`              | A capsule and a white disc; a choice row drawn with that switch, partial half way       |
| `card.tsx`                                | `Card`, `Panel`, `RowGroup`, `GroupLabel`. The depth ladder made visible                |
| `row.tsx`                                 | `Row`, `TreeRow`, `TreeChildren`, `DenseRow`. One shape, three uses                     |
| `swipe-delete.tsx`                        | Continuous note-row reveal and committed release-to-delete gesture                      |
| `chip.tsx`, `progress.tsx`                | Four chip tones and no others; a line that fills on `transform`                         |
| `dialog.tsx`                              | Takes `dismissable`. `false` is what makes the recovery codes screen impossible to skip |
| `toast.tsx`                               | Short confirmations, above the bottom bar and above the home indicator                  |
| `sheen.tsx`                               | The specular streak that travels on a glass layer as content scrolls under it           |
| `states.tsx`                              | Skeleton, empty and error. A list never renders as a blank area                         |
| `spinner.tsx`                             | For a control that is waiting. A screen gets a skeleton instead                         |

### The wiring (`src/lib/`, `src/i18n/`, `src/theme/`)

| File                                              | Holds                                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `lib/api.ts`                                      | One request, the error envelope unpacked, and the code turned into a message key                  |
| `lib/auth-client.ts`                              | Better Auth over the same origin, and its own codes mapped onto the shared ones                   |
| `lib/account.ts`                                  | Who is signed in. One query, and the session check for the whole app                              |
| `lib/decks.ts`                                    | The tree in one request, and adding up the roots                                                  |
| `lib/notes.ts`                                    | Note queries, writes, bulk actions and batched duplicate lookup                                   |
| `lib/possible-duplicates.ts`                      | Bounded duplicate reads and conservative complete-download term index                             |
| `lib/content-quality.ts`                          | Bounded inspection reads and transient views of the existing complete download                    |
| `lib/note-categories.ts`                          | Bounded metadata pages with account-bound local fallback and separate server/local cursors        |
| `lib/study-plan.ts`                               | Early authoritative default plan and account/revision/time compatibility for reuse                |
| `lib/prompt.ts`                                   | Build-time import of `docs/card-generation-prompt.md`                                             |
| `lib/dialog-state.ts`                             | Resets dialog-local state whenever the dialog opens                                               |
| `lib/deployment-api-origin.ts`                    | Maps a web deployment to the matching api environment and fails closed for previews               |
| `lib/storage.ts`                                  | Local storage that cannot throw, because Safari's private mode does                               |
| `lib/collection-db.ts`                            | Versioned account-scoped IndexedDB stores, atomic pull pages/cursors and cache recovery           |
| `lib/collection-read.ts`                          | Shared-schema offline collection projections for existing React Query reads                       |
| `lib/collection-outbox.ts`                        | Atomic rename intents, exact retry/acknowledgement and retained conflict recovery                 |
| `lib/note-outbox.ts`                              | Durable raw/valid Note drafts, frozen deliveries, acknowledged successors and explicit recovery   |
| `lib/note-creation.ts`                            | New Notes saved on the device, form drafts, exact delivery and Deck recovery                      |
| `lib/review-outbox.ts`                            | Durable immutable answer/cancellation intents, batched causal exact delivery and session recovery |
| `lib/review-intent.ts`                            | Pure validation of existing immutable Review/Undo intents, shared with local planning             |
| `lib/practice-outbox.ts`                          | Per-Deck Practice records in `meta`, exact delivery, refusal settling and the learner's choice    |
| `lib/triage.ts`                                   | Triage list read with offline fallback, device-saved decisions in `meta`, batched delivery        |
| `lib/learning-waves.ts`                           | The waves of the last plan made in this visit, kept per account; the Deck card never plans itself |
| `lib/offline-study.ts`, `offline-study-worker.ts` | Account/visit-bound local planning worker and atomic reads of the existing stores                 |
| `lib/offline-study-snapshot.ts`                   | Download authority, pending event replay, conservative admission and shared planner inputs        |
| `lib/collection-transport.ts`                     | Collection GET fallback, confirmed transport loss and cancellation/account guards                 |
| `lib/capabilities.ts`                             | Shared local-access and validated server capability contract; operation-time authority checks     |
| `lib/offline.ts`                                  | Remembered-account boundaries, pull coordination, connectivity and local sign-out                 |
| `lib/collection-failure.ts`                       | Sanitized hydration-stage diagnostics without account identities or collection contents           |
| `lib/lifecycle.ts`                                | Retained content-free startup and foreground diagnostics, with an explicit local export           |
| `lib/pwa.ts`, `scripts/service-worker.mjs`        | Versioned shell registration, asset allowlist and non-disruptive worker lifecycle                 |
| `lib/viewport.ts`                                 | Where the on-screen keyboard is, as CSS variables a sheet is positioned against                   |
| `preferences/device.ts`                           | A preference that belongs to the device: read at import, applied before React                     |
| `preferences/sync.ts`                             | Tells the account row, one request at a time, and discards the answer                             |
| `preferences/glass.ts`                            | The three glass levels, and the ceiling the device puts on the chosen one                         |
| `preferences/motion.ts`                           | Whether movement is off, by the system's request or by hand                                       |
| `preferences/frame-rate.ts`                       | Samples the frames during a scroll and lowers the glass when they are bad                         |
| `i18n/locale.ts`                                  | Which language is on. The catalogue itself is in `packages/shared`                                |
| `theme/theme.ts`                                  | Which theme is on, and the copy of that rule `index.html` runs first                              |
| `theme/use-theme.ts`                              | The theme as a device preference, and the hook that reads it                                      |
| `styles/global.css`                               | Tailwind wired to the tokens, the glass primitive, the keyframes, the control craft               |
| `vercel.ts`                                       | Same-origin api rewrites for production, preview branches, and local Vercel builds                |
| `scripts/icons.mjs`                               | Draws the logo in `public/`: icon, favicon and home-screen PNGs, from the `--logo-*` tokens       |

### The gallery and the browser tests

| Path                                     | Holds                                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `src/features/dev/gallery.tsx`           | Every component in every state, both themes, all three glass levels           |
| `tests/gallery.spec.ts`                  | One screenshot of the gallery per width                                       |
| `tests/screens.spec.ts`                  | The screens in both themes at 375 and 1440, with the api answered by fixtures |
| `tests/motion.spec.ts`                   | Computed durations under reduced motion, and what may be transitioned         |
| `tests/00-note-list-performance.spec.ts` | Note-list and library scroll budgets under a throttled phone-sized browser    |
| `tests/fixtures.ts`                      | The api answers and the device preferences the browser tests run against      |
| `tests/triage.spec.ts`                   | Triage flows: batching, Undo, reload, list, keyboard, completion, offline     |
| `tests/learning-waves.spec.ts`           | Wave card states on the Deck screen and the wave label in Today's rows        |

Account export: `packages/shared/src/account-export.ts` owns the versioned JSON Lines envelope and
streaming delivery validator. `apps/api/src/db/repositories/account-export.ts` owns field allowlists
and the read-only snapshot; `apps/api/src/routes/account-export.ts` streams it behind the account
session. `apps/web/src/features/settings/account-export.tsx` and `apps/web/src/lib/account-export.ts`
own preparation, account-bound validation and file delivery. The contract and acceptance steps are in
`docs/account-export.md`.

## Documentation

| File                              | Holds                                                                                          |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| `docs/STATE.md`                   | Current phase, open threads, decision log. Read this first                                     |
| `docs/ROADMAP.md`                 | Product direction, committed milestone order, backlog and maintenance policy                   |
| `docs/architecture.md`            | Why the structure is what it is, and the known limitations                                     |
| `docs/algorithm.md`               | FSRS and the workload manager explained in full, with the simulator results                    |
| `docs/design-system.md`           | The visual system: tokens, inventory, motion, glass, the words, the checklist                  |
| `docs/card-generation-prompt.md`  | Canonical prompt and import output contract used by the web build                              |
| `docs/design-principles.md`       | A pointer to the file above. The phase 5 values in it are all wrong now                        |
| `docs/copy-audit.md`              | Every interface string in both languages, and what looks wrong with it                         |
| `docs/offline-collection.md`      | Local-first reads, durable renames/Note edits, account/shell boundaries and safe recovery      |
| `docs/possible-duplicates.md`     | Read-only duplicate equality, visibility, pagination, downloaded provenance and acceptance     |
| `docs/content-quality.md`         | Vocabulary checks, counts, downloaded provenance, measurements and acceptance                  |
| `docs/recent-notes.md`            | Recent Note timestamp semantics, live pagination, pending work and installed-device acceptance |
| `docs/offline-study.md`           | Admitted offline Study, durable Review/Undo guarantees, recovery and physical acceptance       |
| `docs/interaction-performance.md` | Stabilization diagnosis, matched browser measurements and device acceptance limits             |
| `docs/assets/*.svg`               | Charts produced by `sim/main.ts`                                                               |

Collection recovery additions: `apps/api/src/db/repositories/purge.ts` owns irreversible deletion and
server impact counts; `restoration.ts` owns operation-scoped subtree restoration. In the web Library,
`collection-picker.tsx` renders clean names and secondary paths, `deleted.tsx` renders recovery
hierarchies and note dependencies, and `purge-action.tsx` owns irreversible confirmation.

### Persistent learning and scoped sessions

- `packages/shared/src/practice.ts`: validated run/commands and pure Practice reconciliation/reducer.
- `packages/shared/src/study-scope.ts`: live leaf Deck selection from authoritative parent links.
- `apps/api/src/db/schema/practice.ts`: versioned runs and immutable restart receipts (migration 0015).
- `apps/api/src/db/repositories/practice.ts`: account-isolated persistent Practice with version conflicts.
- `apps/api/src/db/repositories/reviews.ts`: restart events and canonical card projection.
- `apps/api/src/routes/study.ts`: shared workload planning, target-language sessions and per-Deck summaries.
- `apps/web/src/lib/practice.ts`: per-Deck Practice store over the device record, local/server pool.
- `apps/api/src/db/repositories/practice.test.ts`: exact retries, offline sequences, conflicts, RLS.
- `apps/web/src/lib/learning-navigation.ts`: route-owned learning history and entry-context exits.
- `apps/web/src/features/today/study-draft.tsx`: account-visit Study setup draft and sitting boundaries.
- `apps/web/src/features/today/study-scope.tsx`: temporary leaf Deck selection through Folder ancestry.
- `apps/web/src/features/today/card-display.tsx`: session-local meaning/support choices and semantic reveals.
- `apps/web/src/features/notes/deck-menu.tsx`: the Deck options menu: study skills, the Deck's checks, participation and restart.
- `apps/web/src/features/notes/deck-languages.tsx`: the Deck screen line for a Deck without both languages, and Set languages.
- `apps/web/src/ui/learning-card.tsx`: common reading surface for Daily Study and Practice.

- `packages/core/src/workload/availability.ts`: exact learning-step and study-day review admission.
- `packages/core/src/fsrs/review-seed.ts`: deterministic seed shared by local and server answers.
- `apps/web/src/ui/mode-header.tsx`: equal-slot Study/Practice navigation and progress.
- `apps/web/src/ui/review-time.tsx`: local absolute and relative review timing.
- `apps/web/src/ui/completion-progress.tsx`: restrained Practice completion ring.
- `apps/web/src/features/notes/practice-entry.tsx`: persistent Deck Practice summary entry.

Rich Study and interaction responsiveness:

- `packages/shared/src/typed-answer.ts`: conservative local production feedback, separate from ratings.
- `apps/web/src/features/today/listening-prompt.tsx`: target-language speech playback and fallback.
- `apps/web/src/lib/speech.ts`: deterministic compatible system voices and device-local preference.
- `apps/web/src/features/today/listening-setup.tsx`: Deck-language recovery and system voice preview.
- `apps/web/src/lib/entity-writes.ts`: per-client serialization of overlapping entity writes.
- `apps/web/src/lib/note-projection.ts`: shared optimistic Note/page/count patches and inverse rollback.
- `apps/web/src/lib/deck-projection.ts`: field-local Deck name/settings patches and rollback.

Learning response and acceptance:

- `apps/web/src/ui/typed-response.tsx`: local answer submission and accessible aligned feedback.
- `apps/web/tests/learning-live.spec.ts`: opt-in real-database activation, rating and Practice journeys.
- `apps/web/tests/rich-study.spec.ts`: renderer, visual-viewport and held-request responsiveness coverage.

Slipping cards (Phase 9.3, problem cards; `docs/problem-cards.md`):

- `packages/shared/src/problem-cards.ts`: policy thresholds, reasons, recovery and the `reps` bound.
- `packages/shared/src/api/problem-cards.ts`: query, per-order value cursors, history/counter evidence.
- `apps/api/src/db/repositories/problem-cards.ts`: candidates by `reps`, counted-history aggregate,
  page-only explanation; `apps/api/src/routes/cards.ts` serves it as `GET /cards/problems`.
- `apps/web/src/lib/problem-cards.ts`: pages, lapse-only downloaded projection, set aside/resume.
- `apps/web/src/features/notes/problem-cards.tsx`, `problem-card-rows.tsx`: filters, evidence and
  schedule rows, editor return.
- `apps/web/tests/problem-cards.spec.ts`, `apps/api/src/routes/problem-cards.test.ts`: browser and
  PostgreSQL/RLS coverage.
