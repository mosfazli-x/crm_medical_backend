import type { DB } from '../../db/client'
import { users, patients } from '../../db/schema'
import { eq, and, or, ilike, notInArray, desc, inArray, sql } from 'drizzle-orm'
import { NotFoundError, ConflictError, ValidationError } from '../../shared/errors'
import { PERMISSION_GROUPS, ROLE_PERMISSIONS, resolvePermissions } from '../../shared/permissions'
import type {
  ApprovePatientDto,
  CreateStaffUserDto,
  ListUsersDto,
  UpdateNotificationPrefsDto,
  UpdateUserPermissionsDto,
} from './users.schema'
import { toPermissionOverrides } from './users.schema'
import bcrypt from 'bcrypt'
import { fileService } from '../../shared/services/file.service'
import { env } from '../../config/env'
import {
  MAX_AVATAR_BYTES,
  detectAvatarMime,
  photoDisplayUrl,
  photoStorageKey,
} from '../../shared/utils/photo'

export class UserService {
  constructor(private db: DB) {}

  async findAll(dto: ListUsersDto = {}) {
    const USER_LIST_SELECT = {
      id: users.id,
      phone: users.phone,
      fullName: users.fullName,
      role: users.role,
      status: users.status,
      organizationName: users.organizationName,
      patientId: users.patientId,
      smsEnabled: users.smsEnabled,
      telegramEnabled: users.telegramEnabled,
      permissionOverrides: users.permissionOverrides,
      createdAt: users.createdAt,
    }

    const conditions: ReturnType<typeof eq>[] = []
    const pattern = dto.q ? `%${dto.q}%` : null
    if (pattern) {
      conditions.push(or(ilike(users.fullName, pattern), ilike(users.phone, pattern))!)
    }
    if (dto.status) conditions.push(eq(users.status, dto.status))
    if (dto.role) conditions.push(eq(users.role, dto.role))

    const where = conditions.length ? and(...conditions) : undefined

    // Global per-status counts power the summary cards independently of filters.
    const countRows = await this.db
      .select({ status: users.status, count: sql<number>`count(*)::int` })
      .from(users)
      .groupBy(users.status)

    const counts = { all: 0, pending: 0, approved: 0, rejected: 0 }
    for (const row of countRows) {
      counts.all += row.count
      if (row.status === 'pending' || row.status === 'approved' || row.status === 'rejected') {
        counts[row.status] = row.count
      }
    }

    const paginated = Boolean(dto.page && dto.limit)

    if (!paginated) {
      const data = await this.db
        .select(USER_LIST_SELECT)
        .from(users)
        .where(where)
        .orderBy(desc(users.createdAt))

      return {
        data,
        total: data.length,
        page: 1,
        limit: data.length,
        totalPages: data.length === 0 ? 0 : 1,
        hasMore: false,
        counts,
      }
    }

    const offset = (dto.page! - 1) * dto.limit!
    const [rows, countResult] = await Promise.all([
      this.db
        .select(USER_LIST_SELECT)
        .from(users)
        .where(where)
        .orderBy(desc(users.createdAt))
        .limit(dto.limit!)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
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
      counts,
    }
  }

  async findById(id: string) {
    const [user] = await this.db
      .select({
        id: users.id,
        phone: users.phone,
        fullName: users.fullName,
        role: users.role,
        status: users.status,
        organizationName: users.organizationName,
        patientId: users.patientId,
        smsEnabled: users.smsEnabled,
        telegramEnabled: users.telegramEnabled,
        permissionOverrides: users.permissionOverrides,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, id))

    if (!user) throw new NotFoundError('User')
    return user
  }

  async createStaffUser(dto: CreateStaffUserDto) {
    const [existing] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phone, dto.phone))
      .limit(1)
    if (existing) throw new ConflictError('This phone number is already registered')

    const passwordHash = await bcrypt.hash(dto.password, 12)

    const [created] = await this.db
      .insert(users)
      .values({
        phone: dto.phone,
        fullName: dto.fullName,
        passwordHash,
        role: dto.role,
        organizationName: dto.organizationName ?? null,
        phoneConfirmed: true,
        status: 'approved',
        requiresPasswordChange: true,
      })
      .returning({
        id: users.id,
        phone: users.phone,
        fullName: users.fullName,
        role: users.role,
        status: users.status,
        organizationName: users.organizationName,
        permissionOverrides: users.permissionOverrides,
        createdAt: users.createdAt,
      })

