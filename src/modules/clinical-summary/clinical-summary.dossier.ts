import type { DB } from '../../db/client'
import {
  patients,
  diseases,
  medications,
  prescriptions,
  allergies,
  vaccinations,
  visits,
  visitDiagnoses,
  icdCodes,
  treatmentPlans,
  pregnancies,
  prenatalVisits,
  fetalMeasurements,
  postpartumCarePlans,
  menstrualHistory,
  sexualHistory,
  gynecologicalSurgeries,
  contraceptiveHistory,
  familyHistory,
  reproductiveSummary,
  screeningSchedules,
  screeningResults,
  labResults,
  patientNotes,
  vitalSigns,
  clinicalAssessments,
  documentExtractions,
} from '../../db/schema'
import { and, desc, eq, inArray } from 'drizzle-orm'

const MAX_DOSSIER_CHARS = 34_000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function rawText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'boolean') return value ? 'بله' : 'خیر'
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }
  return String(value).trim()
}

function clip(value: unknown, max = 1200): string {
  const valueText = rawText(value)
  if (valueText.length <= max) return valueText
  return `${valueText.slice(0, max - 1)}…`
}

function dateOnly(value: unknown): string {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  const str = String(value)
  const match = str.match(/^\d{4}-\d{2}-\d{2}/)
  return match ? match[0] : str.slice(0, 10)
}

function dateTime(value: unknown): string {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 16).replace('T', ' ')
  const parsed = new Date(String(value))
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 16).replace('T', ' ')
  return String(value)
}

function joinParts(parts: Array<string | null | undefined | false>): string {
  return parts.filter((part): part is string => Boolean(part)).join(' | ')
}

function field(label: string, value: unknown, max = 1200): string {
  const valueText = clip(value, max)
  return valueText ? `${label}: ${valueText}` : ''
}

function ageFromBirthDate(birthDate: unknown, now = new Date()): number | null {
  const iso = dateOnly(birthDate)
  if (!iso) return null
  const dob = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(dob.getTime())) return null
  let age = now.getUTCFullYear() - dob.getUTCFullYear()
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth()
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1
  return age >= 0 ? age : null
}

function section(title: string, lines: string[]): string {
  const body = lines.map((line) => line.trim()).filter(Boolean)
  if (body.length === 0) return ''
  return `=== ${title} ===\n${body.join('\n')}`
}

function formatBasic(patient: any): string {
  const age = ageFromBirthDate(patient.birthDate)
  return section('مشخصات پایه و سبک زندگی', [
    field('سن', age !== null ? `${age} سال` : ''),
    field('تاریخ تولد', dateOnly(patient.birthDate)),
    field('وضعیت تأهل', patient.maritalStatus),
    field('سیگار', patient.smoking),
    field('مصرف الکل', patient.alcohol),
    field('فعالیت بدنی', patient.exercise),
    field('BMI', patient.bmi),
    field('یادداشت محرمانه پرونده', patient.confidentialNotes, 1500),
  ])
}

function formatAllergies(rows: any[]): string {
  return section('حساسیت‌ها', rows.map((row) =>
    `- ${joinParts([
      rawText(row.substance),
      field('شدت', row.severity),
    ])}`,
  ))
}

function formatDiseases(rows: any[]): string {
  return section('بیماری‌های ثبت‌شده', rows.map((row) =>
    `- ${joinParts([
      `[${row.isActive === false ? 'غیرفعال' : 'فعال'}] ${rawText(row.name)}`,
      field('تاریخ تشخیص', dateOnly(row.diagnosedAt)),
      field('یادداشت', row.notes, 500),
    ])}`,
  ))
}

function formatMedications(rows: any[]): string {
  return section('داروهای مصرفی بیمار', rows.map((row) =>
    `- ${joinParts([
      `[${row.isCurrent === false ? 'قطع‌شده' : 'مصرف فعلی'}] ${rawText(row.name)}`,
      field('دوز', row.dosage),
      field('یادداشت', row.notes, 500),
    ])}`,
  ))
}

