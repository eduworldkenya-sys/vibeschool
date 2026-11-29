import { POST_SECONDARY_PUBLIC_ENABLED, isMutedPostSecondaryPublication, isGeneralStoryRoute } from '@/lib/learner/learning-levels'
import { VIBETWIN_ENABLED } from '@/lib/vibetwin-availability'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { AUTH_DASHBOARDS, requiredRoleForPath, roleCanVisit, safeInternalPath, pathnameOnly } from '@/lib/auth-routing'

const HQ_PUBLIC_AUTH_ROUTES = new Set(['/hq/login', '/hq/reset-password'])
const PUBLIC_AUTH_ROUTES = new Set(['/login', '/reset-password', '/auth/forgot-password', '/auth/reset-password', '/auth/error'])
type OnboardingState = { state?: unknown; destination?: unknown }

const ONLINE_TEACHER = '/onlineteacherv1'
const ONLINE_TEACHER_PATHS = new Set([
  ONLINE_TEACHER, `${ONLINE_TEACHER}/live`, `${ONLINE_TEACHER}/schedule`,
  '/student/live', '/student/claim',
  '/login', '/login/teacher', '/login/student',
  '/auth/callback', '/auth/logout', '/auth/error',
  '/auth/forgot-password', '/auth/reset-password', '/reset-password',
  '/join', '/signup/student', '/signup/student/independent',
  '/account/setup', '/teacher/onboarding/school', '/teacher/onboarding/class', '/teacher/onboarding/students',
  '/legal/terms', '/legal/privacy',
  '/api/teacher-onboarding', '/api/create-student-account', '/api/identity/me',
  '/api/learner/independent/home', '/api/learner/independent/grade',
  '/manifest.webmanifest', '/sw.js', '/offline.html', '/apple-icon', '/robots.txt',
])

const ONLINE_TEACHER_RESOURCE = /^\/(?:tuition\/lessons|api\/live\/voice|api\/vibetutor\/video)\/[^/]+$/
const ONLINE_TEACHER_STATIC = /^\/(?:pwa-icons\/v[23]\/\d+|fonts\/.+\.woff2?)$/
const ONLINE_TEACHER_PUBLIC_ASSET = /^\/(?:(?:brand|icons|illustrations|images)\/.+\.(?:svg|png|jpe?g|gif|webp)|sounds\/.+\.(?:mp3|ogg|wav))$/i


