import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createLiveFixture,installClassroomChatFixture} from './live-classroom-test-fixture.mjs'

// Synthetic profiles only; load the actual canonical person table definition
// rather than creating a school learner as an admission workaround.
async function fixture({downstream=false,chat=false,mesh=false}={}) {
  const f=await createLiveFixture({publicStudio:true,learning:downstream})
  const {db,id,parent,rpc}=f
  try {
    await db.exec('create table auth.users(id uuid primary key); insert into auth.users select id from public.profiles')
    const identitySql=readFileSync(new URL('../supabase/migrations/20261123090000_unified_identity_foundation.sql',import.meta.url),'utf8')
    const start=identitySql.indexOf('create table public.vs_identities (')
    const end=identitySql.indexOf('-- authorization-test: public.vs_managed_learners',start)
    assert.ok(start>=0&&end>start)
    await db.exec(identitySql.slice(start,end))
    const people=[{account:id(900),identity:id(910),role:null},{account:id(901),identity:id(911),role:'teacher'},{account:id(902),identity:id(912),role:'parent'}]
    for(const p of people){
      await db.query('insert into auth.users values($1)',[p.account])
      await db.query("insert into profiles(id,account_status,role,is_anonymized,date_of_birth) values($1,'active',$2,false,'1990-01-01')",[p.account,p.role])
      await db.query("insert into public.vs_identities(id,auth_user_id,kind) values($1,$2,'person')",[p.identity,p.account])
    }
    const clearanceSql=readFileSync(new URL('../supabase/migrations/20261124044155_mini_lessons_verified_creator_clearance.sql',import.meta.url),'utf8')
    const clearanceEnd=clearanceSql.indexOf('create or replace function public.mini_creator_can_submit')
    assert.ok(clearanceEnd>0)
    await db.exec(clearanceSql.slice(0,clearanceEnd))
    for(const p of people)await db.query("insert into public.mini_creator_clearances(profile_id,verified_birthdate,verified_by,evidence_reference) values($1,'1990-01-01',$2,'fixture-evidence')",[p.account,parent])
    if(chat) await installClassroomChatFixture(db)
    else if(downstream){
      for(const name of ['20261129194203_live_classroom_viber_evidence.sql','20261129200004_live_classroom_viber_presence.sql'])await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
    }
    if(mesh){
      for(const name of ['20261124192341_live_classroom_mesh_pilot.sql','20261124222141_live_classroom_mesh_classroom_admission.sql','20261202104422_live_mesh_peer_restart.sql'])await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
    }
    await db.exec(readFileSync(new URL('../supabase/migrations/20261202224147_live_universal_viber_admission.sql',import.meta.url),'utf8'))
    const cmd=(actor,action,room=null,version=null,payload={})=>rpc(actor,action,room,version,payload,null)
    const room=await cmd(parent,'start',null,null,{mode:'open',title:'Universal V3 test class'})
    async function noStudents(){
      for(const p of people)assert.equal((await db.query('select count(*)::int n from public.students where profile_id=$1',[p.account])).rows[0].n,0)
    }
    await noStudents()
    return {...f,people,cmd,room,noStudents}
  }catch(error){await db.close();throw error}
}

test('V3 discovery includes the open room for an eligible person without student enrolment',async()=>{
  const {db,cmd,room,people,noStudents}=await fixture()
  try{
    for(const p of people){
      const rooms=await cmd(p.account,'list')
      assert.equal(rooms.find(x=>x.id===room.id)?.canJoin,true)
    }
    await noStudents()
  }finally{await db.close()}
})

test('canonical adult person requests admission with no student row; a pending invitation grants no access',async()=>{
  const {db,cmd,room,people,noStudents}=await fixture()
  try{
    const p=people[0]
    await assert.rejects(cmd(p.account,'join',room.id),/live_waiting_approval_required/)
    assert.equal((await cmd(p.account,'wait_request',room.id)).status,'pending')
    assert.equal((await cmd(p.account,'wait_status',room.id)).status,'pending')
    await assert.rejects(cmd(p.account,'get',room.id),/live_join_required|live_waiting_approval_required/)
    await noStudents()
  }finally{await db.close()}
})

test('host admission and rejection isolate canonical account identities, including Teacher-as-Viber',async()=>{
  const {db,cmd,room,people,parent,otherTeacher,noStudents}=await fixture()
  try{
    const [viber,teacherViber,denied]=people
    for(const p of people)assert.equal((await cmd(p.account,'wait_request',room.id)).status,'pending')
    const waiting=(await cmd(parent,'wait_list',room.id)).requests
    assert.equal(waiting.length,3)
    // The existing teacher admission command accepts the room-local participant
    // key in studentId; the compatibility name must not imply school enrolment.
    for(const p of people)assert.ok(waiting.some(x=>(x.identityId??x.studentId)===p.identity))
    await assert.rejects(cmd(otherTeacher,'wait_decide',room.id,null,{studentId:viber.identity,admit:true}),/live_not_authorized|live_teacher_required/)
    for(const p of [viber,teacherViber]){
      await cmd(parent,'wait_decide',room.id,null,{studentId:p.identity,admit:true})
      assert.equal((await cmd(p.account,'join',room.id)).teacher,false)
      await assert.rejects(cmd(p.account,'publish',room.id,null,{kind:'teach',body:'Unauthorized'}),/live_teacher_required/)
    }
    await cmd(parent,'wait_decide',room.id,null,{studentId:denied.identity,admit:false})
    assert.equal((await cmd(denied.account,'wait_status',room.id)).status,'denied')
    await assert.rejects(cmd(denied.account,'join',room.id),/live_waiting_approval_required|live_not_authorized/)
    await noStudents()
  }finally{await db.close()}
})

