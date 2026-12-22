# Ambient AI Scribe (Voice-to-Visit-Note)

The visit scribe lets a clinician record a consultation (with explicit patient
consent), transcribes the Persian speech, asks an LLM to extract a structured
draft (SOAP, vitals, diagnoses, follow-up), and — only after the clinician
reviews and approves the draft — writes the result into the existing `visits`,
`vital_signs` and `visit_diagnoses` tables.

Nothing is written to the medical record automatically: the AI output is always
an editable draft until `POST .../approve` is called by a clinician.

## At a glance

| Concern | Decision |
| --- | --- |
| Consent | Session cannot be created without `consentConfirmed: true`; timestamp + user are stored |
| Transcription | OpenAI-compatible `/audio/transcriptions` client (Groq Whisper by default, any self-hosted Whisper) |
| Extraction | Gemini or Groq chat completions, strict JSON + Zod validation, one automatic fallback provider |
| Audio | Sniffed by magic bytes (never trusts client MIME), stored temporarily under `private/visit-scribe-audio` with a UUID name, deleted after transcription (default) or after the retention window |
| Clinical writes | Only through `planVisitApproval()` after explicit clinician approval; existing non-empty fields are preserved unless the clinician opts in to overwrite |
| ICD-10 | Codes are only kept when they exist in the active `icd_codes` catalogue; unknown codes are removed with a warning |
| Access | `admin_doctor` and `doctor` roles only (`requireRole('admin_doctor', 'doctor')`) |

## Applying the database migration

The feature adds a `plan` column to `visits` plus the `visit_scribe_sessions`
table (migration `drizzle/0034_serious_amazoness.sql`). Apply it with your
normal deployment procedure:

```bash
cd backend
npm run db:migrate
```

Take a backup first. The unique partial index
`uq_visit_scribe_sessions_approved_visit` guarantees at most one approved scribe
session per visit even under concurrent approvals.

## Configuration

All variables live in `src/config/env.ts` and are documented in `.env.example`.
The most important ones:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VISIT_SCRIBE_ENABLED` | `true` | Master switch; `false` makes every endpoint return 503 and disables the scheduler |
| `VISIT_SCRIBE_STT_PROVIDER` | `groq` | `groq` or `openai_compatible` |
| `VISIT_SCRIBE_STT_BASE_URL` | Groq URL | Required for `openai_compatible` |
| `VISIT_SCRIBE_STT_API_KEY` | `GROQ_API_KEY` | Key for the STT provider (optional for self-hosted) |
| `VISIT_SCRIBE_STT_MODEL` | `whisper-large-v3` | Transcription model |
| `VISIT_SCRIBE_STT_LANGUAGE` | `fa` | Language hint (`fa`, `en`, …) or `auto` |
| `VISIT_SCRIBE_STT_TIMEOUT_MS` | `300000` | STT request timeout |
| `VISIT_SCRIBE_EXTRACTION_PROVIDER` | `gemini` | `gemini` or `groq` |
| `VISIT_SCRIBE_GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model |
| `VISIT_SCRIBE_GROQ_MODEL` | `openai/gpt-oss-120b` | Groq model |
| `VISIT_SCRIBE_EXTRACTION_TIMEOUT_MS` | `120000` | LLM request timeout |
| `VISIT_SCRIBE_AI_PROXY` | `GEMINI_PROXY` | Outgoing HTTP(S) proxy for STT/AI calls |
| `VISIT_SCRIBE_MAX_AUDIO_MB` | `25` | Upload limit (also enforced by the dialog) |
| `VISIT_SCRIBE_MAX_RECORDING_MINUTES` | `60` | Recording length limit (dialog auto-stop + server check) |
| `VISIT_SCRIBE_AUDIO_DIR` | `private/visit-scribe-audio` | Temporary audio directory |
| `VISIT_SCRIBE_AUDIO_RETENTION_HOURS` | `24` | Retention for audio that was not transcribed successfully |
| `VISIT_SCRIBE_KEEP_AUDIO` | `false` | When `false`, audio is deleted as soon as transcription succeeds |

`GEMINI_API_KEY` / `GROQ_API_KEY` are shared with the other AI features.

## Architecture

