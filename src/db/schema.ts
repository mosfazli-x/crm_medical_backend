import { pgTable, uuid, serial, varchar, char, date, text, timestamp, boolean, integer, jsonb, decimal, real, bigint, primaryKey, check, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm'

export const patients = pgTable('patients', {
    id: uuid('id').primaryKey().defaultRandom(),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    nationalId: char('national_id', { length: 10 }).unique(),
    isForeign: boolean('is_foreign').default(false),
    nationality: varchar('nationality', { length: 100 }),
    insuranceCode: varchar('insurance_code', { length: 50 }),
    insuranceType: varchar('insurance_type', { length: 50 }),
    birthDate: date('birth_date'),
    birthDateExact: boolean('birth_date_exact'),
    phone: varchar('phone', { length: 20 }),
    address: text('address'),
    maritalStatus: varchar('marital_status', { length: 20 }),
    smoking: varchar('smoking', { length: 20 }),
    bmi: decimal('bmi', { precision: 5, scale: 2 }),
    exercise: varchar('exercise', { length: 50 }),
    alcohol: varchar('alcohol', { length: 20 }),
    confidentialNotes: text('confidential_notes'),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
    isDeleted: boolean('is_deleted').default(false),
    deletedAt: timestamp('deleted_at'),
}, (table) => ({
    phoneIdx: sql`CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone)`,
    deletedIdx: sql`CREATE INDEX IF NOT EXISTS idx_patients_deleted ON patients(is_deleted)`,
    nameIdx: sql`CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(first_name, last_name)`,
}));

export const diseases = pgTable('diseases', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    diagnosedAt: date('diagnosed_at'),
    isActive: boolean('is_active').default(true),
    notes: text('notes'),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_diseases_patient ON diseases(patient_id)`,
}));

export const medications = pgTable('medications', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 255 }).notNull(),
    dosage: varchar('dosage', { length: 100 }),
    isCurrent: boolean('is_current').default(true),
    notes: text('notes'),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_medications_patient ON medications(patient_id)`,
}));

export const prescriptions = pgTable('prescriptions', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    doctorId: uuid('doctor_id').notNull().references(() => users.id),
    visitId: uuid('visit_id').references(() => visits.id),
    medicationName: varchar('medication_name', { length: 255 }).notNull(),
    dosage: varchar('dosage', { length: 100 }).notNull(),
    frequency: varchar('frequency', { length: 100 }),
    route: varchar('route', { length: 50 }),
    duration: varchar('duration', { length: 100 }),
    quantity: integer('quantity'),
    refills: integer('refills').default(0),
    instructions: text('instructions'),
    startDate: date('start_date'),
    endDate: date('end_date'),
    isActive: boolean('is_active').default(true),
    discontinuedReason: text('discontinued_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON prescriptions(patient_id)`,
    doctorIdx: sql`CREATE INDEX IF NOT EXISTS idx_prescriptions_doctor ON prescriptions(doctor_id)`,
    visitIdx: sql`CREATE INDEX IF NOT EXISTS idx_prescriptions_visit ON prescriptions(visit_id)`,
    activeIdx: sql`CREATE INDEX IF NOT EXISTS idx_prescriptions_active ON prescriptions(is_active)`,
}));

export const allergies = pgTable('allergies', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'cascade' }),
    substance: varchar('substance', { length: 255 }).notNull(),
    severity: varchar('severity', { length: 20 }),
    createdAt: timestamp('created_at').defaultNow(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_allergies_patient ON allergies(patient_id)`,
}));

export const vaccinations = pgTable('vaccinations', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    vaccineName: varchar('vaccine_name', { length: 200 }).notNull(),
    doseNumber: varchar('dose_number', { length: 50 }),
    dateAdministered: date('date_administered'),
    lotNumber: varchar('lot_number', { length: 100 }),
    manufacturer: varchar('manufacturer', { length: 200 }),
    site: varchar('site', { length: 100 }),
    administeredBy: varchar('administered_by', { length: 200 }),
    nextDoseDate: date('next_dose_date'),
    status: varchar('status', { length: 30 }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const visits = pgTable('visits', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    doctorId: uuid('doctor_id').references(() => users.id),

    visitType: varchar('visit_type', { length: 50 }),
    visitReason: varchar('visit_reason', { length: 255 }),
    notes: text('notes'),

    /* ─── Structured clinical documentation (EMR) ─── */
    /** The patient's own words for why they presented. */
    chiefComplaint: varchar('chief_complaint', { length: 500 }),
    /** Narrative of the current problem from onset to presentation. */
    historyOfPresentIllness: text('history_of_present_illness'),
    /** Physical examination findings, system by system. */
    examination: text('examination'),
    /** Reported symptoms, one per line. */
    symptoms: text('symptoms'),
    /** Objective findings / observations recorded during the encounter. */
    findings: text('findings'),
    /** Clinician's overall assessment narrative (diagnoses live in visit_diagnoses). */
    assessment: text('assessment'),
    /** Plan / next steps narrative (SOAP "P"; kept separate from assessment). */
    plan: text('plan'),

    visitDate: timestamp('visit_date').notNull(),
    durationMinutes: integer('duration_minutes').default(30),
    status: varchar('status', { length: 20 }).default('confirmed'),

    /** Scheduled return/follow-up appointment for this patient. */
    nextVisitDate: timestamp('next_visit_date'),
    /** Lead time override for the reminder SMS; NULL falls back to the clinic-wide setting. */
    reminderDaysBefore: integer('reminder_days_before'),
    /** When the reminder was actually delivered. Replaces the old unused boolean flag. */
    reminderSentAt: timestamp('reminder_sent_at'),

    createdAt: timestamp('created_at').defaultNow(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_visits_patient ON visits(patient_id)`,
    doctorIdx: sql`CREATE INDEX IF NOT EXISTS idx_visits_doctor ON visits(doctor_id)`,
    visitDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_visits_date ON visits(visit_date)`,
    // Drives the daily reminder sweep, which only looks at pending follow-ups.
    nextVisitDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_visits_next_visit_date ON visits(next_visit_date) WHERE next_visit_date IS NOT NULL`,
}));

/**
 * Ambient AI scribe sessions: one consultation recording per row, with its
 * transcript, AI draft and explicit doctor approval. Approved sessions are
 * written into the existing visit / vital_signs / visit_diagnoses tables.
 */
export const visitScribeSessions = pgTable('visit_scribe_sessions', {
    id: uuid('id').primaryKey().defaultRandom(),
    visitId: uuid('visit_id').notNull().references(() => visits.id, { onDelete: 'cascade' }),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    createdById: uuid('created_by_id').references(() => users.id),

    /** consented | transcribing | transcribed | extracting | extracted | approved | failed | discarded */
    status: varchar('status', { length: 24 }).notNull().default('consented'),
    language: varchar('language', { length: 10 }).notNull().default('fa'),

    /** Explicit patient consent, captured before any audio is uploaded. */
    consentConfirmed: boolean('consent_confirmed').notNull().default(false),
    consentConfirmedAt: timestamp('consent_confirmed_at').notNull(),
    consentConfirmedById: uuid('consent_confirmed_by_id').references(() => users.id),

    /** Private temporary audio file (never under the public upload root). */
    audioPath: varchar('audio_path', { length: 500 }),
    audioMimeType: varchar('audio_mime_type', { length: 100 }),
    audioSizeBytes: integer('audio_size_bytes'),
    audioDurationMs: integer('audio_duration_ms'),
    audioRetentionUntil: timestamp('audio_retention_until'),
    audioDeletedAt: timestamp('audio_deleted_at'),

    sttProvider: varchar('stt_provider', { length: 40 }),
    sttModel: varchar('stt_model', { length: 120 }),
    sttDurationMs: integer('stt_duration_ms'),
    detectedLanguage: varchar('detected_language', { length: 40 }),
    transcript: text('transcript'),
    originalTranscript: text('original_transcript'),
    transcriptSegments: jsonb('transcript_segments').$type<Array<{ startMs: number; endMs: number; text: string }>>().default([]),
    transcribedAt: timestamp('transcribed_at'),

    extractionProvider: varchar('extraction_provider', { length: 40 }),
    extractionModel: varchar('extraction_model', { length: 120 }),
    extractionPromptVersion: varchar('extraction_prompt_version', { length: 20 }),
    /** Original structured AI output, kept immutable for auditability. */
    aiExtraction: jsonb('ai_extraction').$type<Record<string, unknown> | null>(),
    /** Doctor-editable draft; becomes the source of truth for approval. */
    draft: jsonb('draft').$type<Record<string, unknown> | null>(),
    extractedAt: timestamp('extracted_at'),

    errorStage: varchar('error_stage', { length: 20 }),
    errorCode: varchar('error_code', { length: 60 }),
    errorMessage: text('error_message'),

    approvedAt: timestamp('approved_at'),
    approvedById: uuid('approved_by_id').references(() => users.id),
    approvalResult: jsonb('approval_result').$type<Record<string, unknown> | null>(),
    discardedAt: timestamp('discarded_at'),

    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    visitIdx: index('idx_visit_scribe_sessions_visit').on(table.visitId, table.createdAt),
    patientIdx: index('idx_visit_scribe_sessions_patient').on(table.patientId),
    statusIdx: index('idx_visit_scribe_sessions_status').on(table.status),
    // At most one approved session per visit, so approval can never create
    // duplicate vitals / diagnoses rows even under concurrent requests.
    approvedVisitUq: uniqueIndex('uq_visit_scribe_sessions_approved_visit').on(table.visitId).where(sql`${table.status} = 'approved'`),
}));

