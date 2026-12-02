import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,rpc,teacher,a,b,outsider,otherTeacher,cls,id}=await createLiveFixture({learning:true})
try {
 await db.exec("create schema storage; create table storage.buckets(id text primary key,name text,public boolean not null,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb); alter table storage.objects enable row level security; grant usage on schema storage to authenticated,anon; grant select,insert,delete on storage.objects to authenticated; grant select on storage.buckets to authenticated;")
 await db.exec(readFileSync(new URL('../supabase/migrations/20261121073938_live_private_session_assets.sql',import.meta.url),'utf8'))
 await db.exec(readFileSync(new URL('../supabase/migrations/20261125000100_live_slide_study.sql',import.meta.url),'utf8'))
 async function as(who,job){
   await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+who+"',false)")
   try{return await job()}finally{await db.exec('reset role')}
 }
 async function study(who,action,assignment,payload={}){
   return as(who,async()=>(await db.query('select public.vibe_live_study_command($1,$2,$3,$4::jsonb) as out',[action,cls,assignment,JSON.stringify(payload)])).rows[0].out)
 }
 for(const name of ['20261129194203_live_classroom_viber_evidence.sql','20261129200004_live_classroom_viber_presence.sql','20261202193200_vibeclass_session_archive.sql','20261202195000_vibeclass_archive_attendance_delivery.sql'])
   await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
 let room=await rpc(teacher,'start',null,null,{title:'Attendance'},cls)
 const sid=room.id
 const shared=id(871),draft=id(872),material=id(873),assignment=id(874)
 await rpc(teacher,'materials_save',null,null,{id:material,title:'Follow-up practice',revision:0,slides:[{title:'Review',body:'Practise the question.'}]})
 await as(teacher,async()=>{
   const row=(await db.query("insert into public.live_classroom_assets(id,session_id,title,mime_type,byte_size) values($1,$2,'Shared PDF','application/pdf',100) returning object_path",[shared,sid])).rows[0]
   await db.query("insert into public.live_classroom_assets(id,session_id,title,mime_type,byte_size) values($1,$2,'Unshared draft','application/pdf',100)",[draft,sid])
   await db.query("insert into storage.objects(bucket_id,name) values('vibe-live-private',$1)",[row.object_path])
   await db.query("update public.live_classroom_assets set shared_at=now() where id=$1",[shared])
 })
 await rpc(a,'join',sid); await rpc(b,'join',sid)
 // Controlled synthetic time gap: never modify a real classroom.
 await db.query("update vibe_live.participants set presence_last_seen_at=clock_timestamp()-interval '7 seconds',presence_intervals=tstzmultirange(tstzrange(clock_timestamp()-interval '7 seconds',clock_timestamp()-interval '6 seconds','[]')) where session_id=$1 and student_id=$2",[sid,id(30)])
 await rpc(a,'get',sid,null,{observePresence:true})
 await rpc(a,'leave',sid)
 await rpc(a,'leave',sid)
 const first=await db.query('select presence_departed_at,presence_departures,presence_intervals::text as spans from vibe_live.participants where session_id=$1 and student_id=$2',[sid,id(30)])
 assert.equal(first.rows[0].presence_departures.length,1)
 await rpc(a,'get',sid,null,{observePresence:true})
 assert.equal((await db.query('select presence_intervals::text as spans from vibe_live.participants where session_id=$1 and student_id=$2',[sid,id(30)])).rows[0].spans,first.rows[0].spans)
 await rpc(a,'join',sid); await rpc(a,'join',sid)
 await assert.rejects(rpc(outsider,'leave',sid),/live_not_authorized/)
 await assert.rejects(rpc(teacher,'leave',sid),/live_learner_required/)
 room=await rpc(teacher,'get',sid)
 room=await rpc(teacher,'publish',sid,room.version,{kind:'quiz',body:'Choose two.\nA. One\nB. Two',answerKey:'B. Two'})
 await rpc(a,'answer',sid,room.version,{promptId:room.prompt.id,body:'B. Two'})
 const firstPrompt=room.prompt.id
 room=await rpc(teacher,'publish',sid,room.version,{kind:'poll',body:'Ready?\nA. Yes\nB. No'})
 const secondPrompt=room.prompt.id
 await rpc(teacher,'present',sid,null,{promptId:firstPrompt,currentPromptId:secondPrompt,ratio:'0'})
 await rpc(teacher,'present',sid,null,{promptId:firstPrompt,currentPromptId:secondPrompt,ratio:'0.5'})
 room=await rpc(teacher,'get',sid)
 const ended=await rpc(teacher,'end',sid,room.version)
 const p=ended.archive.attendance.find(x=>x.studentId===id(30))
 assert.equal(p.departures.length,1);assert.equal(p.rejoins.length,1)
 assert.equal(p.leftAt,null);assert.equal(p.closedAt,ended.archive.endedAt)
 assert.ok(p.observedIntervals.length>=2);assert.ok(p.observedAttendanceSeconds>=1)
 const other=ended.archive.attendance.find(x=>x.studentId===id(31))
 assert.deepEqual(other.departures,[]);assert.equal(other.leftAt,null)
 assert.deepEqual(ended.archive.deliveryTimeline.map(x=>x.promptId),[firstPrompt,secondPrompt,firstPrompt])
 assert.equal(ended.archive.responses.length,1)
 const own=(await rpc(b,'get',sid)).archive
 assert.equal(own.attendance.length,1);assert.equal(own.attendance[0].studentId,id(31));assert.deepEqual(own.responses,[])
 assert.deepEqual((await rpc(teacher,'end',sid,room.version)).archive,ended.archive)
 const reflection=await rpc(teacher,'archive_reflection_save',sid,null,{reflection:'Private teacher reflection',revision:0})
 assert.equal(reflection.revision,1)
 assert.deepEqual(await rpc(teacher,'archive_reflection_save',sid,null,{reflection:'Private teacher reflection',revision:0}),reflection)
 await assert.rejects(rpc(teacher,'archive_reflection_save',sid,null,{reflection:'Stale draft',revision:0}),/live_reflection_conflict/)
 await assert.rejects(rpc(a,'archive_reflection_save',sid,null,{reflection:'No',revision:0}),/live_teacher_required/)
 await assert.rejects(rpc(outsider,'archive_reflection_save',sid,null,{reflection:'No',revision:0}),/live_not_authorized/)
 assert.equal((await rpc(teacher,'get',sid)).archive.privateReflection,'Private teacher reflection')
 assert.equal(Object.hasOwn((await rpc(a,'get',sid)).archive,'privateReflection'),false)
 assert.equal(Object.hasOwn((await rpc(a,'get',sid)).archive,'reflectionRevision'),false)
 assert.deepEqual(ended.archive.sharedResources.map(x=>x.id),[shared])
 assert.deepEqual((await rpc(a,'get',sid)).archive.sharedResources.map(x=>x.id),[shared])
 await study(teacher,'create_from_room',assignment,{materialId:material,revision:1,roomId:sid})
 assert.deepEqual((await rpc(teacher,'get',sid)).archive.followupAssignments.map(x=>x.id),[assignment])
 assert.deepEqual((await rpc(a,'get',sid)).archive.followupAssignments.map(x=>x.id),[assignment])
 await study(teacher,'revoke',assignment)
 assert.deepEqual((await rpc(a,'get',sid)).archive.followupAssignments,[])
 assert.equal((await rpc(teacher,'get',sid)).archive.followupAssignments[0].revoked,true)
 await as(teacher,()=>db.query('update public.live_classroom_assets set shared_at=null where id=$1',[shared]))
 assert.deepEqual((await rpc(a,'get',sid)).archive.sharedResources,[])
 console.log('VibeClass attendance and delivery: departure, rejoin, bounded presence, timeline, privacy and repeat end passed')
} finally {await db.close()}
