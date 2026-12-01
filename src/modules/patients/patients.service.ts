import path from 'node:path'
import type { DB } from '../../db/client'
import {
  patients,
  users,
  diseases,
  medications,
  allergies,
  pregnancies,
  attachments,
  documentExtractions,
  vaccinations,
} from '../../db/schema'
import { eq, and, or, notInArray, asc, desc, sql, ilike, inArray, gte, lte } from 'drizzle-orm'
import { NotFoundError, ConflictError } from '../../shared/errors'
import { getInsuranceInfo } from '../../shared/constants/insurance'
import { fileService } from '../../shared/services'
import type { CreatePatientDto, UpdatePatientDto, SearchPatientsDto, ListPatientsDto } from './patients.schema'
import bcrypt from 'bcrypt'
import { env } from '../../config/env.js'

const PATIENT_LIST_SELECT = {
  id: patients.id,
  firstName: patients.firstName,
  lastName: patients.lastName,
  nationalId: patients.nationalId,
  isForeign: patients.isForeign,
  nationality: patients.nationality,
  phone: patients.phone,
  birthDate: patients.birthDate,
  birthDateExact: patients.birthDateExact,
  insuranceCode: patients.insuranceCode,
  insuranceType: patients.insuranceType,
  maritalStatus: patients.maritalStatus,
  createdAt: patients.createdAt,
}

const PATIENT_ORDER_MAP: Record<string, ReturnType<typeof asc>[]> = {
  created_at_desc: [desc(patients.createdAt)],
  created_at_asc: [asc(patients.createdAt)],
  full_name_asc: [asc(patients.firstName), asc(patients.lastName)],
  full_name_desc: [desc(patients.firstName), desc(patients.lastName)],
  national_id_asc: [asc(patients.nationalId)],
  national_id_desc: [desc(patients.nationalId)],
  phone_asc: [asc(patients.phone)],
  phone_desc: [desc(patients.phone)],
  birth_date_asc: [asc(patients.birthDate)],
  birth_date_desc: [desc(patients.birthDate)],
  marital_status_asc: [asc(patients.maritalStatus)],
  marital_status_desc: [desc(patients.maritalStatus)],
}

export class PatientService {
  constructor(private db: DB) {}

