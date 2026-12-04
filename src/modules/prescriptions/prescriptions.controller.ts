import type { FastifyRequest, FastifyReply } from 'fastify'
import { PrescriptionService } from './prescriptions.service'
import { PrescriptionSafetyService } from './prescription-safety.service'
import {
  CheckPrescriptionSchema,
  CreatePrescriptionSchema,
  UpdatePrescriptionSchema,
} from './prescriptions.schema'
import { ConflictError } from '../../shared/errors'

export class PrescriptionController {
  constructor(
    private service: PrescriptionService,
    private safety: PrescriptionSafetyService,
  ) {}

  async create(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreatePrescriptionSchema.parse(request.body)
    const doctorId = (request.user as any).id

    const check = await this.safety.check(dto.patient_id, dto.medication_name)

    if (check.blocked) {
      throw new ConflictError(
        'این دارو به دلیل تداخل منع‌شده یا حساسیت شدید قابل تجویز نیست',
        { alerts: check.alerts, blocked: true, requiresAcknowledgement: false },
      )
    }

    if (check.requiresAcknowledgement && !dto.acknowledge_alerts) {
      throw new ConflictError(
        'هشدارهای ایمنی دارو نیازمند تأیید پزشک است',
        { alerts: check.alerts, blocked: false, requiresAcknowledgement: true },
      )
    }

    const data = await this.service.create(doctorId, dto)
    return reply.status(201).send({
      success: true,
      data,
      alerts: check.alerts,
      message: 'Prescription created',
    })
  }

  async check(request: FastifyRequest, reply: FastifyReply) {
    const dto = CheckPrescriptionSchema.parse(request.body)
    const data = await this.safety.check(dto.patient_id, dto.medication_name, {
      excludePrescriptionId: dto.exclude_prescription_id,
    })
    return reply.send({ success: true, data })
  }

  async listInteractions(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.safety.listInteractions()
    return reply.send({ success: true, data })
  }

  async reindexSafety(_request: FastifyRequest, reply: FastifyReply) {
    const result = await this.safety.ensureDefaults()
    return reply.send({
      success: true,
      data: result,
      message: `${result.interactions} تداخل و ${result.aliases} نام جایگزین بارگذاری شد`,
    })
  }

  async getByPatient(request: FastifyRequest<{ Params: { patientId: string } }>, reply: FastifyReply) {
    const { patientId } = request.params
    const data = await this.service.getByPatient(patientId)
    return reply.send({ success: true, data })
  }

  async getActiveByPatient(request: FastifyRequest<{ Params: { patientId: string } }>, reply: FastifyReply) {
    const { patientId } = request.params
    const data = await this.service.getActiveByPatient(patientId)
    return reply.send({ success: true, data })
  }

  async getById(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const data = await this.service.getById(id)
    return reply.send({ success: true, data })
  }

  async update(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const dto = UpdatePrescriptionSchema.parse(request.body)
    const data = await this.service.update(id, dto)
    return reply.send({ success: true, data, message: 'Prescription updated' })
  }

  async discontinue(request: FastifyRequest<{ Params: { id: string }; Body: { reason?: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const { reason } = request.body as any
    const data = await this.service.discontinue(id, reason)
    return reply.send({ success: true, data, message: 'Prescription discontinued' })
  }

  async delete(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const result = await this.service.delete(id)
    return reply.send({ success: true, message: 'Prescription deleted', data: result })
  }
}
