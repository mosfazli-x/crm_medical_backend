import { cosineSimilarity, type IcdCatalogueEntry } from './icd-coding.catalogue'

export interface IcdEmbeddingClient {
  isAvailable(): boolean
  readonly model?: string
  embedBatch(
    texts: string[],
    taskType?: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY',
  ): Promise<number[][]>
  embedQuery(text: string): Promise<number[]>
}

/**
 * Optional, opt-in embedding index over the active ICD catalogue. The index is
 * lazily built and kept in memory; failures degrade silently to lexical search.
 */
export class IcdSemanticIndex {
  private vectors: Map<string, number[]> | null = null
  private signature = ''

  constructor(private embedder: IcdEmbeddingClient | null | undefined) {}

  isAvailable(): boolean {
    return Boolean(this.embedder && this.embedder.isAvailable())
  }

  async scores(entries: IcdCatalogueEntry[], query: string): Promise<Map<string, number> | null> {
    if (!this.embedder || !this.embedder.isAvailable() || !query.trim() || entries.length === 0) {
      return null
    }

    try {
      const nextSignature = this.buildSignature(entries)
      if (!this.vectors || this.signature !== nextSignature) {
        const texts = entries.map((entry) =>
          [entry.title, entry.titleFa, entry.category].filter(Boolean).join(' | '),
        )
        const embedded = await this.embedder.embedBatch(texts, 'RETRIEVAL_DOCUMENT')
        if (embedded.length !== entries.length) return null
        const nextVectors = new Map<string, number[]>()
        entries.forEach((entry, index) => {
          const vector = embedded[index]
          if (Array.isArray(vector) && vector.length > 0) nextVectors.set(entry.code, vector)
        })
        this.vectors = nextVectors
        this.signature = nextSignature
      }

      const queryVector = await this.embedder.embedQuery(query)
      if (!Array.isArray(queryVector) || queryVector.length === 0) return null

      const result = new Map<string, number>()
      for (const [code, vector] of this.vectors.entries()) {
        result.set(code, cosineSimilarity(queryVector, vector))
      }
      return result
    } catch (error) {
      console.warn(
        '[icd-coding] Semantic retrieval failed; using lexical/fuzzy candidates only:',
        error instanceof Error ? error.message : 'unknown error',
      )
      return null
    }
  }

  private buildSignature(entries: IcdCatalogueEntry[]): string {
    const model = this.embedder?.model ?? 'default'
    return `${model}::${entries
      .map((entry) => `${entry.code}:${entry.title}:${entry.titleFa}`)
      .join('\n')}`
  }
}