  async create(dto: CreatePatientDto, uploadedFiles: Array<{ type: string; fieldname?: string; originalName: string; filePath: string; fileHash?: string; fileSize?: number; mimeType?: string; relativePath?: string }>) {
    try {
      const newPatient = await this.db.transaction(async (tx) => {
      const [insertedPatient] = await tx
        .insert(patients)
        .values({
          firstName: dto.patient.first_name,
          lastName: dto.patient.last_name,
          nationalId: dto.patient.national_id || null,
          isForeign: dto.patient.is_foreign ?? false,
          nationality: dto.patient.nationality || null,
          insuranceCode: dto.patient.insurance_code || null,
          insuranceType: dto.patient.insurance_type || null,
          birthDate: dto.patient.birth_date || null,
          birthDateExact: dto.patient.birth_date_exact ?? null,
          phone: dto.patient.phone || null,
          address: dto.patient.address || null,
          maritalStatus: dto.patient.marital_status || null,
          smoking: dto.patient.smoking || null,
          bmi: dto.patient.bmi ? String(dto.patient.bmi) : null,
          exercise: dto.patient.exercise || null,
          alcohol: dto.patient.alcohol || null,
          confidentialNotes: dto.patient.confidential_notes || null,
        })
        .returning()

      if (dto.patient.diseases && dto.patient.diseases.length > 0) {
        await tx.insert(diseases).values(
          dto.patient.diseases.map((d) => ({
            patientId: insertedPatient.id,
            name: d.name,
            diagnosedAt: d.diagnosed_at || null,
          }))
        )
      }

      if (dto.patient.medications && dto.patient.medications.length > 0) {
        await tx.insert(medications).values(
          dto.patient.medications.map((m) => ({
            patientId: insertedPatient.id,
            name: m.name,
            dosage: m.dosage || null,
          }))
        )
      }

      if (dto.patient.allergies && dto.patient.allergies.length > 0) {
        await tx.insert(allergies).values(
          dto.patient.allergies.map((a) => ({
            patientId: insertedPatient.id,
            substance: a.substance,
            severity: a.severity || '\u0645\u062A\u0648\u0633\u0637',
          }))
        )
      }

      if (dto.patient.pregnancies && dto.patient.pregnancies.length > 0) {
        await tx.insert(pregnancies).values(
          dto.patient.pregnancies.map((p) => ({
            patientId: insertedPatient.id,
            gravidaIndex: p.gravida_index ?? null,
            status: p.status || 'completed',
            lmp: p.lmp || null,
            edd: p.edd || null,
            endDate: p.end_date || null,
            gestationalAgeWeeks: p.gestational_age_weeks ?? null,
            gestationalAgeDays: p.gestational_age_days ?? null,
            outcome: p.outcome || null,
            deliveryMethod: p.delivery_method || null,
            anesthesiaType: p.anesthesia_type || null,
            maternalComplications: p.maternal_complications || [],
            prenatalScreenings: p.prenatal_screenings || {},
            newbornsDetails: p.newborns_details || [],
            notes: p.notes || null,
          }))
        )
      }

      if (dto.patient.vaccinations && dto.patient.vaccinations.length > 0) {
        await tx.insert(vaccinations).values(
          dto.patient.vaccinations.map((v) => ({
            patientId: insertedPatient.id,
            vaccineName: v.vaccine_name,
            doseNumber: v.dose_number || null,
            dateAdministered: v.date_administered || null,
            lotNumber: v.lot_number || null,
            manufacturer: v.manufacturer || null,
            site: v.site || null,
            administeredBy: v.administered_by || null,
            nextDoseDate: v.next_dose_date || null,
            status: v.status || 'completed',
            notes: v.notes || null,
          }))
        )
      }

      if (uploadedFiles.length > 0) {
        await tx.insert(attachments).values(
          uploadedFiles.map((file) => ({
            patientId: insertedPatient.id,
            fileType: file.type || (file.fieldname?.replace(/\[\]$/, '') ?? 'unknown'),
            fileName: file.originalName,
            filePath: file.filePath,
            fileHash: file.fileHash ?? '',
            fileSize: file.fileSize ?? 0,
            mimeType: file.mimeType ?? 'application/octet-stream',
            storagePath: file.relativePath ?? '',
          }))
        )
      }

      if (insertedPatient.phone) {
        const passwordHash = await bcrypt.hash(insertedPatient.phone, 12)
        await tx.insert(users).values({
          phone: insertedPatient.phone,
          passwordHash,
          role: 'patient',
          patientId: insertedPatient.id,
          fullName: `${insertedPatient.firstName} ${insertedPatient.lastName}`,
          phoneConfirmed: true,
          status: 'approved',
          requiresPasswordChange: true,
        })
      }

      return insertedPatient
    })

      return newPatient
    } catch (error: any) {
      const pgCode = error?.code || error?.cause?.code
      const pgConstraint = error?.constraint || error?.cause?.constraint || ''
      if (pgCode === '23505') {
        let message = ''
        let existingPatientId: string | null = null

        const isNationalIdConflict =
          pgConstraint.includes('national_id') || String(error?.message || '').includes('national_id')
        const isPhoneConflict =
          pgConstraint.includes('phone') || String(error?.message || '').includes('users_phone_key')

        if (isNationalIdConflict && dto.patient.national_id) {
          message = 'این کد ملی قبلاً ثبت شده است'
          const existing = await this.db
            .select({ id: patients.id })
            .from(patients)
            .where(eq(patients.nationalId, dto.patient.national_id))
            .limit(1)
          existingPatientId = existing[0]?.id ?? null
        } else if (isPhoneConflict && dto.patient.phone) {
          message = 'این شماره تلفن قبلاً ثبت شده است'
          const existing = await this.db
            .select({ id: patients.id })
            .from(patients)
            .where(eq(patients.phone, dto.patient.phone))
            .limit(1)
          existingPatientId = existing[0]?.id ?? null
        } else {
          message = 'اطلاعات تکراری است'
          const existing = await this.db
            .select({ id: patients.id })
            .from(patients)
            .where(
              or(
                eq(patients.nationalId, dto.patient.national_id || ''),
                eq(patients.phone, dto.patient.phone || '')
              )
            )
            .limit(1)
          existingPatientId = existing[0]?.id ?? null
        }

        throw new ConflictError(message, { patientId: existingPatientId })
      }
      throw error
    }
  }

