import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {test} from 'node:test'
import {hostProgram} from '../lib/onlineteacherv3/host-program.ts'
import {v3MaterialToDecks,v3MaterialWorkspace} from '../lib/onlineteacherv3/studio-materials-model.mjs'
const source=readFileSync(new URL('../lib/onlineteacherv3/continuity-shell-binding.js',import.meta.url),'utf8')
const studio=readFileSync(new URL('../app/onlineteacherv3/studio/page.tsx',import.meta.url),'utf8')
const room='00000000-0000-4000-8000-000000000001',account='00000000-0000-4000-8000-000000000002',prompt='00000000-0000-4000-8000-000000000003'
const body='VSLIDE1:'+JSON.stringify({title:'Original program',body:'Exact content',number:2,total:3,theme:'paper',font:'normal',layout:'wide',diagram:'none'})
const privateSlide={title:'Private classroom draft',body:'PRIVATE DRAFT ONLY',theme:'paper',layout:'wide',font:'normal',diagram:'none',notes:'Private presenter notes'}
const privateWorkspace={revision:2,draft:v3MaterialWorkspace({slides:[privateSlide],boardPages:['']})}
function setup({owned=true,status='active',teacher=true,readRoom=room,owner=account,workspaceRevision=2,workspaceReadFailures=0,saveAck=true,revokeOnSave=false}={}){
 const calls=[],app={dataset:{},querySelector:()=>null},storage=new Map()
 const flags={workspaceReadFailures,saveAck,revokeOnSave}
 const location={href:'https://example.test/onlineteacherv3?resumeRoom='+room,assign:p=>calls.push(['navigate',p])}
 const P={hidden:true,querySelector:()=>null}
 const sandbox={URL,Date,structuredClone,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{__v3Account:{id:account},history:{state:null,replaceState:(_a,_b,url)=>{location.href=String(url)}},addEventListener(){}},location,user:{id:owner},session:null,studioMode:'prepare',program:null,programBlank:false,programCue:'none',view:'draft',v3CuePrompt:null,P,D:{},isRoomId:s=>typeof s==='string'&&/^[0-9a-f-]{36}$/.test(s),v3RoomId:()=>sandbox.session?.roomId??null,beginLive:async()=>{calls.push(['start']);sandbox.session={id:room,roomId:room,name:'Original class',started:Date.now()};sandbox.studioMode='live';return true},openReady(){},doAction(){},finishSession:async()=>{},updateMode(){},liveTime:()=> 'original timer',hostStudio:()=>calls.push(['shell']),v3StartRoster:()=>calls.push(['roster']),v3StopRoster:()=>calls.push(['stop-roster']),v3CloseRefresh:()=>calls.push(['close-refresh']),toast:m=>calls.push(['toast',m]),esc:s=>String(s).replace(/</g,'&lt;'),classroomJoinHref:id=>'/vibeclass/join?room='+id,document:{querySelectorAll:()=>[],createElement:()=>({}),head:{append(){}},hidden:false},$:id=>id==='app'?app:null,MutationObserver:class{observe(){}},setInterval(){},queueMicrotask(){},v3LiveCall:async(action,payload)=>{calls.push([action,payload]);if(action==='continuity')return {rooms:owned?[{id:room,own:true,status}]:[]};if(action==='get')return {id:readRoom,teacher,mode:'open',status,title:'Original class',version:7,prompt:{id:prompt,kind:'teach',body},presentedPromptId:prompt,discoveryVisibility:'unlisted'};throw Error('unexpected action '+action)}}
 Object.assign(sandbox,{showProgram(){},v3SaveMaterial:async()=>false,v3MaterialLoading:null,v3MaterialSaving:null,v3MaterialEpoch:0,v3MaterialId:null,v3MaterialReady:false,v3MaterialFault:false,v3MaterialStatus:m=>calls.push(['draft-status',m]),v3MaterialToDecks,newSlide:(title,body)=>({title,body,objects:[],ink:[]}),v3InstallDecks:next=>{sandbox.presentationDeck=next.presentation;sandbox.boardDeck=next.boards},surface:'slides',idx:0,presentationIndex:0,boardIndex:0,deck:null,v3CanvasLoaded:'',render(){},snapshot:()=>'',lastSnapshot:'',v3DraftPayload:()=>({slides:[privateSlide],boardPages:['']}),v3MaterialWorkspace})
 const prior=sandbox.v3LiveCall;sandbox.v3LiveCall=async(action,payload)=>{
  if(action==='workspace_get'){calls.push([action,payload]);if(flags.workspaceReadFailures>0){flags.workspaceReadFailures--;throw Error('workspace unavailable')}return workspaceRevision===0?{revision:0,draft:null}:structuredClone(privateWorkspace)}
  if(action==='workspace_save'){calls.push([action,payload]);if(flags.revokeOnSave)sandbox.user={id:prompt};return {revision:payload.revision+(flags.saveAck?1:0)}}
  return prior(action,payload)
 }
 vm.createContext(sandbox);vm.runInContext(source,sandbox)
 return {sandbox,calls,app,location,flags,storage,start:()=>vm.runInContext('beginLive()',sandbox),restore:()=>vm.runInContext('v3ContinuityRestore("'+room+'")',sandbox)}
}
test('studio no longer mounts legacy renderer; preserves canonical canvas and invite',()=>{assert.doesNotMatch(studio,/import LiveClassroom|<LiveClassroom/);assert.match(studio,/CreatorCanvasSurface/);assert.match(studio,/classroomJoinHref/)})
const hostDestination='/onlineteacherv3/studio?hostRoom='+room
const navigations=t=>t.calls.filter(x=>x[0]==='navigate')
test('cold owner return restores the private draft and canonical host destination without a second classroom',async()=>{
 const t=setup();assert.equal(await t.restore(),true);assert.equal(t.sandbox.session.roomId,room);assert.equal(t.sandbox.session.version,7);assert.equal(t.sandbox.program.v3CanvasSnapshot.body,body);assert.equal(t.sandbox.session.started,null);assert.equal(t.sandbox.deck.slides[0].notes,privateSlide.notes);assert.equal(t.sandbox.view,'program');assert.equal(t.sandbox.v3MaterialId,null);assert.equal(t.calls.filter(x=>x[0]==='workspace_get').length,1);assert.equal(t.sandbox.liveTime(),'--:--');assert.equal(t.sandbox.studioMode,'live');assert.deepEqual(t.calls.filter(x=>x[0]==='get').map(x=>x[1].roomId),[room]);assert.deepEqual(navigations(t),[['navigate',hostDestination]]);assert.equal(t.calls.some(x=>x[0]==='start'||x[0]==='shell'||x[0]==='roster'),false);assert.ok(t.calls.findIndex(x=>x[0]==='stop-roster')<t.calls.findIndex(x=>x[0]==='navigate'));assert.ok(t.calls.findIndex(x=>x[0]==='close-refresh')<t.calls.findIndex(x=>x[0]==='navigate'))
})
test('new host retry after workspace read failure preserves prepared content and starts only one room',async()=>{
 const t=setup({owned:false,workspaceRevision:0,workspaceReadFailures:1});await t.start();assert.equal(navigations(t).length,0);assert.equal(t.calls.filter(x=>x[0]==='start').length,1);assert.equal(t.calls.some(x=>x[0]==='stop-roster'),false);assert.equal(await t.restore(),true);assert.deepEqual(navigations(t),[['navigate',hostDestination]]);assert.equal(t.calls.filter(x=>x[0]==='start').length,1);const saves=t.calls.filter(x=>x[0]==='workspace_save');assert.equal(saves.length,1);assert.equal(saves[0][1].revision,0);assert.equal(saves[0][1].draft.slides[0].body,privateSlide.body);assert.ok(t.calls.findIndex(x=>x[0]==='workspace_save')<t.calls.findIndex(x=>x[0]==='navigate'))
})
test('unacknowledged private save blocks handoff, retains browser recovery, and can retry',async()=>{
 const t=setup({owned:false,workspaceRevision:0,saveAck:false});await t.start();assert.equal(navigations(t).length,0);assert.ok(t.storage.get('vibe-v3:'+account+':class-draft:'+room));t.flags.saveAck=true;assert.equal(await t.restore(),true);assert.equal(t.calls.filter(x=>x[0]==='start').length,1);assert.deepEqual(navigations(t),[['navigate',hostDestination]]);assert.equal(t.storage.has('vibe-v3:'+account+':class-draft:'+room),false)
})
test('account change before save acknowledgement denies navigation',async()=>{
 const t=setup({owned:false,workspaceRevision:0,revokeOnSave:true});await t.start();assert.equal(navigations(t).length,0);assert.equal(t.calls.some(x=>x[0]==='stop-roster'),false)
})
test('existing server draft cannot be silently marked saved on an uninitialized start handoff',async()=>{
 const t=setup({owned:false,workspaceRevision:2});await t.start();assert.equal(navigations(t).length,0);assert.equal(t.calls.some(x=>x[0]==='workspace_save'),false)
})
test('paused room stays paused',async()=>{const t=setup({status:'paused'});assert.equal(await t.restore(),true);assert.equal(t.sandbox.session.paused,true)})
for(const [name,options] of Object.entries({unowned:{owned:false},ended:{status:'ended'},wrongRole:{teacher:false},wrongRoom:{readRoom:prompt},accountMismatch:{owner:prompt}}))test('reject '+name,async()=>{const t=setup(options);assert.equal(await t.restore(),false);assert.equal(t.sandbox.session,null);assert.equal(t.calls.some(x=>x[0]==='start'||x[0]==='shell'),false)})
test('Viber return uses canonical invitation and not host recovery',()=>{const t=setup();t.sandbox.v3ContinuityReturn({id:room,own:false});assert.deepEqual(t.calls,[['navigate','/vibeclass/join?room='+room+'&resumeRoom='+room]])})

