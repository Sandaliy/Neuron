import { z } from 'zod';

import {
  apiErrorSchema,
  exportRequestSchema,
  bulkStatusSchema,
  triageDecisionsSchema,
  triageListSchema,
  triageQuerySchema,
  triageResultSchema,
  cardSchema,
  createDeckSchema,
  createOfflineDeckCommandSchema,
  createOfflineDeckResultSchema,
  createImportSchema,
  createNoteSchema,
  createPresetSchema,
  dailyStudySessionRequestSchema,
  dailyStudySessionSchema,
  cardHistorySchema,
  cardHistoryQuerySchema,
  progressSchema,
  progressQuerySchema,
  deletedDeckListSchema,
  deletedDeckSchema,
  deletedNoteListSchema,
  deletedNoteSchema,
  deckTreeSchema,
  deleteAccountSchema,
  dueCardsSchema,
  problemCardsQuerySchema,
  listNotesSchema,
  noteCategoryQuerySchema,
  noteCategoryPageSchema,
  contentQualityPageSchema,
  contentQualityQuerySchema,
  meSchema,
  moveDeckSchema,
  noteSchema,
  pullSyncResultSchema,
  pullSyncSchema,
  purgeConfirmationSchema,
  purgeImpactSchema,
  pushSyncResultSchema,
  pushSyncSchema,
  reorderDecksSchema,
  restoreNoteResultSchema,
  reviewBatchResultSchema,
  reviewResultSchema,
  studyPresetSchema,
  submitReviewBatchSchema,
  submitReviewSchema,
  undoReviewSchema,
  undoReviewResultSchema,
  practiceCommandSchema,
  practiceResultSchema,
  practiceRunsResultSchema,
  restartLearningSchema,
  unlockDirectionSchema,
  updateDeckSchema,
  renameDeckCommandSchema,
  renameDeckResultSchema,
  updateNoteSchema,
  updatePreferencesSchema,
  updatePresetSchema,
} from '@neuron/shared';

/**
 * The api described, generated from the schemas it actually validates with.
 *
 * Written by hand, this document would be wrong within a month. Every request
 * shape below is the same object the route parses the request with, turned into
 * JSON Schema by Zod itself, so a field added to a request is a field that
 * appears here without anybody remembering to add it.
 *
 * `io: 'input'` matters. Several schemas parse an ISO string into a Date, and
 * the documentation has to describe what a caller sends, not what the handler
 * ends up holding.
 */

const registry: Record<string, z.ZodType> = {
  ExportRequest: exportRequestSchema,
  ApiError: apiErrorSchema,
  DeckTree: deckTreeSchema,
  DeletedDeck: deletedDeckSchema,
  DeletedDeckList: deletedDeckListSchema,
  CreateDeck: createDeckSchema,
  CreateOfflineDeckCommand: createOfflineDeckCommandSchema,
  CreateOfflineDeckResult: createOfflineDeckResultSchema,
  UpdateDeck: updateDeckSchema,
  RenameDeckCommand: renameDeckCommandSchema,
  RenameDeckResult: renameDeckResultSchema,
  MoveDeck: moveDeckSchema,
  PurgeConfirmation: purgeConfirmationSchema,
  PurgeImpact: purgeImpactSchema,
  ReorderDecks: reorderDecksSchema,
  Note: noteSchema,
  DeletedNote: deletedNoteSchema,
  DeletedNoteList: deletedNoteListSchema,
  ListNotes: listNotesSchema,
  NoteCategoryPage: noteCategoryPageSchema,
  ContentQualityPage: contentQualityPageSchema,
  CreateNote: createNoteSchema,
  UpdateNote: updateNoteSchema,
  BulkStatus: bulkStatusSchema,
  TriageList: triageListSchema,
  TriageDecisions: triageDecisionsSchema,
  TriageResult: triageResultSchema,
  Card: cardSchema,
  DueCards: dueCardsSchema,
  UnlockDirection: unlockDirectionSchema,
  StudyPreset: studyPresetSchema,
  CreatePreset: createPresetSchema,
  DailyStudySessionRequest: dailyStudySessionRequestSchema,
  DailyStudySession: dailyStudySessionSchema,
  StudyProgress: progressSchema,
  CardHistory: cardHistorySchema,
  UpdatePreset: updatePresetSchema,
  CreateImport: createImportSchema,
  SubmitReview: submitReviewSchema,
  PracticeCommand: practiceCommandSchema,
  PracticeResult: practiceResultSchema,
  PracticeRuns: practiceRunsResultSchema,
  RestartLearning: restartLearningSchema,
  UndoReview: undoReviewSchema,
  UndoReviewResult: undoReviewResultSchema,
  SubmitReviewBatch: submitReviewBatchSchema,
  ReviewResult: reviewResultSchema,
  ReviewBatchResult: reviewBatchResultSchema,
  PullSync: pullSyncSchema,
  PullSyncResult: pullSyncResultSchema,
  PushSync: pushSyncSchema,
  PushSyncResult: pushSyncResultSchema,
  RestoreNoteResult: restoreNoteResultSchema,
  Me: meSchema,
  UpdatePreferences: updatePreferencesSchema,
  DeleteAccount: deleteAccountSchema,
};

