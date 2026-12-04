import type { DB } from '../../db/client'
import {
  billingRecords,
  creditNotes,
  insurancePlans,
  invoiceItems,
  invoicePayments,
  invoices,
  patientInsurancePolicies,
  patients,
  procedureCodes,
  refunds,
  users,
} from '../../db/schema'
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm'
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors'
import type {
  AddPaymentDto,
  CreateCreditNoteDto,
  CreateInvoiceDto,
  CreateInvoiceFromBillingDto,
  CreateRefundDto,
  InvoiceListQueryDto,
  UpdateInvoiceDto,
} from './invoicing.schema'

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function localDateString(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export interface InvoiceLineInput {
  quantity?: number | null
  unitPrice: number
  discountAmount?: number | null
  taxRate?: number | null
}

export interface ComputedInvoiceLine {
  quantity: number
  unitPrice: number
  gross: number
  discountAmount: number
  taxRate: number
  lineTotal: number
}

export interface InvoiceTotals {
  subtotal: number
  itemDiscounts: number
  discountAmount: number
  taxAmount: number
  totalAmount: number
  lines: ComputedInvoiceLine[]
}

/**
 * Invoice arithmetic.
 *
 * Line discounts come off the gross first, then the invoice-level discount is
 * spread proportionally across the remaining base so tax is never charged on
 * money the patient does not owe. A line's own `taxRate` overrides the
 * invoice-level rate.
 */
export function computeInvoiceTotals(
  items: InvoiceLineInput[],
  options: {
    discountPercent?: number
    discountAmount?: number
    taxRate?: number
  } = {},
): InvoiceTotals {
  const invoiceTaxRate = Math.min(100, Math.max(0, options.taxRate ?? 0))

  const prepared = items.map((item) => {
    const quantity = Math.max(0, Number(item.quantity) || 0)
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0)
    const gross = round2(quantity * unitPrice)
    const discount = Math.min(gross, Math.max(0, round2(Number(item.discountAmount) || 0)))
    return {
      quantity,
      unitPrice,
      gross,
      discount,
      net: round2(gross - discount),
      taxRate:
        item.taxRate === undefined || item.taxRate === null
          ? invoiceTaxRate
          : Math.min(100, Math.max(0, Number(item.taxRate))),
    }
  })

  const subtotal = round2(prepared.reduce((sum, line) => sum + line.gross, 0))
  const itemDiscounts = round2(prepared.reduce((sum, line) => sum + line.discount, 0))
  const base = round2(subtotal - itemDiscounts)

  const requestedDiscount =
    options.discountPercent && options.discountPercent > 0
      ? round2((base * Math.min(100, options.discountPercent)) / 100)
      : round2(Math.max(0, options.discountAmount ?? 0))
  const invoiceDiscount = Math.min(base, Math.max(0, requestedDiscount))

  const lines: ComputedInvoiceLine[] = []
  let taxAmount = 0
  let allocatedDiscount = 0

  prepared.forEach((line, index) => {
    let lineDiscountShare = 0
    if (invoiceDiscount > 0 && base > 0) {
      lineDiscountShare =
        index === prepared.length - 1
          ? round2(invoiceDiscount - allocatedDiscount)
          : round2((invoiceDiscount * line.net) / base)
      allocatedDiscount = round2(allocatedDiscount + lineDiscountShare)
    }

    const taxable = round2(Math.max(0, line.net - lineDiscountShare))
    const lineTax = round2((taxable * line.taxRate) / 100)
    taxAmount = round2(taxAmount + lineTax)

    lines.push({
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      gross: line.gross,
      discountAmount: line.discount,
      taxRate: line.taxRate,
      lineTotal: round2(taxable + lineTax),
    })
  })

  const totalAmount = round2(Math.max(0, base - invoiceDiscount) + taxAmount)

  return {
    subtotal,
    itemDiscounts,
    discountAmount: invoiceDiscount,
    taxAmount,
    totalAmount,
    lines,
  }
}

export class InvoicingService {
  constructor(private db: DB) {}

  /* ───────────────────────────── Reads ───────────────────────────── */

