export type LabPregnancyStatus = 'pregnant' | 'not_pregnant' | 'unknown'

export type LabTrimester = 1 | 2 | 3

export type LabPanelKey =
  | 'cbc'
  | 'iron'
  | 'glycemic'
  | 'thyroid'
  | 'urinalysis'
  | 'pregnancy'
  | 'other'

export type LabResultStatus = 'normal' | 'low' | 'high' | 'abnormal' | 'unknown'

export type LabRangeSource =
  | 'reported'
  | 'catalogue_pregnancy'
  | 'catalogue_general'
  | 'qualitative'
  | 'none'

export type LabTrendDirection = 'up' | 'down' | 'stable' | 'unknown'

export type LabCriticalKind = 'low' | 'high' | null

export interface LabIntelligenceContext {
  pregnancyStatus: LabPregnancyStatus
  pregnancyStatusSource: 'explicit' | 'record' | 'none'
  gestationalAgeWeeks: number | null
  gestationalAgeDays: number | null
  trimester: LabTrimester | null
  referenceDate: string
  recentDiagnoses: string[]
}

export interface LabReferenceRange {
  low: number | null
  high: number | null
  highExclusive: boolean
  unit: string | null
  label: string
  source: string
  sourceType: LabRangeSource
}

export interface LabTrendPoint {
  resultId: string
  date: string
  value: number
  displayValue: string
  status: LabResultStatus
}

export interface LabTrendSummary {
  direction: LabTrendDirection
  previousValue: number | null
  previousDate: string | null
  delta: number | null
  percentChange: number | null
  crossedReference: boolean
  pointCount: number
  points: LabTrendPoint[]
}

export interface LabEvaluatedResult {
  resultId: string
  testKey: string
  canonicalName: string
  nameFa: string
  displayName: string
  panel: LabPanelKey
  category: string | null
  performedDate: string
  rawValue: string | null
  displayValue: string
  numericValue: number | null
  canonicalValue: number | null
  unit: string | null
  canonicalUnit: string | null
  status: LabResultStatus
  abnormal: boolean
  critical: boolean
  criticalKind: LabCriticalKind
  criticalSource: string | null
  referenceRange: LabReferenceRange
  reportedRange: LabReferenceRange | null
  rangeNote: string | null
  flags: string[]
  notes: string | null
  trend: LabTrendSummary | null
  reviewStatus: string | null
  isCriticalFlag: boolean
  criticalAcknowledgedAt: string | null
}

export interface LabPanelSummary {
  key: LabPanelKey
  label: string
  results: LabEvaluatedResult[]
  abnormalCount: number
  criticalCount: number
}

export interface LabCriticalAlert {
  id: string
  resultId: string
  testKey: string
  testName: string
  nameFa: string
  value: string
  unit: string | null
  kind: 'low' | 'high' | 'manual'
  source: string
  message: string
  detectedBy: 'threshold' | 'manual_flag'
  requiresAcknowledgment: boolean
  acknowledgedAt: string | null
}

export interface LabWarning {
  code: string
  message: string
  resultId: string | null
}

export interface LabDeterministicSummary {
  totalResults: number
  evaluatedResults: number
  normal: number
  low: number
  high: number
  abnormal: number
  unknown: number
  critical: number
  trendsAvailable: number
}

export interface LabDeterministicResult {
  context: LabIntelligenceContext
  panels: LabPanelSummary[]
  results: LabEvaluatedResult[]
  alerts: LabCriticalAlert[]
  warnings: LabWarning[]
  summary: LabDeterministicSummary
  generatedAt: string
}

export interface LabAiPanelInterpretation {
  panelKey: LabPanelKey
  interpretation: string
  keyFindings: string[]
  followUpConsiderations: string[]
}

export interface LabAiInterpretation {
  clinicalSummary: string
  panelInterpretations: LabAiPanelInterpretation[]
  crossPanelConsiderations: string[]
  patientExplanation: string
  limitations: string[]
  warnings: string[]
}

export type LabAiStatus = 'ok' | 'disabled' | 'unavailable' | 'failed' | 'not_needed'

export interface LabIntelligenceAiMeta {
  status: LabAiStatus
  provider: string | null
  model: string | null
  promptVersion: string
  error: string | null
}

export type LabAnalysisReviewStatus =
  | 'pending_review'
  | 'edited'
  | 'approved'
  | 'dismissed'

export interface LabIntelligenceAnalysisView {
  id: string
  patientId: string
  resultIds: string[]
  inputFingerprint: string
  context: LabIntelligenceContext
  deterministic: LabDeterministicResult
  ai: LabIntelligenceAiMeta
  aiInterpretation: LabAiInterpretation | null
  report: LabAiInterpretation
  doctorNote: string | null
  status: LabAnalysisReviewStatus
  reviewedAt: string | null
  reviewedById: string | null
  approvedAt: string | null
  approvedById: string | null
  dismissalReason: string | null
  generatedAt: string
  createdAt: string
  updatedAt: string
}
