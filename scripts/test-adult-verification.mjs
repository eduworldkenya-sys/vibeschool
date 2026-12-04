import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {Script,createContext,runInContext} from 'node:vm'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {bindV3CommunitiesShell} from '../lib/onlineteacherv3/communities-shell-source.ts'
import {bindV3SchedulingShell} from '../lib/onlineteacherv3/scheduling-shell-source.ts'
import {bindV3DiscoveryShell} from '../lib/onlineteacherv3/discovery-shell-source.ts'
import {bindV3AdultVerificationShell} from '../lib/onlineteacherv3/adult-verification-shell-source.ts'
import {bindV3PersonalShell} from '../lib/onlineteacherv3/personal-shell-source.ts'
const {PGlite}=await import(pathToFileURL(process.env.LIVE_TEST_ENGINE||'/tmp/live-test/node_modules/@electric-sql/pglite/dist/index.js').href)
const db=new PGlite()
const read=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003',d='10000000-0000-4000-8000-000000000004',e='10000000-0000-4000-8000-000000000005',f='10000000-0000-4000-8000-000000000006'
async function call(role,who,sql,params=[]){
 await db.exec('set role '+role)
 try{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who||'']);return (await db.query(sql,params)).rows[0]?.out}finally{await db.exec('reset role')}
}
const self=(who,action='status',attested=false,role='authenticated')=>call(role,who,'select public.adult_verification_self($1,$2) as out',[action,attested])
const queue=(who,status='pending',role='service_role')=>call(role,null,'select public.adult_verification_queue($1,$2,0) as out',[who,status])
const decide=(actor,target,action='approve',dob='1980-01-01',ref='HQ-example-case-1234',reason=null,confirm=true,role='service_role')=>call(role,null,'select public.adult_verification_decide($1,$2,$3,$4,$5,$6,$7) as out',[actor,target,action,dob,ref,reason,confirm])
const verified=who=>db.query('select public.mini_verified_adult($1) as out',[who]).then(r=>r.rows[0].out)
try{
 await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create schema private; grant usage on schema auth to anon,authenticated,service_role; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; create table auth.users(id uuid primary key); create table auth.identities(user_id uuid,provider text,identity_data jsonb); create table public.profiles(id uuid primary key,full_name text,account_status text default 'active',is_anonymized boolean default false); create table public.vs_identities(auth_user_id uuid,kind text,username text); create table public.global_public_profiles(profile_id uuid,is_public boolean); create table public.hq_human_members(profile_id uuid primary key,role text,status text,permissions text[],access_expires_at timestamptz,revoked_at timestamptz,suspended_at timestamptz); create table public.hq_human_audit_log(actor_id uuid,target_id uuid,action text,before_state jsonb,after_state jsonb,source text,request_id uuid);")
 const foundation=read('20261124044148_mini_lessons_foundation_v1.sql')
 await db.exec(foundation.slice(foundation.indexOf('create or replace function public.mini_active_account'),foundation.indexOf('create or replace function public.mini_creator_can_submit')))
 await db.exec(read('20261124044155_mini_lessons_verified_creator_clearance.sql'))
 const zone=read('20261201202239_vibezone_opportunities.sql')
 await db.exec(zone.slice(zone.indexOf('create or replace function private.vibezone_v3_account_active'),zone.indexOf('create or replace function public.vibezone_list_opportunities')))
 await db.exec(read('20261202085237_canonical_adult_verification_requests.sql'))
 for(const id of [a,b,c,d,e,f]){
  await db.query('insert into public.profiles(id,full_name) values($1,$2)',[id,'Synthetic account '+id.slice(-1)])
  await db.query("insert into auth.identities values($1,'google',jsonb_build_object('email_verified',true))",[id])
  if(id!==e)await db.query("insert into public.vs_identities values($1,'person',$2)",[id,'test'+id.slice(-1)])
  await db.query('insert into public.global_public_profiles values($1,true)',[id])
 }
 await db.query("insert into public.hq_human_members values($1,'founder','active',array[]::text[],null,null,null),($2,'reviewer','active',array['content.approve'],null,null,null),($3,'reviewer','active',array['content.approve'],now()-interval '1 day',null,null)",[b,c,f])
 assert.equal((await self(a)).status,'unverified')
 await assert.rejects(self(a,'request'),/confirmation required/)
 await assert.rejects(self(e,'request',true),/Active canonical V3 account required/)
 await assert.rejects(self(null,'status',false,'anon'),/permission denied/)
 assert.equal((await self(a,'request',true)).status,'pending')
 const first=await self(a);assert.equal((await self(a,'request',true)).requestedAt,first.requestedAt)
 assert.equal(await verified(a),false)
 assert.equal((await self(d)).status,'unverified')
 await assert.rejects(call('authenticated',a,'select * from public.adult_verification_requests'),/permission denied/)
 await assert.rejects(queue(a),/Reviewer authority required/)
 await assert.rejects(queue(f),/Reviewer authority required/)
 await assert.rejects(queue(b,'pending','authenticated'),/permission denied/)
 await assert.rejects(decide(b,a,'approve','1980-01-01','HQ-example-case-1234',null,true,'authenticated'),/permission denied/)
 assert.deepEqual((await queue(b)).map(x=>x.id),[a])
 assert.equal(Object.hasOwn((await queue(b))[0],'birthdate'),false)
 assert.equal(Object.hasOwn((await queue(b))[0],'reference'),false)
 await assert.rejects(decide(a,a),/Independent reviewer authority required/)
 await assert.rejects(decide(f,a),/Independent reviewer authority required/)
 await assert.rejects(decide(b,b),/Independent reviewer authority required/)
 await assert.rejects(decide(b,a,'approve','2020-01-01'),/Independent adult evidence required/)
 await assert.rejects(decide(b,a,'approve','1980-01-01','https://example.org/id'),/Independent adult evidence required/)
 await assert.rejects(decide(b,a,'approve','1980-01-01','HQ-example-case-1234',null,false),/Decision confirmation required/)
 assert.equal(await verified(a),false)
 assert.deepEqual(await decide(b,a),{verified:true,status:'verified'})
 assert.equal(await verified(a),true)
 assert.equal((await self(a)).status,'verified')
 assert.equal((await self(a)).verified,true)
 assert.equal(Object.hasOwn(await self(a),'verified_birthdate'),false)
 assert.equal((await queue(c,'verified'))[0].id,a)
 await assert.rejects(decide(b,a),/Pending request required/)
 assert.equal((await db.query('select public.mini_creator_can_submit($1) as out',[a])).rows[0].out,true)
 assert.equal((await db.query('select public.mini_adult_signal_allowed($1) as out',[a])).rows[0].out,true)
 assert.deepEqual(await decide(c,a,'revoke',null,null,'verification_invalid'),{verified:false,status:'revoked'})
 assert.equal(await verified(a),false)
 assert.equal((await self(a)).status,'revoked')
 assert.equal((await db.query('select public.mini_creator_can_submit($1) as out',[a])).rows[0].out,false)
 assert.equal((await db.query('select public.mini_adult_signal_allowed($1) as out',[a])).rows[0].out,false)
 await assert.rejects(self(a,'request',true),/24 hours/)
 assert.equal((await self(d,'request',true)).status,'pending')
 assert.deepEqual(await decide(c,d,'reject',null,null,'insufficient_evidence'),{verified:false,status:'rejected'})
 assert.equal((await self(d)).reason,'insufficient_evidence')
 await assert.rejects(self(d,'request',true),/24 hours/)
 await db.query("update public.adult_verification_requests set decided_at=now()-interval '25 hours' where profile_id=$1",[d])
 assert.equal((await self(d,'request',true)).status,'pending')
 assert.equal((await self(d,'withdraw')).status,'withdrawn')
 await assert.rejects(decide(c,d),/Pending request required/)
 assert.equal((await self(c,'request',true)).status,'pending')
 assert.equal((await queue(c)).some(x=>x.id===c),false)
 await assert.rejects(decide(c,c),/Independent reviewer authority required/)
 assert.equal((await db.query("select count(*)::int n from public.hq_human_audit_log where action in ('mini.creator.adult_verified','mini.creator.adult_revoked','adult_verification.rejected')")).rows[0].n,3)
 console.log('PASS canonical requests, independent HQ approval/rejection/revocation, role isolation, evidence and age validation, cooldown, idempotency and canonical dependent gates')
}finally{await db.close()}

