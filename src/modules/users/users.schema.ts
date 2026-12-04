import { z } from 'zod'
import { isPermission, type PermissionOverrides } from '../../shared/permissions'

export const ApprovePatientSchema = z.object({
  firstName: z.string().min(2, 'First name must be at least 2 characters'),
  lastName: z.string().min(2, 'Last name must be at least 2 characters'),
  nationalId: z.string().length(10, 'National ID must be exactly 10 digits'),
  insuranceCode: z.string().optional().nullable(),
  insuranceType: z.enum(['social_security', 'health', 'armed_forces', 'relief_committee', 'iran', 'supplementary', 'other']).optional().nullable(),
  birthDate: z.string().nullable().optional(),
  address: z.string().optional().nullable(),
  maritalStatus: z.string().optional().nullable(),
})

export type ApprovePatientDto = z.infer<typeof ApprovePatientSchema>

export const UpdateNotificationPrefsSchema = z.object({
  smsEnabled: z.boolean().optional(),
  telegramEnabled: z.boolean().optional(),
}).refine((data) => data.smsEnabled !== undefined || data.telegramEnabled !== undefined, {
  message: 'At least one of smsEnabled or telegramEnabled must be provided',
})

export type UpdateNotificationPrefsDto = z.infer<typeof UpdateNotificationPrefsSchema>

export const CreateStaffUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(200),
  phone: z.string().regex(/^09\d{9}$/, 'Phone must be a valid Iranian mobile number'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['doctor', 'lab', 'pharmacy', 'receptionist']),
  organizationName: z.string().trim().min(1).max(200).optional(),
}).refine(
  (data) => !['lab', 'pharmacy'].includes(data.role) || !!data.organizationName,
  { message: 'Organization name is required for laboratory and pharmacy users', path: ['organizationName'] },
).refine(
  (data) => ['lab', 'pharmacy'].includes(data.role) || !data.organizationName,
  { message: 'Organization name is only valid for laboratory and pharmacy users', path: ['organizationName'] },
)

export type CreateStaffUserDto = z.infer<typeof CreateStaffUserSchema>

export const UpdateUserPermissionsSchema = z.object({
  overrides: z.record(z.string(), z.boolean()),
}).superRefine((data, ctx) => {
  for (const key of Object.keys(data.overrides)) {
    if (!isPermission(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unknown permission: ${key}`,
        path: ['overrides', key],
      })
    }
  }
})

export type UpdateUserPermissionsDto = z.infer<typeof UpdateUserPermissionsSchema>

export const ListUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  q: z.string().max(100).optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  role: z.enum(['admin_doctor', 'doctor', 'lab', 'pharmacy', 'patient', 'clinic_staff', 'receptionist']).optional(),
})

export type ListUsersDto = z.infer<typeof ListUsersQuerySchema>

/** Normalises a validated override map to the typed permission shape. */
export function toPermissionOverrides(input: Record<string, boolean>): PermissionOverrides {
  const overrides: PermissionOverrides = {}
  for (const [key, value] of Object.entries(input)) {
    if (isPermission(key)) overrides[key] = value
  }
  return overrides
}
