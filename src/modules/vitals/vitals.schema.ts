import { z } from 'zod'

const datePattern = /^\d{4}-\d{2}-\d{2}$/

export const CreateVitalSignsSchema = z
  .object({
    patientId: z.string().uuid('Invalid patient ID'),
    visitId: z.string().uuid('Invalid visit ID').optional().nullable(),
    recordedAt: z.string().datetime({ offset: true }).optional(),
    bloodPressureSystolic: z.number().int().min(40).max(300).optional().nullable(),
    bloodPressureDiastolic: z.number().int().min(20).max(200).optional().nullable(),
    heartRate: z.number().int().min(20).max(300).optional().nullable(),
    respiratoryRate: z.number().int().min(4).max(80).optional().nullable(),
    temperatureCelsius: z.number().min(30).max(45).optional().nullable(),
    oxygenSaturation: z.number().int().min(50).max(100).optional().nullable(),
    weightKg: z.number().min(0.5).max(500).optional().nullable(),
    heightCm: z.number().min(20).max(300).optional().nullable(),
    painScore: z.number().int().min(0).max(10).optional().nullable(),
    notes: z.string().max(2000).optional().nullable(),
  })
  .refine(
    (data) =>
      [
        data.bloodPressureSystolic,
        data.bloodPressureDiastolic,
        data.heartRate,
        data.respiratoryRate,
        data.temperatureCelsius,
        data.oxygenSaturation,
        data.weightKg,
        data.heightCm,
        data.painScore,
      ].some((value) => value !== undefined && value !== null),
    { message: 'At least one measurement is required' },
  )
  .refine(
    (data) =>
      data.bloodPressureSystolic === undefined ||
      data.bloodPressureSystolic === null ||
      data.bloodPressureDiastolic === undefined ||
      data.bloodPressureDiastolic === null ||
      data.bloodPressureSystolic > data.bloodPressureDiastolic,
    { message: 'Systolic pressure must be greater than diastolic', path: ['bloodPressureSystolic'] },
  )

export const UpdateVitalSignsSchema = z.object({
  visitId: z.string().uuid('Invalid visit ID').optional().nullable(),
  recordedAt: z.string().datetime({ offset: true }).optional(),
  bloodPressureSystolic: z.number().int().min(40).max(300).optional().nullable(),
  bloodPressureDiastolic: z.number().int().min(20).max(200).optional().nullable(),
  heartRate: z.number().int().min(20).max(300).optional().nullable(),
  respiratoryRate: z.number().int().min(4).max(80).optional().nullable(),
  temperatureCelsius: z.number().min(30).max(45).optional().nullable(),
  oxygenSaturation: z.number().int().min(50).max(100).optional().nullable(),
  weightKg: z.number().min(0.5).max(500).optional().nullable(),
  heightCm: z.number().min(20).max(300).optional().nullable(),
  painScore: z.number().int().min(0).max(10).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'At least one field must be provided for update',
})

export const VitalsListQuerySchema = z.object({
  from: z.string().regex(datePattern).optional(),
  to: z.string().regex(datePattern).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
})

export const VitalsTrendQuerySchema = z.object({
  metric: z.enum([
    'bloodPressureSystolic',
    'bloodPressureDiastolic',
    'heartRate',
    'respiratoryRate',
    'temperatureCelsius',
    'oxygenSaturation',
    'weightKg',
    'bmi',
    'painScore',
  ]),
  limit: z.coerce.number().int().min(2).max(200).optional().default(30),
})

export type CreateVitalSignsDto = z.infer<typeof CreateVitalSignsSchema>
export type UpdateVitalSignsDto = z.infer<typeof UpdateVitalSignsSchema>
export type VitalsListQueryDto = z.infer<typeof VitalsListQuerySchema>
export type VitalsTrendQueryDto = z.infer<typeof VitalsTrendQuerySchema>
