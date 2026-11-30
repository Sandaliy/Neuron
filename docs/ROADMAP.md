# Neuron Product & Engineering Roadmap

## 1. Product north star

Neuron should make a large body of learning material feel finite, useful, and compatible with ordinary
life. A learner chooses how much time is available. The application uses evidence-based scheduling,
measured answer speed, and future-load forecasting to decide what fits. Returning after an absence should
produce a recovery plan, not a wall of overdue cards.

Vocabulary is the first proving ground, with English and German as the initial language priorities. The
same note-and-card model should also handle definitions, theory, formulas, dates, and contextual sentence
tasks. Material should move from an arbitrary source into clear notes, then into one or more study cards,
then through independent schedules without losing its history.

The intended experience is fast on a phone, understandable without studying a manual, reliable without a
network, and consistent across devices. Defaults should solve the common case. Deeper control should exist
when it earns its place, but the interface should not reproduce Anki's configuration burden.

## 2. Product principles

- **Mobile-first learning.** Core study and capture flows must work comfortably in transport, with one
  hand, a small screen, safe-area constraints, and an on-screen keyboard.
- **Fast local interaction.** Reveals, grades, navigation, and edits should respond locally. Network work
  must not make a study session feel remote.
- **Predictable workload.** Users choose minutes. New material enters only when its forecast cost fits.
- **Evidence-based scheduling.** FSRS remains the memory model unless real evidence supports a change.
  Product policy may shape workload without pretending to improve memory mathematics.
- **Graceful backlog recovery.** Absences pause new material and produce a bounded plan. Existing progress
  is not reset as punishment for returning.
- **Offline-first direction.** The browser should eventually hold the working collection and an outbound
  change queue, then synchronize safely when the network returns.
- **Reliable synchronization.** IDs, revisions, immutable reviews, replay, and conflict records must
  preserve facts and learning history across devices.
- **Strong data integrity.** User context, RLS, strict validation, append-only reviews, soft deletion, and
  transactional projections are product requirements.
- **Strong defaults without configuration overload.** Common study modes and progressive card directions
  should work without setup. Advanced controls should stay out of the main path.
- **Accessible and calm UX.** Both themes, keyboard access, visible focus, clear recovery text, reduced
  motion, and non-color cues are part of completion.
- **Performance is behavior.** Large decks, long lists, glass, and motion must stay within measured phone
  budgets. Visual effects yield when they make interaction worse.
- **Clean product language.** Folders organize leaf decks, a note is a fact, and a card is one way to test it.
  Terms should remain stable in English and Russian.
- **Extensibility without premature complexity.** Preserve boundaries that are costly to retrofit. Do not
  build billing, enterprise, collaboration, or speculative scale systems before they are needed.

## 3. Completed foundation

- **Repository and deployment foundation:** a pnpm/Turborepo monorepo, shared configuration, protected
  pull-request delivery, CI gates, two Vercel applications, and isolated preview data.
- **Learning core:** a pure deterministic FSRS-6 implementation, replay, local-day handling, seeded date
  placement, property and differential checks, and a simulation harness.
- **Workload policy:** measured answer time, forward forecast, time budgets, new-card admission, nearby-day
  balancing, backlog detection, recovery plans, and session assembly.
- **Data and API:** Neon Postgres, Drizzle migrations, user-bound repositories, RLS, immutable reviews,
  revision-based synchronization, and shared Zod wire contracts.
- **Account security:** email/password sessions, account recovery codes, optional TOTP, delayed erasure,
  database-backed rate limiting, and tested seams for later mail delivery.
- **Application shell:** authentication and recovery screens, Today, Library, settings, two languages,
  themes, and same-origin API access.
- **Visual system:** semantic tokens, reusable components, centered dialogs, phone viewport handling,
  reduced motion, adaptive glass, a component gallery, and visual regression infrastructure.

## 4. Completed milestone: Phase 6

Phase 6 makes the collection writable and gives users a safe path from raw material to validated notes and
cards. It is the prerequisite for studying real personal vocabulary rather than seeded examples.

Phase 6 delivered writable deck operations, inherited language and level settings, schemas and conditional
editors for three note types, shared card planning, note browse and bulk APIs, a virtualized note list,
chunked imports, format parsing, preview warnings, duplicate lookup, import batches and undo, and the
canonical card-generation prompt flow.