export const pregnancies = pgTable('pregnancies', {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id').references(() => patients.id).notNull(),
    gravidaIndex: integer('gravida_index'),
    status: varchar('status', { length: 20 }).notNull().default('completed'),
    lmp: date('lmp'),
    edd: date('edd'),
    endDate: date('end_date'),
    gestationalAgeWeeks: integer('gestational_age_weeks'),
    gestationalAgeDays: integer('gestational_age_days'),
    outcome: varchar('outcome', { length: 30 }),
    deliveryMethod: varchar('delivery_method', { length: 40 }),
    anesthesiaType: varchar('anesthesia_type', { length: 30 }),
    maternalComplications: jsonb('maternal_complications').default([]),
    prenatalScreenings: jsonb('prenatal_screenings').default({}),
    newbornsDetails: jsonb('newborns_details').default([]),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_pregnancies_patient ON pregnancies(patient_id)`,
    statusIdx: sql`CREATE INDEX IF NOT EXISTS idx_pregnancies_status ON pregnancies(status)`,
}));

export const gynecologicalSurgeries = pgTable('gynecological_surgeries', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    surgeryType: varchar('surgery_type', { length: 100 }).notNull(),
    surgeryDate: date('surgery_date'),
    hospital: varchar('hospital', { length: 255 }),
    surgeonName: varchar('surgeon_name', { length: 200 }),
    indication: text('indication'),
    findings: text('findings'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow(),
});

export const contraceptiveHistory = pgTable('contraceptive_history', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    method: varchar('method', { length: 100 }).notNull(),
    startDate: date('start_date'),
    endDate: date('end_date'),
    isCurrent: boolean('is_current').default(true),
    reasonForDiscontinuation: varchar('reason_for_discontinuation', { length: 255 }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow(),
});

export const menstrualHistory = pgTable('menstrual_history', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().unique().references(() => patients.id, { onDelete: 'cascade' }),
    menarcheAge: integer('menarche_age'),
    cycleLength: integer('cycle_length'),
    cycleLengthMax: integer('cycle_length_max'),
    flowDuration: integer('flow_duration'),
    flowSeverity: varchar('flow_severity', { length: 30 }),
    lmpDate: date('lmp_date'),
    dysmenorrheaSeverity: varchar('dysmenorrhea_severity', { length: 30 }),
    dysmenorrheaVAS: integer('dysmenorrhea_vas'),
    pmsPmdd: varchar('pms_pmdd', { length: 30 }),
    intermenstrualBleeding: boolean('intermenstrual_bleeding').default(false),
    notes: text('notes'),
    updatedAt: timestamp('updated_at').defaultNow(),
});

export const sexualHistory = pgTable('sexual_history', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().unique().references(() => patients.id, { onDelete: 'cascade' }),
    isActive: boolean('is_active'),
    partnersCount: integer('partners_count'),
    dyspareunia: varchar('dyspareunia', { length: 30 }),
    dyspareuniaNotes: text('dyspareunia_notes'),
    notes: text('notes'),
    updatedAt: timestamp('updated_at').defaultNow(),
});

export const familyHistory = pgTable('family_history', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    relationship: varchar('relationship', { length: 50 }).notNull(),
    condition: varchar('condition', { length: 255 }).notNull(),
    ageAtDiagnosis: integer('age_at_diagnosis'),
    isDeceased: boolean('is_deceased').default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow(),
});

export const users = pgTable('users', {
    id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
    phone: varchar('phone', { length: 20 }).unique().notNull(),
    passwordHash: text('password_hash').notNull(),
    role: varchar('role', { length: 20 }).notNull(),
    patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'cascade' }),
    fullName: varchar('full_name', { length: 200 }),
    organizationName: varchar('organization_name', { length: 200 }),
    /**
     * Storage key of the staff avatar (`users/<id>/avatar/<file>`). Served
     * through `GET /api/users/:id/photo`, never exposed as a raw path.
     * Patient avatars are intentionally not supported.
     */
    photoUrl: text('photo_url'),
    phoneConfirmed: boolean('phone_confirmed').default(false),
    status: varchar('status', { length: 20 }).default('pending').notNull(),
    requiresPasswordChange: boolean('requires_password_change').default(true),
    smsEnabled: boolean('sms_enabled').default(true).notNull(),
    telegramEnabled: boolean('telegram_enabled').default(true).notNull(),
    showActiveBookings: boolean('show_active_bookings').default(true).notNull(),
    /** Clinic-manager overrides on top of the role preset: { permission: allowed }. */
    permissionOverrides: jsonb('permission_overrides').$type<Record<string, boolean>>().default(sql`'{}'::jsonb`).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => {
    return {
        chkStatus: check('chk_status', sql`${table.status} IN ('pending', 'approved', 'rejected')`),
        chkRoleValues: check('chk_role_values', sql`${table.role} IN ('admin_doctor', 'doctor', 'lab', 'pharmacy', 'patient', 'clinic_staff', 'receptionist')`),
        chkPatientRole: check('chk_patient_role', sql`(
        (${table.role} = 'patient' AND (${table.patientId} IS NOT NULL OR ${table.fullName} IS NOT NULL)) OR
        (${table.role} != 'patient' AND ${table.patientId} IS NULL)
      )`),
        chkOrganization: check('chk_organization', sql`(
        (${table.role} IN ('lab', 'pharmacy') AND ${table.organizationName} IS NOT NULL) OR
        (${table.role} NOT IN ('lab', 'pharmacy'))
      )`),
        chkPatientName: check('chk_patient_name', sql`(
        (${table.role} = 'patient' AND ${table.fullName} IS NOT NULL) OR
        (${table.role} != 'patient')
      )`),
    };
});

export const cashbookCategories = pgTable('cashbook_categories', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    kind: varchar('kind', { length: 20 }).notNull(),
    color: varchar('color', { length: 7 }),
    isArchived: boolean('is_archived').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    userKindIdx: index('idx_cashbook_categories_user_kind').on(table.userId, table.kind, table.isArchived),
    userNameUnique: uniqueIndex('uq_cashbook_categories_user_kind_name').on(table.userId, table.kind, table.name),
    kindCheck: check('chk_cashbook_categories_kind', sql`${table.kind} IN ('income', 'expense')`),
}));

export const cashbookAccounts = pgTable('cashbook_accounts', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    type: varchar('type', { length: 30 }).default('cash').notNull(),
    openingBalanceRial: bigint('opening_balance_rial', { mode: 'bigint' }).default(sql`0`).notNull(),
    /** Bank identifier used to match inbound SMS/statement rows (e.g. `melli`). */
    bankCode: varchar('bank_code', { length: 40 }),
    /** Last four digits of the account card, as printed on bank SMS alerts. */
    cardLast4: varchar('card_last4', { length: 4 }),
    /** Last four digits of the IBAN/account number. */
    ibanLast4: varchar('iban_last4', { length: 4 }),
    isArchived: boolean('is_archived').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    userIdx: index('idx_cashbook_accounts_user').on(table.userId, table.isArchived),
    userNameUnique: uniqueIndex('uq_cashbook_accounts_user_name').on(table.userId, table.name),
    typeCheck: check('chk_cashbook_accounts_type', sql`${table.type} IN ('cash', 'bank', 'card', 'other')`),
    bankMatchIdx: index('idx_cashbook_accounts_bank_match').on(table.userId, table.bankCode, table.cardLast4),
}));

export const cashbookEntries = pgTable('cashbook_entries', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    entryDate: date('entry_date').notNull(),
    kind: varchar('kind', { length: 20 }).notNull(),
    amountRial: bigint('amount_rial', { mode: 'bigint' }).notNull(),
    categoryId: uuid('category_id').notNull().references(() => cashbookCategories.id),
    accountId: uuid('account_id').notNull().references(() => cashbookAccounts.id),
    description: text('description').notNull(),
    notes: text('notes'),
    reference: varchar('reference', { length: 100 }),
    /** Source that produced this entry automatically, if any. */
    sourceId: uuid('source_id'),
    /** Bank/provider reference used for idempotent ingestion. */
    externalRef: varchar('external_ref', { length: 120 }),
    /** Links the two legs of an internal transfer (same value on both rows). */
    transferGroupId: uuid('transfer_group_id'),
    status: varchar('status', { length: 20 }).default('active').notNull(),
    voidReason: text('void_reason'),
    voidedAt: timestamp('voided_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    userDateIdx: index('idx_cashbook_entries_user_date').on(table.userId, table.entryDate),
    userStatusIdx: index('idx_cashbook_entries_user_status').on(table.userId, table.status),
    categoryIdx: index('idx_cashbook_entries_category').on(table.categoryId),
    accountIdx: index('idx_cashbook_entries_account').on(table.accountId),
    sourceIdx: index('idx_cashbook_entries_source').on(table.sourceId),
    transferIdx: index('idx_cashbook_entries_transfer').on(table.transferGroupId),
    externalRefUnique: uniqueIndex('uq_cashbook_entries_external_ref').on(table.userId, table.externalRef),
    kindCheck: check('chk_cashbook_entries_kind', sql`${table.kind} IN ('income', 'expense')`),
    statusCheck: check('chk_cashbook_entries_status', sql`${table.status} IN ('active', 'voided')`),
    amountCheck: check('chk_cashbook_entries_amount', sql`${table.amountRial} > 0`),
}));

export const cashbookReceipts = pgTable('cashbook_receipts', {
    id: uuid('id').primaryKey().defaultRandom(),
    entryId: uuid('entry_id').notNull().unique().references(() => cashbookEntries.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull(),
    originalName: text('original_name').notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    fileSize: integer('file_size').notNull(),
    fileHash: varchar('file_hash', { length: 64 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    userIdx: index('idx_cashbook_receipts_user').on(table.userId),
    sizeCheck: check('chk_cashbook_receipts_size', sql`${table.fileSize} > 0`),
}));

export const cashbookBudgets = pgTable('cashbook_budgets', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').notNull().references(() => cashbookCategories.id),
    month: varchar('month', { length: 7 }).notNull(),
    amountRial: bigint('amount_rial', { mode: 'bigint' }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    userMonthIdx: index('idx_cashbook_budgets_user_month').on(table.userId, table.month),
    userCategoryMonthUnique: uniqueIndex('uq_cashbook_budgets_user_category_month').on(table.userId, table.categoryId, table.month),
    monthCheck: check('chk_cashbook_budgets_month', sql`${table.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    amountCheck: check('chk_cashbook_budgets_amount', sql`${table.amountRial} > 0`),
}));

export const cashbookAccessGrants = pgTable('cashbook_access_grants', {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    granteeId: uuid('grantee_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    ownerIdx: index('idx_cashbook_access_owner').on(table.ownerId),
    granteeIdx: index('idx_cashbook_access_grantee').on(table.granteeId),
    pairUnique: uniqueIndex('uq_cashbook_access_owner_grantee').on(table.ownerId, table.granteeId),
    notSelfCheck: check('chk_cashbook_access_not_self', sql`${table.ownerId} <> ${table.granteeId}`),
}));

export const otpCodes = pgTable('otp_codes', {
    id: uuid('id').primaryKey().defaultRandom(),
    phone: varchar('phone', { length: 20 }).notNull(),
    code: varchar('code', { length: 64 }).notNull(),
    type: varchar('type', { length: 50 }).default('password_reset').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    attempts: integer('attempts').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attachments = pgTable('attachments', {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
        .notNull()
        .references(() => patients.id, { onDelete: 'cascade' }),
    fileType: varchar('file_type', { length: 50 }).notNull(),
    fileName: text('file_name').notNull(),
    filePath: text('file_path').notNull(),
    fileHash: varchar('file_hash', { length: 64 }).notNull().default(''),
    fileSize: integer('file_size').notNull().default(0),
    mimeType: varchar('mime_type', { length: 100 }).notNull().default('application/octet-stream'),
    storagePath: text('storage_path').notNull().default(''),
    isDeleted: boolean('is_deleted').default(false),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ─── Document Intelligence (AI extraction of medical documents) ───

export const documentExtractions = pgTable('document_extractions', {
    id: uuid('id').primaryKey().defaultRandom(),
    attachmentId: uuid('attachment_id')
        .notNull()
        .references(() => attachments.id, { onDelete: 'cascade' }),
    patientId: uuid('patient_id')
        .notNull()
        .references(() => patients.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 20 }).default('pending').notNull(),
    documentType: varchar('document_type', { length: 50 }),
    rawText: text('raw_text'),
    structuredData: jsonb('structured_data'),
    confidence: decimal('confidence', { precision: 4, scale: 3 }),
    model: varchar('model', { length: 100 }),
    promptVersion: varchar('prompt_version', { length: 20 }),
    pageCount: integer('page_count'),
    error: text('error'),
    attempts: integer('attempts').default(0).notNull(),
    processedAt: timestamp('processed_at'),
    reviewedById: uuid('reviewed_by_id').references(() => users.id),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    attachmentUnique: uniqueIndex('uq_document_extractions_attachment').on(table.attachmentId),
    patientIdx: index('idx_document_extractions_patient').on(table.patientId),
    statusIdx: index('idx_document_extractions_status').on(table.status),
}));

export const documentProcessingJobs = pgTable('document_processing_jobs', {
    id: uuid('id').primaryKey().defaultRandom(),
    attachmentId: uuid('attachment_id')
        .notNull()
        .references(() => attachments.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 20 }).default('queued').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    nextAttemptAt: timestamp('next_attempt_at').defaultNow().notNull(),
    lockedAt: timestamp('locked_at'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    attachmentUnique: uniqueIndex('uq_document_processing_jobs_attachment').on(table.attachmentId),
    statusIdx: index('idx_document_processing_jobs_status').on(table.status, table.nextAttemptAt),
}));

export const doctorAvailability = pgTable('doctor_availability', {
    id: uuid('id').primaryKey().defaultRandom(),
    doctorId: uuid('doctor_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    dayOfWeek: integer('day_of_week').notNull(),
    startTime: varchar('start_time', { length: 5 }).notNull(),
    endTime: varchar('end_time', { length: 5 }).notNull(),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
});

export const doctorVisitTypes = pgTable('doctor_visit_types', {
    id: uuid('id').primaryKey().defaultRandom(),
    doctorId: uuid('doctor_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    durationMinutes: integer('duration_minutes').default(30).notNull(),
    price: decimal('price', { precision: 12, scale: 2 }),
    color: varchar('color', { length: 7 }),
    isActive: boolean('is_active').default(true),
    isDeleted: boolean('is_deleted').default(false),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
});

export const appointments = pgTable('appointments', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').references(() => patients.id, { onDelete: 'set null' }),
    doctorId: uuid('doctor_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    appointmentDate: date('appointment_date').notNull(),
    startTime: varchar('start_time', { length: 5 }).notNull(),
    endTime: varchar('end_time', { length: 5 }).notNull(),
    status: varchar('status', { length: 20 }).default('pending'),
    visitTypeId: uuid('visit_type_id').references(() => doctorVisitTypes.id),
    patientFirstName: varchar('patient_first_name', { length: 100 }).notNull(),
    patientLastName: varchar('patient_last_name', { length: 100 }).notNull(),
    patientNationalId: varchar('patient_national_id', { length: 10 }).notNull(),
    patientPhone: varchar('patient_phone', { length: 20 }).notNull(),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
}, (table) => ({
    doctorIdx: sql`CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON appointments(doctor_id)`,
    dateIdx: sql`CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date)`,
    statusIdx: sql`CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status)`,
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id)`,
}));

export const auditLogs = pgTable('audit_logs', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id),
    action: varchar('action', { length: 50 }).notNull(),
    entityType: varchar('entity_type', { length: 50 }).notNull(),
    entityId: varchar('entity_id', { length: 50 }),
    oldValues: jsonb('old_values'),
    newValues: jsonb('new_values'),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    entityIdx: sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id)`,
    userIdx: sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id)`,
    createdIdx: sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at)`,
}));

export const consentRecords = pgTable('consent_records', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    consentType: varchar('consent_type', { length: 50 }).notNull(),
    isGranted: boolean('is_granted').default(true),
    grantedAt: timestamp('granted_at').defaultNow(),
    revokedAt: timestamp('revoked_at'),
    expiresAt: timestamp('expires_at'),
    grantedById: uuid('granted_by_id').references(() => users.id),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const screeningSchedules = pgTable('screening_schedules', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    screeningType: varchar('screening_type', { length: 50 }).notNull(),
    dueDate: date('due_date').notNull(),
    status: varchar('status', { length: 30 }).default('pending'),
    riskLevel: varchar('risk_level', { length: 20 }),
    assignedToId: uuid('assigned_to_id').references(() => users.id),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_scr_sched_patient ON screening_schedules(patient_id)`,
    dueDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_scr_sched_due_date ON screening_schedules(due_date)`,
    statusIdx: sql`CREATE INDEX IF NOT EXISTS idx_scr_sched_status ON screening_schedules(status)`,
}))