function formatPrescriptions(rows: any[]): string {
  return section('نسخه‌های دارویی', rows.map((row) =>
    `- ${joinParts([
      `[${row.isActive === false ? 'قطع‌شده' : 'فعال'}] ${rawText(row.medicationName)}`,
      field('دوز', row.dosage),
      field('تناوب', row.frequency),
      field('روش مصرف', row.route),
      field('مدت', row.duration),
      field('شروع', dateOnly(row.startDate)),
      field('پایان', dateOnly(row.endDate)),
      field('دستور', row.instructions, 400),
      field('علت قطع', row.discontinuedReason, 300),
    ])}`,
  ))
}

function formatLabs(rows: any[]): string {
  if (rows.length === 0) return ''
  const abnormalCount = rows.filter((row) => row.isAbnormal || row.isCritical).length
  const lines = [
    `تعداد موارد آزمایش اخیر: ${rows.length} | موارد غیرعادی/بحرانی: ${abnormalCount}`,
    ...rows.map((row) => {
      const flags: string[] = []
      if (row.isAbnormal) flags.push('غیرعادی')
      if (row.isCritical) flags.push('بحرانی')
      if (row.reviewStatus === 'ai_pending') flags.push('در انتظار تأیید')
      if (row.reviewStatus === 'ai_confirmed') flags.push('تأییدشده پس از استخراج هوش مصنوعی')
      const range = row.referenceRangeLow || row.referenceRangeHigh
        ? `${rawText(row.referenceRangeLow) || '?'}–${rawText(row.referenceRangeHigh) || '?'}`
        : ''
      return `- ${joinParts([
        `[${dateOnly(row.performedDate) || 'بدون تاریخ'}] ${rawText(row.category)} | ${rawText(row.testName)}: ${rawText(row.value) || '—'} ${rawText(row.unit)}`.trim(),
        field('محدوده مرجع', range),
        flags.length ? `وضعیت: ${flags.join('، ')}` : '',
        field('یادداشت', row.notes, 250),
      ])}`
    }),
  ]
  return section('نتایج آزمایش‌ها (از جدید به قدیم)', lines)
}

function formatVitals(rows: any[]): string {
  return section('علائم حیاتی اخیر', rows.map((row) => {
    const bp = row.bloodPressureSystolic || row.bloodPressureDiastolic
      ? `${rawText(row.bloodPressureSystolic) || '?'}/${rawText(row.bloodPressureDiastolic) || '?'}`
      : ''
    return `- ${joinParts([
      `[${dateTime(row.recordedAt)}]`,
      field('فشار خون', bp),
      field('ضربان قلب', row.heartRate),
      field('تنفس', row.respiratoryRate),
      field('دما', row.temperatureCelsius !== null && row.temperatureCelsius !== undefined ? `${rawText(row.temperatureCelsius)}°C` : ''),
      field('SpO2', row.oxygenSaturation !== null && row.oxygenSaturation !== undefined ? `${rawText(row.oxygenSaturation)}%` : ''),
      field('وزن', row.weightKg !== null && row.weightKg !== undefined ? `${rawText(row.weightKg)} kg` : ''),
      field('قد', row.heightCm !== null && row.heightCm !== undefined ? `${rawText(row.heightCm)} cm` : ''),
      field('BMI', row.bmi),
      field('درد', row.painScore),
      field('یادداشت', row.notes, 250),
    ])}`
  }))
}

function formatVisits(rows: any[]): string {
  return section('ویزیت‌ها (از جدید به قدیم)', rows.map((row) =>
    `- ${joinParts([
      `[${dateTime(row.visitDate)}]`,
      field('نوع', row.visitType),
      field('وضعیت', row.status),
      field('علت مراجعه', row.visitReason, 300),
      field('شکایت اصلی', row.chiefComplaint, 400),
      field('شرح حال', row.historyOfPresentIllness, 900),
      field('علائم', row.symptoms, 500),
      field('معاینه', row.examination, 700),
      field('یافته‌ها', row.findings, 500),
      field('ارزیابی', row.assessment, 900),
      field('برنامه درمان', row.plan, 900),
      field('یادداشت', row.notes, 900),
      field('ویزیت بعدی', dateOnly(row.nextVisitDate)),
    ])}`,
  ))
}

