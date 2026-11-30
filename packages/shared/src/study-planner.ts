import {
  availableForDailyStudy,
  dailyStudyAvailableAt,
  studyDayAnswers,
  buildSession,
  createBudget,
  createSchedulerConfig,
  createSeededRandom,
  createWorkloadConfig,
  dayIndexOf,
  forecast,
} from '@neuron/core';
import type { WorkloadCard, WorkloadReview } from '@neuron/core';

import { planAllocatedStudy, planningLanguages } from './allocated-study.js';
import { resolveDeckSettings } from './deck-settings.js';
import { learningWaves } from './learning-waves.js';

import type { DailyStudySessionRequest } from './api/study.js';
import type { DeckSettings, ResolvedDeckSettings } from './deck-settings.js';
import type { LearningPlan } from './learning-plan.js';
import type { WaveNoteMetadata, WaveOrder } from './learning-waves.js';

export interface PlanningDeck {
  readonly id: string;
  readonly parentId: string | null;
  readonly kind: string;
  readonly settings?: DeckSettings | null;
  readonly waveOrder?: WaveOrder | undefined;
}

/** One deterministic planning pipeline for authenticated and downloaded collections. */
export function planDailyStudy(input: {
  readonly account: { id: string; settings: DeckSettings; timezone: string; dayCutoffHour: number };
  readonly languageShares?: LearningPlan['languageShares'] | undefined;
  readonly collections: readonly PlanningDeck[];
  readonly scopeDeckIds: string[];
  readonly explicitScope: boolean;
  readonly settings: ResolvedDeckSettings;
  readonly cards: readonly WorkloadCard[];
  readonly waveNotes: ReadonlyMap<string, WaveNoteMetadata>;
  readonly allLogs: readonly WorkloadReview[];
  readonly body: DailyStudySessionRequest;
  readonly now: Date;
}) {
  const { account, collections, scopeDeckIds, settings, allLogs, body, now } = input;
  // Waves only order new material; the throttle below still decides how much.
  const rankedDecks = new Set(
    collections
      .filter((deck) => deck.kind === 'deck' && deck.waveOrder === 'rank')
      .map(({ id }) => id),
  );
  const waves = learningWaves(input.cards, input.waveNotes, rankedDecks);
  const cards = waves.cards;
  const scope = input.explicitScope ? scopeDeckIds : undefined;
  const selected = new Set(scopeDeckIds);
  const planSettings = input.languageShares ? resolveDeckSettings([account.settings]) : settings;
  const scheduler = createSchedulerConfig({
    timezone: account.timezone,
    dayCutoffHour: account.dayCutoffHour,
    desiredRetention: planSettings.targetRetention,
  });
  const budget = createBudget({
    minutesByWeekday: planSettings.budgetMinutes,
    allowCarryOver: planSettings.allowCarryOver,
  });
  const config = createWorkloadConfig({
    scheduler,
    budget,
    maximumNewCardsPerDay: planSettings.maximumNewCardsPerDay,
  });
  const languageByDeck = planningLanguages(collections, account.settings.targetLanguage);
  const languageOf = (id: string) => languageByDeck.get(id) ?? null;
  const languages = [...new Set(scopeDeckIds.map(languageOf))].sort((a, b) =>
    (a ?? '').localeCompare(b ?? ''),
  );
  const targetLanguage =
    body.targetLanguage === undefined ? (languages[0] ?? null) : body.targetLanguage;
  const sessionDeckIds = scopeDeckIds.filter((id) => languageOf(id) === targetLanguage);
  const supported = cards.filter(
    (card) =>
      sessionDeckIds.includes(card.deckId!) &&
      (body.direction === undefined || card.direction === body.direction),
  );
  const logs = allLogs.filter(
    (log) => scope === undefined || (log.deckId !== undefined && selected.has(log.deckId)),
  );
  const answers = studyDayAnswers(cards, logs, now, scheduler);
  const available = (card: WorkloadCard) => availableForDailyStudy(card, answers, now, scheduler);
  const nextAt = (card: WorkloadCard) => dailyStudyAvailableAt(card, answers, now, scheduler);
  const future = (pool: readonly WorkloadCard[]) =>
    pool
      .filter(
        (card) =>
          !available(card) && (card.scheduling.state !== 'new' || answers.notes.has(card.noteId)),
      )
      .map((card) => nextAt(card).toISOString())
      .sort()[0] ?? null;
  const seed = sessionSeed(account.id, scopeDeckIds.join(','), dayIndexOf(now, scheduler));
  const allocated = input.languageShares
    ? planAllocatedStudy({
        cards,
        supported,
        logs: allLogs,
        config,
        now,
        body,
        seed: sessionSeed(
          account.id,
          [...new Set(cards.map((card) => card.deckId))].sort().join(','),
          dayIndexOf(now, scheduler),
        ),
        shares: input.languageShares,
        targetLanguage,
        languages: languageByDeck,
      })
    : undefined;
  const { aggregate, session } = allocated ?? sharedPlan();

  function sharedPlan() {
    const load = forecast({ cards, config, now, logs, horizonDays: config.throttleWindowDays });
    const request = {
      budget,
      config,
      now,
      logs,
      answers,
      load,
      ...(body.minutes === undefined ? {} : { oneOffMinutes: body.minutes }),
      newCardMode: body.newCards,
    };
    const aggregate = buildSession({ ...request, cards, rng: createSeededRandom(seed) });
    const session = buildSession({
      ...request,
      cards: supported,
      backlog: aggregate.backlog,
      automaticNewCardLimit: aggregate.newCount,
      rng: createSeededRandom(seed),
    });
    return { aggregate, session };
  }

  const aggregateByDeck = new Map<string, WorkloadCard[]>();
  for (const card of aggregate.cards) {
    if (!card.deckId || card.scheduling.state !== 'new') continue;
    const starting = aggregateByDeck.get(card.deckId);
    if (starting) starting.push(card);
    else aggregateByDeck.set(card.deckId, [card]);
  }
  return {
    ...session,
    ...(allocated ? { allocation: allocated.allocation } : {}),
    scopeDeckIds: sessionDeckIds,
    targetLanguage,
    languages,
    aggregateReady: aggregate.cards.length,
    deckSummaries: sessionDeckIds.map((deckId) => {
      const pool = supported.filter((card) => card.deckId === deckId);
      return {
        deckId,
        due: pool.filter((card) => card.scheduling.state !== 'new' && available(card)).length,
        fresh: pool.filter((card) => card.scheduling.state === 'new' && available(card)).length,
        nextDue: future(pool),
      };
    }),
    // Today's share comes from the plan over every language, which is where the
    // account's one automatic allowance is divided between Decks.
    waves: waves.decks
      .filter((wave) => selected.has(wave.deckId))
      .map((wave) => {
        const starting = aggregateByDeck.get(wave.deckId) ?? [];
        return {
          ...wave,
          // New Notes only: a started Note's next direction is not wave progress.
          today: new Set(
            starting.filter((card) => !waves.started.has(card.noteId)).map((card) => card.noteId),
          ).size,
          directionsToday: starting.filter((card) => waves.started.has(card.noteId)).length,
        };
      }),
    availableCount: supported.filter(available).length,
    nextDue: future(supported),
  };
}

/** Stable per-user, per-scope, per-calendar-day seed for review tie breaking. */
function sessionSeed(userId: string, deckId: string | undefined, day: number): number {
  let seed = 0;
  for (const character of `${userId}:${deckId ?? 'all'}:${day}`)
    seed = (Math.imul(seed, 31) + character.charCodeAt(0)) | 0;
  return seed >>> 0;
}