export const screeningResults = pgTable('screening_results', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    screeningType: varchar('screening_type', { length: 50 }).notNull(),
    performedDate: date('performed_date').notNull(),
    result: varchar('result', { length: 100 }),
    resultDetails: jsonb('result_details'),
    labResultId: uuid('lab_result_id').references(() => labResults.id, { onDelete: 'set null' }),
    providerId: uuid('provider_id').references(() => users.id),
    facilityName: varchar('facility_name', { length: 200 }),
    notes: text('notes'),
    nextDueDate: date('next_due_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_scr_results_patient ON screening_results(patient_id)`,
    screeningTypeIdx: sql`CREATE INDEX IF NOT EXISTS idx_scr_results_type ON screening_results(screening_type)`,
    performedDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_scr_results_date ON screening_results(performed_date)`,
}))

export const labOrders = pgTable('lab_orders', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    visitId: uuid('visit_id').references(() => visits.id, { onDelete: 'set null' }),
    doctorId: uuid('doctor_id').references(() => users.id),
    orderDate: timestamp('order_date').defaultNow().notNull(),
    status: varchar('status', { length: 30 }).default('pending').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_orders_patient ON lab_orders(patient_id)`,
    doctorIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_orders_doctor ON lab_orders(doctor_id)`,
    statusIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_orders_status ON lab_orders(status)`,
}))

export const labOrderItems = pgTable('lab_order_items', {
    id: uuid('id').primaryKey().defaultRandom(),
    labOrderId: uuid('lab_order_id').notNull().references(() => labOrders.id, { onDelete: 'cascade' }),
    testName: varchar('test_name', { length: 200 }).notNull(),
    testCode: varchar('test_code', { length: 50 }),
    category: varchar('category', { length: 50 }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    orderIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_order_items_order ON lab_order_items(lab_order_id)`,
}))

export const labResults = pgTable('lab_results', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    labOrderId: uuid('lab_order_id').references(() => labOrders.id, { onDelete: 'set null' }),
    category: varchar('category', { length: 50 }).notNull(),
    testName: varchar('test_name', { length: 200 }).notNull(),
    testCode: varchar('test_code', { length: 50 }),
    value: text('value'),
    unit: varchar('unit', { length: 50 }),
    referenceRangeLow: varchar('reference_range_low', { length: 50 }),
    referenceRangeHigh: varchar('reference_range_high', { length: 50 }),
    isAbnormal: boolean('is_abnormal'),
    reportType: varchar('report_type', { length: 50 }),
    reportData: jsonb('report_data'),
    performedDate: timestamp('performed_date').notNull(),
    performedBy: varchar('performed_by', { length: 200 }),
    validatedById: uuid('validated_by_id').references(() => users.id),
    validatedAt: timestamp('validated_at'),
    /**
     * Critical results must be explicitly acknowledged by a clinician. The
     * escalation is a closed loop: notify on creation, record who acknowledged
     * and when, and never re-notify for the same result.
     */
    isCritical: boolean('is_critical').default(false).notNull(),
    criticalAcknowledgedAt: timestamp('critical_acknowledged_at'),
    criticalAcknowledgedBy: uuid('critical_acknowledged_by').references(() => users.id),
    sourceAttachmentId: uuid('source_attachment_id').references(() => attachments.id, { onDelete: 'set null' }),
    extractionId: uuid('extraction_id').references(() => documentExtractions.id, { onDelete: 'set null' }),
    reviewStatus: varchar('review_status', { length: 20 }).default('manual'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_patient ON lab_results(patient_id)`,
    categoryIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_category ON lab_results(category)`,
    testNameIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_test_name ON lab_results(test_name)`,
    performedDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_performed_date ON lab_results(performed_date)`,
    labOrderIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_lab_order ON lab_results(lab_order_id)`,
    reportTypeIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_report_type ON lab_results(report_type)`,
    criticalIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_critical ON lab_results(is_critical) WHERE is_critical = true AND critical_acknowledged_at IS NULL`,
    extractionIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_results_extraction ON lab_results(extraction_id)`,
}))

export const labIntelligenceAnalyses = pgTable('lab_intelligence_analyses', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    resultIds: jsonb('result_ids').default([]).notNull(),
    inputFingerprint: varchar('input_fingerprint', { length: 64 }).notNull(),
    context: jsonb('context').notNull(),
    deterministic: jsonb('deterministic').notNull(),
    aiStatus: varchar('ai_status', { length: 20 }).default('not_needed').notNull(),
    aiProvider: varchar('ai_provider', { length: 50 }),
    aiModel: varchar('ai_model', { length: 120 }),
    aiError: text('ai_error'),
    promptVersion: varchar('prompt_version', { length: 40 }).notNull(),
    aiInterpretation: jsonb('ai_interpretation'),
    report: jsonb('report').notNull(),
    doctorNote: text('doctor_note'),
    status: varchar('status', { length: 30 }).default('pending_review').notNull(),
    reviewedById: uuid('reviewed_by_id').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    approvedById: uuid('approved_by_id').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at'),
    dismissalReason: text('dismissal_reason'),
    generatedAt: timestamp('generated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_intelligence_analyses_patient ON lab_intelligence_analyses(patient_id)`,
    statusIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_intelligence_analyses_status ON lab_intelligence_analyses(status)`,
    fingerprintIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_intelligence_analyses_fingerprint ON lab_intelligence_analyses(patient_id, input_fingerprint)`,
    createdIdx: sql`CREATE INDEX IF NOT EXISTS idx_lab_intelligence_analyses_created ON lab_intelligence_analyses(patient_id, created_at)`,
}))

export const procedureCodes = pgTable('procedure_codes', {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 20 }).notNull().unique(),
    description: varchar('description', { length: 500 }).notNull(),
    category: varchar('category', { length: 50 }),
    defaultPrice: decimal('default_price', { precision: 12, scale: 2 }),
    insuranceCoverageRate: decimal('insurance_coverage_rate', { precision: 5, scale: 2 }),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const billingRecords = pgTable('billing_records', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    procedureCodeId: uuid('procedure_code_id').references(() => procedureCodes.id),
    visitId: uuid('visit_id').references(() => visits.id),
    description: varchar('description', { length: 500 }).notNull(),
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    insuranceClaimAmount: decimal('insurance_claim_amount', { precision: 12, scale: 2 }),
    patientPayAmount: decimal('patient_pay_amount', { precision: 12, scale: 2 }),
    status: varchar('status', { length: 30 }).default('pending'),
    billedDate: date('billed_date'),
    paidDate: date('paid_date'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_billing_records_patient ON billing_records(patient_id)`,
    visitIdx: sql`CREATE INDEX IF NOT EXISTS idx_billing_records_visit ON billing_records(visit_id)`,
    statusIdx: sql`CREATE INDEX IF NOT EXISTS idx_billing_records_status ON billing_records(status)`,
}));

/* ─────────────────────────────────────────────────────────────
   Finance ingestion (bank SMS → cashbook)
   ───────────────────────────────────────────────────────────── */

/**
 * A configured bank/SMS channel for one ledger. Users set this up once per
 * bank sender: which account it posts to, default direction and category.
 */
export const financeSources = pgTable('finance_sources', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 120 }).notNull(),
    channel: varchar('channel', { length: 20 }).default('sms').notNull(),
    bankCode: varchar('bank_code', { length: 40 }).notNull(),
    /** Sender numbers / sender names this channel accepts. */
    senderPatterns: jsonb('sender_patterns').default([]).notNull(),
    cardLast4: varchar('card_last4', { length: 4 }),
    accountId: uuid('account_id').notNull().references(() => cashbookAccounts.id, { onDelete: 'cascade' }),
    incomeCategoryId: uuid('income_category_id').references(() => cashbookCategories.id),
    expenseCategoryId: uuid('expense_category_id').references(() => cashbookCategories.id),
    autoPost: boolean('auto_post').default(true).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    userIdx: index('idx_finance_sources_user').on(table.userId, table.isActive),
    accountIdx: index('idx_finance_sources_account').on(table.accountId),
    bankIdx: index('idx_finance_sources_bank').on(table.bankCode),
    channelCheck: check('chk_finance_sources_channel', sql`${table.channel} IN ('sms', 'android_app', 'ios_shortcut', 'manual', 'bank_api')`),
}));

/** Per-device credentials used by the mobile companions to post messages. */
export const financeIngestTokens = pgTable('finance_ingest_tokens', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 120 }).notNull(),
    platform: varchar('platform', { length: 20 }).default('unknown').notNull(),
    /** SHA-256 of the device token; the plaintext is shown only once. */
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    /** Short non-secret prefix so a device can be identified in the UI. */
    tokenPrefix: varchar('token_prefix', { length: 12 }).notNull(),
    lastSeenAt: timestamp('last_seen_at'),
    messageCount: integer('message_count').default(0).notNull(),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    userIdx: index('idx_finance_ingest_tokens_user').on(table.userId, table.isRevoked),
    hashUnique: uniqueIndex('uq_finance_ingest_tokens_hash').on(table.tokenHash),
    platformCheck: check('chk_finance_ingest_tokens_platform', sql`${table.platform} IN ('android', 'ios', 'web', 'unknown')`),
}));

/**
 * Every inbound message, parsed or not. The raw text is kept so templates can
 * be fixed retroactively; `status` records what the pipeline decided.
 */
export const financeMessages = pgTable('finance_messages', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    ingestTokenId: uuid('ingest_token_id').references(() => financeIngestTokens.id, { onDelete: 'set null' }),
    sourceId: uuid('source_id').references(() => financeSources.id, { onDelete: 'set null' }),
    cashbookEntryId: uuid('cashbook_entry_id').references(() => cashbookEntries.id, { onDelete: 'set null' }),
    /** Client-generated id + server dedupe key, both unique per ledger. */
    clientMessageId: varchar('client_message_id', { length: 120 }),
    dedupeKey: varchar('dedupe_key', { length: 64 }).notNull(),
    channel: varchar('channel', { length: 20 }).default('sms').notNull(),
    sender: varchar('sender', { length: 120 }),
    rawText: text('raw_text').notNull(),
    receivedAt: timestamp('received_at').notNull(),
    /** Parser output, kept even when the message is rejected. */
    parsed: jsonb('parsed'),
    parserId: varchar('parser_id', { length: 60 }),
    confidence: integer('confidence').default(0).notNull(),
    direction: varchar('direction', { length: 20 }),
    amountRial: bigint('amount_rial', { mode: 'bigint' }),
    balanceRial: bigint('balance_rial', { mode: 'bigint' }),
    cardLast4: varchar('card_last4', { length: 4 }),
    externalRef: varchar('external_ref', { length: 120 }),
    status: varchar('status', { length: 20 }).default('review').notNull(),
    rejectionReason: varchar('rejection_reason', { length: 120 }),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    userStatusIdx: index('idx_finance_messages_user_status').on(table.userId, table.status),
    userReceivedIdx: index('idx_finance_messages_user_received').on(table.userId, table.receivedAt),
    dedupeUnique: uniqueIndex('uq_finance_messages_dedupe').on(table.userId, table.dedupeKey),
    clientUnique: uniqueIndex('uq_finance_messages_client').on(table.userId, table.clientMessageId),
    entryIdx: index('idx_finance_messages_entry').on(table.cashbookEntryId),
    statusCheck: check('chk_finance_messages_status', sql`${table.status} IN ('posted', 'review', 'duplicate', 'ignored', 'failed')`),
    directionCheck: check('chk_finance_messages_direction', sql`${table.direction} IS NULL OR ${table.direction} IN ('income', 'expense')`),
}));

/** Links a cashbook entry to one or more patient invoices (partial payments). */
export const paymentAllocations = pgTable('payment_allocations', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    entryId: uuid('entry_id').notNull().references(() => cashbookEntries.id, { onDelete: 'cascade' }),
    billingRecordId: uuid('billing_record_id').notNull().references(() => billingRecords.id, { onDelete: 'cascade' }),
    amountRial: bigint('amount_rial', { mode: 'bigint' }).notNull(),
    matchType: varchar('match_type', { length: 30 }).default('manual').notNull(),
    confidence: integer('confidence').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    entryIdx: index('idx_payment_allocations_entry').on(table.entryId),
    billingIdx: index('idx_payment_allocations_billing').on(table.billingRecordId),
    entryBillingUnique: uniqueIndex('uq_payment_allocations_entry_billing').on(table.entryId, table.billingRecordId),
    matchCheck: check('chk_payment_allocations_match', sql`${table.matchType} IN ('manual', 'reference', 'card', 'name', 'amount')`),
    amountCheck: check('chk_payment_allocations_amount', sql`${table.amountRial} > 0`),
}));

export const prenatalVisits = pgTable('prenatal_visits', {
    id: uuid('id').primaryKey().defaultRandom(),
    pregnancyId: uuid('pregnancy_id').notNull().references(() => pregnancies.id, { onDelete: 'cascade' }),
    gestationalAgeWeeks: integer('gestational_age_weeks').notNull(),
    gestationalAgeDays: integer('gestational_age_days').default(0),
    visitDate: timestamp('visit_date').notNull(),
    bloodPressureSystolic: integer('blood_pressure_systolic'),
    bloodPressureDiastolic: integer('blood_pressure_diastolic'),
    weightKg: decimal('weight_kg', { precision: 5, scale: 1 }),
    fundalHeightCm: decimal('fundal_height_cm', { precision: 4, scale: 1 }),
    fetalHeartRate: integer('fetal_heart_rate'),
    urineProtein: varchar('urine_protein', { length: 20 }),
    urineGlucose: varchar('urine_glucose', { length: 20 }),
    presentation: varchar('presentation', { length: 30 }),
    engaged: boolean('engaged'),
    cervicalDilation: decimal('cervical_dilation', { precision: 3, scale: 1 }),
    cervicalEffacement: integer('cervical_effacement'),
    contractions: varchar('contractions', { length: 100 }),
    edema: varchar('edema', { length: 20 }),
    varicoseVeins: boolean('varicose_veins').default(false),
    fetalMovements: varchar('fetal_movements', { length: 50 }),
    labTestsOrdered: jsonb('lab_tests_ordered').default([]),
    medicationsPrescribed: jsonb('medications_prescribed').default([]),
    notes: text('notes'),
    plan: text('plan'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const fetalMeasurements = pgTable('fetal_measurements', {
    id: uuid('id').primaryKey().defaultRandom(),
    pregnancyId: uuid('pregnancy_id').notNull().references(() => pregnancies.id, { onDelete: 'cascade' }),
    prenatalVisitId: uuid('prenatal_visit_id').references(() => prenatalVisits.id),
    measurementDate: timestamp('measurement_date').notNull(),
    gestationalAgeWeeks: integer('gestational_age_weeks'),
    gestationalAgeDays: integer('gestational_age_days'),
    biparietalDiameterMm: decimal('biparietal_diameter_mm', { precision: 5, scale: 1 }),
    femurLengthMm: decimal('femur_length_mm', { precision: 5, scale: 1 }),
    abdominalCircumferenceMm: decimal('abdominal_circumference_mm', { precision: 6, scale: 1 }),
    headCircumferenceMm: decimal('head_circumference_mm', { precision: 6, scale: 1 }),
    estimatedFetalWeightG: decimal('estimated_fetal_weight_g', { precision: 6, scale: 1 }),
    amnioticFluidIndex: decimal('amniotic_fluid_index', { precision: 4, scale: 1 }),
    placentaPosition: varchar('placenta_position', { length: 50 }),
    placentaGrade: varchar('placenta_grade', { length: 10 }),
    umbilicalArteryPI: decimal('umbilical_artery_pi', { precision: 4, scale: 2 }),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const postpartumCarePlans = pgTable('postpartum_care_plans', {
    id: uuid('id').primaryKey().defaultRandom(),
    pregnancyId: uuid('pregnancy_id').notNull().references(() => pregnancies.id, { onDelete: 'cascade' }),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    ppdScreeningDate: date('ppd_screening_date'),
    epdsScore: integer('epds_score'),
    breastfeedingStatus: varchar('breastfeeding_status', { length: 50 }),
    breastfeedingChallenges: text('breastfeeding_challenges'),
    contraceptionCounseling: boolean('contraception_counseling').default(false),
    contraceptionMethod: varchar('contraception_method', { length: 100 }),
    perinealWoundHealing: varchar('perineal_wound_healing', { length: 30 }),
    csWoundHealing: varchar('cs_wound_healing', { length: 30 }),
    lochiaStatus: varchar('lochia_status', { length: 30 }),
    moodAssessment: text('mood_assessment'),
    followUpDate: date('follow_up_date'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vitalSigns = pgTable('vital_signs', {
  id: uuid('id').primaryKey().defaultRandom(),
  patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  visitId: uuid('visit_id').references(() => visits.id, { onDelete: 'set null' }),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  bloodPressureSystolic: integer('blood_pressure_systolic'),
  bloodPressureDiastolic: integer('blood_pressure_diastolic'),
  heartRate: integer('heart_rate'),
  respiratoryRate: integer('respiratory_rate'),
  temperatureCelsius: decimal('temperature_celsius', { precision: 4, scale: 1 }),
  oxygenSaturation: integer('oxygen_saturation'),
  weightKg: decimal('weight_kg', { precision: 5, scale: 1 }),
  heightCm: decimal('height_cm', { precision: 5, scale: 1 }),
  bmi: decimal('bmi', { precision: 5, scale: 2 }),
  painScore: integer('pain_score'),
  notes: text('notes'),
  recordedById: uuid('recorded_by_id').references(() => users.id),
}, (table) => ({
  patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_vital_signs_patient ON vital_signs(patient_id)`,
  recordedAtIdx: sql`CREATE INDEX IF NOT EXISTS idx_vital_signs_recorded_at ON vital_signs(recorded_at)`,
}))

