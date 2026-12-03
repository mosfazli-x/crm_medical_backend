/**
 * SMS segmentation estimate.
 *
 * Providers bill per *segment*, not per message. A message that fits in one
 * segment costs one SMS; anything longer is split into concatenated parts and
 * each part is billed. Persian/Arabic text cannot be encoded in GSM-7, so it is
 * sent as UCS-2: 70 characters in a single part, 67 per part when concatenated.
 * Latin text gets 160/153.
 *
 * The counts here are deliberately an estimate: providers may count differently
 * around newlines or unsupported characters. The purpose is to warn an operator
 * before a broadcast spends real credit, not to reconcile the invoice.
 */

const GSM_SINGLE_SEGMENT = 160
const GSM_MULTI_SEGMENT = 153
const UNICODE_SINGLE_SEGMENT = 70
const UNICODE_MULTI_SEGMENT = 67

/** Rough GSM-7 test: printable ASCII plus common whitespace. */
const GSM_SAFE = /^[\x09\x0A\x0D\x20-\x7E]*$/

export function estimateSmsSegments(text: string): number {
  if (!text) return 1

  const gsm = GSM_SAFE.test(text)
  const single = gsm ? GSM_SINGLE_SEGMENT : UNICODE_SINGLE_SEGMENT
  const multi = gsm ? GSM_MULTI_SEGMENT : UNICODE_MULTI_SEGMENT

  return text.length <= single ? 1 : Math.ceil(text.length / multi)
}

export function isUnicodeSms(text: string): boolean {
  return !GSM_SAFE.test(text)
}
