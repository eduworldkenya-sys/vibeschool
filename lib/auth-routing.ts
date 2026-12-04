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

// Internal implementation identifiers remain stable; browser URLs do not expose them.
export const V3_PUBLIC_HOME = '/'
const INTERNAL_HOME = '/onlineteacherv3'
const PUBLIC_ROUTES: ReadonlyArray<readonly [string, string]> = [
  ['/join', '/vibeclass/join'],
  ['/classroom-panel', '/vibeclass/classroom-panel'],
  ['/studio', '/vibestudio'],
  ['/output', '/vibeclass/output'],
  ['/resources', '/vibeschool/resources'],
  ['/publishing', '/vibeschool/publishing'],
  ['/profile', '/vibeschool/profile'],
  ['/requests', '/vibeschool/requests'],
  ['/adult-verification', '/vibeschool/adult-verification'],
]

/** Exact public aliases; child routes remain under their original implementation. */
export function publicImplementationPath(path: string): string | null {
  if (path === '/') return INTERNAL_HOME
  for (const [internal, publicPath] of PUBLIC_ROUTES) {
    if (path === publicPath || path.startsWith(publicPath + '/')) return INTERNAL_HOME + internal + path.slice(publicPath.length)
  }
  return null
}

/** Public product navigation only. Does not grant classroom or school authority. */
export function publicV3Destination(
  value: string | null | undefined,
  normalizeJoin: (value: string) => string | null,
): string | null {
  const safe = safeInternalPath(value)
  if (!safe) return null
  const rawPath = pathnameOnly(safe)
  const path = rawPath.replace(/\/$/, '') || '/'
  const suffix = safe.slice(rawPath.length)
  if (path === '/' || path === '/home' || path === '/welcome' ||
      path === '/login/global' || /^\/onlineteacherv[123]$/.test(path)) return V3_PUBLIC_HOME + suffix
  if (path === '/vibeclass/join' || /^\/onlineteacherv[123]\/join$/.test(path)) {
    return normalizeJoin('/vibeclass/join' + suffix) ?? '/vibeclass/join?invalid=1'
  }
  if (publicImplementationPath(path)) return path + suffix
  if (path.startsWith(INTERNAL_HOME + '/')) {
    const internalPath = path.slice(INTERNAL_HOME.length)
    for (const [internal, publicPath] of PUBLIC_ROUTES) {
      if (internalPath === internal || internalPath.startsWith(internal + '/')) return publicPath + internalPath.slice(internal.length) + suffix
    }
    return V3_PUBLIC_HOME
  }
  return /^\/onlineteacherv[12](?:\/|$)/.test(path) ? V3_PUBLIC_HOME : null
}

// Normalize only the approved share anchor, before trusted shell composition.
export function bindV3PublicShare(source: string): string {
  const legacy = "case'share':{let data={title:'VibeSchool',url:'https://vibeschool.co.ke/onlineteacherv2'}"
  const canonical = "case'share':{let data={title:'VibeSchool',url:'https://vibeschool.co.ke/'}"
  if (source.includes(canonical) && !source.includes(legacy)) return source
  if (source.split(legacy).length !== 2) throw Error('Unexpected V3 Studio share anchor')
  return source.replace(legacy, canonical)
}

/** Runtime-only public branding and navigation. API paths and approved source bytes stay unchanged. */
export function bindV3OfficialPublicPaths(source: string): string {
  const title = '<title>VibeSchool Pro — Learn. Become. Earn.</title>'
  if (source.split(title).length !== 2) throw Error('Unexpected VibeSchool title anchor')
  let html = source.replace(title, '<title>VibeSchool — Teach. Learn. Connect.</title><meta name="description" content="Teach. Learn. Connect."><link rel="canonical" href="https://vibeschool.co.ke/">')
    .replace('class="u-tagline">Learn. Become. Earn.', 'class="u-tagline">Teach. Learn. Connect.')
  // Match quoted public URL literals only. Never replace /api/ paths or internal module names.
  for (const [internal, publicPath] of PUBLIC_ROUTES) {
    for (const prefix of ["'", '"', 'https://vibeschool.co.ke', 'https://www.vibeschool.co.ke']) {
      html = html.split(prefix + INTERNAL_HOME + internal).join(prefix + publicPath)
    }
  }
  return html.replace(/(['"])\/onlineteacherv3(?=['"])/g, '$1/').replace(/https:\/\/(www\.)?vibeschool\.co\.ke\/onlineteacherv3(?=['"])/g, 'https://vibeschool.co.ke/')
}
