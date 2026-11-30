import { z } from 'zod';

import { DEFAULT_BUDGET } from '@neuron/core';

import { deckSettingsSchema } from './deck-settings.js';
import { languageCodeSchema } from './languages.js';

export const learningPlanSchema = z.strictObject({
  minutesByWeekday: deckSettingsSchema.shape.budgetMinutes.unwrap(),
  allowCarryOver: z.boolean(),
  /** A null allocation uses the existing shared plan. */
  languageShares: z
    .partialRecord(languageCodeSchema, z.number().int().min(1).max(100))
    .refine((shares) => {
      const sum = Object.values(shares).reduce((total, share) => total + share, 0);
      return sum > 0 && sum <= 100;
    }, 'Allocate between 1% and 100% of the plan')
    .nullable(),
});

export type LearningPlan = z.infer<typeof learningPlanSchema>;

/** Existing accounts keep their inherited/default shared plan. */
export function learningPlanOf(
  settings: {
    budgetMinutes?: readonly number[] | undefined;
    allowCarryOver?: boolean | undefined;
  },
  languageShares?: LearningPlan['languageShares'],
): LearningPlan {
  return {
    minutesByWeekday: [...(settings.budgetMinutes ?? DEFAULT_BUDGET.minutesByWeekday)],
    allowCarryOver: settings.allowCarryOver ?? DEFAULT_BUDGET.allowCarryOver,
    languageShares: languageShares ?? null,
  };
}

export const storedAccountSettingsSchema = deckSettingsSchema.extend({
  languageShares: learningPlanSchema.shape.languageShares.unwrap().optional(),
});
