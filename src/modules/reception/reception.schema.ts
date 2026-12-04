import { z } from 'zod'

const datePattern = /^\d{4}-\d{2}-\d{2}$/

export const PrioritySchema = z.enum(['normal', 'urgent', 'emergency'])
export const QueueStatusSchema = z.enum([
  'waiting',
  'called',
  'in_consultation',
  'completed',
  'checked_out',
  'no_show',
  'cancelled',
])
export const QueueSourceSchema = z.enum(['walk_in', 'scheduled'])

export const RoomSchema = z.object({
  name: z.string().min(1).max(120),
  location: z.string().max(200).optional().nullable(),
  notes: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
})

export const CheckInSchema = z.object({
  patientId: z.string().uuid('Invalid patient ID'),
  doctorId: z.string().uuid('Invalid doctor ID').optional().nullable(),
  roomId: z.string().uuid('Invalid room ID').optional().nullable(),
  appointmentId: z.string().uuid('Invalid appointment ID').optional().nullable(),
  /** Calendar day of the visit. Defaults to the server's local today. */
  queueDate: z.string().regex(datePattern, 'Invalid date format (YYYY-MM-DD)').optional(),
  priority: PrioritySchema.optional(),
  source: QueueSourceSchema.optional(),
  notes: z.string().max(2000).optional().nullable(),
})

export const QueueListQuerySchema = z.object({
  date: z.string().regex(datePattern, 'Invalid date format (YYYY-MM-DD)').optional(),
  doctorId: z.string().uuid().optional(),
  status: QueueStatusSchema.optional(),
  priority: PrioritySchema.optional(),
  search: z.string().trim().max(120).optional(),
})

export const BoardQuerySchema = z.object({
  date: z.string().regex(datePattern, 'Invalid date format (YYYY-MM-DD)').optional(),
  doctorId: z.string().uuid().optional(),
})

export const UpdatePrioritySchema = z.object({
  priority: PrioritySchema,
})

export const AssignRoomSchema = z.object({
  roomId: z.string().uuid('Invalid room ID').nullable(),
})

export const UpdateNotesSchema = z.object({
  notes: z.string().max(2000).nullable(),
})

export type RoomDto = z.infer<typeof RoomSchema>
export type CheckInDto = z.infer<typeof CheckInSchema>
export type QueueListQueryDto = z.infer<typeof QueueListQuerySchema>
export type BoardQueryDto = z.infer<typeof BoardQuerySchema>
export type QueueStatus = z.infer<typeof QueueStatusSchema>
export type QueuePriority = z.infer<typeof PrioritySchema>
