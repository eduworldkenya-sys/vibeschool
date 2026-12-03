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

export const V3_PUBLIC_HOME = '/onlineteacherv3'

/** Public product navigation only. Does not grant classroom or school authority. */
export function publicV3Destination(
  value: string | null | undefined,
  normalizeJoin: (value: string) => string | null,
): string | null {
  const safe = safeInternalPath(value)
  if (!safe) return null
  const path = pathnameOnly(safe).replace(/\/$/, '') || '/'
  if (path === '/' || path === '/home' || path === '/welcome' ||
      path === '/login/global' || path === V3_PUBLIC_HOME) return V3_PUBLIC_HOME
  const legacy = /^\/onlineteacherv[12](?:\/|$)/.test(path)
  if (path === V3_PUBLIC_HOME + '/join' || (legacy && path.endsWith('/join'))) {
    const query = safe.slice(pathnameOnly(safe).length)
    // Delegate validation of the room identifier and query shape to the
    // canonical invitation parser. Invalid invitations never enter a room.
    return normalizeJoin(V3_PUBLIC_HOME + '/join' + query) ?? V3_PUBLIC_HOME + '/join?invalid=1'
  }
  return legacy ? V3_PUBLIC_HOME : null
}

// Normalize the approved Studio Share handler during trusted shell composition.
// Leave the approved HTML, all other actions, and classroom invitation IDs intact.
export function bindV3PublicShare(source: string): string {
  const legacy = "case'share':{let data={title:'VibeSchool',url:'https://vibeschool.co.ke/onlineteacherv2'}"
  const canonical = "case'share':{let data={title:'VibeSchool',url:'https://vibeschool.co.ke/onlineteacherv3'}"
  if (source.includes(canonical) && !source.includes(legacy)) return source
  if (source.split(legacy).length !== 2) throw Error('Unexpected V3 Studio share anchor')
  return source.replace(legacy, canonical)
}
