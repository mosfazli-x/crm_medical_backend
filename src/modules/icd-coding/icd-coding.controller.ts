import type { FastifyReply, FastifyRequest } from 'fastify'
import { IcdCodingService } from './icd-coding.service'
import { IcdSuggestRequestSchema } from './icd-coding.schema'

export class IcdCodingController {
  constructor(private service: IcdCodingService) {}

  async suggest(request: FastifyRequest, reply: FastifyReply) {
    const dto = IcdSuggestRequestSchema.parse(request.body)
    const data = await this.service.suggest(dto)
    return reply.send({ success: true, data })
  }
}
