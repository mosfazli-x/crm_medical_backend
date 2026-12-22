import { z } from 'zod'
import { LAB_PANEL_ORDER } from './lab-intelligence.catalogue'

export const LAB_INTELLIGENCE_PREGNANCY_STATUSES = ['pregnant', 'not_pregnant', 'unknown'] as const
export const LAB_INTELLIGENCE_REVIEW_STATUSES = ['edited', 'approved', 'dismissed'] as const

const OptionalUuidSchema = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? null : value),
  z.string().uuid('شناسه نامعتبر است').nullable().optional(),
)

const OptionalNonNegativeInt = (max: number, message: string) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : value),
    z.coerce.number().int(message).min(0, message).max(max, message).nullable().optional(),
  )

export const AnalyzeLabIntelligenceSchema = z
  .object({
    patientId: z.string().uuid('شناسه بیمار نامعتبر است'),
    resultIds: z
      .array(z.string().uuid('شناسه نتیجه آزمایش نامعتبر است'))
      .max(100, 'حداکثر ۱۰۰ نتیجه آزمایش قابل انتخاب است')
      .optional(),
    pregnancyStatus: z.enum(LAB_INTELLIGENCE_PREGNANCY_STATUSES).optional().nullable(),
    gestationalAgeWeeks: OptionalNonNegativeInt(45, 'سن بارداری باید بین ۰ تا ۴۵ هفته باشد'),
    gestationalAgeDays: OptionalNonNegativeInt(6, 'روزهای سن بارداری باید بین ۰ تا ۶ روز باشد'),
    referenceDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ مرجع باید به شکل YYYY-MM-DD باشد')
      .optional()
      .nullable(),
    forceRefresh: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.gestationalAgeDays !== null &&
      value.gestationalAgeDays !== undefined &&
      (value.gestationalAgeWeeks === null || value.gestationalAgeWeeks === undefined)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['gestationalAgeWeeks'],
        message: 'برای ثبت روزهای سن بارداری، هفته‌های بارداری نیز الزامی است',
      })
    }
    const hasGa =
      (value.gestationalAgeWeeks !== null && value.gestationalAgeWeeks !== undefined) ||
      (value.gestationalAgeDays !== null && value.gestationalAgeDays !== undefined)
    if (hasGa && value.pregnancyStatus !== 'pregnant') {
      ctx.addIssue({
        code: 'custom',
        path: ['gestationalAgeWeeks'],
        message: 'برای ثبت سن بارداری، وضعیت بارداری باید «باردار» باشد',
      })
    }
  })

export type AnalyzeLabIntelligenceDto = z.infer<typeof AnalyzeLabIntelligenceSchema>

const aiStringArray = (maxItems: number, maxLength: number) =>
  z.array(z.string().trim().max(maxLength)).max(maxItems)

const PanelKeySchema = z.enum(LAB_PANEL_ORDER as [string, ...string[]])

export const LabAiInterpretationSchema = z.object({
  clinicalSummary: z.string().trim().min(1, 'خلاصه بالینی الزامی است').max(6000),
  panelInterpretations: z
    .array(
      z.object({
        panelKey: PanelKeySchema,
        interpretation: z.string().trim().min(1, 'تفسیر پنل الزامی است').max(3000),
        keyFindings: aiStringArray(12, 600),
        followUpConsiderations: aiStringArray(8, 600),
      }),
    )
    .max(10),
  crossPanelConsiderations: aiStringArray(10, 800),
  patientExplanation: z.string().trim().min(1, 'توضیح بیمار الزامی است').max(6000),
  limitations: aiStringArray(12, 600),
  warnings: aiStringArray(12, 600),
})

export type LabAiInterpretationInput = z.infer<typeof LabAiInterpretationSchema>

export const ReviewLabIntelligenceSchema = z
  .object({
    status: z.enum(LAB_INTELLIGENCE_REVIEW_STATUSES),
    report: LabAiInterpretationSchema.optional(),
    doctorNote: z.string().max(4000, 'یادداشت پزشک حداکثر ۴۰۰۰ نویسه است').optional(),
    dismissalReason: z.string().max(1000, 'دلیل رد حداکثر ۱۰۰۰ نویسه است').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'dismissed' && !value.dismissalReason?.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['dismissalReason'],
        message: 'برای رد تحلیل، ثبت دلیل الزامی است',
      })
    }
    if (
      value.status === 'edited' &&
      !value.report &&
      (value.doctorNote === undefined || value.doctorNote.trim() === '')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['report'],
        message: 'برای ویرایش، گزارش یا یادداشت پزشک را وارد کنید',
      })
    }
  })

export type ReviewLabIntelligenceDto = z.infer<typeof ReviewLabIntelligenceSchema>
