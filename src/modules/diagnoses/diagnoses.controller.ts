import type { FastifyReply, FastifyRequest } from 'fastify'
import { DiagnosesService } from './diagnoses.service'
import {
  CreateDiagnosisSchema,
  CreateTreatmentPlanSchema,
  DiagnosisListQuerySchema,
  IcdSearchQuerySchema,
  PlanListQuerySchema,
  UpdateDiagnosisSchema,
  UpdateTreatmentPlanSchema,
} from './diagnoses.schema'

export class DiagnosesController {
  constructor(private service: DiagnosesService) {}

  /* ICD-10 catalogue */

  async searchIcd(request: FastifyRequest, reply: FastifyReply) {
    const query = IcdSearchQuerySchema.parse(request.query)
    const data = await this.service.searchCodes(query)
    return reply.send({ success: true, data })
  }

  async listIcdCategories(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.service.listCategories()
    return reply.send({ success: true, data })
  }

  async reindexIcd(_request: FastifyRequest, reply: FastifyReply) {
    const count = await this.service.ensureDefaults()
    return reply.send({ success: true, message: `${count} کد ICD-10 بارگذاری شد` })
  }

  /* Diagnoses */

  async createDiagnosis(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateDiagnosisSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createDiagnosis(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'تشخیص ثبت شد' })
  }

  async listDiagnoses(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const query = DiagnosisListQuerySchema.parse(request.query)
    const data = await this.service.listDiagnoses(patientId, query)
    return reply.send({ success: true, data })
  }

  async listByVisit(request: FastifyRequest, reply: FastifyReply) {
    const { visitId } = request.params as { visitId: string }
    const data = await this.service.listByVisit(visitId)
    return reply.send({ success: true, data })
  }

  async updateDiagnosis(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = UpdateDiagnosisSchema.parse(request.body)
    const data = await this.service.updateDiagnosis(id, dto)
    return reply.send({ success: true, data, message: 'تشخیص به‌روزرسانی شد' })
  }

  async deleteDiagnosis(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    await this.service.deleteDiagnosis(id)
    return reply.send({ success: true, message: 'تشخیص حذف شد' })
  }

  /* Treatment plans */

  async createPlan(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateTreatmentPlanSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createPlan(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'طرح درمان ثبت شد' })
  }

  async listPlans(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const query = PlanListQuerySchema.parse(request.query)
    const data = await this.service.listPlans(patientId, query)
    return reply.send({ success: true, data })
  }

  async getPlan(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.getPlan(id)
    return reply.send({ success: true, data })
  }

  async updatePlan(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = UpdateTreatmentPlanSchema.parse(request.body)
    const data = await this.service.updatePlan(id, dto)
    return reply.send({ success: true, data, message: 'طرح درمان به‌روزرسانی شد' })
  }

  async deletePlan(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    await this.service.deletePlan(id)
    return reply.send({ success: true, message: 'طرح درمان حذف شد' })
  }
}