test('existing school learner admission and wrong-host denial remain intact',async()=>{
  const {db,cmd,room,a,parent,otherTeacher,noStudents}=await fixture()
  try{
    assert.equal((await cmd(a,'wait_request',room.id)).status,'pending')
    const waiting=(await cmd(parent,'wait_list',room.id)).requests
    assert.equal(waiting.length,1)
    await assert.rejects(cmd(otherTeacher,'wait_decide',room.id,null,{studentId:waiting[0].studentId,admit:true}),/live_not_authorized|live_teacher_required/)
    await cmd(parent,'wait_decide',room.id,null,{studentId:waiting[0].studentId,admit:true})
    assert.equal((await cmd(a,'join',room.id)).teacher,false)
    await noStudents()
  }finally{await db.close()}
})

async function admit(f,p){
 await f.cmd(p.account,'wait_request',f.room.id)
 await f.cmd(f.parent,'wait_decide',f.room.id,null,{studentId:p.identity,admit:true})
 await f.cmd(p.account,'join',f.room.id)
}
test('standalone attendance: durable canonical membership, observation, and isolated evidence',async()=>{
 const f=await fixture({downstream:true})
 try{
  const p=f.people[0],other=f.people[1]
  await admit(f,p)
  const get=()=>f.cmd(f.parent,'get',f.room.id,null,{viberEvidenceStudentId:p.identity})
  const first=await get()
  const row=first.participants.find(x=>x.studentId===p.identity)
  assert.ok(row&&Number.isFinite(Date.parse(row.joinedAt)))
  assert.equal(row.connection,'recent')
  assert.ok(first.viberEvidence.presenceIntervals.length===1)
  await f.cmd(p.account,'join',f.room.id)
  assert.equal((await get()).participants.find(x=>x.studentId===p.identity).joinedAt,row.joinedAt)
  assert.equal((await f.db.query('select count(*)::int n from vibe_live.participants where session_id=$1 and person_identity_id=$2',[f.room.id,p.identity])).rows[0].n,1)
  await assert.rejects(f.cmd(other.account,'get',f.room.id,null,{viberEvidenceStudentId:p.identity}),/live_join_required|live_waiting_approval_required|live_viber_evidence_not_authorized/)
  await f.noStudents()
 }finally{await f.db.close()}
})
test('standalone history: attended ended room remains available; unadmitted account cannot read it',async()=>{
 const f=await fixture({downstream:true})
 try{
  const p=f.people[0],other=f.people[1]
  await admit(f,p)
  const r=await f.cmd(f.parent,'get',f.room.id)
  const lesson=await f.cmd(f.parent,'publish',f.room.id,r.version,{kind:'quiz',body:'Past question',answerKey:'Hidden'})
  await f.cmd(f.parent,'end',f.room.id,lesson.version)
  const past=await f.cmd(p.account,'past_list')
  assert.ok(past.some(x=>x.id===f.room.id&&x.status==='ended'))
  assert.ok(!(await f.cmd(other.account,'past_list')).some(x=>x.id===f.room.id))
  const review=await f.cmd(p.account,'get',f.room.id)
  assert.equal(review.status,'ended')
  assert.equal(review.history[0].answerKey,null)
  await assert.rejects(f.cmd(other.account,'get',f.room.id),/live_join_required|live_waiting_approval_required/)
  await f.noStudents()
 }finally{await f.db.close()}
})
test('standalone communication: admitted canonical Vibers exchange moderated classroom messages',async()=>{
 const f=await fixture({downstream:true,chat:true})
 try{
  const [p,q,other]=f.people
  await admit(f,p);await admit(f,q)
  await f.cmd(f.parent,'chat_toggle',f.room.id,null,{enabled:true})
  await assert.rejects(f.cmd(other.account,'chat_list',f.room.id),/live_join_required|live_waiting_approval_required/)
  const op={body:'Standalone question',requestId:f.id(970)}
  assert.deepEqual(await f.cmd(p.account,'chat_send',f.room.id,null,op),{sent:true})
  assert.deepEqual(await f.cmd(p.account,'chat_send',f.room.id,null,op),{sent:true})
  const visible=(await f.cmd(q.account,'chat_list',f.room.id)).messages
  assert.equal(visible.filter(m=>m.body===op.body).length,1)
  await f.noStudents()
 }finally{await f.db.close()}
})
test('standalone media: admitted canonical Viber joins actual VibeMesh authority; unadmitted account denied',async()=>{
 const f=await fixture({downstream:true,mesh:true})
 try{
  const [p,other]=f.people
  await admit(f,p)
  async function call(who,client){
   await f.db.query("select set_config('request.jwt.claim.sub',$1,false)",[who])
   await f.db.exec('set role authenticated')
   try{return (await f.db.query("select public.vibe_live_mesh($1,null,'join',$2,null,null,null) result",[f.room.id,client])).rows[0].result}
   finally{await f.db.exec('reset role')}
  }
  await call(f.parent,f.id(980))
  await assert.rejects(call(other.account,f.id(981)),/mesh_denied|live_join_required|live_waiting_approval_required/)
  const result=await call(p.account,f.id(982))
  assert.ok(result&&typeof result==='object')
  await f.noStudents()
 }finally{await f.db.close()}
})
