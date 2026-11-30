import { and, asc, count, eq, getTableColumns, isNull, sql } from 'drizzle-orm';

import { deckSettingsSchema, possibleCards, uuidV7 } from '@neuron/shared';
import type { DeckSettings, NoteFields, NoteTypeName, WaveOrder } from '@neuron/shared';

import { cards, decks, notes, noteTypes } from '../schema/index.js';

import { requireLiveDeck, restoreDeck, rewriteDeckSubtree, softDeleteDeck } from './restoration.js';
import { nextRev } from './session.js';

import type { Runner, Tx } from './session.js';

/**
 * Folders and leaf study decks share one collection hierarchy.
 *
 * The tree is stored as a `path` array of ancestors on every row, so "give me
 * everything under this folder" is one indexed query rather than a walk. The
 * cost of that is keeping the array true, which is what most of this file is
 * about: a move has to rewrite the path of every row underneath the deck being
 * moved, and it has to happen in the transaction that moved it.
 */

export type DeckRow = typeof decks.$inferSelect & { readonly noteCount?: number };

export interface CreateDeck {
  /** Supply one when the client made it offline. Otherwise one is generated. */
  readonly id?: string;
  readonly name: string;
  readonly kind?: 'folder' | 'deck';
  readonly parentId?: string | null;
  readonly settings?: DeckSettings | null;
}

export interface DeckRepository {
  create: (input: CreateDeck) => Promise<DeckRow>;
  byId: (id: string) => Promise<DeckRow | undefined>;
  list: () => Promise<DeckRow[]>;
  /** Soft-deleted decks only, for the recovery screen. */
  listDeleted: () => Promise<DeckRow[]>;
  /** The deck itself and everything under it, at any depth. */
  subtree: (id: string) => Promise<DeckRow[]>;
  /** The deck and its ancestors, root first, for resolving settings. */
  chain: (id: string) => Promise<DeckRow[]>;
  rename: (id: string, name: string) => Promise<DeckRow | undefined>;
  updateSettings: (id: string, settings: DeckSettings | null) => Promise<DeckRow | undefined>;
  updateWaveOrder: (id: string, waveOrder: WaveOrder) => Promise<DeckRow>;
  move: (
    id: string,
    parentId: string | null,
    beforeId?: string | null,
  ) => Promise<DeckRow | undefined>;
  /**
   * Rewrites the order of one level.
   *
   * The whole level at once rather than one deck's new index, because a client
   * that says "put this third" and a server that has gained a deck since do not
   * mean the same thing by third.
   */
  reorder: (parentId: string | null, order: readonly string[]) => Promise<DeckRow[]>;
  /** Marks the deck and everything under it. Nothing is removed. */
  softDelete: (id: string) => Promise<number>;
  /** Restores a deleted root and its descendants from the same deletion operation. */
  restore: (id: string) => Promise<number>;
}

/** A deck that has to exist for the operation to make sense. */
export class DeckNotFound extends Error {
  override readonly name = 'DeckNotFound';

  constructor(id: string) {
    super(`no deck ${id}`);
  }
}

/** A move that would put a deck inside itself. */
export class DeckCycle extends Error {
  override readonly name = 'DeckCycle';

  constructor() {
    super('a deck cannot be moved into itself or into one of its own children');
  }
}

async function loadDeck(tx: Tx, userId: string, id: string): Promise<DeckRow> {
  const [row] = await tx
    .select()
    .from(decks)
    .where(and(eq(decks.userId, userId), eq(decks.id, id), isNull(decks.deletedAt)))
    .limit(1);

  if (!row) {
    throw new DeckNotFound(id);
  }

  return row;
}

/**
 * Where a new deck sits among its siblings.
 *
 * @param tx the transaction
 * @param userId the owner
 * @param parentId the parent, or null at the root
 * @returns one past the last sibling
 */
async function nextPosition(tx: Tx, userId: string, parentId: string | null): Promise<number> {
  const [row] = await tx
    .select({ next: sql<number>`coalesce(max(${decks.position}), -1) + 1` })
    .from(decks)
    .where(
      and(
        eq(decks.userId, userId),
        parentId === null ? isNull(decks.parentId) : eq(decks.parentId, parentId),
        isNull(decks.deletedAt),
      ),
    );

  return row?.next ?? 0;
}