const html=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const result=bindV3AdultVerificationShell(bindV3PersonalShell(bindV3DiscoveryShell(bindV3SchedulingShell(bindV3CommunitiesShell(bindV3CreatorShell(html))))))
const scripts=h=>[...h.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>m[1])
assert.equal(scripts(html).length,scripts(result).length)
for(const script of scripts(result))new Script(script)
assert.equal(html.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi,''),result.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi,''))
assert.doesNotMatch(result,/Adult account verification|\/onlineteacherv3\/adult-verification/)
assert.match(result,/B\('Sign out','logout','logout','danger'\)/)
const anchor="applyTheme();if(restoreSignInReturn())return;go('home');"
const original='function settings(){return "<div>Existing settings</div>"};'
const ctx=createContext({user:{id:'test-account'},B:(label,icon,action,kind)=>'<button data-do="'+action+'" class="'+kind+'">'+label+'</button>'})
const bound=bindV3AdultVerificationShell(original+anchor).replace(anchor,'')
runInContext(bound,ctx)
assert.match(runInContext('settings()',ctx),/Existing settings.*data-do="logout".*Sign out/)
assert.doesNotMatch(runInContext('settings()',ctx),/Adult account verification|adult-verification/)
for(const base of ['Loading preferences','Preferences unavailable']){const branch=bindV3AdultVerificationShell('function settings(){return '+JSON.stringify('<div>'+base+'</div>')+'};'+anchor).replace(anchor,'');const branchCtx=createContext({user:{id:'test-account'},B:ctx.B});runInContext(branch,branchCtx);assert.match(runInContext('settings()',branchCtx),/data-do="logout"/)}
ctx.user=null
assert.equal(runInContext('settings()',ctx),'<div>Existing settings</div>')
assert.throws(()=>bindV3AdultVerificationShell('no anchor'),/anchor/)
const retired=readFileSync('app/onlineteacherv3/adult-verification/page.tsx','utf8')
assert.match(retired,/redirect\('\/onlineteacherv3'\)/)
assert.doesNotMatch(retired,/use client|<form|<button|Request verification|\/api\/onlineteacherv3\/adult-verification/)
console.log('PASS public verification screen retired, canonical logout retained, approved HTML preserved')
