import { describe, expect, it } from 'vitest';

import { RATING, newCard } from '@neuron/core';
import type { WorkloadCard, WorkloadReview } from '@neuron/core';

import { resolveDeckSettings } from './deck-settings.js';
import { learningPlanSchema } from './learning-plan.js';
import { planDailyStudy } from './study-planner.js';

import type { DailyStudySessionRequest } from './api/study.js';
import type { LanguageCode } from './languages.js';
import type { LearningPlan } from './learning-plan.js';

const now = new Date('2026-11-30T12:00:00Z');
const weekdays = Array<number>(7).fill(10);
const account = {
  id: 'learner',
  settings: { budgetMinutes: weekdays, allowCarryOver: false, maximumNewCardsPerDay: 3 },
  timezone: 'UTC',
  dayCutoffHour: 4,
};
const collections = (['de', 'en', 'fr'] as const).map((language) => ({
  id: language,
  parentId: null,
  kind: 'deck',
  settings: { targetLanguage: language },
}));
const cards = collections.flatMap(({ id }) =>
  Array.from({ length: 4 }, (_, index): WorkloadCard => ({
    id: `${id}-${index}`,
    noteId: `${id}-${index}`,
    deckId: id,
    direction: 'recognition',
    scheduling: newCard(now),
  })),
);

function plan(
  language: LanguageCode,
  shares: LearningPlan['languageShares'],
  logs: WorkloadReview[] = [],
  choices: Partial<DailyStudySessionRequest> = {},
) {
  const scopeDeckIds = choices.deckIds ?? collections.map((deck) => deck.id);
  return planDailyStudy({
    account,
    collections,
    cards,
    scopeDeckIds,
    languageShares: shares,
    explicitScope: !!choices.deckIds,
    settings: resolveDeckSettings([account.settings]),
    waveNotes: new Map(),
    allLogs: logs,
    now,
    body: { newCards: 'automatic', targetLanguage: language, ...choices },
  });
}

function spent(deckId: string, minutes: number): WorkloadReview {
  return {
    cardId: 'already-answered',
    deckId,
    direction: 'recognition',
    rating: RATING.good,
    stateBefore: 'new',
    reviewedAt: now,
    elapsedDays: 0,
    scheduledDays: 0,
    placedDue: now,
    durationMs: minutes * 60_000,
    stabilityBefore: undefined,
    difficultyBefore: undefined,
  };
}

describe('personal learning plan', () => {
  it('validates complete weekday minutes and supported, nonempty shares up to 100%', () => {
    const base = { minutesByWeekday: weekdays, allowCarryOver: false };
    for (const languageShares of [{ de: 90, en: 20 }, {}, { xx: 32 }, { de: 0 }])
      expect(learningPlanSchema.safeParse({ ...base, languageShares }).success).toBe(false);
    expect(
      learningPlanSchema.parse({ ...base, languageShares: { de: 40 } }).languageShares,
    ).toEqual({ de: 40 });
  });

  it('distributes the one automatic ceiling across separately requested and temporarily scoped sittings', () => {
    const shares = { de: 50 };
    const plans = collections.map(({ id }) => plan(id, shares));
    expect(plans.map((entry) => entry.newCount)).toEqual([1, 1, 1]);
    expect(plans.map((entry) => entry.budgetMinutes)).toEqual([5, 5, 5]);
    expect(plan('de', shares, [], { deckIds: ['de'] }).cards).toEqual(plans[0]!.cards);
  });

  it('charges both the selected pool and the account for elapsed Study time', () => {
    const shares = { de: 40 };
    expect(plan('de', shares, [spent('de', 4)]).budgetMinutes).toBe(0);
    expect(plan('en', shares, [spent('de', 8)]).budgetMinutes).toBe(2);
    expect(plan('fr', shares, [spent('en', 5)]).budgetMinutes).toBe(1);
  });

  it('requires an explicit override for fresh material outside an allocation', () => {
    const shares = { de: 100 };
    expect(plan('en', shares, [], { minutes: 5 }).newCount).toBe(0);
    expect(plan('en', shares, [], { minutes: 5 }).newCards.overrideAvailable).toBe(true);
    expect(plan('en', shares, [], { minutes: 5, newCards: 'override' }).newCount).toBeGreaterThan(
      0,
    );
    expect(plan('en', null).budgetMinutes).toBe(10);
  });
});
