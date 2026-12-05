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

// Execute the actual canonical helpers with a fixture environment rather than
// replacing the production onboarding decision with a permissive mock.
const loadModule=(path,imports={},env={})=>{
  const exports={}
  const compiled=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  runInNewContext(compiled,{exports,process:{env},require:name=>{
    if(name==='server-only')return {}
    if(Object.hasOwn(imports,name))return imports[name]
    throw Error('Unexpected helper import: '+name)
  }})
  return exports
}
const username=loadModule('lib/identity/username.ts')
const formModel=loadModule('components/v3-onboarding/form-model.ts',{'../../lib/identity/username':username})
const publications=loadModule('components/v3-onboarding/policy-publication.ts')
const fixturePublications=['terms','community','privacy'].map(kind=>({kind,version:'test-'+kind,effectiveDate:'2026-01-01',sections:[{heading:'Fixture',paragraphs:['Synthetic test policy; never published.']}]}))
const onboardingModule=(enabled,documents=fixturePublications)=>loadModule('lib/onlineteacherv3/onboarding.ts',{'@/lib/auth-routing':routing,'@/lib/live/v3-join-route.mjs':joinRouting,'@/components/v3-onboarding/policy-publication':{resolvePublishedPolicies:versions=>publications.resolvePublishedPolicies(versions,documents)}},{VIBE_V3_ONBOARDING_ENABLED:String(enabled)})
const {verifiedV3GoogleEmail}=onboardingModule(false)
const validGoogle={email:' Person@Example.test ',email_confirmed_at:'2026-12-01T00:00:00Z',identities:[{provider:'google',identity_data:{email:'person@example.test',email_verified:true}}]}
assert.equal(verifiedV3GoogleEmail(validGoogle),'person@example.test')
for(const user of [
  {...validGoogle,email_confirmed_at:undefined},
  {...validGoogle,identities:[]},
  {...validGoogle,identities:[{provider:'email',identity_data:{email:'person@example.test',email_verified:true}}]},
  {...validGoogle,identities:[{provider:'google',identity_data:{email:'other@example.test',email_verified:true}}]},
  {...validGoogle,identities:[{provider:'google',identity_data:{email:'person@example.test',email_verified:'true'}}]},
  {...validGoogle,identities:[{provider:'google',identity_data:{email:123,email_verified:true}}]},
])assert.equal(verifiedV3GoogleEmail(user),null)
for(const path of ['app/onlineteacherv3/account.ts','app/onlineteacherv3/join/page.tsx','app/v3-onboarding/page.tsx','app/api/onlineteacherv3/onboarding/route.ts'])assert.match(readFileSync(path,'utf8'),/verifiedV3GoogleEmail\(user\)/)
const completeOnboarding={enabled:true,blocked:false,newAccount:false,initialComplete:true,complete:true,initialDisplayName:'',missing:{displayName:false,username:false,birthDate:false,policies:false},versions:{terms:'test-terms',community:'test-community',privacy:'test-privacy'}}