/** A reference to a component, which is how every path below points at a shape. */
function ref(name: string) {
  return { $ref: `#/components/schemas/${name}` };
}

/** A JSON request body. */
function body(name: string) {
  return {
    required: true,
    content: { 'application/json': { schema: ref(name) } },
  };
}

/** A JSON response. */
function answer(description: string, name?: string) {
  return {
    description,
    ...(name === undefined ? {} : { content: { 'application/json': { schema: ref(name) } } }),
  };
}

/** The responses every endpoint can give, so they are not repeated thirty times. */
const commonErrors = {
  400: answer('The request did not match its schema', 'ApiError'),
  401: answer('No session, or one that has expired', 'ApiError'),
  404: answer('Not there, or not yours', 'ApiError'),
  409: answer('The current state prevents this operation', 'ApiError'),
  429: answer('Too many requests. retry-after says how long', 'ApiError'),
  500: answer('Something unexpected. The correlation id is in the server log', 'ApiError'),
};

/**
 * Builds the document.
 *
 * @param baseUrl where the api answers, so the document is usable as it stands
 * @returns the OpenAPI 3.1 document
 */
export function openApiDocument(baseUrl: string) {
  const schemas: Record<string, unknown> = {};

  for (const [name, schema] of Object.entries(registry)) {
    schemas[name] = z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' });
  }

  const idParameter = {
    name: 'id',
    in: 'path',
    required: true,
    schema: { type: 'string', format: 'uuid' },
  };

  return {
    openapi: '3.1.0',
    info: {
      title: 'Neuron',
      version: '4.0.0',
      description: [
        'Spaced repetition that schedules time rather than card count.',
        '',
        'Every endpoint below needs a session cookie except /health. Errors all',
        'share one shape: a machine readable code, the status, and a correlation',
        'id that appears in the server log. The code is a translation key, not a',
        'sentence, because the client renders it in English or Russian.',
      ].join('\n'),
    },
    servers: [{ url: baseUrl }],
    components: {
      schemas,
      securitySchemes: {
        session: {
          type: 'apiKey',
          in: 'cookie',
          name: 'better-auth.session_token',
          description: 'httpOnly, Secure, SameSite lax. Set by the sign in endpoints.',
        },
      },
    },
    security: [{ session: [] }],
    paths: {
      '/account/export': {
        post: {
          summary: 'Export synchronized learning data in one read-only snapshot',
          description:
            'Versioned UTF-8 JSON Lines stream. A final complete record is required; HTTP 200 alone is not success. See docs/account-export.md. Private, no-store. Maximum 128 MiB and 120 seconds generation.',
          requestBody: body('ExportRequest'),
          responses: {
            200: {
              description:
                'Manifest, records, then completion; errors terminate without completion',
              content: { 'application/x-ndjson': { schema: { type: 'string' } } },
            },
            ...commonErrors,
          },
        },
      },
      '/health': {
        get: {
          summary: 'Whether the server and its required database schema are ready',
          security: [],
          responses: {
            200: answer('The server and database schema are ready'),
            503: answer('The database is unavailable or incompatible'),
          },
        },
      },
      '/account': {
        get: {
          summary: 'Who is signed in, and what they have chosen',
          responses: { 200: answer('The account', 'Me'), ...commonErrors },
        },
        patch: {
          summary: 'Change a preference',
          requestBody: body('UpdatePreferences'),
          responses: { 200: answer('The preferences as they now stand'), ...commonErrors },
        },
        delete: {
          summary: 'Leave. Anonymises at once, erases after thirty days',
          requestBody: body('DeleteAccount'),
          responses: { 200: answer('When the rows will actually go'), ...commonErrors },
        },
      },
      '/decks': {
        get: {
          summary: 'The whole tree, with due and new counts rolled up',
          responses: { 200: answer('The tree', 'DeckTree'), ...commonErrors },
        },
        post: {
          summary: 'Create a deck',
          requestBody: body('CreateDeck'),
          responses: { 201: answer('The deck'), ...commonErrors },
        },
      },
      '/decks/offline-create': {
        post: {
          summary: 'Create a saved Folder or Deck exactly once',
          requestBody: body('CreateOfflineDeckCommand'),
          responses: {
            200: answer('Applied or retained conflict outcome', 'CreateOfflineDeckResult'),
            ...commonErrors,
          },
        },
      },
      '/decks/reorder': {
        post: {
          summary: 'Rewrite the order of one level',
          requestBody: body('ReorderDecks'),
          responses: { 200: answer('The decks in their new order'), ...commonErrors },
        },
      },
      '/decks/deleted': {
        get: {
          summary: 'Soft-deleted decks, with original path and parent dependency',
          responses: { 200: answer('Deleted decks', 'DeletedDeckList'), ...commonErrors },
        },
      },
      '/decks/{id}': {
        parameters: [idParameter],
        get: { summary: 'One deck', responses: { 200: answer('The deck'), ...commonErrors } },
        patch: {
          summary: 'Rename a deck or change its settings',
          requestBody: body('UpdateDeck'),
          responses: { 200: answer('The deck'), ...commonErrors },
        },
        delete: {
          summary: 'Soft delete a deck and everything under it',
          responses: { 200: answer('How many rows were marked'), ...commonErrors },
        },
      },
      '/decks/practice': {
        get: {
          summary: 'Every live Deck Practice run, for a downloaded collection',
          responses: { 200: answer('Stored runs', 'PracticeRuns'), ...commonErrors },
        },
      },
      '/decks/{id}/practice': {
        parameters: [idParameter],
        get: {
          summary: 'Resume the deck Practice run',
          responses: { 200: answer('Reconciled progress', 'PracticeResult'), ...commonErrors },
        },
        post: {
          summary: 'Advance Practice with version and retry protection',
          requestBody: body('PracticeCommand'),
          responses: { 200: answer('Saved progress', 'PracticeResult'), ...commonErrors },
        },
      },
      '/decks/{id}/rename': {
        parameters: [idParameter],
        post: {
          summary:
            'Rename an existing collection with entity revision and durable retry protection',
          requestBody: body('RenameDeckCommand'),
          responses: {
            200: answer('Applied or retained conflict outcome', 'RenameDeckResult'),
            ...commonErrors,
          },
        },
      },
      '/decks/{id}/restart-learning': {
        parameters: [idParameter],
        post: {
          summary: 'Append a learning restart for participating cards',
          requestBody: body('RestartLearning'),
          responses: { 200: answer('Number of restarted cards'), ...commonErrors },
        },
      },
      '/decks/{id}/move': {
        parameters: [idParameter],
        post: {
          summary: 'Move a deck, taking its subtree with it',
          requestBody: body('MoveDeck'),
          responses: { 200: answer('The deck'), ...commonErrors },
        },
      },
      '/decks/{id}/restore': {
        parameters: [idParameter],
        post: {
          summary: 'Restore one deck after its parent is live',
          responses: { 200: answer('One restored deck, or zero if already live'), ...commonErrors },
        },
      },
      '/decks/{id}/purge-impact': {
        parameters: [idParameter],
        get: {
          summary: 'Calculate the server-owned permanent deletion impact',
          responses: {
            200: answer('Affected folders, decks, notes and cards', 'PurgeImpact'),
            ...commonErrors,
          },
        },
      },
      '/decks/{id}/purge': {
        parameters: [idParameter],
        post: {
          summary:
            'Permanently remove recoverable collection content while retaining review history',
          requestBody: body('PurgeConfirmation'),
          responses: {
            200: answer('Affected content that was made unrecoverable', 'PurgeImpact'),
            ...commonErrors,
          },
        },
      },
      '/notes': {
        get: {
          summary: 'Browse notes, filtered and paged by cursor',
          parameters: queryParameters(listNotesSchema),
          responses: { 200: answer('One page of notes'), ...commonErrors },
        },
        post: {
          summary: 'Create a note and its opening cards',
          requestBody: body('CreateNote'),
          responses: { 201: answer('The note and the cards it produced'), ...commonErrors },
        },
      },
      '/notes/categories': {
        get: {
          summary: 'Browse exact saved tags or sources with live Note counts',
          parameters: queryParameters(noteCategoryQuerySchema),
          responses: {
            200: answer('One bounded page of categories', 'NoteCategoryPage'),
            ...commonErrors,
          },
        },
      },
      '/notes/content-quality': {
        get: {
          summary: 'Inspect vocabulary context with filtered counts and a bounded Note page',
          parameters: queryParameters(contentQualityQuerySchema),
          responses: {
            200: answer('Content checks and matching Notes', 'ContentQualityPage'),
            ...commonErrors,
          },
        },
      },
      '/notes/deleted': {
        get: {
          summary: 'Soft-deleted notes, with original deck-chain availability',
          responses: { 200: answer('Deleted notes', 'DeletedNoteList'), ...commonErrors },
        },
      },
      '/notes/status': {
        post: {
          summary: 'Change the status of many notes at once',
          requestBody: body('BulkStatus'),
          responses: { 200: answer('How many changed'), ...commonErrors },
        },
      },
      '/notes/triage': {
        get: {
          summary: 'Every Note under a Folder or Deck that triage applies to, in source order',
          parameters: queryParameters(triageQuerySchema),
          responses: {
            200: answer('The Notes and what was left out', 'TriageList'),
            ...commonErrors,
          },
        },
        post: {
          summary: 'Record Known, Unsure, New or unsorted for many Notes at once',
          requestBody: body('TriageDecisions'),
          responses: {
            200: answer('What was applied and skipped', 'TriageResult'),
            ...commonErrors,
          },
        },
      },
      '/notes/{id}': {
        parameters: [idParameter],
        get: {
          summary: 'One note and its cards',
          responses: { 200: answer('The note'), ...commonErrors },
        },
        patch: {
          summary: 'Edit a note, or move it to another deck',
          requestBody: body('UpdateNote'),
          responses: {
            200: answer('The note'),
            204: { description: 'The identified Import merge was applied or already committed' },
            ...commonErrors,
          },
        },
        delete: {
          summary: 'Soft delete a note and its cards',
          responses: { 200: answer('Done'), ...commonErrors },
        },
      },
      '/notes/{id}/restore': {
        parameters: [idParameter],
        post: {
          summary: 'Restore a note and only cards proven deleted with it',
          responses: {
            200: answer('Restoration result and remaining deleted card count', 'RestoreNoteResult'),
            ...commonErrors,
          },
        },
      },
      '/notes/{id}/purge-impact': {
        parameters: [idParameter],
        get: {
          summary: 'Calculate the server-owned permanent deletion impact',
          responses: { 200: answer('Affected note and cards', 'PurgeImpact'), ...commonErrors },
        },
      },
      '/notes/{id}/purge': {
        parameters: [idParameter],
        post: {
          summary: 'Permanently remove a note and its cards while retaining review history',
          requestBody: body('PurgeConfirmation'),
          responses: {
            200: answer('Affected content that was made unrecoverable', 'PurgeImpact'),
            ...commonErrors,
          },
        },
      },
      '/notes/{id}/cards': {
        parameters: [idParameter],
        post: {
          summary: 'Open a direction the ladder has not reached yet',
          requestBody: body('UnlockDirection'),
          responses: { 201: answer('The new card'), ...commonErrors },
        },
      },
      '/cards/due': {
        get: {
          summary: 'What is waiting now',
          parameters: queryParameters(dueCardsSchema),
          responses: { 200: answer('The cards'), ...commonErrors },
        },
      },
      '/cards/problems': {
        get: {
          summary: 'Slipping Cards: repeated lapses or frequent Again, read-only',
          parameters: queryParameters(problemCardsQuerySchema),
          responses: { 200: answer('A bounded page of listed Cards'), ...commonErrors },
        },
      },
      '/cards/{id}': {
        parameters: [idParameter],
        get: { summary: 'One card', responses: { 200: answer('The card'), ...commonErrors } },
      },
      '/cards/{id}/suspend': {
        parameters: [idParameter],
        post: {
          summary: 'Put a card aside',
          responses: { 200: answer('The card'), ...commonErrors },
        },
      },
      '/cards/{id}/unsuspend': {
        parameters: [idParameter],
        post: { summary: 'Take it back', responses: { 200: answer('The card'), ...commonErrors } },
      },
      '/cards/{id}/reset': {
        parameters: [idParameter],
        post: {
          summary: 'Start a card over. The review log keeps every row',
          responses: { 200: answer('The card'), ...commonErrors },
        },
      },
      '/presets': {
        get: {
          summary: 'Saved ways of studying',
          responses: { 200: answer('The presets'), ...commonErrors },
        },
        post: {
          summary: 'Create a preset',
          requestBody: body('CreatePreset'),
          responses: { 201: answer('The preset'), ...commonErrors },
        },
      },
      '/study/session': {
        post: {
          summary: 'Build a time-based Daily Study session without changing the daily plan',
          requestBody: body('DailyStudySessionRequest'),
          responses: { 200: answer('The session plan', 'DailyStudySession'), ...commonErrors },
        },
      },
      '/study/progress': {
        get: {
          summary: 'Measure study activity and forecast the account workload',
          parameters: queryParameters(progressQuerySchema),
          responses: { 200: answer('Progress and workload', 'StudyProgress'), ...commonErrors },
        },
      },
      '/study/history/{id}': {
        parameters: [idParameter],
        get: {
          summary: 'Read one Card’s recent answers, restarts and Undo events',
          parameters: queryParameters(cardHistoryQuerySchema),
          responses: { 200: answer('Card history', 'CardHistory'), ...commonErrors },
        },
      },
      '/presets/{id}': {
        parameters: [idParameter],
        patch: {
          summary: 'Change a preset',
          requestBody: body('UpdatePreset'),
          responses: { 200: answer('The preset'), ...commonErrors },
        },
        delete: {
          summary: 'Soft delete a preset',
          responses: { 200: answer('Done'), ...commonErrors },
        },
      },
      '/imports': {
        get: {
          summary: 'Every import so far',
          responses: { 200: answer('The batches'), ...commonErrors },
        },
        post: {
          summary: 'Import notes as one batch, in one transaction',
          requestBody: body('CreateImport'),
          responses: { 201: answer('The batch, and what it produced'), ...commonErrors },
        },
      },
      '/imports/{id}/undo': {
        parameters: [idParameter],
        post: {
          summary: 'Take back a whole import',
          responses: { 200: answer('How many notes were withdrawn'), ...commonErrors },
        },
      },
      '/reviews': {
        post: {
          summary: 'Answer a card. Recomputed server side, idempotent by id',
          requestBody: body('SubmitReview'),
          responses: {
            200: answer('The card as the server left it', 'ReviewResult'),
            ...commonErrors,
          },
        },
      },
      '/reviews/batch': {
        post: {
          summary: 'A session that was answered with no network',
          requestBody: body('SubmitReviewBatch'),
          responses: { 200: answer('One result per answer', 'ReviewBatchResult'), ...commonErrors },
        },
      },
      '/reviews/undo': {
        post: {
          summary: 'Append a compensating event for the latest answer to a card',
          requestBody: body('UndoReview'),
          responses: {
            200: answer('Restored server projection', 'UndoReviewResult'),
            ...commonErrors,
          },
        },
      },
      '/sync': {
        get: {
          summary: 'Everything changed above a revision, resumable',
          parameters: queryParameters(pullSyncSchema),
          responses: { 200: answer('One page of the stream', 'PullSyncResult'), ...commonErrors },
        },
        post: {
          summary: 'A batch of client changes, applied as one transaction',
          requestBody: body('PushSync'),
          responses: {
            200: answer('What was applied and what lost a conflict', 'PushSyncResult'),
            ...commonErrors,
          },
        },
      },
    },
  };
}

/**
 * Turns a query schema into the parameter list OpenAPI wants.
 *
 * Derived from the same object the route validates with, so a query parameter
 * cannot exist in the code and be missing from the document.
 *
 * @param schema the query schema
 * @returns the parameters
 */
function queryParameters(schema: z.ZodType) {
  const json = z.toJSONSchema(schema, { io: 'input', target: 'draft-2020-12' }) as {
    properties?: Record<string, unknown>;
    required?: string[];
  };

  return Object.entries(json.properties ?? {}).map(([name, value]) => ({
    name,
    in: 'query',
    required: (json.required ?? []).includes(name),
    schema: value,
  }));
}
