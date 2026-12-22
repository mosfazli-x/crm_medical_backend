import type { LabPanelKey, LabTrimester } from './lab-intelligence.types'

export interface LabCatalogueRange {
  low: number | null
  high: number | null
  highExclusive?: boolean
  source: string
}

export interface LabCriticalThresholds {
  low: number | null
  high: number | null
  source: string
}

export interface LabUnitConversion {
  factor: number
  offset?: number
}

export interface LabTestDefinition {
  key: string
  nameEn: string
  nameFa: string
  panel: LabPanelKey
  category: string
  aliases: string[]
  canonicalUnit: string | null
  unitAliases: string[]
  unitConversions: Record<string, LabUnitConversion>
  valueKind: 'numeric' | 'qualitative'
  normalValues?: string[]
  abnormalValues?: string[]
  generalRange?: LabCatalogueRange | null
  pregnancyRanges?: Partial<Record<LabTrimester | 'any', LabCatalogueRange>>
  critical?: LabCriticalThresholds
  noteFa?: string
}

export const LAB_PANEL_ORDER: LabPanelKey[] = [
  'cbc',
  'iron',
  'glycemic',
  'thyroid',
  'urinalysis',
  'pregnancy',
  'other',
]

export const LAB_PANEL_LABELS_FA: Record<LabPanelKey, string> = {
  cbc: 'شمارش کامل خون',
  iron: 'ذخایر و متابولیسم آهن',
  glycemic: 'قند و دیابت',
  thyroid: 'تیروئید',
  urinalysis: 'آنالیز ادرار',
  pregnancy: 'آزمایش‌های بارداری',
  other: 'سایر آزمایش‌ها',
}

const QUALITATIVE_NORMAL_NEGATIVE = [
  'negative',
  'neg',
  'nil',
  'absent',
  'normal',
  'nonsignificant',
  'non significant',
  'none',
  'not detected',
  'منفی',
  'طبیعی',
  'بدون',
]

const QUALITATIVE_ABNORMAL_POSITIVE = [
  'trace',
  'tr',
  '1+',
  '+1',
  '2+',
  '+2',
  '3+',
  '+3',
  '4+',
  '+4',
  'positive',
  'pos',
  'detected',
  'present',
  'مثبت',
  'وجود دارد',
]

