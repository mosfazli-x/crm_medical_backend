import type { FastifyRequest, FastifyReply } from 'fastify'
import { UserService } from './users.service'
import {
  ApprovePatientSchema,
  CreateStaffUserSchema,
  ListUsersQuerySchema,
  UpdateNotificationPrefsSchema,
  UpdateUserPermissionsSchema,
} from './users.schema'
import { NotFoundError, ValidationError } from '../../shared/errors'
import { fileService } from '../../shared/services/file.service'
import { env } from '../../config/env'
import { photoContentType, photoStorageKey } from '../../shared/utils/photo'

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

  /* ───────────────────────────── Profile picture ───────────────────────────── */

  /** Uploads (or replaces) the signed-in staff member's avatar. */
  async uploadMyPhoto(request: FastifyRequest, reply: FastifyReply) {
    if (!request.isMultipart()) {
      throw new ValidationError('Request must be multipart/form-data')
    }

    const part = await request.file()
    if (!part) {
      throw new ValidationError('No file uploaded')
    }

    try {
      const buffer = await part.toBuffer()
      const data = await this.userService.savePhoto(
        request.user.id,
        part.filename || 'avatar.jpg',
        buffer,
      )

      return reply.status(200).send({
        success: true,
        message: 'Profile picture updated',
        data,
      })
    } finally {
      part.file.destroy()
    }
  }

  async deleteMyPhoto(request: FastifyRequest, reply: FastifyReply) {
    const data = await this.userService.removePhoto(request.user.id)
    return reply.status(200).send({
      success: true,
      message: 'Profile picture removed',
      data,
    })
  }

  /**
   * Streams a user's avatar. Authenticated: the client loads it with its bearer
   * token and renders the bytes as an object URL.
   *
   * S3 objects are proxied through this endpoint instead of redirecting to a
   * presigned URL. The bucket sends no CORS headers, so a browser `fetch` of a
   * presigned URL is blocked — and an `<img>` cannot carry the bearer token.
   * Streaming here keeps one authenticated, same-origin URL for both drivers.
   */
  async servePhoto(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const { id } = request.params
    const user = await this.userService.getPhotoRecord(id)

    if (!user.photoUrl) throw new NotFoundError('Photo')

    const storageKey = photoStorageKey(user.photoUrl)
    reply.header('Cache-Control', 'private, max-age=86400')

    if (env.STORAGE_DRIVER === 's3') {
      const file = await fileService.getFileStream(storageKey)
      if (!file) throw new NotFoundError('Photo')

      reply.header('Content-Type', file.contentType || photoContentType(storageKey))
      if (file.size) reply.header('Content-Length', String(file.size))

      return reply.send(file.stream as NodeJS.ReadableStream)
    }

    const absolutePath = fileService.getAbsolutePath(storageKey)

    const { stat } = await import('node:fs/promises')
    let size: number
    try {
      size = (await stat(absolutePath)).size
    } catch {
      throw new NotFoundError('Photo')
    }

    reply.header('Content-Type', photoContentType(storageKey))
    reply.header('Content-Length', String(size))

    const { createReadStream } = await import('node:fs')
    return reply.send(createReadStream(absolutePath))
  }
}
