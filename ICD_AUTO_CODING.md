# AI-powered ICD-10 Auto-Coding

The ICD coding assistant turns a clinician's free-text diagnosis (Persian or
English) into ranked suggestions from the clinic's active `icd_codes` catalogue.
It never writes to the medical record on its own: the doctor must explicitly
select and confirm a suggestion, then save the diagnosis through the existing
diagnosis endpoints.

## At a glance

| Concern | Decision |
| --- | --- |
| Catalogue | Only `icd_codes.is_active = true` rows are loaded for retrieval and AI ranking |
| Original text | Preserved exactly in the response and in `visit_diagnoses.original_text` |
| Retrieval | Exact code, normalized text, Persian/English aliases, lexical/fuzzy matching, optional semantic similarity |
| AI role | Re-ranks retrieved candidates only; unknown or non-candidate codes are dropped |
| Clinical status | Negated, ruled-out, historical and family-history segments are never confirmable; symptoms carry a warning |
| Fallback | AI disabled, unavailable, invalid or partial responses fall back to deterministic ranking |
| Persistence | Existing diagnosis create/update routes, extended with `originalText`, `codingSource`, `codingMeta` |
| Access | `patients.clinical` permission |
| Context | Patient pregnancy/GA and recent diagnoses are optional; missing pregnancy status is never guessed |

## Applying the database migration

The feature adds audit fields to `visit_diagnoses`:

- `original_text text`
- `coding_source varchar(20) NOT NULL DEFAULT 'manual'`
- `coding_meta jsonb`
- check constraint `chk_visit_diagnoses_coding_source` allowing `manual`, `icd_search`, `ai_assisted`

The generated migration is `drizzle/0035_reflective_dagger.sql` (with its
snapshot and journal entry). It has **not** been applied automatically. Apply it
through your normal deployment procedure after taking a backup:

```bash
cd backend
npm run db:migrate
```

Do not run `db:push` against a shared/production database.

## Configuration

Shared keys `GEMINI_API_KEY` / `GROQ_API_KEY` and `GEMINI_PROXY` are reused when
the ICD-specific settings are omitted. See `.env.example` for the full list.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ICD_CODING_AI_ENABLED` | `true` | Master switch; `false` returns deterministic suggestions with `aiStatus: "disabled"` |
| `ICD_CODING_AI_PROVIDER` | `gemini` | Preferred provider (`gemini` or `groq`); the other configured provider is the fallback |
| `ICD_CODING_GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini ranking model |
| `ICD_CODING_GROQ_MODEL` | `openai/gpt-oss-120b` | Groq ranking model |
| `ICD_CODING_AI_TIMEOUT_MS` | `20000` | Per-request provider timeout |
| `ICD_CODING_AI_PROXY` | `GEMINI_PROXY` | Optional HTTP(S) proxy for AI requests |
| `ICD_CODING_SEMANTIC_ENABLED` | `false` | Opt-in embedding-assisted retrieval; requires embeddings |
| `ICD_CODING_EMBEDDING_MODEL` | `GEMINI_EMBEDDING_MODEL` | Embedding model when semantic retrieval is enabled |
| `ICD_CODING_CACHE_TTL_MS` | `60000` | In-memory suggestion cache TTL; `0` disables it |
| `ICD_CODING_MAX_SUGGESTIONS` | `5` | Default suggestions per segment (1-10) |
| `ICD_CODING_CANDIDATE_LIMIT` | `15` | Candidates retrieved per segment before AI ranking (5-30) |

## API

`POST /api/diagnoses/icd/suggest`

Requires authentication and the `patients.clinical` permission.

Request body:

```json
{
  "text": "GDM و دیابت نوع ۲",
  "patientId": "optional-uuid",
  "visitId": "optional-uuid",
  "pregnancyStatus": "pregnant",
  "gestationalAgeWeeks": 24,
  "gestationalAgeDays": 2,
  "maxSuggestions": 5
}
```

Validation rules:

- `text` is required, 1-2000 characters, and is split into at most 8 segments.
- `gestationalAgeWeeks` is 0-45; `gestationalAgeDays` is 0-6 and requires weeks.
- Any gestational age requires `pregnancyStatus: "pregnant"`.
- `patientId` and `visitId` must be UUIDs; a visit must belong to the supplied
  patient when both are present.
- `maxSuggestions` is 1-10.
- Input markers such as `no`, `denies`, `r/o`, `suspected`, `history of`, and
  `family history` set segment status instead of leaking into code matching.

Response (`data`):