    return created
  }

  async updatePermissions(id: string, dto: UpdateUserPermissionsDto) {
    const [target] = await this.db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, id))
      .limit(1)

    if (!target) throw new NotFoundError('User')
    if (target.role === 'admin_doctor') {
      throw new ValidationError('The clinic manager always has full access')
    }

    const overrides = toPermissionOverrides(dto.overrides)
    const [updated] = await this.db
      .update(users)
      .set({ permissionOverrides: overrides, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        phone: users.phone,
        fullName: users.fullName,
        role: users.role,
        status: users.status,
        organizationName: users.organizationName,
        permissionOverrides: users.permissionOverrides,
        createdAt: users.createdAt,
      })

    return {
      ...updated,
      permissions: resolvePermissions(updated.role, updated.permissionOverrides),
    }
  }

  permissionCatalog() {
    return {
      groups: PERMISSION_GROUPS,
      roles: ROLE_PERMISSIONS,
      permissions: PERMISSION_GROUPS.flatMap((group) => group.permissions),
    }
  }

  async approve(id: string) {
    const [updatedUser] = await this.db
      .update(users)
      .set({
        phoneConfirmed: true,
        status: 'approved',
        requiresPasswordChange: false,
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, id), eq(users.status, 'pending'), notInArray(users.role, ['patient'])))
      .returning({
        id: users.id,
        fullName: users.fullName,
        role: users.role,
        status: users.status,
      })

    if (!updatedUser) throw new NotFoundError('User not found or already processed')
    return updatedUser
  }

  async reject(id: string) {
    const [updatedUser] = await this.db
      .update(users)
      .set({ status: 'rejected', updatedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.status, 'pending')))
      .returning({ id: users.id, fullName: users.fullName, role: users.role, status: users.status })

    if (!updatedUser) throw new NotFoundError('User not found or already processed')
    return updatedUser
  }

  async deactivate(id: string) {
    const [updatedUser] = await this.db
      .update(users)
      .set({ status: 'rejected', updatedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.status, 'approved')))
      .returning({ id: users.id, fullName: users.fullName, role: users.role, status: users.status })

    if (!updatedUser) throw new NotFoundError('User not found or already inactive')
    return updatedUser
  }

  async activate(id: string) {
    const [updatedUser] = await this.db
      .update(users)
      .set({ status: 'approved', updatedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.status, 'rejected')))
      .returning({ id: users.id, fullName: users.fullName, role: users.role, status: users.status })

    if (!updatedUser) throw new NotFoundError('User not found or cannot be activated')
    return updatedUser
  }

  async approvePatient(id: string, dto: ApprovePatientDto) {
    const data = await this.db.transaction(async (tx) => {
      const [newPatient] = await tx
        .insert(patients)
        .values({
          firstName: dto.firstName,
          lastName: dto.lastName,
          nationalId: dto.nationalId,
          insuranceCode: dto.insuranceCode ?? null,
          insuranceType: dto.insuranceType ?? null,
          birthDate: dto.birthDate ?? null,
          address: dto.address ?? null,
          maritalStatus: dto.maritalStatus ?? null,
        })
        .returning({
          id: patients.id,
          firstName: patients.firstName,
          lastName: patients.lastName,
          nationalId: patients.nationalId,
        })

      const [userPhone] = await tx
        .select({ phone: users.phone })
        .from(users)
        .where(eq(users.id, id))

      if (userPhone?.phone) {
        await tx.update(patients).set({ phone: userPhone.phone }).where(eq(patients.id, newPatient.id))
      }

      const [updatedUser] = await tx
        .update(users)
        .set({
          patientId: newPatient.id,
          status: 'approved',
          requiresPasswordChange: false,
          updatedAt: new Date(),
        })
        .where(and(eq(users.id, id), eq(users.role, 'patient'), inArray(users.status, ['pending', 'approved'])))
        .returning({ id: users.id, fullName: users.fullName, status: users.status, patientId: users.patientId })

      if (!updatedUser) throw new ConflictError('User is not a patient or already approved')

      return { patient: newPatient, user: updatedUser }
    })

    return data
  }

  async findDoctors() {
    return this.db
      .select({
        id: users.id,
        fullName: users.fullName,
        role: users.role,
      })
      .from(users)
      .where(and(
        inArray(users.role, ['doctor', 'admin_doctor']),
        eq(users.status, 'approved'),
      ))
      .orderBy(users.fullName)
  }

  /* ───────────────────────────── Profile picture ───────────────────────────── */

  /**
   * Stores a new avatar for a staff account and returns its display URL.
   * The previous file is deleted so storage never accumulates orphans.
   */
  async savePhoto(userId: string, originalName: string, buffer: Buffer): Promise<{ photoUrl: string }> {
    const user = await this.getPhotoAccount(userId)

    if (buffer.length === 0) {
      throw new ValidationError('The uploaded file is empty')
    }

    if (buffer.length > MAX_AVATAR_BYTES) {
      throw new ValidationError('Profile pictures must be 5 MB or smaller')
    }

    const mimeType = detectAvatarMime(buffer)
    if (!mimeType) {
      throw new ValidationError('Only JPEG, PNG or WebP images are supported')
    }

    if (!fileService.getAllowedMimeTypes().includes(mimeType)) {
      // The server's allow-list can be narrowed by configuration.
      throw new ValidationError(`Image format ${mimeType} is not enabled on this server`)
    }

    const metadata = await fileService.saveFile(
      `users/${userId}`,
      'avatar',
      originalName || 'avatar.jpg',
      buffer,
    )

    await this.db
      .update(users)
      .set({ photoUrl: metadata.publicPath, updatedAt: new Date() })
      .where(eq(users.id, userId))

    if (user.photoUrl && user.photoUrl !== metadata.publicPath) {
      await this.deleteStoredPhoto(user.photoUrl)
    }

    return { photoUrl: photoDisplayUrl(userId, metadata.publicPath)! }
  }

  /** Clears the avatar and removes the stored file. */
  async removePhoto(userId: string): Promise<{ photoUrl: null }> {
    const user = await this.getPhotoAccount(userId)

    await this.db
      .update(users)
      .set({ photoUrl: null, updatedAt: new Date() })
      .where(eq(users.id, userId))

    if (user.photoUrl) {
      await this.deleteStoredPhoto(user.photoUrl)
    }

    return { photoUrl: null }
  }

  /** Resolves the stored avatar key for the photo endpoint. */
  async getPhotoRecord(userId: string) {
    const [user] = await this.db
      .select({ id: users.id, role: users.role, photoUrl: users.photoUrl })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    if (!user) throw new NotFoundError('User')
    return user
  }

  /**
   * Patients authenticate through the portal and have no staff avatar; only
   * non-patient accounts can own a profile picture.
   */
  private async getPhotoAccount(userId: string) {
    const user = await this.getPhotoRecord(userId)

    if (user.role === 'patient') {
      throw new ValidationError('Profile pictures are available for staff accounts only')
    }

    return user
  }

  private async deleteStoredPhoto(storedPath: string) {
    const key = photoStorageKey(storedPath)
    const target = env.STORAGE_DRIVER === 's3' ? key : fileService.getAbsolutePath(key)
    await fileService.deleteFile(target)
  }

  async getNotificationPrefs(userId: string) {
    const [user] = await this.db
      .select({
        smsEnabled: users.smsEnabled,
        telegramEnabled: users.telegramEnabled,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    if (!user) throw new NotFoundError('User')
    return user
  }

  async updateNotificationPrefs(userId: string, dto: UpdateNotificationPrefsDto) {
    const updateData: Record<string, unknown> = { updatedAt: new Date() }

    if (dto.smsEnabled !== undefined) {
      updateData.smsEnabled = dto.smsEnabled
    }

    if (dto.telegramEnabled !== undefined) {
      updateData.telegramEnabled = dto.telegramEnabled
    }

    const [updated] = await this.db
      .update(users)
      .set(updateData)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        smsEnabled: users.smsEnabled,
        telegramEnabled: users.telegramEnabled,
      })

    if (!updated) throw new NotFoundError('User')
    return updated
  }
}
