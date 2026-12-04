import type { FastifyReply, FastifyRequest } from 'fastify'
import { VitalsService } from './vitals.service'
import {
  CreateVitalSignsSchema,
  UpdateVitalSignsSchema,
  VitalsListQuerySchema,
  VitalsTrendQuerySchema,
} from './vitals.schema'

export class VitalsController {
  constructor(private service: VitalsService) {}

  async create(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateVitalSignsSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.create(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'علائم حیاتی ثبت شد' })
  }

  async update(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = UpdateVitalSignsSchema.parse(request.body)
    const data = await this.service.update(id, dto)
    return reply.send({ success: true, data, message: 'علائم حیاتی به‌روزرسانی شد' })
  }

  async delete(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    await this.service.delete(id)
    return reply.send({ success: true, message: 'رکورد حذف شد' })
  }

  async listByPatient(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const query = VitalsListQuerySchema.parse(request.query)
    const data = await this.service.listByPatient(patientId, query)
    return reply.send({ success: true, data })
  }

  async getById(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.getById(id)
    return reply.send({ success: true, data })
  }

  async getLatest(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const data = await this.service.getLatest(patientId)
    return reply.send({ success: true, data })
  }

  async getTrend(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const query = VitalsTrendQuerySchema.parse(request.query)
    const data = await this.service.getTrend(patientId, query)
    return reply.send({ success: true, data })
  }
}