export const clinicalAssessments = pgTable('clinical_assessments', {
  id: uuid('id').primaryKey().defaultRandom(),
  patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  assessmentType: varchar('assessment_type', { length: 50 }).notNull(),
  result: jsonb('result').notNull(),
  providerId: uuid('provider_id').references(() => users.id),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_clinical_assessments_patient ON clinical_assessments(patient_id)`,
  typeIdx: sql`CREATE INDEX IF NOT EXISTS idx_clinical_assessments_type ON clinical_assessments(assessment_type)`,
}))

export const messages = pgTable('messages', {
    id: uuid('id').primaryKey().defaultRandom(),
    senderId: uuid('sender_id').notNull().references(() => users.id),
    senderRole: varchar('sender_role', { length: 20 }).notNull(),
    receiverId: uuid('receiver_id').references(() => users.id),
    receiverRole: varchar('receiver_role', { length: 20 }),
    patientId: uuid('patient_id').references(() => patients.id),
    subject: varchar('subject', { length: 200 }),
    body: text('body').notNull(),
    isRead: boolean('is_read').default(false),
    readAt: timestamp('read_at'),
    isConfidential: boolean('is_confidential').default(false),
    deletedBySender: boolean('deleted_by_sender').default(false).notNull(),
    deletedByReceiver: boolean('deleted_by_receiver').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    senderIdx: sql`CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender_id)`,
    receiverIdx: sql`CREATE INDEX IF NOT EXISTS idx_messages_receiver ON messages(receiver_id)`,
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_messages_patient ON messages(patient_id)`,
    createdIdx: sql`CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at)`,
}));

export const telegramLinks = pgTable('telegram_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  chatId: varchar('chat_id', { length: 50 }).notNull().unique(),
  username: varchar('username', { length: 255 }),
  firstName: varchar('first_name', { length: 255 }),
  lastName: varchar('last_name', { length: 255 }),
  isActive: boolean('is_active').default(true),
  linkedAt: timestamp('linked_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
})

export const telegramLinkCodes = pgTable('telegram_link_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 6 }).notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
})

