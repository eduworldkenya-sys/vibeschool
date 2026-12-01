import assert from 'node:assert/strict'
import fs from 'node:fs'
const migration=fs.readFileSync(new URL('../supabase/migrations/20261201220434_pro_vibeads.sql',import.meta.url),'utf8')
if(!process.env.PORTFOLIO_PGLITE_MODULE) throw Error('Set PORTFOLIO_PGLITE_MODULE to pinned PGlite module path')
const {PGlite}=await import(process.env.PORTFOLIO_PGLITE_MODULE)
const db=new PGlite()
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003',P='00000000-0000-4000-8000-000000000004'
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; create table public.profiles(id uuid primary key,adult boolean); create function public.mini_verified_adult(uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=$1 and adult)$$; create function public.mini_active_account(uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=$1)$$; create table public.hq_human_members(profile_id uuid,role text,status text,revoked_at timestamptz,suspended_at timestamptz,access_expires_at timestamptz); create table public.vibe_publications(id uuid primary key,author_id uuid,status text); create function public.post_secondary_publication_visible(uuid) returns boolean language sql stable as $$select true$$;")
 await db.query("insert into public.profiles values($1,true),($2,true),($3,false)",[A,B,C])
 await db.query("insert into public.hq_human_members values($1,'founder','active',null,null,null)",[B])
 await db.query("insert into public.vibe_publications values($1,$2,'published')",[P,A])
 await db.exec(migration)
 const role=async(name,id='')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+name)}
 const call=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0]
 await role('authenticated',C);await assert.rejects(call("select public.pro_save_ad_campaign(null,'Name','Message',array['education'],null)"))
 await role('authenticated',A)
 await assert.rejects(call("select public.pro_save_ad_campaign(null,'Name','Message',array['minor'],null)"))
 const id=await call("select public.pro_save_ad_campaign(null,'Name','Message',array['education'],$1)",[P])
 await assert.rejects(db.query("update public.pro_ad_campaigns set state='approved'"))
 await call("select public.pro_transition_ad_campaign($1,'submit')",[id])
 await assert.rejects(call("select public.pro_save_ad_campaign($1,'Edit','Message',array['education'],null)",[id]))
 await assert.rejects(call("select public.pro_review_ad_campaign($1,'approved','OK')",[id]))
 await role('authenticated',B)
 assert.equal((await db.query('select * from public.pro_ad_campaigns')).rows.length,0)
 assert.equal((await db.query('select * from public.pro_ad_review_queue()')).rows.length,1)
 await call("select public.pro_review_ad_campaign($1,'approved','Reviewed')",[id])
 await assert.rejects(call("select public.pro_review_ad_campaign($1,'rejected','Again')",[id]))
 await role('authenticated',A);assert.equal((await db.query('select * from public.pro_ad_campaign_analytics()')).rows[0].state,'approved')
 await call("select public.pro_transition_ad_campaign($1,'withdraw')",[id]);await call("select public.pro_transition_ad_campaign($1,'revise')",[id])
 assert.equal((await db.query('select * from public.pro_ad_campaigns')).rows[0].state,'draft')
 await role('anon');await assert.rejects(db.query('select * from public.pro_ad_campaigns'))
 console.log('VibeAds isolated PostgreSQL lifecycle, ownership and review tests passed; delivery disabled.')
}finally{await db.close()}
