import { describe, expect, it } from 'vitest'
import { estimateSmsSegments, isUnicodeSms } from '../modules/sms-broadcast/sms-segments'

describe('estimateSmsSegments', () => {
  it('treats an empty message as one segment', () => {
    expect(estimateSmsSegments('')).toBe(1)
  })

  it('fits a short Latin message in one GSM segment', () => {
    expect(estimateSmsSegments('a'.repeat(160))).toBe(1)
    expect(estimateSmsSegments('a'.repeat(161))).toBe(2)
  })

  it('splits long Latin messages at 153 characters per part', () => {
    expect(estimateSmsSegments('a'.repeat(306))).toBe(2)
    expect(estimateSmsSegments('a'.repeat(307))).toBe(3)
  })

  it('uses UCS-2 limits for Persian text', () => {
    // 70 Persian characters fit in one segment, 71 need a second part.
    expect(estimateSmsSegments('س'.repeat(70))).toBe(1)
    expect(estimateSmsSegments('س'.repeat(71))).toBe(2)
  })

  it('splits long Persian messages at 67 characters per part', () => {
    expect(estimateSmsSegments('س'.repeat(134))).toBe(2)
    expect(estimateSmsSegments('س'.repeat(135))).toBe(3)
  })

  it('counts mixed scripts as unicode', () => {
    expect(isUnicodeSms('Clinic کلینیک')).toBe(true)
    expect(isUnicodeSms('Clinic')).toBe(false)
    expect(estimateSmsSegments('a'.repeat(70) + 'س')).toBe(2)
  })
})