export const reproductiveSummary = pgTable('reproductive_summary', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().unique().references(() => patients.id, { onDelete: 'cascade' }),
    gravida: integer('gravida').default(0),
    para: integer('para').default(0),
    abortions: integer('abortions').default(0),
    ectopics: integer('ectopics').default(0),
    liveBirths: integer('live_births').default(0),
    pretermBirths: integer('preterm_births').default(0),
    stillbirths: integer('stillbirths').default(0),
    cesareanSections: integer('cesarean_sections').default(0),
    vaginalDeliveries: integer('vaginal_deliveries').default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const staffProfiles = pgTable('staff_profiles', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
    position: varchar('position', { length: 100 }),
    employmentDate: date('employment_date'),
    weeklySchedule: jsonb('weekly_schedule'),
    notes: text('notes'),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const staffAttendance = pgTable('staff_attendance', {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    date: varchar('date', { length: 10 }).notNull(),
    status: varchar('status', { length: 20 }).notNull().default('present'),
    workLocation: varchar('work_location', { length: 50 }),
    notes: text('notes'),
    adminNotes: text('admin_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    staffDateIdx: sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_attendance_staff_date ON staff_attendance(staff_id, date)`,
    dateIdx: sql`CREATE INDEX IF NOT EXISTS idx_staff_attendance_date ON staff_attendance(date)`,
    staffIdx: sql`CREATE INDEX IF NOT EXISTS idx_staff_attendance_staff ON staff_attendance(staff_id)`,
}));

export const staffAttendanceSessions = pgTable('staff_attendance_sessions', {
    id: uuid('id').primaryKey().defaultRandom(),
    attendanceId: uuid('attendance_id').notNull().references(() => staffAttendance.id, { onDelete: 'cascade' }),
    checkInTime: timestamp('check_in_time').notNull(),
    checkOutTime: timestamp('check_out_time'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    attendanceIdx: sql`CREATE INDEX IF NOT EXISTS idx_sessions_attendance ON staff_attendance_sessions(attendance_id)`,
}));

export const staffSchedules = pgTable('staff_schedules', {
    id: uuid('id').primaryKey().defaultRandom(),
    staffId: uuid('staff_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    dayOfWeek: integer('day_of_week').notNull(),
    startTime: varchar('start_time', { length: 5 }).notNull(),
    endTime: varchar('end_time', { length: 5 }).notNull(),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    staffDayIdx: sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_schedules_staff_day ON staff_schedules(staff_id, day_of_week)`,
}));

export const clinicSettings = pgTable('clinic_settings', {
    id: uuid('id').primaryKey().defaultRandom(),
    key: varchar('key', { length: 100 }).unique().notNull(),
    value: text('value').notNull(),
    description: varchar('description', { length: 255 }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    keyIdx: sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_clinic_settings_key ON clinic_settings(key)`,
}));

// ─── Doctor Profiles (public landing-page profiles) ───

export const doctorProfiles = pgTable('doctor_profiles', {
    doctorId: uuid('doctor_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    specialty: varchar('specialty', { length: 255 }),
    bio: text('bio'),
    photoUrl: text('photo_url'),
    experienceYears: integer('experience_years'),
    patientsCount: integer('patients_count'),
    rating: decimal('rating', { precision: 3, scale: 1 }),
    sortOrder: integer('sort_order').default(0).notNull(),
    showOnLanding: boolean('show_on_landing').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    sortIdx: sql`CREATE INDEX IF NOT EXISTS idx_doctor_profiles_sort ON doctor_profiles(sort_order)`,
}));

// ─── User Dashboard Layout (per-user dashboard customization) ───

export const dashboardLayouts = pgTable('dashboard_layouts', {
    userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    layout: jsonb('layout').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ─── Accounting Module ───

export const chartOfAccounts = pgTable('chart_of_accounts', {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 20 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    type: varchar('type', { length: 30 }).notNull(),
    parentId: uuid('parent_id'),
    description: text('description'),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    typeIdx: sql`CREATE INDEX IF NOT EXISTS idx_coa_type ON chart_of_accounts(type)`,
    parentIdx: sql`CREATE INDEX IF NOT EXISTS idx_coa_parent ON chart_of_accounts(parent_id)`,
    activeIdx: sql`CREATE INDEX IF NOT EXISTS idx_coa_active ON chart_of_accounts(is_active)`,
}));

export const journalEntries = pgTable('journal_entries', {
    id: uuid('id').primaryKey().defaultRandom(),
    entryNumber: varchar('entry_number', { length: 50 }).notNull().unique(),
    entryDate: date('entry_date').notNull(),
    description: text('description').notNull(),
    reference: varchar('reference', { length: 100 }),
    referenceType: varchar('reference_type', { length: 50 }),
    createdById: uuid('created_by_id').references(() => users.id),
    status: varchar('status', { length: 20 }).default('posted'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    entryDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_je_entry_date ON journal_entries(entry_date)`,
    statusIdx: sql`CREATE INDEX IF NOT EXISTS idx_je_status ON journal_entries(status)`,
    referenceIdx: sql`CREATE INDEX IF NOT EXISTS idx_je_reference ON journal_entries(reference, reference_type)`,
    createdByIdx: sql`CREATE INDEX IF NOT EXISTS idx_je_created_by ON journal_entries(created_by_id)`,
}));

export const journalEntryLines = pgTable('journal_entry_lines', {
    id: uuid('id').primaryKey().defaultRandom(),
    journalEntryId: uuid('journal_entry_id').notNull().references(() => journalEntries.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').notNull().references(() => chartOfAccounts.id),
    debit: decimal('debit', { precision: 15, scale: 2 }).default('0'),
    credit: decimal('credit', { precision: 15, scale: 2 }).default('0'),
    description: text('description'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    journalIdx: sql`CREATE INDEX IF NOT EXISTS idx_jel_journal ON journal_entry_lines(journal_entry_id)`,
    accountIdx: sql`CREATE INDEX IF NOT EXISTS idx_jel_account ON journal_entry_lines(account_id)`,
}));

// ─── Inventory Module ───

export const inventoryCategories = pgTable('inventory_categories', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    activeIdx: sql`CREATE INDEX IF NOT EXISTS idx_inv_cat_active ON inventory_categories(is_active)`,
}));

export const products = pgTable('products', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    sku: varchar('sku', { length: 50 }).unique(),
    barcode: varchar('barcode', { length: 100 }),
    categoryId: uuid('category_id').references(() => inventoryCategories.id),
    unit: varchar('unit', { length: 50 }).notNull().default('عدد'),
    purchasePrice: decimal('purchase_price', { precision: 12, scale: 2 }),
    sellingPrice: decimal('selling_price', { precision: 12, scale: 2 }),
    currentStock: decimal('current_stock', { precision: 12, scale: 3 }).default('0'),
    minStockLevel: integer('min_stock_level').default(0),
    description: text('description'),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    categoryIdx: sql`CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id)`,
    skuIdx: sql`CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku)`,
    activeIdx: sql`CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active)`,
    lowStockIdx: sql`CREATE INDEX IF NOT EXISTS idx_products_low_stock ON products(current_stock, min_stock_level)`,
}));

export const stockMovements = pgTable('stock_movements', {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    movementType: varchar('movement_type', { length: 20 }).notNull(),
    quantity: decimal('quantity', { precision: 12, scale: 3 }).notNull(),
    unitPrice: decimal('unit_price', { precision: 12, scale: 2 }),
    totalPrice: decimal('total_price', { precision: 15, scale: 2 }),
    reference: varchar('reference', { length: 100 }),
    referenceType: varchar('reference_type', { length: 50 }),
    description: text('description'),
    /** Batch the movement was drawn from, when the product is batch-tracked. */
    batchId: uuid('batch_id'),
    /** Denormalised expiry of the consumed batch, for expiry-aware reporting. */
    expiryDate: date('expiry_date'),
    performedById: uuid('performed_by_id').references(() => users.id),
    performedAt: timestamp('performed_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    productIdx: sql`CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id)`,
    typeIdx: sql`CREATE INDEX IF NOT EXISTS idx_stock_movements_type ON stock_movements(movement_type)`,
    performedIdx: sql`CREATE INDEX IF NOT EXISTS idx_stock_movements_performed ON stock_movements(performed_at)`,
}));

export const patientItemUsages = pgTable('patient_item_usages', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    visitId: uuid('visit_id').references(() => visits.id, { onDelete: 'set null' }),
    quantity: decimal('quantity', { precision: 12, scale: 3 }).notNull(),
    unitPrice: decimal('unit_price', { precision: 12, scale: 2 }),
    totalPrice: decimal('total_price', { precision: 15, scale: 2 }),
    performedById: uuid('performed_by_id').notNull().references(() => users.id),
    notes: text('notes'),
    usedAt: timestamp('used_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: index('idx_patient_item_usages_patient').on(table.patientId),
    productIdx: index('idx_patient_item_usages_product').on(table.productId),
    usedAtIdx: index('idx_patient_item_usages_used_at').on(table.usedAt),
}));

export const leadSources = pgTable('lead_sources', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 100 }).notNull(),
    type: varchar('type', { length: 30 }).notNull(),
    category: varchar('category', { length: 30 }).notNull().default('other'),
    description: text('description'),
    color: varchar('color', { length: 7 }),
    isActive: boolean('is_active').default(true).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    activeIdx: index('idx_lead_sources_active').on(table.isActive),
    typeIdx: index('idx_lead_sources_type').on(table.type),
    chkType: check('chk_lead_source_type', sql`${table.type} IN ('instagram', 'google_ads', 'google_search', 'website', 'referral', 'walk_in', 'whatsapp', 'telegram', 'phone_call', 'other')`),
    chkCategory: check('chk_lead_source_category', sql`${table.category} IN ('social', 'paid_ads', 'organic', 'referral', 'direct', 'messaging', 'other')`),
}));

export const leads = pgTable('leads', {
    id: uuid('id').primaryKey().defaultRandom(),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    phone: varchar('phone', { length: 20 }),
    nationalId: varchar('national_id', { length: 10 }),

    sourceId: uuid('source_id').references(() => leadSources.id),
    campaignName: varchar('campaign_name', { length: 150 }),
    utmSource: varchar('utm_source', { length: 100 }),
    utmMedium: varchar('utm_medium', { length: 100 }),
    utmCampaign: varchar('utm_campaign', { length: 100 }),
    referrerUrl: text('referrer_url'),
    landingUrl: text('landing_url'),

    status: varchar('status', { length: 30 }).notNull().default('new'),
    priority: varchar('priority', { length: 10 }).notNull().default('medium'),
    tags: jsonb('tags').default([]).notNull(),

    expectedServiceId: uuid('expected_service_id').references(() => procedureCodes.id),
    expectedVisitTypeId: uuid('expected_visit_type_id').references(() => doctorVisitTypes.id),
    expectedValue: decimal('expected_value', { precision: 12, scale: 2 }),

    assignedStaffId: uuid('assigned_staff_id').references(() => users.id),
    assignedDoctorId: uuid('assigned_doctor_id').references(() => users.id),

    firstContactAt: timestamp('first_contact_at'),
    lastContactAt: timestamp('last_contact_at'),
    nextFollowUpAt: timestamp('next_follow_up_at'),
    lastActivityAt: timestamp('last_activity_at'),

    convertedPatientId: uuid('converted_patient_id').references(() => patients.id),
    conversionDate: timestamp('conversion_date'),
    convertedById: uuid('converted_by_id').references(() => users.id),
    conversionNote: text('conversion_note'),

    lostReason: varchar('lost_reason', { length: 30 }),
    lostAt: timestamp('lost_at'),

    note: text('note'),
    marketingConsent: boolean('marketing_consent').default(false).notNull(),
    marketingConsentAt: timestamp('marketing_consent_at'),

    isDeleted: boolean('is_deleted').default(false).notNull(),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    statusIdx: index('idx_leads_status').on(table.status),
    priorityIdx: index('idx_leads_priority').on(table.priority),
    sourceIdx: index('idx_leads_source').on(table.sourceId),
    staffIdx: index('idx_leads_assigned_staff').on(table.assignedStaffId),
    doctorIdx: index('idx_leads_assigned_doctor').on(table.assignedDoctorId),
    phoneIdx: index('idx_leads_phone').on(table.phone),
    followUpIdx: index('idx_leads_next_follow_up').on(table.nextFollowUpAt),
    createdIdx: index('idx_leads_created').on(table.createdAt),
    tagsIdx: index('idx_leads_tags').using('gin', table.tags),
    convertedPatientUq: uniqueIndex('uq_leads_converted_patient').on(table.convertedPatientId).where(sql`${table.convertedPatientId} IS NOT NULL`),
    chkStatus: check('chk_lead_status', sql`${table.status} IN ('new', 'contacted', 'qualified', 'appointment_booked', 'visited', 'converted', 'lost')`),
    chkPriority: check('chk_lead_priority', sql`${table.priority} IN ('low', 'medium', 'high')`),
    chkLostReason: check('chk_lead_lost_reason', sql`${table.lostReason} IS NULL OR ${table.lostReason} IN ('not_interested', 'budget', 'competitor', 'unreachable', 'wrong_number', 'duplicate', 'other')`),
}));

export const leadActivities = pgTable('lead_activities', {
    id: uuid('id').primaryKey().defaultRandom(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 30 }).notNull(),
    note: text('note'),
    performedBy: uuid('performed_by').references(() => users.id),
    oldStatus: varchar('old_status', { length: 30 }),
    newStatus: varchar('new_status', { length: 30 }),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    leadIdx: index('idx_lead_activities_lead').on(table.leadId),
    leadCreatedIdx: index('idx_lead_activities_lead_created').on(table.leadId, table.createdAt),
    typeIdx: index('idx_lead_activities_type').on(table.type),
    performedIdx: index('idx_lead_activities_performed').on(table.performedBy),
    chkType: check('chk_lead_activity_type', sql`${table.type} IN ('created', 'contacted', 'note_added', 'status_changed', 'assigned', 'qualified', 'appointment_booked', 'visit_completed', 'converted', 'lost')`),
}));

export const leadNotes = pgTable('lead_notes', {
    id: uuid('id').primaryKey().defaultRandom(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    authorId: uuid('author_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    leadIdx: index('idx_lead_notes_lead').on(table.leadId),
}));

export const dailyReports = pgTable('daily_reports', {
    id: uuid('id').primaryKey().defaultRandom(),
    reportDate: date('report_date').notNull(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    visitTypes: jsonb('visit_types').default([]),
    procedures: jsonb('procedures').default([]),
    otherProcedureText: varchar('other_procedure_text', { length: 500 }),
    feeCollected: decimal('fee_collected', { precision: 12, scale: 2 }),
    paymentMethod: varchar('payment_method', { length: 30 }).default('cash'),
    notes: text('notes'),
    recordedById: uuid('recorded_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    reportDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_daily_reports_date ON daily_reports(report_date)`,
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_daily_reports_patient ON daily_reports(patient_id)`,
}));

export const dailyReportSheetRows = pgTable('daily_report_sheet_rows', {
    id: uuid('id').primaryKey(),
    reportDate: date('report_date').notNull(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    visitType: varchar('visit_type', { length: 100 }).notNull(),
    category: varchar('category', { length: 30, enum: ['visit', 'mixed_laser', 'single_laser', 'colposcopy', 'co_test', 'miscellaneous'] }).notNull(),
    bankAmount: decimal('bank_amount', { precision: 12, scale: 2 }).notNull(),
    posAmount: decimal('pos_amount', { precision: 12, scale: 2 }).notNull(),
    cashAmount: decimal('cash_amount', { precision: 12, scale: 2 }).notNull(),
    recordedBy: uuid('recorded_by').notNull().references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    reportDateIdx: index('idx_daily_report_sheet_rows_date').on(table.reportDate),
    patientIdx: index('idx_daily_report_sheet_rows_patient').on(table.patientId),
    categoryCheck: check('chk_daily_report_sheet_rows_category', sql`${table.category} IN ('visit', 'mixed_laser', 'single_laser', 'colposcopy', 'co_test', 'miscellaneous')`),
    bankAmountCheck: check('chk_daily_report_sheet_rows_bank_amount', sql`${table.bankAmount} >= 0`),
    posAmountCheck: check('chk_daily_report_sheet_rows_pos_amount', sql`${table.posAmount} >= 0`),
    cashAmountCheck: check('chk_daily_report_sheet_rows_cash_amount', sql`${table.cashAmount} >= 0`),
}));

export const dailyReportVisitTypes = pgTable('daily_report_visit_types', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    price: decimal('price', { precision: 12, scale: 2 }),
    color: varchar('color', { length: 20 }),
    isActive: boolean('is_active').default(true).notNull(),
    isDeleted: boolean('is_deleted').default(false).notNull(),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    nameIdx: sql`CREATE INDEX IF NOT EXISTS idx_daily_report_visit_types_name ON daily_report_visit_types(name)`,
}));

// ─── Patient Notes (Timeline Notes) ───
export const patientNotes = pgTable('patient_notes', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    doctorId: uuid('doctor_id').notNull().references(() => users.id),
    content: text('content').notNull(),
    eventType: varchar('event_type', { length: 50 }),
    eventDate: timestamp('event_date'),
    isDeleted: boolean('is_deleted').default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: sql`CREATE INDEX IF NOT EXISTS idx_patient_notes_patient ON patient_notes(patient_id)`,
    doctorIdx: sql`CREATE INDEX IF NOT EXISTS idx_patient_notes_doctor ON patient_notes(doctor_id)`,
    eventDateIdx: sql`CREATE INDEX IF NOT EXISTS idx_patient_notes_event_date ON patient_notes(event_date)`,
}));

// ─── Schedule (Task Management) Module ───

export const clinicTasks = pgTable('clinic_tasks', {
    id: uuid('id').primaryKey().defaultRandom(),
    title: varchar('title', { length: 300 }).notNull(),
    description: text('description'),
    createdById: uuid('created_by_id').notNull().references(() => users.id),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    priority: varchar('priority', { length: 10 }).notNull().default('medium'),
    dueDate: varchar('due_date', { length: 10 }),
    estimatedMinutes: integer('estimated_minutes'),
    spentMinutes: integer('spent_minutes').default(0).notNull(),
    notes: text('notes'),
    completedAt: timestamp('completed_at'),
    cancelledAt: timestamp('cancelled_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    statusIdx: index('idx_clinic_tasks_status').on(table.status),
    dueDateIdx: index('idx_clinic_tasks_due_date').on(table.dueDate),
    createdIdx: index('idx_clinic_tasks_created').on(table.createdAt),
    chkStatus: check('chk_clinic_task_status', sql`${table.status} IN ('pending', 'in_progress', 'done', 'cancelled')`),
    chkPriority: check('chk_clinic_task_priority', sql`${table.priority} IN ('low', 'medium', 'high')`),
}));

export const taskAssignees = pgTable('task_assignees', {
    taskId: uuid('task_id').notNull().references(() => clinicTasks.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
}, (table) => ({
    pk: primaryKey({ columns: [table.taskId, table.userId] }),
    taskIdx: index('idx_task_assignees_task').on(table.taskId),
    userIdx: index('idx_task_assignees_user').on(table.userId),
}));

// ─── Consumables (Clinic Consumables & Expenses) Module ───

export const consumableItems = pgTable('consumable_items', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 150 }).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    nameIdx: index('idx_consumable_items_name').on(table.name),
}));

export const consumableExpenses = pgTable('consumable_expenses', {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: uuid('item_id').notNull().references(() => consumableItems.id, { onDelete: 'cascade' }),
    month: varchar('month', { length: 7 }).notNull(),
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    itemMonthIdx: index('idx_consumable_expenses_item_month').on(table.itemId, table.month),
    monthIdx: index('idx_consumable_expenses_month').on(table.month),
    uniq: uniqueIndex('uq_consumable_expenses_item_month').on(table.itemId, table.month),
}));

// ─── FAQ & Support Module ───

export const faqEntries = pgTable('faq_entries', {
    id: uuid('id').primaryKey().defaultRandom(),
    questionFa: text('question_fa').notNull(),
    answerFa: text('answer_fa').notNull(),
    questionEn: text('question_en'),
    answerEn: text('answer_en'),
    category: varchar('category', { length: 50 }).notNull().default('general'),
    tags: text('tags').array().default(sql`'{}'::text[]`),
    source: varchar('source', { length: 30 }).notNull().default('manual'),
    sourceAiModel: varchar('source_ai_model', { length: 100 }),
    confidence: real('confidence').default(1.0),
    usageCount: integer('usage_count').default(0),
    isPublished: boolean('is_published').default(true),
    createdBy: uuid('created_by').references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    categoryIdx: index('idx_faq_category').on(table.category),
    publishedIdx: index('idx_faq_published').on(table.isPublished),
    usageIdx: index('idx_faq_usage').on(table.usageCount),
    tagsIdx: index('idx_faq_tags').using('gin', table.tags),
    chkSource: check('chk_faq_source', sql`${table.source} IN ('manual', 'gemini', 'groq', 'user_confirmed', 'approved')`),
    chkCategory: check('chk_faq_category', sql`${table.category} IN ('general', 'billing', 'scheduling', 'clinical', 'patients', 'prescriptions', 'lab_results', 'inventory', 'accounting', 'staff', 'settings', 'other')`),
}));

export const supportTickets = pgTable('support_tickets', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id),
    question: text('question').notNull(),
    questionLanguage: varchar('question_language', { length: 5 }).notNull().default('fa'),
    aiProvider: varchar('ai_provider', { length: 20 }),
    aiModel: varchar('ai_model', { length: 100 }),
    aiResponse: text('ai_response'),
    aiConfidence: real('ai_confidence'),
    aiResponseFa: text('ai_response_fa'),
    aiResponseEn: text('ai_response_en'),
    aiAttempts: integer('ai_attempts').default(0),
    escalated: boolean('escalated').default(false),
    escalatedToTelegram: boolean('escalated_to_telegram').default(false),
    escalatedToCrm: boolean('escalated_to_crm').default(false),
    telegramMessageId: integer('telegram_message_id'),
    resolved: boolean('resolved').default(false),
    resolvedAnswer: text('resolved_answer'),
    resolvedBy: varchar('resolved_by', { length: 30 }),
    resolvedAt: timestamp('resolved_at'),
    needsApproval: boolean('needs_approval').default(false),
    publishedFaqId: uuid('published_faq_id').references(() => faqEntries.id),
    responseTimeMs: integer('response_time_ms'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    userIdx: index('idx_support_tickets_user').on(table.userId),
    resolvedIdx: index('idx_support_tickets_resolved').on(table.resolved),
    approvalIdx: index('idx_support_tickets_approval').on(table.needsApproval),
    createdIdx: index('idx_support_tickets_created').on(table.createdAt),
    chkAiProvider: check('chk_support_tickets_ai_provider', sql`${table.aiProvider} IS NULL OR ${table.aiProvider} IN ('gemini', 'groq')`),
    chkResolvedBy: check('chk_support_tickets_resolved_by', sql`${table.resolvedBy} IS NULL OR ${table.resolvedBy} IN ('user_confirmed', 'admin', 'ai')`),
}));

export const loginSessions = pgTable('login_sessions', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    event: varchar('event', { length: 20 }).notNull(),
    browser: varchar('browser', { length: 100 }),
    browserVersion: varchar('browser_version', { length: 50 }),
    os: varchar('os', { length: 100 }),
    osVersion: varchar('os_version', { length: 50 }),
    device: varchar('device', { length: 100 }),
    deviceType: varchar('device_type', { length: 20 }),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    revoked: boolean('revoked').default(false),
    revokedAt: timestamp('revoked_at'),
    endedAt: timestamp('ended_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    userIdx: index('idx_login_sessions_user').on(table.userId),
    eventIdx: index('idx_login_sessions_event').on(table.event),
    createdIdx: index('idx_login_sessions_created').on(table.createdAt),
    revokedIdx: index('idx_login_sessions_revoked').on(table.revoked),
    userEventIdx: index('idx_login_sessions_user_event').on(table.userId, table.event),
    chkEvent: check('chk_login_sessions_event', sql`${table.event} IN ('login', 'logout')`),
    chkDeviceType: check('chk_login_sessions_device_type', sql`${table.deviceType} IS NULL OR ${table.deviceType} IN ('desktop', 'mobile', 'tablet', 'unknown')`),
}));

export const blogCategories = pgTable('blog_categories', {
    id: uuid('id').primaryKey().defaultRandom(),
    nameFa: varchar('name_fa', { length: 200 }).notNull(),
    nameEn: varchar('name_en', { length: 200 }),
    slug: varchar('slug', { length: 200 }).notNull().unique(),
    sortOrder: integer('sort_order').default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    slugIdx: index('idx_blog_categories_slug').on(table.slug),
}));

export const blogPosts = pgTable('blog_posts', {
    id: uuid('id').primaryKey().defaultRandom(),
    titleFa: varchar('title_fa', { length: 500 }).notNull(),
    titleEn: varchar('title_en', { length: 500 }),
    slug: varchar('slug', { length: 500 }).notNull().unique(),
    excerptFa: text('excerpt_fa').notNull(),
    excerptEn: text('excerpt_en'),
    contentFa: text('content_fa').notNull(),
    contentEn: text('content_en'),
    coverImage: varchar('cover_image', { length: 1000 }),
    categoryId: uuid('category_id').references(() => blogCategories.id, { onDelete: 'set null' }),
    authorId: uuid('author_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    isPublished: boolean('is_published').default(false),
    publishedAt: timestamp('published_at'),
    viewCount: integer('view_count').default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    slugIdx: index('idx_blog_posts_slug').on(table.slug),
    categoryIdx: index('idx_blog_posts_category').on(table.categoryId),
    authorIdx: index('idx_blog_posts_author').on(table.authorId),
    publishedIdx: index('idx_blog_posts_published').on(table.isPublished),
    createdIdx: index('idx_blog_posts_created').on(table.createdAt),
}));

export const blogComments = pgTable('blog_comments', {
    id: uuid('id').primaryKey().defaultRandom(),
    postId: uuid('post_id').notNull().references(() => blogPosts.id, { onDelete: 'cascade' }),
    authorName: varchar('author_name', { length: 200 }).notNull(),
    authorEmail: varchar('author_email', { length: 300 }).notNull(),
    content: text('content').notNull(),
    status: varchar('status', { length: 20 }).default('pending').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    postIdx: index('idx_blog_comments_post').on(table.postId),
    statusIdx: index('idx_blog_comments_status').on(table.status),
    chkStatus: check('chk_blog_comments_status', sql`${table.status} IN ('pending', 'approved', 'rejected')`),
}));

// ─── AI Knowledge Base (RAG) ───
// Embeddings are stored as JSONB float arrays (pgvector is not available on
// the current host); cosine similarity is computed in the application layer.

export const knowledgeChunks = pgTable('knowledge_chunks', {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceType: varchar('source_type', { length: 20 }).notNull(),
    sourceRef: varchar('source_ref', { length: 200 }),
    title: text('title').notNull(),
    content: text('content').notNull(),
    language: varchar('language', { length: 5 }).default('both').notNull(),
    embedding: jsonb('embedding').$type<number[] | null>(),
    chunkIndex: integer('chunk_index').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    sourceIdx: index('idx_knowledge_chunks_source').on(table.sourceType, table.sourceRef),
    activeIdx: index('idx_knowledge_chunks_active').on(table.isActive),
    uniqSourceChunk: uniqueIndex('uq_knowledge_chunks_source_chunk').on(table.sourceType, table.sourceRef, table.chunkIndex),
    chkSourceType: check('chk_knowledge_chunks_source_type', sql`${table.sourceType} IN ('faq', 'system', 'site')`),
    chkLanguage: check('chk_knowledge_chunks_language', sql`${table.language} IN ('fa', 'en', 'both')`),
}));

// ─── Automated, selective SMS broadcasts to patients ───

export const smsBroadcasts = pgTable('sms_broadcasts', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 150 }).notNull(),
    message: text('message').notNull(),
    targetType: varchar('target_type', { length: 20 }).notNull().default('all'),
    targetPatientIds: jsonb('target_patient_ids').$type<string[] | null>(),
    daysOfWeek: jsonb('days_of_week').$type<number[]>().notNull().default([]),
    hour: integer('hour').notNull().default(9),
    minute: integer('minute').notNull().default(0),
    isActive: boolean('is_active').default(true).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    lastRunAt: timestamp('last_run_at'),
    nextRunAt: timestamp('next_run_at'),
    totalSent: integer('total_sent').default(0).notNull(),
    totalFailed: integer('total_failed').default(0).notNull(),
}, (table) => ({
    activeIdx: index('idx_sms_broadcasts_active').on(table.isActive),
    chkTargetType: check('chk_sms_broadcasts_target_type', sql`${table.targetType} IN ('all', 'specific')`),
    chkHour: check('chk_sms_broadcasts_hour', sql`${table.hour} BETWEEN 0 AND 23`),
    chkMinute: check('chk_sms_broadcasts_minute', sql`${table.minute} BETWEEN 0 AND 59`),
}));

export const smsBroadcastLogs = pgTable('sms_broadcast_logs', {
    id: uuid('id').primaryKey().defaultRandom(),
    broadcastId: uuid('broadcast_id').notNull().references(() => smsBroadcasts.id, { onDelete: 'cascade' }),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    sentAt: timestamp('sent_at').defaultNow().notNull(),
    status: varchar('status', { length: 20 }).notNull().default('sent'),
    error: text('error'),
    phone: varchar('phone', { length: 20 }),
}, (table) => ({
    broadcastIdx: index('idx_sms_broadcast_logs_broadcast').on(table.broadcastId),
    patientIdx: index('idx_sms_broadcast_logs_patient').on(table.patientId),
    sentAtIdx: index('idx_sms_broadcast_logs_sent_at').on(table.sentAt),
    statusIdx: index('idx_sms_broadcast_logs_status').on(table.status),
    uniqBroadcastPatientDay: sql`CREATE UNIQUE INDEX IF NOT EXISTS uq_sms_broadcast_logs_broadcast_patient_day ON sms_broadcast_logs(broadcast_id, patient_id, date(sent_at))`,
}));

/* ═══════════════════════════════════════════════════════════════════════════
   1. RECEPTION & QUEUE MANAGEMENT
   ═══════════════════════════════════════════════════════════════════════════ */

/** Physical consultation rooms patients are called into. */
export const clinicRooms = pgTable('clinic_rooms', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    location: varchar('location', { length: 200 }),
    notes: text('notes'),
    isActive: boolean('is_active').default(true).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    activeIdx: index('idx_clinic_rooms_active').on(table.isActive, table.sortOrder),
}));

/**
 * One row per patient arrival. Drives the reception dashboard, the queue
 * number shown to the patient and the consultation lifecycle timestamps.
 */
export const queueEntries = pgTable('queue_entries', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    visitId: uuid('visit_id').references(() => visits.id, { onDelete: 'set null' }),
    appointmentId: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    doctorId: uuid('doctor_id').references(() => users.id, { onDelete: 'set null' }),
    roomId: uuid('room_id').references(() => clinicRooms.id, { onDelete: 'set null' }),
    queueDate: date('queue_date').notNull(),
    /** Daily sequential queue number, restarts at 1 every day. */
    queueNumber: integer('queue_number').notNull(),
    /** Human readable reception reference, e.g. `R-14040115-007`. */
    receptionNumber: varchar('reception_number', { length: 40 }).notNull(),
    /** `walk_in` = unplanned arrival, `scheduled` = came from a booking. */
    source: varchar('source', { length: 20 }).default('walk_in').notNull(),
    priority: varchar('priority', { length: 20 }).default('normal').notNull(),
    status: varchar('status', { length: 25 }).default('waiting').notNull(),
    checkedInAt: timestamp('checked_in_at').defaultNow().notNull(),
    calledAt: timestamp('called_at'),
    consultationStartedAt: timestamp('consultation_started_at'),
    consultationCompletedAt: timestamp('consultation_completed_at'),
    checkedOutAt: timestamp('checked_out_at'),
    notes: text('notes'),
    createdById: uuid('created_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    dateStatusIdx: index('idx_queue_entries_date_status').on(table.queueDate, table.status),
    patientIdx: index('idx_queue_entries_patient').on(table.patientId),
    doctorDateIdx: index('idx_queue_entries_doctor_date').on(table.doctorId, table.queueDate),
    numberUnique: uniqueIndex('uq_queue_entries_date_number').on(table.queueDate, table.queueNumber),
    statusCheck: check('chk_queue_entries_status', sql`${table.status} IN ('waiting', 'called', 'in_consultation', 'completed', 'checked_out', 'no_show', 'cancelled')`),
    priorityCheck: check('chk_queue_entries_priority', sql`${table.priority} IN ('normal', 'urgent', 'emergency')`),
    sourceCheck: check('chk_queue_entries_source', sql`${table.source} IN ('walk_in', 'scheduled')`),
}));

/* ═══════════════════════════════════════════════════════════════════════════
   2. INSURANCE MANAGEMENT
   ═══════════════════════════════════════════════════════════════════════════ */

export const insuranceProviders = pgTable('insurance_providers', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 200 }).notNull(),
    code: varchar('code', { length: 50 }),
    /** `basic` (پایه) or `supplementary` (تکمیلی). */
    type: varchar('type', { length: 30 }).default('basic').notNull(),
    contactName: varchar('contact_name', { length: 150 }),
    phone: varchar('phone', { length: 30 }),
    email: varchar('email', { length: 200 }),
    address: text('address'),
    notes: text('notes'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    activeIdx: index('idx_insurance_providers_active').on(table.isActive),
    codeUnique: uniqueIndex('uq_insurance_providers_code').on(table.code),
    typeCheck: check('chk_insurance_providers_type', sql`${table.type} IN ('basic', 'supplementary', 'other')`),
}));

export const insurancePlans = pgTable('insurance_plans', {
    id: uuid('id').primaryKey().defaultRandom(),
    providerId: uuid('provider_id').notNull().references(() => insuranceProviders.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 200 }).notNull(),
    code: varchar('code', { length: 50 }),
    /** Percentage of the tariff the insurer pays (0-100). */
    coverageRate: decimal('coverage_rate', { precision: 5, scale: 2 }).default('0').notNull(),
    /** Percentage the patient always pays regardless of coverage. */
    copaymentRate: decimal('copayment_rate', { precision: 5, scale: 2 }).default('0').notNull(),
    /** Fixed amount the patient pays before coverage starts. */
    deductibleAmount: decimal('deductible_amount', { precision: 12, scale: 2 }).default('0').notNull(),
    maxCoverageAmount: decimal('max_coverage_amount', { precision: 14, scale: 2 }),
    validFrom: date('valid_from'),
    validTo: date('valid_to'),
    notes: text('notes'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    providerIdx: index('idx_insurance_plans_provider').on(table.providerId, table.isActive),
    coverageCheck: check('chk_insurance_plans_coverage', sql`${table.coverageRate} >= 0 AND ${table.coverageRate} <= 100`),
    copaymentCheck: check('chk_insurance_plans_copayment', sql`${table.copaymentRate} >= 0 AND ${table.copaymentRate} <= 100`),
}));

/** A patient's membership in an insurance plan (policy + eligibility state). */
export const patientInsurancePolicies = pgTable('patient_insurance_policies', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    providerId: uuid('provider_id').notNull().references(() => insuranceProviders.id),
    planId: uuid('plan_id').references(() => insurancePlans.id, { onDelete: 'set null' }),
    policyNumber: varchar('policy_number', { length: 80 }),
    membershipNumber: varchar('membership_number', { length: 80 }),
    holderName: varchar('holder_name', { length: 200 }),
    holderNationalId: char('holder_national_id', { length: 10 }),
    /** `self`, `spouse`, `child`, `parent`, `other`. */
    relationship: varchar('relationship', { length: 30 }).default('self').notNull(),
    validFrom: date('valid_from'),
    validTo: date('valid_to'),
    /** `active`, `expired`, `suspended`, `cancelled`. */
    status: varchar('status', { length: 20 }).default('active').notNull(),
    /** `unknown`, `eligible`, `ineligible`. */
    eligibilityStatus: varchar('eligibility_status', { length: 20 }).default('unknown').notNull(),
    eligibilityCheckedAt: timestamp('eligibility_checked_at'),
    eligibilityNotes: text('eligibility_notes'),
    isPrimary: boolean('is_primary').default(true).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: index('idx_patient_insurance_policies_patient').on(table.patientId, table.isPrimary),
    providerIdx: index('idx_patient_insurance_policies_provider').on(table.providerId),
    policyUnique: uniqueIndex('uq_patient_insurance_policies_number').on(table.providerId, table.policyNumber),
    statusCheck: check('chk_patient_insurance_policies_status', sql`${table.status} IN ('active', 'expired', 'suspended', 'cancelled')`),
    eligibilityCheck: check('chk_patient_insurance_policies_eligibility', sql`${table.eligibilityStatus} IN ('unknown', 'eligible', 'ineligible')`),
}));

export const insuranceClaims = pgTable('insurance_claims', {
    id: uuid('id').primaryKey().defaultRandom(),
    claimNumber: varchar('claim_number', { length: 40 }).notNull().unique(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    policyId: uuid('policy_id').references(() => patientInsurancePolicies.id, { onDelete: 'set null' }),
    providerId: uuid('provider_id').notNull().references(() => insuranceProviders.id),
    invoiceId: uuid('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    /** draft | submitted | under_review | approved | partially_approved | rejected | settled | cancelled */
    status: varchar('status', { length: 25 }).default('draft').notNull(),
    serviceDateFrom: date('service_date_from'),
    serviceDateTo: date('service_date_to'),
    totalAmount: decimal('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    claimedAmount: decimal('claimed_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    approvedAmount: decimal('approved_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    rejectedAmount: decimal('rejected_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    patientShareAmount: decimal('patient_share_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    deductibleApplied: decimal('deductible_applied', { precision: 14, scale: 2 }).default('0').notNull(),
    submittedAt: timestamp('submitted_at'),
    respondedAt: timestamp('responded_at'),
    settledAt: timestamp('settled_at'),
    rejectionReason: text('rejection_reason'),
    notes: text('notes'),
    createdById: uuid('created_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    statusIdx: index('idx_insurance_claims_status').on(table.status, table.createdAt),
    patientIdx: index('idx_insurance_claims_patient').on(table.patientId),
    providerIdx: index('idx_insurance_claims_provider').on(table.providerId, table.status),
    invoiceIdx: index('idx_insurance_claims_invoice').on(table.invoiceId),
    statusCheck: check('chk_insurance_claims_status', sql`${table.status} IN ('draft', 'submitted', 'under_review', 'approved', 'partially_approved', 'rejected', 'settled', 'cancelled')`),
}));

export const insuranceClaimItems = pgTable('insurance_claim_items', {
    id: uuid('id').primaryKey().defaultRandom(),
    claimId: uuid('claim_id').notNull().references(() => insuranceClaims.id, { onDelete: 'cascade' }),
    billingRecordId: uuid('billing_record_id').references(() => billingRecords.id, { onDelete: 'set null' }),
    invoiceItemId: uuid('invoice_item_id').references(() => invoiceItems.id, { onDelete: 'set null' }),
    serviceCode: varchar('service_code', { length: 50 }),
    description: varchar('description', { length: 500 }).notNull(),
    serviceDate: date('service_date'),
    amount: decimal('amount', { precision: 14, scale: 2 }).default('0').notNull(),
    claimedAmount: decimal('claimed_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    approvedAmount: decimal('approved_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    patientShareAmount: decimal('patient_share_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    /** pending | approved | partially_approved | rejected */
    status: varchar('status', { length: 25 }).default('pending').notNull(),
    rejectionReason: text('rejection_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    claimIdx: index('idx_insurance_claim_items_claim').on(table.claimId),
    billingIdx: index('idx_insurance_claim_items_billing').on(table.billingRecordId),
    statusCheck: check('chk_insurance_claim_items_status', sql`${table.status} IN ('pending', 'approved', 'partially_approved', 'rejected')`),
}));

export const insuranceSettlements = pgTable('insurance_settlements', {
    id: uuid('id').primaryKey().defaultRandom(),
    claimId: uuid('claim_id').notNull().references(() => insuranceClaims.id, { onDelete: 'cascade' }),
    providerId: uuid('provider_id').notNull().references(() => insuranceProviders.id),
    amount: decimal('amount', { precision: 14, scale: 2 }).notNull(),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
    method: varchar('method', { length: 30 }).default('bank_transfer').notNull(),
    reference: varchar('reference', { length: 120 }),
    notes: text('notes'),
    recordedById: uuid('recorded_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    claimIdx: index('idx_insurance_settlements_claim').on(table.claimId),
    providerIdx: index('idx_insurance_settlements_provider').on(table.providerId, table.receivedAt),
    amountCheck: check('chk_insurance_settlements_amount', sql`${table.amount} > 0`),
}));

/* ═══════════════════════════════════════════════════════════════════════════
   3. CLINICAL SAFETY — ICD-10, diagnoses, treatment plans, drug interactions
   ═══════════════════════════════════════════════════════════════════════════ */

export const icdCodes = pgTable('icd_codes', {
    code: varchar('code', { length: 10 }).primaryKey(),
    title: varchar('title', { length: 500 }).notNull(),
    titleFa: varchar('title_fa', { length: 500 }),
    chapter: varchar('chapter', { length: 200 }),
    category: varchar('category', { length: 100 }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    titleIdx: index('idx_icd_codes_title').on(table.title),
    categoryIdx: index('idx_icd_codes_category').on(table.category),
    activeIdx: index('idx_icd_codes_active').on(table.isActive),
}));

export const visitDiagnoses = pgTable('visit_diagnoses', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    visitId: uuid('visit_id').references(() => visits.id, { onDelete: 'set null' }),
    icdCode: varchar('icd_code', { length: 10 }).references(() => icdCodes.code, { onDelete: 'set null' }),
    description: varchar('description', { length: 500 }),
    /** preliminary | final | secondary */
    diagnosisType: varchar('diagnosis_type', { length: 20 }).default('preliminary').notNull(),
    /** provisional | confirmed | ruled_out */
    certainty: varchar('certainty', { length: 20 }).default('provisional').notNull(),
    /** Physician's free text exactly as entered (before ICD suggestion/selection). */
    originalText: text('original_text'),
    /** manual | icd_search | ai_assisted */
    codingSource: varchar('coding_source', { length: 20 }).default('manual').notNull(),
    /** Auditable snapshot of the accepted coding suggestion (validated by API, bounded size). */
    codingMeta: jsonb('coding_meta').$type<Record<string, unknown> | null>(),
    diagnosedAt: timestamp('diagnosed_at').defaultNow().notNull(),
    notes: text('notes'),
    createdById: uuid('created_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: index('idx_visit_diagnoses_patient').on(table.patientId, table.diagnosedAt),
    visitIdx: index('idx_visit_diagnoses_visit').on(table.visitId),
    icdIdx: index('idx_visit_diagnoses_icd').on(table.icdCode),
    typeCheck: check('chk_visit_diagnoses_type', sql`${table.diagnosisType} IN ('preliminary', 'final', 'secondary')`),
    certaintyCheck: check('chk_visit_diagnoses_certainty', sql`${table.certainty} IN ('provisional', 'confirmed', 'ruled_out')`),
    codingSourceCheck: check('chk_visit_diagnoses_coding_source', sql`${table.codingSource} IN ('manual', 'icd_search', 'ai_assisted')`),
}));

export const treatmentPlans = pgTable('treatment_plans', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    visitId: uuid('visit_id').references(() => visits.id, { onDelete: 'set null' }),
    diagnosisId: uuid('diagnosis_id').references(() => visitDiagnoses.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 300 }).notNull(),
    goals: text('goals'),
    interventions: text('interventions'),
    /** Snapshot of the medications in the plan: [{ name, dosage, frequency, duration }]. */
    medications: jsonb('medications').$type<Array<{ name: string; dosage?: string; frequency?: string; duration?: string }>>().default([]),
    followUpDate: date('follow_up_date'),
    /** active | completed | cancelled */
    status: varchar('status', { length: 20 }).default('active').notNull(),
    progressNotes: text('progress_notes'),
    createdById: uuid('created_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: index('idx_treatment_plans_patient').on(table.patientId, table.status),
    visitIdx: index('idx_treatment_plans_visit').on(table.visitId),
    statusCheck: check('chk_treatment_plans_status', sql`${table.status} IN ('active', 'completed', 'cancelled')`),
}));

/**
 * Curated pairwise drug interaction reference. Drug names are stored
 * normalised (lower-case, trimmed) so lookups can compare both directions.
 */
export const drugInteractions = pgTable('drug_interactions', {
    id: uuid('id').primaryKey().defaultRandom(),
    drugA: varchar('drug_a', { length: 150 }).notNull(),
    drugB: varchar('drug_b', { length: 150 }).notNull(),
    /** minor | moderate | major | contraindicated */
    severity: varchar('severity', { length: 20 }).notNull(),
    description: text('description').notNull(),
    recommendation: text('recommendation'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    pairUnique: uniqueIndex('uq_drug_interactions_pair').on(table.drugA, table.drugB),
    drugAIdx: index('idx_drug_interactions_drug_a').on(table.drugA),
    drugBIdx: index('idx_drug_interactions_drug_b').on(table.drugB),
    severityCheck: check('chk_drug_interactions_severity', sql`${table.severity} IN ('minor', 'moderate', 'major', 'contraindicated')`),
}));

/**
 * Maps whatever the prescriber typed (brand name, Persian transliteration,
 * misspelling) onto a canonical generic name so interaction and allergy
 * checks actually fire. Aliases are stored normalised.
 */
export const drugAliases = pgTable('drug_aliases', {
    id: uuid('id').primaryKey().defaultRandom(),
    alias: varchar('alias', { length: 150 }).notNull(),
    genericName: varchar('generic_name', { length: 150 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    aliasUnique: uniqueIndex('uq_drug_aliases_alias').on(table.alias),
    genericIdx: index('idx_drug_aliases_generic').on(table.genericName),
}));

/* ═══════════════════════════════════════════════════════════════════════════
   4. PROCUREMENT — suppliers, purchase orders, goods receipts, batches
   ═══════════════════════════════════════════════════════════════════════════ */

export const suppliers = pgTable('suppliers', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }),
    contactName: varchar('contact_name', { length: 150 }),
    phone: varchar('phone', { length: 30 }),
    email: varchar('email', { length: 200 }),
    address: text('address'),
    taxId: varchar('tax_id', { length: 50 }),
    paymentTerms: varchar('payment_terms', { length: 100 }),
    notes: text('notes'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    activeIdx: index('idx_suppliers_active').on(table.isActive),
    nameIdx: index('idx_suppliers_name').on(table.name),
}));

export const purchaseOrders = pgTable('purchase_orders', {
    id: uuid('id').primaryKey().defaultRandom(),
    orderNumber: varchar('order_number', { length: 40 }).notNull().unique(),
    supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
    /** draft | ordered | partially_received | received | cancelled */
    status: varchar('status', { length: 25 }).default('draft').notNull(),
    orderDate: date('order_date').notNull(),
    expectedDate: date('expected_date'),
    subtotal: decimal('subtotal', { precision: 14, scale: 2 }).default('0').notNull(),
    discountAmount: decimal('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxAmount: decimal('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    shippingAmount: decimal('shipping_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: decimal('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    notes: text('notes'),
    createdById: uuid('created_by_id').references(() => users.id),
    approvedById: uuid('approved_by_id').references(() => users.id),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    supplierIdx: index('idx_purchase_orders_supplier').on(table.supplierId),
    statusIdx: index('idx_purchase_orders_status').on(table.status, table.orderDate),
    statusCheck: check('chk_purchase_orders_status', sql`${table.status} IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')`),
}));

