import { and, asc, count, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';

import {
  seedFromReviewId,
  createSchedulerConfig,
  createSeededRandom,
  newCard,
  projectReviewEvents,
  review,
  reviewProjectionOrigin,
} from '@neuron/core';
import type {
  Rating,
  RandomSource,
  SchedulerConfig,
  ReviewLog,
  SchedulingState,
  WorkloadReview,
} from '@neuron/core';
import { uuidV7 } from '@neuron/shared';

import { cards, reviews, user, notes, learningRestarts, syncReceipts } from '../schema/index.js';

import {
  fromReviewLog,
  fromSchedulingState,
  ratingToWord,
  toReviewLog,
  toSchedulingState,
} from './mapping.js';
import { progressNotes } from './progression.js';
import { requireLiveDeck } from './restoration.js';
import { nextRev } from './session.js';

import type { Runner, Tx } from './session.js';

/**
 * The review log, and the one operation that writes to it.
 *
 * Recording an answer is where the three parts of the project meet: the
 * scheduler decides what the answer means, the log records what was decided,
 * and the card row is overwritten with the result. All three happen in one
 * transaction, because a log entry without its card update would leave the two
 * disagreeing until someone rebuilt the card from the log.
 *
 * Two things here exist because of the network rather than the algorithm.
 *
 * The id comes from the caller. A phone that sends an answer, loses signal
 * before the reply arrives and sends again has to have the second arrival
 * recognised as the same answer. With a server generated id that is impossible,
 * and one tap becomes two reviews and a card whose schedule has quietly moved.
 *
 * The generator is seeded from that id. Fuzz has to land the card on the same
 * day whoever computes it and however many times, so the seed cannot be the
 * clock. Seeding from the id means a retry recomputes exactly what the first
 * attempt did, and a client that seeds the same way agrees with the server
 * rather than triggering a resync on every card.
 */

export type ReviewRow = typeof reviews.$inferSelect;

export interface RecordReview {
  /** Supply one to make the write idempotent. Otherwise one is generated. */
  readonly id?: string;
  readonly cardId: string;
  readonly rating: Rating;
  readonly now: Date;
  readonly submittedAt?: Date;
  readonly durationMs?: number;
  /**
   * Overrides the generator seeded from the id.
   *
   * Only for tests and for the seed, which need a run they can repeat. The
   * request path never passes one.
   */
  readonly rng?: RandomSource;
}

export interface RecordedReview {
  readonly review: ReviewRow;
  readonly card: typeof cards.$inferSelect;
  readonly state: SchedulingState;
  /**
   * False when this id had already been recorded, in which case nothing was
   * written and the card is being returned as it already stood.
   */
  readonly applied: boolean;
  /** Directions this answer opened by progression. Empty on a retry. */
  readonly opened: readonly (typeof cards.$inferSelect)[];
}

export interface ReviewRepository {
  restartDeck: (deckId: string, eventId: string, noteId?: string) => Promise<number>;
  undo: (
    reviewId: string,
    eventId: string,
    submittedAt?: Date,
  ) => Promise<typeof cards.$inferSelect & { cancellationId: string }>;
  record: (input: RecordReview) => Promise<RecordedReview>;
  /** Every answer for one card that still counts, oldest first. */
  forCard: (cardId: string) => Promise<ReviewLog[]>;
  /** All historical answers, including those before a card reset. */
  countForCards: (cardIds: readonly string[]) => Promise<number>;
  /** Historical answers with card direction, for workload forecasting. */
  workload: (includePriorDue?: boolean) => Promise<(WorkloadReview & { priorDue: Date | null })[]>;
  recentEvents: (
    cardId: string,
    offset: number,
    limit: number,
  ) => Promise<(ReviewRow & { undone: boolean })[]>;
  /** Rebuilds a card's state from its log, without writing anything. */
  rebuild: (cardId: string) => Promise<SchedulingState>;
  /** Appends entries whose scheduling was already decided elsewhere. */
  append: (
    entries: readonly { readonly cardId: string; readonly log: ReviewLog }[],
  ) => Promise<number>;
}

/** A card that has to exist for an answer to mean anything. */
export class CardNotFound extends Error {
  override readonly name = 'CardNotFound';

  constructor(id: string) {
    super(`no card ${id}`);
  }
}

/** An existing event id cannot acknowledge a different answer. */
export class ReviewIdReused extends Error {
  override readonly name = 'ReviewIdReused';
}

/**
 * Turns a review id into a seed for the fuzz generator.
 *
 * Any deterministic function of the id would do. This one folds the hex digits
 * into 32 bits, which is what `createSeededRandom` takes, and it is written out
 * rather than pulled from a hash so that a client can reproduce it in a few
 * lines and land its cards on the same days the server does.
 *
 * @param id the review id, a UUID
 * @returns a 32 bit seed
 */
export { seedFromReviewId } from '@neuron/core';

/**
 * The scheduler settings for a user.
 *
 * The timezone and the cutoff hour decide which day an answer counts for, and
 * getting them from the user row rather than from the server's clock is what
 * makes a card answered at one in the morning count for the right day.
 *
 * @param tx the transaction
 * @param userId whose settings to read
 * @returns the settings
 */
export async function schedulerConfigFor(tx: Tx, userId: string): Promise<SchedulerConfig> {
  const [row] = await tx
    .select({
      timezone: user.timezone,
      dayCutoffHour: user.dayCutoffHour,
      settings: user.settings,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!row) {
    throw new Error(`no user row for ${userId}`);
  }

  const retention = row.settings?.targetRetention;

  return createSchedulerConfig({
    timezone: row.timezone,
    dayCutoffHour: row.dayCutoffHour,
    ...(retention === undefined ? {} : { desiredRetention: retention }),
  });
}

/**
 * The answers that still count towards one card.
 *
 * A card that has been reset keeps every row it ever produced, because the log
 * is append only and that is the whole point of it. What changes is where the
 * replay starts: only answers given at or after `reset_at` are part of the
 * card's current life.
 *
 * @param tx the transaction
 * @param userId whose card
 * @param cardId which card
 * @returns the rows to replay, oldest first
 */
async function logFor(tx: Tx, userId: string, cardId: string): Promise<ReviewRow[]> {
  const [card] = await tx
    .select({ resetAt: cards.resetAt })
    .from(cards)
    .where(and(eq(cards.userId, userId), eq(cards.id, cardId)))
    .limit(1);

  const after = card?.resetAt ?? null;

  return tx
    .select()
    .from(reviews)
    .where(
      and(
        eq(reviews.userId, userId),
        eq(reviews.cardId, cardId),
        isNull(reviews.cancelsReviewId),
        eq(reviews.resetsLearning, false),
        sql`not exists (select 1 from reviews cancellation where cancellation.user_id = ${userId} and cancellation.cancels_review_id = ${reviews.id})`,
        sql`not exists (select 1 from reviews restart where restart.user_id = ${userId} and restart.card_id = ${cardId} and restart.resets_learning and (restart.reviewed_at, restart.rev, restart.id) > (${reviews.reviewedAt}, ${reviews.rev}, ${reviews.id}))`,
        ...(after === null ? [] : [gte(reviews.reviewedAt, after)]),
      ),
    )
    .orderBy(asc(reviews.reviewedAt), asc(reviews.id));
}

async function projectionFor(tx: Tx, userId: string, cardId: string): Promise<SchedulingState> {
  const [card] = await tx
    .select()
    .from(cards)
    .where(and(eq(cards.userId, userId), eq(cards.id, cardId)));
  if (!card) throw new CardNotFound(cardId);
  const rows = await tx
    .select()
    .from(reviews)
    .where(
      and(
        eq(reviews.userId, userId),
        eq(reviews.cardId, cardId),
        ...(card.resetAt ? [gte(reviews.reviewedAt, card.resetAt)] : []),
      ),
    )
    .orderBy(asc(reviews.reviewedAt), asc(reviews.id));
  const decode = (prior: Record<string, unknown>) =>
    toSchedulingState({
      ...card,
      ...prior,
      due: new Date(String(prior['due'])),
      lastReview: prior['lastReview'] ? new Date(String(prior['lastReview'])) : null,
    });
  // The first event's captured predecessor is the projection origin, even if
  // that event is later cancelled. Looking only for a surviving `new` event
  // would fall back to the card's current due date and could replay a history
  // with the wrong starting memory after an old answer is undone.
  const events = rows.map((row) => ({
    id: row.id,
    resetsLearning: row.resetsLearning,
    order: row.rev,
    log: toReviewLog(row),
    cancelsReviewId: row.cancelsReviewId,
    ...(row.priorState ? { priorState: decode(row.priorState) } : {}),
  }));
  const initial = reviewProjectionOrigin(
    events,
    newCard(card.resetAt ?? rows[0]?.reviewedAt ?? card.due),
  );
  return projectReviewEvents(events, initial, await schedulerConfigFor(tx, userId));
}

export function reviewRepository(userId: string, run: Runner): ReviewRepository {
  return {
    async restartDeck(deckId, eventId, noteId) {
      return run(async (tx) => {
        const rev = await nextRev(tx, userId);
        const [receipt] = await tx
          .select()
          .from(learningRestarts)
          .where(and(eq(learningRestarts.userId, userId), eq(learningRestarts.id, eventId)));
        if (receipt) {
          if (receipt.deckId !== deckId || receipt.noteId !== (noteId ?? null))
            throw new Error('Restart id is already in use');
          return receipt.cardCount;
        }
        await requireLiveDeck(tx, userId, deckId, 'deck');
        if (noteId) {
          const [note] = await tx
            .select()
            .from(notes)
            .where(
              and(
                eq(notes.id, noteId),
                eq(notes.userId, userId),
                eq(notes.deckId, deckId),
                isNull(notes.deletedAt),
              ),
            );
          if (!note) throw new CardNotFound(noteId);
          await tx
            .update(notes)
            .set({ status: 'active', rev, updatedAt: new Date() })
            .where(and(eq(notes.id, noteId), eq(notes.userId, userId)));
        }
        const eligible = await tx
          .select({ card: cards })
          .from(cards)
          .innerJoin(notes, and(eq(notes.id, cards.noteId), eq(notes.userId, userId)))
          .where(
            and(
              eq(cards.userId, userId),
              eq(cards.deckId, deckId),
              eq(notes.deckId, deckId),
              isNull(cards.deletedAt),
              isNull(cards.suspendedAt),
              isNull(notes.deletedAt),
              eq(notes.status, 'active'),
              noteId ? eq(notes.id, noteId) : undefined,
            ),
          );
        const now = new Date();
        await tx.insert(learningRestarts).values({
          id: eventId,
          userId,
          deckId,
          noteId: noteId ?? null,
          cardCount: eligible.length,
          rev,
          createdAt: now,
        });
        for (const { card } of eligible) {
          // Reset is a first-class immutable event in the same canonical stream.
          await tx.insert(reviews).values({
            id: uuidV7(),
            userId,
            cardId: card.id,
            resetsLearning: true,
            restartId: eventId,
            reviewedAt: now,
            rating: 'good',
            elapsedDays: 0,
            scheduledDays: 0,
            placedDue: now,
            stateBefore: 'new',
            priorState: { ...fromSchedulingState(toSchedulingState(card)) },
            rev,
          });
          const state = await projectionFor(tx, userId, card.id);
          await tx
            .update(cards)
            .set({ ...fromSchedulingState(state), placedDue: null, rev, updatedAt: now })
            .where(and(eq(cards.userId, userId), eq(cards.id, card.id)));
        }
        return eligible.length;
      });
    },
    async undo(reviewId, eventId, submittedAt) {
      return run(async (tx) => {
        await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
        const fingerprint = `review-undo:${eventId}`;
        const [aliasReceipt] = await tx
          .select()
          .from(syncReceipts)
          .where(and(eq(syncReceipts.userId, userId), eq(syncReceipts.fingerprint, fingerprint)));
        const alias = aliasReceipt?.outcome.reviewUndo;
        if (
          aliasReceipt &&
          (!alias ||
            alias.targetId !== reviewId ||
            alias.submittedAt !== (submittedAt?.toISOString() ?? null))
        )
          throw new ReviewIdReused();
        const [receipt] = await tx
          .select()
          .from(reviews)
          .where(and(eq(reviews.userId, userId), eq(reviews.id, eventId)));
        if (
          receipt &&
          (receipt.cancelsReviewId !== reviewId ||
            (submittedAt && receipt.submittedAt?.getTime() !== submittedAt.getTime()))
        )
          throw new ReviewIdReused();
        const [original] = await tx
          .select()
          .from(reviews)
          .where(
            and(
              eq(reviews.userId, userId),
              eq(reviews.id, reviewId),
              isNull(reviews.cancelsReviewId),
              eq(reviews.resetsLearning, false),
            ),
          );
        if (!original?.priorState) throw new CardNotFound(reviewId);
        const [card] = await tx
          .select()
          .from(cards)
          .where(and(eq(cards.userId, userId), eq(cards.id, original.cardId)));
        if (!card) throw new CardNotFound(original.cardId);
        const [existing] = await tx
          .select()
          .from(reviews)
          .where(and(eq(reviews.userId, userId), eq(reviews.cancelsReviewId, reviewId)));
        if (existing) {
          if (alias && alias.cancellationId !== existing.id) throw new ReviewIdReused();
          if (!receipt && !aliasReceipt) {
            // Acknowledging an already-canceled target still consumes this
            // command identity, without inserting a duplicate cancellation.
            await tx.insert(syncReceipts).values({
              userId,
              fingerprint,
              outcome: {
                clamped: false,
                reviewUndo: {
                  targetId: reviewId,
                  submittedAt: submittedAt?.toISOString() ?? null,
                  cancellationId: existing.id,
                },
              },
            });
          }
          return { ...card, cancellationId: existing.id };
        }
        if (card.purgedAt) throw new CardNotFound(card.id);
        const rev = await nextRev(tx, userId);
        await tx
          .insert(reviews)
          .values({
            ...original,
            id: eventId,
            cancelsReviewId: reviewId,
            submittedAt: submittedAt ?? null,
            createdAt: new Date(),
            rev,
          })
          .onConflictDoNothing();
        const [written] = await tx
          .select({ id: reviews.id, cancelsReviewId: reviews.cancelsReviewId })
          .from(reviews)
          .where(and(eq(reviews.userId, userId), eq(reviews.id, eventId)))
          .limit(1);
        if (!written) {
          const [concurrent] = await tx
            .select({ id: reviews.id })
            .from(reviews)
            .where(and(eq(reviews.userId, userId), eq(reviews.cancelsReviewId, reviewId)))
            .limit(1);
          if (concurrent) return { ...card, cancellationId: concurrent.id };
        }
        if (!written) throw new CardNotFound(reviewId);
        if (written.cancelsReviewId !== reviewId) throw new ReviewIdReused();
        const state = await projectionFor(tx, userId, card.id);
        const [updated] = await tx
          .update(cards)
          .set({
            ...fromSchedulingState(state),
            placedDue: state.state === 'new' ? null : state.due,
            rev,
            updatedAt: new Date(),
          })
          .where(and(eq(cards.userId, userId), eq(cards.id, card.id)))
          .returning();
        if (!updated) throw new CardNotFound(card.id);
        // The undone answer may have opened a direction. It is taken back only
        // while it no longer qualifies and has never been used.
        await progressNotes(tx, userId, [updated.noteId], {
          now: new Date(),
          rev,
          undoneReviewId: reviewId,
        });
        return { ...updated, cancellationId: eventId };
      });
    },
    async record(input) {
      return run(async (tx) => {
        const id = input.id ?? uuidV7();
        // Serialize projection reads as well as writes with recent-answer undo.
        await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
        const [aliasReceipt] = await tx
          .select({ fingerprint: syncReceipts.fingerprint })
          .from(syncReceipts)
          .where(
            and(eq(syncReceipts.userId, userId), eq(syncReceipts.fingerprint, `review-undo:${id}`)),
          );
        if (aliasReceipt) throw new ReviewIdReused();
        const [existing] = await tx
          .select()
          .from(reviews)
          .where(and(eq(reviews.userId, userId), eq(reviews.id, id)));
        if (
          existing &&
          (existing.cardId !== input.cardId ||
            existing.cancelsReviewId !== null ||
            existing.resetsLearning ||
            existing.rating !== ratingToWord(input.rating) ||
            existing.durationMs !== (input.durationMs ?? 0) ||
            (existing.submittedAt !== null &&
              existing.submittedAt.getTime() !== (input.submittedAt ?? input.now).getTime()))
        )
          throw new ReviewIdReused();

        const [card] = await tx
          .select()
          .from(cards)
          .where(and(eq(cards.userId, userId), eq(cards.id, input.cardId)))
          .limit(1);

        if (!card || (!existing && card.purgedAt !== null)) {
          throw new CardNotFound(input.cardId);
        }
        if (existing)
          return {
            review: existing,
            card,
            state: toSchedulingState(card),
            applied: false,
            opened: [],
          };
        const rev = await nextRev(tx, userId);

        const config = await schedulerConfigFor(tx, userId);
        const outcome = review(
          toSchedulingState(card),
          input.rating,
          input.now,
          config,
          input.rng ?? createSeededRandom(seedFromReviewId(id)),
          input.durationMs ?? 0,
        );

        const columns = fromReviewLog(outcome.log);

        // The account lock makes the duplicate check above atomic with this
        // insert. The unique key also rejects an id owned by another account.
        const [written] = await tx
          .insert(reviews)
          .values({
            id,
            userId,
            cardId: card.id,
            submittedAt: input.submittedAt ?? input.now,
            ...columns,
            priorState: {
              ...fromSchedulingState(toSchedulingState(card)),
              placedDue: card.placedDue,
            },
            rev,
          })
          .onConflictDoNothing({ target: reviews.id })
          .returning();

        if (!written) {
          const [existing] = await tx
            .select()
            .from(reviews)
            .where(and(eq(reviews.userId, userId), eq(reviews.id, id)))
            .limit(1);

          if (!existing) {
            // The id belongs to somebody else's review. Saying so would confirm
            // that it exists, so it reads as a card that is not there.
            throw new CardNotFound(input.cardId);
          }

          return {
            review: existing,
            card,
            state: toSchedulingState(card),
            applied: false,
            opened: [],
          };
        }

        const projected = await projectionFor(tx, userId, card.id);
        const next = fromSchedulingState(projected);

        const [updated] = await tx
          .update(cards)
          .set({
            ...next,
            placedDue: projected.state === 'new' ? null : projected.due,
            updatedAt: new Date(),
            rev,
          })
          .where(and(eq(cards.userId, userId), eq(cards.id, card.id)))
          .returning();

        if (!updated) {
          throw new Error('the card was not updated');
        }

        // Still under the account lock: the stability this answer produced may
        // open the Note's next direction, exactly once whoever delivers it.
        const { opened } = await progressNotes(tx, userId, [updated.noteId], {
          now: new Date(),
          rev,
          reviewId: id,
        });

        return { review: written, card: updated, state: projected, applied: true, opened };
      });
    },

    async forCard(cardId) {
      return run(async (tx) => (await logFor(tx, userId, cardId)).map(toReviewLog));
    },

    async countForCards(cardIds) {
      if (cardIds.length === 0) return 0;
      return run(async (tx) => {
        const [row] = await tx
          .select({ total: count() })
          .from(reviews)
          .where(
            and(
              eq(reviews.userId, userId),
              inArray(reviews.cardId, [...cardIds]),
              // A compensation is an immutable history row, but it is not an
              // answer. The target answer remains part of historical counts.
              isNull(reviews.cancelsReviewId),
              eq(reviews.resetsLearning, false),
            ),
          );
        return row?.total ?? 0;
      });
    },

    async workload(includePriorDue = false) {
      return run(async (tx) => {
        const rows = await tx
          .select({
            review: {
              rating: reviews.rating,
              reviewedAt: reviews.reviewedAt,
              elapsedDays: reviews.elapsedDays,
              scheduledDays: reviews.scheduledDays,
              placedDue: reviews.placedDue,
              stateBefore: reviews.stateBefore,
              stabilityBefore: reviews.stabilityBefore,
              difficultyBefore: reviews.difficultyBefore,
              durationMs: reviews.durationMs,
              cardId: reviews.cardId,
            },
            priorDue: includePriorDue
              ? sql<string | null>`${reviews.priorState}->>'due'`
              : sql<null>`null`,
            direction: cards.direction,
            deckId: cards.deckId,
            noteId: cards.noteId,
          })
          .from(reviews)
          .innerJoin(cards, and(eq(cards.userId, userId), eq(cards.id, reviews.cardId)))
          .where(
            and(
              eq(reviews.userId, userId),
              isNull(reviews.cancelsReviewId),
              eq(reviews.resetsLearning, false),
              sql`not exists (select 1 from reviews cancellation where cancellation.user_id = ${userId} and cancellation.cancels_review_id = ${reviews.id})`,
            ),
          )
          .orderBy(asc(reviews.reviewedAt), asc(reviews.id));

        return rows.map(({ review: row, direction, deckId, noteId, priorDue }) => ({
          ...toReviewLog(row),
          cardId: row.cardId,
          deckId,
          noteId,
          direction: direction as WorkloadReview['direction'],
          priorDue: priorDue ? new Date(priorDue) : null,
        }));
      });
    },

    async recentEvents(cardId, offset, limit) {
      return run(async (tx) => {
        const rows = await tx
          .select({
            event: reviews,
            undone: sql<boolean>`exists (
              select 1 from reviews cancellation
              where cancellation.user_id = ${userId} and cancellation.cancels_review_id = reviews.id
            )`,
          })
          .from(reviews)
          .where(and(eq(reviews.userId, userId), eq(reviews.cardId, cardId)))
          .orderBy(desc(reviews.reviewedAt), desc(reviews.rev), desc(reviews.id))
          .offset(offset)
          .limit(limit);
        return rows.map(({ event, undone }) => ({ ...event, undone }));
      });
    },

    async rebuild(cardId) {
      return run((tx) => projectionFor(tx, userId, cardId));
    },

    async append(entries) {
      if (entries.length === 0) {
        return 0;
      }

      return run(async (tx) => {
        const rev = await nextRev(tx, userId);
        let written = 0;

        for (let start = 0; start < entries.length; start += 200) {
          const batch = entries.slice(start, start + 200).map((entry) => ({
            id: uuidV7(),
            userId,
            cardId: entry.cardId,
            ...fromReviewLog(entry.log),
            rev,
          }));

          const rows = await tx.insert(reviews).values(batch).returning({ id: reviews.id });

          written += rows.length;
        }

        return written;
      });
    },
  };
}
