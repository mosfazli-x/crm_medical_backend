# AI-Powered Laboratory Result Intelligence

This feature adds a clinician-reviewed intelligence layer on top of the existing
manual lab results workflow:

1. A backend deterministic engine validates and evaluates raw results, units,
   pregnancy-aware reference ranges, critical thresholds, and longitudinal
   trends.
2. An optional AI provider explains only the validated structured dataset in
   Persian.
3. A clinician can edit, approve, or dismiss the interpretation; all actions are
   persisted and audited.

AI is an interpretation aid, not the source of truth. Original `lab_results`
rows are never overwritten by this feature.

## At a glance

| Concern | Decision |
| --- | --- |
| Deterministic engine | Owns parsing, unit conversion, range selection, status, trends, deltas, and critical alerts |
| AI role | Explains validated data in Persian; cannot recalculate or override deterministic fields |
| Reference-range precedence | Pregnancy catalogue range (when pregnant and canonical unit available) → lab-reported range → general catalogue range → none |
| Missing data | Remains `unknown`; is never treated as normal and pregnancy/trimester is never inferred from results |
| Fallback | If AI is disabled, unavailable, fails, or returns invalid output, a Persian deterministic report is still returned |
| Persistence | New `lab_intelligence_analyses` table stores deterministic input/output, AI metadata, report, and review state |
| Review | `pending_review` → `edited` → `approved`, or `dismissed` with a required reason |
| Access | Analysis routes require `patients.clinical`; review also requires `doctor` or `admin_doctor` |
| Frontend | `LabIntelligencePanel` is rendered under the existing lab results/review panel |
| Privacy | AI logs never include prompts, patient identifiers, result values, or credentials |

## Applying the database migration

The feature adds one table plus review/audit metadata:

- `lab_intelligence_analyses` with patient, JSONB deterministic/report payloads,
  AI status/provider/model/error, clinician note, review/approval fields, and
  dismissal reason
- indexes on patient, status, `(patient_id, input_fingerprint)`, and
  `(patient_id, created_at)`

Generated migrations:

- `drizzle/0036_charming_mindworm.sql` — table, foreign keys, indexes
- `drizzle/0037_overconfident_puck.sql` — `ai_error` column

These migrations have **not** been applied automatically. After taking a backup,
apply them through the normal deployment procedure:

```bash
cd backend
npm run db:migrate
```

Do not run `db:push` against a shared/production database.

## Configuration

Shared keys `GEMINI_API_KEY`, `GROQ_API_KEY`, and `GEMINI_PROXY` are reused when
the lab-intelligence-specific settings are omitted. See `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `LAB_INTELLIGENCE_AI_ENABLED` | `true` | Master switch; `false` returns deterministic interpretation with `ai.status: "disabled"` |
| `LAB_INTELLIGENCE_AI_PROVIDER` | `gemini` | Preferred provider (`gemini` or `groq`); the other configured provider is the automatic fallback |
| `LAB_INTELLIGENCE_GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model |
| `LAB_INTELLIGENCE_GROQ_MODEL` | `openai/gpt-oss-120b` | Groq model |
| `LAB_INTELLIGENCE_AI_TIMEOUT_MS` | `45000` | Per-request provider timeout |
| `LAB_INTELLIGENCE_AI_PROXY` | `GEMINI_PROXY` | Optional HTTP(S) proxy for outgoing AI calls |

If no provider key is configured while AI is enabled, analysis still succeeds
with `ai.status: "unavailable"`.

## API

All routes are registered at `/api/lab-intelligence`. Authentication is
required.

### `POST /api/lab-intelligence/analyze`

Requires `patients.clinical`.

Request body:

```json
{
  "patientId": "uuid",
  "resultIds": ["optional-result-uuid"],
  "pregnancyStatus": "pregnant",
  "gestationalAgeWeeks": 24,
  "gestationalAgeDays": 2,
  "referenceDate": "2026-12-01",
  "forceRefresh": false
}
```

Validation and behavior:

- `patientId` is required and must belong to a non-deleted patient.
- `resultIds` is optional (maximum 100 UUIDs); every selected result must belong
  to the patient.
- When `resultIds` is omitted, deterministic evaluation uses the latest result
  per test; historical results are still used to build trends. When explicit
  IDs are supplied, the selected rows are evaluated and historical results are
  used for trends.