```
backend/src/modules/visit-scribe/
  visit-scribe.routes.ts      Fastify routes mounted under /api/visits
  visit-scribe.controller.ts  HTTP <-> service adapter (multipart audio upload)
  visit-scribe.service.ts     Session state machine, background jobs, approval transaction, cleanup
  visit-scribe.schema.ts      Zod DTOs, draft schema, normalization of localized numbers/dates
  visit-scribe.draft.ts       Pure helpers: ICD resolution, vitals normalization, approval planning
  visit-scribe.audio.ts       Magic-byte format sniffing, safe temp-file storage
  visit-scribe.stt.ts         OpenAI-compatible transcription provider
  visit-scribe.ai.ts          Gemini/Groq extraction provider with retries and fallback
  visit-scribe.prompt.ts      Versioned Persian system prompt + user prompt builder
  visit-scribe.scheduler.ts   Startup recovery + hourly expired-audio cleanup
  index.ts                    Public exports

frontend/app/composables/useVisitScribe.ts   API client, polling, shared types
frontend/app/components/VisitScribeDialog.vue  Full wizard dialog (consent → record → review → approve)
frontend/app/pages/calendar.vue              Launcher inside the visit edit dialog
frontend/locales/{fa,en}.json                `visitScribe.*` translations
```

## Session lifecycle

```
consented ──upload audio──▶ transcribing ──▶ transcribed ──extract──▶ extracting ──▶ extracted ──approve──▶ approved
    ▲                            │                 │                       │              │
    │                            └── failure ──┐   └────── failure ────────┘              ├─ discard ─▶ discarded
    └── new session (per visit)                 ▼                                      │
                                             failed ◀───────────── retry transcription ─┘
```

* `failed` keeps the stage that failed: `errorStage = transcription` can be
  retried with the stored audio (`POST .../transcription/retry`) or replaced by
  uploading a new recording; `errorStage = extraction` keeps the transcript and
  the original draft is never overwritten by a failed retry.
* Transcription and extraction run as in-process background jobs. The client
  polls the session (`GET .../sessions/:sessionId` every 2 s) while the status is
  `transcribing` or `extracting`.
* On startup `recoverInterruptedSessions()` marks sessions left in a
  `transcribing`/`extracting` state by a crash/restart as `failed` so the
  clinician can retry.
* `discard` stops a session and deletes its audio; discarded/approved sessions
  reject all mutations with 409.

## API

All endpoints require a clinician bearer token and are mounted under
`/api/visits/:visitId/scribe`. Responses use the standard `{ success, data }`
envelope; `data` is a sanitized session (see below).

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| `POST` | `/sessions` | `{ consentConfirmed: true, language?: "fa" \| "en" \| "auto" }` | Creates a `consented` session. 409 if the visit already has an approved session |
| `GET` | `/sessions` | — | All sessions for the visit, newest first |
| `GET` | `/sessions/:sessionId` | — | Poll a single session |
| `POST` | `/sessions/:sessionId/audio` | multipart `audio` file + optional `durationMs` | Validates size/format, stores audio, starts transcription in background. Allowed when `consented` or after failed transcription |
| `POST` | `/sessions/:sessionId/transcription/retry` | — | Re-runs transcription from stored audio (only `failed`/transcription with audio present) |
| `PATCH` | `/sessions/:sessionId/transcript` | `{ transcript }` | Clinician edits the transcript (the first transcript is kept in `originalTranscript`) |
| `POST` | `/sessions/:sessionId/extract` | `{ transcript? }` | Starts LLM extraction; an optional transcript override is saved first |
| `PATCH` | `/sessions/:sessionId/draft` | `{ draft }` | Saves clinician edits to the draft (only `extracted`) |
| `POST` | `/sessions/:sessionId/approve` | `{ draft?, applySoap?, applyVitals?, applyDiagnoses?, applyFollowUpDate?, overwriteExistingFields? }` | Applies the draft to the visit in one transaction (only `extracted`) |
| `DELETE` | `/sessions/:sessionId` | — | Discards the session and deletes its audio |

The sanitized session never includes the stored audio file name. It exposes:

