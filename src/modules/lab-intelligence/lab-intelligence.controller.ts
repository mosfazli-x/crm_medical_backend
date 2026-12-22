import type { FastifyReply, FastifyRequest } from 'fastify'
import { LabIntelligenceService } from './lab-intelligence.service'
import {
  AnalyzeLabIntelligenceSchema,
  ReviewLabIntelligenceSchema,
} from './lab-intelligence.schema'

export class LabIntelligenceController {
  constructor(private service: LabIntelligenceService) {}

  async analyze(request: FastifyRequest, reply: FastifyReply) {
    const dto = AnalyzeLabIntelligenceSchema.parse(request.body)
    const data = await this.service.analyze(dto, request.user?.id)
    return reply.status(201).send({
      success: true,
      data,
      message: 'تحلیل هوشمند نتایج آزمایشگاهی آماده شد',
    })
  }

  async getLatest(
    request: FastifyRequest<{ Params: { patientId: string } }>,
    reply: FastifyReply,
  ) {
    const data = await this.service.getLatestByPatient(request.params.patientId)
    return reply.send({ success: true, data })
  }

  async getById(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) {
    const data = await this.service.getById(request.params.id)
    return reply.send({ success: true, data })
  }

  async review(
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) {
    const dto = ReviewLabIntelligenceSchema.parse(request.body)
    const data = await this.service.review(request.params.id, dto, request.user.id)
    const message =
      dto.status === 'approved'
        ? 'تحلیل آزمایشگاهی تأیید شد'
        : dto.status === 'dismissed'
          ? 'تحلیل آزمایشگاهی رد شد'
          : 'تغییرات تحلیل آزمایشگاهی ذخیره شد'
    return reply.send({ success: true, data, message })
  }
}
