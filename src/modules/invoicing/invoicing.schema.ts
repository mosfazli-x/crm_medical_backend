import { z } from 'zod'

const datePattern = /^\d{4}-\d{2}-\d{2}$/
const dateString = z.string().regex(datePattern, 'Invalid date format (YYYY-MM-DD)')

export const InvoiceStatusSchema = z.enum(['draft', 'issued', 'partially_paid', 'paid', 'void'])
export const PaymentMethodSchema = z.enum(['cash', 'card', 'bank_transfer', 'online', 'insurance', 'other'])

export const InvoiceItemInputSchema = z.object({
  billingRecordId: z.string().uuid().optional().nullable(),
  procedureCodeId: z.string().uuid().optional().nullable(),
  description: z.string().min(1).max(500),
  quantity: z.number().positive().optional(),
  unitPrice: z.number().min(0),
  discountAmount: z.number().min(0).optional(),
  /** Overrides the invoice-level rate for this line. */
  taxRate: z.number().min(0).max(100).optional().nullable(),
})

export const CreateInvoiceSchema = z.object({
  patientId: z.string().uuid('Invalid patient ID'),
  visitId: z.string().uuid('Invalid visit ID').optional().nullable(),
  policyId: z.string().uuid('Invalid policy ID').optional().nullable(),
  issueDate: dateString.optional(),
  dueDate: dateString.optional().nullable(),
  discountPercent: z.number().min(0).max(100).optional(),
  discountAmount: z.number().min(0).optional(),
  taxRate: z.number().min(0).max(100).optional(),
  notes: z.string().max(2000).optional().nullable(),
  /** Start as an issued invoice instead of a draft. */
  issue: z.boolean().optional(),
  items: z.array(InvoiceItemInputSchema).min(1, 'At least one line item is required'),
})

export const CreateInvoiceFromBillingSchema = z.object({
  patientId: z.string().uuid('Invalid patient ID'),
  billingRecordIds: z.array(z.string().uuid()).min(1, 'Select at least one billing record'),
  policyId: z.string().uuid().optional().nullable(),
  issueDate: dateString.optional(),
  dueDate: dateString.optional().nullable(),
  discountPercent: z.number().min(0).max(100).optional(),
  discountAmount: z.number().min(0).optional(),
  taxRate: z.number().min(0).max(100).optional(),
  notes: z.string().max(2000).optional().nullable(),
  issue: z.boolean().optional(),
})

export const UpdateInvoiceSchema = z.object({
  visitId: z.string().uuid().nullable().optional(),
  policyId: z.string().uuid().nullable().optional(),
  issueDate: dateString.optional(),
  dueDate: dateString.nullable().optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  discountAmount: z.number().min(0).optional(),
  taxRate: z.number().min(0).max(100).optional(),
  notes: z.string().max(2000).nullable().optional(),
  items: z.array(InvoiceItemInputSchema).min(1).optional(),
})

export const InvoiceListQuerySchema = z.object({
  status: InvoiceStatusSchema.optional(),
  patientId: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  search: z.string().trim().max(120).optional(),
  /** Only invoices that still owe the patient money. */
  outstanding: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
})

export const VoidInvoiceSchema = z.object({
  reason: z.string().min(1).max(2000),
})

export const AddPaymentSchema = z.object({
  amount: z.number().positive(),
  method: PaymentMethodSchema.optional(),
  reference: z.string().max(120).optional().nullable(),
  paidAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().max(2000).optional().nullable(),
  cashbookEntryId: z.string().uuid().optional().nullable(),
})

export const CreateCreditNoteSchema = z.object({
  amount: z.number().positive(),
  reason: z.string().min(1).max(2000),
})

export const CreateRefundSchema = z.object({
  invoiceId: z.string().uuid().optional().nullable(),
  patientId: z.string().uuid('Invalid patient ID'),
  amount: z.number().positive(),
  method: PaymentMethodSchema.optional(),
  reason: z.string().min(1).max(2000),
  reference: z.string().max(120).optional().nullable(),
  refundedAt: z.string().datetime({ offset: true }).optional(),
})

export type CreateInvoiceDto = z.infer<typeof CreateInvoiceSchema>
export type CreateInvoiceFromBillingDto = z.infer<typeof CreateInvoiceFromBillingSchema>
export type UpdateInvoiceDto = z.infer<typeof UpdateInvoiceSchema>
export type InvoiceListQueryDto = z.infer<typeof InvoiceListQuerySchema>
export type AddPaymentDto = z.infer<typeof AddPaymentSchema>
export type CreateCreditNoteDto = z.infer<typeof CreateCreditNoteSchema>
export type CreateRefundDto = z.infer<typeof CreateRefundSchema>