```jsonc
{
  "id": "…", "visitId": "…", "patientId": "…", "createdById": "…",
  "status": "extracted", "language": "fa",
  "consentConfirmed": true, "consentConfirmedAt": "…", "consentConfirmedById": "…",
  "audio": { "hasAudio": false, "mimeType": "audio/webm", "sizeBytes": 182344, "durationMs": 95000, "retentionUntil": "…", "deletedAt": "…" },
  "transcription": { "provider": "groq", "model": "whisper-large-v3", "durationMs": 96000, "detectedLanguage": "fa", "transcribedAt": "…" },
  "transcript": "…", "originalTranscript": "…", "transcriptSegments": [{ "startMs": 0, "endMs": 1200, "text": "…" }],
  "extraction": { "provider": "gemini", "model": "gemini-3.5-flash-lite", "promptVersion": "1.0.0", "extractedAt": "…" },
  "draft": { /* ScribeDraft */ },
  "error": null, // or { stage: "transcription" | "extraction", code, message }
  "approval": null, // or { approvedAt, approvedById, result }
  "discardedAt": null, "createdAt": "…", "updatedAt": "…"
}
```

### Draft shape

The LLM returns JSON shaped like `ScribeDraftSchema`; all values go through Zod
(`src/modules/visit-scribe/visit-scribe.schema.ts`):

* `soap`: `chiefComplaint`, `historyOfPresentIllness`, `symptoms`, `examination`,
  `findings`, `assessment`, `plan` — each `{ text, confidence: high|medium|low, source: stated|inferred }`.
* `vitals`: nullable object with the same bounds as `CreateVitalSignsSchema`
  (`bloodPressureSystolic`, `bloodPressureDiastolic`, `heartRate`,
  `respiratoryRate`, `temperatureCelsius`, `oxygenSaturation`, `weightKg`,
  `heightCm`, `painScore`, `notes`).
* `diagnoses`: `{ description, icdCode, icdTitle?, icdTitleFa?, clinicalStatus: confirmed|suspected|differential|historical, notes, confidence, source }`.
* `followUp`: nullable `{ nextVisitDate: YYYY-MM-DD, instructions }`.
* `warnings`: short Persian strings generated by the backend.

Normalization applied before a draft is stored or approved:

1. Persian/Arabic digits and separators (`۱۲۳`, `٫`) are converted to ASCII.
2. A blood pressure with only one value, or with systolic ≤ diastolic, is
   dropped with a warning.
3. An all-empty vitals block collapses to `null`.
4. ICD codes are uppercased and checked against active `icd_codes`; unknown codes
   are cleared with a warning (codes are never invented).
5. If the STT provider reports a language different from `VISIT_SCRIBE_STT_LANGUAGE`
   (and the requested language is not `auto`), a review warning is prepended.

### Approval semantics

`POST .../approve` runs in a single database transaction that locks the session
and visit rows (`SELECT … FOR UPDATE`), re-validates ICD codes and uses
`planVisitApproval()` to decide what changes. Calling approve on a session that
is already `approved` is idempotent: it returns the stored session with
`alreadyApproved: true` and writes nothing:

* `applySoap` (default `true`) — writes non-empty SOAP fields. Existing non-empty
  fields are skipped and reported in `skippedFields` unless
  `overwriteExistingFields: true`; identical values are a no-op.
* `applyVitals` (default `true`) — inserts one `vital_signs` row (including BMI
  via `calculateBmi`) when at least one measurement exists.
* `applyDiagnoses` (default `true`) — inserts `visit_diagnoses` rows. Mapping:
  `confirmed → final/confirmed`, `suspected → preliminary/provisional`,
  `differential → secondary/provisional`, `historical → secondary/confirmed`
  (historical notes are prefixed with `سابقه: `). Duplicate code+description
  pairs are collapsed.
* `applyFollowUpDate` (default `true`) — sets `visits.nextVisitDate` and resets
  `reminderSentAt` when the date changes; an existing different date is skipped
  unless overwriting is allowed.

The response (`approval.result`) contains `visitFieldsUpdated`,
`skippedFields`, `nextVisitDateUpdated`, `vitalSignId` and `diagnosisIds`. An
audit log entry (`visit_scribe.approved`) is written with the same summary.

## Privacy & security

