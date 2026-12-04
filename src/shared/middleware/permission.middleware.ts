import type { FastifyRequest, FastifyReply } from 'fastify'
import { eq } from 'drizzle-orm'
import { users } from '../../db/schema'
import { ForbiddenError, UnauthorizedError } from '../errors'
import { resolvePermissions, type Permission } from '../permissions'

/**
 * Authorises a request against the effective permission set of the current
 * user (role preset + clinic-manager overrides).
 *
 * The role and overrides are read from the database so a permission change
 * applies immediately, even while the user still holds a valid JWT.
 */
export function requirePermission(...required: Permission[]) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    try {
      await request.jwtVerify()
    } catch {
      throw new UnauthorizedError('Invalid or expired token')
    }

    const db = (request.server as unknown as { db: any }).db
    const [record] = await db
      .select({
        role: users.role,
        overrides: users.permissionOverrides,
      })
      .from(users)
      .where(eq(users.id, request.user.id))
      .limit(1)

    if (!record) throw new UnauthorizedError('User not found')

    const effective = resolvePermissions(record.role, record.overrides)
    const missing = required.filter((permission) => !effective.includes(permission))

    if (missing.length > 0) {
      throw new ForbiddenError(
        `Access denied. Missing permission: ${missing.join(', ')}`,
      )
    }

    // Exposed for controllers/pages that need to tailor their response.
    ;(request as unknown as { effectivePermissions: Permission[] }).effectivePermissions = effective
    ;(request as unknown as { currentRole: string }).currentRole = record.role
  }
}
