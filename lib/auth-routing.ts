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
    const path = pathnameOnly(decoded)
    // Reject encoded path separators and dot-segment traversal before any
    // role check or URL normalization can change the authorized destination.
    if (/(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(path) || /%(?:2f|5c|25|00)/i.test(path)) return null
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
  if (['¶»§q«^