* **No silent recording**: the dialog requires an explicit consent checkbox
  before starting the recorder; the server rejects any session without
  `consentConfirmed: true`.
* **No logging of content**: server logs only record the safe failure code
  (`console.warn('[visit-scribe] transcription failed …: ' + failure.code)`), never
  audio, transcript or raw provider messages. Failure messages stored on the
  session are fixed Persian strings derived from the error class/status.
* **Safe errors**: provider/auth/timeout/rate-limit/oversize errors are mapped
  by `classifyScribeFailure()`; raw upstream responses are never persisted.
* **Audio handling**: the uploaded file is sniffed by magic bytes (WebM, Ogg,
  WAV, MP3, M4A/MP4, FLAC, AAC). Stored files are UUID-named inside
  `VISIT_SCRIBE_AUDIO_DIR`; `resolveStoredAudioPath()` rejects anything that does
  not match the UUID pattern. Files are written with mode `0600` in a `0700`
  directory where the OS supports it.
* **Retention**: by default audio is deleted immediately after a successful
  transcription (`VISIT_SCRIBE_KEEP_AUDIO=false`). Failed audio is deleted by
  the hourly scheduler after `VISIT_SCRIBE_AUDIO_RETENTION_HOURS`. Discarding a
  session deletes its audio immediately.
* **Prompt-injection hardening**: the system prompt instructs the model to treat
  the transcript as data only; the transcript is wrapped in a `<transcript>` tag
  in the user prompt. Output is still validated strictly by Zod.
* **Optimistic concurrency**: status transitions use conditional `UPDATE … WHERE
  status = <expected>` and approval takes a row lock / re-checks the session
  state, so double clicks or concurrent tabs cannot approve twice.
* **No client-trusted ICD codes**: codes suggested by the model or the browser
  are re-validated against the active catalogue during extraction and approval.

## Error codes

`classifyScribeFailure()` stores `{ stage, code, message }` on the session:

| Code | Typical cause |
| --- | --- |
| `empty_transcript` | STT found no speech |
| `provider_not_configured` | Missing STT/AI key or URL |
| `provider_auth` | Provider rejected the API key |
| `provider_busy` | HTTP 429 |
| `provider_timeout` | Request timed out (504) |
| `audio_missing` | Stored audio was cleaned up or is unreadable |
| `audio_too_large` | HTTP 413 from the STT provider |
| `provider_rejected` | STT rejected the audio (400/415 → 422) |
| `request_rejected` | LLM safety filter / rejected request (422) |
| `provider_unavailable` | HTTP 503 |
| `invalid_ai_output` | LLM returned invalid JSON or a draft that failed validation |
| `provider_error` | Other unexpected provider response |
| `unexpected_error` | Anything else |

The AI service retries `429`, `502` and `503` up to 3 times with linear backoff,
and falls back from the configured provider to the other one when its key is
present. Authentication failures (401/403) and timeouts are not retried.

## Frontend

`VisitScribeDialog.vue` is opened from three places:

* the visit edit dialog in `pages/calendar.vue` (a `scribe-launcher` card
  appears once the visit is saved) — the visit is fixed;
* the web patient record overview (`pages/patients/[id].vue` +
  `components/patient/record/RecordOverview.vue`, "خلاصه پرونده") — header
  action and quick-action tile, visible to `doctor` / `admin_doctor`;
* the patient-app record summary tab (`pages/app/patients/[id].vue`, "خلاصه")
  — launcher card directly under the AI clinical summary.

When opened from a patient record without a preselected visit, the dialog starts
with a **visit picker** (`visit-picker` view): the patient's visits (latest
first) are fetched from the profile already loaded by the page and passed as
`visits: ScribeVisitOption[]`. The clinician confirms which visit the note
belongs to, or creates a new visit for today (`POST /api/visits` with the
patient id, the current timestamp and the default visit type) and continues
straight into the recording flow. `visitCreated` is emitted so the page
refreshes its visit list even if the recording is abandoned later.

The dialog guides the clinician through:

