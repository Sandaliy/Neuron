import { z } from 'zod';

import { LANGUAGE_CODES } from '../languages.js';
import { isRecentNoteSort, readRecentNoteCursor } from '../note-recency.js';
import { noteStatusSchema, noteTypeSchema } from '../note-types.js';
import { triageMarkSchema } from '../triage.js';

import { cardStateSchema, cardDirectionSchema } from './cards.js';
import { cursorSchema, idSchema, tagSchema } from './common.js';

/**
 * Notes: the facts, and the ways of asking for them.
 *
 * `fields` is deliberately loose here and strict one layer in. What a `vocab`
 * note has to contain is decided by the schemas in note-types.ts, keyed by the
 * type the note claims to be, and that check cannot be expressed in the same
 * object as the type name it depends on.
 */

export const cardStateCountsSchema = z.object({
  new: z.number().int().nonnegative(),
  learning: z.number().int().nonnegative(),
  review: z.number().int().nonnegative(),
  relearning: z.number().int().nonnegative(),
});

export type CardStateCounts = z.infer<typeof cardStateCountsSchema>;

export const noteSchema = z.object({
  id: idSchema,
  deckId: idSchema,
  noteType: noteTypeSchema,
  fields: z.record(z.string(), z.unknown()),
  tags: z.array(z.string()),
  source: z.string().nullable(),
  rank: z.number().int().nullable(),
  status: noteStatusSchema,
  /** Unsure or New from triage, beside an active status. Absent on rows saved before triage. */
  triage: triageMarkSchema.nullable().optional(),
  importBatchId: idSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  rev: z.number().int(),
  /** Present on bounded browse pages, never a per-row card request. */
  cardStates: cardStateCountsSchema.optional(),
  studyCards: z
    .array(
      z.object({
        state: cardStateSchema,
        direction: cardDirectionSchema,
        due: z.string(),
        suspendedAt: z.string().nullable(),
      }),
    )
    .optional(),
});

export type Note = z.infer<typeof noteSchema>;

/** A soft-deleted note with the original deck chain needed for recovery. */
export const deletedNoteSchema = noteSchema.extend({
  /** Original deck chain, root first and including the note's deck. */
  deckPath: z.array(z.string()),
  /** A note cannot return until every deck in that chain is live. */
  deckLive: z.boolean(),
});

export type DeletedNote = z.infer<typeof deletedNoteSchema>;

export const deletedNoteListSchema = z.object({ notes: z.array(deletedNoteSchema) });

/**
 * How a list of notes is ordered.
 *
 * `created` is the order they arrived in, which for an import is the order of
 * the file and therefore usually the order of the lesson. `alpha` is by the
 * word itself. `rank` is by frequency, so an unfinished list of five thousand
 * still teaches the most useful eight hundred rather than a random eight
 * hundred.
 */
export const NOTE_SORTS = ['created', 'alpha', 'rank'] as const;
export const NOTE_BROWSE_SORTS = [...NOTE_SORTS, 'created-desc', 'updated-desc'] as const;

export const noteSortSchema = z.enum(NOTE_SORTS);

export type NoteSort = z.infer<typeof noteSortSchema>;
export const noteBrowseSortSchema = z.enum(NOTE_BROWSE_SORTS);
export type NoteBrowseSort = z.infer<typeof noteBrowseSortSchema>;

/**
 * How many notes one page may hold.
 *
 * Higher than everything else in the api, and deliberately. A deck of five
 * thousand words at two hundred a page is twenty five round trips before the
 * list is complete, which on a cold function is most of a minute. The rows are
 * small, so the larger page is cheaper than the latency it removes.
 */
export const MAX_NOTE_PAGE_SIZE = 1000;

export const noteLimitSchema = z.coerce.number().int().min(1).max(MAX_NOTE_PAGE_SIZE);

/** No inherited Deck language. Omitting the parameter keeps the legacy unscoped read. */
export const noteTagLanguageSchema = z.enum([...LANGUAGE_CODES, 'unset']);
export type NoteTagLanguage = z.infer<typeof noteTagLanguageSchema>;

