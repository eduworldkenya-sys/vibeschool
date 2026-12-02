import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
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
