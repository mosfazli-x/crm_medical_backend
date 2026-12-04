import { z } from 'zod'

const datePattern = /^\d{4}-\d{2}-\d{2}$/
const dateString = z.string().regex(datePattern, 'Invalid date format (YYYY-MM-DD)')

export const SupplierSchema = z.object({
  name: z.string().min(1).max(255),
  code: z.string().max(50).optional().nullable(),
  contactName: z.string().max(150).optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().max(200).optional().nullable().or(z.literal('')),
  address: z.string().optional().nullable(),
  taxId: z.string().max(50).optional().nullable(),
  paymentTerms: z.string().max(100).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  isActive: z.boolean().optional(),
})

export const PurchaseOrderItemSchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  description: z.string().min(1).max(500),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
  discountAmount: z.number().min(0).optional(),
  taxRate: z.number().min(0).max(100).optional(),
})

export const CreatePurchaseOrderSchema = z.object({
  supplierId: z.string().uuid('Invalid supplier ID'),
  orderDate: dateString.optional(),
  expectedDate: dateString.optional().nullable(),
  discountAmount: z.number().min(0).optional(),
  taxAmount: z.number().min(0).optional(),
  shippingAmount: z.number().min(0).optional(),
  notes: z.string().max(2000).optional().nullable(),
  items: z.array(PurchaseOrderItemSchema).min(1, 'At least one line item is required'),
})

export const UpdatePurchaseOrderSchema = z.object({
  supplierId: z.string().uuid().optional(),
  orderDate: dateString.optional(),
  expectedDate: dateString.nullable().optional(),
  discountAmount: z.number().min(0).optional(),
  taxAmount: z.number().min(0).optional(),
  shippingAmount: z.number().min(0).optional(),
  notes: z.string().max(2000).nullable().optional(),
  items: z.array(PurchaseOrderItemSchema).min(1).optional(),
})

export const PurchaseOrderListQuerySchema = z.object({
  status: z.enum(['draft', 'ordered', 'partially_received', 'received', 'cancelled']).optional(),
  supplierId: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
})

export const GoodsReceiptItemSchema = z.object({
  purchaseOrderItemId: z.string().uuid().optional().nullable(),
  productId: z.string().uuid('Invalid product ID'),
  quantity: z.number().positive(),
  unitCost: z.number().min(0),
  batchNumber: z.string().max(80).optional().nullable(),
  lotNumber: z.string().max(80).optional().nullable(),
  expiryDate: dateString.optional().nullable(),
})

export const CreateGoodsReceiptSchema = z.object({
  purchaseOrderId: z.string().uuid().optional().nullable(),
  supplierId: z.string().uuid('Invalid supplier ID'),
  receivedDate: dateString.optional(),
  supplierInvoiceNumber: z.string().max(80).optional().nullable(),
  supplierInvoiceDate: dateString.optional().nullable(),
  invoiceAmount: z.number().min(0).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  items: z.array(GoodsReceiptItemSchema).min(1, 'At least one received line is required'),
})

export const GoodsReceiptListQuerySchema = z.object({
  supplierId: z.string().uuid().optional(),
  purchaseOrderId: z.string().uuid().optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
})

export const BatchListQuerySchema = z.object({
  productId: z.string().uuid().optional(),
  status: z.enum(['active', 'depleted', 'expired', 'damaged', 'written_off']).optional(),
  /** Only batches expiring within this many days. */
  expiringInDays: z.coerce.number().int().min(0).max(3650).optional(),
  includeEmpty: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
})

export const WriteOffSchema = z.object({
  batchId: z.string().uuid().optional().nullable(),
  productId: z.string().uuid('Invalid product ID'),
  quantity: z.number().positive(),
  reason: z.enum(['expired', 'damaged', 'lost', 'other']),
  writeOffDate: dateString.optional(),
  notes: z.string().max(2000).optional().nullable(),
})

export type SupplierDto = z.infer<typeof SupplierSchema>
export type CreatePurchaseOrderDto = z.infer<typeof CreatePurchaseOrderSchema>
export type UpdatePurchaseOrderDto = z.infer<typeof UpdatePurchaseOrderSchema>
export type PurchaseOrderListQueryDto = z.infer<typeof PurchaseOrderListQuerySchema>
export type CreateGoodsReceiptDto = z.infer<typeof CreateGoodsReceiptSchema>
export type GoodsReceiptListQueryDto = z.infer<typeof GoodsReceiptListQuerySchema>
export type BatchListQueryDto = z.infer<typeof BatchListQuerySchema>
export type WriteOffDto = z.infer<typeof WriteOffSchema>
