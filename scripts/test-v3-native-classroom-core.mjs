import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runClassroomCommand,classroomRpcError} from '../lib/onlineteacherv3/classroom-commands.ts'
const account='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',room='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',device='cccccccc-cccc-4ccc-8ccc-cccccccccccc',student='dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const state=(patch={})=>({id:room,mode:'open',title:'Test',teacher:false,version:3,status:'active',participants:[],...patch})
function fixture(responses=[]){
  const calls=[]
  const invoke=async(...args)=>{calls.push(args);assert.ok(responses.length,'unexpected RPC');const next=responses.shift();if(next instanceof Error)throw next;return next}
  const run=(action,fields={})=>runClassroomCommand({expectedId:account,action,...fields},account,invoke)
  return {run,calls}
}
const reject=(promise,code)=>assert.rejects(promise,e=>e.code===code)
test('start fixes open mode, default unlisted and server-derived teacher role',async()=>{
  const f=fixture([state({teacher:true})]);const result=await f.run('start',{title:' Test '})
  assert.equal(result.role,'teacher');assert.deepEqual(f.calls,[['start',null,null,{host:true,mode:'open',groupId:null,title:'Test',discoveryVisibility:'unlisted'}]])
})
test('caller role, account or extra payload cannot control authority',async()=>{
  const f=fixture();await reject(f.run('get',{roomId:room,presenceDeviceId:device,host:true}),'INVALID_REQUEST')
  await reject(f.run('start',{title:'x',expectedId:student}),'ACCOUNT_CHANGED')
  await reject(f.run('constructor'),'UNKNOWN_ACTION');await reject(f.run('join',{roomId:'no',presenceDeviceId:device}),'INVALID_IDENTIFIER')
  assert.equal(f.calls.length,0)
})
test('waiting states do not imply membership or connection',async()=>{
  for(const phase of [null,'pending','admitted','denied']){
    const f=fixture([{status:phase}]);assert.deepEqual(await f.run('wait_status',{roomId:room}),{roomId:room,phase:phase??'not_requested'});assert.equal(f.calls.length,1)
  }
})
test('pending and denied joins never call membership mutation',async()=>{
  for(const [status,code] of [['pending','ADMISSION_REQUIRED'],[null,'ADMISSION_REQUIRED'],['denied','ADMISSION_DENIED']]){
    const f=fixture([{status}]);await reject(f.run('join',{roomId:room,presenceDeviceId:device}),code);assert.equal(f.calls.length,1)
  }
})
test('admitted join calls canonical registration, retry uses same device',async()=>{
  const f=fixture([{status:'admitted'},state(),{status:'admitted'},state()])
  for(let i=0;i<2;i++){const result=await f.run('join',{roomId:room,presenceDeviceId:device});assert.equal(result.phase,'registered');assert.equal(result.role,'viber');assert.equal(result.capabilities.end,false)}
  assert.deepEqual(f.calls[1],f.calls[3]);assert.deepEqual(f.calls[1],['join',room,null,{host:false,presenceDeviceId:device}])
})
test('wrong room, wrong mode, and forged provider role fail closed',async()=>{
  for(const [row,code] of [[state({id:student}),'ROOM_MISMATCH'],[state({mode:'tuition'}),'ROOM_MISMATCH'],[state({teacher:true}),'ACCESS_DENIED'],[state({status:'ended'}),'ROOM_ENDED']]){
    const f=fixture([{status:'admitted'},row]);await reject(f.run('join',{roomId:room,presenceDeviceId:device}),code)
  }
})
test('get derives role and terminal phase from server; does not leak provider extras',async()=>{
  for(const teacher of [true,false]){
    const f=fixture([state({teacher,privateNotes:'private',status:'ended'})]);const result=await f.run('get',{roomId:room,presenceDeviceId:device})
    assert.equal(result.role,teacher?'teacher':'viber');assert.equal(result.phase,'ended');assert.equal(result.capabilities.end,false);assert.equal('privateNotes' in result,false)
  }
})
test('Viber cannot admit, acknowledge, list waiting or end',async()=>{
  for(const [action,fields] of [['wait_decide',{studentId:student,admit:true}],['ack',{studentId:student}],['wait_list',{}],['end',{version:3}]]){
    const f=fixture([state()]);await reject(f.run(action,{roomId:room,...fields}),'ACCESS_DENIED');assert.equal(f.calls.length,1)
  }
})
test('teacher admission and target are canonical; malformed inputs cause zero RPCs',async()=>{
  const f=fixture([state({teacher:true}),{decided:true}]);assert.deepEqual(await f.run('wait_decide',{roomId:room,studentId:student,admit:true}),{roomId:room,decided:true})
  assert.deepEqual(f.calls[1],['wait_decide',room,null,{host:true,studentId:student,admit:true}])
  const bad=fixture();await reject(bad.run('wait_decide',{roomId:room,studentId:student,admit:'true'}),'INVALID_REQUEST');assert.equal(bad.calls.length,0)
})
test('waiting list keeps only canonical name, target and timestamp',async()=>{
  const f=fixture([state({teacher:true}),{requests:[{studentId:student,name:'@viber',requestedAt:'now',secret:'x'}]}])
  assert.deepEqual(await f.run('wait_list',{roomId:room}),{roomId:room,requests:[{studentId:student,name:'@viber',requestedAt:'now'}]})
})
test('hand raise/lower are Viber-only and preserve device scope',async()=>{
  for(const action of ['help','lower']){
    const f=fixture([state(),state()]);await f.run(action,{roomId:room,presenceDeviceId:device});assert.deepEqual(f.calls[1],[action,room,null,{host:false,presenceDeviceId:device}])
    const host=fixture([state({teacher:true})]);await reject(host.run(action,{roomId:room,presenceDeviceId:device}),'ACCESS_DENIED');assert.equal(host.calls.length,1)
  }
})
test('explicit leave is device scoped; read does not automatically rejoin',async()=>{
  const f=fixture([state(),{left:true},state()]);assert.equal((await f.run('leave',{roomId:room,presenceDeviceId:device})).phase,'left');assert.deepEqual(f.calls[1],['leave',room,null,{host:false,presenceDeviceId:device}])
  await f.run('get',{roomId:room,presenceDeviceId:device});assert.deepEqual(f.calls.map(x=>x[0]),['get','leave','get'])
})
test('stale end, ended room, and explicit version enforcement',async()=>{
  const stale=fixture([state({teacher:true,version:4})]);await reject(stale.run('end',{roomId:room,version:3}),'STATE_CHANGED');assert.equal(stale.calls.length,1)
  const f=fixture([state({teacher:true}),state({teacher:true,status:'ended',version:4}),state({teacher:true,status:'ended',version:4})]);assert.equal((await f.run('end',{roomId:room,version:3})).phase,'ended');assert.equal((await f.run('end',{roomId:room,version:3})).phase,'ended');assert.equal(f.calls.length,3);assert.equal(f.calls[1][2],3)
})
test('non-open and ended preflight prevents mutating a different classroom',async()=>{
  const f=fixture([state({mode:'school'})]);await reject(f.run('help',{roomId:room,presenceDeviceId:device}),'ROOM_MISMATCH');assert.equal(f.calls.length,1)
  const e=fixture([state({status:'ended'})]);await reject(e.run('help',{roomId:room,presenceDeviceId:device}),'ROOM_ENDED');assert.equal(e.calls.length,1)
})
test('provider errors are typed, never expose raw details or silently retry',async()=>{
  assert.equal(classroomRpcError({code:'42501',message:'private'}).code,'ACCESS_DENIED')
  assert.equal(classroomRpcError({message:'live_waiting_approval_required'}).code,'ADMISSION_REQUIRED')
  assert.equal(classroomRpcError({message:'live_session_closed'}).code,'ROOM_ENDED')
  assert.equal(classroomRpcError({message:'backend secret'}).code,'TEMPORARILY_UNAVAILABLE')
  const f=fixture([{status:'admitted'},classroomRpcError({message:'live_waiting_approval_required'})]);await reject(f.run('join',{roomId:room,presenceDeviceId:device}),'ADMISSION_REQUIRED');assert.equal(f.calls.length,2)
})
test('route preserves existing feature, origin, account and RPC boundaries; no legacy import',()=>{
  const route=readFileSync('app/api/onlineteacherv3/classroom/route.ts','utf8')
  for(const text of ['NEXT_PUBLIC_VIBE_LIVE_ENABLED','req.nextUrl.origin','readV3Account(client)','account.id',"rpc('vibe_live_command'",'p_class_id:null','private, no-store'])assert.ok(route.includes(text),text)
  assert.doesNotMatch(route,/components\/live-classroom|onlineteacher(?:v1|v2)\//i)
})

test('teacher roster projects canonical presence and raise hand without private content',async()=>{
  const row=state({teacher:true,participants:[{studentId:student,name:'@viber',needsHelp:true,connection:'recent',joinedAt:'joined',lastSeenAt:'seen',answer:'private',ownNote:'private'}]})
  const f=fixture([row]);const result=await f.run('get',{roomId:room,presenceDeviceId:device})
  assert.deepEqual(result.participants,[{studentId:student,name:'@viber',needsHelp:true,connection:'recent',joinedAt:'joined',lastSeenAt:'seen'}])
  const v=fixture([state({needsHelp:true,handAckAt:'ack',participants:row.participants})]);const own=await v.run('get',{roomId:room,presenceDeviceId:device})
  assert.equal(own.needsHelp,true);assert.equal(own.handAckAt,'ack');assert.equal('participants' in own,false)
  const ended=fixture([state({...row,status:'ended'})]);const closed=await ended.run('get',{roomId:room,presenceDeviceId:device});assert.equal(closed.participants[0].connection,'ended');assert.equal(closed.participants[0].needsHelp,false)
})
