import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3101),
  BACKEND_PORT: z.coerce.number().int().positive().default(3101),

  DATABASE_URL: z.string().url(),

  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default('7d'),

  SMS_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(true),
  SMS_USERNAME: z.string().optional(),
  SMS_PASSWORD: z.string().optional(),
  SMS_LINE: z.string().optional(),
  SMS_API_BASE_URL: z.string().url().default('https://api.sms.ir/v1/send'),

  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  TELEGRAM_WEBHOOK_URL: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  TELEGRAM_MINIAPP_URL: z.string().url().optional(),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIR: z.string().default('uploads'),
  CASHBOOK_RECEIPT_DIR: z.string().default('private/cashbook-receipts'),
  BACKUP_DIR: z.string().optional(),
  BACKUP_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(false),
  MAX_FILE_SIZE: z.coerce.number().int().positive().default(100 * 1024 * 1024),
  ALLOWED_MIME_TYPES: z.string().default('image/jpeg,image/png,image/webp,application/pdf,image/svg+xml'),

  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('ir-thr-at1'),
  S3_BUCKET: z.string().default('crm-uploads'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),

  PRESIGNED_URL_EXPIRY: z.coerce.number().int().positive().default(3600),

  CORS_ORIGIN: z.string().optional(),

  OCR_SPACE_API_KEY: z.string().optional(),
  OCR_SPACE_PROXY: z.string().url().optional(),

  // Follow-up reminder scheduler
  FOLLOWUP_REMINDER_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(true),
  FOLLOWUP_REMINDER_HOUR: z.coerce.number().int().min(0).max(23).default(9),
  FOLLOWUP_REMINDER_MINUTE: z.coerce.number().int().min(0).max(59).default(0),

  // Automated selective SMS broadcasts to patients
  SMS_BROADCAST_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(true),
  SMS_BROADCAST_HOUR: z.coerce.number().int().min(0).max(23).default(9),
  SMS_BROADCAST_MINUTE: z.coerce.number().int().min(0).max(59).default(0),

  // AI Support
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_PROXY: z.string().url().optional(),
  GROQ_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash'),
  GEMINI_EMBEDDING_MODEL: z.string().default('text-embedding-004'),
  CLINICAL_SUMMARY_AI_PROVIDER: z.enum(['medical_document_ai', 'gemini']).default('gemini'),
  CLINICAL_SUMMARY_GEMINI_MODEL: z.string().optional(),
  CLINICAL_SUMMARY_GROQ_MODEL: z.string().optional(),
  CLINICAL_SUMMARY_AI_TIMEOUT_MS: z.coerce.number().int().positive().default(300_000),

  // Document Intelligence (AI extraction of uploaded medical documents)
  DOCUMENT_AI_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(true),
  /**
   * When enabled, successfully extracted lab tests are written to the
   * patient's lab results immediately. They are marked as AI-generated and
   * pending review so a clinician can remove or correct any bad row.
   */
  DOCUMENT_AI_AUTO_RECORD: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(true),
  DOCUMENT_AI_PROVIDER: z.enum(['medical_document_ai', 'gemini']).default('medical_document_ai'),
  DOCUMENT_AI_MODEL: z.string().optional(),
  DOCUMENT_AI_PROMPT_VERSION: z.string().default('1.1.0'),
  DOCUMENT_AI_MAX_FILE_MB: z.coerce.number().int().positive().default(20),
  DOCUMENT_AI_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  DOCUMENT_AI_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  DOCUMENT_AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(2_700_000),
  DOCUMENT_AI_BUSY_RETRY_MS: z.coerce.number().int().positive().default(30_000),
  DOCUMENT_AI_RETRY_MAX_DELAY_MS: z.coerce.number().int().positive().default(300_000),
  MEDICAL_DOCUMENT_AI_URL: z.string().url().optional(),
  MEDICAL_DOCUMENT_AI_API_KEY: z.string().optional(),
  TELEGRAM_SUPPORT_CHAT_ID: z.string().optional(),
  SUPPORT_AI_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(false),

  // Ambient AI Scribe (voice-to-visit-note)
  VISIT_SCRIBE_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(true),
  VISIT_SCRIBE_STT_PROVIDER: z.enum(['groq', 'openai_compatible']).default('groq'),
  VISIT_SCRIBE_STT_BASE_URL: z.string().url().optional(),
  VISIT_SCRIBE_STT_API_KEY: z.string().optional(),
  VISIT_SCRIBE_STT_MODEL: z.string().optional(),
  /** BCP-47/ISO language passed to the STT provider; `auto` enables detection. */
  VISIT_SCRIBE_STT_LANGUAGE: z.string().default('fa'),
  VISIT_SCRIBE_STT_TIMEOUT_MS: z.coerce.number().int().positive().default(300_000),
  VISIT_SCRIBE_EXTRACTION_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
  VISIT_SCRIBE_GEMINI_MODEL: z.string().optional(),
  VISIT_SCRIBE_GROQ_MODEL: z.string().optional(),
  VISIT_SCRIBE_EXTRACTION_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  VISIT_SCRIBE_AI_PROXY: z.string().url().optional(),
  VISIT_SCRIBE_MAX_AUDIO_MB: z.coerce.number().int().positive().default(25),
  VISIT_SCRIBE_AUDIO_DIR: z.string().default('private/visit-scribe-audio'),
  VISIT_SCRIBE_AUDIO_RETENTION_HOURS: z.coerce.number().int().positive().default(24),
  /** Keep consultation audio after a successful transcription (default: delete). */
  VISIT_SCRIBE_KEEP_AUDIO: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(false),
  VISIT_SCRIBE_MAX_RECORDING_MINUTES: z.coerce.number().int().positive().default(60),

  // AI-powered ICD-10 auto-coding (see ICD_AUTO_CODING.md)
  ICD_CODING_AI_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(true),
  ICD_CODING_AI_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
  ICD_CODING_GEMINI_MODEL: z.string().optional(),
  ICD_CODING_GROQ_MODEL: z.string().optional(),
  ICD_CODING_AI_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  ICD_CODING_AI_PROXY: z.string().url().optional(),
  /** Optional embedding-assisted retrieval over the local catalogue (off by default). */
  ICD_CODING_SEMANTIC_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean()
  ).default(false),
  ICD_CODING_EMBEDDING_MODEL: z.string().optional(),
  ICD_CODING_CACHE_TTL_MS: z.coerce.number().int().positive().default(60_000),
  ICD_CODING_MAX_SUGGESTIONS: z.coerce.number().int().min(1).max(10).default(5),
  ICD_CODING_CANDIDATE_LIMIT: z.coerce.number().int().min(5).max(30).default(15),

  // AI-powered laboratory result intelligence (deterministic engine + AI interpretation)
  LAB_INTELLIGENCE_AI_ENABLED: z.preprocess(
    (val) => val === 'true' || val === '1' || val === true || val === 1,
    z.boolean(),
  ).default(true),
  LAB_INTELLIGENCE_AI_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
  LAB_INTELLIGENCE_GEMINI_MODEL: z.string().optional(),
  LAB_INTELLIGENCE_GROQ_MODEL: z.string().optional(),
  LAB_INTELLIGENCE_AI_TIMEOUT_MS: z.coerce.number().int().positive().default(45_000),
  LAB_INTELLIGENCE_AI_PROXY: z.string().url().optional(),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
