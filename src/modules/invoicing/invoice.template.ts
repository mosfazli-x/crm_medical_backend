interface InvoicePrintData {
  invoiceNumber: string
  status: string
  issueDate: string | null
  dueDate: string | null
  patientFirstName: string | null
  patientLastName: string | null
  patientPhone: string | null
  patientNationalId: string | null
  items: Array<{
    description: string
    quantity: string | number
    unitPrice: string | number
    discountAmount: string | number
    taxRate: string | number
    lineTotal: string | number
  }>
  payments: Array<{
    amount: string | number
    method: string
    reference: string | null
    paidAt: Date | string
  }>
  subtotal: string | number
  discountAmount: string | number
  taxAmount: string | number
  totalAmount: string | number
  insuranceShareAmount: string | number
  patientShareAmount: string | number
  paidAmount: string | number
  refundedAmount: string | number
  balanceAmount: string | number
  notes: string | null
  createdByName: string | null
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'پیش‌نویس',
  issued: 'صادر شده',
  partially_paid: 'پرداخت جزئی',
  paid: 'تسویه شده',
  void: 'لغو شده',
}

const METHOD_LABELS: Record<string, string> = {
  cash: 'نقدی',
  card: 'کارت',
  bank_transfer: 'انتقال بانکی',
  online: 'آنلاین',
  insurance: 'بیمه',
  other: 'سایر',
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function money(value: string | number): string {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return '۰'
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(num)
}

function date(value: string | Date | null): string {
  if (!value) return '—'
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.getTime())) return escapeHtml(value)
  return new Intl.DateTimeFormat('fa-IR').format(parsed)
}

/**
 * Standalone, printable invoice. Deliberately dependency-free and inline-styled
 * so it renders identically in a browser tab, an iframe preview or a PDF
 * "print to file" from the browser.
 */
export function buildInvoiceHtml(invoice: InvoicePrintData, generatedAt: string): string {
  const rows = invoice.items
    .map(
      (item, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHtml(item.description)}</td>
          <td>${money(item.quantity)}</td>
          <td>${money(item.unitPrice)}</td>
          <td>${money(item.discountAmount)}</td>
          <td>${money(item.taxRate)}٪</td>
          <td>${money(item.lineTotal)}</td>
        </tr>`,
    )
    .join('')

  const paymentRows = invoice.payments.length
    ? invoice.payments
        .map(
          (payment) => `
        <tr>
          <td>${date(payment.paidAt)}</td>
          <td>${METHOD_LABELS[payment.method] || escapeHtml(payment.method)}</td>
          <td>${escapeHtml(payment.reference || '—')}</td>
          <td>${money(payment.amount)}</td>
        </tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="empty">پرداختی ثبت نشده است</td></tr>'

  const patientName = [invoice.patientFirstName, invoice.patientLastName]
    .filter(Boolean)
    .join(' ')

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<title>فاکتور ${escapeHtml(invoice.invoiceNumber)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    font-family: Tahoma, "Segoe UI", sans-serif;
    margin: 0;
    padding: 32px;
    color: #0f172a;
    background: #f8fafc;
  }
  .sheet { max-width: 900px; margin: 0 auto; background: #fff; border-radius: 16px; padding: 32px; box-shadow: 0 8px 32px rgba(15,23,42,.08); }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #e2e8f0; padding-bottom: 18px; margin-bottom: 22px; }
  h1 { font-size: 22px; margin: 0 0 6px; }
  .muted { color: #64748b; font-size: 13px; }
  .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #e0f2fe; color: #0369a1; font-size: 12px; font-weight: 700; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 24px; margin-bottom: 24px; font-size: 13.5px; }
  .grid div span { color: #64748b; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 22px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 9px 8px; text-align: right; }
  th { background: #f1f5f9; font-weight: 700; }
  .empty { text-align: center; color: #94a3b8; }
  .totals { margin-inline-start: auto; width: 320px; font-size: 13.5px; }
  .totals div { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed #e2e8f0; }
  .totals .grand { font-weight: 800; font-size: 15px; border-bottom: none; border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 10px; }
  .notes { margin-top: 22px; padding: 12px 14px; background: #f8fafc; border-radius: 10px; font-size: 13px; }
  footer { margin-top: 26px; font-size: 11.5px; color: #94a3b8; text-align: center; }
  @media print { body { background: #fff; padding: 0; } .sheet { box-shadow: none; border-radius: 0; } }
</style>
</head>
<body>
  <div class="sheet">
    <header>
      <div>
        <h1>فاکتور خدمات درمانی</h1>
        <p class="muted">شماره فاکتور: ${escapeHtml(invoice.invoiceNumber)}</p>
      </div>
      <div style="text-align:left">
        <span class="badge">${STATUS_LABELS[invoice.status] || escapeHtml(invoice.status)}</span>
        <p class="muted" style="margin-top:8px">تاریخ صدور: ${date(invoice.issueDate)}</p>
        ${invoice.dueDate ? `<p class="muted">مهلت پرداخت: ${date(invoice.dueDate)}</p>` : ''}
      </div>
    </header>

    <div class="grid">
      <div><span>بیمار:</span> ${escapeHtml(patientName || '—')}</div>
      <div><span>کد ملی:</span> ${escapeHtml(invoice.patientNationalId || '—')}</div>
      <div><span>تلفن:</span> ${escapeHtml(invoice.patientPhone || '—')}</div>
      <div><span>صادرکننده:</span> ${escapeHtml(invoice.createdByName || '—')}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:36px">#</th>
          <th>شرح خدمت</th>
          <th style="width:70px">تعداد</th>
          <th style="width:110px">مبلغ واحد</th>
          <th style="width:100px">تخفیف</th>
          <th style="width:70px">مالیات</th>
          <th style="width:120px">جمع</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="totals">
      <div><span>جمع کل</span><span>${money(invoice.subtotal)}</span></div>
      <div><span>تخفیف</span><span>${money(invoice.discountAmount)}</span></div>
      <div><span>مالیات</span><span>${money(invoice.taxAmount)}</span></div>
      <div class="grand"><span>مبلغ نهایی</span><span>${money(invoice.totalAmount)}</span></div>
      <div><span>سهم بیمه</span><span>${money(invoice.insuranceShareAmount)}</span></div>
      <div><span>سهم بیمار</span><span>${money(invoice.patientShareAmount)}</span></div>
      <div><span>پرداخت‌شده</span><span>${money(invoice.paidAmount)}</span></div>
      <div><span>بازگشتی</span><span>${money(invoice.refundedAmount)}</span></div>
      <div class="grand"><span>مانده</span><span>${money(invoice.balanceAmount)}</span></div>
    </div>

    <h2 style="font-size:15px;margin:26px 0 10px">پرداخت‌ها</h2>
    <table>
      <thead>
        <tr><th>تاریخ</th><th>روش</th><th>مرجع</th><th>مبلغ</th></tr>
      </thead>
      <tbody>${paymentRows}</tbody>
    </table>

    ${invoice.notes ? `<div class="notes">${escapeHtml(invoice.notes)}</div>` : ''}

    <footer>این فاکتور در ${escapeHtml(generatedAt)} تولید شده است.</footer>
  </div>
</body>
</html>`
}