0. **Select visit** (patient-record mode only; skipped when `visitId` is fixed).
1. **Consent** — explains what is recorded and requires a checkbox.
2. **Record** — `MediaRecorder` with an automatic MIME preference list (WebM
   Opus → MP4 → Ogg), a live timer, 32 kbps audio, a size check against
   `SCRIBE_AUDIO_MAX_BYTES`, and automatic stop at `VISIT_SCRIBE_MAX_RECORDING_MINUTES`.
3. **Upload / Processing** — progress states while polling the session. Reopening
   the dialog for a visit that is still processing resumes polling.
4. **Transcript** — editable transcript, retry transcription (when the audio is
   still available) or re-record.
5. **Draft review** — editable SOAP fields, vitals (Persian/Arabic digits
   accepted), diagnosis rows with ICD-10 autocomplete backed by
   `GET /api/diagnoses/icd?q=…&limit=20`, clinical status, follow-up date using
   the clinic's Jalali `PersianDatetimePicker`, per-section toggles, an
   overwrite-conflicts checkbox, and a conflict summary fetched from
   `GET /api/visits/:id` showing which existing visit fields would be skipped.
   Every item also has a **confirmation checkbox** (see below).
6. **Done** — approval summary; emits `approved` so the calendar dialog or
   patient record page reloads the visit/profile. Approved `VisitScribeDialog`
   in patient-record mode resets its visit choice on close so the picker is
   shown next time.

### Per-item confirmation checkboxes

After processing, nothing is saved just because it appears in the draft. Each
extracted item has its own checkbox:

* the seven SOAP fields (checked when the field has text; disabled when empty);
* each individual vital-sign measurement (checked when a value was extracted);
  the vitals notes field is only sent when at least one measurement is checked;
* each diagnosis row (checked by default; unchecking excludes it from both
  validation and saving);
* the follow-up section (checked when a next-visit date is present).

Typing a value into an empty SOAP field or vital, picking a follow-up date, or
adding a new diagnosis checks that item automatically; clearing/removing it
unchecks it. The section checkboxes under "Apply to the visit record" act as
select-all / clear-all toggles for their section, the panel shows
"`{count}` items selected to save", and the approve button is disabled while
nothing is selected. On approval the dialog builds an approval draft that keeps
only the checked items (unchecked SOAP fields become `""`, unselected vitals
become `null`, unchecked diagnoses/follow-up are dropped) and sends one flag
per section reflecting whether any checked content remains. The backend still
validates the filtered draft (Zod, ICD re-check, BP pairing) before writing, so
unchecked content can never reach the medical record. `Save draft` continues to
store the full draft as the clinician's working copy.

On mobile the dialog becomes full-screen. When a session is reopened the latest
draft is restored; completed (`approved` / `discarded`) sessions are shown as
read-only history.

## Tests

```bash
cd backend
npx vitest run src/__tests__/visit-scribe.test.ts
npx tsc --noEmit
```

`src/__tests__/visit-scribe.test.ts` covers schema normalization (Persian digits,
numbers, dates, consent), AI payload preparation/JSON extraction, ICD resolution,
vitals normalization, language mismatch detection, `finalizeScribeDraft`,
`planVisitApproval` (skip/overwrite/vitals/diagnoses/follow-up), audio magic-byte
detection and path safety, the STT provider (success, form fields, language
handling, HTTP error mapping, timeouts, unconfigured state), the AI service
(Gemini/Groq requests, retries, fallback, safety block, invalid output),
`classifyScribeFailure` and `sanitizeScribeSession`.

## Known limitations and operational notes

* Background transcription/extraction jobs run inside the Node process. The app
  is designed for a single backend process; if it restarts mid-job the session is
  marked `failed` on the next start and can be retried (audio is only available
  if it was kept for a failed transcription).
* Integrations that create visits on a database where migration `0034` has not
  been applied will fail because `visits.plan` is part of the insert statement.
  Apply the migration before deploying the backend code.
* The ICD catalogue (`icd_codes`) must contain active rows; extraction returns a
  configuration error if it is empty.
* The dialog records the microphone in the browser; it requires a secure context
  (HTTPS or `localhost`) and microphone permission. Unsupported browsers get a
  clear error message instead of a silent failure.
* Audio is not streamed: the whole recording is uploaded after the clinician
  stops it, so the 25 MB / 60 minute limits apply.
