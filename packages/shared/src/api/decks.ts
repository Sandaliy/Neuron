import { z } from 'zod';

import { deckSettingsSchema, hasBothLanguagesOrNeither } from '../deck-settings.js';
import { waveOrderSchema } from '../learning-waves.js';

import { idSchema, nameSchema } from './common.js';

/**
 * Folders and leaf study decks share one collection hierarchy.
 *
 * Every schema here is strict: a field the server does not know about is a
 * rejected request, not a silently ignored one. A client sending `parentID`
 * instead of `parentId` should find out immediately rather than wonder for a
 * week why nothing moves.
 */

export const deckSchema = z.object({
  kind: z.enum(['folder', 'deck']),
  id: idSchema,
  name: z.string(),
  parentId: idSchema.nullable(),
  position: z.number().int(),
  /** Ancestors, root first, this deck not included. */
  path: z.array(idSchema),
  settings: deckSettingsSchema.nullable(),
  waveOrder: waveOrderSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  rev: z.number().int(),
});

export type Deck = z.infer<typeof deckSchema>;

/** A deck with its children, as the library screen draws it. */
export interface DeckNode extends Deck {
  readonly noteCount?: number | undefined;
  readonly children: readonly DeckNode[];
  /** Cards waiting, this deck and everything under it. */
  readonly due: number;
  /** Cards never answered, this deck and everything under it. */
  readonly fresh: number;
  /** The next future card in this subtree, when one exists. */
  readonly nextDue?: string | null | undefined;
}

export const deckNodeSchema: z.ZodType<DeckNode> = deckSchema
  .extend({
    noteCount: z.number().int().min(0).optional(),
    due: z.number().int().min(0),
    fresh: z.number().int().min(0),
    nextDue: z.string().nullable().optional(),
    children: z.lazy(() => z.array(deckNodeSchema)),
  })
  .describe('A deck and its subtree, with the counts rolled up');

export const deckTreeSchema = z.object({ decks: z.array(deckNodeSchema) });

/** A soft-deleted deck, kept separate from the live library tree. */
export const deletedDeckSchema = deckSchema.extend({
  context: z.boolean().default(false),
  /** Original ancestors, root first, resolved when the recovery list was read. */
  pathNames: z.array(z.string()),
  /** A deleted parent must be restored before this deck can be restored. */
  parentDeleted: z.boolean(),
});

export type DeletedDeck = z.infer<typeof deletedDeckSchema>;

export const deletedDeckListSchema = z.object({ decks: z.array(deletedDeckSchema) });

/**
 * A new folder or deck.
 *
 * The current app always sends a deck's two languages in `settings`. A request
 * with no language at all is what an older installed app sends, and it still
 * makes the deck, which then says that its languages are missing. A deck with
 * one language and not the other is refused: no version sends that.
 */
export const createDeckSchema = z
  .strictObject({
    kind: z.enum(['folder', 'deck']).default('deck'),
    /** Supply one when the deck was made offline, so it keeps its identity. */
    id: idSchema.optional(),
    name: nameSchema,
    parentId: idSchema.nullish(),
    settings: deckSettingsSchema.nullish(),
  })
  .refine((value) => value.kind === 'folder' || hasBothLanguagesOrNeither(value.settings), {
    message: 'a deck needs both languages',
    path: ['settings'],
  });

export const updateDeckSchema = z
  .strictObject({
    name: nameSchema.optional(),
    /** Null clears the deck's own settings, so it inherits again. */
    settings: deckSettingsSchema.nullish(),
    waveOrder: waveOrderSchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.settings !== undefined || value.waveOrder !== undefined,
    'needs something to change',
  );

/** A durable rename is a compare-and-set against the observed entity revision. */
export const renameDeckCommandSchema = z.strictObject({
  accountId: z.string().min(1),
  operationId: idSchema,
  baseRev: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  name: nameSchema,
});
export type RenameDeckCommand = z.infer<typeof renameDeckCommandSchema>;
export const renameDeckResultSchema = z.object({
  operationId: idSchema,
  status: z.enum(['applied', 'conflict']),
  revision: z.number().int().nonnegative(),
  reason: z.enum(['changed_remotely', 'deleted_remotely']).optional(),
});
export type RenameDeckResult = z.infer<typeof renameDeckResultSchema>;

export const moveDeckSchema = z.strictObject({
  /** Exact insertion anchor; null or omitted appends at this level. */
  beforeId: idSchema.nullish(),
  /** Null moves the deck to the root. */
  parentId: idSchema.nullable(),
});

/**
 * A reorder rewrites one level at a time.
 *
 * The whole level rather than one deck's new index, because a client that sends
 * "put this third" and a server that has since gained a deck disagree about
 * what third means. Sending the order in full leaves no room for that.
 */
export const reorderDecksSchema = z.strictObject({
  parentId: idSchema.nullable(),
  order: z.array(idSchema).min(1).max(500),
});

/** The irreversible product action requires an explicit, machine-checked acknowledgement. */
export const purgeConfirmationSchema = z.strictObject({ confirmed: z.literal(true) });

/** Server-calculated impact for permanently removing recoverable collection content. */
export const purgeImpactSchema = z.object({
  name: z.string(),
  folders: z.number().int().min(0),
  decks: z.number().int().min(0),
  notes: z.number().int().min(0),
  cards: z.number().int().min(0),
});

export type PurgeImpact = z.infer<typeof purgeImpactSchema>;

export type CreateDeckBody = z.infer<typeof createDeckSchema>;
export type UpdateDeckBody = z.infer<typeof updateDeckSchema>;
export type MoveDeckBody = z.infer<typeof moveDeckSchema>;
export type ReorderDecksBody = z.infer<typeof reorderDecksSchema>;
