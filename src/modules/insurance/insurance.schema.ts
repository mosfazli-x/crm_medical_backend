import { z } from 'zod'

const datePattern = /^\d{4}-\d{2}-\d{2}$/
const dateString = z.string().regex(datePattern, 'Invalid date format (YYYY-MM-DD)')

export const ProviderTypeSchema = z.enum(['basic', 'supplementary', 'other'])
export const PolicyStatusSchema = z.enum(['active', 'expired', 'suspended', 'cancelled'])
export const EligibilitySchema = z.enum(['unknown', 'eligible', 'ineligible'])
export const ClaimStatusSchema = z.enum([
  'draft',
  'submitted',
  'under_review',
  'approved',
  'partially_approved',
  'rejected',
  'settled',
  'cancelled',
])

export const ProviderSchema = z.object({
  name: z.string().min(1).max(200),
  code: z.string().max(50).optional().nullable(),
  type: ProviderTypeSchema.optional(),
  contactName: z.string().max(150).optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().max(200).optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
})

export const PlanSchema = z.object({
  providerId: z.string().uuid('Invalid provider ID'),
  name: z.string().min(1).max(200),
  code: z.string().max(50).optional().nullable(),
  coverageRate: z.number().min(0).max(100).optional(),
  copaymentRate: z.number().min(0).max(100).optional(),
  deductibleAmount: z.number().min(0).optional(),
  maxCoverageAmount: z.number().min(0).optional().nullable(),
  validFrom: dateString.optional().nullable(),
  validTo: dateString.optional().nullable(),
  notes: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
})

export const PolicySchema = z.object({
  patientId: z.string().uuid('Invalid patient ID'),
  providerId: z.string().uuid('Invalid provider ID'),
  planId: z.string().uuid('Invalid plan ID').optional().nullable(),
  policyNumber: z.string().max(80).optional().nullable(),
  membershipNumber: z.string().max(80).optional().nullable(),
  holderName: z.string().max(200).optional().nullable(),
  holderNationalId: z.string().length(10).regex(/^\d{10}$/).optional().nullable().or(z.literal('')),
  relationship: z.enum(['self', 'spouse', 'child', 'parent', 'other']).optional(),
  validFrom: dateString.optional().nullable(),
  validTo: dateString.optional().nullable(),
  status: PolicyStatusSchema.optional(),
  isPrimary: z.boolean().optional(),
  notes: z.string().optional().nullable(),
})

export const EligibilityUpdateSchema = z.object({
  eligibilityStatus: EligibilitySchema,
  eligibilityNotes: z.string().max(2000).optional().nullable(),
})

export const ClaimItemInputSchema = z.object({
  billingRecordId: z.string().uuid().optional().nullable(),
  invoiceItemId: z.string().uuid().optional().nullable(),
  serviceCode: z.string().max(50).optional().nullable(),
  description: z.string().min(1).max(500),
  serviceDate: dateString.optional().nullable(),
  amount: z.number().min(0),
  claimedAmount: z.number().min(0).optional(),
  patientShareAmount: z.number().min(0).optional(),
})

export const CreateClaimSchema = z.object({
  patientId: z.string().uuid('Invalid patient ID'),
  providerId: z.string().uuid('Invalid provider ID'),
  policyId: z.string().uuid('Invalid policy ID').optional().nullable(),
  invoiceId: z.string().uuid('Invalid invoice ID').optional().nullable(),
  serviceDateFrom: dateString.optional().nullable(),
  serviceDateTo: dateString.optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  items: z.array(ClaimItemInputSchema).optional(),
  /** Pull the line items straight from these billing records. */
  billingRecordIds: z.array(z.string().uuid()).optional(),
  /** Apply the policy's coverage split to every line automatically. */
  autoSplit: z.boolean().optional(),
})

export const ClaimItemResponseSchema = z.object({
  id: z.string().uuid(),
  approvedAmount: z.number().min(0).optional(),
  status: z.enum(['pending', 'approved', 'partially_approved', 'rejected']).optional(),
  rejectionReason: z.string().max(2000).optional().nullable(),
})

export const ClaimResponseSchema = z.object({
  status: z.enum(['submitted', 'under_review', 'approved', 'partially_approved', 'rejected', 'cancelled']),
  rejectionReason: z.string().max(2000).optional().nullable(),
  items: z.array(ClaimItemResponseSchema).optional(),
})

export const SettlementSchema = z.object({
  amount: z.number().positive(),
  method: z.enum(['bank_transfer', 'cash', 'cheque', 'other']).optional(),
  reference: z.string().max(120).optional().nullable(),
  receivedAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().max(2000).optional().nullable(),
})

export const ClaimListQuerySchema = z.object({
  status: ClaimStatusSchema.optional(),
  providerId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
})

export const CopaymentQuerySchema = z.object({
  planId: z.string().uuid('Invalid plan ID'),
  amount: z.coerce.number().min(0),
})

export type ProviderDto = z.infer<typeof ProviderSchema>
export type PlanDto = z.infer<typeof PlanSchema>
export type PolicyDto = z.infer<typeof PolicySchema>
export type CreateClaimDto = z.infer<typeof CreateClaimSchema>
export type ClaimResponseDto = z.infer<typeof ClaimResponseSchema>
export type SettlementDto = z.infer<typeof SettlementSchema>
export type ClaimListQueryDto = z.infer<typeof ClaimListQuerySchema>
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>
