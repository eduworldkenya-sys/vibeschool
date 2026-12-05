import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {runStudioCommand} from '../lib/onlineteacherv3/studio-commands.ts'
import {encodeBoard,emptyBoard} from '../components/live-classroom/LiveBoardProtocol.ts'
import {encodeSlide,encodeDemo,encodeMultiDemo,visualSlideBody,decodeSlide} from '../components/live-classroom/LiveSlideProtocol.ts'

const roomId='00000000-0000-4000-8000-000000000011'
const promptId='00000000-0000-4000-8000-000000000012'
const otherPrompt='00000000-0000-4000-8000-000000000013'
const otherRoom='00000000-0000-4000-8000-000000000014'
const board=n=>encodeBoard({...emptyBoard(),objects:n?[{id:'line-1',kind:'rectangle',x:20,y:20,w:n,h:40,angle:0,color:'#1865c0',stroke:2}]:[]})
const first=board(0),second=board(80),third=board(90)
assert.ok(first&&second&&third&&first!==second&&second!==third)
const authority=(body=first,extra={})=>({id:roomId,mode:'open',teacher:true,status:'active',version:4,presentedPromptId:promptId,presentationBlank:false,prompt:{id:promptId,kind:'board',body},...extra})
const request=(extra={})=>({action:'board_update',roomId,version:4,promptId,expectedBody:first,board:second,...extra})
function transport(initial){
 const calls=[]
 const invoke=async(action,room,version,payload)=>{
   calls.push({action,room,version,payload})
   return action==='get'?initial:authority(payload.body,{version:version+1})
 }
 return {calls,invoke}
}
test('V3 uses the canonical board_update RPC, not another publish',async()=>{
 const {calls,invoke}=transport(authority())
 const result=await runStudioCommand(request(),invoke)
 assert.equal(result.prompt.body,second)
 assert.deepEqual(calls.map(c=>c.action),['get','board_update'])
 assert.deepEqual(calls[1],{action:'board_update',room:roomId,version:4,payload:{promptId,expectedBody:first,body:second,host:true}})
})
test('lost response is idempotent and makes no new mutation',async()=>{
 const {calls,invoke}=transport(authority(second,{version:9}))
 const result=await runStudioCommand(request(),invoke)
 assert.equal(result.version,9)
 assert.deepEqual(calls.map(c=>c.action),['get'])
})
test('reject unowned, institutional, paused, blank, changed prompt, stale body/version and invalid pages',async()=>{
 const invalid=[
  [authority(first,{teacher:false}),request()],
  [authority(first,{mode:'school'}),request()],
  [authority(first,{id:otherRoom}),request()],
  [authority(first,{status:'paused'}),request()],
  [authority(first,{status:'ended'}),request()],
  [authority(first,{presentationBlank:true}),request()],
  [authority(first,{presentedPromptId:otherPrompt}),request()],
  [authority(first,{prompt:{id:promptId,kind:'teach',body:first}}),request()],
  [authority(third),request()],
  [authority(first,{version:5}),request()],
  [authority(),request({board:'invalid'})],
  [authority(),request({expectedBody:'invalid'})],
  [authority(),request({board:encodeBoard({...emptyBoard(),page:2,total:2})})]
 ]
 for(const [initial,req] of invalid){
  const {calls,invoke}=transport(initial)
  await assert.rejects(runStudioCommand(req,invoke))
  assert.ok(calls.every(c=>c.action==='get'))
 }
})

