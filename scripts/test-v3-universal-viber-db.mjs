import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { createLiveFixture } from './live-classroom-test-fixture.mjs'

// Actual canonical SQL in an isolated in-memory database, not production.
// The diagnostic mode records known failing acceptance without claiming a pass.
const results=[]
const out=process.env.V3_UNIVERSAL_REPORT||'artifacts/v3-universal-viber-db.json'
let fixture
const check=async(id,fn)=>{
 try{await fn();results.push({id,status:'PASS'})}
 catch(error){results.push({id,status:'FAIL',error:String(error.message).slice(0,250)})}
}
try{
 fixture=await createLiveFixture({publicStudio:true,learning:true})
 const {db,rpc,id,parent,otherTeacher,cpa}=fixture
 const adult=id(99),minor=id(98)
 await db.query("insert into profiles(id,account_status,role,date_of_birth) values ($1,'active',null,date '1980-01-01'),($2,'active',null,date '2018-01-01')",[adult,minor])
 await db.query("update profiles set date_of_birth=date '1980-01-01' where id in ($1,$2,$3)",[parent,otherTeacher,cpa])
 await db.query("update independent_learner_identities set age_band='adult' where user_id=$1",[cpa])
 const room=await rpc(parent,'start',null,null,{mode:'open',title:'Isolated assurance probe'},null)
 const command=(who,action,payload={})=>rpc(who,action,room.id,null,payload,null)
 const count=async who=>(await db.query('select count(*)::int as n from students where profile_id=$1',[who])).rows[0].n
 const schoolCount=async who=>(await db.query('select count(*)::int as n from school_members where profile_id=$1',[who])).rows[0].n
 await check('universal.positive-control.legacy-adult',async()=>{
  assert.equal((await command(cpa,'wait_request')).status,'pending')
 })
 await check('universal.profile-only.admission',async()=>{
  assert.equal(await count(adult),0)
  assert.equal(await schoolCount(adult),0)
  await assert.rejects(command(adult,'join'),/live_waiting_approval_required|live_not_authorized/)
  try{assert.equal((await command(adult,'wait_request')).status,'pending')}
  finally{assert.equal(await count(adult),0,'Never create an artificial student row')}
 })
 await check('universal.teacher-as-viber.admission',async()=>{
  assert.equal(await count(otherTeacher),0)
  assert.equal(await schoolCount(otherTeacher),1)
  await assert.rejects(command(otherTeacher,'join'),/live_waiting_approval_required|live_not_authorized/)
  try{assert.equal((await command(otherTeacher,'wait_request')).status,'pending')}
  finally{assert.equal(await count(otherTeacher),0,'Teacher-as-Viber must not require a student row')}
 })
 await check('universal.unapproved-minor.safeguard',async()=>{
  assert.equal(await count(minor),0)
  await assert.rejects(command(minor,'wait_request'),/live_not_authorized|live_guardian|live_age/)
  assert.equal(await count(minor),0)
 })
 await check('universal.unrelated-teacher.no-admission-authority',async()=>{
  const wait=await command(parent,'wait_list')
  const legacy=wait.requests.find(x=>x.studentId===id(34))
  assert.ok(legacy,'Positive-control waiting request must exist')
  await assert.rejects(command(otherTeacher,'wait_decide',{studentId:legacy.studentId,admit:true}),/live_not_authorized|live_teacher_required/)
 })
} catch(error){results.push({id:'universal.fixture',status:'BLOCKED',error:String(error.message).slice(0,250)})}
finally{
 if(fixture)await fixture.db.close()
 const report={scope:'DISPOSABLE_CANONICAL_SQL_FIXTURE',productionAcceptance:'UNTESTED',results}
 mkdirSync(dirname(out),{recursive:true})
 writeFileSync(out,JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(report,null,2))
}
const failed=results.filter(x=>x.status!=='PASS')
// Diagnostic CI allows only the two precisely reproduced P0 failures tracked
// under #2319. Any new failure (including safeguards or positive control) fails CI.
const known=new Set(['universal.profile-only.admission','universal.teacher-as-viber.admission'])
const unexpected=failed.filter(x=>x.status!=='FAIL'||!known.has(x.id)||x.error!=='live_not_authorized')
if(failed.length && (!process.argv.includes('--report-only')||unexpected.length)) process.exitCode=1