export const LAB_TEST_CATALOGUE: LabTestDefinition[] = [
  {
    key: 'hemoglobin',
    nameEn: 'Hemoglobin',
    nameFa: 'هموگلوبین',
    panel: 'cbc',
    category: 'hematology',
    aliases: ['hemoglobin', 'haemoglobin', 'hgb', 'hb', 'هموگلوبین', 'هموگلوبین خون'],
    canonicalUnit: 'g/dL',
    unitAliases: ['g/dl', 'gr/dl', 'gram/dl'],
    unitConversions: {
      'g/l': { factor: 0.1 },
      'gr/l': { factor: 0.1 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 12,
      high: 15.5,
      source: 'محدوده مرجع عمومی بزرگسالان زن غیرباردار (12.0–15.5 g/dL)',
    },
    pregnancyRanges: {
      1: {
        low: 11,
        high: null,
        source: 'آستانه کم‌خونی سه‌ماهه اول بارداری: Hb < 11.0 g/dL (ACOG)',
      },
      2: {
        low: 10.5,
        high: null,
        source: 'آستانه کم‌خونی سه‌ماهه دوم بارداری: Hb < 10.5 g/dL (ACOG)',
      },
      3: {
        low: 11,
        high: null,
        source: 'آستانه کم‌خونی سه‌ماهه سوم بارداری: Hb < 11.0 g/dL (ACOG)',
      },
    },
    critical: {
      low: 7,
      high: 20,
      source: 'آستانه هشدار بحرانی هموگلوبین: < 7.0 یا > 20.0 g/dL',
    },
  },
  {
    key: 'hematocrit',
    nameEn: 'Hematocrit',
    nameFa: 'هماتوکریت',
    panel: 'cbc',
    category: 'hematology',
    aliases: ['hematocrit', 'haematocrit', 'hct', 'pcv', 'هماتوکریت'],
    canonicalUnit: '%',
    unitAliases: ['%', 'percent'],
    unitConversions: {},
    valueKind: 'numeric',
    generalRange: {
      low: 36,
      high: 46,
      source: 'محدوده مرجع عمومی بزرگسالان زن غیرباردار (36–46%)',
    },
    pregnancyRanges: {
      1: {
        low: 33,
        high: null,
        source: 'آستانه کم‌خونی سه‌ماهه اول بارداری: Hct < 33% (ACOG)',
      },
      2: {
        low: 32,
        high: null,
        source: 'آستانه کم‌خونی سه‌ماهه دوم بارداری: Hct < 32% (ACOG)',
      },
      3: {
        low: 33,
        high: null,
        source: 'آستانه کم‌خونی سه‌ماهه سوم بارداری: Hct < 33% (ACOG)',
      },
    },
  },
  {
    key: 'wbc',
    nameEn: 'White blood cell count',
    nameFa: 'گلبول سفید',
    panel: 'cbc',
    category: 'hematology',
    aliases: [
      'wbc',
      'white blood cell',
      'white blood cell count',
      'white blood cells',
      'leukocyte count',
      'leukocytes',
      'گلبول سفید',
      'گلبول‌های سفید',
      'تعداد گلبول سفید',
    ],
    canonicalUnit: '×10⁹/L',
    unitAliases: ['x10^9/l', '10^9/l', '10*9/l', 'k/ul', 'k/µl'],
    unitConversions: {
      'cells/ul': { factor: 0.001 },
      'cells/mm3': { factor: 0.001 },
      '/ul': { factor: 0.001 },
      '/mm3': { factor: 0.001 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 4,
      high: 11,
      source: 'محدوده مرجع عمومی بزرگسالان (4.0–11.0 ×10⁹/L)',
    },
    noteFa: 'در بارداری ممکن است لکوسیتوز فیزیولوژیک وجود داشته باشد؛ این محدوده عمومی است.',
  },
  {
    key: 'platelets',
    nameEn: 'Platelet count',
    nameFa: 'پلاکت',
    panel: 'cbc',
    category: 'hematology',
    aliases: ['platelet', 'platelets', 'platelet count', 'plt', 'thrombocyte count', 'پلاکت', 'تعداد پلاکت'],
    canonicalUnit: '×10⁹/L',
    unitAliases: ['x10^9/l', '10^9/l', '10*9/l', 'k/ul', 'k/µl'],
    unitConversions: {
      'cells/ul': { factor: 0.001 },
      'cells/mm3': { factor: 0.001 },
      '/ul': { factor: 0.001 },
      '/mm3': { factor: 0.001 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 150,
      high: 450,
      source: 'محدوده مرجع عمومی بزرگسالان (150–450 ×10⁹/L)',
    },
    critical: {
      low: 50,
      high: 1000,
      source: 'آستانه هشدار بحرانی پلاکت: < 50 یا > 1000 ×10⁹/L',
    },
  },
  {
    key: 'mcv',
    nameEn: 'Mean corpuscular volume',
    nameFa: 'حجم متوسط گلبول قرمز',
    panel: 'cbc',
    category: 'hematology',
    aliases: ['mcv', 'mean corpuscular volume', 'حجم متوسط گلبول قرمز', 'حجم متوسط گلبول‌های قرمز'],
    canonicalUnit: 'fL',
    unitAliases: ['fl', 'femtoliter'],
    unitConversions: {},
    valueKind: 'numeric',
    generalRange: {
      low: 80,
      high: 100,
      source: 'محدوده مرجع عمومی بزرگسالان (80–100 fL)',
    },
  },
  {
    key: 'ferritin',
    nameEn: 'Ferritin',
    nameFa: 'فریتین',
    panel: 'iron',
    category: 'biochemistry',
    aliases: ['ferritin', 'serum ferritin', 'فریتین', 'فریتین سرم'],
    canonicalUnit: 'ng/mL',
    unitAliases: ['ng/ml', 'ug/l', 'µg/l', 'mcg/l'],
    unitConversions: {},
    valueKind: 'numeric',
    generalRange: {
      low: 15,
      high: 150,
      source: 'محدوده مرجع عمومی بزرگسالان زن (15–150 ng/mL)',
    },
    pregnancyRanges: {
      any: {
        low: 30,
        high: null,
        source: 'آستانه کمبود ذخایر آهن در بارداری: فریتین < 30 ng/mL (WHO)',
      },
    },
  },
  {
    key: 'serum_iron',
    nameEn: 'Serum iron',
    nameFa: 'آهن سرم',
    panel: 'iron',
    category: 'biochemistry',
    aliases: ['serum iron', 'iron', 'iron serum', 'fe', 'آهن سرم', 'آهن'],
    canonicalUnit: 'µg/dL',
    unitAliases: ['ug/dl', 'µg/dl', 'mcg/dl'],
    unitConversions: {
      'umol/l': { factor: 5.587 },
      'µmol/l': { factor: 5.587 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 60,
      high: 170,
      source: 'محدوده مرجع عمومی بزرگسالان زن (60–170 µg/dL)',
    },
  },
  {
    key: 'tibc',
    nameEn: 'Total iron binding capacity',
    nameFa: 'ظرفیت اتصال آهن',
    panel: 'iron',
    category: 'biochemistry',
    aliases: ['tibc', 'total iron binding capacity', 'ظرفیت اتصال آهن', 'ظرفیت کل اتصال آهن'],
    canonicalUnit: 'µg/dL',
    unitAliases: ['ug/dl', 'µg/dl', 'mcg/dl'],
    unitConversions: {
      'umol/l': { factor: 5.587 },
      'µmol/l': { factor: 5.587 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 240,
      high: 450,
      source: 'محدوده مرجع عمومی بزرگسالان (240–450 µg/dL)',
    },
  },
  {
    key: 'transferrin_saturation',
    nameEn: 'Transferrin saturation',
    nameFa: 'اشباع ترانسفرین',
    panel: 'iron',
    category: 'biochemistry',
    aliases: ['transferrin saturation', 'tsat', 'iron saturation', 'اشباع ترانسفرین', 'درصد اشباع ترانسفرین'],
    canonicalUnit: '%',
    unitAliases: ['%', 'percent'],
    unitConversions: {},
    valueKind: 'numeric',
    generalRange: {
      low: 20,
      high: 50,
      source: 'محدوده مرجع عمومی بزرگسالان (20–50%)',
    },
  },
  {
    key: 'fasting_glucose',
    nameEn: 'Fasting plasma glucose',
    nameFa: 'قند خون ناشتا',
    panel: 'glycemic',
    category: 'biochemistry',
    aliases: [
      'fbs',
      'fasting blood sugar',
      'fasting blood glucose',
      'fasting glucose',
      'fasting plasma glucose',
      'fpg',
      'glucose fasting',
      'قند خون ناشتا',
      'قند ناشتا',
      'گلوکز ناشتا',
    ],
    canonicalUnit: 'mg/dL',
    unitAliases: ['mg/dl'],
    unitConversions: {
      'mmol/l': { factor: 18.0182 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 70,
      high: 99,
      source: 'محدوده مرجع عمومی ناشتا (70–99 mg/dL)',
    },
    pregnancyRanges: {
      any: {
        low: 70,
        high: 92,
        highExclusive: true,
        source: 'آستانه تشخیص دیابت بارداری: گلوکز ناشتا ≥ 92 mg/dL (IADPSG/ADA)',
      },
    },
    critical: {
      low: 54,
      high: 250,
      source: 'آستانه هشدار بحرانی گلوکز: < 54 یا > 250 mg/dL',
    },
    noteFa: 'در بارداری، آستانه ۹۲ mg/dL یک آستانه تشخیصی است و محدوده مرجع عمومی نیست.',
  },
  {
    key: 'ogtt_1h',
    nameEn: 'OGTT 1-hour glucose',
    nameFa: 'قند یک ساعت پس از OGTT',
    panel: 'glycemic',
    category: 'biochemistry',
    aliases: [
      'ogtt 1h',
      'ogtt 1 hour',
      'ogtt 1-hour',
      '1-hour ogtt',
      '1 hour ogtt',
      '1h ogtt',
      'glucose 1h',
      'قند ۱ ساعت',
      'قند یک ساعت',
      'ogt 1 ساعت',
    ],
    canonicalUnit: 'mg/dL',
    unitAliases: ['mg/dl'],
    unitConversions: {
      'mmol/l': { factor: 18.0182 },
    },
    valueKind: 'numeric',
    generalRange: null,
    pregnancyRanges: {
      any: {
        low: null,
        high: 180,
        highExclusive: true,
        source: 'آستانه ۷۵گرم OGTT یک‌ساعته بارداری ≥ 180 mg/dL (IADPSG/ADA)',
      },
    },
  },
  {
    key: 'ogtt_2h',
    nameEn: 'OGTT 2-hour glucose',
    nameFa: 'قند دو ساعت پس از OGTT',
    panel: 'glycemic',
    category: 'biochemistry',
    aliases: [
      'ogtt 2h',
      'ogtt 2 hour',
      'ogtt 2-hour',
      '2-hour ogtt',
      '2 hour ogtt',
      '2h ogtt',
      'glucose 2h',
      'قند ۲ ساعت',
      'قند دو ساعت',
    ],
    canonicalUnit: 'mg/dL',
    unitAliases: ['mg/dl'],
    unitConversions: {
      'mmol/l': { factor: 18.0182 },
    },
    valueKind: 'numeric',
    generalRange: null,
    pregnancyRanges: {
      any: {
        low: null,
        high: 153,
        highExclusive: true,
        source: 'آستانه ۷۵گرم OGTT دوساعته بارداری ≥ 153 mg/dL (IADPSG/ADA)',
      },
    },
  },
  {
    key: 'hba1c',
    nameEn: 'HbA1c',
    nameFa: 'هموگلوبین گلیکوزیله',
    panel: 'glycemic',
    category: 'biochemistry',
    aliases: ['hba1c', 'a1c', 'hemoglobin a1c', 'glycated hemoglobin', 'هموگلوبین گلیکوزیله', 'هموگلوبین A1C'],
    canonicalUnit: '%',
    unitAliases: ['%', 'percent', 'ngsp'],
    unitConversions: {
      'mmol/mol': { factor: 0.09148, offset: 2.152 },
      'mmol/mol ifcc': { factor: 0.09148, offset: 2.152 },
      ifcc: { factor: 0.09148, offset: 2.152 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 4,
      high: 5.6,
      source: 'محدوده مرجع عمومی بزرگسالان غیرباردار (4.0–5.6%)',
    },
    noteFa: 'HbA1c برای غربالگری یا تشخیص دیابت بارداری کافی نیست و محدوده بارداری اختصاصی ندارد.',
  },
  {
    key: 'tsh',
    nameEn: 'TSH',
    nameFa: 'TSH',
    panel: 'thyroid',
    category: 'hormone',
    aliases: ['tsh', 'thyroid stimulating hormone', 'thyrotropin', 'هورمون محرک تیروئید', 'tsh سرم'],
    canonicalUnit: 'mIU/L',
    unitAliases: ['miu/l', 'uiu/ml', 'µiu/ml', 'miu/ml', 'mu/l'],
    unitConversions: {},
    valueKind: 'numeric',
    generalRange: {
      low: 0.4,
      high: 4,
      source: 'محدوده مرجع عمومی بزرگسالان غیرباردار (0.4–4.0 mIU/L)',
    },
    pregnancyRanges: {
      1: {
        low: 0.1,
        high: 2.5,
        source: 'محدوده سه‌ماهه اول بارداری (0.1–2.5 mIU/L؛ Endocrine Society)',
      },
      2: {
        low: 0.2,
        high: 3,
        source: 'محدوده سه‌ماهه دوم بارداری (0.2–3.0 mIU/L؛ Endocrine Society)',
      },
      3: {
        low: 0.3,
        high: 3,
        source: 'محدوده سه‌ماهه سوم بارداری (0.3–3.0 mIU/L؛ Endocrine Society)',
      },
    },
    noteFa: 'محدوده‌های بارداری تقریبی‌اند و ممکن است بر اساس کیت آزمایشگاه و جمعیت متفاوت باشند.',
  },
  {
    key: 'free_t4',
    nameEn: 'Free T4',
    nameFa: 'تیروکسین آزاد',
    panel: 'thyroid',
    category: 'hormone',
    aliases: ['free t4', 'ft4', 'free thyroxine', 'تیروکسین آزاد', 't4 آزاد'],
    canonicalUnit: 'ng/dL',
    unitAliases: ['ng/dl'],
    unitConversions: {
      'pmol/l': { factor: 0.0777 },
    },
    valueKind: 'numeric',
    generalRange: {
      low: 0.8,
      high: 1.8,
      source: 'محدوده مرجع عمومی بزرگسالان (0.8–1.8 ng/dL)',
    },
    noteFa: 'محدوده Free T4 در بارداری به کیت و روش آزمایشگاه وابسته است.',
  },
  {
    key: 'urine_protein',
    nameEn: 'Urine protein',
    nameFa: 'پروتئین ادرار',
    panel: 'urinalysis',
    category: 'urinalysis',
    aliases: ['urine protein', 'protein urine', 'proteinuria', 'urine protein dipstick', 'پروتئین ادرار', 'پروتئین ادرار تصادفی'],
    canonicalUnit: null,
    unitAliases: [],
    unitConversions: {},
    valueKind: 'qualitative',
    normalValues: QUALITATIVE_NORMAL_NEGATIVE,
    abnormalValues: QUALITATIVE_ABNORMAL_POSITIVE,
  },
  {
    key: 'urine_glucose',
    nameEn: 'Urine glucose',
    nameFa: 'گلوکز ادرار',
    panel: 'urinalysis',
    category: 'urinalysis',
    aliases: ['urine glucose', 'glucose urine', 'glucosuria', 'urine sugar', 'قند ادرار', 'گلوکز ادرار'],
    canonicalUnit: null,
    unitAliases: [],
    unitConversions: {},
    valueKind: 'qualitative',
    normalValues: QUALITATIVE_NORMAL_NEGATIVE,
    abnormalValues: QUALITATIVE_ABNORMAL_POSITIVE,
  },
  {
    key: 'urine_nitrite',
    nameEn: 'Urine nitrite',
    nameFa: 'نیتریت ادرار',
    panel: 'urinalysis',
    category: 'urinalysis',
    aliases: ['urine nitrite', 'nitrite', 'nitrite urine', 'نیتریت ادرار', 'نیتریت'],
    canonicalUnit: null,
    unitAliases: [],
    unitConversions: {},
    valueKind: 'qualitative',
    normalValues: QUALITATIVE_NORMAL_NEGATIVE,
    abnormalValues: QUALITATIVE_ABNORMAL_POSITIVE,
  },
  {
    key: 'urine_leukocyte_esterase',
    nameEn: 'Urine leukocyte esterase',
    nameFa: 'لکوسیت استراز ادرار',
    panel: 'urinalysis',
    category: 'urinalysis',
    aliases: ['urine leukocyte esterase', 'leukocyte esterase', 'le', 'esterase', 'لکوسیت استراز ادرار', 'لکوسیت استراز'],
    canonicalUnit: null,
    unitAliases: [],
    unitConversions: {},
    valueKind: 'qualitative',
    normalValues: QUALITATIVE_NORMAL_NEGATIVE,
    abnormalValues: QUALITATIVE_ABNORMAL_POSITIVE,
  },
  {
    key: 'urine_culture',
    nameEn: 'Urine culture',
    nameFa: 'کشت ادرار',
    panel: 'urinalysis',
    category: 'microbiology',
    aliases: ['urine culture', 'urine culture result', 'u culture', 'کشت ادرار', 'نتیجه کشت ادرار'],
    canonicalUnit: null,
    unitAliases: [],
    unitConversions: {},
    valueKind: 'qualitative',
    normalValues: [...QUALITATIVE_NORMAL_NEGATIVE, 'no growth', 'sterile', 'no bacterial growth', 'بدون رشد', 'استریل'],
    abnormalValues: [
      ...QUALITATIVE_ABNORMAL_POSITIVE,
      'growth',
      'bacterial growth',
      'e coli',
      'e. coli',
      'escherichia coli',
      'klebsiella',
      'enterococcus',
      'group b strep',
      'group b streptococcus',
      'staph',
      'staphylococcus',
      'mixed flora',
      'رشد باکتری',
      'اشریشیا کلی',
    ],
  },
]

export const LAB_TEST_DEFINITIONS_BY_KEY = new Map(
  LAB_TEST_CATALOGUE.map((definition) => [definition.key, definition]),
)

export function normalizeLabText(value: string | null | undefined): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u064a\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/[()\[\]{}_\-–—/\\:;,.'"`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeLabUnit(value: string | null | undefined): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[µμ]/g, 'u')
    .replace(/×/g, 'x')
    .replace(/⁹/g, '9')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, '')
    .replace(/[*^]/g, '')
    .trim()
}

const NORMALIZED_ALIAS_INDEX: Array<{ alias: string; definition: LabTestDefinition }> = LAB_TEST_CATALOGUE
  .flatMap((definition) =>
    [definition.key, definition.nameEn, ...definition.aliases].map((alias) => ({
      alias: normalizeLabText(alias),
      definition,
    })),
  )
  .filter((entry) => entry.alias.length >= 2)
  .sort((a, b) => b.alias.length - a.alias.length)

const NORMALIZED_UNIT_INDEX = new Map(
  LAB_TEST_CATALOGUE.map((definition) => [
    definition.key,
    new Map(
      [
        ...(definition.canonicalUnit ? [definition.canonicalUnit] : []),
        ...definition.unitAliases,
      ].map((unit) => [normalizeLabUnit(unit), unit]),
    ),
  ]),
)

export function findLabTestDefinition(
  testName: string | null | undefined,
  testCode?: string | null,
): LabTestDefinition | null {
  const normalizedName = normalizeLabText(testName)
  const normalizedCode = normalizeLabText(testCode)

  if (normalizedCode) {
    const byCode = NORMALIZED_ALIAS_INDEX.find(
      (entry) => entry.alias === normalizedCode || normalizeLabText(entry.definition.key) === normalizedCode,
    )
    if (byCode) return byCode.definition
  }

  if (!normalizedName) return null

  const exact = NORMALIZED_ALIAS_INDEX.find((entry) => entry.alias === normalizedName)
  if (exact) return exact.definition

  return (
    NORMALIZED_ALIAS_INDEX.find((entry) => {
      if (entry.alias.length < 3) return false
      return ` ${normalizedName} `.includes(` ${entry.alias} `)
    })?.definition ?? null
  )
}

export function isKnownLabUnit(definition: LabTestDefinition, unit: string | null | undefined): boolean {
  const normalized = normalizeLabUnit(unit)
  if (!normalized) return false
  const aliases = NORMALIZED_UNIT_INDEX.get(definition.key)
  if (aliases?.has(normalized)) return true
  return Boolean(definition.unitConversions[normalized])
}

export function convertToCanonicalUnit(
  definition: LabTestDefinition,
  value: number,
  unit: string | null | undefined,
): { value: number; unit: string } | null {
  if (!definition.canonicalUnit) return null
  const normalized = normalizeLabUnit(unit)
  if (!normalized) return null

  const aliases = NORMALIZED_UNIT_INDEX.get(definition.key)
  if (aliases?.has(normalized)) {
    return { value, unit: definition.canonicalUnit }
  }

  const conversion = definition.unitConversions[normalized]
  if (!conversion) return null
  return {
    value: value * conversion.factor + (conversion.offset ?? 0),
    unit: definition.canonicalUnit,
  }
}

export function getCatalogueRange(
  definition: LabTestDefinition,
  pregnancyStatus: 'pregnant' | 'not_pregnant' | 'unknown',
  trimester: LabTrimester | null,
): {
  range: LabCatalogueRange
  sourceType: 'catalogue_pregnancy' | 'catalogue_general'
} | null {
  if (pregnancyStatus === 'pregnant') {
    const pregnancyRange =
      (trimester ? definition.pregnancyRanges?.[trimester] : undefined) ??
      definition.pregnancyRanges?.any
    if (pregnancyRange) {
      return { range: pregnancyRange, sourceType: 'catalogue_pregnancy' }
    }
  }

  if (definition.generalRange) {
    return { range: definition.generalRange, sourceType: 'catalogue_general' }
  }

  return null
}