// Execute the actual shell functions with a bounded transport fixture.
// This tests queue/authority behavior, not the rendering engine or production.
const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
const start=source.indexOf('presentCurrent=async function(){')
const end=source.indexOf('\nfunction v3CloseRefresh()',start)
const tail=source.indexOf('// A board remains private until the teacher explicitly publishes it.')
assert.ok(start>=0&&end>start&&tail>end)
function shell(model=null,plainSlide=null){
 let current=model?modelAuthority(model):authority(),draft=model||first,allowPublish=true,failNext=false,failGet=false,nextDelay=null,serial=0,publishReply='full'
 const calls=[],toasts=[],outputs=[],button={textContent:'',setAttribute(){},title:'',innerHTML:''}
 const timers=new Map()
 const context=vm.createContext({
  session:{roomId,paused:false,version:4,boards:new Set(),slides:new Set()},
  surface:model||plainSlide?'slides':'board',view:'draft',studioMode:'live',programBlank:false,programCue:'none',
  program:null,P:{hidden:true},idx:0,deck:{slides:[{id:'page-1',title:'Private board',notes:'PRIVATE NOTES'}]},
  v3PresentBusy:false,v3CuePrompt:null,creatorContent:null,structuredClone,crypto,
  isRoomId:v=>typeof v==='string'&&v.length===36,
  v3RoomId:()=>context.session.roomId,
  v3CanvasKey:()=>context.surface+':'+context.deck.slides[context.idx].id,
  cur:()=>context.deck.slides[context.idx],
  pubSlide:s=>({id:s.id,title:s.title}),plain:x=>x,
  creatorSnapshot:()=>plainSlide??({kind:model?'slide':'board',body:draft}),
  v3TrackVersion:r=>{context.session.version=r.version},
  syncOutput:()=>outputs.push(context.program?.v3CanvasSnapshot?.body),
  v3LiveCall:async(action,payload)=>{
   calls.push({action,payload:structuredClone(payload)})
   if(action==='get'){if(failGet)throw Error('offline');return structuredClone(current)}
   if(action==='publish_board'||action==='publish_slide'){
    if(!allowPublish)throw Error('denied')
    current=plainSlide?modelAuthority(encodeSlide(payload.slide,payload.number,payload.total),{version:current.version+1}):model?modelAuthority(payload.slide.body,{version:current.version+1}):authority(payload.board,{version:current.version+1})
    if(publishReply==='lost')throw Error('lost response')
    if(publishReply==='incomplete')return {version:current.version}
    if(publishReply==='wrong')current={...current,prompt:{...current.prompt,body:'wrong body'}}
    return structuredClone(current)
   }
   if(action==='board_update'||action==='slide_update'){
    if(failNext){failNext=false;throw Error('stale')}
    if(nextDelay){const wait=nextDelay;nextDelay=null;await wait}
    if(payload.version!==current.version||payload.roomId!==current.id||payload.promptId!==current.prompt.id||payload.expectedBody!==current.prompt.body||current.status!=='active'||current.presentationBlank)throw Error('conflict')
    current={...current,version:current.version+1,prompt:{...current.prompt,body:model?payload.slide:payload.board}}
    return structuredClone(current)
   }
   throw Error('unexpected action')
  },
  setTimeout:fn=>{const id=++serial;timers.set(id,fn);return id},clearTimeout:id=>timers.delete(id),
  v3CanvasStore(){},render(){},updateMode(){},renderFooter(){},
  logEvent(){},ico:()=>'',toast:s=>toasts.push(s),uStatus:s=>toasts.push(s),$:()=>button,
  window:{addEventListener(){}}
 })
 vm.runInContext(source.slice(start,end)+'\n'+source.slice(tail),context)
 return {context,calls,toasts,outputs,button,
  setDraft(value){draft=value;vm.runInContext('v3CanvasStore({})',context)},
  state(){return vm.runInContext('v3BoardLink',context)},
  setAuthority(value){current=value},
  failNext(){failNext=true},failGet(value){failGet=value},publishReply(value){publishReply=value},
  delay(promise){nextDelay=promise},
  publish(){return vm.runInContext('presentCurrent()',context)},
  flush(){return vm.runInContext('clearTimeout(v3BoardTimer);v3BoardTimer=0;v3BoardFlush()',context)}
 }
}
test('explicit Share board keeps editor live; writes coalesce and public output follows acknowledged body',async()=>{
 const s=shell()
 s.setDraft(second);await s.flush();assert.equal(s.calls.length,0)
 await s.publish()
 assert.equal(s.context.view,'draft')
 assert.equal(s.state().body,second)
 assert.equal(s.calls[0].action,'publish_board')
 assert.ok(!JSON.stringify(s.calls).includes('PRIVATE NOTES'))
 s.setDraft(first);s.setDraft(third);await s.flush()
 assert.deepEqual(s.calls.map(c=>c.action),['publish_board','board_update'])
 assert.equal(s.calls[1].payload.expectedBody,second)
 assert.equal(s.calls[1].payload.board,third)
 assert.equal(s.outputs.at(-1),third)
 assert.equal(s.state().body,third)
 assert.equal(s.button.textContent,'Board live')
})
test('in-flight edits remain queued, including undo to the earlier board',async()=>{
 const s=shell();await s.publish()
 let release
 s.delay(new Promise(resolve=>{release=resolve}))
 s.setDraft(second);const firstWrite=s.flush()
 s.setDraft(third);s.setDraft(first)
 assert.equal(s.state().pending,first)
 release();await firstWrite
 assert.equal(s.state().body,second)
 await s.flush();assert.equal(s.state().body,first)
 assert.deepEqual(s.calls.filter(c=>c.action==='board_update').map(c=>c.payload.board),[second,first])
})
test('retry stale version once; conflicting shared prompt cannot be overwritten',async()=>{
 const s=shell();await s.publish()
 s.setAuthority(authority(first,{version:8}))
 s.failNext();s.setDraft(second);await s.flush()
 assert.equal(s.state().body,second)
 assert.deepEqual(s.calls.map(c=>c.action),['publish_board','board_update','get','board_update'])
 s.setAuthority(authority(second,{version:10,presentedPromptId:otherPrompt,prompt:{id:otherPrompt,kind:'board',body:second}}))
 s.setDraft(third);await s.flush()
 assert.equal(s.state(),null)
 assert.match(s.toasts.at(-1),/edits are private/)
})
test('network failure retains local changes; retry can recover',async()=>{
 const s=shell();await s.publish();s.failNext();s.failGet(true)
 s.setDraft(second);await s.flush()
 assert.equal(s.state().pending,second)
 assert.equal(s.state().failed,true)
 assert.equal(s.button.textContent,'Retry board')
 s.failGet(false);await s.publish();await s.flush()
 assert.equal(s.state().body,second)
})
test('leaving board, pause, preview, hidden product and other room prevent automatic disclosure',async()=>{
 for(const modify of [
  c=>{c.surface='slides'},
  c=>{c.session.paused=true},
  c=>{c.view='preview'},
  c=>{c.programBlank=true},
  c=>{c.P.hidden=false},
  c=>{c.session.roomId=otherRoom},
  c=>{c.deck.slides.push({id:'page-2'});c.idx=1}
 ]){
  const s=shell();await s.publish();s.setDraft(second);modify(s.context)
  await s.flush();assert.equal(s.state(),null)
  assert.equal(s.calls.filter(c=>c.action==='board_update').length,0)
 }
})

