import type { FastifyRequest, FastifyReply } from 'fastify'
import type { ClinicalSummaryService } from './clinical-summary.service'

export class ClinicalSummaryController {
  constructor(private service: ClinicalSummaryService) {}

  async get(
    request: FastifyRequest<{ Params: { id: string }; Querystring: { refresh?: string } }>,
    reply: FastifyReply,
  ) {
    const refresh = request.query?.refresh === '1' || request.query?.refresh === 'true'
    const data = await this.service.getSummary(request.params.id, { refresh })
    return reply.status(200).send({ success: true, data })
  }
}