function formatVisitDiagnoses(rows: any[]): string {
  return section('تشخیص‌های ثبت‌شده در ویزیت‌ها', rows.map((row) =>
    `- ${joinParts([
      `[${dateOnly(row.diagnosedAt)}]`,
      field('کد', row.icdCode),
      field('عنوان', row.icdTitleFa || row.icdTitleEn),
      field('شرح', row.description, 400),
      field('نوع', row.diagnosisType),
      field('قطعیت', row.certainty),
      field('یادداشت', row.notes, 300),
    ])}`,
  ))
}

function formatTreatmentPlans(rows: any[]): string {
  return section('طرح‌های درمان', rows.map((row) =>
    `- ${joinParts([
      `[${rawText(row.status)}] ${rawText(row.title)}`,
      field('اهداف', row.goals, 500),
      field('مداخلات', row.interventions, 600),
      field('داروهای طرح', row.medications, 500),
      field('پیگیری', dateOnly(row.followUpDate)),
      field('یادداشت پیشرفت', row.progressNotes, 500),
    ])}`,
  ))
}

function formatNotes(rows: any[]): string {
  return section('یادداشت‌های پزشکان', rows.map((row) =>
    `- ${joinParts([
      `[${dateTime(row.eventDate || row.createdAt)}]`,
      field('نوع', row.eventType),
      clip(row.content, 1500),
    ])}`,
  ))
}

function formatMenstrual(row: any | undefined): string[] {
  if (!row) return []
  return [joinParts([
    field('سن منارک', row.menarcheAge),
    field('طول سیکل', row.cycleLength ? `${row.cycleLength}${row.cycleLengthMax ? `–${row.cycleLengthMax}` : ''} روز` : ''),
    field('مدت خونریزی', row.flowDuration ? `${row.flowDuration} روز` : ''),
    field('شدت خونریزی', row.flowSeverity),
    field('LMP', dateOnly(row.lmpDate)),
    field('شدت دیسمنوره', row.dysmenorrheaSeverity),
    field('VAS دیسمنوره', row.dysmenorrheaVAS),
    field('PMS/PMDD', row.pmsPmdd),
    field('خونریزی بین‌قاعدگی', row.intermenstrualBleeding ? 'بله' : ''),
    field('یادداشت', row.notes, 400),
  ])]
}

function formatSexual(row: any | undefined): string[] {
  if (!row) return []
  return [joinParts([
    field('فعال', row.isActive),
    field('تعداد شرکا', row.partnersCount),
    field('دیسپارونی', row.dyspareunia),
    field('یادداشت دیسپارونی', row.dyspareuniaNotes, 300),
    field('یادداشت', row.notes, 400),
  ])]
}

function formatReproductive(data: {
  summary?: any
  menstrual?: any
  sexual?: any
  surgeries: any[]
  contraceptives: any[]
  familyHistory: any[]
}): string {
  const lines: string[] = []
  if (data.summary) {
    lines.push(`- خلاصه باروری: ${joinParts([
      field('گراویدا', data.summary.gravida),
      field('پارا', data.summary.para),
      field('سقط', data.summary.abortions),
      field('حاملگی خارج رحمی', data.summary.ectopics),
      field('تولد زنده', data.summary.liveBirths),
      field('زایمان زودرس', data.summary.pretermBirths),
      field('مرده‌زایی', data.summary.stillbirths),
      field('سزارین', data.summary.cesareanSections),
      field('زایمان واژینال', data.summary.vaginalDeliveries),
    ])}`)
  }
  for (const line of formatMenstrual(data.menstrual)) lines.push(`- سابقه قاعدگی: ${line}`)
  for (const line of formatSexual(data.sexual)) lines.push(`- سابقه جنسی: ${line}`)
  for (const row of data.surgeries) {
    lines.push(`- جراحی زنان: ${joinParts([
      rawText(row.surgeryType),
      field('تاریخ', dateOnly(row.surgeryDate)),
      field('بیمارستان', row.hospital),
      field('اندیکاسیون', row.indication, 300),
      field('یافته', row.findings, 300),
      field('یادداشت', row.notes, 300),
    ])}`)
  }
  for (const row of data.contraceptives) {
    lines.push(`- پیشگیری از بارداری: ${joinParts([
      `[${row.isCurrent === false ? 'قطع‌شده' : 'فعلی'}] ${rawText(row.method)}`,
      field('شروع', dateOnly(row.startDate)),
      field('پایان', dateOnly(row.endDate)),
      field('علت قطع', row.reasonForDiscontinuation, 200),
      field('یادداشت', row.notes, 250),
    ])}`)
  }
  for (const row of data.familyHistory) {
    lines.push(`- سابقه خانوادگی: ${joinParts([
      rawText(row.relationship),
      rawText(row.condition),
      field('سن تشخیص', row.ageAtDiagnosis),
      field('فوت‌کرده', row.isDeceased),
      field('یادداشت', row.notes, 200),
    ])}`)
  }
  return section('سوابق باروری، زنان و خانوادگی', lines)
}

