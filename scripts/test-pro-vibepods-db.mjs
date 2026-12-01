import assert from 'node:assert/strict'
import fs from 'node:fs'
const migration=fs.readFileSync(new URL('../supabase/migrations/20261201220436_pro_vibepods.sql',import.meta.url),'utf8')
if(!process.env.PORTFOLIO_PGLITE_MODULE) throw Error('Set PORTFOLIO_PGLITE_MODULE to pinned PGlite module path')
const {PGlite}=await import(process.env.PORTFOLIO_PGLITE_MODULE)
const db=new PGlite()
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003',M='00000000-0000-4000-8000-000000000004'
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; create table public.profiles(id uuid primary key,adult boolean); create function public.mini_verified_adult(uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=$1 and adult)$$; create function public.mini_creator_public(uuid) returns boolean language sql stable as $$select public.mini_verified_adult($1)$$; create table public.mini_lessons(id uuid primary key,creator_id uuid,status text,audio_path text,title text);")
 await db.query("insert into public.profiles values($1,true),($2,true),($3,false)",[A,B,C])
 await db.query("insert into public.mini_lessons values($1,$2,'pending','owned/audio','Audio episode')",[M,B])
 await db.exec(migration)
 const role=async(name,id='')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+name)}
 const call=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0]
 await role('authenticated',C);await assert.rejects(call("select public.pro_create_pod_series('Test','No')"))
 await role('authenticated',A)
 const s=await call("select public.pro_create_pod_series('Math Pod','Audio learning')")
 await assert.rejects(call("select public.pro_create_pod_episode($1,$2)",[s,M]))
 await call("select public.pro_invite_pod_contributor($1,$2,'guest')",[s,B])
 await role('authenticated',B)
 await assert.rejects(call("select public.pro_create_pod_episode($1,$2)",[s,M]))
 await call("select public.pro_accept_pod_invite($1,true)",[s])
 const e=await call("select public.pro_create_pod_episode($1,$2)",[s,M])
 await assert.rejects(call("select public.pro_publish_pod_episode($1,true)",[e]))
 await role('authenticated',A);await assert.rejects(call("select public.pro_publish_pod_episode($1,true)",[e]))
 await db.exec('reset role');await db.query("update public.mini_lessons set status='approved' where id=$1",[M])
 await role('authenticated',A);await call("select public.pro_publish_pod_episode($1,true)",[e])
 const poll=await call("select public.pro_create_pod_poll($1,'Useful episode?',array['Yes','No'])",[e])
 await role('authenticated',B)
 const rows=(await db.query("select * from public.pro_list_pod_episodes()")).rows
 assert.equal(rows.length,1);assert.equal(rows[0].audio_mini_id,M);assert.ok(!('audio_path' in rows[0]))
 await call("select public.pro_follow_pod($1,true)",[s]);await call("select public.pro_vote_pod_poll($1,1::smallint)",[poll]);await call("select public.pro_vote_pod_poll($1,2::smallint)",[poll])
 assert.equal((await db.query("select * from public.pro_pod_votes")).rows.length,1)
 await call("select public.pro_react_pod_episode($1,'useful')",[e])
 await role('authenticated',A);await call("select public.pro_close_pod_poll($1)",[poll]);assert.equal((await db.query('select * from public.pro_pod_votes')).rows.length,0)
 assert.equal(Number((await db.query("select * from public.pro_pod_poll_results($1)",[poll])).rows[1].votes),1)
 await role('authenticated',B);await assert.rejects(call("select public.pro_vote_pod_poll($1,1::smallint)",[poll]))
 await db.exec('reset role');await db.query("update public.mini_lessons set status='hidden' where id=$1",[M])
 await role('authenticated',B);assert.equal((await db.query("select * from public.pro_list_pod_episodes()")).rows.length,0)
 await assert.rejects(call("select public.pro_react_pod_episode($1,'useful')",[e]))
 await role('authenticated',C);assert.equal((await db.query("select * from public.pro_list_pod_episodes()")).rows.length,0)
 await role('anon');await assert.rejects(db.query("select * from public.pro_pod_episodes"))
 console.log('VibePods isolated PostgreSQL roles, canonical audio visibility, polls and reactions passed.')
}finally{await db.close()}