```json
{
  "originalDiagnosis": "GDM و دیابت نوع ۲",
  "normalizedDiagnosis": "gdm ; دیابت نوع 2",
  "segments": [
    {
      "index": 0,
      "originalText": "GDM",
      "normalizedText": "gdm",
      "clinicalStatus": "stated",
      "requiresClarification": false,
      "eligibleForConfirmation": true,
      "noConfidentMatch": false,
      "warnings": [],
      "requiredInformation": [],
      "suggestions": [
        {
          "segmentIndex": 0,
          "originalDiagnosis": "GDM",
          "code": "O24.4",
          "description": "Diabetes mellitus arising in pregnancy",
          "titleFa": "دیابت بارداری",
          "chapter": "Pregnancy, childbirth and the puerperium",
          "category": "obstetrics",
          "relevanceScore": 1,
          "matchType": "synonym",
          "codingSpecificity": "specific",
          "explanation": "بر اساس معادل یا مخفف بالینی واردشده با عنوان کاتالوگ فعال تطابق دارد.",
          "requiredInformation": [],
          "warnings": [],
          "requiresDoctorConfirmation": true,
          "clinicalStatus": "stated",
          "eligibleForConfirmation": true
        }
      ]
    }
  ],
  "suggestions": [
    {
      "segmentIndex": 0,
      "originalDiagnosis": "GDM",
      "code": "O24.4",
      "description": "Diabetes mellitus arising in pregnancy",
      "titleFa": "دیابت بارداری",
      "chapter": "Pregnancy, childbirth and the puerperium",
      "category": "obstetrics",
      "relevanceScore": 1,
      "matchType": "synonym",
      "codingSpecificity": "specific",
      "explanation": "بر اساس معادل یا مخفف بالینی واردشده با عنوان کاتالوگ فعال تطابق دارد.",
      "requiredInformation": [],
      "warnings": [],
      "requiresDoctorConfirmation": true,
      "clinicalStatus": "stated",
      "eligibleForConfirmation": true
    }
  ],
  "warnings": [],
  "meta": {
    "catalogueSize": 188,
    "candidateLimit": 15,
    "maxSuggestions": 5,
    "aiEnabled": true,
    "aiAvailable": true,
    "aiStatus": "used",
    "fallbackUsed": false,
    "provider": "gemini",
    "model": "gemini-3.5-flash-lite",
    "promptVersion": "1.0.0",
    "cacheHit": false,
    "context": {
      "visitId": null,
      "visitType": null,
      "pregnancyStatus": "pregnant",
      "gestationalAgeWeeks": 24,
      "gestationalAgeDays": 2,
      "trimester": 2,
      "contextSources": {
        "visit": false,
        "pregnancy": true,
        "recentDiagnoses": false
      }
    }
  }
}
```

`aiStatus` is one of `used`, `partial`, `disabled`, `unavailable`, `failed`, or
`not_needed`. `suggestions` at the top level is a flattened convenience view of
all segment suggestions.

Suggested diagnosis save through `POST /api/diagnoses` or
`PUT /api/diagnoses/:id`:

```json
{
  "patientId": "uuid",
  "visitId": "optional-uuid",
  "icdCode": "O24.4",
  "description": "Diabetes mellitus arising in pregnancy",
  "originalText": "GDM",
  "codingSource": "ai_assisted",
  "codingMeta": {
    "provider": "gemini",
    "model": "gemini-3.5-flash-lite",
    "promptVersion": "1.0.0",
    "matchType": "synonym",
    "relevanceScore": 1
  }
}
```

Persistence checks:

- `icdCode` is trimmed, uppercased, and must reference an active catalogue row.
- `visitId` must belong to the patient.
- Duplicate active diagnoses with the same visit, code, or description are
  rejected with `409 Conflict`.
- `codingSource` must be `manual`, `icd_search`, or `ai_assisted` (defaults to
  `manual` when omitted).
- `codingMeta` is stored as JSONB with an 8,000-character serialized guard.
- `originalText` is optional and bounded to 2,000 characters.

## Architecture

- `icd-coding.normalize.ts`: digit/character folding, spelling equivalents,
  protected compound phrases, segmentation, status detection, symptom detection.
- `icd-coding.aliases.ts`: Persian/English lay terms and abbreviations mapped to
  canonical search phrases, never directly to ICD codes.
- `icd-coding.catalogue.ts`: active-catalogue ranking (explicit code, exact,
  lexical, fuzzy, alias, optional semantic similarity, context adjustment).
- `icd-coding.context.ts`: visit ownership, active pregnancy status, recorded GA
  or LMP/EDD-derived GA (0-45 weeks), trimester, bounded recent diagnoses.
- `icd-coding.schema.ts`: request validation and tolerant AI response parsing.
- `icd-coding.prompt.ts`: versioned system prompt, JSON wrapping, identifier
  redaction and tag escaping.
