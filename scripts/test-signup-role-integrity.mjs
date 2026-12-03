import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as joinRouting from '../lib/live/v3-join-route.mjs'

const callback = readFileSync('app/auth/callback/route.ts', 'utf8')
const migration = readFileSync('supabase/migrations/20261112091500_auth_new_user_role_integrity.sql', 'utf8')
assert.match(migration, /alter table public\.profiles alter column role drop default/i)
assert.doesNotMatch(migration, /raw_user_meta_data\s*->>\s*'role'/i)
assert.match(migration, /insert into public\.profiles[\s\S]*?null,[\s\S]*?'active'/i)
assert.match(callback, /intent === 'signup' && requestedRole && access\.role && access\.role !== requestedRole/)
assert.match(callback, /signup_role_conflict[\s\S]*?supabase\.auth\.signOut\(\)[\s\S]*?authError\(req, 'signup_role_conflict'/)

const code = ts.transpileModule(callback, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const dashboards = { teacher: '/teacher/pulse', student: '/student', parent: '/parent', admin: '/admin' }

const compiledRouting = ts.transpileModule(readFileSync('lib/auth-routing.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
const routing = {}
runInNewContext(compiledRouting, { exports: routing })

async function journey({ intent, requestedRole, actualRole, reasonCode = 'OK', next, verifiedGoogle = false, verifiedEmail = false, status = 'active', anonymized = false }) {
  let role = actualRole
  let signedOut = 0
  let claims = 0
  let onboardingCalls = 0
  const client = {
    auth: {
      exchangeCodeForSession: async () => ({ error: null }),
      getUser: async () => ({ data: { user: { id: 'fixture-user', email: 'learner@example.test', ...(verifiedGoogle ? { email_confirmed_at: '2026-12-01T00:00:00Z', identities: [{ provider: 'google', identity_data: { email: 'learner@example.test', email_verified: true } }] } : verifiedEmail ? { email_confirmed_at: '2026-12-01T00:00:00Z', identities: [{ provider: 'email' }] } : {}) } }, error: null }),
      signOut: async () => { signedOut++; return { error: null } },
    },
    rpc: async (name, args) => {
      if (name === 'get_my_auth_access_state') return { data: { role, account_status: status, is_anonymized: anonymized, reason_code: role ? 'OK' : reasonCode }, error: null }
      if (name === 'claim_my_initial_role') { claims++; role = args.p_role; return { data: role, error: null } }
      if (name === 'get_my_onboarding_state') { onboardingCalls++; return { data: { state: 'ready', destination: dashboards[role] }, error: null } }
      throw Error('Unexpected RPC: ' + name)
    },
  }
  const mockRedirect = url => {
    const result = { url: String(url), cookies: { set: () => {} }, headers: { set: () => {} } }
    return result
  }
  const exports = {}
  runInNewContext(code, {
    exports,
    URL,
    crypto: { randomUUID: () => 'fixture-flow' },
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.test', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture', INDEPENDENT_LEARNER_PUBLIC_GOOGLE_ENABLED: 'false' } },
    console: { info: () => {} },
    require: name => ({
      '@supabase/ssr': { createServerClient: () => client },
      '@supabase/supabase-js': { createClient: () => { throw Error('Not needed by this test') } },
      'next/server': { NextResponse: { redirect: mockRedirect } },
      'next/headers': { cookies: () => ({ getAll: () => [], set: () => {} }) },
      '@/lib/auth-routing': routing,
      '@/lib/identity/features': { unifiedIdentityEnabled: false },
      '@/lib/live/v3-join-route.mjs': joinRouting,
    })[name] ?? (() => { throw Error('Unexpected import: ' + name) })(),
  })
  const url = new URL('https://vibeschool.co.ke/auth/callback')
  url.searchParams.set('code', 'fixture-code')
  url.searchParams.set('intent', intent)
  if (requestedRole) url.searchParams.set('role', requestedRole)
  if (next) url.searchParams.set('next', next)
  url.searchParams.set('flow', 'test-flow')
  const response = await exports.GET({ nextUrl: url })
  return { path: new URL(response.url).pathname + new URL(response.url).search, signedOut, claims, onboardingCalls }
}

// User selects learner signup but Google authenticates an existing teacher.
const mismatch = await journey({ intent: 'signup', requestedRole: 'student', actualRole: 'teacher' })
assert.equal(mismatch.path, '/auth/error?reason=signup_role_conflict')
assert.equal(mismatch.signedOut, 1)
assert.equal(mismatch.claims, 0)
assert.equal(mismatch.onboardingCalls, 0)

// Existing teacher account can still sign in as a teacher.
const teacherSignin = await journey({ intent: 'signin', requestedRole: 'teacher', actualRole: 'teacher' })
assert.equal(teacherSignin.path, '/teacher/pulse')
assert.equal(teacherSignin.signedOut, 0)

// Existing independent/school learner remains a learner, not a teacher.
const student = await journey({ intent: 'signup', requestedRole: 'student', actualRole: 'student' })
assert.equal(student.path, '/student')
assert.equal(student.signedOut, 0)

// New learner without Google self-service permission must fail closed, never become a teacher.
const unclaimed = await journey({ intent: 'signup', requestedRole: 'student', actualRole: null, reasonCode: 'ROLE_UNCLAIMED' })
assert.equal(unclaimed.path, '/auth/error?reason=role_required')
assert.equal(unclaimed.claims, 0)

// New teacher remains eligible for the explicit teacher role-claim RPC.
const newTeacher = await journey({ intent: 'signup', requestedRole: 'teacher', actualRole: null, reasonCode: 'ROLE_UNCLAIMED' })
assert.equal(newTeacher.path, '/teacher/pulse')
assert.equal(newTeacher.claims, 1)

// Standalone V3 joining continues through Google without granting a school role.
const room='00000000-0000-4000-8000-000000000001'
const joinPath='/vibeclass/join?room='+room
for(const next of [joinPath,'/onlineteacherv1/join?room='+room,'/onlineteacherv2/join?room='+room,'/onlineteacherv3/join?room='+room]){
  const online=await journey({intent:'signin',actualRole:null,reasonCode:'ROLE_UNCLAIMED',next,verifiedGoogle:true})
  assert.equal(online.path,joinPath)
  assert.equal(online.signedOut,0)
  assert.equal(online.claims,0)
  assert.equal(online.onboardingCalls,0)
}
for(const actualRole of ['student','teacher','parent',null]){
  const online=await journey({intent:'signin',actualRole,reasonCode:'ROLE_UNCLAIMED',next:joinPath,verifiedGoogle:true})
  assert.equal(online.path,joinPath)
  assert.equal(online.signedOut,0)
  assert.equal(online.claims,0)
  assert.equal(online.onboardingCalls,0)
}
const emailOnly=await journey({intent:'signin',actualRole:'teacher',next:joinPath,verifiedEmail:true})
assert.equal(emailOnly.signedOut,1)
assert.equal(emailOnly.claims,0)
assert.equal(emailOnly.onboardingCalls,0)
for(const fixture of [{status:'restricted'},{anonymized:true}]){
  const denied=await journey({intent:'signin',actualRole:'teacher',next:joinPath,verifiedGoogle:true,...fixture})
  assert.equal(denied.path,'/auth/error?reason=account_unavailable')
  assert.equal(denied.signedOut,1)
  assert.equal(denied.claims,0)
  assert.equal(denied.onboardingCalls,0)
}
const unverified=await journey({intent:'signin',actualRole:'teacher',next:joinPath})
assert.equal(unverified.path,joinPath)
assert.equal(unverified.signedOut,1)
assert.equal(unverified.claims,0)
const foreign=await journey({intent:'signin',actualRole:'teacher',next:'https://example.invalid'+joinPath,verifiedGoogle:true})
assert.equal(foreign.path,'/')
assert.equal(foreign.claims,0)

// The generic sign-in entry must preserve the learner/parent role for protected
// deep links, rather than silently sending every visitor to the teacher form.
const compiledLogin = ts.transpileModule(readFileSync('app/login/page.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText
for (const [target, expected] of [
  ['/student?tab=learn', '/login/student?redirect=%2Fstudent%3Ftab%3Dlearn'],
  ['/parent', '/login/parent?redirect=%2Fparent'],
  ['/teacher/pulse', '/login/teacher?redirect=%2Fteacher%2Fpulse'],
  [null, '/login/teacher'],
]) {
  const loginModule = {}
  runInNewContext(compiledLogin, {
    exports: loginModule,
    require: name => {
      if (name === 'next/navigation') return { redirect: path => { throw new Error('redirect:' + path) } }
      if (name === '@/lib/auth-routing') return routing
      throw new Error('Unexpected import ' + name)
    },
  })
  await assert.rejects(() => loginModule.default({ searchParams: Promise.resolve({ redirect: target }) }), {
    message: 'redirect:' + expected,
  })
}

console.log('Signup role-authority and redirect regression tests passed.')

// Execute the actual V3 account resolver with isolated authenticated fixtures.
const accountCode=ts.transpileModule(readFileSync('app/onlineteacherv3/account.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const accountModule={}
runInNewContext(accountCode,{exports:accountModule,require:name=>{
  if(name==='server-only'||name==='@/lib/identity/server')return {}
  throw new Error('Unexpected account resolver import '+name)
}})
async function resolveV3Fixture({role=null,provider='email',confirmed=true,status='active',anonymized=false,authenticated=true}={}){
  const id='fixture-account'
  let provisioned=0
  const client={
    auth:{getUser:async()=>({data:{user:{id,email:'fixture@example.test',email_confirmed_at:confirmed?'2026-12-01T00:00:00Z':null,identities:[{provider}]}},error:null})},
    rpc:async name=>{
      if(name==='get_my_auth_access_state')return {data:{authenticated,role,account_status:status,is_anonymized:anonymized,reason_code:role?'OK':'ROLE_UNCLAIMED'},error:null}
      if(name==='vs_ensure_my_person_identity'){provisioned++;return {data:{identity_id:'canonical-person'},error:null}}
      throw new Error('Unexpected RPC '+name)
    },
    from:table=>({select:()=>({eq:(column,value)=>{
      assert.equal(value,id)
      assert.equal(column,table==='profiles'?'id':table==='vs_identities'?'auth_user_id':'profile_id')
      return {maybeSingle:async()=>({data:table==='profiles'?{full_name:'Fixture'}:table==='vs_identities'?{username:'fixture'}:null,error:null})}
    }})})
  }
  return {account:await accountModule.readV3Account(client),provisioned}
}
for(const role of [null,'student','teacher','parent'])for(const provider of ['email','google']){
  const {account,provisioned}=await resolveV3Fixture({role,provider})
  assert.equal(account?.id,'fixture-account')
  assert.equal(account?.handle,'@fixture')
  assert.equal(provisioned,1)
}
for(const fixture of [{confirmed:false},{status:'suspended'},{anonymized:true},{authenticated:false}]){
  const {account,provisioned}=await resolveV3Fixture(fixture)
  assert.equal(account,null)
  assert.equal(provisioned,0)
}
console.log('Universal V3 resolver positive and negative account fixtures passed.')
