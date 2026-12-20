export { visitScribeRoutes } from './visit-scribe.routes'
export { VisitScribeService, sanitizeScribeSession, classifyScribeFailure } from './visit-scribe.service'
export type { SanitizedScribeSession, ScribeSessionRow } from './visit-scribe.service'
export { VisitScribeController } from './visit-scribe.controller'
export { startVisitScribeAudioCleanupScheduler } from './visit-scribe.scheduler'
export type {
  VisitScribeSchedulerHandle,
  VisitScribeSchedulerOptions,
} from './visit-scribe.scheduler'
export {
  VISIT_SCRIBE_PROMPT_VERSION,
  VISIT_SCRIBE_SYSTEM_PROMPT,
  buildScribeExtractionUserPrompt,
} from './visit-scribe.prompt'
export {
  VisitScribeAiService,
  visitScribeAiService,
} from './visit-scribe.ai'
export type {
  ScribeExtractionAiConfig,
  ScribeExtractionGeneration,
  ScribeExtractionGenerator,
  ScribeExtractionProvider,
} from './visit-scribe.ai'
export {
  OpenAiCompatibleScribeSttProvider,
  createScribeSttProvider,
  scribeSttConfigFromEnv,
} from './visit-scribe.stt'
export type {
  ScribeSttConfig,
  ScribeSttInput,
  ScribeSttProvider,
  ScribeSttProviderName,
  ScribeSttResult,
  ScribeSttSegment,
} from './visit-scribe.stt'
export {
  EXTENSION_BY_AUDIO_MIME,
  deleteScribeAudio,
  detectAudioFormat,
  readScribeAudio,
  resolveScribeAudioDir,
  resolveStoredAudioPath,
  saveScribeAudio,
} from './visit-scribe.audio'
export {
  detectLanguageMismatch,
  finalizeScribeDraft,
  hasVitalMeasurements,
  normalizeDraftVitals,
  planVisitApproval,
  resolveDraftIcdCodes,
} from './visit-scribe.draft'
export {
  ApproveScribeSessionSchema,
  CreateScribeSessionSchema,
  ExtractScribeDraftSchema,
  SCRIBE_SESSION_STATUSES,
  SaveScribeDraftSchema,
  ScribeDraftSchema,
  ScribeSessionParamsSchema,
  ScribeVisitParamsSchema,
  UpdateScribeTranscriptSchema,
  normalizeDateOnlyInput,
  normalizeNumberInput,
  parseAiScribeDraft,
  parseJsonObjectFromText,
  prepareRawAiDraft,
  toLatinDigits,
} from './visit-scribe.schema'
export type {
  ApproveScribeOptions,
  ApproveScribeSessionDto,
  CreateScribeSessionDto,
  ScribeDiagnosisDraft,
  ScribeDiagnosisStatus,
  ScribeDraft,
  ScribeFollowUpDraft,
  ScribeSessionStatus,
  ScribeSoapField,
  ScribeVitalsDraft,
} from './visit-scribe.schema'
