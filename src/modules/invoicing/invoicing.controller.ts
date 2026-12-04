import type { FastifyReply, FastifyRequest } from 'fastify'
import { InvoicingService } from './invoicing.service'
import { buildInvoiceHtml } from './invoice.template'
import {
  AddPaymentSchema,
  CreateCreditNoteSchema,
  CreateInvoiceFromBillingSchema,
  CreateInvoiceSchema,
  CreateRefundSchema,
  InvoiceListQuerySchema,
  UpdateInvoiceSchema,
  VoidInvoiceSchema,
} from './invoicing.schema'

export class InvoicingController {
  constructor(private service: InvoicingService) {}

  async list(request: FastifyRequest, reply: FastifyReply) {
    const query = InvoiceListQuerySchema.parse(request.query)
    const result = await this.service.listInvoices(query)
    return reply.send({
      success: true,
      data: result.data,
      summary: result.summary,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
        hasMore: result.hasMore,
      },
    })
  }

  async get(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.getInvoice(id)
    return reply.send({ success: true, data })
  }

  async create(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateInvoiceSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createInvoice(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'فاکتور ایجاد شد' })
  }

  async createFromBilling(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateInvoiceFromBillingSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createFromBilling(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'فاکتور از صورتحساب‌ها ایجاد شد' })
  }

  async update(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = UpdateInvoiceSchema.parse(request.body)
    const data = await this.service.updateInvoice(id, dto)
    return reply.send({ success: true, data, message: 'فاکتور به‌روزرسانی شد' })
  }

  async issue(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.issueInvoice(id)
    return reply.send({ success: true, data, message: 'فاکتور صادر شد' })
  }

  async void(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = VoidInvoiceSchema.parse(request.body)
    const data = await this.service.voidInvoice(id, dto.reason)
    return reply.send({ success: true, data, message: 'فاکتور لغو شد' })
  }

  async addPayment(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = AddPaymentSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.addPayment(id, dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'پرداخت ثبت شد' })
  }

  async listPayments(request: FastifyRequest, reply: FastifyReply) {
    const query = request.query as { from?: string; to?: string; method?: string }
    const data = await this.service.listPayments(query)
    return reply.send({ success: true, data })
  }

  async createCreditNote(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = CreateCreditNoteSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createCreditNote(id, dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'اعتبارنامه صادر شد' })
  }

  async applyCreditNote(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.applyCreditNote(id)
    return reply.send({ success: true, data, message: 'اعتبارنامه اعمال شد' })
  }

  async voidCreditNote(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.voidCreditNote(id)
    return reply.send({ success: true, data, message: 'اعتبارنامه لغو شد' })
  }

  async listCreditNotes(request: FastifyRequest, reply: FastifyReply) {
    const query = request.query as { patientId?: string; invoiceId?: string }
    const data = await this.service.listCreditNotes(query)
    return reply.send({ success: true, data })
  }

  async createRefund(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateRefundSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.createRefund(dto, user?.id)
    return reply.status(201).send({ success: true, data, message: 'بازگشت وجه ثبت شد' })
  }

  async listRefunds(request: FastifyRequest, reply: FastifyReply) {
    const query = request.query as { patientId?: string; from?: string; to?: string }
    const data = await this.service.listRefunds(query)
    return reply.send({ success: true, data })
  }

  async getPatientBalance(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const data = await this.service.getPatientBalance(patientId)
    return reply.send({ success: true, data })
  }

  async getSummary(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.service.getSummary()
    return reply.send({ success: true, data })
  }

  async print(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const invoice = await this.service.getInvoice(id)
    const generatedAt = new Date().toLocaleString('fa-IR')
    const html = buildInvoiceHtml(invoice as any, generatedAt)
    reply.header('Content-Type', 'text/html; charset=utf-8')
    return reply.send(html)
  }
}
