import type { ExtractedDocument } from './document-intelligence.schema'

export interface DocumentExtractionInput {
  buffer: Buffer
  mimeType: string
  fileName: string
  /** Correlation id forwarded to the Document AI service. */
  requestId?: string
  /** Ask the service to skip its content-hash cache. */
  bypassCache?: boolean
}

export interface DocumentExtractionResult {
  data: ExtractedDocument
  rawText: string
  model: string
  /** Page (or source unit) count reported by the extraction service. */
  pages?: number | null
  /** True when the service analyzed only part of the document. */
  partial?: boolean
  /** Prompt/schema revision reported by the service (traceability). */
  promptVersion?: string
}

export interface DocumentExtractionProvider {
  isAvailable(): boolean
  extract(input: DocumentExtractionInput): Promise<DocumentExtractionResult>
}
