import type { DB } from '../../db/client'
import {
  appointments,
  clinicRooms,
  patients,
  queueEntries,
  users,
} from '../../db/schema'
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm'
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors'
import { toJalaliDateStr } from '../../shared/utils/date'
import type {
  BoardQueryDto,
  CheckInDto,
  QueueListQueryDto,
  QueuePriority,
  QueueStatus,
  RoomDto,
} from './reception.schema'

/** Legal status transitions. Anything not listed is rejected. */
const ALLOWED_TRANSITIONS: Record<QueueStatus, QueueStatus[]> = {
  waiting: ['called', 'no_show', 'cancelled'],
  called: ['in_consultation', 'waiting', 'no_show', 'cancelled'],
  in_consultation: ['completed', 'cancelled'],
  completed: ['checked_out'],
  checked_out: [],
  no_show: [],
  cancelled: [],
}

/** Lower sorts first. Emergencies jump the queue ahead of everyone. */
const PRIORITY_WEIGHT: Record<QueuePriority, number> = {
  emergency: 0,
  urgent: 1,
  normal: 2,
}

const ACTIVE_STATUSES: QueueStatus[] = ['waiting', 'called', 'in_consultation']

function localDateString(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export class ReceptionService {
  constructor(private db: DB) {}

  /* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Rooms â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

  async listRooms(includeInactive = false) {
    const query = this.db
      .select({
        id: clinicRooms.id,
        name: clinicRooms.name,
        location: clinicRooms.location,
        notes: clinicRooms.notes,
        isActive: clinicRooms.isActive,
        sortOrder: clinicRooms.sortOrder,
      })
      .from(clinicRooms)
      .orderBy(asc(clinicRooms.sortOrder), asc(clinicRooms.name))

    if (includeInactive) return query
    return query.where(eq(clinicRooms.isActive, true))
  }

  async createRoom(dto: RoomDto) {
    const [room] = await this.db
      .insert(clinicRooms)
      .values({
        name: dto.name.trim(),
        location: dto.location || null,
        notes: dto.notes || null,
        isActive: dto.isActive ?? true,
        sortOrder: dto.sortOrder ?? 0,
      })
      .returning()
    return room
  }

  async updateRoom(id: string, dto: Partial<RoomDto>) {
    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (dto.name !== undefined) updates.name = dto.name.trim()
    if (dto.location !== undefined) updates.location = dto.location
    if (dto.notes !== undefined) updates.notes = dto.notes
    if (dto.isActive !== undefined) updates.isActive = dto.isActive
    if (dto.sortOrder !== undefined) updates.sortOrder = dto.sortOrder

    const [room] = await this.db
      .update(clinicRooms)
      .set(updates)
      .where(eq(clinicRooms.id, id))
      .returning()
    if (!room) throw new NotFoundError('Room')
    return room
  }

  async deactivateRoom(id: string) {
    return this.updateRoom(id, { isActive: false })
  }

  /* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Check-in â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

  /**
   * Registers a patient arrival. Scheduled arrivals may carry an appointment
   * id; walk-ins only need a patient. A patient can only hold one active
   * queue entry per day, otherwise the same person would take several slots.
   */
  async checkIn(dto: CheckInDto, userId?: string) {
    const [patient] = await this.db
      .select({ id: patients.id, isDeleted: patients.isDeleted })
      .from(patients)
      .where(eq(patients.id, dto.patientId))
      .limit(1)

    if (!patient || patient.isDeleted) throw new NotFoundError('Patient')

    let doctorId = dto.doctorId ?? null
    let appointmentId = dto.appointmentId ?? null
    let source = dto.source ?? 'walk_in'

    if (appointmentId) {
      const [appointment] = await this.db
        .select({
          id: appointments.id,
          patientId: appointments.patientId,
          doctorId: appointments.doctorId,
          appointmentDate: appointments.appointmentDate,
          status: appointments.status,
        })
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1)

      if (!appointment) throw new NotFoundError('Appointment')
      if (appointment.status === 'cancelled' || appointment.status === 'rejected') {
        throw new ValidationError('Cannot check in a cancelled or rejected appointment')
      }
      doctorId = doctorId ?? appointment.doctorId
      source = 'scheduled'
    }

    if (dto.roomId) await this.assertRoom(dto.roomId)

    const queueDate = dto.queueDate ?? localDateString()
    const priority = dto.priority ?? 'normal'

    return this.db.transaction(async (tx) => {
      // Serialise number allocation per day so two receptionists checking in
      // at the same instant cannot be handed the same queue number.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`reception-queue:${queueDate}`}))`)

      const [existing] = await tx
        .select({ id: queueEntries.id, queueNumber: queueEntries.queueNumber })
        .from(queueEntries)
        .where(
          and(
            eq(queueEntries.patientId, dto.patientId),
            eq(queueEntries.queueDate, queueDate),
            inArray(queueEntries.status, ACTIVE_STATUSES),
          ),
        )
        .limit(1)

      if (existing) {
        throw new ConflictError('Ø§ÛŒÙ† Ø¨ÛŒÙ…Ø§Ø± Ø¯Ø± Ø­Ø§Ù„ Ø­Ø§Ø¶Ø± Ø¯Ø± ØµÙ ÙØ¹Ø§Ù„ Ø§Ø³Øª', {
          queueEntryId: existing.id,
          queueNumber: existing.queueNumber,
        })
      }

      const [row] = await tx
        .select({ max: sql<number>`COALESCE(MAX(${queueEntries.queueNumber}), 0)` })
        .from(queueEntries)
        .where(eq(queueEntries.queueDate, queueDate))

      const queueNumber = Number(row?.max ?? 0) + 1
      const jalaliCompact = toJalaliDateStr(new Date(`${queueDate}T00:00:00`)).replace(/-/g, '')
      const receptionNumber = `R-${jalaliCompact}-${String(queueNumber).padStart(3, '0')}`

      const [entry] = await tx
        .insert(queueEntries)
        .values({
          patientId: dto.patientId,
          visitId: null,
          appointmentId,
          doctorId,
          roomId: dto.roomId ?? null,
          queueDate,
          queueNumber,
          receptionNumber,
          source,
          priority,
          status: 'waiting',
          notes: dto.notes || null,
          createdById: userId ?? null,
        })
        .returning()

      return entry
    })
  }

  /* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Reads â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

  async listQueue(query: QueueListQueryDto) {
    const date = query.date ?? localDateString()
    const conditions: any[] = [eq(queueEntries.queueDate, date)]

    if (query.doctorId) conditions.push(eq(queueEntries.doctorId, query.doctorId))
    if (query.status) conditions.push(eq(queueEntries.status, query.status))
    if (query.priority) conditions.push(eq(queueEntries.priority, query.priority))
    if (query.search) {
      const pattern = `%${query.search}%`
      conditions.push(
        or(
          ilike(patients.firstName, pattern),
          ilike(patients.lastName, pattern),
          ilike(patients.phone, pattern),
          ilike(patients.nationalId, pattern),
          ilike(queueEntries.receptionNumber, pattern),
        )!,
      )
    }

    return this.db
      .select(this.entryColumns())
      .from(queueEntries)
      .leftJoin(patients, eq(queueEntries.patientId, patients.id))
      .leftJoin(users, eq(queueEntries.doctorId, users.id))
      .leftJoin(clinicRooms, eq(queueEntries.roomId, clinicRooms.id))
      .where(and(...conditions))
      .orderBy(
        asc(sql`CASE ${queueEntries.priority} WHEN 'emergency' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END`),
        asc(queueEntries.queueNumber),
      )
  }

  /**
   * The waiting-room dashboard: active entries ordered the way they should be
   * called, each carrying its live queue position and wait time.
   */
  async getBoard(query: BoardQueryDto) {
    const date = query.date ?? localDateString()
    const conditions: any[] = [eq(queueEntries.queueDate, date)]

    if (query.doctorId) conditions.push(eq(queueEntries.doctorId, query.doctorId))

    const rows = await this.db
      .select(this.entryColumns())
      .from(queueEntries)
      .leftJoin(patients, eq(queueEntries.patientId, patients.id))
      .leftJoin(users, eq(queueEntries.doctorId, users.id))
      .leftJoin(clinicRooms, eq(queueEntries.roomId, clinicRooms.id))
      .where(and(...conditions))
      .orderBy(
        asc(sql`CASE ${queueEntries.priority} WHEN 'emergency' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END`),
        asc(queueEntries.queueNumber),
      )

    const now = Date.now()
    const waiting = rows.filter((row) => row.status === 'waiting')
    const positionById = new Map<string, number>()
    waiting.forEach((row, index) => positionById.set(row.id, index + 1))

    const enriched = rows.map((row) => ({
      ...row,
      priorityWeight: PRIORITY_WEIGHT[row.priority as QueuePriority] ?? 2,
      position: positionById.get(row.id) ?? null,
      waitingMinutes: this.minutesBetween(row.checkedInAt, row.calledAt ?? (row.status === 'waiting' ? new Date(now) : null)),
      consultationMinutes: this.minutesBetween(row.consultationStartedAt, row.consultationCompletedAt),
      totalMinutes: this.minutesBetween(row.checkedInAt, row.checkedOutAt),
    }))

    return {
      date,
      waiting: enriched.filter((row) => row.status === 'waiting'),
      called: enriched.filter((row) => row.status === 'called'),
      inConsultation: enriched.filter((row) => row.status === 'in_consultation'),
      completed: enriched.filter((row) => row.status === 'completed' || row.status === 'checked_out'),
      noShow: enriched.filter((row) => row.status === 'no_show'),
      cancelled: enriched.filter((row) => row.status === 'cancelled'),
      stats: this.buildStats(enriched),
    }
  }

  async getEntry(id: string) {
    const [entry] = await this.db
      .select(this.entryColumns())
      .from(queueEntries)
      .leftJoin(patients, eq(queueEntries.patientId, patients.id))
      .leftJoin(users, eq(queueEntries.doctorId, users.id))
      .leftJoin(clinicRooms, eq(queueEntries.roomId, clinicRooms.id))
      .where(eq(queueEntries.id, id))
      .limit(1)

    if (!entry) throw new NotFoundError('Queue entry')
    return entry
  }

  async getStats(date?: string) {
    const board = await this.getBoard({ date })
    return board.stats
  }

  /** Recent arrivals for one patient, newest first. */
  async getPatientHistory(patientId: string, limit = 20) {
    return this.db
      .select({
        id: queueEntries.id,
        queueDate: queueEntries.queueDate,
        queueNumber: queueEntries.queueNumber,
        receptionNumber: queueEntries.receptionNumber,
        status: queueEntries.status,
        priority: queueEntries.priority,
        checkedInAt: queueEntries.checkedInAt,
        consultationStartedAt: queueEntries.consultationStartedAt,
        consultationCompletedAt: queueEntries.consultationCompletedAt,
        checkedOutAt: queueEntries.checkedOutAt,
        doctorName: users.fullName,
        roomName: clinicRooms.name,
      })
      .from(queueEntries)
      .leftJoin(users, eq(queueEntries.doctorId, users.id))
      .leftJoin(clinicRooms, eq(queueEntries.roomId, clinicRooms.id))
      .where(eq(queueEntries.patientId, patientId))
      .orderBy(desc(queueEntries.checkedInAt))
      .limit(Math.min(Math.max(limit, 1), 100))
  }

  /* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Transitions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

  async call(id: string) {
    return this.transition(id, 'called', { calledAt: new Date() })
  }

  async startConsultation(id: string) {
    return this.transition(id, 'in_consultation', { consultationStartedAt: new Date() })
  }

  async completeConsultation(id: string) {
    return this.transition(id, 'completed', { consultationCompletedAt: new Date() })
  }

  async checkout(id: string) {
    return this.transition(id, 'checked_out', { checkedOutAt: new Date() })
  }

  async markNoShow(id: string) {
    return this.transition(id, 'no_show', {})
  }

  async cancel(id: string) {
    return this.transition(id, 'cancelled', {})
  }

  async setPriority(id: string, priority: QueuePriority) {
    const entry = await this.getRawEntry(id)
    if (entry.status !== 'waiting') {
      throw new ValidationError('Only patients still waiting can be re-prioritised')
    }
    const [updated] = await this.db
      .update(queueEntries)
      .set({ priority, updatedAt: new Date() })
      .where(eq(queueEntries.id, id))
      .returning()
    return updated
  }

  async assignRoom(id: string, roomId: string | null) {
    await this.getRawEntry(id)
    if (roomId) await this.assertRoom(roomId)

    const [updated] = await this.db
      .update(queueEntries)
      .set({ roomId, updatedAt: new Date() })
      .where(eq(queueEntries.id, id))
      .returning()
    return updated
  }

  async updateNotes(id: string, notes: string | null) {
    await this.getRawEntry(id)
    const [updated] = await this.db
      .update(queueEntries)
      .set({ notes, updatedAt: new Date() })
      .where(eq(queueEntries.id, id))
      .returning()
    return updated
  }

  /**
   * Links the queue entry to the clinical visit created at consultation
   * start, so the reception timeline and the medical record stay in sync.
   */
  async linkVisit(id: string, visitId: string | null) {
    await this.getRawEntry(id)
    const [updated] = await this.db
      .update(queueEntries)
      .set({ visitId, updatedAt: new Date() })
      .where(eq(queueEntries.id, id))
      .returning()
    return updated
  }

  /* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Internals â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

  private entryColumns() {
    return {
      id: queueEntries.id,
      patientId: queueEntries.patientId,
      patientFirstName: patients.firstName,
      patientLastName: patients.lastName,
      patientPhone: patients.phone,
      patientNationalId: patients.nationalId,
      visitId: queueEntries.visitId,
      appointmentId: queueEntries.appointmentId,
      doctorId: queueEntries.doctorId,
      doctorName: users.fullName,
      roomId: queueEntries.roomId,
      roomName: clinicRooms.name,
      queueDate: queueEntries.queueDate,
      queueNumber: queueEntries.queueNumber,
      receptionNumber: queueEntries.receptionNumber,
      source: queueEntries.source,
      priority: queueEntries.priority,
      status: queueEntries.status,
      checkedInAt: queueEntries.checkedInAt,
      calledAt: queueEntries.calledAt,
      consultationStartedAt: queueEntries.consultationStartedAt,
      consultationCompletedAt: queueEntries.consultationCompletedAt,
      checkedOutAt: queueEntries.checkedOutAt,
      notes: queueEntries.notes,
    }
  }

  private async getRawEntry(id: string) {
    const [entry] = await this.db
      .select()
      .from(queueEntries)
      .where(eq(queueEntries.id, id))
      .limit(1)
    if (!entry) throw new NotFoundError('Queue entry')
    return entry
  }

  private async assertRoom(roomId: string) {
    const [room] = await this.db
      .select({ id: clinicRooms.id, isActive: clinicRooms.isActive })
      .from(clinicRooms)
      .where(eq(clinicRooms.id, roomId))
      .limit(1)
    if (!room) throw new NotFoundError('Room')
    if (!room.isActive) throw new ValidationError('Room is inactive')
    return room
  }

  private async transition(
    id: string,
    to: QueueStatus,
    extra: Partial<typeof queueEntries.$inferInsert>,
  ) {
    const entry = await this.getRawEntry(id)
    const from = entry.status as QueueStatus
    const allowed = ALLOWED_TRANSITIONS[from] ?? []

    if (!allowed.includes(to)) {
      throw new ValidationError(`Cannot move a queue entry from "${from}" to "${to}"`)
    }

    const [updated] = await this.db
      .update(queueEntries)
      .set({ ...extra, status: to, updatedAt: new Date() })
      .where(eq(queueEntries.id, id))
      .returning()

    return updated
  }

  private minutesBetween(from: Date | null | undefined, to: Date | null | undefined): number | null {
    if (!from || !to) return null
    const start = from instanceof Date ? from.getTime() : new Date(from).getTime()
    const end = to instanceof Date ? to.getTime() : new Date(to).getTime()
    if (Number.isNaN(start) || Number.isNaN(end)) return null
    return Math.max(0, Math.round((end - start) / 60000))
  }

  private buildStats(rows: Array<{ status: string; waitingMinutes: number | null; consultationMinutes: number | null }>) {
    const countBy = (status: string) => rows.filter((row) => row.status === status).length
    const waits = rows
      .map((row) => row.waitingMinutes)
      .filter((value): value is number => typeof value === 'number')
    const consultations = rows
      .map((row) => row.consultationMinutes)
      .filter((value): value is number => typeof value === 'number')

    const average = (values: number[]) =>
      values.length === 0 ? null : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)

    return {
      total: rows.length,
      waiting: countBy('waiting'),
      called: countBy('called'),
      inConsultation: countBy('in_consultation'),
      completed: countBy('completed') + countBy('checked_out'),
      noShow: countBy('no_show'),
      cancelled: countBy('cancelled'),
      emergency: rows.filter((row) => (row as { priority?: string }).priority === 'emergency').length,
      averageWaitMinutes: average(waits),
      averageConsultationMinutes: average(consultations),
    }
  }
}

