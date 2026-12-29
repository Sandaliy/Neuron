# Project state

Where the project stands now, short enough to read at the start of every session. History lives in git
and in the domain documents; this file says what is true today and what is next. Rewrite a section when
it stops being true instead of appending to it.

Last updated: 2026-12-29 (iPhone keyboard acceptance).

## Release

Phases 0 to 8.6, the 2026-10-30 quality pass, offline Practice, offline Import preparation, offline
Note and Folder/Deck creation, Phase 9.0 triage and Phase 9.1 learning waves are on protected `main`.
Browser verification (#70) preserves literal focused filters and removes only the three duplicate
desktop swipe executions. Deleted browsing (#75) adds search, sorting and bounded recovery windows.
Find Notes (#76) adds account-wide Library search with live collection visibility. The product has:

- Daily Study with deterministic time-based planning, explainable new-card admission, current-session
  Undo and durable answers that survive offline sittings, reload and lost responses.
- Practice: configurable, schedule-free, persistent per Deck.
- Writable Folders/Decks/Notes, import with resume and undo, soft deletion with Deleted/Restore.
- Library Find Notes searches across live Decks and names their locations. Search, filters, sort and
  list position survive a visit to the Note editor. Complete downloaded collections support local
  search, with the same query retained when the account reconnects.
- Library Tags & Sources discovers exact saved values with live Note counts and opens the filtered
  Note browser. Tags use each Deck's resolved learning language. Sources remain account-wide.
  A complete download counts the same local Note projection, including device-saved work.
- Possible duplicates (#80) adds read-only normalized-term groups beside Tags & Sources (#79).
  Both retain their Library entries, editor return state and complete-download projection. Groups and
  members use bounded account-scoped reads; inspection changes no Note, Card or Review identity.
- Content checks (#89) inspects vocabulary example pairs and optional context with bounded
  account/RLS reads, filters, editor return and complete-download inspection. The owner accepted
  the shown visual references on 2026-11-06; installed-iPhone acceptance remains open.
- Library Find Folders & Decks searches collection names at every depth, including collapsed Folders.
  Results show kind and full location; opening a collection and returning keeps the query, measured
  list position and keyboard focus. A complete download supports immediate offline search. Pending
  creations keep their saved-on-device identity and cannot open dependencies before synchronization.
- Deleted searches Note content and original locations or collection names and hierarchy. Recovery
  retains supporting ancestors, parent requirements and permanent-deletion confirmation. Large lists
  use measured virtual rows with keyboard and dialog continuity.
- Offline: a complete downloaded collection browses, renames, edits existing Notes and plans Study
  locally. Answers, renames and Note edits travel through account-bound outboxes with exact retries and
  retained conflicts. Practice runs offline with durable ordered delivery and explicit two-device
  conflict choice. Import preparation works offline with account-local drafts and resumable delivery
  checkpoints; applying an Import still requires a connection. Settings > Offline & sync shows saved
  work and recovery.
- Offline creation: new Notes save into downloaded Decks and new Folders/Decks into downloaded Folders.
  Each keeps one device-chosen id and is delivered once; the server makes Note Cards. A pending Folder
  or Deck holds nothing until the server has it: no Notes, no children, no moves.
- Triage (9.0): a Deck with 20 or more Notes offers a sweep that marks Notes Known, Unsure or New, with
  Undo, a decisions list and resume. Known is the `known` status; Unsure and New are a mark beside an
  active status (migration 0018). Triage writes no Card or Review and skips Notes with an answered Card.
- Learning waves (9.1): a Deck's Notes in Study are cut into waves of 50 in source or frequency order, Unsure first
  inside each wave. The time-based throttle still decides how many start. The Deck screen shows the
  current wave, what Study lets in today or why it lets in none, when the next wave starts and what waits
  after it; Today's rows name the wave instead of every new Note.
- Progressive directions (9.2, PR #86): a vocabulary Note starts
  with the ladder's opening direction; Recall opens at 14 days of Recognition stability and Typing at 21
  days of Recall stability, inherited from the Deck chain. The server opens them with the answer that
  qualifies, once, under the account lock; Study planning catches up existing learners. Undo takes back
  only an untouched direction its answer opened. Opened directions are new Cards under the throttle,
  ahead of new Notes in wave order. The Note screen's Directions section shows what is open, what comes
  next and why the rest wait, with Open now for each locked direction. Migration 0020. See
  "Progressive directions" in `algorithm.md`.

- Slipping Cards (9.3, PR #87) lists Cards with 3 or more lapses or
  frequent Again in their current learning history (Undo, restart and reset respected; each direction
  separate), explains each from its latest answers, opens the Note editor with list return, and sets a
  Card aside or resumes it through the existing schedule-preserving endpoints. A complete download
  lists the lapse rule from Card counters; Card writes need a connection. See `problem-cards.md`.
- Session recovery (#94): after a session expires, signing in again restores the app in the same tab.
  Each request carries the account the tab shows, so a tab left on one account cannot read or store
  another account's data after a second tab signs in elsewhere.
- Account export (#71): Settings downloads a private JSON Lines archive of synchronized learning data
  from one read-only snapshot under RLS, with explicit column allowlists, direction provenance and
  redacted purged rows. It is not an import or restore format. See `account-export.md`.
- Import hardening (#74): each chunk writes Notes and opening Cards in bulk in one transaction, with
  bounded revisions. Exact retries after a lost response change nothing, fill-blank merges commit a
  receipt with the edit, and Undo publishes tombstones in bounded revisions without touching Reviews.
  See `import-performance.md`.
- Deck languages: New deck asks for the language being learned and the translation language, filled
  in from the Folder when it has them, and Create waits for both, online and offline. A new Deck keeps
  both as its own settings. A creation an older app saved offline without languages still delivers
  once; an api from the previous release that refuses the new field makes the Deck wait, not fail.
  An existing Deck without both says so on its screen with Set languages; nothing else waits for it.
  No migration. See "Deck languages" in `architecture.md`.
- Two-factor setup holds its key when switching to an authenticator app. The QR and manual key occupy
  the same space in setup. The Practice card measures Known Notes with a zero-progress track before
  the first run.
- Logo (#102): the Rising dots N the owner chose on 2026-11-10 is the app icon, the 180 px iPhone
  home-screen icon, a 16 px grid favicon and the README header, all drawn by `scripts/icons.mjs` from
  the `--logo-*` tokens. See "The logo" in `design-system.md`.

Recent Notes (#81) adds Recently added (`createdAt`) and Recently changed (`updatedAt`) to Library's
existing Note browser, with dates, locations, filters and editor return. Migration 0019 adds read indexes
with no-wait locking and local execution/idle limits; runtime schema compatibility alone does not prove
these indexes were applied, so release verification also checks their journal hash and validity.
The category/duplicate journey commits its search and waits for Note rows before opening the editor.
Installed-iPhone acceptance remains open. See `recent-notes.md` for semantics and acceptance steps.

Not built: offline Import application, splitting problem Notes, mail delivery, a `sync_conflicts`
recovery screen.

Owner acceptance on the installed iPhone is the gate for interaction work. The last full acceptance was
Phase 8.4 (PR #53) and offline Study (PR #54/#55). PR #56 was not accepted: the app still felt slow,
inconsistent and cumbersome, which started the quality pass below. Everything since needs
installed-iPhone acceptance.

## Integration, merged 2026-11-01

| PR  | Commit    | What it changed                                                                                              |
| --- | --------- | ------------------------------------------------------------------------------------------------------------ |
| #66 | `6b9c6f2` | The seed creates canonical Cloze slots; a read-only tool inventories legacy slot-0 Cloze Cards.              |
| #67 | `7605770` | New Notes offline, delivered once under their own id.                                                        |
| #69 | `893a49c` | Triage, migration 0018. Offline triage leaves out unsent Notes and delivers after this device's Note writes. |
| #68 | `756a1f3` | New Folders and Decks offline. Note and Folder/Deck save failures keep separate messages.                    |
| #72 | `4e60772` | CI runs the 33 database test files (RLS, repositories, routes) that it used to skip.                         |

## Quality pass, merged 2026-10-30

| PR  | What it changed                                                                                                                                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #57 | api functions run in `fra1` next to the Frankfurt database instead of `iad1`. Every query used to cross the Atlantic: Study planning made about 21 sequential queries, 2.4 s. Production reads `fra1::fra1`, `/health` and `/db-check` answer 200.                                                                                                    |
| #58 | A Review delivery that fails without a server answer retries by itself (2, 5, 15, 30, 60 s). Today says "sending", "waiting" or "not accepted" instead of sending the learner to Settings.                                                                                                                                                            |
| #60 | One motion system (screens arrive by direction, dialogs, menus, toasts, card advance and Undo, disclosures and Library folders), no focus ring after a tap, choices drawn as switch rows, a faithful drag preview, Deleted and headers matching Library, readable toasts, dialog glass without the colour boost, a Study tap that waits for its plan. |
| #59 | This file, the browser test index, `test:screens:ci`.                                                                                                                                                                                                                                                                                                 |

## Next

Keyboard work through #118 is on `main`. The owner confirmed the positions in Study and Change
password on iPhone. Keyboard motion was choppy and the background flashed when closing the
dialog. Recheck motion in Safari and the Home Screen app using the scenarios below.

Merged and deployed on 2026-11-10: #98 (the tab pill moves on the press, tab screens preload, and an
iPhone edge-swipe Back no longer plays the app's own slide over Safari's; the swipe still needs a real
iPhone) and #100 (one page header, one Library search with four entries, a Deck options menu, and Note
rows with word and meaning first and place and day on one quieter line; approved by the owner).

Production moved to `https://neuron-learn.vercel.app`, a free Vercel address added to `neuron-web`.
`APP_ORIGIN` on `neuron-api` lists it first and keeps `https://neuron-web-parkour-clan.vercel.app`
and the preview pattern, so both addresses sign in. An installed iPhone app belongs to the address it
was installed from: its downloads and unsent offline work stay there, so the owner moves once nothing
is waiting in Settings > Offline & sync. No redirect from the old address until then.

Import groups source and draft controls, summarizes the duplicate check and gives Undo its own
place. PR #110 puts Copy the prompt beside the word list and gives Settings a direct app update
check. It also simplifies Practice setup, vocabulary lists, export and offline status.
Check Import, registration keyboard behavior and two-factor setup on the installed iPhone.
Collection and account refinements are on `main` (#106), and creation waits for the requested Folder
so New deck can prefill its languages from the right parent (#107).
Deck languages (#103) meets the prerequisite for additional
translations in `ROADMAP.md`.

The release backlog is integrated: Session recovery (#94), Progressive directions (#86), Slipping
Cards (#87), Account export (#71) and Import hardening (#74) are on protected `main`, deployed, with
production migrations and health checks passing. See `integration-status.md`. What remains is
installed-iPhone acceptance. The offline sync chaos harness exercises combined delivery faults
against the built PWA and disposable PostgreSQL, including real sign-in after session expiry; see
[Offline sync chaos testing](offline-sync-chaos.md).

Required CI finishes in five minutes (#95): independent checks run as parallel jobs and each browser
interaction project runs on six runners balanced by measured file duration. Keep it there without
dropping checks; see "The five-minute CI budget" in `apps/web/tests/README.md`.

1. Installed-iPhone acceptance of the integrated release: the scenarios in "Acceptance on the iPhone"
   below, then the quality pass and earlier offline features (screen and card motion, folders and
   disclosures, Study start after a setup change, offline Practice on two devices, offline Import drafts).
   Include Deleted search, category choices, long-list scrolling, parent-dependent restore and purge
   confirmation. Include Find Notes filters, editor return, downloaded results and reconnection.
   Include collection search with duplicate names, long paths, collection return and offline results.
   Include Tags & Sources counts, long values, keyboard/Back return, pending Note tags and creations,
   reconnection and account switching. Browser results do not replace installed-device acceptance.
   Include Possible duplicates alongside categories: cross-Deck terms, editor return, local edits,
   pending Notes, reconnection and account switching. See `possible-duplicates.md`.
2. Frequency rank for waves is on protected main (#108), with migration 0021. Deck options > Learning
   wave order defaults to Source order. Frequency rank uses saved Note ranks online and after a
   complete download syncs the Deck. Installed-iPhone acceptance remains open.
3. Accept progressive directions and Slipping Cards on the installed iPhone. Slipping-card thresholds
   need owner testing. Splitting needs an integrity-safe identity and history contract. Also accept
   Account export (download through Files/Share) and a large Import with Undo on the device.
4. Dark-theme depth: cards sit close to the canvas, and with Liquid glass on cards they render darker
   than it. A lighter glass attempt was rejected; any next attempt is shown as screenshots first.
5. A refused Review answer still pauses all new online Study. Narrowing that to the affected cards is a
   learning-semantics decision for the owner.
6. Phase 10 is on protected main (#109). Learning plan saves weekday minutes, carryover and optional
   language shares. Progress reports Study activity, recall, workload and recovery. The Note editor
   opens Card history. PR #110 refines the weekday editor and the activity and workload displays.
   Run the device scenarios in [Learning plan and progress](learning-plan.md).
7. Phase 11, product readiness, follows device acceptance. The roadmap lists mail, accessibility and
   performance, conflict and deletion operations, and public presentation.

## Acceptance on the iPhone

- Open Change password twice. Switch fields by tap and by the keyboard arrows. Type until the
  strength message changes, toggle visibility, then dismiss with Done. Check for a single
  smooth movement and a stable background. Close with the keyboard still up and check that
  the panel and dimming fade together. Repeat with New deck, registration and two-factor setup.
- In Study and Practice, type on a two-line question with suggestions on and off. Check the
  prompt, input and actions above the toolbar. Dismiss, reopen, drag off Check and submit with
  Return. Verify the draft survives until submission, then try Undo and the next card.
- Try a low Note field, Import text area and Library search. Check that the field clears the
  toolbar and that manual scrolling and text selection still work.
- Import a list of a few hundred words, sweep part of it in triage, mark some Unsure. The Deck screen
  shows Wave 1 with Unsure first, and Today's row says `wave 1: N new`. Study starts the Unsure words
  first; the number of new words matches what Today promised.
- Answer a session, return to the Deck: started rises, waiting falls. When reviews fill the minutes,
  the card says none comes in today and why.
- Import a shuffled frequency list with at least 51 Notes. Set
  Learning wave order to Frequency rank. Start Study and check that the lowest ranks start first
  within their triage priority. Download, go offline and check the order again. Reconnect and switch
  back to Source order.
- Offline: mark a word Known in triage, then open Today. It is not offered. Reconnect: the decision is
  sent and the plan agrees.
- Progressive directions: open a word answered a few times; Directions says when Recall opens and how
  many days Recognition holds now. Answer it Easy past 14 days and Undo: Recall comes and goes. Answer
  again, reload the Note: Recall is open, not started. The Deck card names next directions before the
  wave's new Notes. Offline: answer a qualifying word; Recall arrives after reconnecting, once.
- New deck at the top level: Create stays unavailable until a name and both languages are chosen.
  Inside a Folder with languages they are already filled in. Open an older Deck without languages:
  one line says so, Study and Practice still start, and Set languages makes the line go away.
- Offline: create a Deck, then a Note in an existing Deck. The new Deck opens nothing until it syncs;
  the Note is not in triage until the server has it. Reconnect: both arrive once.

## Open threads

- GitHub's repository sidebar still lists a second contributor (checked 2026-11-10). None of the 146
  commits on `main` has another author, committer or co-author line, and the contributors API lists
  only the owner, so the sidebar is a stale cache from before the #86/#87 rewrite (see
  `integration-status.md`). History needs no further rewrite; if the entry stays, GitHub Support can
  refresh it.

- Account export (#71) excludes device-only work and has no import or restore path. A real
  mid-stream session expiry and a 67.7 MB synthetic archive streamed correctly from PostgreSQL;
  installed-iPhone Files/Share acceptance remains open. See `account-export.md`.

- Content checks adds one schema-valid example-pair consistency check and three optional vocabulary
  enrichment checks. Owner visual acceptance is complete; installed-iPhone acceptance remains open.
  Rules, measurements and the device checklist are in `content-quality.md`.
- Practice/search interaction repair (#84, `7b6db0c`) is on protected `main`.
  It retains synchronous search drafts and search scroll position, adds Practice keyboard/focus support
  and guards the local intent/acknowledgement race, including Recent Notes #81 and its follow-up #83.
  Browser keyboard geometry cannot replace Home Screen iPhone/VoiceOver acceptance; performance
  evidence and remaining limits are in `interaction-performance.md`.

- Progressive directions: a direction opened by an answer and taken back by Undo on one device can
  still receive an answer another device made offline from an earlier download. That answer is kept as
  history on the deleted Card and the direction opens again (new identity) when it qualifies. The first
  plan after release opens what existing mature words owe, which can pause new Notes for some days.
  The sweep measured about 0.3 s with nothing to open at 25,000 Notes and 1.8 s to open 5,000
  directions. The Phase 10 candidate bounds forecast branch storage and computes only the 14 days
  needed for admission. The local 25,000-Card forecast took about six seconds in a synthetic run.
- Preliminary offline duplicate keys retain the inherited UTF-16 prefix difference from PostgreSQL
  for very long supplementary-Unicode terms. Server groups remain authoritative; see
  `possible-duplicates.md`. The existing normalization and Import contract are unchanged.
- Import hardening (#74): physical-device termination, eviction and near-limit memory during a
  large Import remain unverified on the installed iPhone. Browser runs on Chromium and mobile WebKit
  covered a lost response, frozen-ID convergence and Undo tombstones.
- Study passes over Cards whose Note no longer produces a displayable face, so a sitting can finish.
  Legacy cloze Cards at slot 0 can still count as ready, use a new-card place, or remain overdue.
- Local new-card admission offline is conservative over the last complete download and this device's
  events; it cannot see other devices' offline work. Reconnection keeps server authority.
- Hosted CI has shown one unreproduced desktop navigation scroll assertion and occasional Chromium
  context crashes. Assertions and failure artifacts are kept; see `interaction-performance.md`.
- The Preview database is one empty, long-lived Neon database shared by all previews.
- Dependency maintenance (#85, `0687ec3`) is on protected `main`. The installed tree fixes
  Nano ID, the retired Drizzle loader's esbuild and other compatible security updates. Eight audit
  findings remain: unused Better Auth features, trusted Vercel configuration validation on Zod 3,
  and lint-tool glob processing. Better Auth 1.7 needs an account-schema migration and stays deferred.
  See `dependency-security.md` for paths, scoped overrides and verification.
- Triage decisions not yet delivered are not listed in Settings > Offline & sync. The server plan has
  not heard of them; this device's offline plan applies them conservatively. See `offline-collection.md`.
- Legacy Cloze Cards at slot 0 are inventoried by `docs/legacy-cloze-assessment.md`, not repaired. The
  repair policy there needs owner approval before any migration.

## Where things are explained

| Topic                                                     | Document                     |
| --------------------------------------------------------- | ---------------------------- |
| Code locations                                            | `map.md`                     |
| Data model, security, deployment region, release ordering | `architecture.md`            |
| FSRS and workload                                         | `algorithm.md`               |
| Visual system, motion, words                              | `design-system.md`           |
| Offline collection and outboxes                           | `offline-collection.md`      |
| Offline Study, delivery and recovery                      | `offline-study.md`           |
| Slipping cards: policy, reads, offline, acceptance        | `problem-cards.md`           |
| Measured performance and its limits                       | `interaction-performance.md` |
| Browser tests by product area, and how to run them        | `apps/web/tests/README.md`   |
| Milestones                                                | `ROADMAP.md`                 |

## Decisions

| Date       | Decision                                                    | Why                                                         |
| ---------- | ----------------------------------------------------------- | ----------------------------------------------------------- |
| 2026-08    | Keep scheduling pure and deterministic in `packages/core`   | Browser and server projections must match while offline     |
| 2026-08    | Keep reviews append only                                    | Card state can be rebuilt from the review log               |
| 2026-08    | Require user context in repositories and RLS in Postgres    | User isolation must survive a route bug                     |
| 2026-08    | Use recovery codes and optional TOTP without Google sign in | The product has no mail or social identity provider         |
| 2026-08    | Keep theme and language device-first                        | Preference changes must not wait on the network             |
| 2026-09-03 | Protect `main`; deliver through `work/*` pull requests      | Production receives only checked changes                    |
| 2026-09-03 | Run screenshot CI on Windows                                | Baselines use the Windows runner's system fonts             |
| 2026-09-03 | One empty, long-lived Neon Preview database                 | Previews never touch production data                        |
| 2026-09-06 | Ship coherent user-value slices, not every task             | CI and deploy cost per change                               |
| 2026-09-11 | Folders organise; only leaf Decks own Notes                 | One hierarchy without mixed nodes                           |
| 2026-09-16 | Undo is an append-only cancellation event                   | Replay removes the target and keeps every later answer      |
| 2026-09-24 | Frame-rate and visual tests run on one worker               | CPU contention made them measure the runner                 |
| 2026-10-30 | api functions in `fra1`                                     | The database is in Frankfurt; a query costs one round trip  |
| 2026-10-30 | Screens animate their arrival by direction                  | Owner acceptance: navigation felt abrupt with no motion     |
| 2026-10-30 | Visual changes are shown to the owner before merging        | Two restyles in a row were rejected on sight                |
| 2026-11-01 | Triage is a mark beside status; Known is the `known` status | No second status model, no change to Study admission        |
| 2026-11-01 | Triage never classifies a Note with an answered Card        | Study's evidence outranks a pre-learning guess              |
| 2026-11-01 | New Notes get their id on the device, Cards on the server   | One identity across retries; schedules stay authoritative   |
| 2026-11-01 | Waves of 50 order new material; the throttle sets how much  | Finite and visible without a daily quota                    |
| 2026-11-01 | Unsure first inside its wave (owner decision)               | Settles uncertainty early, moves nothing past one wave      |
| 2026-11-01 | CI runs the database tests against PostgreSQL 17            | Green CI had been skipping every RLS and repository test    |
| 2026-11-05 | Directions open from the ladder's FSRS stability thresholds | Existing policy; no new score, thresholds stay Deck data    |
| 2026-11-05 | Only the server opens a direction, under the account lock   | One identity per direction across retries and devices       |
| 2026-11-05 | Opened directions go before new Notes inside wave order     | Owed work before new work; the throttle still sets how much |
| 2026-11-05 | Undo takes back an opened direction only while untouched    | History is never removed; lapses never close a direction    |
| 2026-11-05 | Slipping cards: 3 lapses, or Again in half of 4+ answers    | Current history only; visible, never acted on               |
| 2026-11-05 | Offline Slipping cards use only the lapse counter           | A download is not a verified Review history                 |
| 2026-11-11 | A new Deck stores both languages as its own                 | Its words keep their language when it moves                 |
| 2026-11-11 | Deck creation without any language is still accepted        | An older app's saved creation must not be lost              |
| 2026-11-11 | Older Decks without languages are flagged, not migrated     | No guessed language; nothing blocks Study or Practice       |
