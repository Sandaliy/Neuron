export { RATINGS, ratingSchema } from './rating.js';
export type { Rating } from './rating.js';

export { createUuidV7, isUuidV7, uuidV7, uuidV7Time } from './uuid.js';
export type { UuidV7Sources } from './uuid.js';

export {
  NOTE_STATUSES,
  NOTE_TYPES,
  NOTE_TYPE_TEMPLATES,
  PARTS_OF_SPEECH,
  clozeGaps,
  hasClozeGap,
  mergeNoteFields,
  noteFieldSummary,
  noteFieldsSchemas,
  noteStatusSchema,
  noteTypeSchema,
  partOfSpeechSchema,
  parseNoteFields,
  templatesFor,
} from './note-types.js';
export { restoreNoteResultSchema } from './api/notes.js';
export type { RestoreNoteResult } from './api/notes.js';

export type {
  BasicFields,
  CardTemplate,
  ClozeFields,
  ClozeGap,
  NoteFields,
  NoteFieldSummary,
  NoteGrammar,
  NoteStatus,
  NoteTypeName,
  PartOfSpeech,
  VocabFields,
} from './note-types.js';

export { directionsOf, openingCards, possibleCards, reconcileCards } from './card-plan.js';
export type {
  CardFace,
  CardReconciliation,
  ExistingCard,
  LadderStep,
  PlannedCard,
} from './card-plan.js';

export { editorFields, filledPaths, readField, writeField } from './note-fields.js';
export type {
  EditorField,
  EditorSection,
  FieldContext,
  FieldKind,
  FieldOption,
} from './note-fields.js';

export {
  CEFR_LEVELS,
  LANGUAGE_CODES,
  LANGUAGE_NAMES,
  cefrLevelSchema,
  languageCodeSchema,
} from './languages.js';
export type { CefrLevel, LanguageCode } from './languages.js';

export { PROMPT_VARIANTS, fillPrompt, missingFromPrompt, readPrompts } from './prompt.js';
export type { Prompt, PromptContext, PromptVariant } from './prompt.js';

export {
  IMPORT_FIELDS,
  IMPORT_FORMATS,
  detectFormat,
  parseImport,
  rowProblems,
  termCounts,
} from './import-parse.js';
export type {
  ImportField,
  ImportFormat,
  ParseResult,
  ParsedRow,
  RowProblems,
} from './import-parse.js';

export {
  TERM_KEY_LENGTH,
  exampleContainsTerm,
  normaliseTerm,
  noteTermKey,
  termOf,
} from './text.js';

export {
  DEFAULT_DECK_SETTINGS,
  deckLanguagesSchema,
  deckSettingsSchema,
  hasBothLanguagesOrNeither,
  missingDeckLanguages,
  resolveDeckSettings,
  targetLanguagesByDeck,
} from './deck-settings.js';
export type {
  DeckLanguageField,
  DeckLanguages,
  DeckSettings,
  ResolvedDeckSettings,
} from './deck-settings.js';

export {
  LOCALES,
  PLANS,
  THEMES,
  dayCutoffHourSchema,
  localeSchema,
  planSchema,
  themeSchema,
  timeZoneSchema,
} from './preferences.js';
export type { Locale, Plan, Theme } from './preferences.js';

/**
 * The wire contract.
 *
 * Both ends validate against these same objects, so a request the server would
 * refuse is one the client refuses first, without a round trip to find out.
 * The api's OpenAPI document is generated from them as well, which is what
 * stops the documentation from drifting away from the code.
 */

export {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  cursorSchema,
  idParamSchema,
  idSchema,
  instantSchema,
  limitSchema,
  nameSchema,
  pageOf,
  revisionSchema,
  tagSchema,
} from './api/common.js';

export { EXPECTED_ACCOUNT_HEADER } from './api/auth.js';

export {
  API_ERROR_CODES,
  API_ERROR_STATUS,
  apiErrorCodeSchema,
  apiErrorDetailsSchema,
  apiErrorSchema,
} from './api/errors.js';
export type { ApiError, ApiErrorCode } from './api/errors.js';

export {
  createOfflineDeckCommandSchema,
  createOfflineDeckResultSchema,
  savedDeckCreationSchema,
} from './api/deck-creation.js';
export type {
  CreateOfflineDeckCommand,
  CreateOfflineDeckResult,
  SavedDeckCreation,
} from './api/deck-creation.js';