function formatObstetric(data: {
  pregnancies: any[]
  prenatalVisits: any[]
  fetalMeasurements: any[]
  postpartum: any[]
}): string {
  const lines: string[] = []
  for (const row of data.pregnancies) {
    const ga = row.gestationalAgeWeeks
      ? `${row.gestationalAgeWeeks}w${row.gestationalAgeDays ? `${row.gestationalAgeDays}d` : ''}`
      : ''
    lines.push(`- بارداری ${rawText(row.gravidaIndex) || ''}: ${joinParts([
      `[${rawText(row.status)}]`,
      field('LMP', dateOnly(row.lmp)),
      field('EDD', dateOnly(row.edd)),
      field('تاریخ پایان', dateOnly(row.endDate)),
      field('سن بارداری', ga),
      field('نتیجه', row.outcome),
      field('روش زایمان', row.deliveryMethod),
      field('نوع بی‌حسی', row.anesthesiaType),
      field('عوارض مادری', row.maternalComplications, 500),
      field('غربالگری‌های پره‌ناتال', row.prenatalScreenings, 500),
      field('اطلاعات نوزاد', row.newbornsDetails, 600),
      field('یادداشت', row.notes, 500),
    ])}`)
  }
  for (const row of data.prenatalVisits) {
    lines.push(`- ویزیت پره‌ناتال [${dateTime(row.visitDate)}] ${joinParts([
      field('سن بارداری', row.gestationalAgeWeeks ? `${row.gestationalAgeWeeks}w${row.gestationalAgeDays ? `${row.gestationalAgeDays}d` : ''}` : ''),
      field('فشار خون', row.bloodPressureSystolic || row.bloodPressureDiastolic ? `${rawText(row.bloodPressureSystolic) || '?'}/${rawText(row.bloodPressureDiastolic) || '?'}` : ''),
      field('وزن', row.weightKg !== null && row.weightKg !== undefined ? `${rawText(row.weightKg)} kg` : ''),
      field('ارتفاع فوندوس', row.fundalHeightCm !== null && row.fundalHeightCm !== undefined ? `${rawText(row.fundalHeightCm)} cm` : ''),
      field('ضربان قلب جنین', row.fetalHeartRate),
      field('پروتئین ادرار', row.urineProtein),
      field('گلوکز ادرار', row.urineGlucose),
      field('پرزانتاسیون', row.presentation),
      field('ادم', row.edema),
      field('حرکات جنین', row.fetalMovements),
      field('آزمایش‌های درخواستی', row.labTestsOrdered, 300),
      field('داروهای تجویزی', row.medicationsPrescribed, 300),
      field('یادداشت', row.notes, 400),
      field('طرح', row.plan, 300),
    ])}`)
  }
  for (const row of data.fetalMeasurements) {
    lines.push(`- سونوگرافی/اندازه‌گیری جنین [${dateTime(row.measurementDate)}] ${joinParts([
      field('سن بارداری', row.gestationalAgeWeeks ? `${row.gestationalAgeWeeks}w${row.gestationalAgeDays ? `${row.gestationalAgeDays}d` : ''}` : ''),
      field('BPD', row.biparietalDiameterMm !== null && row.biparietalDiameterMm !== undefined ? `${rawText(row.biparietalDiameterMm)} mm` : ''),
      field('FL', row.femurLengthMm !== null && row.femurLengthMm !== undefined ? `${rawText(row.femurLengthMm)} mm` : ''),
      field('AC', row.abdominalCircumferenceMm !== null && row.abdominalCircumferenceMm !== undefined ? `${rawText(row.abdominalCircumferenceMm)} mm` : ''),
      field('HC', row.headCircumferenceMm !== null && row.headCircumferenceMm !== undefined ? `${rawText(row.headCircumferenceMm)} mm` : ''),
      field('EFW', row.estimatedFetalWeightG !== null && row.estimatedFetalWeightG !== undefined ? `${rawText(row.estimatedFetalWeightG)} g` : ''),
      field('AFI', row.amnioticFluidIndex),
      field('جفت', joinParts([rawText(row.placentaPosition), rawText(row.placentaGrade)])),
      field('PI شریان نافی', row.umbilicalArteryPi),
      field('یادداشت', row.notes, 300),
    ])}`)
  }
  for (const row of data.postpartum) {
    lines.push(`- مراقبت پس از زایمان: ${joinParts([
      field('تاریخ غربالگری PPD', dateOnly(row.ppdScreeningDate)),
      field('نمره EPDS', row.epdsScore),
      field('وضعیت شیردهی', row.breastfeedingStatus),
      field('چالش‌های شیردهی', row.breastfeedingChallenges, 300),
      field('مشاوره پیشگیری', row.contraceptionCounseling),
      field('روش پیشگیری', row.contraceptionMethod),
      field('ترمیم زخم پرینه', row.perinealWoundHealing),
      field('ترمیم زخم سزارین', row.csWoundHealing),
      field('وضعیت لوچیا', row.lochiaStatus),
      field('ارزیابی خلق', row.moodAssessment, 300),
      field('پیگیری', dateOnly(row.followUpDate)),
      field('یادداشت', row.notes, 300),
    ])}`)
  }
  return section('بارداری‌ها و مراقبت‌های مامایی', lines)
}