export const purchaseOrderItems = pgTable('purchase_order_items', {
    id: uuid('id').primaryKey().defaultRandom(),
    purchaseOrderId: uuid('purchase_order_id').notNull().references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    description: varchar('description', { length: 500 }).notNull(),
    quantity: decimal('quantity', { precision: 12, scale: 3 }).notNull(),
    unitCost: decimal('unit_cost', { precision: 12, scale: 2 }).notNull(),
    discountAmount: decimal('discount_amount', { precision: 12, scale: 2 }).default('0').notNull(),
    taxRate: decimal('tax_rate', { precision: 5, scale: 2 }).default('0').notNull(),
    lineTotal: decimal('line_total', { precision: 14, scale: 2 }).default('0').notNull(),
    receivedQuantity: decimal('received_quantity', { precision: 12, scale: 3 }).default('0').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    orderIdx: index('idx_purchase_order_items_order').on(table.purchaseOrderId),
    productIdx: index('idx_purchase_order_items_product').on(table.productId),
    quantityCheck: check('chk_purchase_order_items_quantity', sql`${table.quantity} > 0`),
}));

export const goodsReceipts = pgTable('goods_receipts', {
    id: uuid('id').primaryKey().defaultRandom(),
    receiptNumber: varchar('receipt_number', { length: 40 }).notNull().unique(),
    purchaseOrderId: uuid('purchase_order_id').references(() => purchaseOrders.id, { onDelete: 'set null' }),
    supplierId: uuid('supplier_id').notNull().references(() => suppliers.id),
    receivedDate: date('received_date').notNull(),
    /** Supplier's own invoice for this delivery (purchase invoice). */
    supplierInvoiceNumber: varchar('supplier_invoice_number', { length: 80 }),
    supplierInvoiceDate: date('supplier_invoice_date'),
    invoiceAmount: decimal('invoice_amount', { precision: 14, scale: 2 }),
    totalAmount: decimal('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    notes: text('notes'),
    receivedById: uuid('received_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    orderIdx: index('idx_goods_receipts_order').on(table.purchaseOrderId),
    supplierIdx: index('idx_goods_receipts_supplier').on(table.supplierId, table.receivedDate),
}));

export const goodsReceiptItems = pgTable('goods_receipt_items', {
    id: uuid('id').primaryKey().defaultRandom(),
    receiptId: uuid('receipt_id').notNull().references(() => goodsReceipts.id, { onDelete: 'cascade' }),
    purchaseOrderItemId: uuid('purchase_order_item_id').references(() => purchaseOrderItems.id, { onDelete: 'set null' }),
    productId: uuid('product_id').notNull().references(() => products.id),
    quantity: decimal('quantity', { precision: 12, scale: 3 }).notNull(),
    unitCost: decimal('unit_cost', { precision: 12, scale: 2 }).notNull(),
    batchNumber: varchar('batch_number', { length: 80 }),
    lotNumber: varchar('lot_number', { length: 80 }),
    expiryDate: date('expiry_date'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    receiptIdx: index('idx_goods_receipt_items_receipt').on(table.receiptId),
    productIdx: index('idx_goods_receipt_items_product').on(table.productId),
    quantityCheck: check('chk_goods_receipt_items_quantity', sql`${table.quantity} > 0`),
}));

/** Batch/lot level stock so expiry can be tracked and consumed FIFO. */
export const productBatches = pgTable('product_batches', {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    batchNumber: varchar('batch_number', { length: 80 }),
    lotNumber: varchar('lot_number', { length: 80 }),
    expiryDate: date('expiry_date'),
    quantityReceived: decimal('quantity_received', { precision: 12, scale: 3 }).notNull(),
    quantityRemaining: decimal('quantity_remaining', { precision: 12, scale: 3 }).notNull(),
    unitCost: decimal('unit_cost', { precision: 12, scale: 2 }),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    goodsReceiptItemId: uuid('goods_receipt_item_id').references(() => goodsReceiptItems.id, { onDelete: 'set null' }),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
    /** active | depleted | expired | damaged | written_off */
    status: varchar('status', { length: 20 }).default('active').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    productIdx: index('idx_product_batches_product').on(table.productId, table.status),
    expiryIdx: index('idx_product_batches_expiry').on(table.expiryDate),
    receiptItemIdx: index('idx_product_batches_receipt_item').on(table.goodsReceiptItemId),
    statusCheck: check('chk_product_batches_status', sql`${table.status} IN ('active', 'depleted', 'expired', 'damaged', 'written_off')`),
    remainingCheck: check('chk_product_batches_remaining', sql`${table.quantityRemaining} >= 0`),
}));

