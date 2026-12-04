import { describe, it, expect } from 'vitest'
import { computeInvoiceTotals } from '../modules/invoicing/invoicing.service'

describe('computeInvoiceTotals', () => {
  it('sums a simple invoice without discount or tax', () => {
    const result = computeInvoiceTotals([
      { quantity: 1, unitPrice: 500_000 },
      { quantity: 2, unitPrice: 250_000 },
    ])

    expect(result.subtotal).toBe(1_000_000)
    expect(result.discountAmount).toBe(0)
    expect(result.taxAmount).toBe(0)
    expect(result.totalAmount).toBe(1_000_000)
  })

  it('applies line discounts before tax', () => {
    const result = computeInvoiceTotals([
      { quantity: 1, unitPrice: 1_000_000, discountAmount: 200_000, taxRate: 10 },
    ])

    expect(result.subtotal).toBe(1_000_000)
    expect(result.itemDiscounts).toBe(200_000)
    expect(result.taxAmount).toBe(80_000)
    expect(result.totalAmount).toBe(880_000)
  })

  it('spreads an invoice-level percentage discount across lines', () => {
    const result = computeInvoiceTotals(
      [
        { quantity: 1, unitPrice: 600_000 },
        { quantity: 1, unitPrice: 400_000 },
      ],
      { discountPercent: 10 },
    )

    expect(result.subtotal).toBe(1_000_000)
    expect(result.discountAmount).toBe(100_000)
    expect(result.totalAmount).toBe(900_000)
    expect(result.lines[0].lineTotal).toBe(540_000)
    expect(result.lines[1].lineTotal).toBe(360_000)
  })

  it('charges the invoice-level tax rate on lines without their own rate', () => {
    const result = computeInvoiceTotals([{ quantity: 1, unitPrice: 1_000_000 }], { taxRate: 9 })

    expect(result.taxAmount).toBe(90_000)
    expect(result.totalAmount).toBe(1_090_000)
  })

  it('lets a line tax rate override the invoice rate', () => {
    const result = computeInvoiceTotals(
      [
        { quantity: 1, unitPrice: 1_000_000, taxRate: 0 },
        { quantity: 1, unitPrice: 1_000_000 },
      ],
      { taxRate: 10 },
    )

    // Only the second line is taxed.
    expect(result.taxAmount).toBe(100_000)
    expect(result.totalAmount).toBe(2_100_000)
  })

  it('never discounts below zero', () => {
    const result = computeInvoiceTotals([{ quantity: 1, unitPrice: 100_000, discountAmount: 500_000 }])

    expect(result.itemDiscounts).toBe(100_000)
    expect(result.totalAmount).toBe(0)
  })

  it('caps an invoice discount at the taxable base', () => {
    const result = computeInvoiceTotals([{ quantity: 1, unitPrice: 100_000 }], { discountPercent: 250 })

    expect(result.discountAmount).toBe(100_000)
    expect(result.totalAmount).toBe(0)
  })

  it('keeps rounded totals consistent with the sum of lines', () => {
    const result = computeInvoiceTotals(
      [
        { quantity: 3, unitPrice: 33_333, taxRate: 9 },
        { quantity: 7, unitPrice: 11_111, taxRate: 9 },
      ],
      { discountPercent: 7 },
    )

    const lineSum = Math.round(result.lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100
    expect(lineSum).toBe(result.totalAmount)
  })

  it('treats a missing quantity as zero rather than NaN', () => {
    const result = computeInvoiceTotals([{ unitPrice: 100_000 }])

    expect(result.subtotal).toBe(0)
    expect(result.totalAmount).toBe(0)
    expect(Number.isNaN(result.totalAmount)).toBe(false)
  })
})