  async listInvoices(query: InvoiceListQueryDto) {
    const conditions: any[] = []

    if (query.status) conditions.push(eq(invoices.status, query.status))
    if (query.patientId) conditions.push(eq(invoices.patientId, query.patientId))
    if (query.from) conditions.push(gte(invoices.issueDate, query.from))
    if (query.to) conditions.push(lte(invoices.issueDate, query.to))
    if (query.outstanding === 'true') {
      conditions.push(sql`CAST(${invoices.balanceAmount} AS DECIMAL) > 0`)
      conditions.push(sql`${invoices.status} <> 'void'`)
    }
    if (query.search) {
      const pattern = `%${query.search}%`
      conditions.push(
        or(
          ilike(invoices.invoiceNumber, pattern),
          ilike(patients.firstName, pattern),
          ilike(patients.lastName, pattern),
          ilike(patients.nationalId, pattern),
        )!,
      )
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined
    const offset = (query.page - 1) * query.limit

    const rows = await this.db
      .select({
        id: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientFirstName: patients.firstName,
        patientLastName: patients.lastName,
        patientPhone: patients.phone,
        visitId: invoices.visitId,
        status: invoices.status,
        issueDate: invoices.issueDate,
        dueDate: invoices.dueDate,
        subtotal: invoices.subtotal,
        discountAmount: invoices.discountAmount,
        taxAmount: invoices.taxAmount,
        totalAmount: invoices.totalAmount,
        insuranceShareAmount: invoices.insuranceShareAmount,
        patientShareAmount: invoices.patientShareAmount,
        paidAmount: invoices.paidAmount,
        refundedAmount: invoices.refundedAmount,
        balanceAmount: invoices.balanceAmount,
        createdAt: invoices.createdAt,
      })
      .from(invoices)
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .where(where)
      .orderBy(desc(invoices.issueDate), desc(invoices.createdAt))
      .limit(query.limit)
      .offset(offset)

    const [countRow] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(invoices)
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .where(where)

    const [totals] = await this.db
      .select({
        outstanding: sql<string>`COALESCE(SUM(${invoices.balanceAmount}), 0)`,
        billed: sql<string>`COALESCE(SUM(${invoices.totalAmount}), 0)`,
        collected: sql<string>`COALESCE(SUM(${invoices.paidAmount} - ${invoices.refundedAmount}), 0)`,
      })
      .from(invoices)
      .where(sql`${invoices.status} <> 'void'`)

    const total = Number(countRow?.total ?? 0)

    return {
      data: rows,
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
      hasMore: offset + rows.length < total,
      summary: {
        outstanding: round2(Number(totals?.outstanding ?? 0)),
        billed: round2(Number(totals?.billed ?? 0)),
        collected: round2(Number(totals?.collected ?? 0)),
      },
    }
  }

  async getInvoice(id: string) {
    const [invoice] = await this.db
      .select({
        id: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientFirstName: patients.firstName,
        patientLastName: patients.lastName,
        patientPhone: patients.phone,
        patientNationalId: patients.nationalId,
        visitId: invoices.visitId,
        policyId: invoices.policyId,
        status: invoices.status,
        issueDate: invoices.issueDate,
        dueDate: invoices.dueDate,
        subtotal: invoices.subtotal,
        discountAmount: invoices.discountAmount,
        discountPercent: invoices.discountPercent,
        taxRate: invoices.taxRate,
        taxAmount: invoices.taxAmount,
        totalAmount: invoices.totalAmount,
        insuranceShareAmount: invoices.insuranceShareAmount,
        patientShareAmount: invoices.patientShareAmount,
        paidAmount: invoices.paidAmount,
        refundedAmount: invoices.refundedAmount,
        balanceAmount: invoices.balanceAmount,
        notes: invoices.notes,
        voidedAt: invoices.voidedAt,
        voidReason: invoices.voidReason,
        createdAt: invoices.createdAt,
        createdByName: users.fullName,
      })
      .from(invoices)
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .leftJoin(users, eq(invoices.createdById, users.id))
      .where(eq(invoices.id, id))
      .limit(1)

    if (!invoice) throw new NotFoundError('Invoice')

    const [items, payments, notes, refundRows] = await Promise.all([
      this.db
        .select({
          id: invoiceItems.id,
          billingRecordId: invoiceItems.billingRecordId,
          procedureCodeId: invoiceItems.procedureCodeId,
          procedureCode: procedureCodes.code,
          description: invoiceItems.description,
          quantity: invoiceItems.quantity,
          unitPrice: invoiceItems.unitPrice,
          discountAmount: invoiceItems.discountAmount,
          taxRate: invoiceItems.taxRate,
          lineTotal: invoiceItems.lineTotal,
          insuranceShareAmount: invoiceItems.insuranceShareAmount,
          patientShareAmount: invoiceItems.patientShareAmount,
        })
        .from(invoiceItems)
        .leftJoin(procedureCodes, eq(invoiceItems.procedureCodeId, procedureCodes.id))
        .where(eq(invoiceItems.invoiceId, id))
        .orderBy(asc(invoiceItems.createdAt)),
      this.db
        .select({
          id: invoicePayments.id,
          amount: invoicePayments.amount,
          method: invoicePayments.method,
          reference: invoicePayments.reference,
          paidAt: invoicePayments.paidAt,
          notes: invoicePayments.notes,
          recordedByName: users.fullName,
        })
        .from(invoicePayments)
        .leftJoin(users, eq(invoicePayments.recordedById, users.id))
        .where(eq(invoicePayments.invoiceId, id))
        .orderBy(desc(invoicePayments.paidAt)),
      this.db
        .select()
        .from(creditNotes)
        .where(eq(creditNotes.invoiceId, id))
        .orderBy(desc(creditNotes.issuedAt)),
      this.db
        .select()
        .from(refunds)
        .where(eq(refunds.invoiceId, id))
        .orderBy(desc(refunds.refundedAt)),
    ])

    return { ...invoice, items, payments, creditNotes: notes, refunds: refundRows }
  }

  /* ───────────────────────────── Create / update ───────────────────────────── */

  async createInvoice(dto: CreateInvoiceDto, userId?: string) {
    const patient = await this.assertPatient(dto.patientId)
    const plan = await this.resolvePlan(dto.patientId, dto.policyId)

    const totals = computeInvoiceTotals(dto.items, {
      discountPercent: dto.discountPercent,
      discountAmount: dto.discountAmount,
      taxRate: dto.taxRate,
    })

    if (totals.totalAmount <= 0) {
      throw new ValidationError('مبلغ فاکتور باید بزرگ‌تر از صفر باشد')
    }

    const split = this.splitWithPlan(plan, totals.totalAmount)
    const invoiceNumber = await this.nextNumber('INV', invoices, invoices.issueDate)
    const status = dto.issue ? 'issued' : 'draft'

    return this.db.transaction(async (tx) => {
      const [invoice] = await tx
        .insert(invoices)
        .values({
          invoiceNumber,
          patientId: dto.patientId,
          visitId: dto.visitId || null,
          policyId: dto.policyId || null,
          status,
          issueDate: dto.issueDate || localDateString(),
          dueDate: dto.dueDate || null,
          subtotal: String(totals.subtotal),
          discountAmount: String(totals.discountAmount),
          discountPercent: String(round2(dto.discountPercent ?? 0)),
          taxRate: String(round2(dto.taxRate ?? 0)),
          taxAmount: String(totals.taxAmount),
          totalAmount: String(totals.totalAmount),
          insuranceShareAmount: String(split.insuranceShare),
          patientShareAmount: String(split.patientShare),
          paidAmount: '0',
          refundedAmount: '0',
          balanceAmount: String(split.patientShare),
          notes: dto.notes || null,
          createdById: userId ?? null,
        })
        .returning()

      await tx.insert(invoiceItems).values(
        dto.items.map((item, index) => {
          const computed = totals.lines[index]
          const lineSplit = this.splitWithPlan(plan, computed.lineTotal)
          return {
            invoiceId: invoice.id,
            billingRecordId: item.billingRecordId || null,
            procedureCodeId: item.procedureCodeId || null,
            description: item.description,
            quantity: String(round2(computed.quantity)),
            unitPrice: String(round2(computed.unitPrice)),
            discountAmount: String(round2(computed.discountAmount)),
            taxRate: String(round2(computed.taxRate)),
            lineTotal: String(computed.lineTotal),
            insuranceShareAmount: String(lineSplit.insuranceShare),
            patientShareAmount: String(lineSplit.patientShare),
          }
        }),
      )

      if (status === 'issued') {
        await this.syncBillingRecords(tx, invoice.id, 'billed', patient.id)
      }

      return this.recalculate(tx, invoice.id)
    })
  }

  async createFromBilling(dto: CreateInvoiceFromBillingDto, userId?: string) {
    await this.assertPatient(dto.patientId)

    const records = await this.db
      .select()
      .from(billingRecords)
      .where(
        and(
          inArray(billingRecords.id, dto.billingRecordIds),
          eq(billingRecords.patientId, dto.patientId),
        ),
      )

    if (records.length !== dto.billingRecordIds.length) {
      throw new ValidationError('برخی از صورتحساب‌ها متعلق به این بیمار نیستند')
    }

    const cancelled = records.filter((record) => record.status === 'cancelled')
    if (cancelled.length > 0) {
      throw new ValidationError('صورتحساب لغوشده قابل صدور فاکتور نیست')
    }

    const alreadyInvoiced = await this.db
      .select({ billingRecordId: invoiceItems.billingRecordId })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoiceItems.invoiceId, invoices.id))
      .where(
        and(
          inArray(invoiceItems.billingRecordId, dto.billingRecordIds),
          sql`${invoices.status} <> 'void'`,
        ),
      )

