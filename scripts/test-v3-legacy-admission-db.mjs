import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const {PGlite}=await import(pathToFileURL(process.env.LIVE_TEST_ENGINE||'/tmp/live-test/node_modules/@electric-sql/pglite/dist/index.js').href)
const db=new PGlite()
const read=name=>readFileSync('supabase/migrations/'+name,'utf8')
const age=read('20261203164701_v3_adult_learning_admission.sql')
const onboarding=read('20261203173028_v3_canonical_onboarding.sql')
const repair=read('20261204010406_v3_adult_learning_admission_legacy_identity.sql')
const extract=(text,start,end)=>{const i=text.indexOf(start),j=text.indexOf(end,i);assert.ok(i>=0&&j>i);return text.slice(i,j+end.length)}
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0')
let checks=0
try{
 await db.exec(`create schema auth;create schema private;create schema vibe_live;
 create role anon;create role authenticated;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz);
 create table auth.identities(user_id uuid,provider text,identity_data jsonb);
 create table public.profiles(id uuid primary key,account_status text,is_anonymized boolean,date_of_birth date);
 create table public.vs_identities(id uuid primary key,auth_user_id uuid,kind text,live_adult_confirmed_at timestamptz);
 create table public.students(profile_id uuid,deleted_at timestamptz,date_of_birth date);
 create table public.independent_learner_identities(user_id uuid,age_band text,account_state text);
 create table private.v3_onboarding_receipts(user_id uuid primary key,underage_declared_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function public.get_my_auth_access_state() returns jsonb language sql stable as $$select jsonb_build_object('account_status',account_status,'is_anonymized',coalesce(is_anonymized,false)) from public.profiles where id=auth.uid()$$;
 create function public.vs_ensure_my_person_identity() returns jsonb language sql as $$select jsonb_build_object('identity_id',id) from public.vs_identities where auth_user_id=auth.uid() and kind='person'$$;`)
 await db.exec(extract(age,'create function vibe_live.adult_learning_status','$$;'))
 await db.exec(extract(onboarding,'do $repair$','$repair$;'))
 await db.exec(extract(onboarding,'create function private.v3_onboarding_caller','$$;'))
 const seed=async(n,{provider='email',confirmed=true,legacy=true,dob='1980-01-01',active=true,match=true,identity=true,person=true,attested=false,anonymized=false}={})=>{
  const u=id(n),email='account'+n+'@example.test'
  await db.query("insert into auth.users values($1,$2,case when $3::boolean then now() end,case when $4::boolean then timestamptz '2026-12-03 23:59:59+00' else timestamptz '2026-12-04 00:00:00+00' end)",[u,email,confirmed,legacy])
  if(identity)await db.query("insert into auth.identities values($1,$2,jsonb_build_object('email',$3::text,'email_verified',true))",[u,provider,match?email:'different@example.test'])
  await db.query("insert into public.profiles values($1,$2,$3,$4::date)",[u,active?'active':'suspended',anonymized,dob])
  if(person)await db.query("insert into public.vs_identities values($1,$2,'person',case when $3::boolean then now() end)",[id(n+100),u,attested])
  return u
 }
 const status=async u=>(await db.query('select vibe_live.adult_learning_status($1) as s',[u])).rows[0].s
 const onboardingCaller=async u=>{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[u||'']);return (await db.query('select private.v3_onboarding_caller() as u')).rows[0].u}
 const legacy=await seed(1)
 const google=await seed(2,{provider:'google',legacy:false})
 const newEmail=await seed(3,{legacy:false})
 const unconfirmed=await seed(4,{confirmed:false})
 const mismatch=await seed(5,{match:false})
 const noIdentity=await seed(6,{identity:false})
 const noPerson=await seed(7,{person:false})
 const suspended=await seed(8,{active:false})
 const unknownAge=await seed(9,{dob:null})
 const underage=await seed(10,{dob:'2020-01-01',attested:true})
 const studentMinor=await seed(11,{attested:true})
 const restricted=await seed(12,{attested:true})
 const declaredMinor=await seed(13,{attested:true})
 const anonymized=await seed(14,{anonymized:true})
 const attested=await seed(15,{dob:null,attested:true})
 await db.query("insert into public.students values($1,null,date '2020-01-01')",[studentMinor])
 await db.query("insert into public.independent_learner_identities values($1,'adult','restricted')",[restricted])
 await db.query("insert into private.v3_onboarding_receipts values($1,now())",[declaredMinor])
 assert.equal(await status(legacy),'blocked','demonstrate production defect before repair');checks++
 assert.equal(await status(google),'eligible');checks++
 await assert.rejects(onboardingCaller(legacy),/Account unavailable/);checks++
 await db.exec(repair)
 for(const [u,expected] of [[legacy,'eligible'],[google,'eligible'],[newEmail,'blocked'],[unconfirmed,'blocked'],[mismatch,'blocked'],[noIdentity,'blocked'],[noPerson,'blocked'],[suspended,'blocked'],[unknownAge,'confirm'],[underage,'blocked'],[studentMinor,'blocked'],[restricted,'blocked'],[declaredMinor,'blocked'],[anonymized,'blocked'],[attested,'eligible']]){
  assert.equal(await status(u),expected,u);checks++
 }
 assert.equal(await onboardingCaller(legacy),legacy);checks++
 assert.equal(await onboardingCaller(google),google);checks++
 for(const u of [newEmail,unconfirmed,mismatch,noIdentity,suspended,anonymized,null]){
  await assert.rejects(onboardingCaller(u),/Account unavailable|Sign in required/);checks++
 }
 // Onboarding caller is identity-only: the canonical age authority still blocks minors.
 assert.equal(await onboardingCaller(declaredMinor),declaredMinor);checks++
 assert.equal(await status(declaredMinor),'blocked');checks++
 for(const role of ['anon','authenticated']){
  assert.equal((await db.query("select has_function_privilege($1,'private.v3_legacy_email_account(uuid)','EXECUTE') as allowed",[role])).rows[0].allowed,false);checks++
 }
 console.log('PASS '+checks+' focused SQL checks: legacy repair, unchanged Google access, age and identity negatives, private ACL')
}finally{await db.close()}
