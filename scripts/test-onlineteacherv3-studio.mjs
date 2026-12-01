import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {runStudioCommand} from '../lib/onlineteacherv3/studio-commands.ts'
import {decodeSlide,visualSlideBody} from '../components/live-classroom/LiveSlideProtocol.ts'
import {encodeBoard,emptyBoard} from '../components/live-classroom/LiveBoardProtocol.ts'
import {createLiveFixture} from './live-classroom-test-fixture.mjs'

const sid='00000000-0000-4000-8000-000000000001',rid='00000000-0000-4000-8000-000000000002'
const board=encodeBoard({...emptyBoard(),objects:[{id:'shape-1',kind:'rectangle',x:20,y:20,w:80,h:40,angle:0,color:'#1865c0',stroke:2}]})
test('transport rejects arbitrary commands and other classroom modes',async()=>{
  let calls=0
  const invoke=async()=>{calls++;return {id:sid,mode:'school',teacher:true}}
  await assert.rejects(runStudioCommand({action:'anything'},invoke),/Unknown studio action/)
  assert.equal(calls,0)
  await assert.rejects(runStudioCommand({action:'workspace_get',roomId:sid},invoke),/Open classroom access required/)
  assert.equal(calls,1)
})
test('canonical public slide and board projection excludes private notes and foreign fields',async()=>{
  const calls=[]
  const invoke=async(action,room,version,payload)=>{calls.push({action,room,version,payload});return action==='get'?{id:sid,mode:'open',teacher:true}:{ok:true}}
  await runStudioCommand({action:'publish_slide',roomId:sid,version:2,requestId:rid,number:1,total:1,slide:{title:'Fractions',body:visualSlideBody(board),notes:'PRIVATE',answerKey:'SECRET'}},invoke)
  const sent=calls.at(-1)
  assert.equal(sent.action,'publish')
  assert.equal(sent.payload.answerKey,null)
  assert.equal(sent.payload.host,true)
  assert.equal(decodeSlide(sent.payload.body).title,'Fractions')
  assert.ok(!sent.payload.body.includes('PRIVATE')&&!sent.payload.body.includes('SECRET'))
  await runStudioCommand({action:'publish_board',roomId:sid,version:2,requestId:rid,board},invoke)
  assert.equal(calls.at(-1).payload.body,board)
  await assert.rejects(runStudioCommand({action:'publish_board',roomId:sid,version:2,requestId:rid,board:'bad'},invoke),/Invalid board/)
  await assert.rejects(runStudioCommand({action:'presentation_cue',roomId:sid,promptId:rid,mode:'pointer',x:1001,y:0},invoke),/Invalid version or position/)
})
test('actual canonical SQL: V3 host saves and reloads a private draft, publishes to a separate Viber, controls cue and blank',async()=>{
  const {db,rpc,id,teacher,solo,outsider}=await createLiveFixture({learning:true,publicStudio:true})
  try{
    for(const name of ['20261130140000_live_presentation_cue.sql','20261130140100_live_presentation_cue_blank.sql'])await db.exec(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'))
    const transport=who=>(action,room,version,payload)=>rpc(who,action,room,version,payload,null)
    const host=transport(teacher),viewer=transport(solo)
    let room=await runStudioCommand({action:'start',title:'V3 fractions'},host)
    assert.equal(room.mode,'open')
    const roomId=room.id
    await rpc(solo,'wait_request',roomId,null,{},null)
    await rpc(teacher,'wait_decide',roomId,null,{host:true,studentId:id(33),admit:true},null)
    await rpc(solo,'join',roomId,null,{},null)
    room=await runStudioCommand({action:'get',roomId},host)
    const slide={title:'Fractions',body:'One half',notes:'PRIVATE PRESENTER NOTE'}
    const draft={board:'',boardPages:[''],boardPage:0,slides:[slide],slideIndex:0,mode:'teach',body:'',key:'',clock:'0:00',composers:{}}
    assert.equal((await runStudioCommand({action:'workspace_get',roomId},host)).revision,0)
    const saved=await runStudioCommand({action:'workspace_save',roomId,revision:0,draft},host)
    assert.equal(saved.revision,1)
    assert.equal((await runStudioCommand({action:'workspace_get',roomId},host)).draft.slides[0].notes,slide.notes)
    await assert.rejects(runStudioCommand({action:'workspace_save',roomId,revision:0,draft},host),/conflict/)
    await assert.rejects(runStudioCommand({action:'workspace_get',roomId},viewer),/Open classroom access|required|not_authorized|teacher_required/)
    room=await runStudioCommand({action:'get',roomId},host)
    room=await runStudioCommand({action:'publish_slide',roomId,version:room.version,requestId:rid,slide,number:1,total:1},host)
    const snapshot=await rpc(solo,'get',roomId,null,{},null)
    assert.equal(decodeSlide(snapshot.prompt.body).body,'One half')
    assert.ok(!JSON.stringify(snapshot).includes(slide.notes))
    await runStudioCommand({action:'presentation_cue',roomId,promptId:room.prompt.id,mode:'pointer',x:250,y:750},host)
    assert.equal((await rpc(solo,'get',roomId,null,{},null)).presentationCue.mode,'pointer')
    await runStudioCommand({action:'presentation_blank',roomId,version:room.version,promptId:room.prompt.id,blank:true},host)
    assert.equal((await rpc(solo,'get',roomId,null,{},null)).presentationBlank,true)
    room=await runStudioCommand({action:'get',roomId},host)
    room=await runStudioCommand({action:'publish_board',roomId,version:room.version,requestId:sid,board},host)
    assert.equal((await rpc(solo,'get',roomId,null,{},null)).prompt.body,board)
    assert.equal((await rpc(solo,'get',roomId,null,{},null)).presentationBlank,false)
    await assert.rejects(runStudioCommand({action:'get',roomId},transport(outsider)),/Open classroom access|required|not_authorized|join_required/)
  }finally{await db.close()}
})

test('host chat and waiting room controls use validated canonical actions',async()=>{
  const calls=[]
  const invoke=async(action,room,version,payload)=>{calls.push({action,room,version,payload});return action==='get'?{id:sid,mode:'open',teacher:true}:{}}
  await runStudioCommand({action:'chat_list',roomId:sid},invoke)
  await runStudioCommand({action:'wait_list',roomId:sid},invoke)
  await runStudioCommand({action:'chat_send',roomId:sid,body:'  Hello Vibers  ',requestId:rid},invoke)
  await runStudioCommand({action:'chat_toggle',roomId:sid,enabled:false},invoke)
  await runStudioCommand({action:'wait_decide',roomId:sid,studentId:rid,admit:true},invoke)
  assert.deepEqual(calls.filter(x=>x.action!=='get').map(x=>x.action),['chat_list','wait_list','chat_send','chat_toggle','wait_decide'])
  assert.equal(calls.find(x=>x.action==='chat_send').payload.body,'Hello Vibers')
  assert.equal(calls.find(x=>x.action==='wait_decide').payload.admit,true)
  await assert.rejects(runStudioCommand({action:'chat_send',roomId:sid,body:' ',requestId:rid},invoke),/1–500 characters/)
  await assert.rejects(runStudioCommand({action:'wait_decide',roomId:sid,studentId:'bad',admit:true},invoke),/Invalid identifier/)
})