    if (alreadyInvoiced.length > 0) {
      throw new ConflictError('برخی از صورتحساب‌ها قبلاً در فاکتور دیگری آمده‌اند', {
        billingRecordIds: alreadyInvoiced.map((row) => row.billingRecordId),
      })
    }

    return this.createInvoice(
      {
        patientId: dto.patientId,
        policyId: dto.policyId,
        issueDate: dto.issueDate,
        dueDate: dto.dueDate,
        discountPercent: dto.discountPercent,
        discountAmount: dto.discountAmount,
        taxRate: dto.taxRate,
        notes: dto.notes,
        issue: dto.issue ?? true,
        items: records.map((record) => ({
          billingRecordId: record.id,
          procedureCodeId: record.procedureCodeId,
          description: record.description,
          quantity: 1,
          unitPrice: Number(record.amount),
        })),
      },
      userId,
    )
  }

  async updateInvoice(id: string, dto: UpdateInvoiceDto) {
    const existing = await this.getInvoice(id)
    if (existing.status !== 'draft') {
      throw new ValidationError('فقط فاکتور پیش‌نویس قابل ویرایش است')
    }

    const plan = await this.resolvePlan(existing.patientId, dto.policyId ?? existing.policyId)

    return this.db.transaction(async (tx) => {
      const updates: Record<string, unknown> = { updatedAt: new Date() }

      if (dto.items) {
        const totals = computeInvoiceTotals(dto.items, {
          discountPercent: dto.discountPercent ?? Number(existing.discountPercent),
          discountAmount: dto.discountAmount ?? Number(existing.discountAmount),
          taxRate: dto.taxRate ?? Number(existing.taxRate),
        })
        const split = this.splitWithPlan(plan, totals.totalAmount)

        await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id))
        await tx.insert(invoiceItems).values(
          dto.items.map((item, index) => {
            const computed = totals.lines[index]
            const lineSplit = this.splitWithPlan(plan, computed.lineTotal)
            return {
              invoiceId: id,
              billingRecordId: item.billingRecordId || null,
              procedureCodeId: item.procedureCodeId || null,
              description: item.description,
              quantity: String(round2(computed.quantity)),
              unitPrice: String(round2(computed.unitPrice)),
              discountAmount: String(round2(computed.discountAmount)),
              taxRate: String(round2(computed.taxRate)),
              lineTotal: String(computed.lineTotal),
              insuranceShareAmount: String(lineSplit.insuranceShare),
              patientShareAmount: String(lineSplit.patientShare),
            }
          }),
        )

        updates.subtotal = String(totals.subtotal)
        updates.discountAmount = String(totals.discountAmount)
        updates.taxAmount = String(totals.taxAmount)
        updates.totalAmount = String(totals.totalAmount)
        updates.insuranceShareAmount = String(split.insuranceShare)
        updates.patientShareAmount = String(split.patientShare)
        updates.balanceAmount = String(split.patientShare)
      }

      if (dto.discountPercent !== undefined) updates.discountPercent = String(round2(dto.discountPercent))
      if (dto.taxRate !== undefined) updates.taxRate = String(round2(dto.taxRate))
      if (dto.policyId !== undefined) updates.policyId = dto.policyId
      if (dto.visitId !== undefined) updates.visitId = dto.visitId
      if (dto.issueDate !== undefined) updates.issueDate = dto.issueDate
      if (dto.dueDate !== undefined) updates.dueDate = dto.dueDate
      if (dto.notes !== undefined) updates.notes = dto.notes

      await tx.update(invoices).set(updates).where(eq(invoices.id, id))
      return this.recalculate(tx, id)
    })
  }

  async issueInvoice(id: string) {
    const existing = await this.getInvoice(id)
    if (existing.status !== 'draft') {
      throw new ValidationError('فقط فاکتور پیش‌نویس قابل صدور است')
    }

    return this.db.transaction(async (tx) => {
      await tx
        .update(invoices)
        .set({ status: 'issued', updatedAt: new Date() })
        .where(eq(invoices.id, id))
      await this.syncBillingRecords(tx, id, 'billed', existing.patientId)
      return this.recalculate(tx, id)
    })
  }

  async voidInvoice(id: string, reason: string) {
    const existing = await this.getInvoice(id)
    if (existing.status === 'void') {
      throw new ValidationError('فاکتور قبلاً لغو شده است')
    }
    if (Number(existing.paidAmount) - Number(existing.refundedAmount) > 0) {
      throw new ValidationError('فاکتور دارای پرداخت است؛ ابتدا مبلغ را بازگردانید')
    }

    return this.db.transaction(async (tx) => {
      await tx
        .update(invoices)
        .set({
          status: 'void',
          voidedAt: new Date(),
          voidReason: reason,
          balanceAmount: '0',
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, id))

      // Release the billing records so they can be re-invoiced.
      const items = await tx
        .select({ billingRecordId: invoiceItems.billingRecordId })
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, id))

      const billingIds = items
        .map((item) => item.billingRecordId)
        .filter((value): value is string => Boolean(value))

      if (billingIds.length > 0) {
        await tx
          .update(billingRecords)
          .set({ status: 'pending', paidDate: null, updatedAt: new Date() })
          .where(inArray(billingRecords.id, billingIds))
      }

      return this.getInvoiceInTx(tx, id)
    })
  }

  /* ───────────────────────────── Payments ───────────────────────────── */

  async addPayment(id: string, dto: AddPaymentDto, userId?: string) {
    const existing = await this.getInvoice(id)

    if (existing.status === 'draft') throw new ValidationError('فاکتور پیش‌نویس قابل پرداخت نیست')
    if (existing.status === 'void') throw new ValidationError('فاکتور لغوشده قابل پرداخت نیست')

    const remaining = round2(Number(existing.balanceAmount))
    if (remaining <= 0) throw new ValidationError('این فاکتور تسویه شده است')

    const amount = round2(dto.amount)
    if (amount > remaining + 0.009) {
      throw new ValidationError(`مبلغ پرداخت از باقی‌مانده (${remaining}) بیشتر است`)
    }

    return this.db.transaction(async (tx) => {
      const [payment] = await tx
        .insert(invoicePayments)
        .values({
          invoiceId: id,
          amount: String(amount),
          method: dto.method ?? 'cash',
          reference: dto.reference || null,
          paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
          notes: dto.notes || null,
          recordedById: userId ?? null,
          cashbookEntryId: dto.cashbookEntryId || null,
        })
        .returning()

      const invoice = await this.recalculate(tx, id)
      return { invoice, payment }
    })
  }

  async listPayments(query: { from?: string; to?: string; method?: string }) {
    const conditions: any[] = []
    if (query.from) conditions.push(gte(invoicePayments.paidAt, new Date(`${query.from}T00:00:00`)))
    if (query.to) conditions.push(lte(invoicePayments.paidAt, new Date(`${query.to}T23:59:59`)))
    if (query.method) conditions.push(eq(invoicePayments.method, query.method))

    const statement = this.db
      .select({
        id: invoicePayments.id,
        invoiceId: invoicePayments.invoiceId,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientFirstName: patients.firstName,
        patientLastName: patients.lastName,
        amount: invoicePayments.amount,
        method: invoicePayments.method,
        reference: invoicePayments.reference,
        paidAt: invoicePayments.paidAt,
        notes: invoicePayments.notes,
        recordedByName: users.fullName,
      })
      .from(invoicePayments)
      .innerJoin(invoices, eq(invoicePayments.invoiceId, invoices.id))
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .leftJoin(users, eq(invoicePayments.recordedById, users.id))
      .orderBy(desc(invoicePayments.paidAt))

    if (conditions.length > 0) return statement.where(and(...conditions))
    return statement
  }

  /* ───────────────────────────── Credit notes & refunds ───────────────────────────── */

  async createCreditNote(invoiceId: string, dto: CreateCreditNoteDto, userId?: string) {
    const invoice = await this.getInvoice(invoiceId)
    if (invoice.status === 'void') throw new ValidationError('فاکتور لغوشده قابل صدور اعتبار نیست')

    const creditNumber = await this.nextNumber('CN', creditNotes, creditNotes.issuedAt)

    const [note] = await this.db
      .insert(creditNotes)
      .values({
        creditNumber,
        invoiceId,
        patientId: invoice.patientId,
        amount: String(round2(dto.amount)),
        reason: dto.reason,
        status: 'issued',
        createdById: userId ?? null,
      })
      .returning()

    return note
  }

  async applyCreditNote(creditNoteId: string) {
    const [note] = await this.db
      .select()
      .from(creditNotes)
      .where(eq(creditNotes.id, creditNoteId))
      .limit(1)

    if (!note) throw new NotFoundError('Credit note')
    if (note.status !== 'issued') throw new ValidationError('این اعتبارنامه قابل اعمال نیست')

    return this.db.transaction(async (tx) => {
      await tx
        .update(creditNotes)
        .set({ status: 'applied', appliedAt: new Date() })
        .where(eq(creditNotes.id, creditNoteId))

      return this.recalculate(tx, note.invoiceId)
    })
  }

  async voidCreditNote(creditNoteId: string) {
    const [note] = await this.db
      .update(creditNotes)
      .set({ status: 'void' })
      .where(eq(creditNotes.id, creditNoteId))
      .returning()
    if (!note) throw new NotFoundError('Credit note')
    return note
  }

  async listCreditNotes(query: { patientId?: string; invoiceId?: string }) {
    const conditions: any[] = []
    if (query.patientId) conditions.push(eq(creditNotes.patientId, query.patientId))
    if (query.invoiceId) conditions.push(eq(creditNotes.invoiceId, query.invoiceId))

    const statement = this.db
      .select({
        id: creditNotes.id,
        creditNumber: creditNotes.creditNumber,
        invoiceId: creditNotes.invoiceId,
        invoiceNumber: invoices.invoiceNumber,
        patientId: creditNotes.patientId,
        patientFirstName: patients.firstName,
        patientLastName: patients.lastName,
        amount: creditNotes.amount,
        reason: creditNotes.reason,
        status: creditNotes.status,
        issuedAt: creditNotes.issuedAt,
        appliedAt: creditNotes.appliedAt,
      })
      .from(creditNotes)
      .leftJoin(invoices, eq(creditNotes.invoiceId, invoices.id))
      .leftJoin(patients, eq(creditNotes.patientId, patients.id))
      .orderBy(desc(creditNotes.issuedAt))

    if (conditions.length > 0) return statement.where(and(...conditions))
    return statement
  }

  async createRefund(dto: CreateRefundDto, userId?: string) {
    await this.assertPatient(dto.patientId)

    if (dto.invoiceId) {
      const invoice = await this.getInvoice(dto.invoiceId)
      if (invoice.patientId !== dto.patientId) {
        throw new ValidationError('فاکتور به این بیمار تعلق ندارد')
      }
      const refundable = round2(Number(invoice.paidAmount) - Number(invoice.refundedAmount))
      if (round2(dto.amount) > refundable + 0.009) {
        throw new ValidationError(`مبلغ قابل بازگشت ${refundable} است`)
      }
    }

    const refundNumber = await this.nextNumber('RF', refunds, refunds.refundedAt)

    return this.db.transaction(async (tx) => {
      const [refund] = await tx
        .insert(refunds)
        .values({
          refundNumber,
          invoiceId: dto.invoiceId || null,
          patientId: dto.patientId,
          amount: String(round2(dto.amount)),
          method: dto.method ?? 'cash',
          reason: dto.reason,
          reference: dto.reference || null,
          refundedAt: dto.refundedAt ? new Date(dto.refundedAt) : new Date(),
          recordedById: userId ?? null,
        })
        .returning()

      if (dto.invoiceId) await this.recalculate(tx, dto.invoiceId)
      return refund
    })
  }

  async listRefunds(query: { patientId?: string; from?: string; to?: string }) {
    const conditions: any[] = []
    if (query.patientId) conditions.push(eq(refunds.patientId, query.patientId))
    if (query.from) conditions.push(gte(refunds.refundedAt, new Date(`${query.from}T00:00:00`)))
    if (query.to) conditions.push(lte(refunds.refundedAt, new Date(`${query.to}T23:59:59`)))

    const statement = this.db
      .select({
        id: refunds.id,
        refundNumber: refunds.refundNumber,
        invoiceId: refunds.invoiceId,
        invoiceNumber: invoices.invoiceNumber,
        patientId: refunds.patientId,
        patientFirstName: patients.firstName,
        patientLastName: patients.lastName,
        amount: refunds.amount,
        method: refunds.method,
        reason: refunds.reason,
        reference: refunds.reference,
        refundedAt: refunds.refundedAt,
        recordedByName: users.fullName,
      })
      .from(refunds)
      .leftJoin(invoices, eq(refunds.invoiceId, invoices.id))
      .leftJoin(patients, eq(refunds.patientId, patients.id))
      .leftJoin(users, eq(refunds.recordedById, users.id))
      .orderBy(desc(refunds.refundedAt))

    if (conditions.length > 0) return statement.where(and(...conditions))
    return statement
  }

  /* ───────────────────────────── Reporting ───────────────────────────── */

  async getPatientBalance(patientId: string) {
    await this.assertPatient(patientId)

    const [row] = await this.db
      .select({
        invoiceCount: sql<number>`count(*)`,
        billed: sql<string>`COALESCE(SUM(${invoices.totalAmount}), 0)`,
        patientShare: sql<string>`COALESCE(SUM(${invoices.patientShareAmount}), 0)`,
        paid: sql<string>`COALESCE(SUM(${invoices.paidAmount} - ${invoices.refundedAmount}), 0)`,
        outstanding: sql<string>`COALESCE(SUM(${invoices.balanceAmount}), 0)`,
      })
      .from(invoices)
      .where(and(eq(invoices.patientId, patientId), sql`${invoices.status} <> 'void'`))

    return {
      patientId,
      invoiceCount: Number(row?.invoiceCount ?? 0),
      billed: round2(Number(row?.billed ?? 0)),
      patientShare: round2(Number(row?.patientShare ?? 0)),
      paid: round2(Number(row?.paid ?? 0)),
      outstanding: round2(Number(row?.outstanding ?? 0)),
    }
  }

  async getSummary() {
    const [row] = await this.db
      .select({
        total: sql<number>`count(*)`,
        draft: sql<number>`count(*) FILTER (WHERE ${invoices.status} = 'draft')`,
        issued: sql<number>`count(*) FILTER (WHERE ${invoices.status} = 'issued')`,
        partiallyPaid: sql<number>`count(*) FILTER (WHERE ${invoices.status} = 'partially_paid')`,
        paid: sql<number>`count(*) FILTER (WHERE ${invoices.status} = 'paid')`,
        voided: sql<number>`count(*) FILTER (WHERE ${invoices.status} = 'void')`,
        billed: sql<string>`COALESCE(SUM(${invoices.totalAmount}) FILTER (WHERE ${invoices.status} <> 'void'), 0)`,
        outstanding: sql<string>`COALESCE(SUM(${invoices.balanceAmount}), 0)`,
        collected: sql<string>`COALESCE(SUM(${invoices.paidAmount} - ${invoices.refundedAmount}) FILTER (WHERE ${invoices.status} <> 'void'), 0)`,
      })
      .from(invoices)

    const [refundRow] = await this.db
      .select({ total: sql<string>`COALESCE(SUM(${refunds.amount}), 0)` })
      .from(refunds)

    return {
      total: Number(row?.total ?? 0),
      draft: Number(row?.draft ?? 0),
      issued: Number(row?.issued ?? 0),
      partiallyPaid: Number(row?.partiallyPaid ?? 0),
      paid: Number(row?.paid ?? 0),
      voided: Number(row?.voided ?? 0),
      billed: round2(Number(row?.billed ?? 0)),
      outstanding: round2(Number(row?.outstanding ?? 0)),
      collected: round2(Number(row?.collected ?? 0)),
      refunded: round2(Number(refundRow?.total ?? 0)),
    }
  }

  /* ───────────────────────────── Internals ───────────────────────────── */

  /**
   * Recomputes paid/refunded/balance and the status from the payment ledger,
   * then mirrors the result onto the linked billing records so the billing
   * screen and the invoice screen can never disagree.
   */
  private async recalculate(tx: any, invoiceId: string) {
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, invoiceId))
      .limit(1)

    if (!invoice) throw new NotFoundError('Invoice')

    const [paymentRow] = await tx
      .select({ total: sql<string>`COALESCE(SUM(${invoicePayments.amount}), 0)` })
      .from(invoicePayments)
      .where(eq(invoicePayments.invoiceId, invoiceId))

    const [refundRow] = await tx
      .select({ total: sql<string>`COALESCE(SUM(${refunds.amount}), 0)` })
      .from(refunds)
      .where(eq(refunds.invoiceId, invoiceId))

    const [creditRow] = await tx
      .select({ total: sql<string>`COALESCE(SUM(${creditNotes.amount}), 0)` })
      .from(creditNotes)
      .where(and(eq(creditNotes.invoiceId, invoiceId), eq(creditNotes.status, 'applied')))

    const paid = round2(Number(paymentRow?.total ?? 0))
    const refunded = round2(Number(refundRow?.total ?? 0))
    const credits = round2(Number(creditRow?.total ?? 0))
    const patientShare = round2(Number(invoice.patientShareAmount))
    const balance = round2(Math.max(0, patientShare - paid + refunded - credits))

    let status = invoice.status
    if (invoice.status !== 'void' && invoice.status !== 'draft') {
      if (balance <= 0.009) status = 'paid'
      else if (paid - refunded + credits > 0) status = 'partially_paid'
      else status = 'issued'
    }

    const [updated] = await tx
      .update(invoices)
      .set({
        paidAmount: String(paid),
        refundedAmount: String(refunded),
        balanceAmount: String(balance),
        status,
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoiceId))
      .returning()

    if (status !== 'void' && status !== 'draft') {
      await this.syncBillingRecords(
        tx,
        invoiceId,
        status === 'paid' ? 'paid' : status === 'partially_paid' ? 'partially_paid' : 'billed',
        invoice.patientId,
      )
    }

    return updated
  }

  private async syncBillingRecords(tx: any, invoiceId: string, status: string, _patientId: string) {
    const items = await tx
      .select({ billingRecordId: invoiceItems.billingRecordId })
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId))

    const billingIds = items
      .map((item: { billingRecordId: string | null }) => item.billingRecordId)
      .filter((value: string | null): value is string => Boolean(value))

    if (billingIds.length === 0) return

    await tx
      .update(billingRecords)
      .set({
        status,
        paidDate: status === 'paid' ? localDateString() : null,
        updatedAt: new Date(),
      })
      .where(inArray(billingRecords.id, billingIds))
  }

  private async getInvoiceInTx(tx: any, id: string) {
    const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, id)).limit(1)
    if (!invoice) throw new NotFoundError('Invoice')
    return invoice
  }

  private async resolvePlan(patientId: string, policyId?: string | null) {
    if (!policyId) return null

    const [policy] = await this.db
      .select()
      .from(patientInsurancePolicies)
      .where(eq(patientInsurancePolicies.id, policyId))
      .limit(1)

    if (!policy) throw new NotFoundError('Insurance policy')
    if (policy.patientId !== patientId) {
      throw new ValidationError('بیمه‌نامه به این بیمار تعلق ندارد')
    }
    if (!policy.planId) return null

    const [plan] = await this.db
      .select()
      .from(insurancePlans)
      .where(eq(insurancePlans.id, policy.planId))
      .limit(1)

    return plan ?? null
  }

  private splitWithPlan(
    plan: {
      coverageRate: string
      copaymentRate: string
      deductibleAmount: string
      maxCoverageAmount: string | null
    } | null,
    amount: number,
  ) {
    if (!plan) {
      return { insuranceShare: 0, patientShare: round2(amount) }
    }

    const gross = round2(amount)
    const coverageRate = Math.min(100, Math.max(0, Number(plan.coverageRate) || 0))
    const copaymentRate = Math.min(100, Math.max(0, Number(plan.copaymentRate) || 0))
    const deductible = Math.max(0, Number(plan.deductibleAmount) || 0)
    const maxCoverage =
      plan.maxCoverageAmount === null ? null : Math.max(0, Number(plan.maxCoverageAmount) || 0)

    const copay = round2((gross * copaymentRate) / 100)
    const base = round2(gross - copay)
    let insurer = round2((base * coverageRate) / 100)
    insurer = round2(insurer - Math.min(deductible, insurer))
    if (maxCoverage !== null) insurer = round2(Math.min(insurer, maxCoverage))
    insurer = round2(Math.max(0, Math.min(insurer, gross)))

    return { insuranceShare: insurer, patientShare: round2(gross - insurer) }
  }

  private async nextNumber(prefix: 'INV' | 'CN' | 'RF', table: any, dateColumn: any): Promise<string> {
    const day = localDateString()
    const compact = day.replace(/-/g, '')

    const seq = await this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${prefix}:${day}`}))`)
      const [row] = await tx
        .select({ count: sql<number>`count(*)` })
        .from(table)
        .where(gte(dateColumn, new Date(`${day}T00:00:00`)))
      return Number(row?.count ?? 0) + 1
    })

    return `${prefix}-${compact}-${String(seq).padStart(4, '0')}`
  }

  private async assertPatient(patientId: string) {
    const [patient] = await this.db
      .select({ id: patients.id, isDeleted: patients.isDeleted })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1)
    if (!patient || patient.isDeleted) throw new NotFoundError('Patient')
    return patient
  }
}
