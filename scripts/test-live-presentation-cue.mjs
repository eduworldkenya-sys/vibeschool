import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'
const {db,rpc,id,teacher,solo,outsider}=await createLiveFixture({learning:true,publicStudio:true})
try{
 await db.exec(readFileSync(new URL('../supabase/migrations/20261130140000_live_presentation_cue.sql',import.meta.url),'utf8'))
 const call=(who,action,room=null,version=null,payload={})=>rpc(who,action,room,version,payload,null)
 let room=await call(teacher,'start',null,null,{mode:'open',title:'Cue test',host:true})
 const sid=room.id
 await call(solo,'wait_request',sid)
 await call(teacher,'wait_decide',sid,null,{host:true,studentId:id(33),admit:true})
 await call(solo,'join',sid)
 room=await call(teacher,'get',sid,null,{host:true})
 room=await call(teacher,'publish',sid,room.version,{host:true,kind:'teach',body:'A presented page',answerKey:null})
 const promptId=room.prompt.id
 const cue={promptId,mode:'pointer',x:250,y:750}
 await assert.rejects(call(solo,'presentation_cue',sid,null,{...cue,host:true}),/not_authorized|teacher_required/)
 await assert.rejects(call(outsider,'presentation_cue',sid,null,{...cue,host:true}),/not_authorized|join_required|teacher_required/)
 await assert.rejects(call(teacher,'presentation_cue',sid,null,{...cue,x:1001,host:true}),/live_invalid_presentation_cue/)
 assert.equal((await call(teacher,'presentation_cue',sid,null,{...cue,host:true})).ok,true)
 let snapshot=await call(solo,'get',sid)
 assert.equal(snapshot.version,room.version)
 assert.deepEqual({...snapshot.presentationCue,remainingMs:0},{...cue,remainingMs:0})
 assert.ok(snapshot.presentationCue.remainingMs>0&&snapshot.presentationCue.remainingMs<=3000)
 await call(teacher,'presentation_cue',sid,null,{...cue,mode:'none',host:true})
 assert.equal((await call(solo,'get',sid)).presentationCue,null)
 await call(teacher,'presentation_cue',sid,null,{...cue,mode:'spotlight',host:true})
 assert.equal((await call(solo,'get',sid)).presentationCue.mode,'spotlight')
 await db.exec("update vibe_live.sessions set presentation_cue_at=clock_timestamp()-interval '4 seconds' where id='"+sid+"'")
 assert.equal((await call(solo,'get',sid)).presentationCue,null)
 await call(teacher,'presentation_cue',sid,null,{...cue,host:true})
 room=await call(teacher,'publish',sid,room.version,{host:true,kind:'teach',body:'Next page',answerKey:null})
 assert.equal((await call(solo,'get',sid)).presentationCue,null)
 assert.equal((await call(teacher,'presentation_cue',sid,null,{...cue,host:true})).ignored,true)
 console.log('PASS: host-only live cues, authorized Viber delivery, validation, expiry, clearing and prompt isolation')
}finally{await db.close()}
