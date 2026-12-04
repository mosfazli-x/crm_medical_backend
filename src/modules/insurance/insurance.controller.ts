import type { FastifyReply, FastifyRequest } from 'fastify'
import { InsuranceService } from './insurance.service'
import {
  ClaimListQuerySchema,
  ClaimResponseSchema,
  CopaymentQuerySchema,
  CreateClaimSchema,
  EligibilityUpdateSchema,
  PlanSchema,
  PolicySchema,
  ProviderSchema,
  SettlementSchema,
} from './insurance.schema'

export class InsuranceController {
  constructor(private service: InsuranceService) {}

  /* Providers */

  async listProviders(request: FastifyRequest, reply: FastifyReply) {
    const { includeInactive } = request.query as { includeInactive?: string }
    const data = await this.service.listProviders(includeInactive === 'true')
    return reply.send({ success: true, data })
  }

  async createProvider(request: FastifyRequest, reply: FastifyReply) {
    const dto = ProviderSchema.parse(request.body)
    const data = await this.service.createProvider(dto)
    return reply.status(201).send({ success: true, data, message: 'بیمه‌گر ثبت شد' })
  }

  async updateProvider(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = ProviderSchema.partial().parse(request.body)
    const data = await this.service.updateProvider(id, dto)
    return reply.send({ success: true, data, message: 'بیمه‌گر به‌روزرسانی شد' })
  }

  async deleteProvider(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.deactivateProvider(id)
    return reply.send({ success: true, data, message: 'بیمه‌گر غیرفعال شد' })
  }

  /* Plans */

  async listPlans(request: FastifyRequest, reply: FastifyReply) {
    const { providerId } = request.query as { providerId?: string }
    const data = await this.service.listPlans(providerId)
    return reply.send({ success: true, data })
  }

  async createPlan(request: FastifyRequest, reply: FastifyReply) {
    const dto = PlanSchema.parse(request.body)
    const data = await this.service.createPlan(dto)
    return reply.status(201).send({ success: true, data, message: 'طرح بیمه ثبت شد' })
  }

  async updatePlan(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = PlanSchema.partial().parse(request.body)
    const data = await this.service.updatePlan(id, dto)
    return reply.send({ success: true, data, message: 'طرح بیمه به‌روزرسانی شد' })
  }

  async deletePlan(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.deactivatePlan(id)
    return reply.send({ success: true, data, message: 'طرح بیمه غیرفعال شد' })
  }

  async previewSplit(request: FastifyRequest, reply: FastifyReply) {
    const query = CopaymentQuerySchema.parse(request.query)
    const data = await this.service.previewSplit(query.planId, query.amount)
    return reply.send({ success: true, data })
  }

  /* Policies */

  async listPolicies(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const data = await this.service.listPolicies(patientId)
    return reply.send({ success: true, data })
  }

  async createPolicy(request: FastifyRequest, reply: FastifyReply) {
    const dto = PolicySchema.parse(request.body)
    const data = await this.service.createPolicy(dto)
    return reply.status(201).send({ success: true, data, message: 'بیمه‌نامه بیمار ثبت شد' })
  }

  async updatePolicy(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = PolicySchema.partial().parse(request.body)
    const data = await this.service.updatePolicy(id, dto)
    return reply.send({ success: true, data, message: 'بیمه‌نامه به‌روزرسانی شد' })
  }

  async deletePolicy(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.deletePolicy(id)
    return reply.send({ success: true, data, message: 'بیمه‌نامه لغو شد' })
  }

  async setEligibility(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = EligibilityUpdateSchema.parse(request.body)
    const data = await this.service.setEligibility(id, dto.eligibilityStatus, dto.eligibilityNotes)
    return reply.send({ success: true, data, message: 'وضعیت استحقاق ثبت شد' })
  }

  /* Claims */

  async listClaims(request: FastifyRequest, reply: FastifyReply) {
    const query = ClaimListQuerySchema.parse(request.query)
    const result = await this.service.listClaims(query)
    return reply.send({
      success: true,
      data: result.data,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
        hasMore: result.hasMore,
      },
    })
  }

  async getClaim(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.getClaim(id)
    return reply.send({ success: true, data })
  }

  async createClaim(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateClaimSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createClaim(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'پرونده خسارت تشکیل شد' })
  }

  async respondClaim(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = ClaimResponseSchema.parse(request.body)
    const data = await this.service.respondClaim(id, dto)
    return reply.send({ success: true, data, message: 'پاسخ بیمه‌گر ثبت شد' })
  }

  async settleClaim(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = SettlementSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.settleClaim(id, dto, user?.id)
    return reply.send({ success: true, data, message: 'تسویه بیمه ثبت شد' })
  }

  async listSettlements(request: FastifyRequest, reply: FastifyReply) {
    const query = request.query as { providerId?: string; from?: string; to?: string }
    const data = await this.service.listSettlements(query)
    return reply.send({ success: true, data })
  }

  /* Reports */

  async getReceivables(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.service.getReceivables()
    return reply.send({ success: true, data })
  }

  async getSummary(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.service.getSummary()
    return reply.send({ success: true, data })
  }
}