  /**
   * Demographics-only view used by staff who may register or maintain patient
   * contact details without access to clinical records.
   */
  async findByIdBasic(id: string) {
    const [patient] = await this.db
      .select({
        ...PATIENT_LIST_SELECT,
        address: patients.address,
      })
      .from(patients)
      .where(and(eq(patients.id, id), eq(patients.isDeleted, false)))
      .limit(1)

    if (!patient) throw new NotFoundError('Patient')
    return patient
  }

  async list(dto: ListPatientsDto) {
    const conditions: any[] = [eq(patients.isDeleted, false)]

    const pattern = dto.q ? `%${dto.q}%` : null
    if (pattern) {
      conditions.push(
        or(
          ilike(patients.firstName, pattern),
          ilike(patients.lastName, pattern),
          ilike(patients.phone, pattern),
          ilike(patients.nationalId, pattern),
        )
      )
    }

    if (dto.insurance_type) {
      conditions.push(eq(patients.insuranceType, dto.insurance_type))
    }

    if (dto.created_from) {
      conditions.push(gte(patients.createdAt, new Date(dto.created_from)))
    }
    if (dto.created_to) {
      conditions.push(lte(patients.createdAt, new Date(dto.created_to)))
    }

    if (dto.birth_from) {
      conditions.push(gte(patients.birthDate, dto.birth_from))
    }
    if (dto.birth_to) {
      conditions.push(lte(patients.birthDate, dto.birth_to))
    }

    if (dto.marital_status) {
      conditions.push(eq(patients.maritalStatus, dto.marital_status))
    }

    const where = and(...conditions)
    const orderBy = PATIENT_ORDER_MAP[dto.sort]

    const paginated = Boolean(dto.page && dto.limit)

    if (!paginated) {
      const data = await this.db
        .select(PATIENT_LIST_SELECT)
        .from(patients)
        .where(where)
        .orderBy(...orderBy)

      return {
        data,
        total: data.length,
        page: 1,
        limit: data.length,
        totalPages: data.length === 0 ? 0 : 1,
        hasMore: false,
      }
    }

    const offset = (dto.page! - 1) * dto.limit!
    const [rows, countResult] = await Promise.all([
      this.db
        .select(PATIENT_LIST_SELECT)
        .from(patients)
        .where(where)
        .orderBy(...orderBy)
        .limit(dto.limit!)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(patients)
        .where(where),
    ])

    const total = countResult[0]?.count ?? 0
    const totalPages = Math.ceil(total / dto.limit!)

    return {
      data: rows,
      total,
      page: dto.page!,
      limit: dto.limit!,
      totalPages,
      hasMore: dto.page! < totalPages,
    }
  }