- `gestationalAgeWeeks` is `0-45`; `gestationalAgeDays` is `0-6` and requires
  weeks. Any gestational age requires `pregnancyStatus: "pregnant"`.
- `referenceDate` must be `YYYY-MM-DD`; otherwise it defaults to the latest
  performed date among the considered results.
- Context precedence: explicit pregnancy status/GA in the request, then an
  active pregnancy record, then unknown. GA may be derived from LMP/EDD on the
  active pregnancy record when needed.
- The result is computed by the deterministic engine, then optionally explained
  by AI.
- Unless `forceRefresh: true`, the service reuses the latest non-dismissed
  analysis with the same SHA-256 input fingerprint. The fingerprint covers the
  patient, sorted selected result IDs, and stable deterministic payload.
- A patient with no lab results returns `400`.
- Returns `201` with the analysis view in `data`.

Analysis view (`data`):

```json
{
  "id": "uuid",
  "patientId": "uuid",
  "resultIds": ["uuid"],
  "inputFingerprint": "sha256...",
  "context": {
    "pregnancyStatus": "pregnant",
    "pregnancyStatusSource": "record",
    "gestationalAgeWeeks": 24,
    "gestationalAgeDays": 2,
    "trimester": 2,
    "referenceDate": "2026-12-01",
    "recentDiagnoses": []
  },
  "deterministic": {
    "panels": [],
    "results": [],
    "alerts": [],
    "warnings": [],
    "summary": {
      "totalResults": 1,
      "evaluatedResults": 1,
      "normal": 1,
      "low": 0,
      "high": 0,
      "abnormal": 0,
      "unknown": 0,
      "critical": 0,
      "trendsAvailable": 0
    },
    "generatedAt": "2026-12-01T10:00:00.000Z"
  },
  "ai": {
    "status": "ok",
    "provider": "gemini",
    "model": "gemini-3.5-flash-lite",
    "promptVersion": "1.0.0",
    "error": null
  },
  "aiInterpretation": {},
  "report": {},
  "doctorNote": null,
  "status": "pending_review",
  "reviewedAt": null,
  "reviewedById": null,
  "approvedAt": null,
  "approvedById": null,
  "dismissalReason": null,
  "generatedAt": "2026-12-01T10:00:00.000Z",
  "createdAt": "2026-12-01T10:00:00.000Z",
  "updatedAt": "2026-12-01T10:00:00.000Z"
}
```

`ai.status` is one of `ok`, `disabled`, `unavailable`, `failed`, or
`not_needed`. `aiInterpretation` stores the normalized AI output (or `null`).
`report` always contains the clinician-facing interpretation, using the
deterministic Persian fallback when AI is not used.

### `GET /api/lab-intelligence/patient/:patientId/latest`

Requires `patients.clinical`. Returns the newest analysis for the patient
(including a dismissed one, so the UI can show that state), or
`{ "success": true, "data": null }` if none exists.

### `GET /api/lab-intelligence/:id`

Requires `patients.clinical`. Returns one analysis by ID.

### `POST /api/lab-intelligence/:id/review`

Requires `patients.clinical` and role `doctor` or `admin_doctor`.

Request body:

```json
{
  "status": "edited",
  "report": {
    "clinicalSummary": "...",
    "panelInterpretations": [],
    "crossPanelConsiderations": [],
    "patientExplanation": "...",
    "limitations": [],
    "warnings": []
  },
  "doctorNote": "Optional clinician note",
  "dismissalReason": "Required only when status is dismissed"
}
```

Review rules:

- `status` is `edited`, `approved`, or `dismissed`.
- `dismissed` requires a non-empty `dismissalReason`.
- `edited` requires either a full `report` or a non-empty `doctorNote`.
- `report`, when supplied, is sanitized and normalized against the stored
  deterministic payload; missing panel interpretations are filled from the
  deterministic fallback.
- `approved` records approver and timestamp, clears dismissal fields, and is
  idempotent. An approved analysis cannot later be edited or dismissed (`400`).
- `edited` and `dismissed` clear approval fields; all review actions set
  `reviewedAt`/`reviewedById`.
