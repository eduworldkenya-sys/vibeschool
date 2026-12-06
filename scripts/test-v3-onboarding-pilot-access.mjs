import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {confirmClassroomAdultAge} from '../lib/live/admission-error.mjs'
import {normalizeJoinDestination, classroomJoinHref, resolveRoomQuery} from '../lib/live/v3-join-route.mjs'
const {PGlite}=await import(pathToFileURL(process.env.LIVE_TEST_ENGINE||'/tmp/live-test/node_modules/@electric-sql/pglite/dist/index.js').href)
const {transformSync}=createRequire(import.meta.url)('/tmp/live-test/node_modules/esbuild')
const db=new PGlite()
const read=n=>readFileSync('supabase/migrations/'+n,'utf8')
const age=read('20261203164701_v3_adult_learning_admission.sql'), onboarding=read('20261203173028_v3_canonical_onboarding.sql'), legacy=read('20261204010406_v3_adult_learning_admission_legacy_identity.sql'), repair=read('20261205181140_v3_pilot_legacy_default_access.sql')
const extract=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>=0&&j>i,a);return s.slice(i,j+b.length)}
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0')
let checks=0
try{
 await db.exec("create schema auth;create schema private;create schema vibe_live;create role anon;create role authenticated;"+
 "create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz);"+
 "create table auth.identities(user_id uuid,provider text,identity_data jsonb);"+
 "create table public.profiles(id uuid primary key,account_status text,is_anonymized boolean,date_of_birth date);"+
 "create table public.vs_identities(id uuid primary key,auth_user_id uuid,kind text,live_adult_confirmed_at timestamptz,username text);"+
 "create table public.students(id uuid default gen_random_uuid(),profile_id uuid,deleted_at timestamptz,date_of_birth date);"+
 "create table public.independent_learner_identities(user_id uuid,age_band text,account_state text,learner_email_verified_at timestamptz,guardian_consent_request_id uuid,grade_label text,created_at timestamptz,updated_at timestamptz);"+
 "create table public.learner_guardian_consent_requests(learner_user_id uuid);create table public.vs_managed_learners(learner_identity_id uuid);"+
 "create table private.v3_onboarding_receipts(user_id uuid primary key,underage_declared_at timestamptz,profile_completed_at timestamptz,birth_date_checked_at timestamptz);"+
 "create table private.v3_onboarding_policy_events(user_id uuid);create table private.v3_onboarding_release(singleton boolean,activated_at timestamptz);insert into private.v3_onboarding_release values(true,null);"+
 "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;"+
 "create function public.get_my_auth_access_state() returns jsonb language sql stable as $$select jsonb_build_object('account_status',account_status,'is_anonymized',coalesce(is_anonymized,false)) from public.profiles where id=auth.uid()$$;"+
 "create function public.vs_ensure_my_person_identity() returns jsonb language sql as $$select jsonb_build_object('identity_id',id) from public.vs_identities where auth_user_id=auth.uid() and kind='person'$$;")
 await db.exec(extract(age,'create function vibe_live.adult_learning_status','$$;'))
 await db.exec(extract(age,'create or replace function vibe_live.eligible_person','$$;'))
 await db.exec(extract(age,'create function vibe_live.adult_open_participant','$$;'))
 await db.exec(extract(onboarding,'do $repair$','$repair$;'))
 await db.exec(extract(onboarding,'create function private.v3_record_learning_age_confirmation','$$;'))
 await db.exec(extract(onboarding,'create or replace function public.vibe_live_learning_age','$$;'))
 await db.exec(extract(onboarding,'create function private.v3_onboarding_caller','$$;'))
 await db.exec(legacy)
 await db.exec("revoke all on function vibe_live.adult_learning_status(uuid) from public,anon,authenticated;revoke all on function public.vibe_live_learning_age(boolean) from public,anon,authenticated;grant execute on function public.vibe_live_learning_age(boolean) to authenticated;")
 const seed=async(n,{dob=null,provider='google',verified=true,active=true,anonymized=false,attested=false,row='restricted',band='unconfirmed',touched=false,grade=null,guardian=false,school=false,deletedSchool=false,minorReceipt=false,managed=false,guardianHistory=false,emailMismatch=false,missingEmailReceipt=false}={})=>{
  const u=id(n),person=id(n+100),email='account'+n+'@example.test'
  await db.query("insert into auth.users values($1,$2,timestamptz '2026-11-30 00:00:00+00',timestamptz '2026-11-30 00:00:00+00')",[u,email])
  await db.query("insert into auth.identities values($1,$2,jsonb_build_object('email',$3::text,'email_verified',$4::boolean))",[u,provider,emailMismatch?'other@example.test':email,verified])
  await db.query("insert into public.profiles values($1,$2,$3,$4::date)",[u,active?'active':'suspended',anonymized,dob])
  await db.query("insert into public.vs_identities values($1,$2,'person',case when $3::boolean then now() end,'pilot'||$4::text)",[person,u,attested,n])
  if(row!==null)await db.query("insert into public.independent_learner_identities values($1,$2,$3,case when $4::boolean then null else timestamptz '2026-11-30 00:00:00+00' end,$5,$6,timestamptz '2026-11-30 00:00:00+00',case when $7::boolean then timestamptz '2026-12-01 00:00:00+00' else timestamptz '2026-11-30 00:00:00+00' end)",[u,band,row,missingEmailReceipt,guardian?id(900):null,grade,touched])
  if(school||deletedSchool)await db.query("insert into public.students(profile_id,deleted_at) values($1,case when $2::boolean then now() end)",[u,deletedSchool])
  if(minorReceipt)await db.query("insert into private.v3_onboarding_receipts(user_id,underage_declared_at) values($1,now())",[u])
  if(managed)await db.query("insert into public.vs_managed_learners values($1)",[person])
  if(guardianHistory)await db.query("insert into public.learner_guardian_consent_requests values($1)",[u])
  return {u,person}
 }
 const status=async u=>(await db.query('select vibe_live.adult_learning_status($1) as state',[u])).rows[0].state
 const expect=async (u,s)=>{assert.equal(await status(u),s,u);checks++}
 const normal=await seed(1,{row:null}), untouched=await seed(2), adult=await seed(3,{dob:'1980-01-01'}), confirmed=await seed(4,{attested:true})
 const cases=[[5,{touched:true}],[6,{grade:'Grade 4'}],[7,{guardian:true}],[8,{school:true}],[9,{deletedSchool:true}],[10,{row:'guardian_review'}],[11,{row:'suspended'}],[12,{band:'under_18',attested:true}],[13,{dob:'2020-01-01',attested:true}],[14,{minorReceipt:true,attested:true}],[15,{active:false,attested:true}],[16,{anonymized:true,attested:true}],[17,{band:'adult',row:'restricted',attested:true}],[18,{provider:'email'}],[19,{verified:false}],[20,{emailMismatch:true}],[21,{missingEmailReceipt:true}],[22,{managed:true}],[23,{guardianHistory:true}]]
 const blocked=[];for(const [n,o] of cases)blocked.push(await seed(n,o))
 await expect(untouched.u,'blocked');await expect(normal.u,'confirm');await expect(adult.u,'blocked')
 const before=(await db.query('select * from public.independent_learner_identities order by user_id')).rows
 await db.exec(repair)
 await expect(normal.u,'confirm');await expect(untouched.u,'confirm');await expect(adult.u,'eligible');await expect(confirmed.u,'eligible')
 for(const {u} of blocked)await expect(u,'blocked')
 assert.deepEqual((await db.query('select * from public.independent_learner_identities order by user_id')).rows,before);checks++
 const caller=async (u,confirm)=>{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[u||'']);return (await db.query('select public.vibe_live_learning_age($1) as state',[confirm])).rows[0].state}
 assert.equal(await caller(untouched.u,false),'confirm');checks++
 assert.equal((await db.query('select live_adult_confirmed_at from public.vs_identities where id=$1',[untouched.person])).rows[0].live_adult_confirmed_at,null);checks++
 assert.equal(await caller(untouched.u,true),'eligible');checks++
 assert.equal((await db.query('select vibe_live.eligible_person($1) as ok,vibe_live.adult_open_participant($1) as allowed',[untouched.person])).rows[0].ok,true);checks++
 assert.equal((await db.query('select vibe_live.adult_open_participant($1) as allowed',[untouched.person])).rows[0].allowed,true);checks++
 for(const {u,person} of blocked){assert.equal(await caller(u,true),'blocked');assert.equal((await db.query('select vibe_live.eligible_person($1) as ok',[person])).rows[0].ok,false);checks+=2}
 await assert.rejects(caller(null,true),/live_not_authorized/);checks++
 await db.exec("update private.v3_onboarding_release set activated_at=now()")
 assert.equal(await caller(normal.u,true),'confirm');checks++
 assert.equal((await db.query("select has_function_privilege('anon','public.vibe_live_learning_age(boolean)','execute') as anon,has_function_privilege('authenticated','vibe_live.adult_learning_status(uuid)','execute') as internal")).rows[0].anon,false);checks++
 assert.equal((await db.query("select has_function_privilege('authenticated','vibe_live.adult_learning_status(uuid)','execute') as internal")).rows[0].internal,false);checks++
 assert.deepEqual((await db.query('select * from public.independent_learner_identities order by user_id')).rows,before);checks++
 console.log('PASS: '+checks+' actual disposable SQL/default-provenance, attestation, genuine restriction and privilege checks')
}finally{await db.close()}