// Real portable model encodings and canonical object model projection.
const modelSlide=(a,b,kind='visual',number=1,total=1)=>{
 const demo={kind:'business-profit',a,b}
 const body=kind==='single'?encodeDemo(demo):kind==='multi'?encodeMultiDemo([{id:'profit',demo}]):visualSlideBody(encodeBoard({...emptyBoard(),objects:[{id:'profit',kind:'diagram',x:20,y:20,w:150,h:85,angle:0,color:'#1865c0',stroke:3,demo}]}))
 return encodeSlide({title:'Accounting profit',body,notes:'PRIVATE SCRIPT'},number,total)
}
function modelAuthority(body,extra={}){
 return authority(body,{prompt:{id:promptId,kind:'teach',body},...extra})
}
test('native single, multi and canonical canvas models use the authorized slide_update command',async()=>{
 for(const kind of ['single','multi','visual']){
  const before=modelSlide(5000,3000,kind),after=modelSlide(7000,3000,kind)
  assert.ok(before&&after)
  const {calls,invoke}=transport(modelAuthority(before))
  await runStudioCommand({action:'slide_update',roomId,version:4,promptId,expectedBody:before,slide:after},invoke)
  assert.deepEqual(calls[1],{action:'slide_update',room:roomId,version:4,payload:{promptId,expectedBody:before,body:after,host:true}})
  assert.ok(!JSON.stringify(calls).includes('PRIVATE SCRIPT'))
 }
})
test('model command rejects ordinary slides, malformed payloads, unauthorized prompts and changed positions',async()=>{
 const before=modelSlide(5000,3000),after=modelSlide(7000,3000)
 const ordinary=encodeSlide({title:'Private draft',body:'No teaching model'},1,1)
 for(const [initial,extra] of [
  [modelAuthority(before,{teacher:false}),{}],
  [modelAuthority(before,{status:'paused'}),{}],
  [modelAuthority(before,{presentationBlank:true}),{}],
  [modelAuthority(before,{presentedPromptId:otherPrompt}),{}],
  [modelAuthority(before,{version:9}),{}],
  [modelAuthority(before),{slide:ordinary}],
  [modelAuthority(before),{slide:modelSlide(7000,3000,'visual',2,2)}],
  [modelAuthority(before),{slide:'VSLIDE1:'+JSON.stringify({...decodeSlide(after),notes:'PRIVATE'})}],
  [modelAuthority(before),{expectedBody:ordinary}]
 ]){
  const {calls,invoke}=transport(initial)
  await assert.rejects(runStudioCommand({action:'slide_update',roomId,version:4,promptId,expectedBody:before,slide:after,...extra},invoke))
  assert.ok(calls.every(c=>c.action==='get'))
 }
})
test('shared accounting model stays editable; rapid slider changes update the same prompt',async()=>{
 const before=modelSlide(5000,3000),after=modelSlide(7000,3000),last=modelSlide(8000,2000)
 const s=shell(before)
 s.setDraft(after);await s.flush();assert.equal(s.calls.length,0)
 await s.publish()
 assert.equal(s.context.view,'draft')
 assert.equal(s.state().kind,'slide')
 assert.equal(s.button.textContent,'Model live')
 s.setDraft(before);s.setDraft(last);await s.flush()
 assert.deepEqual(s.calls.map(c=>c.action),['publish_slide','slide_update'])
 assert.equal(s.calls[1].payload.slide,last)
 assert.equal(s.outputs.at(-1),last)
 assert.equal(s.context.session.lastSlide.v3CanvasSnapshot.body,last)
 assert.ok(!JSON.stringify(s.calls).includes('PRIVATE SCRIPT'))
 s.setDraft(encodeSlide({title:'Unshared replacement',body:'Plain text'},1,1))
 await s.flush()
 assert.equal(s.state(),null)
 assert.equal(s.calls.length,2)
})