export const listNotesSchema = z
  .strictObject({
    deckId: idSchema.optional(),
    /** Whether the decks under `deckId` count as well. Default is that they do. */
    subtree: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    status: noteStatusSchema.optional(),
    tag: z.string().min(1).max(60).optional(),
    tagLanguage: noteTagLanguageSchema.optional(),
    /** Where the notes came from, as it was recorded on the import. */
    source: z.string().min(1).max(200).optional(),
    /** Notes that have at least one card in this state. */
    cardState: cardStateSchema.optional(),
    /** Matches the term, the translation and the tags, case insensitively. */
    search: z.string().trim().min(1).max(100).optional(),
    sort: noteBrowseSortSchema.default('created'),
    limit: noteLimitSchema.optional(),
    cursor: cursorSchema.optional(),
  })
  .superRefine((query, context) => {
    if (
      query.cursor !== undefined &&
      isRecentNoteSort(query.sort) &&
      readRecentNoteCursor(query.cursor)?.sort !== query.sort
    ) {
      context.addIssue({ code: 'custom', path: ['cursor'], message: 'Invalid recent Note cursor' });
    }
  });

/** Read-only discovery of exact saved metadata, bounded independently of Note pages. */
export const noteCategoryQuerySchema = z
  .strictObject({
    kind: z.enum(['tag', 'source']),
    tagLanguage: noteTagLanguageSchema.optional(),
    search: z.string().trim().max(100).optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  })
  .refine(({ kind, tagLanguage }) => kind === 'tag' || tagLanguage === undefined, {
    path: ['tagLanguage'],
    message: 'Language applies to tags',
  });
export type NoteCategoryQuery = z.infer<typeof noteCategoryQuerySchema>;
export const noteCategoryPageSchema = z.object({
  items: z.array(z.object({ value: z.string(), count: z.number().int().nonnegative() })).max(200),
  total: z.number().int().nonnegative(),
  nextCursor: z.string().optional(),
});
export type NoteCategoryPage = z.infer<typeof noteCategoryPageSchema>;

export const createNoteSchema = z.strictObject({
  id: idSchema.optional(),
  deckId: idSchema,
  noteType: noteTypeSchema,
  fields: z.record(z.string(), z.unknown()),
  tags: z.array(tagSchema).max(50).optional(),
  source: z.string().trim().max(200).nullish(),
  rank: z.number().int().min(0).nullish(),
  status: noteStatusSchema.optional(),
  importBatchId: idSchema.nullish(),
});

export const updateNoteSchema = z
  .strictObject({
    fields: z.record(z.string(), z.unknown()).optional(),
    /** Fill blanks on the same note type, without changing metadata or removing cards. */
    merge: z.literal(true).optional(),
    /** Frozen identity and destination of a resumable fill-blank merge. */
    importMerge: z.strictObject({ attemptId: idSchema, deckId: idSchema }).optional(),
    tags: z.array(tagSchema).max(50).optional(),
    status: noteStatusSchema.optional(),
    deckId: idSchema.optional(),
    /**
     * Changing the type, which is the one edit that can destroy a card.
     *
     * A word turned into a cloze sentence can no longer be asked the way it was
     * being asked, so its cards go and their schedules go with them. Everything
     * else about an edit keeps every card it had.
     */
    noteType: noteTypeSchema.optional(),
    /**
     * Permission to remove cards that have been answered.
     *
     * Without it the api refuses an edit that would throw away review history,
     * which makes the confirmation a rule rather than a habit of one screen.
     */
    discardCards: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'needs something to change')
  .refine(
    (value) => value.importMerge === undefined || value.merge === true,
    'importMerge requires merge',
  )
  .refine(
    (value) =>
      value.merge !== true ||
      (value.fields !== undefined &&
        value.noteType !== undefined &&
        Object.keys(value).every((key) =>
          ['merge', 'fields', 'noteType', 'importMerge'].includes(key),
        )),
    'merge needs fields and the same note type, without metadata changes',
  );

/** An exact, revision-checked edit of an existing Note. Card removals are excluded. */
export const editOfflineNoteCommandSchema = z.strictObject({
  accountId: z.string().min(1),
  operationId: idSchema,
  baseRev: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  fields: z.record(z.string(), z.unknown()),
  tags: z.array(tagSchema).max(50),
});
const noteEditResult = {
  operationId: idSchema,
  revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
};
export const editOfflineNoteResultSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...noteEditResult, status: z.literal('applied'), reason: z.never().optional() }),
  z.strictObject({
    ...noteEditResult,
    status: z.literal('conflict'),
    reason: z.enum(['changed_remotely', 'deleted_remotely']),
  }),
  z.strictObject({
    ...noteEditResult,
    status: z.literal('unsupported'),
    reason: z.literal('cards_would_be_lost'),
  }),
]);
export type EditOfflineNoteCommand = z.infer<typeof editOfflineNoteCommandSchema>;
export type EditOfflineNoteResult = z.infer<typeof editOfflineNoteResultSchema>;