  async search(dto: SearchPatientsDto) {
    const filters: any[] = [eq(patients.isDeleted, false)]

    if (dto.q) {
      const pattern = `%${dto.q}%`
      filters.push(
        or(
          ilike(patients.firstName, pattern),
          ilike(patients.lastName, pattern),
          ilike(patients.phone, pattern),
          ilike(patients.nationalId, pattern),
        )
      )
    } else {
      if (dto.first_name) {
        filters.push(ilike(patients.firstName, `%${dto.first_name}%`))
      }
      if (dto.last_name) {
        filters.push(ilike(patients.lastName, `%${dto.last_name}%`))
      }
      if (dto.phone) {
        filters.push(ilike(patients.phone, `%${dto.phone}%`))
      }
      if (dto.national_id) {
        filters.push(ilike(patients.nationalId, `%${dto.national_id}%`))
      }
    }

    return this.db
      .select({
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        nationalId: patients.nationalId,
        isForeign: patients.isForeign,
        nationality: patients.nationality,
        phone: patients.phone,
        birthDate: patients.birthDate,
        birthDateExact: patients.birthDateExact,
        insuranceCode: patients.insuranceCode,
        insuranceType: patients.insuranceType,
        maritalStatus: patients.maritalStatus,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .where(and(...filters))
      .orderBy(desc(patients.createdAt))
      .limit(50)
  }

  async findById(id: string) {
    const patientData = await this.db.transaction(async (tx) => {
      const [patient] = await tx
        .select({
          id: patients.id,
          firstName: patients.firstName,
          lastName: patients.lastName,
          nationalId: patients.nationalId,
          is_foreign: patients.isForeign,
          nationality: patients.nationality,
          insuranceCode: patients.insuranceCode,
          insuranceType: patients.insuranceType,
          birth_date: patients.birthDate,
          birth_date_exact: patients.birthDateExact,
          phone: patients.phone,
          address: patients.address,
          maritalStatus: patients.maritalStatus,
          smoking: patients.smoking,
          bmi: patients.bmi,
          exercise: patients.exercise,
          alcohol: patients.alcohol,
          confidentialNotes: patients.confidentialNotes,
        })
        .from(patients)
        .where(eq(patients.id, id))

      if (!patient) throw new NotFoundError('Patient')

      const [diseasesList, medicationsList, allergiesList, obstetricHistory, attachmentsList, vaccinationsList] =
        await Promise.all([
          tx
            .select({ name: diseases.name, diagnosed_at: diseases.diagnosedAt, id: diseases.id })
            .from(diseases)
            .where(eq(diseases.patientId, id)),
          tx
            .select({ name: medications.name, dosage: medications.dosage, id: medications.id })
            .from(medications)
            .where(eq(medications.patientId, id)),
          tx
            .select({ substance: allergies.substance, severity: allergies.severity, id: allergies.id })
            .from(allergies)
            .where(eq(allergies.patientId, id)),
          tx
            .select()
            .from(pregnancies)
            .where(eq(pregnancies.patientId, id))
            .orderBy(pregnancies.gravidaIndex),
          tx
            .select({
              id: attachments.id,
              fileType: attachments.fileType,
              fileName: attachments.fileName,
              filePath: attachments.filePath,
              fileHash: attachments.fileHash,
              fileSize: attachments.fileSize,
              mimeType: attachments.mimeType,
              storagePath: attachments.storagePath,
              createdAt: attachments.createdAt,
            })
            .from(attachments)
            .where(and(eq(attachments.patientId, id), eq(attachments.isDeleted, false))),
          tx
            .select()
            .from(vaccinations)
            .where(eq(vaccinations.patientId, id))
            .orderBy(sql`${vaccinations.dateAdministered} DESC NULLS LAST`),
        ])

      const addDownloadUrl = (file: any) => ({
        ...file,
        downloadUrl: null as string | null,
      })

      const groupedAttachments = {
        ultrasound: attachmentsList.filter((f) => f.fileType === 'ultrasound').map(addDownloadUrl),
        lab: attachmentsList.filter((f) => f.fileType === 'lab').map(addDownloadUrl),
        prescription: attachmentsList.filter((f) => f.fileType === 'prescription').map(addDownloadUrl),
        patientFiles: attachmentsList.filter((f) => f.fileType === 'patient_files').map(addDownloadUrl),
      }

      return {
        ...patient,
        insurance: getInsuranceInfo(patient.insuranceType),
        diseases: diseasesList,
        medications: medicationsList,
        allergies: allergiesList,
        obstetricHistory,
        attachments: groupedAttachments,
        vaccinations: vaccinationsList,
      }
    })

    return patientData
  }

  async update(
    patientId: string,
    dto: UpdatePatientDto,
    uploadedFiles: Array<{ type: string; fieldname?: string; originalName: string; filePath: string; fileHash?: string; fileSize?: number; mimeType?: string; relativePath?: string }>
  ) {
    try {
      const result = await this.db.transaction(async (tx) => {
      const p = dto.patient
      const updatedPatientList = await tx
        .update(patients)
        .set({
          ...(p.first_name !== undefined && { firstName: p.first_name }),
          ...(p.last_name !== undefined && { lastName: p.last_name }),
          ...(p.national_id !== undefined && { nationalId: p.national_id ?? null }),
          ...(p.is_foreign !== undefined && { isForeign: p.is_foreign }),
          ...(p.nationality !== undefined && { nationality: p.nationality ?? null }),
          ...(p.insurance_code !== undefined && { insuranceCode: p.insurance_code ?? null }),
          ...(p.insurance_type !== undefined && { insuranceType: p.insurance_type ?? null }),
          ...(p.birth_date !== undefined && { birthDate: p.birth_date ?? null }),
          ...(p.birth_date_exact !== undefined && { birthDateExact: p.birth_date_exact ?? null }),
          ...(p.phone !== undefined && { phone: p.phone ?? null }),
          ...(p.address !== undefined && { address: p.address ?? null }),
          ...(p.marital_status !== undefined && { maritalStatus: p.marital_status ?? null }),
          ...(p.smoking !== undefined && { smoking: p.smoking ?? null }),
          ...(p.bmi !== undefined && { bmi: p.bmi ? String(p.bmi) : null }),
          ...(p.exercise !== undefined && { exercise: p.exercise ?? null }),
          ...(p.alcohol !== undefined && { alcohol: p.alcohol ?? null }),
          ...(p.confidential_notes !== undefined && { confidentialNotes: p.confidential_notes ?? null }),
          updatedAt: new Date(),
        })
        .where(eq(patients.id, patientId))
        .returning()

      if (updatedPatientList.length === 0) throw new NotFoundError('Patient')

      if (p.diseases !== undefined) {
        const incomingIds = p.diseases.filter((d) => d.id).map((d) => d.id!)
        await syncRelated(tx, diseases, diseases.patientId, patientId, incomingIds)
        for (const d of p.diseases) {
          const payload = { patientId, name: d.name, diagnosedAt: d.diagnosed_at ?? null }
          if (d.id) {
            await tx.update(diseases).set(payload).where(eq(diseases.id, d.id))
          } else {
            await tx.insert(diseases).values(payload)
          }
        }
      }

      if (p.medications !== undefined) {
        const incomingIds = p.medications.filter((m) => m.id).map((m) => m.id!)
        await syncRelated(tx, medications, medications.patientId, patientId, incomingIds)
        for (const m of p.medications) {
          const payload = { patientId, name: m.name, dosage: m.dosage ?? null }
          if (m.id) {
            await tx.update(medications).set(payload).where(eq(medications.id, m.id))
          } else {
            await tx.insert(medications).values(payload)
          }
        }
      }

      if (p.allergies !== undefined) {
        const incomingIds = p.allergies.filter((a) => a.id).map((a) => a.id!)
        await syncRelated(tx, allergies, allergies.patientId, patientId, incomingIds)
        for (const a of p.allergies) {
          const payload = { patientId, substance: a.substance, severity: a.severity ?? '\u0645\u062A\u0648\u0633\u0637' }
          if (a.id) {
            await tx.update(allergies).set(payload).where(eq(allergies.id, a.id))
          } else {
            await tx.insert(allergies).values(payload)
          }
        }
      }

      if (p.pregnancies !== undefined) {
        const incomingIds = p.pregnancies.filter((pg) => pg.id).map((pg) => pg.id!)
        await syncRelated(tx, pregnancies, pregnancies.patientId, patientId, incomingIds)
        for (const pg of p.pregnancies) {
          const payload = {
            patientId,
            gravidaIndex: pg.gravida_index ?? null,
            status: pg.status || 'completed',
            lmp: pg.lmp || null,
            edd: pg.edd || null,
            endDate: pg.end_date || null,
            gestationalAgeWeeks: pg.gestational_age_weeks ?? null,
            gestationalAgeDays: pg.gestational_age_days ?? null,
            outcome: pg.outcome || null,
            deliveryMethod: pg.delivery_method || null,
            anesthesiaType: pg.anesthesia_type || null,
            maternalComplications: pg.maternal_complications || [],
            prenatalScreenings: pg.prenatal_screenings || {},
            newbornsDetails: pg.newborns_details || [],
            notes: pg.notes || null,
          }
          if (pg.id) {
            await tx.update(pregnancies).set(payload).where(eq(pregnancies.id, pg.id))
          } else {
            await tx.insert(pregnancies).values(payload)
          }
        }
      }

      if (p.vaccinations !== undefined) {
        const incomingIds = p.vaccinations.filter((v) => v.id).map((v) => v.id!)
        await syncRelated(tx, vaccinations, vaccinations.patientId, patientId, incomingIds)
        for (const v of p.vaccinations) {
          const payload = {
            patientId,
            vaccineName: v.vaccine_name,
            doseNumber: v.dose_number || null,
            dateAdministered: v.date_administered || null,
            lotNumber: v.lot_number || null,
            manufacturer: v.manufacturer || null,
            site: v.site || null,
            administeredBy: v.administered_by || null,
            nextDoseDate: v.next_dose_date || null,
            status: v.status || 'completed',
            notes: v.notes || null,
          }
          if (v.id) {
            await tx.update(vaccinations).set(payload).where(eq(vaccinations.id, v.id))
          } else {
            await tx.insert(vaccinations).values(payload)
          }
        }
      }

      if (uploadedFiles.length > 0) {
        await tx.insert(attachments).values(
          uploadedFiles.map((file) => ({
            patientId,
            fileType: file.type || (file.fieldname?.replace(/\[\]$/, '') ?? 'unknown'),
            fileName: file.originalName,
            filePath: file.filePath,
            fileHash: file.fileHash ?? '',
            fileSize: file.fileSize ?? 0,
            mimeType: file.mimeType ?? 'application/octet-stream',
            storagePath: file.relativePath ?? '',
          }))
        )
      }

      return updatedPatientList[0]
    })

    return result
    } catch (error: any) {
      const pgCode = error?.code || error?.cause?.code
      const pgConstraint = error?.constraint || error?.cause?.constraint || ''
      if (pgCode === '23505') {
        if (pgConstraint.includes('national_id') || String(error?.message || '').includes('national_id')) {
          throw new ConflictError('این کد ملی قبلاً ثبت شده است')
        }
        if (pgConstraint.includes('phone') || String(error?.message || '').includes('users_phone_key')) {
          throw new ConflictError('این شماره تلفن قبلاً ثبت شده است')
        }
        throw new ConflictError('اطلاعات تکراری است')
      }
      throw error
    }
  }

  async deleteAttachment(patientId: string, attachmentId: string) {
    return this.db.transaction(async (tx) => {
      const [attachment] = await tx
        .select()
        .from(attachments)
        .where(and(eq(attachments.id, attachmentId), eq(attachments.patientId, patientId)))

      if (!attachment) throw new NotFoundError('Attachment')

      if (attachment.storagePath) {
        await fileService.moveFileToTrash(attachment.storagePath)
      } else {
        const filename = path.basename(attachment.filePath)
        await fileService.deleteFile(path.join(fileService.getBaseDir(), filename))
      }

      await tx.delete(attachments).where(eq(attachments.id, attachmentId))

      return { id: attachmentId }
    })
  }

  async listAttachments(patientId: string) {
    return this.db
      .select({
        id: attachments.id,
        fileType: attachments.fileType,
        fileName: attachments.fileName,
        filePath: attachments.filePath,
        fileHash: attachments.fileHash,
        fileSize: attachments.fileSize,
        mimeType: attachments.mimeType,
        storagePath: attachments.storagePath,
        createdAt: attachments.createdAt,
        extractionId: documentExtractions.id,
        extractionStatus: documentExtractions.status,
        extractionDocumentType: documentExtractions.documentType,
        extractionConfidence: documentExtractions.confidence,
        extractionProcessedAt: documentExtractions.processedAt,
      })
      .from(attachments)
      .leftJoin(documentExtractions, eq(documentExtractions.attachmentId, attachments.id))
      .where(and(eq(attachments.patientId, patientId), eq(attachments.isDeleted, false)))
      .orderBy(desc(attachments.createdAt))
  }

  async addAttachments(patientId: string, files: Array<{
    type: string
    originalName: string
    filePath: string
    fileHash?: string
    fileSize?: number
    mimeType?: string
    relativePath?: string
  }>) {
    await this.db.transaction(async (tx) => {
      if (files.length === 0) return
      await tx.insert(attachments).values(
        files.map((file) => ({
          patientId,
          fileType: file.type,
          fileName: file.originalName,
          filePath: file.filePath,
          fileHash: file.fileHash ?? '',
          fileSize: file.fileSize ?? 0,
          mimeType: file.mimeType ?? 'application/octet-stream',
          storagePath: file.relativePath ?? '',
        }))
      )
    })
    return this.listAttachments(patientId)
  }

  async getDoctors() {
    return this.db
      .select({
        id: users.id,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
      })
      .from(users)
      .where(
        and(
          inArray(users.role, ['doctor', 'admin_doctor']),
          eq(users.status, 'approved'),
        )
      )
      .orderBy(users.fullName)
  }

  async updateMyProfile(patientId: string, data: Record<string, any>) {
    try {
      const result = await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(patients)
        .set({
          ...(data.first_name !== undefined && { firstName: data.first_name }),
          ...(data.last_name !== undefined && { lastName: data.last_name }),
          ...(data.insurance_code !== undefined && { insuranceCode: data.insurance_code ?? null }),
          ...(data.insurance_type !== undefined && { insuranceType: data.insurance_type ?? null }),
          ...(data.birth_date !== undefined && { birthDate: data.birth_date ?? null }),
          ...(data.birth_date_exact !== undefined && { birthDateExact: data.birth_date_exact ?? null }),
          ...(data.phone !== undefined && { phone: data.phone ?? null }),
          ...(data.address !== undefined && { address: data.address ?? null }),
          ...(data.marital_status !== undefined && { maritalStatus: data.marital_status ?? null }),
          ...(data.smoking !== undefined && { smoking: data.smoking ?? null }),
          ...(data.bmi !== undefined && { bmi: data.bmi ? String(data.bmi) : null }),
          ...(data.exercise !== undefined && { exercise: data.exercise ?? null }),
          ...(data.alcohol !== undefined && { alcohol: data.alcohol ?? null }),
          updatedAt: new Date(),
        })
        .where(eq(patients.id, patientId))
        .returning()

      if (!updated) throw new NotFoundError('Patient')

      if (updated.phone) {
        await tx
          .update(users)
          .set({ phone: updated.phone })
          .where(eq(users.patientId, patientId))
      }

      return updated
    })

    return result
    } catch (error: any) {
      const pgCode = error?.code || error?.cause?.code
      const pgConstraint = error?.constraint || error?.cause?.constraint || ''
      if (pgCode === '23505') {
        if (pgConstraint.includes('national_id') || String(error?.message || '').includes('national_id')) {
          throw new ConflictError('این کد ملی قبلاً ثبت شده است')
        }
        if (pgConstraint.includes('phone') || String(error?.message || '').includes('users_phone_key')) {
          throw new ConflictError('این شماره تلفن قبلاً ثبت شده است')
        }
        throw new ConflictError('اطلاعات تکراری است')
      }
      throw error
    }
  }

  async softDelete(id: string) {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: patients.id, isDeleted: patients.isDeleted })
        .from(patients)
        .where(eq(patients.id, id))

      if (!existing) throw new NotFoundError('Patient')
      if (existing.isDeleted) throw new ConflictError('Patient already deleted')

      const [deletedPatient] = await tx
        .update(patients)
        .set({ isDeleted: true, deletedAt: new Date() })
        .where(eq(patients.id, id))
        .returning({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })

      return deletedPatient
    })
  }
}

async function syncRelated(
  tx: any,
  table: any,
  patientIdCol: any,
  patientId: string,
  keepIds: string[]
) {
  if (keepIds.length > 0) {
    await tx
      .delete(table)
      .where(and(eq(patientIdCol, patientId), notInArray(table.id, keepIds)))
  } else {
    await tx.delete(table).where(eq(patientIdCol, patientId))
  }
}