Phase 6 is complete. The original collection, recovery, import, and keyboard flows passed browser checks
and real-iPhone acceptance. The 5,000-note list meets the 55 fps budget. A real non-production 5,000-note
import recovered after an intentionally lost response following a committed chunk, leaving complete notes
and cards, one batch, no duplicates, a usable destination deck, and a truthful undo boundary. The release
was delivered through the protected pull-request workflow.
The current coherent release slice also establishes explicit folders and leaf decks, operation-scoped
subtree recovery, permanent deletion that preserves review history, accessible note deletion, and the
English/Russian copy and import refinements. Migration, sync, and recovery integrity remain release gates.

Full direction controls are not part of Phase 6. Study-time direction and preset UX belongs with Phase 7;
progressive direction unlocking and its evidence policy belong with Phase 9.

### Acceptance evidence

- Real iPhone: shipped collection, recovery, import, and keyboard UX passed.
- Real non-production database: 5,000-note interruption/resume passed with 5,000 notes, 5,000 cards, one
  import batch, no duplicate live rows, and a usable destination deck.

## 5. Completed milestone: Phase 7 Daily Study

Phase 7 is complete on protected main through PR #41 (`703890b`, merged 2026-10-09). Its required
CI and Vercel checks passed. The final owner-reported physical-iPhone production acceptance confirmed
Study, Practice, Today, Library, navigation, keyboard, progress, configuration recovery and interactions.

**Delivered scope**

- Daily Study uses time-based workload planning, explainable new-card admission, review priority,
  related-direction separation, difficulty spacing, fair retries and whole-card completion. Card directions schedule independently.
- Recognition, Recall, Typing and Listening support entry, answer/check/reveal, explicit Again/Hard/Good/Easy
  grading, honest intervals and completion. Study Undo preserves immutable history through append-only events.
- Configurable per-Deck non-SRS Practice persists runs and classifications, supports repeat/resume and
  visit-local multi-step Undo through completion, and preserves runs until explicit replacement confirmation.
- Multi-language collections support one target language per sitting under the default shared workload
  budget, persistent Deck participation and temporary session scope. Language/direction filter after admission;
  one-off time never changes long-term settings. Planning and Practice do not rewrite schedules or Reviews.
- Compatible system voice discovery/selection and fallback remain device-local. Supporting Card display
  and saved Study setup persist through the authenticated visit with explicit sitting boundaries.
- Keyboard submission/drafts, route-owned navigation/history, collection hierarchy/counts, configuration
  recovery, confirmed projections, authoritative readiness, responsiveness and restrained UI motion are stabilized.
- Explicit Restart learning remains an immutable replay-safe reset with preserved Review history.
- Visible UI remains English while English/Russian catalogues and stored locale compatibility remain intact.

**Acceptance and boundaries**

The complete phone/desktop loop has maintained unit, database, keyboard, interaction and visual coverage,
plus final physical-iPhone acceptance after PR #41. Browser coverage and native acceptance remain distinct
evidence. Preserve deterministic FSRS/replay, user ownership/RLS, append-only Reviews, deletion provenance
and retry-safe Practice. No further Phase 7 acceptance/review action blocks Phase 8 planning.

Offline collection/sync belongs to Phase 8; large-collection triage, waves and progressive direction admission
belong to Phase 9; personal plan customization and progress/forecasting belong to Phase 10. Advanced
Typing tolerance, grammar drills and richer speech remain deferred as described below.

## 6. Remaining committed roadmap

### Milestone 8: Offline collection and synchronization

**Purpose**

Make mobile study dependable without a connection and reconcile work across devices when connectivity
returns. Phase 7 is accepted. Phase 8.0–8.5 provide server sync integrity, durable collection reads,
existing name/Note edits, Review/Undo delivery and conservative local Study. Phase 8.6 stabilizes the
shared interface across connectivity changes and makes capability restrictions contextual.

**Core deliverables**

- Store the working collection, schedules, settings needed for study, and sync cursor in IndexedDB.
- Cache the application shell and required static assets with a service worker.
- Queue local creations, edits, deletes, and reviews with stable IDs.
- Pull and push revisioned changes in bounded batches, preserving transaction boundaries.
- Replay merged review logs deterministically and surface resync when server and client projections differ.
- Keep one stable interface across connectivity changes, with contextual capability restrictions.
- Show clear online, offline, pending, retrying, conflict, and authentication-expired states.
- Recover conflicting edits using retained losing versions, preserve queued work through session expiry,
  and explain recovery from storage loss or interrupted synchronization.
