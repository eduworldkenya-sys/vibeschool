import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture,installUniversalViberFixture} from './live-classroom-test-fixture.mjs'
import {runStudioCommand} from '../lib/onlineteacherv3/studio-commands.ts'
const {db,rpc,id,teacher,solo,outsider,otherTeacher}=await createLiveFixture({learning:true,publicStudio:true})
try{
 await db.exec("alter table storage.buckets add primary key(id); alter table storage.objects add column metadata jsonb; alter table storage.objects enable row level security;")
 for(const name of ['20261121073938_live_private_session_assets.sql','20261125000100_live_slide_study.sql','20261129194203_live_classroom_viber_evidence.sql','20261129200004_live_classroom_viber_presence.sql','20261202193200_vibeclass_session_archive.sql','20261202195000_vibeclass_archive_attendance_delivery.sql'])
   await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
 const host=(action,room,version,payload)=>rpc(teacher,action,room,version,payload,null)
 const other=(action,room,version,payload)=>rpc(otherTeacher,action,room,version,payload,null)
 const learner=(action,room,version,payload)=>rpc(solo,action,room,version,payload,null)
 async function study(who,action,assignment,payload={}){
   await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+who+"',false)")
   try{return (await db.query('select public.vibe_live_study_command($1,null,$2,$3::jsonb) as out',[action,assignment,JSON.stringify(payload)])).rows[0].out}
   finally{await db.exec('reset role')}
 }
 let room=await runStudioCommand({action:'start',title:'Archive fractions'},host)
 const roomId=room.id
 await assert.rejects(runStudioCommand({action:'archive_get',roomId},host),/has not ended/)
 await rpc(solo,'wait_request',roomId,null,{},null)
 await rpc(teacher,'wait_decide',roomId,null,{host:true,studentId:id(33),admit:true},null)
 await rpc(solo,'join',roomId,null,{presenceDeviceId:id(901)},null)
 room=await runStudioCommand({action:'get',roomId},host)
 await runStudioCommand({action:'publish_slide',roomId,version:room.version,requestId:id(910),number:1,total:1,slide:{title:'Fractions',body:'One half',notes:'PRIVATE'}},host)
 room=await runStudioCommand({action:'get',roomId},host)
 const ended=await runStudioCommand({action:'end',roomId,version:room.version},host)
 assert.equal(ended.archive.sessionId,roomId)
 assert.equal(ended.archive.deliveryTimeline.length,1)
 assert.deepEqual((await runStudioCommand({action:'archive_list',query:'fractions'},host)).map(x=>x.id),[roomId])
 assert.deepEqual(await runStudioCommand({action:'archive_list',query:'unrelated'},host),[])
 assert.deepEqual(await runStudioCommand({action:'archive_list',from:'1900-01-01',to:'1900-01-02'},host),[])
 assert.deepEqual(await runStudioCommand({action:'archive_list',offset:30},host),[])
 await assert.rejects(runStudioCommand({action:'archive_list',from:'2026-02-30'},host),/Invalid archive date/)
 await assert.rejects(runStudioCommand({action:'archive_list',offset:-1},host),/Invalid version/)
 assert.deepEqual(await runStudioCommand({action:'archive_list'},other),[])
 await assert.rejects(runStudioCommand({action:'archive_get',roomId},other),/access|required|not_authorized|teacher_required/i)
 await assert.rejects(runStudioCommand({action:'archive_get',roomId},learner),/access|required|not_authorized|teacher_required/i)
 assert.deepEqual(await runStudioCommand({action:'archive_get',roomId},host),ended.archive)
 await runStudioCommand({action:'archive_reflection_save',roomId,reflection:'Private reflection',revision:0},host)
 assert.equal((await runStudioCommand({action:'archive_get',roomId},host)).privateReflection,'Private reflection')
 assert.equal(Object.hasOwn((await learner('get',roomId,null,{})).archive,'privateReflection'),false)
 const material=id(911),assignment=id(912)
 await runStudioCommand({action:'materials_save',materialId:material,title:'Follow-up fractions',revision:0,slides:[{title:'Review',body:'One half',notes:'PRIVATE'}]},host)
 const payload={materialId:material,revision:1,roomId,mode:'open'}
 await assert.rejects(study(teacher,'create',assignment,payload),/live_invalid_mode/)
 await assert.rejects(study(otherTeacher,'create_from_room',assignment,payload),/live_not_authorized/)
 const studyTransport=(action,assignment,payload)=>study(teacher,action,assignment,payload)
 const assign={action:'archive_followup_create',roomId,assignmentId:assignment,materialId:material,revision:1}
 assert.equal((await runStudioCommand(assign,host,studyTransport)).recipientCount,1)
 assert.equal((await runStudioCommand(assign,host,studyTransport)).id,assignment)
 assert.equal((await runStudioCommand({action:'archive_get',roomId},host)).followupAssignments.length,1)
 await assert.rejects(runStudioCommand(assign,other,studyTransport),/access|required|not_authorized|teacher_required/i)
 await assert.rejects(runStudioCommand({action:'archive_followup_revoke',roomId,assignmentId:id(999)},host,studyTransport),/does not belong/)
 const own=await study(solo,'get',assignment)
 assert.equal(own.title,'Follow-up fractions')
 assert.ok(!JSON.stringify(own).includes('PRIVATE'))
 await assert.rejects(study(outsider,'get',assignment),/live_not_authorized/)
 assert.deepEqual((await learner('get',roomId,null,{})).archive.followupAssignments.map(x=>x.id),[assignment])
 await runStudioCommand({action:'archive_followup_revoke',roomId,assignmentId:assignment},host,studyTransport)
 await assert.rejects(study(solo,'get',assignment),/live_not_authorized/)
 assert.deepEqual((await learner('get',roomId,null,{})).archive.followupAssignments,[])
 console.log('Archive V3 command transport: owner history/filter/reopen, end, reflection privacy, admitted open follow-up and revocation passed')
}finally{await db.close()}

