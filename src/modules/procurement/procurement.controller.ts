import type { FastifyReply, FastifyRequest } from 'fastify'
import { ProcurementService } from './procurement.service'
import {
  BatchListQuerySchema,
  CreateGoodsReceiptSchema,
  CreatePurchaseOrderSchema,
  GoodsReceiptListQuerySchema,
  PurchaseOrderListQuerySchema,
  SupplierSchema,
  UpdatePurchaseOrderSchema,
  WriteOffSchema,
} from './procurement.schema'

export class ProcurementController {
  constructor(private service: ProcurementService) {}

  /* Suppliers */

  async listSuppliers(request: FastifyRequest, reply: FastifyReply) {
    const { includeInactive, search } = request.query as { includeInactive?: string; search?: string }
    const data = await this.service.listSuppliers(includeInactive === 'true', search)
    return reply.send({ success: true, data })
  }

  async createSupplier(request: FastifyRequest, reply: FastifyReply) {
    const dto = SupplierSchema.parse(request.body)
    const data = await this.service.createSupplier(dto)
    return reply.status(201).send({ success: true, data, message: 'تأمین‌کننده ثبت شد' })
  }

  async updateSupplier(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = SupplierSchema.partial().parse(request.body)
    const data = await this.service.updateSupplier(id, dto)
    return reply.send({ success: true, data, message: 'تأمین‌کننده به‌روزرسانی شد' })
  }

  async deleteSupplier(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.deactivateSupplier(id)
    return reply.send({ success: true, data, message: 'تأمین‌کننده غیرفعال شد' })
  }

  /* Purchase orders */

  async listPurchaseOrders(request: FastifyRequest, reply: FastifyReply) {
    const query = PurchaseOrderListQuerySchema.parse(request.query)
    const result = await this.service.listPurchaseOrders(query)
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

  async getPurchaseOrder(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.getPurchaseOrder(id)
    return reply.send({ success: true, data })
  }

  async createPurchaseOrder(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreatePurchaseOrderSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createPurchaseOrder(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'سفارش خرید ثبت شد' })
  }

  async updatePurchaseOrder(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = UpdatePurchaseOrderSchema.parse(request.body)
    const data = await this.service.updatePurchaseOrder(id, dto)
    return reply.send({ success: true, data, message: 'سفارش خرید به‌روزرسانی شد' })
  }

  async approvePurchaseOrder(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const user = request.user as { id?: string } | undefined
    const data = await this.service.approvePurchaseOrder(id, user?.id)
    return reply.send({ success: true, data, message: 'سفارش خرید تأیید شد' })
  }

  async cancelPurchaseOrder(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.cancelPurchaseOrder(id)
    return reply.send({ success: true, data, message: 'سفارش خرید لغو شد' })
  }

  /* Goods receipts */

  async listGoodsReceipts(request: FastifyRequest, reply: FastifyReply) {
    const query = GoodsReceiptListQuerySchema.parse(request.query)
    const result = await this.service.listGoodsReceipts(query)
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

  async getGoodsReceipt(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.getGoodsReceipt(id)
    return reply.send({ success: true, data })
  }

  async createGoodsReceipt(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateGoodsReceiptSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createGoodsReceipt(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'رسید کالا ثبت شد' })
  }

  /* Batches & expiry */

  async listBatches(request: FastifyRequest, reply: FastifyReply) {
    const query = BatchListQuerySchema.parse(request.query)
    const result = await this.service.listBatches(query)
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

  async getExpiredBatches(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.service.getExpiredBatches()
    return reply.send({ success: true, data })
  }

  async syncExpiry(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.service.syncExpiryStatus()
    return reply.send({ success: true, data, message: `${data.updated} دسته منقضی علامت‌گذاری شد` })
  }

  async writeOff(request: FastifyRequest, reply: FastifyReply) {
    const dto = WriteOffSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.writeOff(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'کسر موجودی ثبت شد' })
  }

  async listWriteOffs(request: FastifyRequest, reply: FastifyReply) {
    const query = request.query as { productId?: string; from?: string; to?: string }
    const data = await this.service.listWriteOffs(query)
    return reply.send({ success: true, data })
  }

  async getSummary(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.service.getSummary()
    return reply.send({ success: true, data })
  }
}
