import type { DB } from '../../db/client'
import {
  billingRecords,
  insuranceClaimItems,
  insuranceClaims,
  insurancePlans,
  insuranceProviders,
  insuranceSettlements,
  patientInsurancePolicies,
  patients,
  users,
} from '../../db/schema'
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm'
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors'
import { isUniqueViolation } from '../../shared/utils/errors'
import type {
  ClaimListQueryDto,
  ClaimResponseDto,
  CreateClaimDto,
  PlanDto,
  PolicyDto,
  ProviderDto,
  SettlementDto,
} from './insurance.schema'

/** Legal claim status transitions. */
const CLAIM_TRANSITIONS: Record<string, string[]> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['under_review', 'approved', 'partially_approved', 'rejected', 'cancelled'],
  under_review: ['approved', 'partially_approved', 'rejected', 'cancelled'],
  approved: ['settled', 'cancelled'],
  partially_approved: ['settled', 'cancelled'],
  rejected: ['cancelled'],
  settled: [],
  cancelled: [],
}

const OPEN_CLAIM_STATUSES = ['approved', 'partially_approved', 'settled'] as const

export interface CoverageSplit {
  /** What the insurer is expected to pay. */
  insuranceShare: number
  /** What the patient owes out of pocket. */
  patientShare: number
  /** Portion of the patient share that comes from the fixed deductible. */
  deductibleApplied: number
  /** Portion the insurer absorbed, i.e. gross share minus the deductible. */
  coveredBeforeDeductible: number
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

/**
 * Splits a tariff amount between the insurer and the patient using a plan's
 * coverage, copayment, deductible and annual cap.
 *
 * Order of operations mirrors how Iranian basic + supplementary policies are
 * applied: the patient's fixed copayment comes off first, the insurer then
 * covers `coverageRate` of the remainder, and finally the deductible is
 * subtracted from the insurer's share (so the patient absorbs it).
 */
export function calculateCoverageSplit(
  plan: {
    coverageRate: number | string | null
    copaymentRate: number | string | null
    deductibleAmount: number | string | null
    maxCoverageAmount: number | string | null
  } | null | undefined,
  amount: number,
): CoverageSplit {
  const gross = round2(Math.max(0, Number(amount) || 0))
  if (!plan) {
    return { insuranceShare: 0, patientShare: gross, deductibleApplied: 0, coveredBeforeDeductible: 0 }
  }

  const coverageRate = clampPercent(Number(plan.coverageRate) || 0)
  const copaymentRate = clampPercent(Number(plan.copaymentRate) || 0)
  const deductible = Math.max(0, Number(plan.deductibleAmount) || 0)
  const maxCoverage =
    plan.maxCoverageAmount === null || plan.maxCoverageAmount === undefined
      ? null
      : Math.max(0, Number(plan.maxCoverageAmount) || 0)

  const patientCopay = round2((gross * copaymentRate) / 100)
  const base = round2(gross - patientCopay)
  let insurer = round2((base * coverageRate) / 100)

  const coveredBeforeDeductible = insurer
  const deductibleApplied = round2(Math.min(deductible, insurer))
  insurer = round2(insurer - deductibleApplied)

  if (maxCoverage !== null) insurer = round2(Math.min(insurer, maxCoverage))
  insurer = round2(Math.max(0, Math.min(insurer, gross)))

  return {
    insuranceShare: insurer,
    patientShare: round2(gross - insurer),
    deductibleApplied,
    coveredBeforeDeductible,
  }
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function todayString(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export class InsuranceService {
  constructor(private db: DB) {}

  /* ─────────────────────────── Providers ─────────────────────────── */

  async listProviders(includeInactive = false) {
    const query = this.db
      .select({
        id: insuranceProviders.id,
        name: insuranceProviders.name,
        code: insuranceProviders.code,
        type: insuranceProviders.type,
        contactName: insuranceProviders.contactName,
        phone: insuranceProviders.phone,
        email: insuranceProviders.email,
        address: insuranceProviders.address,
        notes: insuranceProviders.notes,
        isActive: insuranceProviders.isActive,
        createdAt: insuranceProviders.createdAt,
        planCount: sql<number>`(SELECT COUNT(*) FROM insurance_plans p WHERE p.provider_id = ${insuranceProviders.id} AND p.is_active = true)`,
        policyCount: sql<number>`(SELECT COUNT(*) FROM patient_insurance_policies ip WHERE ip.provider_id = ${insuranceProviders.id})`,
      })
      .from(insuranceProviders)
      .orderBy(asc(insuranceProviders.name))

    if (includeInactive) return query
    return query.where(eq(insuranceProviders.isActive, true))
  }

  async createProvider(dto: ProviderDto) {
    try {
      const [provider] = await this.db
        .insert(insuranceProviders)
        .values({
          name: dto.name.trim(),
          code: dto.code || null,
          type: dto.type ?? 'basic',
          contactName: dto.contactName || null,
          phone: dto.phone || null,
          email: dto.email || null,
          address: dto.address || null,
          notes: dto.notes || null,
          isActive: dto.isActive ?? true,
        })
        .returning()
      return provider
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('کد بیمه‌گر تکراری است')
      throw error
    }
  }

  async updateProvider(id: string, dto: Partial<ProviderDto>) {
    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (dto.name !== undefined) updates.name = dto.name.trim()
    if (dto.code !== undefined) updates.code = dto.code
    if (dto.type !== undefined) updates.type = dto.type
    if (dto.contactName !== undefined) updates.contactName = dto.contactName
    if (dto.phone !== undefined) updates.phone = dto.phone
    if (dto.email !== undefined) updates.email = dto.email
    if (dto.address !== undefined) updates.address = dto.address
    if (dto.notes !== undefined) updates.notes = dto.notes
    if (dto.isActive !== undefined) updates.isActive = dto.isActive

    try {
      const [provider] = await this.db
        .update(insuranceProviders)
        .set(updates)
        .where(eq(insuranceProviders.id, id))
        .returning()
      if (!provider) throw new NotFoundError('Insurance provider')
      return provider
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('کد بیمه‌گر تکراری است')
      throw error
    }
  }

  async deactivateProvider(id: string) {
    return this.updateProvider(id, { isActive: false })
  }

  /* ─────────────────────────── Plans ─────────────────────────── */

  async listPlans(providerId?: string) {
    const conditions = providerId ? [eq(insurancePlans.providerId, providerId)] : []
    const query = this.db
      .select({
        id: insurancePlans.id,
        providerId: insurancePlans.providerId,
        providerName: insuranceProviders.name,
        name: insurancePlans.name,
        code: insurancePlans.code,
        coverageRate: insurancePlans.coverageRate,
        copaymentRate: insurancePlans.copaymentRate,
        deductibleAmount: insurancePlans.deductibleAmount,
        maxCoverageAmount: insurancePlans.maxCoverageAmount,
        validFrom: insurancePlans.validFrom,
        validTo: insurancePlans.validTo,
        notes: insurancePlans.notes,
        isActive: insurancePlans.isActive,
      })
      .from(insurancePlans)
      .leftJoin(insuranceProviders, eq(insurancePlans.providerId, insuranceProviders.id))
      .orderBy(asc(insuranceProviders.name), asc(insurancePlans.name))

    if (conditions.length > 0) return query.where(and(...conditions))
    return query
  }

  async createPlan(dto: PlanDto) {
    await this.assertProvider(dto.providerId)
    const [plan] = await this.db
      .insert(insurancePlans)
      .values({
        providerId: dto.providerId,
        name: dto.name.trim(),
        code: dto.code || null,
        coverageRate: String(dto.coverageRate ?? 0),
        copaymentRate: String(dto.copaymentRate ?? 0),
        deductibleAmount: String(dto.deductibleAmount ?? 0),
        maxCoverageAmount:
          dto.maxCoverageAmount === undefined || dto.maxCoverageAmount === null
            ? null
            : String(dto.maxCoverageAmount),
        validFrom: dto.validFrom || null,
        validTo: dto.validTo || null,
        notes: dto.notes || null,
        isActive: dto.isActive ?? true,
      })
      .returning()
    return plan
  }

  async updatePlan(id: string, dto: Partial<PlanDto>) {
    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (dto.name !== undefined) updates.name = dto.name.trim()
    if (dto.code !== undefined) updates.code = dto.code
    if (dto.coverageRate !== undefined) updates.coverageRate = String(dto.coverageRate)
    if (dto.copaymentRate !== undefined) updates.copaymentRate = String(dto.copaymentRate)
    if (dto.deductibleAmount !== undefined) updates.deductibleAmount = String(dto.deductibleAmount)
    if (dto.maxCoverageAmount !== undefined) {
      updates.maxCoverageAmount =
        dto.maxCoverageAmount === null ? null : String(dto.maxCoverageAmount)
    }
    if (dto.validFrom !== undefined) updates.validFrom = dto.validFrom
    if (dto.validTo !== undefined) updates.validTo = dto.validTo
    if (dto.notes !== undefined) updates.notes = dto.notes
    if (dto.isActive !== undefined) updates.isActive = dto.isActive

    const [plan] = await this.db
      .update(insurancePlans)
      .set(updates)
      .where(eq(insurancePlans.id, id))
      .returning()
    if (!plan) throw new NotFoundError('Insurance plan')
    return plan
  }

  async deactivatePlan(id: string) {
    return this.updatePlan(id, { isActive: false })
  }

  async getPlan(id: string) {
    const [plan] = await this.db
      .select()
      .from(insurancePlans)
      .where(eq(insurancePlans.id, id))
      .limit(1)
    if (!plan) throw new NotFoundError('Insurance plan')
    return plan
  }

  /* ─────────────────────────── Policies ─────────────────────────── */

  async listPolicies(patientId: string) {
    return this.db
      .select({
        id: patientInsurancePolicies.id,
        patientId: patientInsurancePolicies.patientId,
        providerId: patientInsurancePolicies.providerId,
        providerName: insuranceProviders.name,
        planId: patientInsurancePolicies.planId,
        planName: insurancePlans.name,
        coverageRate: insurancePlans.coverageRate,
        copaymentRate: insurancePlans.copaymentRate,
        deductibleAmount: insurancePlans.deductibleAmount,
        policyNumber: patientInsurancePolicies.policyNumber,
        membershipNumber: patientInsurancePolicies.membershipNumber,
        holderName: patientInsurancePolicies.holderName,
        holderNationalId: patientInsurancePolicies.holderNationalId,
        relationship: patientInsurancePolicies.relationship,
        validFrom: patientInsurancePolicies.validFrom,
        validTo: patientInsurancePolicies.validTo,
        status: patientInsurancePolicies.status,
        eligibilityStatus: patientInsurancePolicies.eligibilityStatus,
        eligibilityCheckedAt: patientInsurancePolicies.eligibilityCheckedAt,
        eligibilityNotes: patientInsurancePolicies.eligibilityNotes,
        isPrimary: patientInsurancePolicies.isPrimary,
        notes: patientInsurancePolicies.notes,
      })
      .from(patientInsurancePolicies)
      .leftJoin(insuranceProviders, eq(patientInsurancePolicies.providerId, insuranceProviders.id))
      .leftJoin(insurancePlans, eq(patientInsurancePolicies.planId, insurancePlans.id))
      .where(eq(patientInsurancePolicies.patientId, patientId))
      .orderBy(desc(patientInsurancePolicies.isPrimary), asc(patientInsurancePolicies.createdAt))
  }

  async createPolicy(dto: PolicyDto) {
    await this.assertPatient(dto.patientId)
    await this.assertProvider(dto.providerId)
    if (dto.planId) {
      const plan = await this.getPlan(dto.planId)
      if (plan.providerId !== dto.providerId) {
        throw new ValidationError('طرح انتخابی به این بیمه‌گر تعلق ندارد')
      }
    }

    if (dto.isPrimary !== false) {
      await this.db
        .update(patientInsurancePolicies)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(eq(patientInsurancePolicies.patientId, dto.patientId))
    }

    try {
      const [policy] = await this.db
        .insert(patientInsurancePolicies)
        .values({
          patientId: dto.patientId,
          providerId: dto.providerId,
          planId: dto.planId || null,
          policyNumber: dto.policyNumber || null,
          membershipNumber: dto.membershipNumber || null,
          holderName: dto.holderName || null,
          holderNationalId: dto.holderNationalId || null,
          relationship: dto.relationship ?? 'self',
          validFrom: dto.validFrom || null,
          validTo: dto.validTo || null,
          status: dto.status ?? 'active',
          isPrimary: dto.isPrimary ?? true,
          notes: dto.notes || null,
        })
        .returning()
      return policy
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('این شماره بیمه‌نامه برای این بیمه‌گر قبلاً ثبت شده است')
      }
      throw error
    }
  }

  async updatePolicy(id: string, dto: Partial<PolicyDto>) {
    const existing = await this.getPolicy(id)

    if (dto.planId) {
      const plan = await this.getPlan(dto.planId)
      const providerId = dto.providerId ?? existing.providerId
      if (plan.providerId !== providerId) {
        throw new ValidationError('طرح انتخابی به این بیمه‌گر تعلق ندارد')
      }
    }

    if (dto.isPrimary === true && !existing.isPrimary) {
      await this.db
        .update(patientInsurancePolicies)
        .set({ isPrimary: false, updatedAt: new Date() })
        .where(eq(patientInsurancePolicies.patientId, existing.patientId))
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (dto.providerId !== undefined) updates.providerId = dto.providerId
    if (dto.planId !== undefined) updates.planId = dto.planId
    if (dto.policyNumber !== undefined) updates.policyNumber = dto.policyNumber
    if (dto.membershipNumber !== undefined) updates.membershipNumber = dto.membershipNumber
    if (dto.holderName !== undefined) updates.holderName = dto.holderName
    if (dto.holderNationalId !== undefined) updates.holderNationalId = dto.holderNationalId
    if (dto.relationship !== undefined) updates.relationship = dto.relationship
    if (dto.validFrom !== undefined) updates.validFrom = dto.validFrom
    if (dto.validTo !== undefined) updates.validTo = dto.validTo
    if (dto.status !== undefined) updates.status = dto.status
    if (dto.isPrimary !== undefined) updates.isPrimary = dto.isPrimary
    if (dto.notes !== undefined) updates.notes = dto.notes

    try {
      const [policy] = await this.db
        .update(patientInsurancePolicies)
        .set(updates)
        .where(eq(patientInsurancePolicies.id, id))
        .returning()
      return policy
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('این شماره بیمه‌نامه برای این بیمه‌گر قبلاً ثبت شده است')
      }
      throw error
    }
  }

  async setEligibility(id: string, status: string, notes?: string | null) {
    await this.getPolicy(id)
    const [policy] = await this.db
      .update(patientInsurancePolicies)
      .set({
        eligibilityStatus: status,
        eligibilityCheckedAt: new Date(),
        eligibilityNotes: notes ?? null,
        updatedAt: new Date(),
      })
      .where(eq(patientInsurancePolicies.id, id))
      .returning()
    return policy
  }

  async deletePolicy(id: string) {
    const [policy] = await this.db
      .update(patientInsurancePolicies)
      .set({ status: 'cancelled', isPrimary: false, updatedAt: new Date() })
      .where(eq(patientInsurancePolicies.id, id))
      .returning()
    if (!policy) throw new NotFoundError('Insurance policy')
    return policy
  }

  async getPolicy(id: string) {
    const [policy] = await this.db
      .select()
      .from(patientInsurancePolicies)
      .where(eq(patientInsurancePolicies.id, id))
      .limit(1)
    if (!policy) throw new NotFoundError('Insurance policy')
    return policy
  }

  /** Preview the insurer/patient split for an amount under a plan. */
  async previewSplit(planId: string, amount: number) {
    const plan = await this.getPlan(planId)
    return { planId, amount: round2(amount), ...calculateCoverageSplit(plan, amount) }
  }

  /* ─────────────────────────── Claims ─────────────────────────── */

  async listClaims(query: ClaimListQueryDto) {
    const conditions: any[] = []

    if (query.status) conditions.push(eq(insuranceClaims.status, query.status))
    if (query.providerId) conditions.push(eq(insuranceClaims.providerId, query.providerId))
    if (query.patientId) conditions.push(eq(insuranceClaims.patientId, query.patientId))
    if (query.from) conditions.push(gte(insuranceClaims.createdAt, new Date(`${query.from}T00:00:00`)))
    if (query.to) conditions.push(lte(insuranceClaims.createdAt, new Date(`${query.to}T23:59:59`)))
    if (query.search) {
      const pattern = `%${query.search}%`
      conditions.push(
        or(
          ilike(insuranceClaims.claimNumber, pattern),
          ilike(patients.firstName, pattern),
          ilike(patients.lastName, pattern),
          ilike(patients.nationalId, pattern),
        )!,
      )
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined
    const offset = (query.page - 1) * query.limit

    const rows = await this.db
      .select({
        id: insuranceClaims.id,
        claimNumber: insuranceClaims.claimNumber,
        patientId: insuranceClaims.patientId,
        patientFirstName: patients.firstName,
        patientLastName: patients.lastName,
        providerId: insuranceClaims.providerId,
        providerName: insuranceProviders.name,
        policyId: insuranceClaims.policyId,
        invoiceId: insuranceClaims.invoiceId,
        status: insuranceClaims.status,
        serviceDateFrom: insuranceClaims.serviceDateFrom,
        serviceDateTo: insuranceClaims.serviceDateTo,
        totalAmount: insuranceClaims.totalAmount,
        claimedAmount: insuranceClaims.claimedAmount,
        approvedAmount: insuranceClaims.approvedAmount,
        rejectedAmount: insuranceClaims.rejectedAmount,
        patientShareAmount: insuranceClaims.patientShareAmount,
        submittedAt: insuranceClaims.submittedAt,
        respondedAt: insuranceClaims.respondedAt,
        settledAt: insuranceClaims.settledAt,
        rejectionReason: insuranceClaims.rejectionReason,
        createdAt: insuranceClaims.createdAt,
        settledTotal: sql<string>`(SELECT COALESCE(SUM(s.amount), 0) FROM insurance_settlements s WHERE s.claim_id = ${insuranceClaims.id})`,
      })
      .from(insuranceClaims)
      .leftJoin(patients, eq(insuranceClaims.patientId, patients.id))
      .leftJoin(insuranceProviders, eq(insuranceClaims.providerId, insuranceProviders.id))
      .where(where)
      .orderBy(desc(insuranceClaims.createdAt))
      .limit(query.limit)
      .offset(offset)

    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(insuranceClaims)
      .leftJoin(patients, eq(insuranceClaims.patientId, patients.id))
      .where(where)

    const total = Number(countRow?.total ?? 0)

    return {
      data: rows.map((row) => ({
        ...row,
        settledAmount: round2(Number(row.settledTotal)),
        outstandingAmount: round2(Math.max(0, Number(row.approvedAmount) - Number(row.settledTotal))),
      })),
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasMore: offset + rows.length < total,
    }
  }

  async getClaim(id: string) {
    const [claim] = await this.db
      .select({
        id: insuranceClaims.id,
        claimNumber: insuranceClaims.claimNumber,
        patientId: insuranceClaims.patientId,
        patientFirstName: patients.firstName,
        patientLastName: patients.lastName,
        providerId: insuranceClaims.providerId,
        providerName: insuranceProviders.name,
        policyId: insuranceClaims.policyId,
        invoiceId: insuranceClaims.invoiceId,
        status: insuranceClaims.status,
        serviceDateFrom: insuranceClaims.serviceDateFrom,
        serviceDateTo: insuranceClaims.serviceDateTo,
        totalAmount: insuranceClaims.totalAmount,
        claimedAmount: insuranceClaims.claimedAmount,
        approvedAmount: insuranceClaims.approvedAmount,
        rejectedAmount: insuranceClaims.rejectedAmount,
        patientShareAmount: insuranceClaims.patientShareAmount,
        deductibleApplied: insuranceClaims.deductibleApplied,
        submittedAt: insuranceClaims.submittedAt,
        respondedAt: insuranceClaims.respondedAt,
        settledAt: insuranceClaims.settledAt,
        rejectionReason: insuranceClaims.rejectionReason,
        notes: insuranceClaims.notes,
        createdAt: insuranceClaims.createdAt,
      })
      .from(insuranceClaims)
      .leftJoin(patients, eq(insuranceClaims.patientId, patients.id))
      .leftJoin(insuranceProviders, eq(insuranceClaims.providerId, insuranceProviders.id))
      .where(eq(insuranceClaims.id, id))
      .limit(1)

    if (!claim) throw new NotFoundError('Insurance claim')

    const items = await this.db
      .select()
      .from(insuranceClaimItems)
      .where(eq(insuranceClaimItems.claimId, id))
      .orderBy(asc(insuranceClaimItems.createdAt))

    const settlements = await this.db
      .select()
      .from(insuranceSettlements)
      .where(eq(insuranceSettlements.claimId, id))
      .orderBy(desc(insuranceSettlements.receivedAt))

    const settledAmount = round2(
      settlements.reduce((sum, row) => sum + Number(row.amount), 0),
    )

    return {
      ...claim,
      items,
      settlements,
      settledAmount,
      outstandingAmount: round2(Math.max(0, Number(claim.approvedAmount) - settledAmount)),
    }
  }

  async createClaim(dto: CreateClaimDto, userId?: string) {
    await this.assertPatient(dto.patientId)
    await this.assertProvider(dto.providerId)

    let plan: Awaited<ReturnType<InsuranceService['getPlan']>> | null = null
    if (dto.policyId) {
      const policy = await this.getPolicy(dto.policyId)
      if (policy.patientId !== dto.patientId) {
        throw new ValidationError('بیمه‌نامه به این بیمار تعلق ندارد')
      }
      if (policy.providerId !== dto.providerId) {
        throw new ValidationError('بیمه‌نامه با بیمه‌گر انتخابی هم‌خوان نیست')
      }
      if (policy.planId) plan = await this.getPlan(policy.planId)
    }

    const items = await this.resolveClaimItems(dto, plan)

    if (items.length === 0) {
      throw new ValidationError('حداقل یک قلم خدمت برای تشکیل پرونده خسارت لازم است')
    }

    const totalAmount = round2(items.reduce((sum, item) => sum + item.amount, 0))
    const claimedAmount = round2(items.reduce((sum, item) => sum + item.claimedAmount, 0))
    const patientShareAmount = round2(items.reduce((sum, item) => sum + item.patientShareAmount, 0))
    const deductibleApplied = round2(items.reduce((sum, item) => sum + (item.deductibleApplied ?? 0), 0))

    const claimNumber = await this.nextClaimNumber()

    return this.db.transaction(async (tx) => {
      const [claim] = await tx
        .insert(insuranceClaims)
        .values({
          claimNumber,
          patientId: dto.patientId,
          policyId: dto.policyId || null,
          providerId: dto.providerId,
          invoiceId: dto.invoiceId || null,
          status: 'draft',
          serviceDateFrom: dto.serviceDateFrom || null,
          serviceDateTo: dto.serviceDateTo || null,
          totalAmount: String(totalAmount),
          claimedAmount: String(claimedAmount),
          approvedAmount: '0',
          rejectedAmount: '0',
          patientShareAmount: String(patientShareAmount),
          deductibleApplied: String(deductibleApplied),
          notes: dto.notes || null,
          createdById: userId ?? null,
        })
        .returning()

      const inserted = await tx
        .insert(insuranceClaimItems)
        .values(
          items.map((item) => ({
            claimId: claim.id,
            billingRecordId: item.billingRecordId ?? null,
            invoiceItemId: item.invoiceItemId ?? null,
            serviceCode: item.serviceCode ?? null,
            description: item.description,
            serviceDate: item.serviceDate ?? null,
            amount: String(round2(item.amount)),
            claimedAmount: String(round2(item.claimedAmount)),
            approvedAmount: '0',
            patientShareAmount: String(round2(item.patientShareAmount)),
            status: 'pending',
          })),
        )
        .returning()

      return { ...claim, items: inserted }
    })
  }

  async respondClaim(id: string, dto: ClaimResponseDto) {
    const claim = await this.getClaim(id)
    const from = claim.status
    const allowed = CLAIM_TRANSITIONS[from] ?? []
    if (!allowed.includes(dto.status)) {
      throw new ValidationError(`Cannot move a claim from "${from}" to "${dto.status}"`)
    }

    return this.db.transaction(async (tx) => {
      if (dto.items && dto.items.length > 0) {
        for (const patch of dto.items) {
          const item = claim.items.find((row) => row.id === patch.id)
          if (!item) throw new NotFoundError('Claim item')

          const claimed = Number(item.claimedAmount)
          let approved = patch.approvedAmount
          if (approved === undefined) {
            approved = patch.status === 'rejected' ? 0 : claimed
          }
          approved = round2(Math.max(0, Math.min(approved, claimed)))

          await tx
            .update(insuranceClaimItems)
            .set({
              approvedAmount: String(approved),
              status:
                patch.status ??
                (approved === 0 ? 'rejected' : approved < claimed ? 'partially_approved' : 'approved'),
              rejectionReason: patch.rejectionReason ?? null,
            })
            .where(eq(insuranceClaimItems.id, patch.id))
        }
      } else if (dto.status === 'approved' || dto.status === 'rejected') {
        await tx
          .update(insuranceClaimItems)
          .set({
            approvedAmount:
              dto.status === 'approved' ? sql`${insuranceClaimItems.claimedAmount}` : '0',
            status: dto.status === 'approved' ? 'approved' : 'rejected',
            rejectionReason: dto.status === 'rejected' ? dto.rejectionReason ?? null : null,
          })
          .where(eq(insuranceClaimItems.claimId, id))
      } else if (dto.status === 'partially_approved') {
        throw new ValidationError('برای تأیید جزئی، مبلغ هر قلم را مشخص کنید')
      }

      const refreshedItems = await tx
        .select()
        .from(insuranceClaimItems)
        .where(eq(insuranceClaimItems.claimId, id))

      const approvedAmount = round2(
        refreshedItems.reduce((sum, item) => sum + Number(item.approvedAmount), 0),
      )
      const claimedAmount = Number(claim.claimedAmount)
      const rejectedAmount = round2(Math.max(0, claimedAmount - approvedAmount))
      const totalAmount = Number(claim.totalAmount)
      const patientShareAmount = round2(Math.max(0, totalAmount - approvedAmount))

      const [updated] = await tx
        .update(insuranceClaims)
        .set({
          status: dto.status,
          approvedAmount: String(approvedAmount),
          rejectedAmount: String(rejectedAmount),
          patientShareAmount: String(patientShareAmount),
          rejectionReason: dto.rejectionReason ?? null,
          submittedAt:
            dto.status === 'submitted' ? new Date() : claim.submittedAt ?? new Date(),
          respondedAt: ['approved', 'partially_approved', 'rejected'].includes(dto.status)
            ? new Date()
            : claim.respondedAt,
          updatedAt: new Date(),
        })
        .where(eq(insuranceClaims.id, id))
        .returning()

      return updated
    })
  }

  async settleClaim(id: string, dto: SettlementDto, userId?: string) {
    const claim = await this.getClaim(id)
    if (!['approved', 'partially_approved', 'settled'].includes(claim.status)) {
      throw new ValidationError('Only approved claims can be settled')
    }

    const remaining = round2(Number(claim.approvedAmount) - claim.settledAmount)
    if (remaining <= 0) throw new ValidationError('این پرونده قبلاً تسویه شده است')
    if (round2(dto.amount) > remaining + 0.009) {
      throw new ValidationError(
        `مبلغ تسویه از باقی‌مانده (${remaining}) بیشتر است`,
      )
    }

    return this.db.transaction(async (tx) => {
      const [settlement] = await tx
        .insert(insuranceSettlements)
        .values({
          claimId: id,
          providerId: claim.providerId,
          amount: String(round2(dto.amount)),
          method: dto.method ?? 'bank_transfer',
          reference: dto.reference || null,
          receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : new Date(),
          notes: dto.notes || null,
          recordedById: userId ?? null,
        })
        .returning()

      const settledTotal = round2(claim.settledAmount + round2(dto.amount))
      const fullySettled = settledTotal + 0.009 >= Number(claim.approvedAmount)

      const [updated] = await tx
        .update(insuranceClaims)
        .set({
          status: fullySettled ? 'settled' : claim.status,
          settledAt: fullySettled ? new Date() : claim.settledAt,
          updatedAt: new Date(),
        })
        .where(eq(insuranceClaims.id, id))
        .returning()

      return { claim: updated, settlement, settledTotal, fullySettled }
    })
  }

  async listSettlements(query: { providerId?: string; from?: string; to?: string }) {
    const conditions: any[] = []
    if (query.providerId) conditions.push(eq(insuranceSettlements.providerId, query.providerId))
    if (query.from) conditions.push(gte(insuranceSettlements.receivedAt, new Date(`${query.from}T00:00:00`)))
    if (query.to) conditions.push(lte(insuranceSettlements.receivedAt, new Date(`${query.to}T23:59:59`)))

    const statement = this.db
      .select({
        id: insuranceSettlements.id,
        claimId: insuranceSettlements.claimId,
        claimNumber: insuranceClaims.claimNumber,
        providerId: insuranceSettlements.providerId,
        providerName: insuranceProviders.name,
        amount: insuranceSettlements.amount,
        method: insuranceSettlements.method,
        reference: insuranceSettlements.reference,
        receivedAt: insuranceSettlements.receivedAt,
        notes: insuranceSettlements.notes,
        recordedByName: users.fullName,
      })
      .from(insuranceSettlements)
      .leftJoin(insuranceClaims, eq(insuranceSettlements.claimId, insuranceClaims.id))
      .leftJoin(insuranceProviders, eq(insuranceSettlements.providerId, insuranceProviders.id))
      .leftJoin(users, eq(insuranceSettlements.recordedById, users.id))
      .orderBy(desc(insuranceSettlements.receivedAt))

    if (conditions.length > 0) return statement.where(and(...conditions))
    return statement
  }

  /* ─────────────────────────── Reporting ─────────────────────────── */

  /** Outstanding money the insurers still owe, grouped by provider. */
  async getReceivables() {
    const rows = await this.db
      .select({
        providerId: insuranceClaims.providerId,
        providerName: insuranceProviders.name,
        claimCount: sql<number>`count(*)`,
        approvedTotal: sql<string>`COALESCE(SUM(${insuranceClaims.approvedAmount}), 0)`,
        settledTotal: sql<string>`COALESCE(SUM((SELECT COALESCE(SUM(s.amount), 0) FROM insurance_settlements s WHERE s.claim_id = ${insuranceClaims.id})), 0)`,
      })
      .from(insuranceClaims)
      .leftJoin(insuranceProviders, eq(insuranceClaims.providerId, insuranceProviders.id))
      .where(inArray(insuranceClaims.status, [...OPEN_CLAIM_STATUSES]))
      .groupBy(insuranceClaims.providerId, insuranceProviders.name)
      .orderBy(desc(sql`COALESCE(SUM(${insuranceClaims.approvedAmount}), 0)`))

    return rows.map((row) => ({
      providerId: row.providerId,
      providerName: row.providerName,
      claimCount: Number(row.claimCount),
      approvedTotal: round2(Number(row.approvedTotal)),
      settledTotal: round2(Number(row.settledTotal)),
      outstandingTotal: round2(Math.max(0, Number(row.approvedTotal) - Number(row.settledTotal))),
    }))
  }

  async getSummary() {
    const [totals] = await this.db
      .select({
        totalClaims: sql<number>`count(*)`,
        draft: sql<number>`count(*) FILTER (WHERE ${insuranceClaims.status} = 'draft')`,
        submitted: sql<number>`count(*) FILTER (WHERE ${insuranceClaims.status} IN ('submitted', 'under_review'))`,
        approved: sql<number>`count(*) FILTER (WHERE ${insuranceClaims.status} IN ('approved', 'partially_approved'))`,
        rejected: sql<number>`count(*) FILTER (WHERE ${insuranceClaims.status} = 'rejected')`,
        settled: sql<number>`count(*) FILTER (WHERE ${insuranceClaims.status} = 'settled')`,
        claimedTotal: sql<string>`COALESCE(SUM(${insuranceClaims.claimedAmount}), 0)`,
        approvedTotal: sql<string>`COALESCE(SUM(${insuranceClaims.approvedAmount}), 0)`,
        patientShareTotal: sql<string>`COALESCE(SUM(${insuranceClaims.patientShareAmount}), 0)`,
      })
      .from(insuranceClaims)

    const [settled] = await this.db
      .select({ total: sql<string>`COALESCE(SUM(${insuranceSettlements.amount}), 0)` })
      .from(insuranceSettlements)

    const approvedTotal = round2(Number(totals?.approvedTotal ?? 0))
    const settledTotal = round2(Number(settled?.total ?? 0))

    return {
      totalClaims: Number(totals?.totalClaims ?? 0),
      draft: Number(totals?.draft ?? 0),
      submitted: Number(totals?.submitted ?? 0),
      approved: Number(totals?.approved ?? 0),
      rejected: Number(totals?.rejected ?? 0),
      settled: Number(totals?.settled ?? 0),
      claimedTotal: round2(Number(totals?.claimedTotal ?? 0)),
      approvedTotal,
      settledTotal,
      outstandingTotal: round2(Math.max(0, approvedTotal - settledTotal)),
      patientShareTotal: round2(Number(totals?.patientShareTotal ?? 0)),
    }
  }

  /* ─────────────────────────── Internals ─────────────────────────── */

  private async resolveClaimItems(
    dto: CreateClaimDto,
    plan: { coverageRate: string; copaymentRate: string; deductibleAmount: string; maxCoverageAmount: string | null } | null,
  ) {
    type Resolved = {
      billingRecordId?: string | null
      invoiceItemId?: string | null
      serviceCode?: string | null
      description: string
      serviceDate?: string | null
      amount: number
      claimedAmount: number
      patientShareAmount: number
      deductibleApplied: number
    }

    const resolved: Resolved[] = []

    if (dto.billingRecordIds && dto.billingRecordIds.length > 0) {
      const records = await this.db
        .select()
        .from(billingRecords)
        .where(
          and(
            inArray(billingRecords.id, dto.billingRecordIds),
            eq(billingRecords.patientId, dto.patientId),
          ),
        )

      if (records.length !== dto.billingRecordIds.length) {
        throw new ValidationError('برخی از صورتحساب‌های انتخابی متعلق به این بیمار نیستند')
      }

      for (const record of records) {
        const amount = Number(record.amount)
        const split = calculateCoverageSplit(plan, amount)
        const claimed = record.insuranceClaimAmount !== null
          ? Number(record.insuranceClaimAmount)
          : split.insuranceShare
        const patientShare = record.patientPayAmount !== null
          ? Number(record.patientPayAmount)
          : round2(amount - claimed)

        resolved.push({
          billingRecordId: record.id,
          serviceCode: null,
          description: record.description,
          serviceDate: record.billedDate,
          amount: round2(amount),
          claimedAmount: round2(Math.min(Math.max(claimed, 0), amount)),
          patientShareAmount: round2(Math.max(patientShare, 0)),
          deductibleApplied: split.deductibleApplied,
        })
      }
    }

    for (const item of dto.items ?? []) {
      const amount = round2(item.amount)
      const split = calculateCoverageSplit(plan, amount)
      const claimed = item.claimedAmount ?? split.insuranceShare
      resolved.push({
        billingRecordId: item.billingRecordId ?? null,
        invoiceItemId: item.invoiceItemId ?? null,
        serviceCode: item.serviceCode ?? null,
        description: item.description,
        serviceDate: item.serviceDate ?? null,
        amount,
        claimedAmount: round2(Math.min(Math.max(claimed, 0), amount)),
        patientShareAmount: round2(Math.max(item.patientShareAmount ?? amount - claimed, 0)),
        deductibleApplied: split.deductibleApplied,
      })
    }

    return resolved
  }

  private async nextClaimNumber(): Promise<string> {
    const day = todayString()
    const compact = day.replace(/-/g, '')
    const seq = await this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`insurance-claim:${day}`}))`)
      const [row] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(insuranceClaims)
        .where(gte(insuranceClaims.createdAt, new Date(`${day}T00:00:00`)))
      return Number(row?.count ?? 0) + 1
    })
    return `CLM-${compact}-${String(seq).padStart(4, '0')}`
  }

  private async assertPatient(patientId: string) {
    const [patient] = await this.db
      .select({ id: patients.id, isDeleted: patients.isDeleted })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1)
    if (!patient || patient.isDeleted) throw new NotFoundError('Patient')
    return patient
  }

  private async assertProvider(providerId: string) {
    const [provider] = await this.db
      .select({ id: insuranceProviders.id, isActive: insuranceProviders.isActive })
      .from(insuranceProviders)
      .where(eq(insuranceProviders.id, providerId))
      .limit(1)
    if (!provider) throw new NotFoundError('Insurance provider')
    return provider
  }
}
