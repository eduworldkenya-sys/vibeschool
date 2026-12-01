import assert from 'node:assert/strict'
import fs from 'node:fs'
const migration=fs.readFileSync(new URL('../supabase/migrations/20261201220439_pro_intelligence_guard.sql',import.meta.url),'utf8')
const route=fs.readFileSync(new URL('../app/api/onlineteacherv3/intelligence/route.ts',import.meta.url),'utf8')
assert.match(route,/rank\(candidates,q,profile\)/)
assert.match(route,/mini_public_requests/)
assert.match(route,/global_discover_professional_profiles/)
assert.match(route,/X-Vibe-Account/)
assert.doesNotMatch(migration,/create table/i)
if(!process.env.PORTFOLIO_PGLITE_MODULE) throw Error('Set PORTFOLIO_PGLITE_MODULE to pinned PGlite module path')
const {PGlite}=await import(process.env.PORTFOLIO_PGLITE_MODULE)
const db=new PGlite()
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003'
try{
 await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; create table public.profiles(id uuid primary key,adult boolean,active boolean); create function public.mini_verified_adult(uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=$1 and adult and active)$$; create function public.mini_active_account(uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=$1 and active)$$; create table public.engine_calls(actor uuid,action text); create function public.vibe_online_intelligence_apply(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$begin insert into public.engine_calls values(auth.uid(),p_action); return jsonb_build_object('enabled',p_action<>'reset','interests','[]'::jsonb,'teachingFormat','mixed','learningLevel','any','language','','evidence','[]'::jsonb,'decisions','[]'::jsonb,'toolUsage','[]'::jsonb); end$$;")
 await db.query("insert into public.profiles values($1,true,true),($2,false,true),($3,true,false)",[A,B,C])
 await db.exec(migration)
 const role=async(name,id='')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+name)}
 const call=async(action,payload={})=>(await db.query("select public.pro_intelligence_apply($1,$2::jsonb) as v",[action,JSON.stringify(payload)])).rows[0].v
 await role('authenticated',B);let r=await call('get');assert.equal(r.eligible,false);assert.equal(r.profile.enabled,false)
 await assert.rejects(call('preferences',{enabled:true}),/Verified adult/)
 await assert.rejects(call('signal',{kind:'search',topics:['math']}),/Verified adult/)
 await assert.rejects(db.query("select public.vibe_online_intelligence_apply('signal','{}'::jsonb)"),/Verified adult/)
 await assert.rejects(db.query("select public.vibe_online_intelligence_apply_core('signal','{}'::jsonb)"))
 await db.exec('reset role');assert.equal((await db.query('select * from public.engine_calls')).rows.length,0)
 await role('authenticated',A);r=await call('signal',{kind:'useful',topics:['math']});assert.equal(r.eligible,true)
 await db.exec('reset role');assert.equal((await db.query('select * from public.engine_calls')).rows[0].actor,A)
 await db.query('update public.profiles set adult=false where id=$1',[A])
 await role('authenticated',A);r=await call('get');assert.equal(r.profile.enabled,false);await assert.rejects(call('signal'))
 r=await call('reset');assert.equal(r.profile.enabled,false)
 await role('authenticated',C);await assert.rejects(call('get'),/Active account/)
 await role('anon');await assert.rejects(call('get'))
 console.log('VibeIntelligence Pro eligibility and canonical delegation fixture tests passed.')
}finally{await db.close()}
