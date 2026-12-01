import type { FastifyRequest, FastifyReply } from 'fastify'
import { UserService } from './users.service'
import {
  ApprovePatientSchema,
  CreateStaffUserSchema,
  ListUsersQuerySchema,
  UpdateNotificationPrefsSchema,
  UpdateUserPermissionsSchema,
} from './users.schema'

export class UserController {
  constructor(private userService: UserService) {}

  async findAll(request: FastifyRequest, reply: FastifyReply) {
    const query = ListUsersQuerySchema.parse(request.query)
    const result = await this.userService.findAll(query)

    if (!query.page || !query.limit) {
      return reply.status(200).send({ success: true, data: result.data, counts: result.counts })
    }

    return reply.status(200).send({
      success: true,
      data: result.data,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
        hasMore: result.hasMore,
      },
      counts: result.counts,
    })
  }

  async findById(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const data = await this.userService.findById(id)
    return reply.status(200).send({ success: true, data })
  }

  async create(request: FastifyRequest, reply: FastifyReply) {
    const dto = CreateStaffUserSchema.parse(request.body)
    const data = await this.userService.createStaffUser(dto)
    return reply.status(201).send({
      success: true,
      message: 'User created successfully',
      data,
    })
  }

  async permissionCatalog(_request: FastifyRequest, reply: FastifyReply) {
    return reply.status(200).send({
      success: true,
      data: this.userService.permissionCatalog(),
    })
  }

  async updatePermissions(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const dto = UpdateUserPermissionsSchema.parse(request.body)
    const data = await this.userService.updatePermissions(id, dto)
    return reply.status(200).send({
      success: true,
      message: 'Permissions updated successfully',
      data,
    })
  }

  async approve(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const user = await this.userService.approve(id)
    return reply.status(200).send({
      success: true,
      message: 'User approved successfully',
      user,
    })
  }

  async reject(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const user = await this.userService.reject(id)
    return reply.status(200).send({
      success: true,
      message: 'User rejected',
      user,
    })
  }

  async deactivate(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const user = await this.userService.deactivate(id)
    return reply.status(200).send({
      success: true,
      message: 'User deactivated',
      user,
    })
  }

  async activate(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const user = await this.userService.activate(id)
    return reply.status(200).send({
      success: true,
      message: 'User activated',
      user,
    })
  }

  async approvePatient(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const dto = ApprovePatientSchema.parse(request.body)
    const data = await this.userService.approvePatient(id, dto)
    return reply.status(200).send({
      success: true,
      message: 'Patient approved and record created',
      data,
    })
  }

  async findDoctors(_request: FastifyRequest, reply: FastifyReply) {
    const data = await this.userService.findDoctors()
    return reply.status(200).send({ success: true, data })
  }

  async getNotificationPrefs(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const data = await this.userService.getNotificationPrefs(id)
    return reply.status(200).send({ success: true, data })
  }

  async updateNotificationPrefs(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const dto = UpdateNotificationPrefsSchema.parse(request.body)
    const data = await this.userService.updateNotificationPrefs(id, dto)
    return reply.status(200).send({
      success: true,
      message: 'Notification preferences updated successfully',
      data,
    })
  }
}