/**
 * Creating a Note the device saved first. The Note id is chosen on the device
 * and never changes; the server still creates every Card and its schedule.
 */
export const createOfflineNoteCommandSchema = z.strictObject({
  accountId: z.string().min(1),
  operationId: idSchema,
  noteId: idSchema,
  deckId: idSchema,
  noteType: noteTypeSchema,
  fields: z.record(z.string(), z.unknown()),
  tags: z.array(tagSchema).max(50),
});
const noteCreateResult = {
  operationId: idSchema,
  noteId: idSchema,
  revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
};
export const createOfflineNoteResultSchema = z.discriminatedUnion('status', [
  z.strictObject({
    ...noteCreateResult,
    status: z.literal('applied'),
    reason: z.never().optional(),
  }),
  /** The destination was deleted, purged, or is no longer a Deck. Nothing was written. */
  z.strictObject({
    ...noteCreateResult,
    status: z.literal('conflict'),
    reason: z.literal('deck_unavailable'),
  }),
  /** The Note id already belongs to another row. Nothing was written. */
  z.strictObject({
    ...noteCreateResult,
    status: z.literal('rejected'),
    reason: z.literal('note_exists'),
  }),
]);
export type CreateOfflineNoteCommand = z.infer<typeof createOfflineNoteCommandSchema>;
export type CreateOfflineNoteResult = z.infer<typeof createOfflineNoteResultSchema>;

/**
 * Changing the status of many notes at once.
 *
 * Marking two hundred words as known after a placement test is one action to
 * the person doing it, and two hundred requests is how that action turns into a
 * spinner. Capped, because an unbounded batch is a way to hold a transaction
 * open for as long as somebody likes.
 */
/** How many notes one bulk request may name. */
export const BULK_LIMIT = 500;

const bulkIds = z.array(idSchema).min(1).max(BULK_LIMIT);

export const bulkStatusSchema = z.strictObject({
  ids: bulkIds,
  status: noteStatusSchema,
});

/** Moving a selection into another deck, cards and all. */
export const bulkMoveSchema = z.strictObject({
  ids: bulkIds,
  deckId: idSchema,
});

/**
 * Adding and removing tags across a selection.
 *
 * Both at once, because "replace one tag with another" is one action to the
 * person doing it and two requests is how it becomes half done.
 */
export const bulkTagsSchema = z
  .strictObject({
    ids: bulkIds,
    add: z.array(tagSchema).max(20).optional(),
    remove: z.array(tagSchema).max(20).optional(),
  })
  .refine(
    (value) => (value.add?.length ?? 0) + (value.remove?.length ?? 0) > 0,
    'needs a tag to add or remove',
  );

export const bulkDeleteSchema = z.strictObject({ ids: bulkIds });

/** Deleted cards without proven parent-note deletion stay deleted. Reviews are unchanged. */
export const restoreNoteResultSchema = z.object({
  restored: z.boolean(),
  cardsRestored: z.number().int().min(0),
  cardsRemainingDeleted: z.number().int().min(0),
});

export type RestoreNoteResult = z.infer<typeof restoreNoteResultSchema>;

export type CreateNoteBody = z.infer<typeof createNoteSchema>;
export type UpdateNoteBody = z.infer<typeof updateNoteSchema>;
export type ListNotesQuery = z.infer<typeof listNotesSchema>;
export type BulkStatusBody = z.infer<typeof bulkStatusSchema>;
export type BulkMoveBody = z.infer<typeof bulkMoveSchema>;
export type BulkTagsBody = z.infer<typeof bulkTagsSchema>;
export type BulkDeleteBody = z.infer<typeof bulkDeleteSchema>;