test('Viber return follows the canonical recovery destination without host start or restoration',()=>{
 const t=setup({owned:false});t.sandbox.v3ContinuityReturn({id:room,own:false,waitingStatus:'admitted',status:'active'});
 const destination=new URL(t.calls[0][1],t.location.href);
 assert.equal(destination.pathname,'/vibeclass/join');assert.equal(destination.searchParams.get('room'),room);assert.equal(destination.searchParams.get('resumeRoom'),room);
 assert.equal(t.calls.length,1);assert.equal(t.sandbox.session,null);
})

test('shared host program is read-only, current, account-authorized and excludes private answers',()=>{
 const state={id:room,teacher:true,mode:'open',status:'active',presentedPromptId:prompt,prompt:{id:prompt,kind:'teach',body,revealed:false,answerKey:'PRIVATE',notes:'PRIVATE'}}
 assert.deepEqual(hostProgram(state,room,prompt),{id:prompt,kind:'teach',body,revealed:false,answerKey:null})
 for(const changed of [{teacher:false},{mode:'school'},{status:'ended'},{id:account},{presentationBlank:true},{presentedPromptId:null},{presentedPromptId:account}])assert.equal(hostProgram({...state,...changed},room,prompt),null)
 assert.equal(hostProgram({...state,prompt:null,history:[state.prompt]},room,prompt).body,body)
})
// This uses the actual bound approved HTML and native/Studio server command
// adapters against an isolated in-process RPC fixture, not live Google accounts.
test('approved browser shell restores the same host room across viewport and navigation', {skip:!process.env.V3_HOST_BROWSER}, async()=>{
 const {createServer}=await import('node:http')
 const {createRequire}=await import('node:module')
 const {bindV3CreatorShell}=await import('../lib/onlineteacherv3/creator-shell-source.ts')
 const {runStudioCommand}=await import('../lib/onlineteacherv3/studio-commands.ts')
 const {runClassroomCommand}=await import('../lib/onlineteacherv3/classroom-commands.ts')
 const require=createRequire(import.meta.url)
 const {chromium}=require(process.env.V3_HOST_BROWSER)
 const {build}=require(process.env.V3_HOST_BROWSER.replace(/playwright$/,'esbuild'))
 const bundle=await build({
   stdin:{loader:'tsx',resolveDir:process.cwd(),contents:"import React from 'react';import {createRoot} from 'react-dom/client';import HostProgram from './components/onlineteacherv3/HostProgram';createRoot(document.getElementById('root')).render(<HostProgram roomId={window.programRoom} prompt={window.programPrompt}/>);"},
   bundle:true,write:false,outdir:'out',entryNames:'program',jsx:'automatic',platform:'browser',
   define:{'process.env':'{}','process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED':'"true"'},
   plugins:[{name:'isolated-program',setup(b){
     b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},args=>({path:args.path,namespace:'fixture'}))
     b.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'jsx',resolveDir:process.cwd(),contents:args.path==='next/link'?"import React from 'react';export default function Link(p){return <a {...p}/>}":"export const supabase={};export const getSupabaseClient=()=>supabase;"}))
   }}]
 })
 const js=bundle.outputFiles.find(x=>x.path.endsWith('.js')).text,css=bundle.outputFiles.find(x=>x.path.endsWith('.css'))?.text||''
 const {encodeBoard,emptyBoard}=await import('../components/live-classroom/LiveBoardProtocol.ts')
 const {encodeSlide,visualSlideBody}=await import('../components/live-classroom/LiveSlideProtocol.ts')
 const richBoard=encodeBoard({...emptyBoard(),objects:[{id:'shape',kind:'text',x:30,y:30,w:130,h:40,angle:0,color:'#182b3a',stroke:1,text:'Restored rich slide'}]})
 const richSlide=encodeSlide({title:'Canonical rich program',body:visualSlideBody(richBoard),theme:'paper',layout:'wide',font:'normal',diagram:'none'},2,3)
 assert.ok(richSlide)
 let sharedKind='teach',sharedBody=richSlide,workspaceState=structuredClone(privateWorkspace)
 const profile={id:account,name:'Continuity Fixture',email:'fixture@example.test',handle:'@continuityfixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
 const approved=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8')
 const html=bindV3CreatorShell(approved).replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(profile)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script></head>')
 let owned=true, status='active'
 const commands=[],errors=[]
 const snapshot=()=>({id:room,mode:'open',teacher:true,title:'Original class',discoveryVisibility:'unlisted',version:7,status,participants:[],prompt:{id:prompt,kind:sharedKind,body:sharedBody,revealed:false,answerKey:null},history:[],presentedPromptId:prompt,presentedSeq:1,presentedScrollRatio:0,presentationBlank:false,presentationCue:null})
 const rpc=async(action,id,version,payload)=>{
  commands.push({action,id,host:payload.host})
  if(action==='list')return owned&&payload.host&&status!=='ended'?[{id:room,mode:'open',own:true,status,title:'Original class'}]:[]
  if(id!==room||!owned)throw Error('denied')
  if(action==='get')return snapshot()
  if(action==='wait_list')return {requests:[]}
  if(action==='workspace_get')return structuredClone(workspaceState)
  if(action==='workspace_save'){
   assert.equal(payload.revision,workspaceState.revision)
   workspaceState={revision:workspaceState.revision+1,draft:structuredClone(payload.draft)}
   return {revision:workspaceState.revision}
  }
  throw Error('Unexpected fixture mutation: '+action)
 }
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost')
  if(req.method==='POST'&&['/api/onlineteacherv3/studio','/api/onlineteacherv3/classroom'].includes(url.pathname)){
   try{
    const parts=[];for await(const part of req)parts.push(part)
    const input=JSON.parse(Buffer.concat(parts).toString())
    assert.equal(input.expectedId,account)
    const data=url.pathname.endsWith('/studio')?await runStudioCommand(input,rpc):await runClassroomCommand(input,account,rpc)
    res.setHeader('content-type','application/json');return res.end(JSON.stringify({ok:true,data,identity:{personId:account,username:'fixture'}}))
   }catch(error){res.statusCode=403;res.setHeader('content-type','application/json');return res.end(JSON.stringify({ok:false,message:error.message}))}
  }
  if(req.method==='GET'&&url.pathname==='/onlineteacherv3/studio'&&url.searchParams.has('programRoom')){
   let selected=null
   try{selected=hostProgram(await runStudioCommand({action:'get',roomId:url.searchParams.get('programRoom')},rpc),url.searchParams.get('programRoom'),url.searchParams.get('programPrompt'))}catch{}
   if(!selected){res.statusCode=403;return res.end('Program unavailable')}
   res.setHeader('content-type','text/html')
   return res.end('<style>'+css+'</style><div id="root"></div><script>window.programRoom='+JSON.stringify(room)+';window.programPrompt='+JSON.stringify(selected).replace(/</g,'\\u003c')+'</script><script src="/fixture-program.js"></script>')
  }
  if(url.pathname==='/fixture-program.js'){res.setHeader('content-type','application/javascript');return res.end(js)}
  if(req.method==='GET'&&url.pathname==='/onlineteacherv3'){
   res.setHeader('content-type','text/html');return res.end(html)
  }
  res.statusCode=404;res.end('Not used by fixture')
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 let browser
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V3_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage',...(process.env.V3_CHROMIUM?['--single-process','--no-zygote','--disable-gpu','--disable-software-rasterizer']:[])]})
  const context=await browser.newContext({viewport:{width:1440,height:900}})
  const page=await context.newPage()
  page.on('pageerror',error=>errors.push(error.message))
  const workspace=page.locator('#app[data-mode="live"][data-v3-room-id="'+room+'"][data-v3-session-role="teacher"][data-v3-account-id="'+account+'"]')
  const ready=async()=>{
   await workspace.waitFor({state:'visible',timeout:15000})
   await page.locator('#stage').waitFor({state:'visible'})
   assert.equal(await workspace.count(),1)
   assert.equal(new URL(page.url()).pathname,'/onlineteacherv3')
   assert.equal(new URL(page.url()).searchParams.get('resumeRoom'),room)
  }
  await page.goto(origin+'/onlineteacherv3')
  await page.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
  await ready()
  const programFrame=page.frameLocator('iframe[data-v3-host-program]')
  await programFrame.locator('[data-v3-host-program="'+room+'"]').waitFor({timeout:5000}).catch(async error=>{
    console.log('stage', (await page.locator('#programStage').evaluate(el=>el.outerHTML)).slice(0,1800))
    console.log('frames',await Promise.all(page.frames().map(async f=>({url:f.url(),body:(await f.locator('body').innerText().catch(()=>'' )).slice(0,500)}))))
    console.log('errors',errors,commands.slice(-12))
    throw error
  })
  await programFrame.getByText('Restored rich slide',{exact:true}).first().waitFor()
  assert.equal(await programFrame.getByText('PRIVATE DRAFT ONLY').count(),0)
  await page.locator('#liveDraft').click()
  assert.equal(await page.locator('#slideTitle').innerText(),'Private classroom draft')
  assert.equal(await page.locator('#slideBody').innerText(),'PRIVATE DRAFT ONLY')
  await page.locator('#slideBody').fill('Updated private draft')
  await page.locator('#save').click()
  await page.waitForFunction(()=>document.getElementById('saveText').textContent==='Private classroom draft saved')
  assert.equal(workspaceState.draft.slides[0].body,'Updated private draft')
  assert.equal(workspaceState.draft.slides[0].notes,privateSlide.notes)
  await page.locator('#liveProgram').click()
  await programFrame.getByText('Restored rich slide',{exact:true}).first().waitFor()
  for(const viewport of [{width:390,height:844},{width:844,height:390},{width:1440,height:900}]){
   await page.setViewportSize(viewport)
   const box=await page.locator('#stage').boundingBox()
   assert.ok(box&&box.width>0&&box.height>0&&box.x>=-1&&box.x+box.width<=viewport.width+1,'stage clipped '+JSON.stringify(viewport))
  }
  await page.locator('#v3BrowseLive').click()
  await page.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
  await ready()
  await page.reload();await ready()
  await programFrame.getByText('Restored rich slide',{exact:true}).first().waitFor()
  await page.locator('#liveDraft').click()
  assert.equal(await page.locator('#slideBody').innerText(),'Updated private draft')
  await page.locator('#liveProgram').click()
  sharedKind='board';sharedBody=richBoard
  await page.reload();await ready()
  await programFrame.getByText('Restored rich slide',{exact:true}).first().waitFor()
  sharedKind='teach';sharedBody=richSlide
  await context.setOffline(true)
  await context.setOffline(false)
  await ready()
  const another=await context.newPage()
  await another.goto(origin+'/onlineteacherv3?resumeRoom='+room)
  await another.locator('#app[data-mode="live"][data-v3-room-id="'+room+'"]').waitFor({state:'visible'})
  await another.close()
  await page.goto(origin+'/onlineteacherv3')
  await page.goBack();await ready()
  await page.goForward()
  await page.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
  await ready()
  owned=false
  await page.reload()
  await page.getByText('This classroom is not available for your account.').waitFor({state:'visible'})
  assert.equal(await workspace.count(),0)
  assert.equal(commands.some(c=>c.action==='start'||c.action==='join'||c.action==='publish'),false)
  assert.deepEqual(errors,[])
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
})
