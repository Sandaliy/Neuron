import {
  answerSeconds,
  budgetFor,
  buildSession,
  carryOverMinutes,
  createBudget,
  createSeededRandom,
  dayIndexOf,
  defaultAnswerTimes,
  detectBacklog,
  estimateAnswerTimes,
  forecast,
  marginalCostOfNewCard,
  ratingDistribution,
  studyDayAnswers,
} from '@neuron/core';
import type { DailyLoad, WorkloadCard, WorkloadConfig, WorkloadReview } from '@neuron/core';

import { targetLanguagesByDeck } from './deck-settings.js';

import type { DailyStudySessionRequest } from './api/study.js';
import type { LanguageCode } from './languages.js';
import type { LearningPlan } from './learning-plan.js';
import type { PlanningDeck } from './study-planner.js';

type Language = LanguageCode | null;
type Shares = NonNullable<LearningPlan['languageShares']>;

export function planningLanguages(
  collections: readonly PlanningDeck[],
  fallback: LanguageCode | undefined,
) {
  return targetLanguagesByDeck(
    collections.map((deck) => ({
      ...deck,
      settings: deck.settings ?? null,
    })),
    fallback,
  );
}

function poolShare(shares: Shares, language: Language) {
  return (
    (language === null ? undefined : shares[language]) ??
    100 - Object.values(shares).reduce((total, share) => total + share, 0)
  );
}

export function allocationPool(shares: Shares, language: Language): Language {
  return language !== null && shares[language] !== undefined ? language : null;
}

export function studyPools(
  cards: readonly WorkloadCard[],
  logs: readonly WorkloadReview[],
  shares: Shares | null,
  languages: ReturnType<typeof planningLanguages>,
) {
  const pools = new Map<
    Language,
    { cards: WorkloadCard[]; logs: WorkloadReview[]; share: number }
  >();
  const group = (deckId: string | undefined) => {
    const language = languages.get(deckId ?? '') ?? null;
    const pool = shares ? allocationPool(shares, language) : null;
    let rows = pools.get(pool);
    if (!rows)
      pools.set(
        pool,
        (rows = { cards: [], logs: [], share: shares ? poolShare(shares, pool) / 100 : 1 }),
      );
    return rows;
  };
  for (const card of cards) group(card.deckId).cards.push(card);
  for (const log of logs) group(log.deckId).logs.push(log);
  return pools;
}

export function studyMinutesSpent(
  logs: readonly WorkloadReview[],
  config: WorkloadConfig,
  now: Date,
) {
  const today = dayIndexOf(now, config.scheduler);
  const times = defaultAnswerTimes(config.answerSeconds);
  return logs.reduce(
    (minutes, log) =>
      dayIndexOf(log.reviewedAt, config.scheduler) === today
        ? minutes +
          Math.max(
            log.durationMs / 60_000,
            answerSeconds(times, log.direction, log.stateBefore) / 60,
          )
        : minutes,
    0,
  );
}

/** Account-wide admission with dedicated pools and one pool for the unassigned share. */
export function planAllocatedStudy({
  cards,
  supported,
  logs,
  config,
  now,
  body,
  seed,
  shares,
  targetLanguage,
  languages,
}: {
  cards: readonly WorkloadCard[];
  supported: readonly WorkloadCard[];
  logs: readonly WorkloadReview[];
  config: WorkloadConfig;
  now: Date;
  body: DailyStudySessionRequest;
  seed: number;
  shares: Shares;
  targetLanguage: Language;
  languages: ReturnType<typeof planningLanguages>;
}) {
  const { budget, scheduler } = config;
  const selectedPool = allocationPool(shares, targetLanguage);
  const pools = studyPools(cards, logs, shares, languages);
  if (!pools.has(selectedPool))
    pools.set(selectedPool, {
      cards: [],
      logs: [],
      share: poolShare(shares, selectedPool) / 100,
    });

  const answerTimes = defaultAnswerTimes(config.answerSeconds);
  const measuredTimes = estimateAnswerTimes(logs, config.answerSeconds);
  const ratings = ratingDistribution(logs);
  const offered =
    budgetFor(now, budget, scheduler) + carryOverMinutes(logs, budget, scheduler, now);
  const remaining = Math.max(0, offered - studyMinutesSpent(logs, config, now));
  const marginalCost = marginalCostOfNewCard(config, logs, now, 'recall', config.horizonDays);
  const answers = studyDayAnswers(cards, logs, now, scheduler);
  const common = {
    config,
    now,
    answers,
    times: answerTimes,
    marginalCost,
    rng: createSeededRandom(seed),
  };
  const eligible = new Set<string>();
  const reviews = new Set<string>();
  const totalLoad: DailyLoad[] = [];
  const planned = new Map<
    Language,
    {
      session: ReturnType<typeof buildSession>;
      request: Parameters<typeof buildSession>[0];
    }
  >();

  for (const [pool, { share, ...group }] of pools) {
    const load = forecast({
      cards: group.cards,
      config,
      now,
      times: measuredTimes,
      ratings,
      horizonDays: config.throttleWindowDays,
    });
    for (const [index, day] of load.entries()) {
      const total = totalLoad[index];
      totalLoad[index] = total
        ? {
            ...total,
            minutes: total.minutes + day.minutes,
            reviewCount: total.reviewCount + day.reviewCount,
          }
        : day;
    }
    const poolBudget = createBudget({
      minutesByWeekday: budget.minutesByWeekday.map((minutes) => minutes * share),
      allowCarryOver: false,
    });
    const request = {
      ...common,
      ...group,
      budget: poolBudget,
      load,
      remainingPlanMinutes: Math.max(
        0,
        Math.min(remaining, offered * share - studyMinutesSpent(group.logs, config, now)),
      ),
      rng: createSeededRandom(seed),
    };
    const session = buildSession(request);
    planned.set(pool, { session, request });
    for (const card of session.cards)
      (card.scheduling.state === 'new' ? eligible : reviews).add(card.id);
  }

  // Distribute the one account-wide ceiling among eligible Decks in the
  // existing fair order. A narrow sitting cannot take another pool's places.
  const aggregate = buildSession({
    ...common,
    cards: cards.filter((card) => card.scheduling.state === 'new' || reviews.has(card.id)),
    logs,
    budget,
    load: totalLoad,
    remainingPlanMinutes: remaining,
    backlog: detectBacklog(cards, budget, config, now),
    automaticNewCardIds: eligible,
    newCardMode: 'automatic',
  });
  const allowed = new Set(
    aggregate.cards.filter((card) => card.scheduling.state === 'new').map((card) => card.id),
  );
  const active = planned.get(selectedPool)!;
  const session = buildSession({
    ...active.request,
    cards: supported,
    backlog: aggregate.backlog.active ? aggregate.backlog : active.session.backlog,
    automaticNewCardLimit: allowed.size,
    automaticNewCardIds: allowed,
    newCardMode: body.newCards,
    ...(body.minutes === undefined ? {} : { oneOffMinutes: body.minutes }),
    rng: createSeededRandom(seed),
  });

  return {
    aggregate,
    session: {
      ...session,
      newCards: {
        ...session.newCards,
        allowed: Math.min(session.newCards.allowed, aggregate.newCards.allowed),
        reason:
          aggregate.newCards.reason === 'withinBudget'
            ? session.newCards.reason
            : aggregate.newCards.reason,
      },
    },
    allocation: { remainingMinutes: active.request.remainingPlanMinutes ?? 0 },
  };
}