async function journey({ intent, requestedRole, actualRole, reasonCode = 'OK', next, verifiedGoogle = false, verifiedEmail = false, status = 'active', anonymized = false, v3Enabled = false, v3State = completeOnboarding, v3Error = false }) {
  let role = actualRole
  let signedOut = 0
  let claims = 0
  let onboardingCalls = 0
  let v3Calls = 0
  const client = {
    auth: {
      exchangeCodeForSession: async () => ({ error: null }),
      getUser: async () => ({ data: { user: { id: 'fixture-user', email: 'learner@example.test', ...(verifiedGoogle ? { email_confirmed_at: '2026-12-01T00:00:00Z', identities: [{ provider: 'google', identity_data: { email: 'learner@example.test', email_verified: true } }] } : verifiedEmail ? { email_confirmed_at: '2026-12-01T00:00:00Z', identities: [{ provider: 'email' }] } : {}) } }, error: null }),
      signOut: async () => { signedOut++; return { error: null } },
    },
    rpc: async (name, args) => {
      if (name === 'get_my_auth_access_state') return { data: { role, account_status: status, is_anonymized: anonymized, reason_code: role ? 'OK' : reasonCode }, error: null }
      if (name === 'claim_my_initial_role') { claims++; role = args.p_role; return { data: role, error: null } }
      if (name === 'v3_onboarding_state') { v3Calls++; return {data:v3Error?null:v3State,error:v3Error?{message:'fixture unavailable'}:null} }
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
      '@/lib/onlineteacherv3/onboarding': onboardingModule(v3Enabled),
      '@/components/v3-onboarding/form-model': formModel,
    })[name] ?? (() => { throw Error('Unexpected import: ' + name) })(),
  })
  const url = new URL('https://vibeschool.co.ke/auth/callback')
  url.searchParams.set('code', 'fixture-code')
  url.searchParams.set('intent', intent)
  if (requestedRole) url.searchParams.set('role', requestedRole)
  if (next) url.searchParams.set('next', next)
  url.searchParams.set('flow', 'test-flow')
  const response = await exports.GET({ nextUrl: url })
  return { path: new URL(response.url).pathname + new URL(response.url).search, signedOut, claims, onboardingCalls, v3Calls }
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