// Exercise actual server page code with controlled auth/RPC dependencies.
// No simulated production account, no network or database writes.
const room=id(700),dest=classroomJoinHref(room),pilot='/v3-onboarding?next='+encodeURIComponent(dest)+'&pilot=1'
const sentinel=url=>{throw Object.assign(new Error('redirect'),{url})}
let enabled=false,state='confirm',user={id:id(1)},account={id:id(1)},calls=[],rpcError=false,forceConfirm=null,admissionError=null
const client={auth:{getUser:async()=>({data:{user},error:null})},rpc:async(name,payload)=>{calls.push([name,payload]);if(name==='vs_ensure_my_person_identity')return {data:{identity_id:id(101)}};if(name==='vibe_live_learning_age')return {data:payload.p_confirm?(forceConfirm??'eligible'):state,error:rpcError?{message:'error'}:null};if(name==='vibe_live_command'){assert.equal(payload.p_action,'wait_status');assert.equal(payload.p_session_id,room);return admissionError?{data:null,error:admissionError}:{data:{phase:'waiting'}}};throw Error(name)}}
const element=(type,props)=>({type,props:props||{}})
const modules={'react/jsx-runtime':{jsx:element,jsxs:element,Fragment:'fragment'},'next/navigation':{redirect:sentinel},'next/link':{default:'Link'},'@/lib/identity/server':{identityClient:async()=>client},'@/lib/onlineteacherv3/onboarding':{v3OnboardingEnabled:()=>enabled,onboardingDestination:x=>normalizeJoinDestination(x)||'/',onboardingPath:x=>'/v3-onboarding?next='+encodeURIComponent(x),readV3Onboarding:async()=>({enabled:true,blocked:false,complete:false,newAccount:true,initialComplete:false,missing:{birthDate:true}}),onboardingPolicies:()=>({})},'@/app/onlineteacherv3/account':{readV3Account:async()=>account},'@/lib/live/v3-join-route.mjs':{normalizeJoinDestination,classroomJoinHref,resolveRoomQuery},'@/lib/live/admission-error.mjs':{confirmClassroomAdultAge,classroomAdmissionError:()=>({message:'denied'})},'@/components/v3-onboarding/form-model':{requiresClassroomOnboarding:()=>enabled},'./OnboardingClient':{default:'OnboardingClient'},'@/app/onlineteacherv3/join/AgeConfirmationForm':{default:'AgeConfirmationForm'},'./JoinPanel':{default:'JoinPanel'},'@/components/live-classroom/LiveClassroom':{NativeInvitedClassroom:'NativeInvitedClassroom'}}
function load(path){const {code}=transformSync(readFileSync(path,'utf8'),{loader:'tsx',format:'cjs',jsx:'automatic'}),m={exports:{}};new Function('require','module','exports',code)(name=>{assert.ok(name in modules,'Unexpected dependency '+name);return {...modules[name],__esModule:true}},m,m.exports);return m.exports.default}
const accountPage=load('app/v3-onboarding/page.tsx'),joinPage=load('app/onlineteacherv3/join/page.tsx')
const run=()=>accountPage({searchParams:Promise.resolve({pilot:'1',next:dest})})
const redirected=(p,url)=>assert.rejects(p,e=>e.url===url)
const find=(node,type)=>{if(!node||typeof node!=='object')return null;if(node.type===type)return node;for(const child of [node.props?.children].flat(Infinity)){const x=find(child,type);if(x)return x}return null}
process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED='true'
calls=[]
assert.equal((await joinPage({searchParams:Promise.resolve({room})})).type,'NativeInvitedClassroom')
assert.ok(calls.some(([name])=>name==='vibe_live_command'))
assert.ok(calls.every(([name])=>name!=='vibe_live_learning_age'),'Ordinary invited entry must not call adult attestation')
for(const denied of [{message:'live_not_authorized',code:'42501'},{message:'live_session_closed'},{message:'network error'}]){
 admissionError=denied
 assert.equal((await joinPage({searchParams:Promise.resolve({room})})).type,'JoinPanel')
}
admissionError=null
const ui=await run(),form=find(ui,'AgeConfirmationForm');assert.ok(form)
assert.ok(calls.every(([n,p])=>n!=='vibe_live_learning_age'||p.p_confirm===false),'Rendering must not attest')
let data=new FormData();assert.match(await form.props.confirmAge(data),/Confirm/)
data.set('adult','yes');user={id:id(2)};assert.match(await form.props.confirmAge(data),/changed/)
user={id:id(1)};forceConfirm='blocked';assert.match(await form.props.confirmAge(data),/not eligible/)
forceConfirm=null;await redirected(form.props.confirmAge(data),dest)
state='eligible';await redirected(run(),dest)
const native=await joinPage({searchParams:Promise.resolve({room})});assert.equal(native.type,'NativeInvitedClassroom');assert.equal(native.props.expectedId,user.id)
state='blocked';assert.equal(find(await run(),'AgeConfirmationForm'),null)
admissionError={message:'live_not_authorized',code:'42501'};assert.equal((await joinPage({searchParams:Promise.resolve({room})})).type,'JoinPanel');admissionError=null
state='unexpected';assert.equal(find(await run(),'AgeConfirmationForm'),null)
state='confirm';rpcError=true;assert.equal(find(await run(),'AgeConfirmationForm'),null);rpcError=false
account=null;assert.equal(find(await run(),'AgeConfirmationForm'),null);assert.equal((await joinPage({searchParams:Promise.resolve({room})})).type,'JoinPanel');account={id:id(2)};assert.equal((await joinPage({searchParams:Promise.resolve({room})})).type,'JoinPanel');account={id:id(1)}
user=null;await redirected(run(),dest);calls=[];assert.equal((await joinPage({searchParams:Promise.resolve({room})})).type,'JoinPanel');assert.equal(calls.length,0);user={id:id(1)}
enabled=true;assert.equal(find(await run(),'AgeConfirmationForm'),null);await redirected(joinPage({searchParams:Promise.resolve({room})}),'/v3-onboarding?next='+encodeURIComponent(dest))
console.log('PASS: actual account/join server-route decisions, invitation continuation, wrong account, failed confirmation, no silent attestation, formal onboarding preservation')