export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (request.nextUrl.hostname === 'www.vibeschool.co.ke') {
    const canonical = request.nextUrl.clone()
    canonical.hostname = 'vibeschool.co.ke'
    canonical.protocol = 'https:'
    canonical.port = ''
    return NextResponse.redirect(canonical, 308)
  }

  // Keep the teaching entry point and its dependencies available during the site pause.
  const route = pathname.replace(/\/$/, '') || '/'
  if (route === '/' || route === '/teacher/pulse') {
    const target = request.nextUrl.clone()
    target.pathname = ONLINE_TEACHER
    target.search = ''
    return NextResponse.redirect(target, { status: 307, headers: { 'Cache-Control': 'private, no-store' } })
  }
  if (ONLINE_TEACHER_PUBLIC_ASSET.test(route)) return NextResponse.next({ request })
  if (!ONLINE_TEACHER_PATHS.has(route) && !ONLINE_TEACHER_RESOURCE.test(route) && !ONLINE_TEACHER_STATIC.test(route)) {
    const headers = { 'Cache-Control': 'private, no-store' }
    if (route.startsWith('/api/')) {
      return NextResponse.json({ error: 'Not found' }, { status: 404, headers })
    }
    return new NextResponse(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VibeSchool</title><main><h1>This page is currently unavailable</h1><p><a href="/onlineteacherv1">Open Online Teacher</a></p></main></html>',
      { status: 503, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } },
    )
  }

  // Owner-directed global VibeTwin pause: block even bookmarked routes and API calls.
  // Redirect page visitors to their normal workspace, without revealing a Twin screen.
  if (!VIBETWIN_ENABLED && (
    /^\/(?:student|teacher|parent|admin|hq)\/twin(?:\/|$)/i.test(pathname) ||
    /^\/api\/(?:twin|student\/twin|teacher\/twin|parent\/twin)(?:\/|$)/i.test(pathname)
  )) {
    const headers = { 'Cache-Control': 'private, no-store' }
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Not found' }, { status: 404, headers })
    const target = request.nextUrl.clone()
    target.pathname = pathname.startsWith('/student/') ? '/student' :
      pathname.startsWith('/teacher/') ? '/teacher/pulse' :
      pathname.startsWith('/parent/') ? '/parent' :
      pathname.startsWith('/admin/') ? '/admin' : '/hq'
    target.search = ''
    const response = NextResponse.redirect(target, 307)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
  // Old teacher launch links must not reopen a muted VibeTwin drawer.
  if (!VIBETWIN_ENABLED && request.nextUrl.searchParams.has('twin')) {
    const target = request.nextUrl.clone()
    target.searchParams.delete('twin')
    const response = NextResponse.redirect(target, 307)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }

  // Do not render or advertise retired public discovery/deep links while muted.
  if (!POST_SECONDARY_PUBLIC_ENABLED &&
      ((pathname === '/learn' && request.nextUrl.searchParams.get('view') === 'courses') ||
       pathname === '/learn/courses' || pathname.startsWith('/learn/courses/') ||
       pathname.split('/').some(isMutedPostSecondaryPublication))) {
    const target = request.nextUrl.clone()
    target.pathname = '/learn'
    target.search = ''
    const response = NextResponse.redirect(target, 307)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }

  // Repair links where the query separator was encoded into the pathname.
  // Redirect only the known marketplace tab link; preserve real query parameters.
  if (/^\/teacher\/marketplace%3[fF]tab=swap\/?$/.test(pathname)) {
    const corrected = request.nextUrl.clone()
    corrected.pathname = '/teacher/marketplace'
    corrected.searchParams.set('tab', 'swap')
    return NextResponse.redirect(corrected, 308)
  }

  // Public teacher acquisition surfaces. Operational Teacher OS routes under
  // /teacher/* continue through the existing authenticated authority gate.
  if (pathname === '/teacher' || pathname === '/teacher/') {
    const gateway = request.nextUrl.clone()
    gateway.pathname = '/for-teachers'
    return NextResponse.rewrite(gateway)
  }
  if (pathname === '/teacher/creators' || pathname === '/teacher/creators/') {
    const gateway = request.nextUrl.clone()
    gateway.pathname = '/for-teachers/creators'
    return NextResponse.rewrite(gateway)
  }

  // Public marketplace browsing and approved example-only TSC matching.
  // Do not initialise auth for discovery; /teacher/marketplace/manage stays protected.
  if (pathname === '/teacher/marketplace' || pathname === '/teacher/marketplace/' || pathname === '/teacher/marketplace/sandbox' || pathname === '/teacher/marketplace/sandbox/') {
    return NextResponse.next({ request })
  }

  // The Grade 1 VibeLearn Originals deep link opens its canonical public reader.
  // Do not alter role restrictions for other /student routes.
  if (pathname === '/student/vibelearn/grade-1/creative-activities'
      || pathname === '/student/vibelearn/grade-1/creative-activities/') {
    const reader = request.nextUrl.clone()
    reader.pathname = '/learn/grade-1/creative-activities'
    return NextResponse.redirect(reader, 307)
  }

  // Global account UI is retired. Public Reader routes remain available.
  if (pathname === '/global' || (pathname.startsWith('/global/') && !pathname.startsWith('/global/read'))) {
    const home = request.nextUrl.clone()
    home.pathname = '/'
    home.search = ''
    return NextResponse.redirect(home, 308)
  }
  if (pathname === '/login/global') {
    const login = request.nextUrl.clone()
    login.pathname = '/login'
    login.search = ''
    return NextResponse.redirect(login, 308)
  }

  if (pathname.startsWith('/hq')) {
    const response = NextResponse.next({ request })
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Expires', '0')
    if (HQ_PUBLIC_AUTH_ROUTES.has(pathname)) return response
    return response
  }

  let supabaseResponse = NextResponse.next({ request })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet, cacheHeaders) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
          Object.entries(cacheHeaders ?? {}).forEach(([name, value]) => {
            if (value) supabaseResponse.headers.set(name, String(value))
          })
        },
      },
    }
  )

  function copyAuthState(response: NextResponse) {
    supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie))
    for (const header of ['cache-control', 'expires', 'pragma']) {
      const value = supabaseResponse.headers.get(header)
      if (value) response.headers.set(header, value)
    }
    return response
  }

  function redirectWithAuth(url: URL) {
    const response = copyAuthState(NextResponse.redirect(url))
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Expires', '0')
    return response
  }

  function authError(reason: string) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/error'
    url.search = ''
    url.searchParams.set('reason', reason)
    return redirectWithAuth(url)
  }

  const { data: { user } } = await supabase.auth.getUser()
  const requiredRole = requiredRoleForPath(pathname)

  // The education path is an account-scoped preference, not a new identity.
  // Enforce the selected post-secondary workspace before any school-grade
  // learner UI is served. Public school readers still remain public when signed out.
  const collegeRoute = pathname === '/student/college' || pathname.startsWith('/student/college/')
  const studentRoute = pathname === '/student' || pathname.startsWith('/student/')
  const schoolLearnRoute = (pathname === '/learn' || pathname.startsWith('/learn/')) && !isGeneralStoryRoute(pathname) &&
    !((pathname === '/learn' && request.nextUrl.searchParams.get('view') === 'courses') ||
      pathname === '/learn/kasneb-cpa' || pathname.startsWith('/learn/kasneb-cpa/'))
  // School textbook reading must not bypass the college home.
  const schoolReaderRoute = pathname.startsWith('/read/textbook/')
  if (user && (studentRoute || schoolLearnRoute || schoolReaderRoute)) {
    const { data: education, error: educationError } = await supabase
      .from('learner_education_paths')
      .select('education_stage')
      .eq('user_id', user.id).maybeSingle()
    if (educationError) {
      const unavailable = copyAuthState(NextResponse.json({ error: 'Learning pathway temporarily unavailable' }, { status: 503 }))
      unavailable.headers.set('Cache-Control', 'private, no-store')
      return unavailable
    }
    const isCollege = education?.education_stage === 'post_secondary'
    if (isCollege && !POST_SECONDARY_PUBLIC_ENABLED) {
      const target = request.nextUrl.clone()
      target.pathname = '/learning-unavailable'
      // Existing post-secondary readers may browse public fiction, not school academics.
      if (pathname === '/learn' || pathname === '/learn/') target.pathname = '/learn/stories'
      target.search = ''
      return redirectWithAuth(target)
    }
    if (isCollege && ((studentRoute && !collegeRoute) || schoolLearnRoute || schoolReaderRoute)) {
      const target = request.nextUrl.clone()
      target.pathname = '/student/college'
      target.search = ''
      return redirectWithAuth(target)
    }
    if (!isCollege && collegeRoute) {
      const target = request.nextUrl.clone()
      target.pathname = '/student'
      target.search = ''
      return redirectWithAuth(target)
    }
  }

  if (!POST_SECONDARY_PUBLIC_ENABLED && collegeRoute && !user) {
    const target = request.nextUrl.clone()
    target.pathname = '/learn'
    target.search = ''
    return redirectWithAuth(target)
  }

  if (requiredRole && !user) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.search = ''
    loginUrl.searchParams.set('redirect', pathname + request.nextUrl.search)
    return redirectWithAuth(loginUrl)
  }

  const needsAuthority = !!user && (requiredRole !== null || pathname === '/' || pathname === '/login')
  if (needsAuthority) {
    const [{ data: accessState, error: accessError }, { data: onboarding, error: onboardingError }] = await Promise.all([
      supabase.rpc('get_my_auth_access_state'),
      supabase.rpc('get_my_onboarding_state'),
    ])

    if (accessError || !accessState || typeof accessState !== 'object' || Array.isArray(accessState)) {
      return authError('authority_resolution_failed')
    }

    const role = typeof accessState.role === 'string' ? accessState.role : null
    const status = typeof accessState.account_status === 'string' ? accessState.account_status : null
    const anonymized = accessState.is_anonymized === true

    if (status === 'restricted' || anonymized) return authError('account_unavailable')
    if (!role || !AUTH_DASHBOARDS[role]) return authError('authority_resolution_failed')
    if (onboardingError || !onboarding || typeof onboarding !== 'object' || Array.isArray(onboarding)) {
      return authError('onboarding_resolution_failed')
    }

    const state = (onboarding as OnboardingState).state
    const rawDestination = (onboarding as OnboardingState).destination
    const destination = typeof rawDestination === 'string' ? safeInternalPath(rawDestination) : null
    if (typeof state !== 'string' || !destination || !roleCanVisit(role, destination)) {
      return authError('onboarding_invalid')
    }

    if (state !== 'ready') {
      const current = `${pathname}${request.nextUrl.search}`
      if (current !== destination) {
        const target = request.nextUrl.clone()
        target.pathname = destination.split('?')[0]
        target.search = destination.includes('?') ? destination.slice(destination.indexOf('?')) : ''
        return redirectWithAuth(target)
      }
      return supabaseResponse
    }

    if (requiredRole && requiredRole !== role) {
      const target = request.nextUrl.clone()
      target.pathname = AUTH_DASHBOARDS[role]
      target.search = ''
      return redirectWithAuth(target)
    }

    if (pathname === '/' || pathname === '/login') {
      const requested = safeInternalPath(request.nextUrl.searchParams.get('redirect'))
      const target = request.nextUrl.clone()
      const next = requested && roleCanVisit(role, requested) ? requested : destination
      // Preserve legitimate deep-link filters after sign-in (e.g. a selected swap).
      target.pathname = pathnameOnly(next)
      target.search = next.includes('?') ? next.slice(next.indexOf('?')) : ''
      return redirectWithAuth(target)
    }
  }

  // Anonymous /login must render the dedicated role chooser. Never rewrite it
  // to the public homepage: auth recovery and protected-route redirects depend
  // on /login being a real, stable route.
  if (PUBLIC_AUTH_ROUTES.has(pathname)) {
    supabaseResponse.headers.set('Cache-Control', 'private, no-store')
    supabaseResponse.headers.set('Pragma', 'no-cache')
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
}
