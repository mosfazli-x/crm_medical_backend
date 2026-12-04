import type { FastifyReply, FastifyRequest } from 'fastify'
import { ReceptionService } from './reception.service'
import {
  AssignRoomSchema,
  BoardQuerySchema,
  CheckInSchema,
  QueueListQuerySchema,
  RoomSchema,
  UpdateNotesSchema,
  UpdatePrioritySchema,
} from './reception.schema'

export class ReceptionController {
  constructor(private service: ReceptionService) {}

  /* Rooms */

  async listRooms(request: FastifyRequest, reply: FastifyReply) {
    const { includeInactive } = request.query as { includeInactive?: string }
    const data = await this.service.listRooms(includeInactive === 'true')
    return reply.send({ success: true, data })
  }

  async createRoom(request: FastifyRequest, reply: FastifyReply) {
    const dto = RoomSchema.parse(request.body)
    const data = await this.service.createRoom(dto)
    return reply.status(201).send({ success: true, data, message: 'اتاق ثبت شد' })
  }

  async updateRoom(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = RoomSchema.partial().parse(request.body)
    const data = await this.service.updateRoom(id, dto)
    return reply.send({ success: true, data, message: 'اتاق به‌روزرسانی شد' })
  }

  async deleteRoom(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.deactivateRoom(id)
    return reply.send({ success: true, data, message: 'اتاق غیرفعال شد' })
  }

  /* Queue */

  async checkIn(request: FastifyRequest, reply: FastifyReply) {
    const dto = CheckInSchema.parse(request.body)
    const user = request.user as { id?: string } | undefined
    const data = await this.service.checkIn(dto, user?.id)
    return reply.status(201).send({
      success: true,
      data,
      message: `پذیرش انجام شد. نوبت ${data.queueNumber}`,
    })
  }

  async listQueue(request: FastifyRequest, reply: FastifyReply) {
    const query = QueueListQuerySchema.parse(request.query)
    const data = await this.service.listQueue(query)
    return reply.send({ success: true, data })
  }

  async getBoard(request: FastifyRequest, reply: FastifyReply) {
    const query = BoardQuerySchema.parse(request.query)
    const data = await this.service.getBoard(query)
    return reply.send({ success: true, data })
  }

  async getStats(request: FastifyRequest, reply: FastifyReply) {
    const { date } = request.query as { date?: string }
    const data = await this.service.getStats(date)
    return reply.send({ success: true, data })
  }

  async getEntry(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.getEntry(id)
    return reply.send({ success: true, data })
  }

  async getPatientHistory(request: FastifyRequest, reply: FastifyReply) {
    const { patientId } = request.params as { patientId: string }
    const { limit } = request.query as { limit?: string }
    const data = await this.service.getPatientHistory(patientId, limit ? Number(limit) : 20)
    return reply.send({ success: true, data })
  }

  async call(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.call(id)
    return reply.send({ success: true, data, message: 'بیمار فراخوانده شد' })
  }

  async start(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.startConsultation(id)
    return reply.send({ success: true, data, message: 'ویزیت آغاز شد' })
  }

  async complete(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.completeConsultation(id)
    return reply.send({ success: true, data, message: 'ویزیت پایان یافت' })
  }

  async checkout(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.checkout(id)
    return reply.send({ success: true, data, message: 'تسویه پذیرش انجام شد' })
  }

  async noShow(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.markNoShow(id)
    return reply.send({ success: true, data, message: 'عدم مراجعه ثبت شد' })
  }

  async cancel(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const data = await this.service.cancel(id)
    return reply.send({ success: true, data, message: 'نوبت لغو شد' })
  }

  async setPriority(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = UpdatePrioritySchema.parse(request.body)
    const data = await this.service.setPriority(id, dto.priority)
    return reply.send({ success: true, data, message: 'اولویت به‌روزرسانی شد' })
  }

  async assignRoom(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = AssignRoomSchema.parse(request.body)
    const data = await this.service.assignRoom(id, dto.roomId)
    return reply.send({ success: true, data, message: 'اتاق تعیین شد' })
  }

  async updateNotes(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const dto = UpdateNotesSchema.parse(request.body)
    const data = await this.service.updateNotes(id, dto.notes)
    return reply.send({ success: true, data })
  }
}
