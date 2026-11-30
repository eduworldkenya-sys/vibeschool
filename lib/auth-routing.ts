export const AUTH_DASHBOARDS: Record<string, string> = {
  teacher: '/teacher/pulse',
  parent: '/parent',
  student: '/student',
  admin: '/admin',
}

export const PROTECTED_ROLE_PREFIXES: Record<string, string> = {
  '/teacher': 'teacher',
  '/onlineteacherv1': 'teacher',
  '/parent': 'parent',
  '/student': 'student',
  '/admin': 'admin',
}

export function safeInternalPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return null
  try {
    const decoded = decodeURIComponent(value)
    if (
      !decoded.startsWith('/') ||
      decoded.startsWith('//') ||
      decoded.includes('\\') ||
      /[\u0000-\u001f\u007f]/.test(decoded)
    ) return null
    return decoded
  } catch {
    return null
  }
}

export function pathnameOnly(value: string): string {
  const query = value.indexOf('?')
  const hash = value.indexOf('#')
  const cut = [query, hash].filter(index => index >= 0).reduce((min, index) => Math.min(min, index), value.length)
  return value.slice(0, cut) || '/'
}

export function requiredRoleForPath(pathname: string): string | null {
  const normalized = pathnameOnly(pathname).replace(/\/$/, '')
  if (['/onlineteacherv1', '/onlineteacherv1/live', '/onlineteacherv1/join'].includes(normalized)) return null
  // Reader is a public learning surface, not a Global account dashboard.
  // This exception must remain before the broader /global role prefix.
  // Public, read-only marketplace and example-only TSC matching preview.
  // /teacher/marketplace/manage and all other Teacher OS operations stay role-protected.
  if (['/teacher/marketplace', '/teacher/marketplace/', '/teacher/marketplace/sandbox', '/teacher/marketplace/sandbox/'].includes(normalized)) return null
  if (normalized === '/global/read' || normalized.startsWith('/global/read/')) return null
  for (const [prefix, role] of Object.entries(PROTECTED_ROLE_PREFIXES)) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) return role
  }
  return null
}

export function roleCanVisit(role: string | null | undefined, pathname: string): boolean {
  const required = requiredRoleForPath(pathname)
  return !required || role === required
}
