import type { DB } from '../../db/client'
import {
  goodsReceiptItems,
  goodsReceipts,
  productBatches,
  products,
  purchaseOrderItems,
  purchaseOrders,
  stockMovements,
  stockWriteOffs,
  suppliers,
  users,
} from '../../db/schema'
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, lte, or, sql } from 'drizzle-orm'
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors'
import type {
  BatchListQueryDto,
  CreateGoodsReceiptDto,
  CreatePurchaseOrderDto,
  GoodsReceiptListQueryDto,
  PurchaseOrderListQueryDto,
  SupplierDto,
  UpdatePurchaseOrderDto,
  WriteOffDto,
} from './procurement.schema'

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

function localDateString(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

interface LineTotals {
  gross: number
  discount: number
  tax: number
  total: number
}

function computeLine(quantity: number, unitCost: number, discountAmount = 0, taxRate = 0): LineTotals {
  const gross = round2(quantity * unitCost)
  const discount = round2(Math.min(Math.max(discountAmount, 0), gross))
  const net = round2(gross - discount)
  const tax = round2((net * Math.max(0, taxRate)) / 100)
  return { gross, discount, tax, total: round2(net + tax) }
}

export class ProcurementService {
  constructor(private db: DB) {}

  /* ───────────────────────────── Suppliers ───────────────────────────── */

  async listSuppliers(includeInactive = false, search?: string) {
    const conditions: any[] = []
    if (!includeInactive) conditions.push(eq(suppliers.isActive, true))
    if (search) {
      const pattern = `%${search}%`
      conditions.push(
        or(
          ilike(suppliers.name, pattern),
          ilike(suppliers.code, pattern),
          ilike(suppliers.contactName, pattern),
          ilike(suppliers.phone, pattern),
        )!,
      )
    }

    const statement = this.db
      .select({
        id: suppliers.id,
        name: suppliers.name,
        code: suppliers.code,
        contactName: suppliers.contactName,
        phone: suppliers.phone,
        email: suppliers.email,
        address: suppliers.address,
        taxId: suppliers.taxId,
        paymentTerms: suppliers.paymentTerms,
        notes: suppliers.notes,
        isActive: suppliers.isActive,
        createdAt: suppliers.createdAt,
        orderCount: sql<number>`(SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = ${suppliers.id})`,
        outstandingOrders: sql<number>`(SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = ${suppliers.id} AND po.status IN ('ordered', 'partially_received'))`,
      })
      .from(suppliers)
      .orderBy(asc(suppliers.name))

    if (conditions.length > 0) return statement.where(and(...conditions))
    return statement
  }

  async createSupplier(dto: SupplierDto) {
    const [supplier] = await this.db
      .insert(suppliers)
      .values({
        name: dto.name.trim(),
        code: dto.code || null,
        contactName: dto.contactName || null,
        phone: dto.phone || null,
        email: dto.email || null,
        address: dto.address || null,
        taxId: dto.taxId || null,
        paymentTerms: dto.paymentTerms || null,
        notes: dto.notes || null,
        isActive: dto.isActive ?? true,
      })
      .returning()
    return supplier
  }

  async updateSupplier(id: string, dto: Partial<SupplierDto>) {
    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (dto.name !== undefined) updates.name = dto.name.trim()
    if (dto.code !== undefined) updates.code = dto.code
    if (dto.contactName !== undefined) updates.contactName = dto.contactName
    if (dto.phone !== undefined) updates.phone = dto.phone
    if (dto.email !== undefined) updates.email = dto.email
    if (dto.address !== undefined) updates.address = dto.address
    if (dto.taxId !== undefined) updates.taxId = dto.taxId
    if (dto.paymentTerms !== undefined) updates.paymentTerms = dto.paymentTerms
    if (dto.notes !== undefined) updates.notes = dto.notes
    if (dto.isActive !== undefined) updates.isActive = dto.isActive

    const [supplier] = await this.db
      .update(suppliers)
      .set(updates)
      .where(eq(suppliers.id, id))
      .returning()
    if (!supplier) throw new NotFoundError('Supplier')
    return supplier
  }

  async deactivateSupplier(id: string) {
    return this.updateSupplier(id, { isActive: false })
  }

  /* ───────────────────────────── Purchase orders ───────────────────────────── */

  async listPurchaseOrders(query: PurchaseOrderListQueryDto) {
    const conditions: any[] = []
    if (query.status) conditions.push(eq(purchaseOrders.status, query.status))
    if (query.supplierId) conditions.push(eq(purchaseOrders.supplierId, query.supplierId))
    if (query.from) conditions.push(gte(purchaseOrders.orderDate, query.from))
    if (query.to) conditions.push(lte(purchaseOrders.orderDate, query.to))
    if (query.search) {
      const pattern = `%${query.search}%`
      conditions.push(or(ilike(purchaseOrders.orderNumber, pattern), ilike(suppliers.name, pattern))!)
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined
    const offset = (query.page - 1) * query.limit

    const rows = await this.db
      .select({
        id: purchaseOrders.id,
        orderNumber: purchaseOrders.orderNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        status: purchaseOrders.status,
        orderDate: purchaseOrders.orderDate,
        expectedDate: purchaseOrders.expectedDate,
        subtotal: purchaseOrders.subtotal,
        discountAmount: purchaseOrders.discountAmount,
        taxAmount: purchaseOrders.taxAmount,
        shippingAmount: purchaseOrders.shippingAmount,
        totalAmount: purchaseOrders.totalAmount,
        notes: purchaseOrders.notes,
        approvedAt: purchaseOrders.approvedAt,
        createdAt: purchaseOrders.createdAt,
        itemCount: sql<number>`(SELECT COUNT(*) FROM purchase_order_items poi WHERE poi.purchase_order_id = ${purchaseOrders.id})`,
      })
      .from(purchaseOrders)
      .leftJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(where)
      .orderBy(desc(purchaseOrders.orderDate), desc(purchaseOrders.createdAt))
      .limit(query.limit)
      .offset(offset)

    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(purchaseOrders)
      .leftJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(where)

    const total = Number(countRow?.total ?? 0)

    return {
      data: rows,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasMore: offset + rows.length < total,
    }
  }

  async getPurchaseOrder(id: string) {
    const [order] = await this.db
      .select({
        id: purchaseOrders.id,
        orderNumber: purchaseOrders.orderNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        supplierPhone: suppliers.phone,
        status: purchaseOrders.status,
        orderDate: purchaseOrders.orderDate,
        expectedDate: purchaseOrders.expectedDate,
        subtotal: purchaseOrders.subtotal,
        discountAmount: purchaseOrders.discountAmount,
        taxAmount: purchaseOrders.taxAmount,
        shippingAmount: purchaseOrders.shippingAmount,
        totalAmount: purchaseOrders.totalAmount,
        notes: purchaseOrders.notes,
        approvedAt: purchaseOrders.approvedAt,
        createdAt: purchaseOrders.createdAt,
        createdByName: users.fullName,
      })
      .from(purchaseOrders)
      .leftJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .leftJoin(users, eq(purchaseOrders.createdById, users.id))
      .where(eq(purchaseOrders.id, id))
      .limit(1)

    if (!order) throw new NotFoundError('Purchase order')

    const items = await this.db
      .select({
        id: purchaseOrderItems.id,
        productId: purchaseOrderItems.productId,
        productName: products.name,
        productUnit: products.unit,
        description: purchaseOrderItems.description,
        quantity: purchaseOrderItems.quantity,
        unitCost: purchaseOrderItems.unitCost,
        discountAmount: purchaseOrderItems.discountAmount,
        taxRate: purchaseOrderItems.taxRate,
        lineTotal: purchaseOrderItems.lineTotal,
        receivedQuantity: purchaseOrderItems.receivedQuantity,
      })
      .from(purchaseOrderItems)
      .leftJoin(products, eq(purchaseOrderItems.productId, products.id))
      .where(eq(purchaseOrderItems.purchaseOrderId, id))
      .orderBy(asc(purchaseOrderItems.createdAt))

    const receipts = await this.db
      .select({
        id: goodsReceipts.id,
        receiptNumber: goodsReceipts.receiptNumber,
        receivedDate: goodsReceipts.receivedDate,
        totalAmount: goodsReceipts.totalAmount,
        supplierInvoiceNumber: goodsReceipts.supplierInvoiceNumber,
      })
      .from(goodsReceipts)
      .where(eq(goodsReceipts.purchaseOrderId, id))
      .orderBy(desc(goodsReceipts.receivedDate))

    return { ...order, items, receipts }
  }

  async createPurchaseOrder(dto: CreatePurchaseOrderDto, userId?: string) {
    await this.assertSupplier(dto.supplierId)

    const lines = await this.buildLines(dto.items)
    const totals = this.summarise(
      lines,
      dto.discountAmount ?? 0,
      dto.taxAmount ?? 0,
      dto.shippingAmount ?? 0,
    )

    const orderNumber = await this.nextNumber('PO', purchaseOrders, purchaseOrders.orderDate)

    return this.db.transaction(async (tx) => {
      const [order] = await tx
        .insert(purchaseOrders)
        .values({
          orderNumber,
          supplierId: dto.supplierId,
          status: 'draft',
          orderDate: dto.orderDate || localDateString(),
          expectedDate: dto.expectedDate || null,
          subtotal: String(totals.subtotal),
          discountAmount: String(round2(dto.discountAmount ?? 0)),
          taxAmount: String(totals.tax),
          shippingAmount: String(round2(dto.shippingAmount ?? 0)),
          totalAmount: String(totals.total),
          notes: dto.notes || null,
          createdById: userId ?? null,
        })
        .returning()

      const insertedItems = await tx
        .insert(purchaseOrderItems)
        .values(
          lines.map((line) => ({
            purchaseOrderId: order.id,
            productId: line.productId,
            description: line.description,
            quantity: String(round3(line.quantity)),
            unitCost: String(round2(line.unitCost)),
            discountAmount: String(round2(line.discountAmount)),
            taxRate: String(round2(line.taxRate)),
            lineTotal: String(line.totals.total),
          })),
        )
        .returning()

      return { ...order, items: insertedItems }
    })
  }

  async updatePurchaseOrder(id: string, dto: UpdatePurchaseOrderDto) {
    const existing = await this.getPurchaseOrder(id)
    if (existing.status === 'received' || existing.status === 'cancelled') {
      throw new ValidationError('سفارش تحویل‌شده یا لغوشده قابل ویرایش نیست')
    }
    if (dto.supplierId) await this.assertSupplier(dto.supplierId)

    return this.db.transaction(async (tx) => {
      const updates: Record<string, unknown> = { updatedAt: new Date() }
      if (dto.supplierId !== undefined) updates.supplierId = dto.supplierId
      if (dto.orderDate !== undefined) updates.orderDate = dto.orderDate
      if (dto.expectedDate !== undefined) updates.expectedDate = dto.expectedDate
      if (dto.notes !== undefined) updates.notes = dto.notes

      if (dto.items) {
        const lines = await this.buildLines(dto.items)
        const totals = this.summarise(
          lines,
          dto.discountAmount ?? Number(existing.discountAmount),
          dto.taxAmount ?? Number(existing.taxAmount),
          dto.shippingAmount ?? Number(existing.shippingAmount),
        )

        // Receipts already booked against this order must not be orphaned.
        if (existing.receipts.length > 0) {
          throw new ValidationError('پس از ثبت رسید، اقلام سفارش قابل تغییر نیست')
        }

        await tx.delete(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, id))
        await tx.insert(purchaseOrderItems).values(
          lines.map((line) => ({
            purchaseOrderId: id,
            productId: line.productId,
            description: line.description,
            quantity: String(round3(line.quantity)),
            unitCost: String(round2(line.unitCost)),
            discountAmount: String(round2(line.discountAmount)),
            taxRate: String(round2(line.taxRate)),
            lineTotal: String(line.totals.total),
          })),
        )

        updates.subtotal = String(totals.subtotal)
        updates.taxAmount = String(totals.tax)
        updates.totalAmount = String(totals.total)
      }

      if (dto.discountAmount !== undefined) updates.discountAmount = String(round2(dto.discountAmount))
      if (dto.shippingAmount !== undefined) updates.shippingAmount = String(round2(dto.shippingAmount))

      const [order] = await tx
        .update(purchaseOrders)
        .set(updates)
        .where(eq(purchaseOrders.id, id))
        .returning()

      return order
    })
  }

  async approvePurchaseOrder(id: string, userId?: string) {
    const order = await this.getPurchaseOrder(id)
    if (order.status !== 'draft') {
      throw new ValidationError('فقط سفارش پیش‌نویس قابل تأیید است')
    }
    const [updated] = await this.db
      .update(purchaseOrders)
      .set({ status: 'ordered', approvedById: userId ?? null, approvedAt: new Date(), updatedAt: new Date() })
      .where(eq(purchaseOrders.id, id))
      .returning()
    return updated
  }

  async cancelPurchaseOrder(id: string) {
    const order = await this.getPurchaseOrder(id)
    if (order.status === 'received') {
      throw new ValidationError('سفارش تحویل‌شده قابل لغو نیست')
    }
    const [updated] = await this.db
      .update(purchaseOrders)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(purchaseOrders.id, id))
      .returning()
    return updated
  }

  /* ───────────────────────────── Goods receipts ───────────────────────────── */

  async listGoodsReceipts(query: GoodsReceiptListQueryDto) {
    const conditions: any[] = []
    if (query.supplierId) conditions.push(eq(goodsReceipts.supplierId, query.supplierId))
    if (query.purchaseOrderId) conditions.push(eq(goodsReceipts.purchaseOrderId, query.purchaseOrderId))
    if (query.from) conditions.push(gte(goodsReceipts.receivedDate, query.from))
    if (query.to) conditions.push(lte(goodsReceipts.receivedDate, query.to))

    const where = conditions.length > 0 ? and(...conditions) : undefined
    const offset = (query.page - 1) * query.limit

    const rows = await this.db
      .select({
        id: goodsReceipts.id,
        receiptNumber: goodsReceipts.receiptNumber,
        purchaseOrderId: goodsReceipts.purchaseOrderId,
        orderNumber: purchaseOrders.orderNumber,
        supplierId: goodsReceipts.supplierId,
        supplierName: suppliers.name,
        receivedDate: goodsReceipts.receivedDate,
        supplierInvoiceNumber: goodsReceipts.supplierInvoiceNumber,
        supplierInvoiceDate: goodsReceipts.supplierInvoiceDate,
        invoiceAmount: goodsReceipts.invoiceAmount,
        totalAmount: goodsReceipts.totalAmount,
        notes: goodsReceipts.notes,
        receivedByName: users.fullName,
        itemCount: sql<number>`(SELECT COUNT(*) FROM goods_receipt_items gri WHERE gri.receipt_id = ${goodsReceipts.id})`,
      })
      .from(goodsReceipts)
      .leftJoin(suppliers, eq(goodsReceipts.supplierId, suppliers.id))
      .leftJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
      .leftJoin(users, eq(goodsReceipts.receivedById, users.id))
      .where(where)
      .orderBy(desc(goodsReceipts.receivedDate), desc(goodsReceipts.createdAt))
      .limit(query.limit)
      .offset(offset)

    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(goodsReceipts)
      .where(where)

    const total = Number(countRow?.total ?? 0)

    return {
      data: rows,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasMore: offset + rows.length < total,
    }
  }

  async getGoodsReceipt(id: string) {
    const [receipt] = await this.db
      .select({
        id: goodsReceipts.id,
        receiptNumber: goodsReceipts.receiptNumber,
        purchaseOrderId: goodsReceipts.purchaseOrderId,
        orderNumber: purchaseOrders.orderNumber,
        supplierId: goodsReceipts.supplierId,
        supplierName: suppliers.name,
        receivedDate: goodsReceipts.receivedDate,
        supplierInvoiceNumber: goodsReceipts.supplierInvoiceNumber,
        supplierInvoiceDate: goodsReceipts.supplierInvoiceDate,
        invoiceAmount: goodsReceipts.invoiceAmount,
        totalAmount: goodsReceipts.totalAmount,
        notes: goodsReceipts.notes,
        receivedByName: users.fullName,
        createdAt: goodsReceipts.createdAt,
      })
      .from(goodsReceipts)
      .leftJoin(suppliers, eq(goodsReceipts.supplierId, suppliers.id))
      .leftJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
      .leftJoin(users, eq(goodsReceipts.receivedById, users.id))
      .where(eq(goodsReceipts.id, id))
      .limit(1)

    if (!receipt) throw new NotFoundError('Goods receipt')

    const items = await this.db
      .select({
        id: goodsReceiptItems.id,
        productId: goodsReceiptItems.productId,
        productName: products.name,
        quantity: goodsReceiptItems.quantity,
        unitCost: goodsReceiptItems.unitCost,
        batchNumber: goodsReceiptItems.batchNumber,
        lotNumber: goodsReceiptItems.lotNumber,
        expiryDate: goodsReceiptItems.expiryDate,
      })
      .from(goodsReceiptItems)
      .leftJoin(products, eq(goodsReceiptItems.productId, products.id))
      .where(eq(goodsReceiptItems.receiptId, id))
      .orderBy(asc(goodsReceiptItems.createdAt))

    const batches = await this.db
      .select()
      .from(productBatches)
      .where(
        inArray(
          productBatches.goodsReceiptItemId,
          items.map((item) => item.id).length > 0 ? items.map((item) => item.id) : ['00000000-0000-0000-0000-000000000000'],
        ),
      )

    return { ...receipt, items, batches }
  }

  /**
   * Books a delivery: creates the receipt, one batch per line, the matching
   * inbound stock movement, raises product stock and advances the linked
   * purchase order to `partially_received` / `received`.
   */
  async createGoodsReceipt(dto: CreateGoodsReceiptDto, userId?: string) {
    await this.assertSupplier(dto.supplierId)

    let order: Awaited<ReturnType<ProcurementService['getPurchaseOrder']>> | null = null
    if (dto.purchaseOrderId) {
      order = await this.getPurchaseOrder(dto.purchaseOrderId)
      if (order.supplierId !== dto.supplierId) {
        throw new ValidationError('سفارش خرید به این تأمین‌کننده تعلق ندارد')
      }
      if (order.status === 'cancelled') {
        throw new ValidationError('سفارش لغوشده قابل تحویل نیست')
      }
    }

    const productIds = [...new Set(dto.items.map((item) => item.productId))]
    const productRows = await this.db
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(inArray(products.id, productIds))

    const productMap = new Map(productRows.map((row) => [row.id, row]))
    for (const productId of productIds) {
      if (!productMap.has(productId)) throw new NotFoundError('Product')
    }

    if (order) {
      const orderItemIds = new Set(order.items.map((item) => item.id))
      for (const item of dto.items) {
        if (item.purchaseOrderItemId && !orderItemIds.has(item.purchaseOrderItemId)) {
          throw new ValidationError('قلم سفارش خرید یافت نشد')
        }
      }
    }

    const receiptNumber = await this.nextNumber('GR', goodsReceipts, goodsReceipts.receivedDate)
    const receivedDate = dto.receivedDate || localDateString()

    const totalAmount = round2(
      dto.items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0),
    )

    return this.db.transaction(async (tx) => {
      const [receipt] = await tx
        .insert(goodsReceipts)
        .values({
          receiptNumber,
          purchaseOrderId: dto.purchaseOrderId || null,
          supplierId: dto.supplierId,
          receivedDate,
          supplierInvoiceNumber: dto.supplierInvoiceNumber || null,
          supplierInvoiceDate: dto.supplierInvoiceDate || null,
          invoiceAmount:
            dto.invoiceAmount === undefined || dto.invoiceAmount === null
              ? null
              : String(round2(dto.invoiceAmount)),
          totalAmount: String(totalAmount),
          notes: dto.notes || null,
          receivedById: userId ?? null,
        })
        .returning()

      for (const item of dto.items) {
        const [receiptItem] = await tx
          .insert(goodsReceiptItems)
          .values({
            receiptId: receipt.id,
            purchaseOrderItemId: item.purchaseOrderItemId || null,
            productId: item.productId,
            quantity: String(round3(item.quantity)),
            unitCost: String(round2(item.unitCost)),
            batchNumber: item.batchNumber || null,
            lotNumber: item.lotNumber || null,
            expiryDate: item.expiryDate || null,
          })
          .returning()

        const [batch] = await tx
          .insert(productBatches)
          .values({
            productId: item.productId,
            batchNumber: item.batchNumber || null,
            lotNumber: item.lotNumber || null,
            expiryDate: item.expiryDate || null,
            quantityReceived: String(round3(item.quantity)),
            quantityRemaining: String(round3(item.quantity)),
            unitCost: String(round2(item.unitCost)),
            supplierId: dto.supplierId,
            goodsReceiptItemId: receiptItem.id,
            status: 'active',
          })
          .returning({ id: productBatches.id })

        await tx.insert(stockMovements).values({
          productId: item.productId,
          movementType: 'in',
          quantity: String(round3(item.quantity)),
          unitPrice: String(round2(item.unitCost)),
          totalPrice: String(round2(item.quantity * item.unitCost)),
          reference: receiptNumber,
          referenceType: 'goods_receipt',
          description: `رسید کالا ${receiptNumber}`,
          batchId: batch?.id ?? null,
          expiryDate: item.expiryDate || null,
          performedById: userId ?? null,
        })

        await tx
          .update(products)
          .set({
            currentStock: sql`CAST(${products.currentStock} AS DECIMAL) + ${round3(item.quantity)}`,
            purchasePrice: String(round2(item.unitCost)),
            updatedAt: new Date(),
          })
          .where(eq(products.id, item.productId))

        if (item.purchaseOrderItemId) {
          await tx
            .update(purchaseOrderItems)
            .set({
              receivedQuantity: sql`CAST(${purchaseOrderItems.receivedQuantity} AS DECIMAL) + ${round3(item.quantity)}`,
            })
            .where(eq(purchaseOrderItems.id, item.purchaseOrderItemId))
        }
      }

      if (order) {
        await this.refreshOrderStatus(tx, order.id)
      }

      return { ...receipt, items: dto.items.length, totalAmount }
    })
  }

  /* ───────────────────────────── Batches & expiry ───────────────────────────── */

  async listBatches(query: BatchListQueryDto) {
    const conditions: any[] = []

    if (query.productId) conditions.push(eq(productBatches.productId, query.productId))
    if (query.status) conditions.push(eq(productBatches.status, query.status))
    if (query.includeEmpty !== 'true') {
      conditions.push(sql`CAST(${productBatches.quantityRemaining} AS DECIMAL) > 0`)
    }
    if (query.expiringInDays !== undefined) {
      const limitDate = new Date()
      limitDate.setDate(limitDate.getDate() + query.expiringInDays)
      conditions.push(isNotNull(productBatches.expiryDate))
      conditions.push(lte(productBatches.expiryDate, localDateString(limitDate)))
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined
    const offset = (query.page - 1) * query.limit
    const today = localDateString()

    const rows = await this.db
      .select({
        id: productBatches.id,
        productId: productBatches.productId,
        productName: products.name,
        productUnit: products.unit,
        batchNumber: productBatches.batchNumber,
        lotNumber: productBatches.lotNumber,
        expiryDate: productBatches.expiryDate,
        quantityReceived: productBatches.quantityReceived,
        quantityRemaining: productBatches.quantityRemaining,
        unitCost: productBatches.unitCost,
        supplierId: productBatches.supplierId,
        supplierName: suppliers.name,
        receivedAt: productBatches.receivedAt,
        status: productBatches.status,
        daysToExpiry: sql<number | null>`CASE WHEN ${productBatches.expiryDate} IS NULL THEN NULL ELSE (${productBatches.expiryDate} - ${today}::date) END`,
      })
      .from(productBatches)
      .leftJoin(products, eq(productBatches.productId, products.id))
      .leftJoin(suppliers, eq(productBatches.supplierId, suppliers.id))
      .where(where)
      .orderBy(sql`${productBatches.expiryDate} ASC NULLS LAST`, asc(products.name))
      .limit(query.limit)
      .offset(offset)

    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(productBatches)
      .where(where)

    const total = Number(countRow?.total ?? 0)

    return {
      data: rows,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasMore: offset + rows.length < total,
    }
  }

  /** Batches already past their expiry date that still hold stock. */
  async getExpiredBatches() {
    const today = localDateString()
    return this.db
      .select({
        id: productBatches.id,
        productId: productBatches.productId,
        productName: products.name,
        batchNumber: productBatches.batchNumber,
        lotNumber: productBatches.lotNumber,
        expiryDate: productBatches.expiryDate,
        quantityRemaining: productBatches.quantityRemaining,
        status: productBatches.status,
      })
      .from(productBatches)
      .leftJoin(products, eq(productBatches.productId, products.id))
      .where(
        and(
          isNotNull(productBatches.expiryDate),
          sql`${productBatches.expiryDate} < ${today}::date`,
          sql`CAST(${productBatches.quantityRemaining} AS DECIMAL) > 0`,
          inArray(productBatches.status, ['active', 'expired']),
        ),
      )
      .orderBy(asc(productBatches.expiryDate))
  }

  /** Flags every past-expiry batch as `expired` so the dashboard is truthful. */
  async syncExpiryStatus() {
    const today = localDateString()
    const rows = await this.db
      .update(productBatches)
      .set({ status: 'expired', updatedAt: new Date() })
      .where(
        and(
          isNotNull(productBatches.expiryDate),
          sql`${productBatches.expiryDate} < ${today}::date`,
          eq(productBatches.status, 'active'),
          sql`CAST(${productBatches.quantityRemaining} AS DECIMAL) > 0`,
        ),
      )
      .returning({ id: productBatches.id })

    return { updated: rows.length }
  }

  /**
   * Removes stock from a batch for expiry/damage/loss. Writes the audit row,
   * the outbound stock movement and decrements the product's stock in one
   * transaction so the ledger can never disagree with the batch.
   */
  async writeOff(dto: WriteOffDto, userId?: string) {
    const [product] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, dto.productId))
      .limit(1)
    if (!product) throw new NotFoundError('Product')

    let batch: typeof productBatches.$inferSelect | null = null
    if (dto.batchId) {
      const [row] = await this.db
        .select()
        .from(productBatches)
        .where(eq(productBatches.id, dto.batchId))
        .limit(1)
      if (!row) throw new NotFoundError('Batch')
      if (row.productId !== dto.productId) {
        throw new ValidationError('دسته به این کالا تعلق ندارد')
      }
      batch = row

      if (round3(dto.quantity) > Number(row.quantityRemaining)) {
        throw new ValidationError(
          `موجودی دسته کافی نیست (موجود: ${Number(row.quantityRemaining)})`,
        )
      }
    }

    const writeOffDate = dto.writeOffDate || localDateString()

    return this.db.transaction(async (tx) => {
      if (batch) {
        const remaining = round3(Number(batch.quantityRemaining) - dto.quantity)
        await tx
          .update(productBatches)
          .set({
            quantityRemaining: String(remaining),
            status:
              remaining <= 0
                ? dto.reason === 'damaged'
                  ? 'damaged'
                  : 'written_off'
                : batch.status,
            updatedAt: new Date(),
          })
          .where(eq(productBatches.id, batch.id))
      }

      const [record] = await tx
        .insert(stockWriteOffs)
        .values({
          batchId: dto.batchId || null,
          productId: dto.productId,
          quantity: String(round3(dto.quantity)),
          reason: dto.reason,
          writeOffDate,
          notes: dto.notes || null,
          performedById: userId ?? null,
        })
        .returning()

      await tx.insert(stockMovements).values({
        productId: dto.productId,
        movementType: 'out',
        quantity: String(round3(dto.quantity)),
        referenceType: 'stock_write_off',
        reference: record.id,
        description: `کسر موجودی (${dto.reason})`,
        batchId: dto.batchId || null,
        expiryDate: batch?.expiryDate ?? null,
        performedById: userId ?? null,
      })

      await tx
        .update(products)
        .set({
          currentStock: sql`GREATEST(CAST(${products.currentStock} AS DECIMAL) - ${round3(dto.quantity)}, 0)`,
          updatedAt: new Date(),
        })
        .where(eq(products.id, dto.productId))

      return record
    })
  }

  async listWriteOffs(query: { productId?: string; from?: string; to?: string }) {
    const conditions: any[] = []
    if (query.productId) conditions.push(eq(stockWriteOffs.productId, query.productId))
    if (query.from) conditions.push(gte(stockWriteOffs.writeOffDate, query.from))
    if (query.to) conditions.push(lte(stockWriteOffs.writeOffDate, query.to))

    const statement = this.db
      .select({
        id: stockWriteOffs.id,
        batchId: stockWriteOffs.batchId,
        productId: stockWriteOffs.productId,
        productName: products.name,
        quantity: stockWriteOffs.quantity,
        reason: stockWriteOffs.reason,
        writeOffDate: stockWriteOffs.writeOffDate,
        notes: stockWriteOffs.notes,
        performedByName: users.fullName,
        createdAt: stockWriteOffs.createdAt,
      })
      .from(stockWriteOffs)
      .leftJoin(products, eq(stockWriteOffs.productId, products.id))
      .leftJoin(users, eq(stockWriteOffs.performedById, users.id))
      .orderBy(desc(stockWriteOffs.writeOffDate))

    if (conditions.length > 0) return statement.where(and(...conditions))
    return statement
  }

  /* ───────────────────────────── Reporting ───────────────────────────── */

  async getSummary() {
    const today = localDateString()
    const in30Days = new Date()
    in30Days.setDate(in30Days.getDate() + 30)

    const [orders] = await this.db
      .select({
        total: sql<number>`count(*)`,
        draft: sql<number>`count(*) FILTER (WHERE ${purchaseOrders.status} = 'draft')`,
        ordered: sql<number>`count(*) FILTER (WHERE ${purchaseOrders.status} = 'ordered')`,
        partiallyReceived: sql<number>`count(*) FILTER (WHERE ${purchaseOrders.status} = 'partially_received')`,
        received: sql<number>`count(*) FILTER (WHERE ${purchaseOrders.status} = 'received')`,
        openValue: sql<string>`COALESCE(SUM(${purchaseOrders.totalAmount}) FILTER (WHERE ${purchaseOrders.status} IN ('ordered', 'partially_received')), 0)`,
      })
      .from(purchaseOrders)

    const [batches] = await this.db
      .select({
        activeBatches: sql<number>`count(*) FILTER (WHERE ${productBatches.status} = 'active' AND CAST(${productBatches.quantityRemaining} AS DECIMAL) > 0)`,
        expiringSoon: sql<number>`count(*) FILTER (WHERE ${productBatches.status} = 'active' AND CAST(${productBatches.quantityRemaining} AS DECIMAL) > 0 AND ${productBatches.expiryDate} IS NOT NULL AND ${productBatches.expiryDate} BETWEEN ${today}::date AND ${localDateString(in30Days)}::date)`,
        expired: sql<number>`count(*) FILTER (WHERE ${productBatches.expiryDate} IS NOT NULL AND ${productBatches.expiryDate} < ${today}::date AND CAST(${productBatches.quantityRemaining} AS DECIMAL) > 0)`,
      })
      .from(productBatches)

    const [writeOffs] = await this.db
      .select({
        count: sql<number>`count(*)`,
        quantity: sql<string>`COALESCE(SUM(${stockWriteOffs.quantity}), 0)`,
      })
      .from(stockWriteOffs)
      .where(gte(stockWriteOffs.writeOffDate, `${today.slice(0, 7)}-01`))

    return {
      orders: {
        total: Number(orders?.total ?? 0),
        draft: Number(orders?.draft ?? 0),
        ordered: Number(orders?.ordered ?? 0),
        partiallyReceived: Number(orders?.partiallyReceived ?? 0),
        received: Number(orders?.received ?? 0),
        openValue: round2(Number(orders?.openValue ?? 0)),
      },
      batches: {
        activeBatches: Number(batches?.activeBatches ?? 0),
        expiringSoon: Number(batches?.expiringSoon ?? 0),
        expired: Number(batches?.expired ?? 0),
      },
      writeOffsThisMonth: {
        count: Number(writeOffs?.count ?? 0),
        quantity: round3(Number(writeOffs?.quantity ?? 0)),
      },
    }
  }

  /* ───────────────────────────── Internals ───────────────────────────── */

  private async buildLines(items: CreatePurchaseOrderDto['items']) {
    const productIds = [...new Set(items.map((item) => item.productId).filter((id): id is string => Boolean(id)))]
    const productRows = productIds.length
      ? await this.db.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, productIds))
      : []
    const productMap = new Map(productRows.map((row) => [row.id, row]))

    for (const productId of productIds) {
      if (!productMap.has(productId)) throw new NotFoundError('Product')
    }

    return items.map((item) => {
      const quantity = round3(item.quantity)
      const unitCost = round2(item.unitCost)
      const discountAmount = round2(item.discountAmount ?? 0)
      const taxRate = round2(item.taxRate ?? 0)
      const totals = computeLine(quantity, unitCost, discountAmount, taxRate)

      return {
        productId: item.productId || null,
        description: item.description || productMap.get(item.productId || '')?.name || '',
        quantity,
        unitCost,
        discountAmount,
        taxRate,
        totals,
      }
    })
  }

  private summarise(
    lines: Array<{ totals: LineTotals }>,
    orderDiscount: number,
    orderTax: number,
    shipping: number,
  ) {
    const subtotal = round2(lines.reduce((sum, line) => sum + line.totals.gross, 0))
    const lineDiscounts = round2(lines.reduce((sum, line) => sum + line.totals.discount, 0))
    const lineTax = round2(lines.reduce((sum, line) => sum + line.totals.tax, 0))
    const tax = round2(lineTax + orderTax)
    const total = round2(
      subtotal - lineDiscounts - round2(orderDiscount) + tax + round2(shipping),
    )
    return { subtotal, tax, total }
  }

  private async refreshOrderStatus(tx: any, orderId: string) {
    const items = await tx
      .select({
        quantity: purchaseOrderItems.quantity,
        receivedQuantity: purchaseOrderItems.receivedQuantity,
      })
      .from(purchaseOrderItems)
      .where(eq(purchaseOrderItems.purchaseOrderId, orderId))

    if (items.length === 0) return

    const fullyReceived = items.every(
      (item: { quantity: string; receivedQuantity: string }) =>
        round3(Number(item.receivedQuantity)) + 0.0001 >= round3(Number(item.quantity)),
    )
    const anyReceived = items.some(
      (item: { quantity: string; receivedQuantity: string }) =>
        round3(Number(item.receivedQuantity)) > 0,
    )

    await tx
      .update(purchaseOrders)
      .set({
        status: fullyReceived ? 'received' : anyReceived ? 'partially_received' : 'ordered',
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, orderId))
  }

  /**
   * Sequential document number per calendar day, e.g. `PO-20260415-0007`.
   * An advisory lock serialises concurrent allocations for the same day.
   */
  private async nextNumber(
    prefix: 'PO' | 'GR',
    table: typeof purchaseOrders | typeof goodsReceipts,
    dateColumn: any,
  ): Promise<string> {
    const day = localDateString()
    const compact = day.replace(/-/g, '')

    const seq = await this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${prefix}:${day}`}))`)
      const [row] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(table as any)
        .where(gte(dateColumn, day))
      return Number(row?.count ?? 0) + 1
    })

    return `${prefix}-${compact}-${String(seq).padStart(4, '0')}`
  }

  private async assertSupplier(supplierId: string) {
    const [supplier] = await this.db
      .select({ id: suppliers.id, isActive: suppliers.isActive })
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1)
    if (!supplier) throw new NotFoundError('Supplier')
    if (!supplier.isActive) throw new ConflictError('تأمین‌کننده غیرفعال است')
    return supplier
  }
}
