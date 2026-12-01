export { authenticate } from './auth.middleware'
export { requireRole } from './role.middleware'
export { requirePermission } from './permission.middleware'
export { errorHandler } from './error.middleware'
export {
  rateLimit,
  authRateLimit,
  smsRateLimit,
  registerPhoneRateLimit,
  globalRateLimit,
  honeypotProtection,
} from './rate-limit.middleware'
export { checkRevocation, initRevocationCache, refreshRevokedCache } from './revocation.middleware'