function formatScreenings(schedules: any[], results: any[]): string {
  const lines: string[] = []
  const today = new Date().toISOString().slice(0, 10)
  for (const row of results) {
    lines.push(`- نتیجه غربالگری: ${joinParts([
      `[${dateOnly(row.performedDate)}] ${rawText(row.screeningType)}: ${rawText(row.result) || '—'}`,
      field('جزئیات', row.resultDetails, 400),
      field('مرکز', row.facilityName),
      field('موعد بعدی', dateOnly(row.nextDueDate)),
      field('یادداشت', row.notes, 250),
    ])}`)
  }
  for (const row of schedules) {
    const overdue = row.dueDate && dateOnly(row.dueDate) < today && row.status !== 'completed'
    lines.push(`- برنامه غربالگری: ${joinParts([
      `[${rawText(row.screeningType)}] موعد: ${dateOnly(row.dueDate) || '—'}`,
      field('وضعیت', row.status),
      field('سطح خطر', row.riskLevel),
      overdue ? 'سررسید گذشته' : '',
      field('یادداشت', row.notes, 250),
    ])}`)
  }
  return section('غربالگری‌ها', lines)
}

function formatVaccinations(rows: any[]): string {
  return section('واکسیناسیون', rows.map((row) =>
    `- ${joinParts([
      rawText(row.vaccineName),
      field('دوز', row.doseNumber),
      field('تاریخ', dateOnly(row.dateAdministered)),
      field('دوز بعدی', dateOnly(row.nextDoseDate)),
      field('وضعیت', row.status),
      field('یادداشت', row.notes, 200),
    ])}`,
  ))
}

function formatAssessments(rows: any[]): string {
  return section('ارزیابی‌های بالینی', rows.map((row) =>
    `- ${joinParts([
      `[${dateTime(row.createdAt)}] ${rawText(row.assessmentType)}`,
      field('نتیجه', row.result, 900),
      field('یادداشت', row.notes, 300),
    ])}`,
  ))
}