export {
  createDeckSchema,
  deckNodeSchema,
  deletedDeckListSchema,
  deletedDeckSchema,
  deckSchema,
  deckTreeSchema,
  moveDeckSchema,
  purgeConfirmationSchema,
  purgeImpactSchema,
  reorderDecksSchema,
  updateDeckSchema,
  renameDeckCommandSchema,
  renameDeckResultSchema,
} from './api/decks.js';
export type {
  CreateDeckBody,
  Deck,
  DeckNode,
  DeletedDeck,
  MoveDeckBody,
  PurgeImpact,
  ReorderDecksBody,
  RenameDeckCommand,
  RenameDeckResult,
  UpdateDeckBody,
} from './api/decks.js';

export {
  isRecentNoteSort,
  compareRecentNotes,
  recentNoteTime,
  recentNoteCursor,
  readRecentNoteCursor,
} from './note-recency.js';
export type { RecentNoteSort } from './note-recency.js';

export {
  BULK_LIMIT,
  MAX_NOTE_PAGE_SIZE,
  NOTE_SORTS,
  NOTE_BROWSE_SORTS,
  bulkDeleteSchema,
  bulkMoveSchema,
  bulkStatusSchema,
  bulkTagsSchema,
  cardStateCountsSchema,
  deletedNoteListSchema,
  deletedNoteSchema,
  createNoteSchema,
  listNotesSchema,
  noteCategoryQuerySchema,
  noteCategoryPageSchema,
  noteTagLanguageSchema,
  noteLimitSchema,
  noteSchema,
  noteSortSchema,
  noteBrowseSortSchema,
  updateNoteSchema,
  editOfflineNoteCommandSchema,
  editOfflineNoteResultSchema,
  createOfflineNoteCommandSchema,
  createOfflineNoteResultSchema,
} from './api/notes.js';
export {
  PROBLEM_CARD_SORTS,
  PROBLEM_CARD_STATES,
  problemCardCursor,
  problemCardSchema,
  problemCardsPageSchema,
  problemCardsQuerySchema,
  problemCountersSchema,
  problemHistorySchema,
  readProblemCardCursor,
} from './api/problem-cards.js';
export type {
  ProblemCard,
  ProblemCardCursor,
  ProblemCardSort,
  ProblemCardStateFilter,
  ProblemCardsPage,
  ProblemCardsQuery,
  ProblemHistory,
} from './api/problem-cards.js';
export {
  PROBLEM_CARD_MINIMUM_ANSWERS,
  PROBLEM_CARD_POLICY,
  PROBLEM_REASONS,
  countAnswers,
  isRecovering,
  problemReasons,
} from './problem-cards.js';
export type { CountedAnswer, ProblemCounts, ProblemReason } from './problem-cards.js';
export {
  possibleDuplicateGroupsQuerySchema,
  possibleDuplicateNotesQuerySchema,
  possibleDuplicateGroupSchema,
  possibleDuplicateNoteSchema,
  possibleDuplicateGroupsPageSchema,
  possibleDuplicateNotesPageSchema,
} from './api/possible-duplicates.js';
export type {
  PossibleDuplicateGroup,
  PossibleDuplicateNote,
  PossibleDuplicateGroupsQuery,
  PossibleDuplicateNotesQuery,
  PossibleDuplicateGroupsPage,
  PossibleDuplicateNotesPage,
} from './api/possible-duplicates.js';
export type {
  BulkDeleteBody,
  BulkMoveBody,
  BulkStatusBody,
  BulkTagsBody,
  CardStateCounts,
  DeletedNote,
  CreateNoteBody,
  ListNotesQuery,
  NoteCategoryQuery,
  NoteCategoryPage,
  NoteTagLanguage,
  Note,
  NoteSort,
  NoteBrowseSort,
  UpdateNoteBody,
  EditOfflineNoteCommand,
  EditOfflineNoteResult,
  CreateOfflineNoteCommand,
  CreateOfflineNoteResult,
} from './api/notes.js';

export {
  cardDirectionSchema,
  cardSchema,
  cardStateSchema,
  dueCardsSchema,
  unlockDirectionSchema,
} from './api/cards.js';
export type { Card, DueCardsQuery, UnlockDirectionBody } from './api/cards.js';

export {
  IMPORT_CHUNK_SIZE,
  createImportSchema,
  createPresetSchema,
  dailyStudySessionRequestSchema,
  dailyStudySessionSchema,
  duplicateCheckSchema,
  duplicateMatchSchema,
  importBatchSchema,
  importChunkSchema,
  importSummarySchema,
  newCardAdmissionSchema,
  studyPresetSchema,
  updatePresetSchema,
} from './api/study.js';
export type {
  CreateImportBody,
  CreatePresetBody,
  DailyStudySession,
  DailyStudySessionRequest,
  DuplicateCheckBody,
  DuplicateMatch,
  ImportBatch,
  ImportChunkBody,
  ImportSummary,
  StudyPreset,
  UpdatePresetBody,
} from './api/study.js';