// Normal slide, lost transport response and wrong authority are separate paths.
const plainSnapshot={kind:'plain-slide',title:'Lesson A',body:'Public content',theme:'paper',layout:'wide',font:'normal',number:1,total:1}
test('ordinary slide is acknowledged before program and pointer are bound',async()=>{
 const s=shell(null,plainSnapshot)
 await s.publish()
 assert.deepEqual(s.calls.map(c=>c.action),['publish_slide'])
 assert.equal(s.context.program.kind,'slide')
 assert.equal(s.context.view,'program')
 assert.equal(s.context.v3CuePrompt,promptId)
})
test('incomplete or lost publish acknowledgement reads authority without republishing',async()=>{
 for(const mode of ['incomplete','lost']){
  const s=shell(null,plainSnapshot);s.publishReply(mode)
  await s.publish()
  assert.deepEqual(s.calls.map(c=>c.action),['publish_slide','get'])
  assert.equal(s.context.program.kind,'slide')
  assert.equal(s.context.v3CuePrompt,promptId)
 }
})
test('wrong public slide never changes local program or binds pointer',async()=>{
 const s=shell(null,plainSnapshot);s.publishReply('wrong')
 await s.publish()
 assert.deepEqual(s.calls.map(c=>c.action),['publish_slide','get'])
 assert.equal(s.context.program,null)
 assert.equal(s.context.v3CuePrompt,null)
 assert.match(s.toasts.at(-1),/not acknowledged/)
})

 
test('native teacher lifecycle uses one confirmed room, retries read not start, and preserves Studio content',async()=>{
 const account='00000000-0000-4000-8000-000000000099'
 const native={roomId,mode:'open',role:'teacher',phase:'hosting',status:'active',version:4}
 const raw={id:roomId,mode:'open',teacher:true,status:'active',version:4,discoveryVisibility:'public'}
 const calls=[];let unavailable=true,terminated=false
 const ctx=vm.createContext({window:{__v3Account:{id:account}},user:{id:account},isRoomId:value=>typeof value==='string'&&/^[0-9a-f-]{36}$/.test(value),
  fetch:async(url,options)=>{
   const b=JSON.parse(options.body);calls.push([url,b.action]);assert.equal(b.expectedId,account)
   let data,ok=true
   if(url.endsWith('/classroom')){
    if(b.action==='start')data=native
    else if(b.action==='wait_list')data={roomId,requests:[]}
    else if(b.action==='wait_decide')data={roomId,decided:true}
    else if(b.action==='end'){terminated=true;data={...native,phase:'ended',status:'ended',version:5}}
    else data=native
   }else if(b.action==='get'&&unavailable){ok=false;unavailable=false}
   else if(b.action==='get')data=terminated?{...raw,status:'ended',version:5,archive:{sessionId:roomId,joinedCount:1}}:raw
   else data={version:5}
   return {ok,json:async()=>({ok,data,identity:{personId:account}})}
  }})
 const from=source.indexOf('let v3PendingNativeStart=null'),to=source.indexOf('function v3TrackVersion',from)
 assert.ok(from>=0&&to>from);vm.runInContext(source.slice(from,to),ctx)
 const run=(action,payload)=>vm.runInContext('v3LiveCall('+JSON.stringify(action)+','+JSON.stringify(payload)+')',ctx)
 await assert.rejects(run('start',{title:'Class',discoveryVisibility:'public'}))
 await assert.rejects(run('start',{title:'Other',discoveryVisibility:'public'}))
 const room=await run('start',{title:'Class',discoveryVisibility:'public'})
 assert.equal(room.id,roomId);assert.deepEqual(calls.map(x=>x[1]),['start','get','get'])
 await run('wait_list',{roomId});await run('wait_decide',{roomId,studentId:otherPrompt,admit:true})
 await run('publish_slide',{roomId});const ended=await run('end',{roomId,version:4})
 assert.equal(ended.status,'ended');assert.equal(ended.archive.sessionId,roomId);assert.equal(ended.archive.joinedCount,1)
 assert.deepEqual(calls.slice(-2).map(x=>x[1]),['end','get'])
 assert.equal(calls.filter(x=>x[1]==='end').length,1)
 assert.equal(calls.find(x=>x[1]==='publish_slide')[0],'/api/onlineteacherv3/studio')
 assert.equal(calls.filter(x=>x[0].endsWith('/classroom')&&x[1]==='start').length,1)
})
