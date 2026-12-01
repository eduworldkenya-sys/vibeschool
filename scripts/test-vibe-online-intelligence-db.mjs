import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,a,b,teacher,id}=await createLiveFixture()
const consent={enabled:true,topics:['mathematics'],teachingFormat:'whiteboard',learningLevel:'any',language:''}
async function call(who,sql,params=[],role='authenticated'){
  await db.exec('set role '+role)
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who??''])
    return (await db.query(sql,params)).rows[0]?.out
  } finally {await db.exec('reset role')}
}
const apply=(who,action,payload={})=>call(who,'select public.vibe_online_intelligence_apply($1,$2::jsonb) as out',[action,JSON.stringify(payload)])
const sync=who=>call(who,'select public.vibe_online_sync_assessments() as out')
try{
 await db.exec("create table auth.users(id uuid primary key); insert into auth.users select id from public.profiles;")
 await db.exec("create table public.learning_resources(id uuid primary key,title text, status text,visibility text,owner_type text,asset_kind text,grade text);create table public.learning_resource_versions(id uuid primary key,resource_id uuid references public.learning_resources(id),lifecycle_status text,rights_status text,certified_at timestamptz,payload jsonb);alter table public.learning_resources enable row level security;alter table public.learning_resource_versions enable row level security;grant select on public.learning_resources,public.learning_resource_versions to authenticated;create policy released_root on public.learning_resources for select to authenticated using(status='active' and visibility='public');create policy released_version on public.learning_resource_versions for select to authenticated using(lifecycle_status='certified');")
 await db.exec(readFileSync(new URL('../supabase/migrations/20261201090000_vibe_intelligence.sql',import.meta.url),'utf8'))
 await db.exec(readFileSync(new URL('./verify-online-adaptation.sql',import.meta.url),'utf8'))
 // Server feature flags alone cannot prevent direct RPC calls.
 await assert.rejects(apply(a,'preferences',consent),/Personalization unavailable/)
 await assert.rejects(call(a,'update public.vibe_online_intelligence_config set enabled=true returning enabled as out'),/permission denied/)
 assert.equal(await sync(a),0)
 await db.exec("update public.vibe_online_intelligence_config set enabled=true where singleton")
 assert.equal((await apply(a,'get')).enabled,false)
 assert.equal((await apply(a,'preferences',consent)).enabled,true)
 await apply(b,'preferences',{...consent,topics:['photography'],teachingFormat:'slides'})
 assert.equal((await apply(b,'get')).interests[0].topic,'photography')
 await assert.rejects(call(a,'select user_id as out from public.vibe_online_intelligence'),/permission denied/)
 await assert.rejects(call(a,"select public.vibe_online_intelligence_verified_event($1,'evidence','{}'::jsonb) as out",[b]),/permission denied/)
 await assert.rejects(call(null,"select public.vibe_online_intelligence_apply('get') as out",[],'anon'),/permission denied/)
 const room=id(900)
 await db.query("insert into vibe_live.sessions(id,mode,teacher_id,title,status) values($1,'open',$2,'Synthetic practice','ended')",[room,teacher])
 await db.query("insert into vibe_live.participants(session_id,student_id) values($1,$2),($1,$3)",[room,id(30),id(31)])
 for(let n=0;n<3;n++){
   const prompt=id(910+n)
   await db.query("insert into vibe_live.prompts(id,session_id,kind,body,answer_key,revealed,lesson_position) values($1,$2,'quiz',$3,'A. One',true,$4)",[prompt,room,'Choose one.\nA. One\nB. Two',n+1])
   assert.equal(await call(null,"select public.vibe_online_register_verified_quiz($1,'test-skill',2::smallint) as out",[prompt],'service_role'),true)
   await db.query("insert into vibe_live.responses(prompt_id,student_id,body) values($1,$2,'B. Two')",[prompt,id(30)])
 }
 assert.equal(await sync(a),3)
 assert.equal(await sync(a),0)
 assert.equal(await sync(b),0)
 const pa=await apply(a,'get')
 assert.equal(pa.evidence.length,3)
 assert.ok(pa.evidence.every(e=>e.skill==='test-skill'&&e.correct===false&&e.difficulty===2&&!('body' in e)))
 assert.equal((await apply(b,'get')).evidence.length,0)
 const version=id(951),privVersion=id(953)
 await db.query("insert into public.learning_resources values($1,'Public practice','active','public','platform','remedial',null),($2,'Private practice','active','private','platform','remedial',null)",[id(950),id(952)])
 await db.query("insert into public.learning_resource_versions values($1,$2,'certified','cleared',now(),'{\"body\":\"A worked example.\"}'),($3,$4,'certified','cleared',now(),'{\"body\":\"Private.\"}')",[version,id(950),privVersion,id(952)])
 await db.query("insert into public.vibe_online_followup_map values($1,'test-skill',1),($2,'test-skill',1)",[version,privVersion])
 const catalogue=await call(a,'select public.vibe_online_followup_catalogue() as out')
 assert.deepEqual(catalogue.map(x=>x.id),[version])
 assert.deepEqual(await call(b,'select public.vibe_online_followup_catalogue() as out'),[])
 assert.deepEqual(await call(a,'select public.vibe_online_followup_catalogue($1) as out',[privVersion]),[])
 assert.equal(await call(a,'select public.vibe_online_record_followup($1) as out',[privVersion]),false)
 assert.equal(await call(a,'select public.vibe_online_record_followup($1) as out',[version]),true)
 assert.equal(await call(a,'select public.vibe_online_record_followup($1) as out',[version]),false)
 assert.equal((await apply(a,'get')).decisions.length,1)
 assert.equal((await apply(a,'get')).evidence.length,3,'opening a resource is not mastery')
 await db.exec("update public.vibe_online_intelligence_config set enabled=false where singleton")
 await assert.rejects(apply(a,'get'),/Personalization unavailable/)
 assert.equal(await sync(a),0)
 const reset=await apply(a,'reset')
 assert.equal(reset.enabled,false);assert.deepEqual(reset.evidence,[]);assert.deepEqual(reset.decisions,[]);assert.deepEqual(reset.interests,[])
 await db.exec("update public.vibe_online_intelligence_config set enabled=true where singleton")
 assert.equal((await apply(b,'get')).interests[0].topic,'photography')
 assert.equal(await sync(a),0)
 console.log('Online intelligence: real migration, disabled RPC, account isolation, canonical evidence import, replay, resource RLS, and reset passed in disposable PostgreSQL')
}finally{await db.close()}