export {
  reviewBatchResultSchema,
  reviewResultSchema,
  reviewHistoryRowSchema,
  submitReviewBatchSchema,
  submitReviewSchema,
  undoReviewSchema,
  undoReviewResultSchema,
} from './api/reviews.js';
export type {
  ReviewBatchResult,
  ReviewResult,
  SubmitReviewBatchBody,
  SubmitReviewBody,
} from './api/reviews.js';

export {
  SYNC_ENTITIES,
  SYNC_OUTCOMES,
  pullSyncResultSchema,
  pullSyncSchema,
  pushSyncResultSchema,
  pushSyncSchema,
  syncChangeSchema,
  syncEntitySchema,
  syncOutcomeSchema,
  syncRowSchema,
} from './api/sync.js';
export type {
  PullSyncQuery,
  PullSyncResult,
  PushSyncBody,
  PushSyncResult,
  SyncChange,
  SyncEntity,
} from './api/sync.js';

export {
  deleteAccountResultSchema,
  deleteAccountSchema,
  meSchema,
  updatePreferencesSchema,
} from './api/account.js';
export type { DeleteAccountBody, Me, UpdatePreferencesBody } from './api/account.js';

export {
  MAXIMUM_PASSWORD_LENGTH,
  MINIMUM_PASSWORD_LENGTH,
  PASSWORD_PROBLEMS,
  PASSWORD_STRENGTHS,
  isAcceptablePassword,
  newPasswordSchema,
  passwordProblem,
  passwordSchema,
  passwordStrength,
} from './password.js';
export type { PasswordProblem, PasswordStrength } from './password.js';

export {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_GROUP,
  RECOVERY_CODE_GROUPS,
  RECOVERY_CODE_LENGTH,
  RECOVERY_CODE_LOW_WATERMARK,
  formatRecoveryCode,
  looksLikeRecoveryCode,
  normaliseRecoveryCode,
} from './recovery-code.js';

export {
  acknowledgedSchema,
  completeRecoverySchema,
  confirmTotpSchema,
  disableTotpSchema,
  emailSchema,
  recoveryCodeSchema,
  recoveryCodesStatusSchema,
  recoverySignInResultSchema,
  recoverySignInSchema,
  regenerateRecoveryCodesSchema,
  registerResultSchema,
  registerSchema,
  requestPasswordResetSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  signInSchema,
  startTotpResultSchema,
  startTotpSchema,
  totpCodeSchema,
  twoFactorStatusSchema,
  verifyTotpSchema,
} from './api/auth.js';
export type {
  CompleteRecoveryBody,
  ConfirmTotpBody,
  DisableTotpBody,
  RecoveryCodesStatus,
  RecoverySignInBody,
  RecoverySignInResult,
  RegenerateRecoveryCodesBody,
  RegisterBody,
  RegisterResult,
  RequestPasswordResetBody,
  ResendVerificationBody,
  ResetPasswordBody,
  SignInBody,
  StartTotpBody,
  StartTotpResult,
  TwoFactorStatus,
  VerifyTotpBody,
} from './api/auth.js';

export { CATALOGUES, en, ru, translate } from './i18n/index.js';
export type { MessageKey, MessageValues, Messages } from './i18n/index.js';

export * from './practice.js';
export * from './triage.js';

export { studyDecks } from './study-scope.js';
export type { ReviewHistoryRow } from './api/reviews.js';
export * from './typed-answer.js';
export * from './content-quality.js';

export { planDailyStudy } from './study-planner.js';
export * from './account-export.js';
export {
  WAVE_SIZE,
  deckWaveSchema,
  learningWaves,
  waveOrderSchema,
  waveRank,
} from './learning-waves.js';
export { UNLOCK_REASONS, directionProgress, ladderProgresses } from './direction-progression.js';
export type {
  DirectionProgress,
  DirectionProgressInput,
  DirectionStatus,
  ProgressionCard,
  UnlockReason,
} from './direction-progression.js';
export type { DeckWave, WaveNoteMetadata, WaveOrder } from './learning-waves.js';
export type { PlanningDeck } from './study-planner.js';
export {
  learningPlanOf,
  learningPlanSchema,
  storedAccountSettingsSchema,
} from './learning-plan.js';
export type { LearningPlan } from './learning-plan.js';
export {
  cardHistoryQuerySchema,
  cardHistorySchema,
  progressGroupSchema,
  progressQuerySchema,
  progressSchema,
} from './api/progress.js';
export type { Progress, ProgressGroup, StudyActivity } from './api/progress.js';
export { planningLanguages, studyMinutesSpent, studyPools } from './allocated-study.js';
