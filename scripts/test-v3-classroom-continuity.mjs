import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture,installUniversalViberFixture} from './live-classroom-test-fixture.mjs'

import {runStudioCommand} from '../lib/onlineteacherv3/studio-commands.ts'

const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
const f=await createLiveFixture({publicStudio:true,learning:true})
const {db,id,parent,teacher,rpc}=f
try{
 const people=[{account:id(900),identity:id(910),role:null},{account:id(901),identity:id(911),role:'teacher'},{account:id(902),identity:id(912),role:'teacher'},{account:id(903),identity:id(913),role:'teacher'}]
 for(const p of people)await db.query("insert into profiles(id,account_status,role,is_anonymized,date_of_birth) values($1,'active',$2,false,'1990-01-01')",[p.account,p.role])
 await installUniversalViberFixture(db,people,parent)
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
 const cmd=(actor,action,room=null,version=null,payload={})=>rpc(actor,action,room,version,payload,null)
 const [viber,host,privateHost,expiryHost]=people.map(p=>p.account)
 await db.query("insert into public.global_public_profiles(profile_id,username,display_name,is_public) values($1,'publichost','Public Teacher',true),($2,'privatehost','Hidden Name',false)",[host,privateHost])
 const old=await cmd(parent,'start',null,null,{mode:'open',title:'Previously open'})
 await db.exec(migration('20261203130814_v3_classroom_discovery_visibility.sql'))
 await db.exec(migration('20261203172500_v3_classroom_continuity.sql'))
 const continuity=actor=>runStudioCommand({action:'continuity'},(action,room,version,payload)=>cmd(actor,action,room,version,payload))
 const publicRoom=await cmd(host,'start',null,null,{mode:'open',title:'Fractions lesson',discoveryVisibility:'public'})
 const privateRoom=await cmd(privateHost,'start',null,null,{mode:'open',title:'Private lesson',discoveryVisibility:'unlisted'})
 const expiryRoom=await cmd(expiryHost,'start',null,null,{mode:'open',title:'Expiring lesson',discoveryVisibility:'public'})
 assert.equal(publicRoom.discoveryVisibility,'public');assert.equal(privateRoom.discoveryVisibility,'unlisted')
 assert.equal((await db.query('select discovery_visibility from vibe_live.sessions where id=$1',[old.id])).rows[0].discovery_visibility,'unlisted')
 async function list(actor=null,q='',offset=0){
  await db.exec("set role "+(actor?'authenticated':'anon'))
  try{
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor??''])
   return (await db.query('select public.v3_public_live_rooms($1,$2) as items',[q,offset])).rows[0].items
  }finally{await db.exec('reset role')}
 }
 assert.ok((await continuity(privateHost)).rooms.some(r=>r.id===privateRoom.id&&r.own===true))
 assert.ok(!(await continuity(viber)).rooms.some(r=>r.id===privateRoom.id))
 const guest=await list()
 assert.ok(guest.some(row=>row.id===publicRoom.id&&row.teacherName==='Public Teacher'))
 assert.ok(guest.some(row=>row.id===expiryRoom.id&&row.teacherName===null))
 assert.ok(!guest.some(row=>[old.id,privateRoom.id].includes(row.id)))
 assert.ok(guest.every(row=>Object.keys(row).sort().join(',')==='id,teacherName,title'))
 assert.deepEqual((await list(null,'Public Teacher fractions')).map(row=>row.id),[publicRoom.id])
 assert.deepEqual(await list(null,'Hidden Name'),[])
 assert.deepEqual(await list(null,'Private lesson'),[])
 assert.ok(!(await list(viber)).some(row=>row.id===privateRoom.id))
 assert.ok(!(await cmd(viber,'list')).some(row=>row.id===privateRoom.id))
 assert.ok((await cmd(viber,'list')).some(row=>row.id===publicRoom.id))
 await assert.rejects(rpc(null,'list',null,null,{host:false},null,'anon'),/permission denied/)
 await assert.rejects(rpc(null,'wait_status',publicRoom.id,null,{},null,'anon'),/permission denied/)
 await assert.rejects(rpc(null,'start',null,null,{mode:'open',title:'Anonymous',discoveryVisibility:'public'},null,'anon'),/permission denied/)
 await db.exec('set role anon')
 try{await assert.rejects(db.query('select * from vibe_live.sessions'),/permission denied/)}
 finally{await db.exec('reset role')}
 await assert.rejects(cmd(teacher,'start',null,null,{mode:'open',title:'Invalid',discoveryVisibility:'everyone'}),/live_invalid_discovery_visibility/)
 await assert.rejects(cmd(host,'start',null,null,{mode:'open',title:'Changed',discoveryVisibility:'unlisted'}),/live_end_previous_session/)
 // Both public and unlisted rooms use identical teacher approval; knowing a
 // room ID is not membership, and validation does not create a waiting entry.
 assert.equal((await cmd(viber,'wait_status',privateRoom.id)).status,null)
 await assert.rejects(cmd(viber,'join',privateRoom.id),/live_waiting_approval_required/)
 await assert.rejects(cmd(viber,'join',publicRoom.id),/live_waiting_approval_required/)
 assert.equal((await cmd(viber,'wait_request',privateRoom.id)).status,'pending')
 assert.equal((await cmd(viber,'wait_request',publicRoom.id)).status,'pending')
 assert.ok((await continuity(viber)).rooms.some(r=>r.id===privateRoom.id&&r.waitingStatus==='pending'))
 assert.ok(!(await cmd(viber,'list')).some(r=>r.id===privateRoom.id))
 const waiting=await cmd(privateHost,'wait_list',privateRoom.id)
 assert.ok(waiting.requests.some(row=>row.studentId===people[0].identity))
 await cmd(privateHost,'wait_decide',privateRoom.id,null,{studentId:people[0].identity,admit:true})
 assert.equal((await cmd(viber,'join',privateRoom.id)).id,privateRoom.id)
 assert.ok(!(await list()).some(row=>row.id===privateRoom.id))
 assert.ok((await continuity(viber)).rooms.some(r=>r.id===privateRoom.id&&r.waitingStatus==='admitted'))
 assert.ok(!(await continuity(expiryHost)).rooms.some(r=>r.id===privateRoom.id))
 // Expiry, host suspension and end immediately affect the public projection.
 await db.query("update vibe_live.sessions set expires_at=now()-interval '1 second' where id=$1",[expiryRoom.id])
 assert.ok(!(await list()).some(row=>row.id===expiryRoom.id))
 assert.ok(!(await continuity(expiryHost)).rooms.some(r=>r.id===expiryRoom.id))
 await db.query("update public.profiles set account_status='suspended' where id=$1",[host])
 assert.ok(!(await list()).some(row=>row.id===publicRoom.id))
 await db.query("update public.profiles set account_status='active' where id=$1",[host])
 await cmd(host,'end',publicRoom.id,(await cmd(host,'get',publicRoom.id)).version)
 assert.ok(!(await list()).some(row=>row.id===publicRoom.id))
 await assert.rejects(cmd(viber,'wait_status',publicRoom.id),/live_session_closed/)
 assert.ok(!(await continuity(viber)).rooms.some(r=>r.id===publicRoom.id))
 assert.ok(!(await continuity(host)).rooms.some(r=>r.id===publicRoom.id))
 // Public scheduled announcements retain the host's explicit public choice.
 async function scheduleCommand(actor,action,event=null,payload={}){
  await db.exec('set role authenticated')
  try{
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor])
   return (await db.query('select public.vibetutor_online_schedule($1,$2,$3::jsonb) as result',[action,event,JSON.stringify(payload)])).rows[0].result
  }finally{await db.exec('reset role')}
 }
 const starts_at=new Date(Date.now()+300000).toISOString(),ends_at=new Date(Date.now()+3600000).toISOString()
 const event=await scheduleCommand(teacher,'create',null,{title:'Public scheduled lesson',description:'',starts_at,ends_at})
 await db.exec("set role anon; select set_config('request.jwt.claim.sub','',false)")
 try{assert.ok((await db.query('select id from public.vibetutor_online_upcoming_classes')).rows.some(row=>row.id===event.id))}
 finally{await db.exec('reset role')}
 const scheduled=await scheduleCommand(teacher,'start',event.id)
 assert.ok((await list()).some(row=>row.id===scheduled.room_id))
 assert.equal((await db.query('select discovery_visibility from vibe_live.sessions where id=$1',[scheduled.room_id])).rows[0].discovery_visibility,'public')
 assert.equal((await scheduleCommand(viber,'join_link',event.id)).room_id,scheduled.room_id)

 console.log('PASS: canonical continuity, owner identity, unlisted privacy, pending/admitted return, expiry and end.')
}finally{await db.close()}