// Enabled onboarding preserves the canonical invite and does not claim a school role.
const expectedOnboarding='/v3-onboarding?next='+encodeURIComponent(joinPath)
const v3Fixtures=[
  [completeOnboarding,joinPath],
  [{...completeOnboarding,complete:false,missing:{...completeOnboarding.missing,policies:true}},joinPath],
  [{...completeOnboarding,complete:false,missing:{...completeOnboarding.missing,birthDate:true}},expectedOnboarding],
  [{...completeOnboarding,newAccount:true,initialComplete:false,complete:false,missing:{...completeOnboarding.missing,username:true}},expectedOnboarding],
  [{enabled:true,blocked:true},expectedOnboarding],
  [{enabled:false},expectedOnboarding],
]
for(const [v3State,expected] of v3Fixtures){
  const result=await journey({intent:'signin',actualRole:null,next:joinPath,verifiedGoogle:true,v3Enabled:true,v3State})
  assert.equal(result.path,expected)
  assert.equal(result.claims,0)
  assert.equal(result.signedOut,0)
  assert.equal(result.v3Calls,1)
}
const v3Unavailable=await journey({intent:'signin',actualRole:null,next:joinPath,verifiedGoogle:true,v3Enabled:true,v3Error:true})
assert.equal(v3Unavailable.path,expectedOnboarding)
assert.equal(v3Unavailable.v3Calls,1)
const v3Off=await journey({intent:'signin',actualRole:null,next:joinPath,verifiedGoogle:true})
assert.equal(v3Off.path,joinPath)
assert.equal(v3Off.v3Calls,0)
const v3Unverified=await journey({intent:'signin',actualRole:'teacher',next:joinPath,verifiedEmail:true,v3Enabled:true})
assert.equal(v3Unverified.signedOut,1)
assert.equal(v3Unverified.v3Calls,0)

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
async function resolveV3Fixture({role=null,provider='google',confirmed=true,status='active',anonymized=false,authenticated=true,v3Enabled=false,v3State=completeOnboarding}={}){
  const accountModule={}
  runInNewContext(accountCode,{exports:accountModule,require:name=>{
    if(name==='server-only'||name==='@/lib/identity/server')return {}
    if(name==='@/lib/onlineteacherv3/onboarding')return onboardingModule(v3Enabled)
    throw new Error('Unexpected account resolver import '+name)
  }})
  const id='fixture-account'
  let provisioned=0
  const client={
    auth:{getUser:async()=>({data:{user:{id,email:'fixture@example.test',email_confirmed_at:confirmed?'2026-12-01T00:00:00Z':null,identities:[{provider,identity_data:{email:'fixture@example.test',email_verified:true}}]}},error:null})},
    rpc:async name=>{
      if(name==='get_my_auth_access_state')return {data:{authenticated,role,account_status:status,is_anonymized:anonymized,reason_code:role?'OK':'ROLE_UNCLAIMED'},error:null}
      if(name==='v3_onboarding_state')return {data:v3State,error:null}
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
  if(provider==='google'){
    assert.equal(account?.id,'fixture-account')
    assert.equal(account?.handle,'@fixture')
    assert.equal(provisioned,1)
  }else{
    assert.equal(account,null)
    assert.equal(provisioned,0)
  }
}
for(const fixture of [{confirmed:false},{status:'suspended'},{anonymized:true},{authenticated:false}]){
  const {account,provisioned}=await resolveV3Fixture(fixture)
  assert.equal(account,null)
  assert.equal(provisioned,0)
}
for(const v3State of [{enabled:true,blocked:true},{...completeOnboarding,newAccount:true,initialComplete:false,complete:false}]){
  const {account,provisioned}=await resolveV3Fixture({provider:'google',v3Enabled:true,v3State})
  assert.equal(account,null)
  assert.equal(provisioned,1)
}
const enrolled=await resolveV3Fixture({provider:'google',v3Enabled:true})
assert.equal(enrolled.account?.id,'fixture-account')
console.log('Universal V3 resolver positive and negative account fixtures passed.')

// Exercise the actual review handler with a fake support transport. No authority
// or age state changes are permitted on this path.
async function reviewFixture({ blocked=true, sameOrigin=true, expectedId='review-user', extra={}, provider='google', supportError=false }={}){
  const calls=[]
  const account={id:'review-user',email:'review@example.test',email_confirmed_at:'2026-12-01T00:00:00Z',identities:[{provider,identity_data:{email:'review@example.test',email_verified:true}}]}
  const client={auth:{getUser:async()=>({data:{user:account},error:null})},rpc:async(name,args)=>{
    calls.push({name,args})
    if(name==='v3_onboarding_state')return {data:blocked?{enabled:true,blocked:true}:completeOnboarding,error:null}
    if(name==='submit_contact_request')return supportError?{data:null,error:{code:'unavailable'}}:{data:'review-reference',error:null}
    throw new Error('Unexpected recovery RPC')
  }}
  const module=loadModule('app/api/onlineteacherv3/onboarding/route.ts',{
    'next/server':{NextResponse:{json:(body,opts)=>({body,status:opts.status})}},
    '@/lib/identity/server':{identityClient:async()=>client},
    '@/lib/identity/origin':{validSameOriginMutation:()=>sameOrigin},
    '@/components/v3-onboarding/form-model':formModel,
    '@/lib/identity/username':username,
    '@/lib/onlineteacherv3/onboarding':onboardingModule(true),
  })
  const response=await module.POST({headers:{get:()=> 'application/json'},text:async()=>JSON.stringify({action:'request-review',expectedId,...extra})})
  return {response,calls}
}
const review=await reviewFixture()
assert.equal(review.response.status,200)
assert.equal(review.response.body.caseId,'review-reference')
assert.equal(review.calls.length,2)
assert.equal(review.calls[1].name,'submit_contact_request')
assert.equal(review.calls[1].args.p_category,'account')
for(const [fixture,status] of [[{sameOrigin:false},403],[{expectedId:'other'},409],[{blocked:false},409],[{extra:{birthDate:'1990-01-01'}},400],[{provider:'email'},401]]){
  const result=await reviewFixture(fixture)
  assert.equal(result.response.status,status)
  assert.equal(result.calls.some(call=>call.name==='submit_contact_request'),false)
}
assert.equal((await reviewFixture({supportError:true})).response.status,503)
console.log('Restricted-account recovery request and rejection fixtures passed.')

// Live release configuration must match a published policy set.
await assert.rejects(onboardingModule(true,[]).readV3Onboarding({rpc:async()=>({data:completeOnboarding,error:null})}),/onboarding_policy_not_published/)
assert.equal((await onboardingModule(true).readV3Onboarding({rpc:async()=>({data:completeOnboarding,error:null})})).complete,true)
console.log('Policy publication fail-closed fixtures passed.')
