import './test-v3-studio-portable.mjs'
import './test-v3-studio-portable-shell.mjs'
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
test('V3 live activity adapter validates and delegates only canonical quiz/poll actions',async()=>{
  const calls=[]
  let current={id:sid,mode:'open',teacher:true,status:'active',version:4,prompt:null}
  const invoke=async(action,room,version,payload)=>{calls.push({action,room,version,payload});if(action==='get')return current;if(action==='publish')current={...current,version:5,prompt:{id:rid,kind:payload.kind,body:payload.body,answerKey:payload.answerKey,revealed:false}};if(action==='reveal')current={...current,version:6,prompt:{...current.prompt,revealed:true}};return current}
  const body='What is 1/2?\nA. One half\nB. One quarter'
  await assert.rejects(runStudioCommand({action:'activity_start',roomId:sid,version:4,requestId:rid,kind:'quiz',body,answerKey:'C. Other'},invoke),/correct quiz option/)
  assert.equal(calls.filter(x=>x.action==='publish').length,0)
  const launched=await runStudioCommand({action:'activity_start',roomId:sid,version:4,requestId:rid,kind:'quiz',body,answerKey:'A. One half'},invoke)
  assert.equal(calls.at(-1).action,'publish')
  assert.equal(calls.at(-1).payload.host,true)
  assert.equal(calls.at(-1).payload.kind,'quiz')
  assert.equal(launched.prompt.kind,'quiz')
  calls.length=0
  await runStudioCommand({action:'activity_get',roomId:sid},invoke)
  assert.equal(calls.map(x=>x.action).join(','),'get')
  calls.length=0
  const closed=await runStudioCommand({action:'activity_end',roomId:sid,version:5},invoke)
  assert.equal(calls.at(-1).action,'reveal')
  assert.equal(closed.prompt.kind,'quiz')
  await assert.rejects(runStudioCommand({action:'activity_start',roomId:sid,version:4,requestId:rid,kind:'poll',body:'Question\nA. Yes\nB. No',answerKey:'A. Yes'},invoke),/Polls do not have a correct answer/)
  await assert.rejects(runStudioCommand({action:'activity_start',roomId:sid,version:4,requestId:rid,kind:'quiz',body:'Question\nA. Yes',answerKey:'A. Yes'},invoke),/at least two options/)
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

test('V3 activity start, response results and close use canonical room state and isolate outsiders',async()=>{
  const {db,rpc,id,teacher,solo,outsider}=await createLiveFixture({learning:true,publicStudio:true})
  try{
    const transport=who=>(action,room,version,payload)=>rpc(who,action,room,version,payload,null)
    const host=transport(teacher)
    let room=await runStudioCommand({action:'start',title:'Live quiz'},host)
    const roomId=room.id
    await rpc(solo,'wait_request',roomId,null,{},null)
    await rpc(teacher,'wait_decide',roomId,null,{host:true,studentId:id(33),admit:true},null)
    await rpc(solo,'join',roomId,null,{},null)
    room=await runStudioCommand({action:'get',roomId},host)
    const body='What is 1/2?\nA. One half\nB. One quarter'
    let activity=await runStudioCommand({action:'activity_start',roomId,version:room.version,requestId:rid,kind:'quiz',body,answerKey:'A. One half'},host)
    assert.equal(activity.prompt.kind,'quiz')
    const learner=await rpc(solo,'get',roomId,null,{},null)
    await rpc(solo,'answer',roomId,learner.version,{promptId:learner.prompt.id,body:'B. One quarter'},null)
    room=await runStudioCommand({action:'activity_get',roomId},host)
    assert.equal(room.participants.filter(p=>p.answer==='B. One quarter').length,1)
    activity=await runStudioCommand({action:'activity_end',roomId,version:room.version},host)
    assert.equal(activity.prompt.revealed,true)
    assert.equal(activity.prompt.answerKey,'A. One half')
    await assert.rejects(runStudioCommand({action:'activity_get',roomId},transport(outsider)),/Open classroom access|required|not_authorized|join_required/)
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

test('approved Studio material projection round-trips private notes, Canvas objects and prepared image references',async()=>{
  const {v3MaterialProjection,v3MaterialToDecks,v3MaterialWorkspace}=await import('../lib/onlineteacherv3/studio-materials-model.mjs')
  const imageBoard=encodeBoard({...emptyBoard(),objects:[{id:'image-1',kind:'image',x:10,y:10,w:100,h:90,angle:0,color:'#1865c0',stroke:2,preparedImage:{hash:'a'.repeat(64),mime:'image/png',fit:'contain'}}]})
  assert.ok(imageBoard)
  const make=(title='',body='')=>({title,body,objects:[],ink:[],notes:'',minutes:0,theme:'paper',layout:'text',diagram:'none'})
  const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  const text=s=>s.replace(/<br>/g,'\n').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
  const source={id:sid,revision:2,title:'A real lesson',slides:[{title:'Fractions',body:visualSlideBody(imageBoard),notes:'Private note',theme:'paper',layout:'wide',font:'normal',diagram:'none'},{title:'Plain',body:'a < b\nc',notes:'VSLIDENOTES1:{"text":"Teacher only","minutes":5,"file":{"hash":"'+('b'.repeat(64))+'","mime":"image/png"}}'}],boardPages:[board,'']}
  const decks=v3MaterialToDecks(source,make,escape)
  const payload=v3MaterialProjection(decks.presentation,decks.boards,text)
  assert.equal(payload.slides[0].body,source.slides[0].body)
  assert.equal(payload.slides[0].notes,'Private note')
  assert.equal(payload.slides[1].body,source.slides[1].body)
  assert.deepEqual(JSON.parse(payload.slides[1].notes.slice(13)),JSON.parse(source.slides[1].notes.slice(13)))
  assert.deepEqual(payload.boardPages,source.boardPages)
  assert.deepEqual(v3MaterialWorkspace(payload).slides,payload.slides)
  assert.throws(()=>v3MaterialProjection({...decks.presentation,slides:[{...make('A','<b>Formatted</b>')}]},decks.boards,text),/canonical Canvas/)
})

test('approved shell composes actual cloud material client without altering the approved markup',async()=>{
  const {bindV3CreatorShell}=await import('../lib/onlineteacherv3/creator-shell-source.ts')
  const source=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8')
  const composed=bindV3CreatorShell(source)
  for(const script of composed.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))new Function(script[1])
  assert.match(composed,/v3LiveCall\('materials_save'/)
  assert.match(composed,/v3LiveCall\('materials_get'/)
  assert.match(composed,/v3LiveCall\('materials_list'/)
  assert.match(composed,/v3LiveCall\('workspace_save'/)
  assert.match(composed,/saved\.revision!==revision\+1/)
  assert.match(composed,/delete out\.v3StoredNotes/)
})

test('actual canonical materials SQL retains slides, boards, private notes and optimistic revision across clients',async()=>{
  const {db,rpc,teacher,outsider}=await createLiveFixture({learning:true,publicStudio:true})
  try{
    const transport=who=>(action,room,version,payload)=>rpc(who,action,room,version,payload,null)
    const save={action:'materials_save',materialId:sid,revision:0,title:'Persistent lesson',slides:[{title:'Fractions',body:visualSlideBody(board),notes:'PRIVATE NOTE'}],boardPages:[board,'']}
    const first=await runStudioCommand(save,transport(teacher))
    assert.equal(first.revision,1)
    const listed=await runStudioCommand({action:'materials_list'},transport(teacher))
    assert.equal(listed.materials.find(x=>x.id===sid).boardCount,2)
    const second=await runStudioCommand({action:'materials_get',materialId:sid},transport(teacher))
    assert.deepEqual(second.slides,save.slides)
    assert.deepEqual(second.boardPages,save.boardPages)
    await assert.rejects(runStudioCommand(save,transport(teacher)),/conflict/)
    await assert.rejects(runStudioCommand({action:'materials_get',materialId:sid},transport(outsider)),/not_authorized|not_found|material_missing|teacher_required|access|required/)
    await assert.rejects(runStudioCommand({...save,revision:1},transport(outsider)),/not_authorized|not_found|material_missing|teacher_required|access|required/)
  }finally{await db.close()}
})

test('approved Studio attaches an immutable resource without changing private notes',async()=>{
 const {v3SetSlideResource,v3SlideResource,v3SlideProjection}=await import('../lib/onlineteacherv3/studio-materials-model.mjs')
 const ref={hash:'a'.repeat(64),mime:'application/pdf'}
 const slide={title:'Lesson',body:'Content',notes:'Private teacher note',minutes:3}
 v3SetSlideResource(slide,ref)
 assert.deepEqual(v3SlideResource(slide),ref)
 const stored=JSON.parse(v3SlideProjection(slide,x=>x).notes.slice(13))
 assert.equal(stored.text,'Private teacher note');assert.equal(stored.minutes,3);assert.deepEqual(stored.file,ref)
 assert.throws(()=>v3SetSlideResource(slide,{hash:'../bad',mime:'text/html'}),/Invalid private resource/)
})

test('Studio resource requests pin the account and duplicate retries reuse the same operation',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/studio-materials-shell.js',import.meta.url),'utf8')
 const api=readFileSync(new URL('../app/api/onlineteacherv3/resources/route.ts',import.meta.url),'utf8')
 assert.ok(api.includes("query.get('expectedOwner')!==account.id"))
 assert.ok(api.includes("input.expectedOwner!==account.id"))
 const code=source.slice(source.indexOf('function v3ResourceURL('),source.indexOf('const v3ResourcesOpen='))
 assert.ok(code.includes('async function v3DuplicateResource'))
 let owner='owner-a',attempt=0
 const calls=[],file={id:'file-a',hash:'a'.repeat(64),mime:'image/png'}
 const result={ok:true,id:'copy-a',hash:file.hash,mime:file.mime,filename:'Copy.png',archivedAt:null}
 const fetch=async(url,options)=>{
   calls.push({url,body:options.body?JSON.parse(options.body):null})
   if(++attempt===1)throw Error('Lost response')
   if(attempt===4)owner='owner-b'
   return {ok:true,json:async()=>result}
 }
 const make=new Function('v3ResourceOwner','fetch','crypto','v3ResourceCopies',code+';return {v3ResourceRequest,v3DuplicateResource,v3ResourceURL}')
 const client=make(()=>owner,fetch,{randomUUID:()=>String(attempt+1)},new Map())
 await assert.rejects(client.v3DuplicateResource(owner,file,'Copy.png'),/Lost response/)
 await client.v3DuplicateResource(owner,file,'Copy.png')
 assert.equal(calls[0].body.operationId,calls[1].body.operationId)
 assert.equal(calls[0].body.expectedOwner,'owner-a')
 assert.equal(new URL(calls[0].url,'https://example.invalid').searchParams.get('expectedOwner'),'owner-a')
 await client.v3DuplicateResource(owner,file,'Copy.png')
 assert.notEqual(calls[2].body.operationId,calls[1].body.operationId)
 await assert.rejects(client.v3ResourceRequest('?quota=true',null,'owner-a'),/Account changed/)
 await assert.rejects(client.v3ResourceRequest('',{action:'archive',id:file.id},'owner-a'),/Account changed/)
 assert.equal(calls.length,4)
})

test('Studio upload embeds the canonical authenticated uploader and accepts only its own completion message',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/studio-materials-shell.js',import.meta.url),'utf8')
 const uploadPage=readFileSync(new URL('../app/onlineteacherv3/resources/upload/page.tsx',import.meta.url),'utf8')
 const client=readFileSync(new URL('../components/live-classroom/PrivateResourceUpload.tsx',import.meta.url),'utf8')
 assert.ok(uploadPage.includes('expectedOwner!==account.id'))
 assert.ok(client.includes('await uploadStudioFile(file,ownerId)'))
 assert.ok(client.includes('window.parent.postMessage'))
 assert.ok(source.includes("frame.src='/onlineteacherv3/resources/upload?'"))
 assert.ok(source.includes('v3ReleaseResourceUpload()'))
 const start=source.indexOf('function v3ResourceUploadMessage('),end=source.indexOf('\nfunction v3ResourceOwner()',start)
 assert.ok(start>=0&&end>start)
 const accept=new Function(source.slice(start,end)+';return v3ResourceUploadMessage')()
 const frame={contentWindow:{}},origin='https://example.invalid',owner='account-a'
 const message={origin,source:frame.contentWindow,data:{type:'v3-private-resource-uploaded',ownerId:owner}}
 assert.equal(accept(message,frame,owner,origin),true)
 assert.equal(accept({...message,origin:'https://other.invalid'},frame,owner,origin),false)
 assert.equal(accept({...message,source:{}},frame,owner,origin),false)
 assert.equal(accept({...message,data:{...message.data,ownerId:'account-b'}},frame,owner,origin),false)
})

test('embedded resource uploader rejects cross-origin ancestors and confirms stored bytes before acknowledging metadata',()=>{
 const source=readFileSync(new URL('../components/live-classroom/PrivateResourceUpload.tsx',import.meta.url),'utf8')
 const studio=readFileSync(new URL('../components/live-classroom/LiveStudioFiles.tsx',import.meta.url),'utf8')
 const start=source.indexOf('function isTrustedUploadFrame('),end=source.indexOf('\n/**',start)
 assert.ok(start>=0&&end>start)
 const check=new Function(source.slice(start,end).replace('frame:Window','frame')+';return isTrustedUploadFrame')()
 const origin='https://example.invalid'
 const same={location:{origin}}
 same.parent=same;same.top=same
 assert.equal(check(same),true)
 const other={location:{origin:'https://other.invalid'}}
 assert.equal(check({...same,parent:other,top:other}),false)
 assert.equal(check({...same,parent:same,top:other}),false)
 const hostile={get location(){throw Error('Cross-origin frame')}}
 assert.equal(check({...same,parent:hostile}),false)
 const uploader=studio.slice(studio.indexOf('export async function uploadStudioFile'),studio.indexOf('export async function validateStudioFiles'))
 assert.ok(uploader.includes('await savePrivateResource('))
 assert.ok(uploader.includes('validStudioFile(ref)'))
 const shared=readFileSync(new URL('../lib/live/private-resource-library.mjs',import.meta.url),'utf8')
 const upload=shared.slice(shared.indexOf('export async function savePrivateResource'))
 assert.ok(upload.includes('await readPrivateResource(storage,owner,ref)'))
 assert.ok(upload.includes("mutatePrivateResource(libraryCall,'register'"))
 assert.ok(upload.indexOf('await readPrivateResource(storage,owner,ref)')<upload.indexOf("mutatePrivateResource(libraryCall,'register'"))
 assert.ok(upload.includes('entry.hash!==ref.hash||entry.mime!==ref.mime'))
})