- `icd-coding.ai.ts`: Gemini/Groq clients, retries for 429/502/503, provider
  fallback, safe error mapping, optional proxy.
- `icd-coding.engine.ts`: deterministic assembly, relative relevance floor,
  AI candidate validation, specificity warnings and required-information hints.
- `icd-coding.service.ts`: orchestration, semantic index, prompt building,
  partial fallback, cache and response metadata.
- `icd-coding.semantic.ts`: optional lazy embedding index over active rows.

### Ranking safeguards

- Exact ICD codes return only the matching active row.
- Colloquial aliases expand to phrases, so the catalogue still decides which
  code is valid.
- A longer matched trigger suppresses a generic overlapping trigger (for
  example `pre-eclampsia` suppresses `eclampsia`).
- Deterministic suggestions below 0.34, or below 80% of the top score, are not
  shown. AI can only select codes from the retrieved candidates; unknown codes
  are removed with a warning and all-invalid output falls back.
- Length/body-context adjustments are small nudges; they never override an exact
  code. Unknown pregnancy status is treated as unknown, not `not_pregnant`.

### AI and caching

The prompt is version `1.0.0`. Segments are serialized as JSON inside tags; tag
characters in clinician text and candidate titles are Unicode-escaped. Obvious
emails, Iranian mobile numbers, and long digit sequences are redacted before
optional AI sharing. The model is asked for ranking scores only, not diagnoses
or certainty.

Successful AI/disabled/not-needed responses are cached in memory for 60 seconds
by default. Cache keys include the normalized request fields, catalogue
signature, context, AI provider/model availability, and semantic mode. Failed or
partial AI results are not cached so the clinician can retry.

## Privacy and security

- No prompts, diagnosis text, patient identifiers, or credentials are logged;
  only a bounded error name/message is logged on fallback.
- The AI receives only bounded diagnosis segments, candidate titles/codes, and
  minimal context (pregnancy status, GA/trimester, visit type, up to five recent
  diagnosis descriptions, all identifier-redacted where applicable).
- The LLM is never trusted as a code source or writer: output is schema-validated
  and checked against the exact candidate set, and database writes still pass
  through normal authenticated diagnosis endpoints with explicit doctor action.
- Error paths map provider failures to safe `AppError` messages.

## Frontend integration

Implemented in `frontend/app/pages/app/clinical-records.vue`:

1. The diagnosis sheet loads visits from `GET /api/patients/:id/profile` and
   offers an optional visit selector.
2. The ICD assistant panel sends the clinician's free text with optional
   `patientId`, `visitId`, and explicit pregnancy/GA fields. Pregnancy status is
   not inferred in the UI.
3. Segment statuses, clarification hints, warnings, required information, and
   ranked suggestion cards show code, English/Persian titles, match type,
   relevance, and specificity. Suggestions that are not eligible for confirmation
   cannot be selected.
4. Selecting a card fills `icdCode` and description without saving. The UI keeps
   the original text, shows the selected code and coding source, and allows
   clearing the selection.
5. On explicit save, the diagnosis is submitted through the existing create/update
   endpoints with `originalText`, `codingSource`, and a compact `codingMeta`
   recording provider/model/prompt/ranking metadata.
6. The existing manual ICD search remains available as a fallback and records
   `codingSource: "icd_search"` when selected. Existing diagnoses display an
   `AI-assisted` or `ICD search` badge in the list.

## Tests

```bash
cd backend
npx tsc --noEmit
npx vitest run src/__tests__/icd-coding.test.ts
```

The unit suite covers normalization/status detection, GA helpers, alias and
catalogue ranking, context/code safeguards, deterministic/AI assembly, request
and AI schemas, audit persistence schema, prompt redaction/escaping, and Gemini/
Groq/fallback/retry behavior.

Frontend verification for the integrated diagnosis sheet:

```bash
cd frontend
npx eslint app/pages/app/clinical-records.vue
```

The SFC was also checked with `@vue/compiler-sfc` (`parse` + `compileScript` +
`compileTemplate`). `npx nuxt build` remains affected by the pre-existing
`unctx` SSR transform failure on untouched HEAD.

## Known limitations and operational notes

- The seeded catalogue is a 188-code WHO subset, not full ICD-10-CM; expansion
  requires loading active rows into `icd_codes`.
- Migration `0035_reflective_dagger.sql` is generated but must be applied by the
  deployer; queries touching the new `visit_diagnoses` columns will fail until
  then.
- Semantic retrieval is off by default and depends on embedding availability and
  indexing; without it the service is fully lexical/fuzzy.
- Alias data and AI ranking do not replace clinical judgment. Every suggestion
  carries `requiresDoctorConfirmation: true`.
- The in-memory cache is per backend process and is not shared across instances.
