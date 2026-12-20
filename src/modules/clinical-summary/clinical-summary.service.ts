import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { DB } from '../../db/client'
import { patientClinicalSummaries } from '../../db/schema'
import { AppError, NotFoundError } from '../../shared/errors'
import {
  CLINICAL_SUMMARY_LANGUAGE,
  CLINICAL_SUMMARY_PROMPT_VERSION,
  CLINICAL_SUMMARY_SYSTEM_PROMPT,
  buildClinicalSummaryUserPrompt,
} from './clinical-summary.prompt'
import {
  normalizeClinicalSummaryText,
  type ClinicalSummaryGenerator,
} from './clinical-summary.ai'

export const CLINICAL_SUMMARY_DISCLAIMER =
  'این خلاصه به کمک هوش مصنوعی تهیه شده است و جایگزین قضاوت بالینی پزشک نیست.'

export interface ClinicalSummaryDossier {
  dossierText: string
}

export interface ClinicalSummaryDossierLoader {
  load(patientId: string): Promise<ClinicalSummaryDossier | null>
}

export interface StoredClinicalSummary {
  patientId: string
  summary: string
  provider: string
  model: string
  language: string
  promptVersion: string
  inputHash: string
  generatedAt: Date | string
}

export interface SaveClinicalSummaryInput {
  summary: string
  provider: string
  model: string
  language: string
  promptVersion: string
  inputHash: string
  generatedAt: Date
}

export interface ClinicalSummaryStore {
  find(patientId: string): Promise<StoredClinicalSummary | null>
  upsert(patientId: string, input: SaveClinicalSummaryInput): Promise<StoredClinicalSummary>
}

export interface ClinicalSummaryResponse {
  summary: string
  provider: string
  model: string
  generatedAt: string
  cached: boolean
  stale: boolean
  warning?: string
  disclaimer: string
}

export class DbClinicalSummaryStore implements ClinicalSummaryStore {
  constructor(private db: DB) {}

  async find(patientId: string): Promise<StoredClinicalSummary | null> {
    const [row] = await this.db
      .select()
      .from(patientClinicalSummaries)
      .where(eq(patientClinicalSummaries.patientId, patientId))
      .limit(1)
    return row ?? null
  }

  async upsert(patientId: string, input: SaveClinicalSummaryInput): Promise<StoredClinicalSummary> {
    const now = new Date()
    const [row] = await this.db
      .insert(patientClinicalSummaries)
      .values({
        patientId,
        summary: input.summary,
        provider: input.provider,
        model: input.model,
        language: input.language,
        promptVersion: input.promptVersion,
        inputHash: input.inputHash,
        generatedAt: input.generatedAt,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: patientClinicalSummaries.patientId,
        set: {
          summary: input.summary,
          provider: input.provider,
          model: input.model,
          language: input.language,
          promptVersion: input.promptVersion,
          inputHash: input.inputHash,
          generatedAt: input.generatedAt,
          updatedAt: now,
        },
      })
      .returning()

    if (!row) throw new AppError('Failed to save clinical summary', 500)
    return row
  }
}

export class ClinicalSummaryService {
  private inFlight = new Map<string, Promise<ClinicalSummaryResponse>>()

  constructor(
    private loader: ClinicalSummaryDossierLoader,
    private ai: ClinicalSummaryGenerator,
    private store: ClinicalSummaryStore,
  ) {}

  async getSummary(
    patientId: string,
    options: { refresh?: boolean } = {},
  ): Promise<ClinicalSummaryResponse> {
    const dossier = await this.loader.load(patientId)
    if (!dossier) throw new NotFoundError('Patient')

    const inputHash = this.computeInputHash(dossier.dossierText)
    const cachedRow = await this.store.find(patientId)
    const isFresh = Boolean(
      cachedRow &&
        cachedRow.inputHash === inputHash &&
        cachedRow.language === CLINICAL_SUMMARY_LANGUAGE &&
        cachedRow.promptVersion === CLINICAL_SUMMARY_PROMPT_VERSION,
    )

    if (cachedRow && isFresh && !options.refresh) {
      return this.toResponse(cachedRow, true, false)
    }

    const key = `${patientId}:${inputHash}${options.refresh ? ':refresh' : ''}`
    const pending = this.inFlight.get(key)
    if (pending) return pending

    const task = this.generateSummary(patientId, dossier.dossierText, inputHash, cachedRow)
    this.inFlight.set(key, task)
    try {
      return await task
    } finally {
      this.inFlight.delete(key)
    }
  }

  private computeInputHash(dossierText: string): string {
    return createHash('sha256')
      .update([
        CLINICAL_SUMMARY_PROMPT_VERSION,
        CLINICAL_SUMMARY_LANGUAGE,
        this.ai.model,
        dossierText,
      ].join('\n'))
      .digest('hex')
  }

  private async generateSummary(
    patientId: string,
    dossierText: string,
    inputHash: string,
    cachedRow: StoredClinicalSummary | null,
  ): Promise<ClinicalSummaryResponse> {
    const staleFallback = (warning: string) => {
      if (!cachedRow) return null
      return this.toResponse(cachedRow, true, true, warning)
    }

    if (!this.ai.isAvailable()) {
      const stale = staleFallback(
        'سرویس هوش مصنوعی در حال حاضر در دسترس نیست؛ نسخه ذخیره‌شده قبلی نمایش داده می‌شود.',
      )
      if (stale) return stale
      throw new AppError('Clinical summary AI service is not configured', 503)
    }

    let generation
    try {
      generation = await this.ai.generate(
        CLINICAL_SUMMARY_SYSTEM_PROMPT,
        buildClinicalSummaryUserPrompt(dossierText),
      )
    } catch (error) {
      const stale = staleFallback(
        'تولید خلاصه جدید ناموفق بود؛ نسخه ذخیره‌شده قبلی نمایش داده می‌شود.',
      )
      if (stale) return stale
      throw error
    }

    const summary = normalizeClinicalSummaryText(generation.summary)
    if (!summary) {
      const stale = staleFallback(
        'تولید خلاصه جدید ناموفق بود؛ نسخه ذخیره‌شده قبلی نمایش داده می‌شود.',
      )
      if (stale) return stale
      throw new AppError('Clinical summary AI returned an empty result', 502)
    }

    const saved = await this.store.upsert(patientId, {
      summary,
      provider: generation.provider,
      model: generation.model,
      language: CLINICAL_SUMMARY_LANGUAGE,
      promptVersion: CLINICAL_SUMMARY_PROMPT_VERSION,
      inputHash,
      generatedAt: new Date(),
    })

    return this.toResponse(saved, false, false)
  }

  private toResponse(
    row: StoredClinicalSummary,
    cached: boolean,
    stale: boolean,
    warning?: string,
  ): ClinicalSummaryResponse {
    const generatedAt =
      row.generatedAt instanceof Date
        ? row.generatedAt.toISOString()
        : new Date(row.generatedAt).toISOString()

    return {
      summary: row.summary,
      provider: row.provider,
      model: row.model,
      generatedAt,
      cached,
      stale,
      ...(warning ? { warning } : {}),
      disclaimer: CLINICAL_SUMMARY_DISCLAIMER,
    }
  }
}