export function deckRepository(
  userId: string,
  run: Runner,
  batchRevision?: number,
): DeckRepository {
  return {
    async create(input) {
      return run(async (tx) => {
        const rev = await nextRev(tx, userId);
        const parentId = input.parentId ?? null;
        if (parentId !== null) await requireLiveDeck(tx, userId, parentId, 'folder');
        const parent = parentId === null ? undefined : await loadDeck(tx, userId, parentId);
        const path = parent ? [...parent.path, parent.id] : [];
        const settings = input.settings ? deckSettingsSchema.parse(input.settings) : null;
        const [row] = await tx
          .insert(decks)
          .values({
            id: input.id ?? uuidV7(),
            userId,
            parentId,
            name: input.name.trim(),
            kind: input.kind ?? 'deck',
            position: await nextPosition(tx, userId, parentId),
            path,
            settings,
            rev,
          })
          .returning();

        if (!row) {
          throw new Error('the deck was not written');
        }

        return row;
      });
    },

    async byId(id) {
      return run(async (tx) => {
        const [row] = await tx
          .select()
          .from(decks)
          .where(and(eq(decks.userId, userId), eq(decks.id, id), isNull(decks.deletedAt)))
          .limit(1);

        return row;
      });
    },

    async list() {
      return run(async (tx) => {
        const noteCounts = tx
          .select({ deckId: notes.deckId, total: count().as('note_count') })
          .from(notes)
          .where(and(eq(notes.userId, userId), isNull(notes.deletedAt), isNull(notes.purgedAt)))
          .groupBy(notes.deckId)
          .as('note_counts');
        return tx
          .select({
            ...getTableColumns(decks),
            noteCount: sql<number>`coalesce(${noteCounts.total}, 0)`.mapWith(Number),
          })
          .from(decks)
          .leftJoin(noteCounts, eq(noteCounts.deckId, decks.id))
          .where(and(eq(decks.userId, userId), isNull(decks.deletedAt)))
          .orderBy(asc(decks.position), asc(decks.name));
      });
    },

    async listDeleted() {
      return run(async (tx) =>
        tx
          .select()
          .from(decks)
          .where(
            and(
              eq(decks.userId, userId),
              sql`${decks.deletedAt} is not null`,
              isNull(decks.purgedAt),
            ),
          )
          .orderBy(asc(decks.deletedAt), asc(decks.position), asc(decks.name)),
      );
    },

    async subtree(id) {
      return run(async (tx) =>
        tx
          .select()
          .from(decks)
          .where(
            and(
              eq(decks.userId, userId),
              isNull(decks.deletedAt),
              // The deck itself, plus every row that names it as an ancestor.
              sql`(${decks.id} = ${id} or ${decks.path} @> array[${id}]::uuid[])`,
            ),
          )
          .orderBy(asc(decks.position), asc(decks.name)),
      );
    },

    async chain(id) {
      return run(async (tx) => {
        const deck = await loadDeck(tx, userId, id);

        if (deck.path.length === 0) {
          return [deck];
        }

        const ancestors = await tx
          .select()
          .from(decks)
          .where(
            and(
              eq(decks.userId, userId),
              sql`${decks.id} = any(array[${sql.join(
                deck.path.map((ancestor) => sql`${ancestor}`),
                sql`, `,
              )}]::uuid[])`,
            ),
          );

        // Ordered by the path itself rather than by whatever came back, since
        // the chain has to read root first for settings to resolve correctly.
        const byId = new Map(ancestors.map((row) => [row.id, row]));
        const ordered = deck.path.flatMap((ancestor) => {
          const row = byId.get(ancestor);

          return row ? [row] : [];
        });

        return [...ordered, deck];
      });
    },

    async rename(id, name) {
      return run(async (tx) => {
        const rev = await nextRev(tx, userId);

        const [row] = await tx
          .update(decks)
          .set({ name: name.trim(), updatedAt: new Date(), rev })
          .where(and(eq(decks.userId, userId), eq(decks.id, id), isNull(decks.deletedAt)))
          .returning();

        return row;
      });
    },

    async updateSettings(id, settings) {
      return run(async (tx) => {
        const parsed = settings === null ? null : deckSettingsSchema.parse(settings);
        const rev = batchRevision ?? (await nextRev(tx, userId));

        const [row] = await tx
          .update(decks)
          .set({ settings: parsed, updatedAt: new Date(), rev })
          .where(and(eq(decks.userId, userId), eq(decks.id, id), isNull(decks.deletedAt)))
          .returning();

        // Explicit zero-stability rungs enable skills on existing material too.
        // The user revision lock serializes creation with imports and note edits.
        // Existing identities (including deleted directions) are never replaced.
        if (row?.kind === 'deck' && parsed?.ladder) {
          const enabled = new Set(
            parsed.ladder
              .filter((rung) => rung.opensAtStability === 0)
              .map((rung) => rung.direction),
          );
          const material = await tx
            .select({ note: notes, type: noteTypes.name })
            .from(notes)
            .innerJoin(noteTypes, eq(notes.noteTypeId, noteTypes.id))
            .where(
              and(
                eq(notes.userId, userId),
                eq(notes.deckId, id),
                isNull(notes.deletedAt),
                isNull(notes.purgedAt),
              ),
            );
          const existing = await tx
            .select({ noteId: cards.noteId, direction: cards.direction, slot: cards.slot })
            .from(cards)
            .where(and(eq(cards.userId, userId), eq(cards.deckId, id)));
          const present = new Set(
            existing.map((card) => `${card.noteId}:${card.direction}:${card.slot}`),
          );
          const now = new Date();
          const missing = material.flatMap(({ note, type }) =>
            possibleCards(type as NoteTypeName, note.fields as NoteFields)
              .filter(
                (card) =>
                  enabled.has(card.direction) &&
                  card.front.length > 0 &&
                  card.back.length > 0 &&
                  !present.has(`${note.id}:${card.direction}:${card.slot}`),
              )
              .map((card) => ({
                id: uuidV7(),
                userId,
                noteId: note.id,
                deckId: id,
                direction: card.direction,
                slot: card.slot,
                due: now,
                unlockedAt: now,
                unlockReason: 'opening' as const,
                rev,
              })),
          );
          for (let at = 0; at < missing.length; at += 500) {
            await tx
              .insert(cards)
              .values(missing.slice(at, at + 500))
              .onConflictDoNothing();
          }
        }
        return row;
      });
    },

    async updateWaveOrder(id, waveOrder) {
      return run(async (tx) => {
        const rev = batchRevision ?? (await nextRev(tx, userId));
        await requireLiveDeck(tx, userId, id, 'deck');
        const [row] = await tx
          .update(decks)
          .set({ waveOrder, updatedAt: new Date(), rev })
          .where(and(eq(decks.userId, userId), eq(decks.id, id), isNull(decks.deletedAt)))
          .returning();
        if (!row) throw new DeckNotFound(id);
        return row;
      });
    },

    async move(id, parentId, beforeId = null) {
      return run(async (tx) => {
        const rev = await nextRev(tx, userId);
        const deck = await loadDeck(tx, userId, id);
        await requireLiveDeck(tx, userId, id, deck.kind);
        const newPath =
          parentId === null ? [] : await requireLiveDeck(tx, userId, parentId, 'folder');

        if (newPath.includes(id)) throw new DeckCycle();
        const now = new Date();

        // Rebuild from parent links so a stale legacy path cannot miss a
        // descendant or let a move create an inconsistent tree.
        await rewriteDeckSubtree(tx, userId, id, newPath, rev, now);

        const [row] = await tx
          .update(decks)
          .set({
            parentId,
            path: newPath,
            position: await nextPosition(tx, userId, parentId),
            updatedAt: now,
            rev,
          })
          .where(and(eq(decks.userId, userId), eq(decks.id, id)))
          .returning();

        const siblings = await tx
          .select()
          .from(decks)
          .where(
            and(
              eq(decks.userId, userId),
              isNull(decks.deletedAt),
              parentId === null ? isNull(decks.parentId) : eq(decks.parentId, parentId),
            ),
          )
          .orderBy(asc(decks.position), asc(decks.id));
        const ordered = siblings.filter((item) => item.id !== id);
        const at =
          beforeId === null ? ordered.length : ordered.findIndex((item) => item.id === beforeId);
        if (at < 0) throw new DeckNotFound(beforeId!);
        if (!row) throw new DeckNotFound(id);
        ordered.splice(at, 0, row);
        for (const [position, sibling] of ordered.entries()) {
          await tx
            .update(decks)
            .set({ position, updatedAt: now, rev })
            .where(and(eq(decks.userId, userId), eq(decks.id, sibling.id)));
        }
        row.position = at;
        return row;
      });
    },

    async reorder(parentId, order) {
      return run(async (tx) => {
        const siblings = await tx
          .select({ id: decks.id })
          .from(decks)
          .where(
            and(
              eq(decks.userId, userId),
              parentId === null ? isNull(decks.parentId) : eq(decks.parentId, parentId),
              isNull(decks.deletedAt),
            ),
          );

        const present = new Set(siblings.map((row) => row.id));

        // Every deck named has to be a child of this parent. A list holding an
        // id from somewhere else is a client that has lost track of the tree,
        // and quietly ignoring it would leave the two disagreeing about the
        // order from then on.
        for (const deckId of order) {
          if (!present.has(deckId)) {
            throw new DeckNotFound(deckId);
          }
        }

        const rev = await nextRev(tx, userId);
        const now = new Date();
        const written: DeckRow[] = [];

        for (const [position, deckId] of order.entries()) {
          const [row] = await tx
            .update(decks)
            .set({ position, updatedAt: now, rev })
            .where(and(eq(decks.userId, userId), eq(decks.id, deckId)))
            .returning();

          if (row) {
            written.push(row);
          }
        }

        return written;
      });
    },

    async softDelete(id) {
      return run(async (tx) => {
        const rev = await nextRev(tx, userId);
        return softDeleteDeck(tx, userId, id, rev, new Date());
      });
    },

    async restore(id) {
      return run(async (tx) => {
        const rev = await nextRev(tx, userId);
        return restoreDeck(tx, userId, id, rev, new Date());
      });
    },
  };
}
