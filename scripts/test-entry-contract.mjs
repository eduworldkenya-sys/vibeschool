import fs from 'node:fs'

const middleware = fs.readFileSync('middleware.ts', 'utf8')
const home = fs.readFileSync('app/page.tsx', 'utf8')
const explore = fs.readFileSync('app/explore/page.tsx', 'utf8')
const welcome = fs.readFileSync('app/welcome/page.tsx', 'utf8')
const sitemap = fs.readFileSync('app/sitemap.ts', 'utf8')
const robots = fs.readFileSync('app/robots.ts', 'utf8')
const teacherSignup = fs.readFileSync('app/signup/teacher/page.tsx', 'utf8')
const parentSignup = fs.readFileSync('app/signup/parent/page.tsx', 'utf8')
const studentSignup = fs.readFileSync('app/signup/student/SchoolSignupForm.tsx', 'utf8')
const studentAccountRoute = fs.readFileSync('app/api/create-student-account/route.ts', 'utf8')
const roleLogin = fs.readFileSync('app/login/[role]/page.tsx', 'utf8')
const join = fs.readFileSync('app/join/JoinForm.tsx', 'utf8')
const authCallback = fs.readFileSync('app/auth/callback/route.ts', 'utf8')
const guardianConsent = fs.readFileSync('lib/learner/guardian-consent.ts', 'utf8')

const checks = [
  [middleware.includes("loginUrl.pathname = '/login'"), 'protected routes redirect signed-out users to /login'],
  [home.includes("notFound()") && middleware.includes("target.pathname = '/onlineteacherv3'") && middleware.includes("NextResponse.rewrite(target)") && explore.includes('<PublicHeader') && explore.includes('id="main-content"'), 'signed-out root internally rewrites to the approved VibeSchool experience'],
  [middleware.includes('const ONLINE_TEACHER_HOME = V3_PUBLIC_HOME') && middleware.includes('get_my_auth_access_state') && middleware.includes('get_my_onboarding_state') && middleware.includes('AUTH_DASHBOARDS[role]'), 'online-only teachers default to V3 while authoritative school destinations remain in middleware'],
  [welcome.includes('href="/login"'), 'legacy public landing exposes generic sign in'],
  [welcome.includes('/signup/teacher'), 'teacher leads have a direct signup path'],
  [welcome.includes('/login/student') && welcome.includes('/login/parent'), 'learner and parent leads preserve role intent'],

  // Signup role is claimed through a server-owned RPC; user-editable metadata is not authority.
  [teacherSignup.includes("claim_my_initial_role") && teacherSignup.includes("p_role: 'teacher'") && !teacherSignup.includes("data: { role: 'teacher'"), 'teacher signup creates the teacher role through the authority boundary'],
  [teacherSignup.includes("get_my_onboarding_state") && teacherSignup.includes('router.replace(destination)'), 'teacher signup continues through the canonical onboarding resolver'],
  [parentSignup.includes("claim_my_initial_role") && parentSignup.includes("p_role: 'parent'") && !parentSignup.includes("data: { role: 'parent'"), 'parent signup creates the parent role through the authority boundary'],
  [parentSignup.includes("get_my_onboarding_state") && parentSignup.includes('router.replace(destination)'), 'parent signup continues through the canonical onboarding resolver'],

  [join.includes('signInWithOtp') && join.includes("signInWithOAuth") && join.includes("provider: 'google'"), 'account-first joining accepts verified email or Google'],
  [join.includes('claim_my_initial_role') && join.includes('get_my_auth_access_state') && join.includes('get_my_onboarding_state'), 'adult join uses canonical server role and journey verification'],
  [!join.includes('profile.role =') && !join.includes(".from('profiles').update") && join.includes('access.role !== role'), 'adult join cannot spoof or mutate an already established account role'],
  [!join.includes('school_id') && !join.includes('school code') && !join.includes('password'), 'adult join requires no school, code or password'],
  [!join.includes('I am joining as') && !join.includes('type="radio"') && !join.includes('setRole('), 'adult join does not show or mutate a role selector'],
  [join.includes('const role = initialRole') && join.includes("url.searchParams.set('role', role)"), 'adult role context survives without a role choice on the join screen'],
  [join.includes('href="/signup/student"') && join.includes('Create learner account'), 'learner entry says Create learner account and preserves learner signup route'],

  [studentSignup.includes("'/api/create-student-account'"), 'learner signup uses the server-side account creation boundary'],
  [studentAccountRoute.includes("rpc('lookup_student_claim'") && studentAccountRoute.includes("status !== 'ready'") && studentAccountRoute.includes("rpc('finalize_student_provisioning'"), 'learner claim is validated through the canonical server-side provisioning boundary'],
  [studentAccountRoute.includes("case 'class_not_found'") && studentAccountRoute.includes("code: 'class_required'") && studentAccountRoute.includes('!studentId || !studentName || !schoolId'), 'learner credentials require valid school identity and class enrollment'],
  [studentSignup.includes('Joining through your school? Use learner code') && studentSignup.includes('schoolExpanded') && studentSignup.includes('Enter the learner code provided by your school.') && !studentSignup.includes('className="steps"'), 'school learner signup remains clear and optional after its approved simplification'],
  [roleLogin.includes("student: '/signup/student'") && roleLogin.includes("parent: '/join?role=parent'") && roleLogin.includes("teacher: '/join?role=teacher'") && roleLogin.includes("href={signupLink}"), 'focused sign in opens the simplified adult join and preserves learner signup'],
  [roleLogin.includes('const [emailExpanded, setEmailExpanded] = useState(false)') && roleLogin.includes('className="email-reveal"') && roleLogin.includes('aria-expanded={emailExpanded}') && roleLogin.includes('aria-controls="email-signin-fields"'), 'adult email sign-in starts collapsed and can be expanded accessibly'],
  [roleLogin.includes("((config.email && emailExpanded) || (role === 'student' && schoolExpanded))") && roleLogin.includes("'email-signin-fields' : 'school-signin-fields'"), 'teacher and parent fields are revealed on request while school learner PIN flow is preserved'],
  [roleLogin.includes('or continue with email') && roleLogin.includes('Hide email sign in') && roleLogin.includes('Forgot password?'), 'email reveal preserves password recovery and existing sign-in'],

  // The selected login page is presentation/intent only. DB access state + onboarding own routing.
  [roleLogin.includes("get_my_auth_access_state") && roleLogin.includes("get_my_onboarding_state") && roleLogin.includes('roleCanVisit(actualRole'), 'focused sign in verifies authoritative role and onboarding state before routing'],
  [roleLogin.includes("student: { label: 'Learner', destination: '/student', email: false }"), 'learner sign in uses admission number and PIN'],
  [authCallback.includes("const SELF_SERVICE_ROLES = new Set(['teacher', 'parent'])"), 'independent student OAuth signup stays closed until its release gate passes'],
  [guardianConsent.includes("process.env.LEARNER_GUARDIAN_CONSENT_ENABLED === 'true'"), 'guardian consent service remains explicitly feature gated'],
  [roleLogin.includes("parent: { label: 'Parent', destination: '/parent', email: true }"), 'parent sign in uses the focused parent path'],
  [sitemap.includes('{ url: SITE_URL,'), 'sitemap includes the canonical root'],
  [robots.includes("'/signup/'") && robots.includes("'/teacher/'") && robots.includes("'/student/'"), 'robots keeps auth and private workspaces out of crawl paths'],
]

let failed = false
for (const [ok, description] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${description}`)
  if (!ok) failed = true
}
if (failed) process.exit(1)