- Audit actions: `lab_intelligence_analyze`, `lab_intelligence_edited`,
  `lab_intelligence_approved`, `lab_intelligence_dismissed`.

## Deterministic evaluation

- **Panels:** `cbc`, `iron`, `glycemic`, `thyroid`, `urinalysis`, `pregnancy`,
  `other`.
- **Statuses:** `normal`, `low`, `high`, `abnormal`, `unknown`.
- **Range sources:** `reported`, `catalogue_pregnancy`, `catalogue_general`,
  `qualitative`, `none`.
- **Parsing:** Persian/Arabic digits, decimal separators, comparators
  (`<`, `<=`, `>`, `>=`), numeric values, qualitative values, and unit aliases.
- **Units:** converted to a canonical unit when possible; a lab-reported range
  is compared in the raw result unit, while catalogue ranges are compared in the
  canonical unit.
- **Pregnancy ranges:** applied only when the context is explicitly/record
  pregnant and a pregnancy-specific trimester range exists for that test.
- **Unknown results:** no valid range or unparseable value yields `unknown`,
  with a warning; it is never counted as normal.
- **Critical alerts:** derived from catalogue critical thresholds and manual
  `is_critical` flags. Alert acknowledgment state is surfaced but does not
  suppress the alert from the intelligence report.
- **Trends:** chronological points per test; direction, delta, percent change,
  and reference-boundary crossing are computed only from comparable values and
  units.

The catalogue is intentionally conservative; unknown tests remain in `other`
with `unknown` status unless a valid lab-reported range can be used.

## AI safety and output handling

- Prompt version: `1.0.0`.
- The system prompt instructs the model to use only the validated dataset,
  never invent measurements/ranges/thresholds/pregnancy context, preserve
  `unknown`, use cautious wording, and output strict JSON.
- Deterministic fields, alerts, statuses, trends, and context are the sole
  authority; the model is asked to explain them rather than recalculate them.
- AI output is normalized and bounded before persistence; missing required
  summary fields cause the output to be discarded in favor of the fallback.
- Provider errors are recorded as a short sanitized message in `ai.error`.
  Console warnings include only error name and message, never prompts, patient
  identifiers, result values, or API keys.

## Frontend

`frontend/app/components/lab/LabIntelligencePanel.vue` is integrated inside
`LabResultsSection.vue` below `LabReviewPanel`:

- Loads the latest analysis for the patient.
- Runs/re-runs analysis with `forceRefresh: true`.
- Shows deterministic summary, critical alerts, panel results, trends, and the
  clinical report with AI/fallback status.
- Supports clinician edit, approve, and dismiss actions.
- Detects when current result IDs differ from the analyzed IDs and shows a
  stale-analysis banner prompting re-analysis.
- Refreshes after lab result add, delete, acknowledgment, or review actions.
- Persian and English labels live under `labIntelligence` in both locale files.

## Verification

```bash
cd backend
npx vitest run src/__tests__/lab-intelligence.deterministic.test.ts \
  src/__tests__/lab-intelligence.merge.test.ts \
  src/__tests__/lab-intelligence.ai.test.ts \
  src/__tests__/lab-intelligence.service.test.ts
npx tsc --noEmit
```

Frontend targeted checks used during implementation:

```bash
cd frontend
npx eslint app/components/lab/LabIntelligencePanel.vue app/components/lab/LabResultsSection.vue
```

The full Nuxt SSR build has a pre-existing unrelated `unctx` externalization
failure; use targeted SFC/ESLint checks and client verification until that is
addressed separately.

## Key files

- `backend/src/modules/lab-intelligence/` — types, catalogue, parser, context,
  deterministic engine, prompt, provider, merge/fallback, schema, service,
  controller, routes, index
- `backend/src/db/schema.ts` — `labIntelligenceAnalyses`
- `backend/src/config/env.ts` — `LAB_INTELLIGENCE_*`
- `backend/src/app.ts` — route registration
- `backend/src/__tests__/lab-intelligence.*.test.ts` — deterministic, merge, AI,
  and service tests
- `frontend/app/components/lab/LabIntelligencePanel.vue` — analysis/review UI
- `frontend/app/components/lab/LabResultsSection.vue` — panel integration
- `frontend/locales/fa.json`, `frontend/locales/en.json` — translations
