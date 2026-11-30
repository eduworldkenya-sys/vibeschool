import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,rpc,id,cpa,otherTeacher}=await createLiveFixture({publicStudio:true})
const host=id(201)
try{
 await db.query("insert into profiles(id,account_status,role) values($1,'active',null)",[host])
 await db.query("update independent_learner_identities set age_band='adult' where user_id=$1",[cpa])
 // The listing is synthetic; the classroom command and admission use real migrations.
 await db.exec("create table public.online_listing_fixture(profile_id uuid primary key,display_name text); create view public.vibetutor_online_public_tutors as select * from public.online_listing_fixture")
 await db.query("insert into public.online_listing_fixture values($1,'Independent creator')",[host])
 await db.exec(readFileSync(new URL('../docs/vibetutor/online-schedule.candidate.sql',import.meta.url),'utf8'))
 async function schedule(who,action,event=null,payload={}){
  await db.exec("set role authenticated")
  try{
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who])
   return (await db.query("select public.vibetutor_online_schedule($1,$2,$3::jsonb) as result",[action,event,JSON.stringify(payload)])).rows[0].result
  }finally{await db.exec('reset role')}
 }
 const start=new Date(Date.now()+120000)
 const end=new Date(+start+2400000)
 const details={title:'Photography for everyone',description:'A public class',starts_at:start.toISOString(),ends_at:end.toISOString()}
 const event=(await schedule(host,'create',null,details)).id
 assert.deepEqual(await schedule(cpa,'my_rsvps'),[])
 await assert.rejects(schedule(host,'rsvp',event),/not_authorized/)
 assert.equal((await schedule(cpa,'rsvp',event)).saved,true)
 await schedule(cpa,'rsvp',event)
 assert.deepEqual(await schedule(cpa,'my_rsvps'),[event])
 assert.deepEqual(await schedule(otherTeacher,'my_rsvps'),[])
 await schedule(otherTeacher,'unrsvp',event)
 assert.deepEqual(await schedule(cpa,'my_rsvps'),[event])
 await db.exec('set role authenticated')
 try{await assert.rejects(db.query('select * from vibe_live.online_class_rsvps'),/permission denied/)}
 finally{await db.exec('reset role')}
 assert.equal((await schedule(cpa,'unrsvp',event)).saved,false)
 assert.deepEqual(await schedule(cpa,'my_rsvps'),[])
 await schedule(cpa,'rsvp',event)
 await assert.rejects(schedule(otherTeacher,'start',event),/not_authorized/)
 const room=(await schedule(host,'start',event)).room_id
 assert.ok(room)
 assert.equal((await schedule(host,'start',event)).room_id,room)
 const state=await rpc(host,'get',room,null,{host:true},null)
 assert.equal(state.title,details.title)
 assert.equal(state.mode,'open')
 assert.equal(state.teacher,true)
 assert.equal(new Date((await db.query('select expires_at from vibe_live.sessions where id=$1',[room])).rows[0].expires_at).getTime(),end.getTime())
 assert.equal((await schedule(cpa,'join_link',event)).room_id,room)
 await assert.rejects(rpc(cpa,'join',room,null,{},null),/live_waiting_approval_required/)
 assert.equal((await rpc(cpa,'wait_request',room,null,{},null)).status,'pending')
 const waiting=await rpc(host,'wait_list',room,null,{host:true},null)
 assert.equal(waiting.requests.length,1)
 await rpc(host,'wait_decide',room,null,{host:true,studentId:waiting.requests[0].studentId,admit:true},null)
 assert.equal((await rpc(cpa,'join',room,null,{},null)).teacher,false)
 const current=await rpc(host,'get',room,null,{host:true},null)
 await rpc(host,'end',room,current.version,{host:true},null)
 await assert.rejects(schedule(cpa,'join_link',event),/not_live/)
 assert.deepEqual(await schedule(cpa,'my_rsvps'),[])
 await assert.rejects(schedule(host,'start',event),/room_closed/)
 console.log('PASS: scheduled public class with role-neutral host, real canonical room, expiry, waiting room, learner admission and end')
}finally{await db.close()}
