import { z } from 'zod';

import { ratingSchema } from '../rating.js';

import { cardSchema, cardStateSchema } from './cards.js';
import { idSchema } from './common.js';

export const progressGroupSchema = z.enum([
  'language',
  'deck',
  'source',
  'wave',
  'type',
  'direction',
]);
export type ProgressGroup = z.infer<typeof progressGroupSchema>;

export const progressQuerySchema = z.object({
  group: progressGroupSchema.default('language'),
  offset: z.coerce.number().int().nonnegative().max(1_000_000).default(0),
});

const count = z.number().int().nonnegative();
const minutes = z.number().nonnegative();
const probability = z.number().min(0).max(1);
const activitySchema = z.object({
  minutes,
  answers: count,
  introduced: count,
  timed: count,
  recallAttempts: count,
  recalled: count,
});

const workloadForecastSchema = z.object({
  forecast: z.array(z.object({ date: z.iso.date(), minutes, plannedMinutes: minutes })),
  backlog: z.object({
    active: z.boolean(),
    overdueCards: count,
    clearedToday: count,
    minutes,
    clearBy: z.iso.date().nullable(),
  }),
  recallEstimate: z
    .object({
      date: z.iso.date(),
      probability,
      cards: count,
    })
    .nullable(),
});

export const progressSchema = workloadForecastSchema.extend({
  revision: count,
  since: z.iso.date(),
  through: z.iso.date(),
  days: z
    .array(z.object({ date: z.iso.date(), answers: count }))
    .length(30)
    .optional(),
  today: activitySchema,
  activity: activitySchema,
  breakdown: z.array(
    z.object({
      key: z.string(),
      label: z.string().nullable(),
      wave: count.nullable(),
      activeCards: count,
      startedCards: count,
      activity: activitySchema,
    }),
  ),
  nextOffset: count.nullable(),
});

export type Progress = z.infer<typeof progressSchema>;
export type StudyActivity = z.infer<typeof activitySchema>;

export const cardHistoryQuerySchema = progressQuerySchema.pick({ offset: true });
export const cardHistorySchema = z.object({
  card: cardSchema,
  history: z.array(
    z.object({
      id: idSchema,
      at: z.iso.datetime(),
      kind: z.enum(['answer', 'undone', 'restart', 'undo']),
      rating: ratingSchema,
      stateBefore: cardStateSchema,
      dueAfter: z.iso.datetime(),
      durationMs: count,
    }),
  ),
  hasMore: z.boolean(),
});