- Install cleanly as a PWA and recover from browser storage loss without losing server data.

**Dependencies**

The daily study flow and Phase 6 collection operations must have stable wire contracts. Existing sync APIs,
client-generated IDs, immutable reviews, and replay are the starting point.

**Non-goals**

General-purpose CRDTs, real-time collaboration, background behavior unsupported by the platform, and a
desktop-native application are not required. Phase 9 triage, waves and progressive direction admission
remain separate; personal plan customization and statistics are not Phase 8 deliverables.

**Definition of done**

A learner can install Neuron, start with a synchronized collection, study and edit with networking off,
restart the application, sign in again if required, reconnect, and reach the same correct state on a second
device without duplicated reviews or missing notes.

**Risks / decisions intentionally deferred until implementation**

IndexedDB schema evolution, service-worker update policy, queue compaction, conflict UX, browser storage
eviction, and long-offline session expiry need prototypes and failure testing before their final shape is
chosen.

### Milestone 9: Large collection workflow

**Purpose**

Make sources such as Oxford 3000/5000, TOEFL vocabulary, professional terminology, and large theory sets
manageable after import.

**Status**

Phase 9.0, the triage sweep, is on `main` (PR #69) and waits for installed-iPhone acceptance. Known is
the existing `known` status; Unsure and New stay in Study with a recorded mark.

Phase 9.1, visible learning waves, is on protected `main` (PR #73). A Deck's Notes in Study are cut
into waves of 50. Unsure Notes start first inside their wave (owner decision, 2026-11-01). The time
budget governs how much starts. The Deck screen explains the current wave and Today shows how much
is waiting in it. The frequency-rank option lets each Deck opt into using its saved Note ranks.
Each Deck defaults to Source order. The authenticated and downloaded planners use the same ordering
rules. See `STATE.md` for release status and `algorithm.md` for the ordering rules.

Phase 9.2, Progressive Directions, is on protected `main` (PR #86). Later ladder rungs
open from the preceding rung's FSRS stability (Recall at 14 days, Typing at 21 by default), on the server,
once per direction; opened directions are new Cards under the throttle, ahead of new Notes in wave order;
the Note screen explains each direction and keeps Open now.

Phase 9.3, Slipping Cards (PR #87), adds discovery
from repeated lapses or frequent Again in each Card's current history, an explanation from the latest
answers, Note editing with list return, and per-Card set aside / resume that keeps the schedule. It
changes no content or schedule on its own. Splitting a problematic Note is deferred until an
integrity-safe contract for moving history or identity exists. See `docs/problem-cards.md`.

**Core deliverables**

- Add a fast triage sweep for Known, Unsure, and New decisions. (Phase 9.0)
- Admit new material in visible finite waves ordered by rank or source order. (Phase 9.1)
- Release additional card directions progressively from demonstrated stability and deck policy.
  (Phase 9.2, server-opened from the ladder's FSRS stability thresholds)
- Explain when new material is paused and when capacity is likely to return. (Phase 9.1, per Deck)
- Build a problem-card review area from lapse history, with editing, mnemonic/context improvements, splitting,
  and temporary suspension. (Phase 9.3 without splitting)
- Preserve a useful manual alternative for every automated decision.

**Dependencies**

Real imports, the study loop, measured answer times, stable offline synchronization, and enough review
history to make progression meaningful.

**Non-goals**

Claiming a language level from a small sample, generating frequency ranks without a trusted source,
automatically deleting difficult material, or exposing every scheduler parameter.

**Definition of done**

A learner can import a multi-thousand-item source, remove already-known material quickly, see a finite next
wave, study within the time budget, gain harder directions gradually, and repair problem cards without
losing history.

**Risks / decisions intentionally deferred until implementation**

Wave size and completion thresholds, handling Unsure cards, the evidence required for a new direction, and
problem-card thresholds need simulation plus user testing. Historical numbers are hypotheses, not contracts.

### Milestone 10: Personal learning plan, progress and workload insight

The release candidate includes synchronized weekday minutes and optional language shares, a Progress
screen based on retained Reviews, workload and backlog estimates, six collection breakdowns, and
per-Card history. See [Learning plan and progress](learning-plan.md) for the implemented rules and
device acceptance.

**Purpose**

Help learners understand what they retain, what their plan costs, and whether the workload policy is doing
what it promised, without turning study into gamified clutter.

**Core deliverables**

- Provide a clear personal progress/statistics area with actual study time, review volume, new material
  admitted and observed retention.
- Show the useful part of the forward workload forecast with clear uncertainty.
- Explain backlog recovery progress and expected return to normal work.
- Show progress by language, deck, source, wave, note type and independently scheduled direction where
  the data supports it.
- Provide card-history views useful for understanding and repairing a specific problem.
- Keep derived statistics reproducible from immutable review data.
- Add Personal Learning Plan settings supporting both the current shared global workload budget and
  explicit per-language time allocations. Preserve correct FSRS schedules, workload accounting, forecast
  and admission fairness, and synchronization; define how allocations interact with remaining global capacity.
- Present future retained knowledge as evidence-based estimates with understandable uncertainty, never
  as promises of an exact number of mastered words.

**Dependencies**

The daily study loop, offline synchronization, large-collection policy, and enough real usage data.
Plan/time measurement semantics and any synchronized plan schema may need earlier design if Phase 8
requires those storage contracts. That prerequisite design does not promote customization or analytics
implementation into Phase 8 or retroactively into Phase 7.

**Non-goals**

Leaderboards, social comparison, manipulative streak pressure, decorative dashboards, and claims of learning
effectiveness unsupported by observed data.

**Definition of done**

The main progress views answer practical questions about workload, retention, and collection advancement,
remain readable on a phone, explain incomplete data, and reconcile with the review log and forecast code.

**Risks / decisions intentionally deferred until implementation**

The minimum sample for trustworthy retention, how much forecast detail helps rather than alarms, and which
statistics deserve the home screen should be decided from real use.

### Milestone 11: Product readiness and public presentation

User data export is brought forward as an independent deliverable before the rest of this milestone.
It covers synchronized account-owned learning data and preserves the existing deletion lifecycle;
device backup/restore and archive import are outside this slice. See `account-export.md`.

**Purpose**

Close cross-cutting gaps after the full personal learning loop exists, then present the project credibly to
users and technical reviewers.

**Core deliverables**

- Complete an accessibility and performance pass over all shipped flows.
- Configure a real mail sender, enable email verification and link-based password reset, and remove temporary
  registration guards that are no longer needed.
- Add user data export and finish the product and operational surfaces around the existing account deletion
  lifecycle.
- Finish conflict recovery UX and operational cleanup scheduling.
- Resolve relevant dependency alerts and add measured code splitting where it improves startup.
- Automate preview databases from observed needs. The api already runs in the database region.
- Refresh public README material, screenshots, architecture/algorithm explanations, and operator guidance.
- Validate production health and recovery procedures.

**Dependencies**

The study, offline, large-collection, and progress milestones must be stable enough that a finishing pass is
not polishing a moving target.

**Non-goals**

Billing, enterprise administration, speculative multi-region architecture, a public deck marketplace, or a
marketing program.

**Definition of done**

The complete personal product works on supported phone and desktop browsers, handles expected failure
states, meets documented accessibility and performance budgets, protects and exports user data, deploys
through repeatable checks, and has public documentation that matches the application.

**Risks / decisions intentionally deferred until implementation**

Mail provider, production region, per-pull-request database automation, supported browser floor, and public
launch scope should be selected from current costs and actual users at that time.

## 7. Product backlog outside the committed roadmap

### Learning experience

- Better onboarding around time budgets and target retention.
- Placement sampling when a source contains trustworthy frequency ranks.
- Exam-specific review without corrupting the long-term schedule.
- Custom note types only if the three built-in types fail real material.
- Personal FSRS parameter fitting after enough review history exists.

### Study modes

- Multiple choice or letter assembly for narrow beginner use cases.
- Better listening tasks and offline voice selection.
- User-supplied images or audio when browser speech and text are insufficient.
- Advanced preset composition kept behind simple defaults.

### Deferred advanced learning modes

The shipped authoring/Practice scope includes optional German/English lexical grammar storage,
language/POS-aware manual editing, import/generation support, and non-SRS Practice grammar combinations.
It deliberately adds no independent scheduled grammar cards.

Future response-mode design covers advanced Typing typo/variant tolerance, grammar production,
grammar cloze/input, multiple choice and smart distractors, definition/context/image variants, and
the workload decision about which skills deserve independent FSRS schedules versus presentation-only
Practice/Study recipes. Article, Präteritum, participle and government drill schedules remain deferred
until that decision.
Advanced arbitrary Daily Study recipes and richer Listening/speech work remain uncommitted backlog.
Progressive admission of independently scheduled directions stays in Phase 9; Practice-only exercises
must remain separate from any decision to create new FSRS skills.

### Additional translations on a Note

Not scheduled. A learner studying German with Russian meanings may also want the English word for the
same concept, without a second English collection that schedules the same concepts twice.

A Note keeps its Deck's main translation and may carry additional translations into other languages,
for example German to Russian with English as well. It remains one learning entity, not a separate
vocabulary system:

- One Note, one set of Cards, one schedule. Study, Practice, Recognition, Recall, Typing, Listening
  and later modes grade what they grade today; an additional translation never gets its own Card,
  schedule or Review history.
- Grammar, gender, verb governance, examples and definitions stay on the same Note and are learned in
  the same sitting as every translation of it.
- An additional translation reads quieter than the main one and is not what a typed answer is checked
  against.
- A Deck chooses its additional languages, inherited like its other language settings. With none
  chosen, the Note form and the cards do not change.

Prerequisite, met on 2026-11-11: every new Deck is created with a target and a translation language
(`targetLanguage`, `nativeLanguage`), online and offline, and stores them as its own. An existing
Deck without them says so on its screen and sets them in one step. See "Deck languages" in
`architecture.md`.

Expected shape: an optional per-language map in `notes.fields`, validated by
`packages/shared/src/note-fields.ts` against the Deck's resolved languages. No new table and no Card or
Review change. It travels in the existing Note edit outbox, Import can map a column to a language, and
the card-generation prompt can fill it. Account export picks Note fields by schema, so the map needs its
own entry there as `grammar` has. Notes without it are unchanged. Search and Possible duplicates keep
comparing the term.

Open decisions: how many additional languages a Deck may have; whether Recall or Typing may ever prompt
from an additional translation; whether search should match it.

### Card generation and assisted authoring

- Optional in-app generation using a user-supplied provider key.
- Targeted actions such as add an example, improve a mnemonic, or compare near-synonyms.
- Direct `.apkg` import after the stable text/JSON paths are proven.
- Quality evaluation of generated examples and grammar against real lessons.

### Statistics and progress

- Cohort-style comparisons only against the learner's own history.
- Exportable reports for study planning.
- Better explanations of forecast uncertainty and direction-specific skill growth.

### Quick capture and Telegram helper

A Telegram helper may later capture words and send reminders. It is an optional companion, not the primary
platform. Captured material should enter as a draft and use the same validation and card-planning rules as
manual and imported notes.

### Sharing and collaboration

- Share a deck with a friend by link.
- Preserve author/version provenance if subscribed decks are ever added.
- Avoid feeds, social scoring, group administration, and marketplace work until there is demand.

### Portfolio and public-product readiness

- Focused technical write-ups of replay, RLS, workload simulation, and offline failure handling.
- Reproducible demos and screenshots tied to shipped behavior.
- Operational evidence that CI, previews, migrations, and production checks work as documented.

### Future commercial possibilities

- Paid hosting or migration away from non-commercial hosting terms if revenue exists.
- Usage accounting, limits, and billing only after a product decision requires them.
- A deck catalogue, managed generation, or team features only after observed demand.

## 8. Future-commercialisation boundary

Engineering worth doing now protects user data and keeps future choices open: portable core logic,
standards-based Postgres, clear application/package boundaries, tenant isolation, exportable data,
deterministic synchronization, platform-independent API logic, migration discipline, and explicit ownership
of authored material.

Engineering not worth doing now includes Stripe integration, pricing pages, trials, referrals, enterprise
roles, organization tenancy, audit products, a marketplace, usage metering without a real limit, speculative
multi-region replication, and infrastructure designed for traffic the product does not have. A possible
future business is a constraint on avoiding traps, not permission to build an imaginary business today.

## 9. Roadmap maintenance policy

This order is a working commitment, not an excuse to ignore evidence. A milestone may move when tests
invalidate an assumption, user testing exposes a blocking UX problem, implementation reveals a prerequisite,
or the architecture makes another order clearly safer.

When direction changes, update this roadmap and `docs/STATE.md` in the same unit of work. Historical phase
files may preserve earlier intent, but they must not remain discoverable as if they were current truth.
