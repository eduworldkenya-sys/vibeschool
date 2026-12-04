import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createLiveFixture,installUniversalViberFixture} from './live-classroom-test-fixture.mjs'

// Synthetic profiles only; load the actual canonical person table definition
// rather than creating a school learner as an admission workaround.
async function fixture() {
  const f=await createLiveFixture({publicStudio:true,learning:true})
  const {db,id,parent,rpc}=f
  try {
    const people=[{account:id(900),identity:id(910),role:null},{account:id(901),identity:id(911),role:'teacher'},{account:id(902),identity:id(912),role:'parent'}]
    for(const p of people)await db.query("insert into profiles(id,account_status,role,is_anonymized,date_of_birth) values($1,'active',$2,false,'1990-01-01')",[p.account,p.role])
    await db.query("update profiles set date_of_birth='1990-01-01' where id=$1",[f.a])
    await installUniversalViberFixture(db,[...people,{account:f.a,identity:id(914),verified:false}],parent)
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

test('eligible adult with legacy student record and wrong-host denial remain intact',async()=>{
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
 const f=await fixture()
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
 const f=await fixture()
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
 const f=await fixture()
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
  const message=visible.find(m=>m.body===op.body)
  await f.cmd(q.account,'chat_report',f.room.id,null,{messageId:message.id,reason:'Fixture safety report'})
  await f.cmd(f.parent,'chat_hide',f.room.id,null,{messageId:message.id})
  assert.ok(!(await f.cmd(q.account,'chat_list',f.room.id)).messages.some(m=>m.id===message.id))
  await f.cmd(p.account,'dm_send',f.room.id,null,{body:'Private fixture question',requestId:f.id(971)})
  const dm=await f.cmd(f.parent,'dm_list',f.room.id,null,{studentId:p.identity})
  assert.ok(dm.messages.some(m=>m.body==='Private fixture question'))
  assert.ok(!(await f.cmd(q.account,'dm_list',f.room.id)).messages.some(m=>m.body==='Private fixture question'))
  await assert.rejects(f.cmd(q.account,'dm_list',f.room.id,null,{studentId:p.identity}),/live_not_authorized/)
  await f.db.query("update public.mini_creator_clearances set revoked_at=now() where profile_id=$1",[p.account])
  assert.ok(Array.isArray((await f.cmd(p.account,'chat_list',f.room.id)).messages))
  await f.db.query("update public.profiles set account_status='suspended' where id=$1",[p.account])
  await assert.rejects(f.cmd(p.account,'chat_list',f.room.id),/live_not_authorized|live_join_required|live_waiting_approval_required/)

  await f.noStudents()
 }finally{await f.db.close()}
})
test('standalone media: admitted canonical Viber joins actual VibeMesh authority; unadmitted account denied',async()=>{
 const f=await fixture()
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
  assert.equal(result.role,'learner')
  assert.equal(result.peers[0].studentId,p.identity)
  assert.equal((await f.db.query('select person_identity_id from vibe_live.mesh_pilot_seats where room_id=$1 and student_id=$2',[f.room.id,p.identity])).rows[0].person_identity_id,p.identity)
  await assert.rejects(call(p.account,f.id(983)),/mesh_device_busy/)
  await f.db.query("update public.mini_creator_clearances set revoked_at=now() where profile_id=$1",[p.account])
  assert.equal((await call(p.account,f.id(982))).role,'learner')
  await f.db.query("update public.profiles set account_status='suspended' where id=$1",[p.account])
  await assert.rejects(call(p.account,f.id(982)),/mesh_denied|live_not_authorized|live_join_required|live_waiting_approval_required/)
  const host=await call(f.parent,f.id(980))
  assert.ok(!host.peers.some(peer=>peer.studentId===p.identity))

  await f.noStudents()
 }finally{await f.db.close()}
})

test('unknown age confirms once without creator clearance; known minor and restricted account cannot confirm',async()=>{
 const f=await fixture()
 try{
  const [p,q,r]=f.people
  await f.db.query("delete from public.mini_creator_clearances where profile_id=$1",[p.account])
  await f.db.query("update public.profiles set date_of_birth=null where id=$1",[p.account])
  await f.db.query("update public.profiles set date_of_birth='2015-01-01' where id=$1",[q.account])
  async function age(account,confirm=false){
   await f.db.query("select set_config('request.jwt.claim.sub',$1,false)",[account])
   await f.db.exec('set role authenticated')
   try{return (await f.db.query("select public.vibe_live_learning_age($1) state",[confirm])).rows[0].state}
   finally{await f.db.exec('reset role')}
  }
  assert.equal(await age(p.account),'confirm')
  await f.db.exec('set role anon')
  try{await assert.rejects(f.db.query('select public.vibe_live_learning_age(true)'),/permission denied/)}finally{await f.db.exec('reset role')}
  await f.db.query("update public.independent_learner_identities set account_state='guardian_review' where user_id=$1",[f.cpa])
  await assert.rejects(f.cmd(p.account,'wait_request',f.room.id),/live_not_authorized|live_learner_required/)
  assert.equal(await age(q.account,true),'blocked')
  await assert.rejects(f.cmd(q.account,'wait_request',f.room.id),/live_not_authorized|live_learner_required/)
  assert.equal(await age(p.account,true),'eligible')
  assert.equal(await age(q.account),'blocked')
  await f.db.query("update public.profiles set date_of_birth='2015-01-01' where id=$1",[p.account])
  assert.equal(await age(p.account,true),'blocked')
  await assert.rejects(f.cmd(p.account,'wait_request',f.room.id),/live_not_authorized|live_learner_required/)
  await f.db.query("update public.profiles set date_of_birth=null where id=$1",[p.account])
  assert.equal(await age(p.account),'eligible')
  assert.equal((await f.db.query("select public.mini_verified_adult($1) ok",[p.account])).rows[0].ok,false)
  await admit(f,p)
  await f.db.query("update public.profiles set account_status='suspended' where id=$1",[r.account])
  assert.equal(await age(r.account,true),'blocked')
  await assert.rejects(f.cmd(r.account,'wait_request',f.room.id),/live_not_authorized|live_learner_required/)
  await f.noStudents()
 }finally{await f.db.close()}
})