function formatDocumentExtractions(rows: any[]): string {
  const lines: string[] = []
  for (const row of rows) {
    const data = (row.structuredData ?? {}) as Record<string, any>
    const extractedMedications = Array.isArray(data.medications)
      ? data.medications
          .slice(0, 10)
          .map((item: any) => joinParts([rawText(item?.name), rawText(item?.dosage), rawText(item?.frequency)]))
          .filter(Boolean)
          .join('، ')
      : ''
    const extractedDiagnoses = Array.isArray(data.diagnoses)
      ? data.diagnoses
          .slice(0, 10)
          .map((item: any) => rawText(item?.name))
          .filter(Boolean)
          .join('، ')
      : ''
    const extractedTests = Array.isArray(data.tests)
      ? data.tests
          .slice(0, 20)
          .map((item: any) => joinParts([
            rawText(item?.name),
            [rawText(item?.value), rawText(item?.unit)].filter(Boolean).join(' '),
            item?.abnormalFlag ? '(غیرعادی)' : '',
          ]))
          .filter(Boolean)
          .join('، ')
      : ''
    const warnings = Array.isArray(data.warnings)
      ? data.warnings.slice(0, 5).map((item: any) => rawText(item)).filter(Boolean).join('؛ ')
      : ''
    lines.push(`- مستند تحلیل‌شده [${dateTime(row.processedAt || row.createdAt)}]: ${joinParts([
      field('نوع', row.documentType),
      field('مدل', row.model),
      field('اطمینان', row.confidence),
      field('خلاصه/یادداشت', data.notes || data.summary, 600),
      field('داروهای استخراج‌شده', extractedMedications, 400),
      field('تشخیص‌های استخراج‌شده', extractedDiagnoses, 300),
      field('آزمایش‌های استخراج‌شده', extractedTests, 800),
      field('هشدارها', warnings, 300),
    ])}`)
  }
  return section('مستندات تحلیل‌شده با هوش مصنوعی', lines)
}

function capDossier(text: string): string {
  if (text.length <= MAX_DOSSIER_CHARS) return text
  return `${text.slice(0, MAX_DOSSIER_CHARS)}\n\n... (ادامه پرونده به دلیل محدودیت حجم حذف شد)`
}

export class PatientClinicalSummaryLoader {
  constructor(private db: DB) {}