// Production dependency order: canonical standalone admission is already
// installed before the pending archive migrations. Exercise real SQL in a
// separate disposable fixture; keep every existing school/legacy assertion.
{
 const {db,rpc,id,parent,otherTeacher,cpa}=await createLiveFixture({learning:true,publicStudio:true})
 try{
  const adult=id(99),unadmitted=id(98),person=id(199),unadmittedPerson=id(198)
  await db.exec("alter table storage.buckets add primary key(id); alter table storage.objects add column metadata jsonb; alter table storage.objects enable row level security;")
  for(const name of ['20261121073938_live_private_session_assets.sql','20261125000100_live_slide_study.sql'])
   await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
  await db.query("insert into profiles(id,account_status,role,date_of_birth) values ($1,'active',null,date '1980-01-01'),($2,'active',null,date '1980-01-01')",[adult,unadmitted])
  await db.query("update profiles set date_of_birth=date '1980-01-01' where id in ($1,$2,$3)",[parent,otherTeacher,cpa])
  await db.query("update independent_learner_identities set age_band='adult' where user_id=$1",[cpa])
  await installUniversalViberFixture(db,[{account:adult,identity:person},{account:unadmitted,identity:unadmittedPerson}],parent)
  const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
 const globalSql=migration('20261104150000_global_public_choice_profiles.sql')
 const start=globalSql.indexOf('create table if not exists public.global_public_profiles')
 const end=globalSql.indexOf('create table if not exists public.global_profile_follows',start)
 assert.ok(start>=0&&end>start);await db.exec(globalSql.slice(start,end))
 // Existing published-tutor projection dependency: the fixture has only the
 // canonical tutor identity columns, not the unrelated marketplace profile fields.
 await db.exec("create view public.vibetutor_online_public_tutors as select profile_id,display_name from public.vibetutor_tutors where status='published'")
 const schedule=migration('20261202072856_online_scheduling_appointments.sql')
 const eventStart=schedule.indexOf('create table if not exists vibe_live.online_class_events')
 const eventEnd=schedule.indexOf('-- Candidate: private appointment agreement',eventStart)
 assert.ok(eventStart>=0&&eventEnd>eventStart);await db.exec(schedule.slice(eventStart,eventEnd))
 await db.exec(migration('20261203130814_v3_classroom_discovery_visibility.sql'))
  for(const name of ['20261202193200_vibeclass_session_archive.sql','20261202195000_vibeclass_archive_attendance_delivery.sql','20261203133700_vibeclass_archive_person_followup.sql'])
   await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
  const host=(action,room=null,version=null,payload={})=>rpc(parent,action,room,version,payload,null)
  async function study(who,action,assignment,payload={}){
   await db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+who+"',false)")
   try{return (await db.query('select public.vibe_live_study_command($1,null,$2,$3::jsonb) as out',[action,assignment,JSON.stringify(payload)])).rows[0].out}
   finally{await db.exec('reset role')}
  }
  let room=await host('start',null,null,{mode:'open',title:'Universal archive follow-up',discoveryVisibility:'public'})
  assert.equal(room.discoveryVisibility,'public')
  const sid=room.id,material=id(921),assignment=id(922)
  await rpc(adult,'wait_request',sid,null,{},null)
  await rpc(unadmitted,'wait_request',sid,null,{},null)
  await host('wait_decide',sid,null,{host:true,studentId:person,admit:true})
  await rpc(adult,'join',sid,null,{presenceDeviceId:id(923)},null)
  await assert.rejects(rpc(unadmitted,'join',sid,null,{},null),/live_waiting_approval_required|live_not_authorized/)
  await runStudioCommand({action:'materials_save',materialId:material,title:'Universal review',revision:0,slides:[{title:'Review',body:'Review this lesson',notes:'PRIVATE'}]},host)
  room=await host('get',sid)
  const ended=await host('end',sid,room.version)
  assert.ok(ended.archive.attendance.some(x=>x.studentId===person))
  assert.ok(!(await db.query('select public.v3_public_live_rooms($1,0) as items',['Universal archive follow-up'])).rows[0].items.some(x=>x.id===sid))
  const payload={materialId:material,revision:1,roomId:sid,mode:'open'}
  await assert.rejects(study(otherTeacher,'create_from_room',assignment,payload),/live_not_authorized/)
  assert.equal((await study(parent,'create_from_room',assignment,payload)).recipientCount,1)
  assert.equal((await study(parent,'create_from_room',assignment,payload)).id,assignment)
  const actual=(await db.query('select student_id,person_identity_id,legacy_student_id from vibe_live.study_recipients where assignment_id=$1',[assignment])).rows
  assert.deepEqual(actual,[{student_id:person,person_identity_id:person,legacy_student_id:null}])
  assert.equal((await study(adult,'get',assignment)).title,'Universal review')
  assert.ok(!JSON.stringify(await study(adult,'get',assignment)).includes('PRIVATE'))
  assert.deepEqual((await study(adult,'advance',assignment,{page:0,complete:true})).visited,[0])
  await assert.rejects(study(unadmitted,'get',assignment),/live_not_authorized/)
  assert.ok(!(await study(unadmitted,'list',null)).some(x=>x.id===assignment))
  assert.deepEqual((await rpc(adult,'get',sid,null,{},null)).archive.followupAssignments.map(x=>x.id),[assignment])
  await study(parent,'revoke',assignment)
  await assert.rejects(study(adult,'get',assignment),/live_not_authorized/)
  assert.deepEqual((await rpc(adult,'get',sid,null,{},null)).archive.followupAssignments,[])
  assert.equal((await db.query('select count(*)::int as n from students where profile_id in ($1,$2)',[adult,unadmitted])).rows[0].n,0)
  console.log('Archive canonical person follow-up: actual SQL, admitted-only assignment, identity FK, privacy, progress and revocation passed')
 }finally{await db.close()}
}
