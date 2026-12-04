/**
 * Central permission catalogue.
 *
 * Roles still decide the starting point, but the clinic manager can override
 * any individual permission for any staff member. The database stores only the
 * explicit overrides (`true` grants, `false` revokes); effective access is the
 * role preset merged with those overrides.
 */

export const PERMISSION_KEYS = [
  'patients.view',
  'patients.create',
  'patients.edit',
  'patients.delete',
  'patients.clinical',
  'patients.attachments',
  'dailyReports.view',
  'dailyReports.manage',
  'tasks.view',
  'tasks.update',
  'tasks.manage',
  'documentIntelligence.view',
  'documentIntelligence.manage',
  'reception.view',
  'reception.manage',
  'insurance.view',
  'insurance.manage',
  'procurement.view',
  'procurement.manage',
  'invoicing.view',
  'invoicing.manage',
] as const

export type Permission = (typeof PERMISSION_KEYS)[number]

export type PermissionOverrides = Partial<Record<Permission, boolean>>

/** The permission groups rendered by the clinic manager's access editor. */
export const PERMISSION_GROUPS = [
  {
    key: 'patients',
    permissions: [
      'patients.view',
      'patients.create',
      'patients.edit',
      'patients.delete',
      'patients.clinical',
      'patients.attachments',
    ] as Permission[],
  },
  {
    key: 'dailyReports',
    permissions: ['dailyReports.view', 'dailyReports.manage'] as Permission[],
  },
  {
    key: 'tasks',
    permissions: ['tasks.view', 'tasks.update', 'tasks.manage'] as Permission[],
  },
  {
    key: 'documentIntelligence',
    permissions: [
      'documentIntelligence.view',
      'documentIntelligence.manage',
    ] as Permission[],
  },
  {
    key: 'reception',
    permissions: ['reception.view', 'reception.manage'] as Permission[],
  },
  {
    key: 'insurance',
    permissions: ['insurance.view', 'insurance.manage'] as Permission[],
  },
  {
    key: 'procurement',
    permissions: ['procurement.view', 'procurement.manage'] as Permission[],
  },
  {
    key: 'invoicing',
    permissions: ['invoicing.view', 'invoicing.manage'] as Permission[],
  },
] as const

/**
 * Role presets. `admin_doctor` always receives every permission and cannot be
 * restricted, so the clinic can never lock itself out of its own admin area.
 */
export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  admin_doctor: [...PERMISSION_KEYS],
  doctor: [
    'patients.view',
    'patients.create',
    'patients.edit',
    'patients.delete',
    'patients.clinical',
    'patients.attachments',
    'dailyReports.view',
    'dailyReports.manage',
    'tasks.view',
    'tasks.update',
    'documentIntelligence.view',
    'documentIntelligence.manage',
    'reception.view',
    'reception.manage',
    'insurance.view',
    'insurance.manage',
    'procurement.view',
    'invoicing.view',
    'invoicing.manage',
  ],
  receptionist: [
    'patients.view',
    'patients.create',
    'patients.edit',
    'patients.clinical',
    'patients.attachments',
    'dailyReports.view',
    'dailyReports.manage',
    'tasks.view',
    'tasks.update',
    'tasks.manage',
    'documentIntelligence.view',
    'documentIntelligence.manage',
    'reception.view',
    'reception.manage',
    'insurance.view',
    'insurance.manage',
    'invoicing.view',
    'invoicing.manage',
  ],
  clinic_staff: ['tasks.view', 'tasks.update', 'reception.view'],
  lab: ['tasks.view', 'tasks.update'],
  pharmacy: ['tasks.view', 'tasks.update', 'procurement.view', 'procurement.manage'],
  patient: [],
}

export function isPermission(value: string): value is Permission {
  return (PERMISSION_KEYS as readonly string[]).includes(value)
}

/** Builds the effective permission list for a role + per-user overrides. */
export function resolvePermissions(
  role: string,
  overrides?: Record<string, boolean> | null,
): Permission[] {
  if (role === 'admin_doctor') return [...PERMISSION_KEYS]

  const effective = new Set<Permission>(ROLE_PERMISSIONS[role] ?? [])

  if (overrides && typeof overrides === 'object') {
    for (const [key, allowed] of Object.entries(overrides)) {
      if (!isPermission(key) || typeof allowed !== 'boolean') continue
      if (allowed) effective.add(key)
      else effective.delete(key)
    }
  }

  return [...effective]
}