  async load(patientId: string): Promise<{ dossierText: string } | null> {
    if (!UUID_RE.test(patientId)) return null

    const [patientRows, diseaseRows, medicationRows, allergyRows, vaccinationRows, prescriptionRows, visitRows, diagnosisRows, planRows, noteRows, vitalRows, assessmentRows, labRows, scheduleRows, resultRows, extractionRows, menstrualRows, sexualRows, surgeryRows, contraceptiveRows, familyRows, summaryRows, pregnancyRows] = await Promise.all([
      this.db.select().from(patients).where(and(eq(patients.id, patientId), eq(patients.isDeleted, false))).limit(1),
      this.db.select().from(diseases).where(eq(diseases.patientId, patientId)).orderBy(desc(diseases.isActive), desc(diseases.diagnosedAt)).limit(50),
      this.db.select().from(medications).where(eq(medications.patientId, patientId)).orderBy(desc(medications.isCurrent)).limit(50),
      this.db.select().from(allergies).where(eq(allergies.patientId, patientId)).limit(50),
      this.db.select().from(vaccinations).where(eq(vaccinations.patientId, patientId)).orderBy(desc(vaccinations.dateAdministered)).limit(20),
      this.db.select().from(prescriptions).where(eq(prescriptions.patientId, patientId)).orderBy(desc(prescriptions.createdAt)).limit(30),
      this.db.select().from(visits).where(eq(visits.patientId, patientId)).orderBy(desc(visits.visitDate)).limit(12),
      this.db
        .select({
          id: visitDiagnoses.id,
          visitId: visitDiagnoses.visitId,
          icdCode: visitDiagnoses.icdCode,
          icdTitleFa: icdCodes.titleFa,
          icdTitleEn: icdCodes.title,
          description: visitDiagnoses.description,
          diagnosisType: visitDiagnoses.diagnosisType,
          certainty: visitDiagnoses.certainty,
          diagnosedAt: visitDiagnoses.diagnosedAt,
          notes: visitDiagnoses.notes,
        })
        .from(visitDiagnoses)
        .leftJoin(icdCodes, eq(visitDiagnoses.icdCode, icdCodes.code))
        .where(eq(visitDiagnoses.patientId, patientId))
        .orderBy(desc(visitDiagnoses.diagnosedAt))
        .limit(20),
      this.db.select().from(treatmentPlans).where(eq(treatmentPlans.patientId, patientId)).orderBy(desc(treatmentPlans.updatedAt)).limit(15),
      this.db.select().from(patientNotes).where(and(eq(patientNotes.patientId, patientId), eq(patientNotes.isDeleted, false))).orderBy(desc(patientNotes.eventDate), desc(patientNotes.createdAt)).limit(25),
      this.db.select().from(vitalSigns).where(eq(vitalSigns.patientId, patientId)).orderBy(desc(vitalSigns.recordedAt)).limit(12),
      this.db.select().from(clinicalAssessments).where(eq(clinicalAssessments.patientId, patientId)).orderBy(desc(clinicalAssessments.createdAt)).limit(12),
      this.db.select().from(labResults).where(eq(labResults.patientId, patientId)).orderBy(desc(labResults.performedDate)).limit(120),
      this.db.select().from(screeningSchedules).where(eq(screeningSchedules.patientId, patientId)).orderBy(desc(screeningSchedules.dueDate)).limit(25),
      this.db.select().from(screeningResults).where(eq(screeningResults.patientId, patientId)).orderBy(desc(screeningResults.performedDate)).limit(20),
      this.db.select().from(documentExtractions).where(and(eq(documentExtractions.patientId, patientId), inArray(documentExtractions.status, ['completed', 'partial']))).orderBy(desc(documentExtractions.processedAt)).limit(12),
      this.db.select().from(menstrualHistory).where(eq(menstrualHistory.patientId, patientId)).limit(1),
      this.db.select().from(sexualHistory).where(eq(sexualHistory.patientId, patientId)).limit(1),
      this.db.select().from(gynecologicalSurgeries).where(eq(gynecologicalSurgeries.patientId, patientId)).orderBy(desc(gynecologicalSurgeries.surgeryDate)).limit(20),
      this.db.select().from(contraceptiveHistory).where(eq(contraceptiveHistory.patientId, patientId)).orderBy(desc(contraceptiveHistory.startDate)).limit(20),
      this.db.select().from(familyHistory).where(eq(familyHistory.patientId, patientId)).limit(30),
      this.db.select().from(reproductiveSummary).where(eq(reproductiveSummary.patientId, patientId)).limit(1),
      this.db.select().from(pregnancies).where(eq(pregnancies.patientId, patientId)).orderBy(desc(pregnancies.createdAt)).limit(10),
    ])

    const patient = patientRows[0]
    if (!patient) return null

    const pregnancyIds = pregnancyRows.map((row) => row.id)
    let prenatalRows: any[] = []
    let fetalRows: any[] = []
    let postpartumRows: any[] = []

    if (pregnancyIds.length > 0) {
      ;[prenatalRows, fetalRows, postpartumRows] = await Promise.all([
        this.db.select().from(prenatalVisits).where(inArray(prenatalVisits.pregnancyId, pregnancyIds)).orderBy(desc(prenatalVisits.visitDate)).limit(15),
        this.db.select().from(fetalMeasurements).where(inArray(fetalMeasurements.pregnancyId, pregnancyIds)).orderBy(desc(fetalMeasurements.measurementDate)).limit(10),
        this.db.select().from(postpartumCarePlans).where(inArray(postpartumCarePlans.pregnancyId, pregnancyIds)).orderBy(desc(postpartumCarePlans.createdAt)).limit(5),
      ])
    }

    const dossierText = capDossier([
      formatBasic(patient),
      formatAllergies(allergyRows),
      formatDiseases(diseaseRows),
      formatMedications(medicationRows),
      formatPrescriptions(prescriptionRows),
      formatLabs(labRows),
      formatVitals(vitalRows),
      formatVisits(visitRows),
      formatNotes(noteRows),
      formatVisitDiagnoses(diagnosisRows),
      formatTreatmentPlans(planRows),
      formatReproductive({
        summary: summaryRows[0],
        menstrual: menstrualRows[0],
        sexual: sexualRows[0],
        surgeries: surgeryRows,
        contraceptives: contraceptiveRows,
        familyHistory: familyRows,
      }),
      formatObstetric({
        pregnancies: pregnancyRows,
        prenatalVisits: prenatalRows,
        fetalMeasurements: fetalRows,
        postpartum: postpartumRows,
      }),
      formatScreenings(scheduleRows, resultRows),
      formatVaccinations(vaccinationRows),
      formatAssessments(assessmentRows),
      formatDocumentExtractions(extractionRows),
    ].filter(Boolean).join('\n\n'))

    return { dossierText }
  }
}