export const stockWriteOffs = pgTable('stock_write_offs', {
    id: uuid('id').primaryKey().defaultRandom(),
    batchId: uuid('batch_id').references(() => productBatches.id, { onDelete: 'set null' }),
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    quantity: decimal('quantity', { precision: 12, scale: 3 }).notNull(),
    /** expired | damaged | lost | other */
    reason: varchar('reason', { length: 30 }).notNull(),
    writeOffDate: date('write_off_date').notNull(),
    notes: text('notes'),
    performedById: uuid('performed_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    productIdx: index('idx_stock_write_offs_product').on(table.productId),
    dateIdx: index('idx_stock_write_offs_date').on(table.writeOffDate),
    reasonCheck: check('chk_stock_write_offs_reason', sql`${table.reason} IN ('expired', 'damaged', 'lost', 'other')`),
    quantityCheck: check('chk_stock_write_offs_quantity', sql`${table.quantity} > 0`),
}));

/* ═══════════════════════════════════════════════════════════════════════════
   5. INVOICING — invoices, line items, payments, credit notes, refunds
   ═══════════════════════════════════════════════════════════════════════════ */

export const invoices = pgTable('invoices', {
    id: uuid('id').primaryKey().defaultRandom(),
    invoiceNumber: varchar('invoice_number', { length: 40 }).notNull().unique(),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    visitId: uuid('visit_id').references(() => visits.id, { onDelete: 'set null' }),
    policyId: uuid('policy_id').references(() => patientInsurancePolicies.id, { onDelete: 'set null' }),
    /** draft | issued | partially_paid | paid | void */
    status: varchar('status', { length: 25 }).default('draft').notNull(),
    issueDate: date('issue_date').notNull(),
    dueDate: date('due_date'),
    subtotal: decimal('subtotal', { precision: 14, scale: 2 }).default('0').notNull(),
    discountAmount: decimal('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    discountPercent: decimal('discount_percent', { precision: 5, scale: 2 }).default('0').notNull(),
    taxRate: decimal('tax_rate', { precision: 5, scale: 2 }).default('0').notNull(),
    taxAmount: decimal('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: decimal('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    insuranceShareAmount: decimal('insurance_share_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    patientShareAmount: decimal('patient_share_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    paidAmount: decimal('paid_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    refundedAmount: decimal('refunded_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    balanceAmount: decimal('balance_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    notes: text('notes'),
    createdById: uuid('created_by_id').references(() => users.id),
    voidedAt: timestamp('voided_at'),
    voidReason: text('void_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
    patientIdx: index('idx_invoices_patient').on(table.patientId, table.issueDate),
    statusIdx: index('idx_invoices_status').on(table.status, table.issueDate),
    visitIdx: index('idx_invoices_visit').on(table.visitId),
    policyIdx: index('idx_invoices_policy').on(table.policyId),
    statusCheck: check('chk_invoices_status', sql`${table.status} IN ('draft', 'issued', 'partially_paid', 'paid', 'void')`),
    discountCheck: check('chk_invoices_discount_percent', sql`${table.discountPercent} >= 0 AND ${table.discountPercent} <= 100`),
    taxRateCheck: check('chk_invoices_tax_rate', sql`${table.taxRate} >= 0 AND ${table.taxRate} <= 100`),
}));

export const invoiceItems = pgTable('invoice_items', {
    id: uuid('id').primaryKey().defaultRandom(),
    invoiceId: uuid('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
    billingRecordId: uuid('billing_record_id').references(() => billingRecords.id, { onDelete: 'set null' }),
    procedureCodeId: uuid('procedure_code_id').references(() => procedureCodes.id, { onDelete: 'set null' }),
    description: varchar('description', { length: 500 }).notNull(),
    quantity: decimal('quantity', { precision: 12, scale: 3 }).default('1').notNull(),
    unitPrice: decimal('unit_price', { precision: 14, scale: 2 }).notNull(),
    discountAmount: decimal('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxRate: decimal('tax_rate', { precision: 5, scale: 2 }).default('0').notNull(),
    lineTotal: decimal('line_total', { precision: 14, scale: 2 }).default('0').notNull(),
    insuranceShareAmount: decimal('insurance_share_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    patientShareAmount: decimal('patient_share_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    invoiceIdx: index('idx_invoice_items_invoice').on(table.invoiceId),
    billingIdx: index('idx_invoice_items_billing').on(table.billingRecordId),
    quantityCheck: check('chk_invoice_items_quantity', sql`${table.quantity} > 0`),
}));

export const invoicePayments = pgTable('invoice_payments', {
    id: uuid('id').primaryKey().defaultRandom(),
    invoiceId: uuid('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
    amount: decimal('amount', { precision: 14, scale: 2 }).notNull(),
    /** cash | card | bank_transfer | online | insurance | other */
    method: varchar('method', { length: 25 }).default('cash').notNull(),
    reference: varchar('reference', { length: 120 }),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
    notes: text('notes'),
    recordedById: uuid('recorded_by_id').references(() => users.id),
    cashbookEntryId: uuid('cashbook_entry_id').references(() => cashbookEntries.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    invoiceIdx: index('idx_invoice_payments_invoice').on(table.invoiceId),
    paidAtIdx: index('idx_invoice_payments_paid_at').on(table.paidAt),
    amountCheck: check('chk_invoice_payments_amount', sql`${table.amount} > 0`),
    methodCheck: check('chk_invoice_payments_method', sql`${table.method} IN ('cash', 'card', 'bank_transfer', 'online', 'insurance', 'other')`),
}));

export const creditNotes = pgTable('credit_notes', {
    id: uuid('id').primaryKey().defaultRandom(),
    creditNumber: varchar('credit_number', { length: 40 }).notNull().unique(),
    invoiceId: uuid('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    amount: decimal('amount', { precision: 14, scale: 2 }).notNull(),
    reason: text('reason').notNull(),
    /** issued | applied | void */
    status: varchar('status', { length: 20 }).default('issued').notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    appliedAt: timestamp('applied_at'),
    createdById: uuid('created_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    invoiceIdx: index('idx_credit_notes_invoice').on(table.invoiceId),
    patientIdx: index('idx_credit_notes_patient').on(table.patientId),
    statusCheck: check('chk_credit_notes_status', sql`${table.status} IN ('issued', 'applied', 'void')`),
    amountCheck: check('chk_credit_notes_amount', sql`${table.amount} > 0`),
}));

export const refunds = pgTable('refunds', {
    id: uuid('id').primaryKey().defaultRandom(),
    refundNumber: varchar('refund_number', { length: 40 }).notNull().unique(),
    invoiceId: uuid('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    patientId: uuid('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
    amount: decimal('amount', { precision: 14, scale: 2 }).notNull(),
    method: varchar('method', { length: 25 }).default('cash').notNull(),
    reason: text('reason').notNull(),
    reference: varchar('reference', { length: 120 }),
    refundedAt: timestamp('refunded_at').defaultNow().notNull(),
    recordedById: uuid('recorded_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
    invoiceIdx: index('idx_refunds_invoice').on(table.invoiceId),
    patientIdx: index('idx_refunds_patient').on(table.patientId),
    refundedAtIdx: index('idx_refunds_refunded_at').on(table.refundedAt),
    amountCheck: check('chk_refunds_amount', sql`${table.amount} > 0`),
    methodCheck: check('chk_refunds_method', sql`${table.method} IN ('cash', 'card', 'bank_transfer', 'online', 'insurance', 'other')`),
}));

export const patientClinicalSummaries = pgTable('patient_clinical_summaries', {
    id: uuid('id').primaryKey().defaultRandom(),
    patientId: uuid('patient_id').notNull().unique().references(() => patients.id, { onDelete: 'cascade' }),
    summary: text('summary').notNull(),
    provider: varchar('provider', { length: 50 }).notNull().default('gemini'),
    model: varchar('model', { length: 100 }).notNull(),
    language: varchar('language', { length: 10 }).notNull().default('fa'),
    promptVersion: varchar('prompt_version', { length: 20 }).notNull().default('1.0.0'),
    inputHash: varchar('input_hash', { length: 64 }).notNull(),
    generatedAt: timestamp('generated_at').notNull().defaultNow(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
});
