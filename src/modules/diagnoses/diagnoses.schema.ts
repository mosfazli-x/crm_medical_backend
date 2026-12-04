import { z } from 'zod'

const datePattern = /^\d{4}-\d{2}-\d{2}$/

export const DiagnosisTypeSchema = z.enum(['preliminary', 'final', 'secondary'])
export const CertaintySchema = z.enum(['provisional', 'confirmed', 'ruled_out'])
export const PlanStatusSchema = z.enum(['active', 'completed', 'cancelled'])

export const CreateDiagnosisSchema = z
  .object({
    patientId: z.string().uuid('Invalid patient ID'),
    visitId: z.string().uuid('Invalid visit ID').optional().nullable(),
    icdCode: z.string().max(10).optional().nullable(),
    description: z.string().max(500).optional().nullable(),
    diagnosisType: DiagnosisTypeSchema.optional(),
    certainty: CertaintySchema.optional(),
    diagnosedAt: z.string().datetime({ offset: true }).optional(),
    notes: z.string().max(4000).optional().nullable(),
  })
  .refine((data) => Boolean(data.icdCode) || Boolean(data.description?.trim()), {
    message: 'Either an ICD-10 code or a free-text description is required',
    path: ['description'],
  })

export const UpdateDiagnosisSchema = z.object({
  visitId: z.string().uuid().nullable().optional(),
  icdCode: z.string().max(10).nullable().optional(),
  description: z.string().max(500).nullable().optional(),
  diagnosisType: DiagnosisTypeSchema.optional(),
  certainty: CertaintySchema.optional(),
  diagnosedAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().max(4000).nullable().optional(),
})

export const DiagnosisListQuerySchema = z.object({
  diagnosisType: DiagnosisTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
})

export const IcdSearchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
})

const PlanMedicationSchema = z.object({
  name: z.string().min(1).max(255),
  dosage: z.string().max(100).optional(),
  frequency: z.string().max(100).optional(),
  duration: z.string().max(100).optional(),
})

export const CreateTreatmentPlanSchema = z.object({
  patientId: z.string().uuid('Invalid patient ID'),
  visitId: z.string().uuid('Invalid visit ID').optional().nullable(),
  diagnosisId: z.string().uuid('Invalid diagnosis ID').optional().nullable(),
  title: z.string().min(1).max(300),
  goals: z.string().max(4000).optional().nullable(),
  interventions: z.string().max(4000).optional().nullable(),
  medications: z.array(PlanMedicationSchema).optional(),
  followUpDate: z.string().regex(datePattern).optional().nullable(),
  notes: z.string().max(4000).optional().nullable(),
})

export const UpdateTreatmentPlanSchema = z.object({
  visitId: z.string().uuid().nullable().optional(),
  diagnosisId: z.string().uuid().nullable().optional(),
  title: z.string().min(1).max(300).optional(),
  goals: z.string().max(4000).nullable().optional(),
  interventions: z.string().max(4000).nullable().optional(),
  medications: z.array(PlanMedicationSchema).optional(),
  followUpDate: z.string().regex(datePattern).nullable().optional(),
  status: PlanStatusSchema.optional(),
  progressNotes: z.string().max(4000).nullable().optional(),
})

export const PlanListQuerySchema = z.object({
  status: PlanStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
})

export type CreateDiagnosisDto = z.infer<typeof CreateDiagnosisSchema>
export type UpdateDiagnosisDto = z.infer<typeof UpdateDiagnosisSchema>
export type DiagnosisListQueryDto = z.infer<typeof DiagnosisListQuerySchema>
export type IcdSearchQueryDto = z.infer<typeof IcdSearchQuerySchema>
export type CreateTreatmentPlanDto = z.infer<typeof CreateTreatmentPlanSchema>
export type UpdateTreatmentPlanDto = z.infer<typeof UpdateTreatmentPlanSchema>
export type PlanListQueryDto = z.infer<typeof PlanListQuerySchema>
