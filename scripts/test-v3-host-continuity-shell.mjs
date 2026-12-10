import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {test} from 'node:test'
import {hostProgram} from '../lib/onlineteacherv3/host-program.ts'
import {v3MaterialToDecks,v3MaterialWorkspace} from '../lib/onlineteacherv3/studio-materials-model.mjs'
const source=readFileSync(new URL('../lib/onlineteacherv3/continuity-shell-binding.js',import.meta.url),'utf8')
const studio=readFileSync(new URL('../app/onlineteacherv3/studio/page.tsx',import.meta.url),'utf8')
const creator=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
const entryStart=creator.indexOf('function v3StudioLiveEntry('),entryEnd=creator.indexOf('beginLive=async function',entryStart)
assert.ok(entryStart>=0&&entryEnd>entryStart,'Load actual Studio live entry helper')
const room='00000000-0000-4000-8000-000000000001',account='00000000-0000-4000-8000-000000000002',prompt='00000000-0000-4000-8000-000000000003'
const body='VSLIDE1:'+JSON.stringify({title:'Original program',body:'Exact content',number:2,total:3,theme:'paper',font:'normal',layout:'wide',diagram:'none'})
const privateSlide={title:'Private classroom draft',body:'PRIVATE DRAFT ONLY',theme:'paper',layout:'wide',font:'normal',diagram:'none',notes:'Private presenter notes'}
const privateWorkspace={revision:2,draft:v3MaterialWorkspace({slides:[privateSlide],boardPages:['']})}
function setup({owned=true,status='active',teacher=true,readRoom=room,owner=account,workspaceRevision=2,workspaceReadFailures=0,saveAck=true,revokeOnSave=false,revokeBeforeActivation=false,missingHistory=false,history=[{id:prompt,kind:'teach',body}]}={}){
 const calls=[],app={dataset:{},querySelector:()=>null},storage=new Map()
 const flags={workspaceReadFailures,saveAck,revokeOnSave}
 const location={href:'https://example.test/onlineteacherv3?resumeRoom='+room,assign:p=>calls.push(['navigate',p])}
 const P={hidden:true,querySelector:()=>null}
 const sandbox={URL,Date,structuredClone,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{__v3Account:{id:account},history:{state:null,replaceState:(_a,_b,url)=>{location.href=String(url)}},addEventListener(){}},location,user:{id:owner},session:null,studioMode:'prepare',program:null,programBlank:false,programCue:'none',view:'draft',v3CuePrompt:null,P,D:{},isRoomId:s=>typeof s==='string'&&/^[0-9a-f-]{36}$/.test(s),v3RoomId:()=>sandbox.session?.roomId??null,beginLive:async()=>{calls.push(['start']);sandbox.session={id:room,roomId:room,name:'Original class',started:Date.now(),version:7,endedAt:null};sandbox.studioMode='live';return true},openReady(){},doAction(){},finishSession:async()=>{},updateMode(){},liveTime:()=> 'original timer',hostStudio:()=>calls.push(['shell']),v3StartRoster:()=>calls.push(['roster']),v3StopRoster:()=>calls.push(['stop-roster']),v3CloseRefresh:()=>calls.push(['close-refresh']),toast:m=>calls.push(['toast',m]),esc:s=>String(s).replace(/</g,'&lt;'),classroomJoinHref:id=>'/vibeclass/join?room='+id,document:{querySelectorAll:()=>[],createElement:()=>({}),head:{append(){}},hidden:false},$:id=>id==='app'?app:null,MutationObserver:class{observe(){}},setInterval(){},queueMicrotask(){},v3LiveCall:async(action,payload)=>{calls.push([action,payload]);if(action==='continuity')return {rooms:owned?[{id:room,own:true,status}]:[]};if(action==='get')return {id:readRoom,teacher:teacher&&!(revokeBeforeActivation&&calls.filter(x=>x[0]==='get').length>1),mode:'open',status,title:'Original class',version:7,prompt:{id:prompt,kind:'teach',body},presentedPromptId:prompt,discoveryVisibility:'unlisted',...(missingHistory?{}:{history:structuredClone(history)})};throw Error('unexpected action '+action)}}
 Object.assign(sandbox,{showProgram(){},v3SaveMaterial:async()=>false,v3MaterialLoading:null,v3MaterialSaving:null,v3MaterialEpoch:0,v3MaterialId:null,v3MaterialReady:false,v3MaterialFault:false,v3MaterialStatus:m=>calls.push(['draft-status',m]),v3MaterialToDecks,newSlide:(title,body)=>({title,body,objects:[],ink:[]}),v3InstallDecks:next=>{sandbox.presentationDeck=next.presentation;sandbox.boardDeck=next.boards},surface:'slides',idx:0,presentationIndex:0,boardIndex:0,deck:null,v3CanvasLoaded:'',render(){},snapshot:()=>'',lastSnapshot:'',v3DraftPayload:()=>({slides:[privateSlide],boardPages:['']}),v3MaterialWorkspace})
 let serverWorkspace=workspaceRevision===0?{revision:0,draft:null}:{revision:workspaceRevision,draft:structuredClone(privateWorkspace.draft)}
 const prior=sandbox.v3LiveCall;sandbox.v3LiveCall=async(action,payload)=>{
  if(action==='workspace_get'){calls.push([action,payload]);if(flags.workspaceReadFailures>0){flags.workspaceReadFailures--;throw Error('workspace unavailable')}return structuredClone(serverWorkspace)}
  if(action==='workspace_save'){
   calls.push([action,payload])
   if(flags.revokeOnSave)sandbox.user={id:prompt}
   if(flags.conflictingSave){serverWorkspace={revision:payload.revision+1,draft:{...structuredClone(payload.draft),clock:'9:59'}};throw Error('conflict')}
   if(!flags.saveAck)return {revision:payload.revision}
   assert.equal(payload.revision,serverWorkspace.revision)
   serverWorkspace={revision:payload.revision+1,draft:structuredClone(payload.draft)}
   if(flags.newerEdit)sandbox.v3DraftPayload=()=>({slides:[{...privateSlide,body:'Newer private edit'}],boardPages:['']})
   if(flags.loseAck){flags.loseAck=false;if(flags.loseRecoveryRead)flags.workspaceReadFailures++;throw Error('lost ACK')}
   return {revision:serverWorkspace.revision}
  }
  return prior(action,payload)
 }
 const extract=(start,end)=>{const a=creator.indexOf(start),b=creator.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return creator.slice(a,b)}
 Object.assign(sandbox,{v3PresentBusy:false,v3ActivityBusy:false,v3BoardDetach(){}})
 vm.createContext(sandbox)
 vm.runInContext(creator.slice(entryStart,entryEnd)+'\n'+extract('function v3ActivityPrompt(room){','function v3ActivityChoice(')+'\n'+extract('function v3LastTeachingPrompt(room){','resumeLastSlide=async function')+'\n'+extract('let v3PublishedCounts=null','// Local handoff descriptor')+'\n'+extract('function v3StudioActivated(){','function v3WithPreparationChrome('),sandbox)
 vm.runInContext(source,sandbox)
 return {sandbox,calls,app,location,flags,storage,start:()=>vm.runInContext('beginLive()',sandbox),restore:()=>vm.runInContext('v3ContinuityRestore("'+room+'")',sandbox)}
}
test('studio no longer mounts legacy renderer; preserves canonical canvas and invite',()=>{assert.doesNotMatch(studio,/import LiveClassroom|<LiveClassroom/);assert.match(studio,/CreatorCanvasSurface/);assert.match(studio,/classroomJoinHref/)})
const hostDestination='/onlineteacherv3/studio?hostRoom='+room
const navigations=t=>t.calls.filter(x=>x[0]==='navigate')
const activations=t=>t.calls.filter(x=>x[0]==='shell')
const assertInPlace=t=>{assert.deepEqual(navigations(t),[]);assert.equal(activations(t).length,1);assert.equal(t.calls.filter(x=>x[0]==='roster').length,1);assert.equal(t.app.dataset.v3StudioLive,'original');assert.equal(t.app.dataset.v3RoomId,room);assert.equal(new URL(t.location.href).searchParams.get('resumeRoom'),room)}
test('cold owner return restores the private draft in the original Studio without a second classroom',async()=>{
 const t=setup();assert.equal(await t.restore(),true);assert.equal(t.sandbox.session.roomId,room);assert.equal(t.sandbox.session.version,7);assert.equal(t.sandbox.program.v3CanvasSnapshot.body,body);assert.equal(t.sandbox.session.started,null);assert.equal(t.sandbox.deck.slides[0].notes,privateSlide.notes);assert.equal(t.sandbox.view,'program');assert.equal(t.sandbox.v3MaterialId,null);assert.equal(t.calls.filter(x=>x[0]==='workspace_get').length,1);assert.equal(t.sandbox.liveTime(),'--:--');assert.equal(t.sandbox.studioMode,'live');assert.deepEqual(t.calls.filter(x=>x[0]==='get').map(x=>x[1].roomId),[room,room]);assertInPlace(t);assert.equal(t.calls.some(x=>x[0]==='start'||x[0]==='stop-roster'),false);assert.ok(t.calls.findIndex(x=>x[0]==='close-refresh')<t.calls.findIndex(x=>x[0]==='roster'));assert.equal(await t.restore(),true);assert.equal(t.calls.filter(x=>x[0]==='roster').length,1);assert.equal(t.calls.filter(x=>x[0]==='start').length,0)
})
test('cold owner return counts distinct authorized publications from raw history without another GET',async()=>{
 const board='00000000-0000-4000-8000-000000000005'
 const t=setup({history:[{id:prompt,kind:'teach',body},{id:board,kind:'board'},{id:board,kind:'board'}]})
 assert.equal(await t.restore(),true,JSON.stringify(t.calls.filter(x=>x[0]==='toast')))
 assertInPlace(t)
 assert.equal(t.sandbox.v3CurrentPublishedCounts().slides,1)
 assert.equal(t.sandbox.v3CurrentPublishedCounts().boards,1)
 assert.equal(t.calls.filter(x=>x[0]==='get').length,2)
})
test('missing raw history does not prevent cold owner restoration or imply zero',async()=>{
 const t=setup({missingHistory:true})
 assert.equal(await t.restore(),true,JSON.stringify(t.calls.filter(x=>x[0]==='toast')))
 assertInPlace(t)
 assert.equal(t.sandbox.v3CurrentPublishedCounts(),null)
 assert.equal(t.calls.filter(x=>x[0]==='get').length,2)
})
test('passive activity projection uses current public identity and preserves private draft mode',async()=>{
 const t=setup();assert.equal(await t.restore(),true)
 const a={id:'00000000-0000-4000-8000-000000000004',kind:'quiz',body:'Choose one\nA. One\nB. Two',revealed:false,position:2}
 const previous={id:prompt,kind:'teach',body,position:1}
 const current={id:room,teacher:true,mode:'open',status:'active',version:8,presentedPromptId:a.id,prompt:a,history:[previous,a]}
 t.sandbox.view='draft'
 assert.equal(t.sandbox.v3ContinuityReconcileProgram(current),true)
 assert.equal(t.sandbox.view,'draft');assert.equal(t.sandbox.program.v3RestoredPrompt,a.id)
 assert.equal(t.sandbox.session.lastSlide.v3RestoredPrompt,prompt)
 assert.equal(t.sandbox.session.activity.promptId,a.id)
 t.sandbox.session.version=8
 assert.equal(t.sandbox.v3ContinuityReconcileProgram({...current,version:7,presentedPromptId:prompt,prompt:previous}),false)
 assert.equal(t.sandbox.v3ContinuityReconcileProgram({...current,id:a.id}),false)
 assert.equal(t.sandbox.v3ContinuityReconcileProgram({...current,version:9,prompt:{...a,revealed:true}}),true)
 assert.equal(t.sandbox.session.activity.revealed,true)
 assert.equal(t.sandbox.deck.slides[0].notes,privateSlide.notes)
})
test('new host retry after workspace read failure preserves prepared content and starts only one room',async()=>{
 const t=setup({owned:false,workspaceRevision:0,workspaceReadFailures:1});await t.start();assert.equal(navigations(t).length,0);assert.equal(activations(t).length,0);assert.equal(t.calls.filter(x=>x[0]==='start').length,1);assert.equal(t.calls.some(x=>x[0]==='stop-roster'),false);assert.equal(await t.restore(),true);assertInPlace(t);assert.equal(t.calls.filter(x=>x[0]==='start').length,1);const saves=t.calls.filter(x=>x[0]==='workspace_save');assert.equal(saves.length,1);assert.equal(saves[0][1].revision,0);assert.equal(saves[0][1].draft.slides[0].body,privateSlide.body);assert.ok(t.calls.findIndex(x=>x[0]==='workspace_save')<t.calls.findIndex(x=>x[0]==='shell'))
})
test('unacknowledged private save blocks handoff, retains browser recovery, and can retry',async()=>{
 const t=setup({owned:false,workspaceRevision:0,saveAck:false});await t.start();assert.equal(navigations(t).length,0);assert.equal(activations(t).length,0);assert.ok(t.storage.get('vibe-v3:'+account+':class-draft:'+room));t.flags.saveAck=true;assert.equal(await t.restore(),true);assert.equal(t.calls.filter(x=>x[0]==='start').length,1);assertInPlace(t);assert.equal(t.storage.has('vibe-v3:'+account+':class-draft:'+room),false)
})
test('committed lost ACK is recovered by one scoped read without duplicate write',async()=>{
 const t=setup({owned:false,workspaceRevision:0});t.flags.loseAck=true
 await t.start();assertInPlace(t)
 assert.equal(t.calls.filter(x=>x[0]==='workspace_save').length,1)
 assert.equal(t.calls.filter(x=>x[0]==='workspace_get').length,2)
 assert.equal(t.storage.has('vibe-v3:'+account+':class-draft:'+room),false)
})
test('conflicting server draft is never accepted or overwritten',async()=>{
 const t=setup({owned:false,workspaceRevision:0});t.flags.conflictingSave=true
 await t.start();assert.equal(activations(t).length,0)
 assert.equal(await t.restore(),false)
 assert.equal(t.calls.filter(x=>x[0]==='workspace_save').length,1)
 assert.ok(t.storage.has('vibe-v3:'+account+':class-draft:'+room))
})
test('lost ACK recovery retains newer private edit at acknowledged revision',async()=>{
 const t=setup({owned:false,workspaceRevision:0});t.flags.loseAck=true;t.flags.newerEdit=true
 await t.start()
 const recovery=JSON.parse(t.storage.get('vibe-v3:'+account+':class-draft:'+room))
 assert.equal(recovery.revision,1);assert.equal(recovery.draft.slides[0].body,'Newer private edit')
 assert.equal(t.calls.filter(x=>x[0]==='workspace_save').length,1)
})
test('failed recovery read keeps the exact attempt and a retry does not write again',async()=>{
 const t=setup({owned:false,workspaceRevision:0});t.flags.loseAck=true;t.flags.loseRecoveryRead=true
 await t.start();assert.equal(activations(t).length,0)
 const recovery=JSON.parse(t.storage.get('vibe-v3:'+account+':class-draft:'+room))
 assert.equal(recovery.pending,true);assert.equal(recovery.revision,0)
 assert.equal(await t.restore(),true);assertInPlace(t)
 assert.equal(t.calls.filter(x=>x[0]==='workspace_save').length,1)
})
test('cold return recognizes exact committed pending draft without another save',async()=>{
 const t=setup();const key='vibe-v3:'+account+':class-draft:'+room
 t.storage.set(key,JSON.stringify({revision:1,pending:true,draft:privateWorkspace.draft}))
 assert.equal(await t.restore(),true);assertInPlace(t)
 assert.equal(t.calls.filter(x=>x[0]==='workspace_save').length,0)
 assert.equal(t.storage.has(key),false)
})
test('cold return rebases only a newer local edit after exact committed attempt',async()=>{
 const t=setup();const key='vibe-v3:'+account+':class-draft:'+room
 const latest={...privateWorkspace.draft,slides:[{...privateSlide,body:'Newer cold recovery edit'}]}
 t.storage.set(key,JSON.stringify({revision:1,pending:true,attemptedDraft:privateWorkspace.draft,draft:latest}))
 t.sandbox.v3DraftPayload=()=>({slides:latest.slides,boardPages:latest.boardPages})
 assert.equal(await t.restore(),true);assertInPlace(t)
 const saves=t.calls.filter(x=>x[0]==='workspace_save')
 assert.equal(saves.length,1);assert.equal(saves[0][1].revision,2);assert.equal(saves[0][1].draft.slides[0].body,'Newer cold recovery edit')
 assert.equal(t.storage.has(key),false)
})
test('cold return refuses mismatched pending payload even at next revision',async()=>{
 const t=setup();const key='vibe-v3:'+account+':class-draft:'+room
 const latest={...privateWorkspace.draft,clock:'9:59'}
 t.storage.set(key,JSON.stringify({revision:1,pending:true,draft:latest}))
 assert.equal(await t.restore(),false);assert.equal(activations(t).length,0)
 assert.equal(t.calls.filter(x=>x[0]==='workspace_save').length,0)
 assert.equal(JSON.parse(t.storage.get(key)).draft.clock,'9:59')
})
test('account change before save acknowledgement denies navigation',async()=>{
 const t=setup({owned:false,workspaceRevision:0,revokeOnSave:true});await t.start();assert.equal(navigations(t).length,0);assert.equal(activations(t).length,0);assert.equal(t.calls.some(x=>x[0]==='stop-roster'),false)
})
test('existing server draft cannot be silently marked saved on an uninitialized start handoff',async()=>{
 const t=setup({owned:false,workspaceRevision:2});await t.start();assert.equal(navigations(t).length,0);assert.equal(activations(t).length,0);assert.equal(t.calls.some(x=>x[0]==='workspace_save'),false)
})
test('restored revision zero requires an acknowledged room-owned save before Studio entry',async()=>{
 const t=setup({workspaceRevision:0})
 assert.equal(await t.restore(),true)
 assert.equal(t.calls.filter(x=>x[0]==='workspace_save').length,1)
 assertInPlace(t)
})
test('fresh owner read rejects revoked authority before original live activation',async()=>{
 const t=setup({revokeBeforeActivation:true});assert.equal(await t.restore(),false);assert.equal(activations(t).length,0);assert.equal(t.calls.filter(x=>x[0]==='roster').length,0);assert.equal(t.app.dataset.v3StudioLive,undefined)
})
test('original host metrics use authoritative sample and registered count, not roster length',async()=>{
 const t=setup();assert.equal(await t.restore(),true)
 const now=new Date().toISOString(),metrics={teachingStartedAt:now,endedAt:null,sampledAt:now,elapsedSeconds:3661,registeredParticipantCount:4}
 const state={id:room,teacher:true,status:'active',sessionMetrics:metrics}
 assert.equal(t.sandbox.v3ContinuitySetMetrics(state),true)
 assert.equal(t.sandbox.v3ContinuityCurrentMetrics().count,4)
 assert.match(t.sandbox.liveTime(),/^01:01:0[12]$/)
 assert.equal(t.sandbox.v3ContinuitySetMetrics({...state,id:prompt}),false)
 assert.equal(t.sandbox.v3ContinuityCurrentMetrics().count,4)
 assert.equal(t.sandbox.v3ContinuitySetMetrics({...state,sessionMetrics:{...metrics,sampledAt:'2020-01-01T00:00:00Z',registeredParticipantCount:99}}),false)
 assert.equal(t.sandbox.v3ContinuityCurrentMetrics().count,4)
 t.sandbox.user={id:prompt};assert.equal(t.sandbox.v3ContinuityCurrentMetrics(),null)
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
 const {build,transformSync}=require(process.env.V3_HOST_BROWSER.replace(/playwright$/,'esbuild'))
 const {isRoomId,classroomJoinHref}=await import('../lib/live/v3-join-route.mjs')
 const hostRouteCode=transformSync(studio,{loader:'tsx',format:'cjs',jsx:'automatic'}).code
 const bundle=await build({
   stdin:{loader:'tsx',resolveDir:process.cwd(),contents:"import React from 'react';import {createRoot} from 'react-dom/client';import {NativeHostedClassroom} from './components/live-classroom/LiveClassroom';createRoot(document.getElementById('root')).render(<NativeHostedClassroom {...window.__hostEntry}/>);"},
   bundle:true,write:false,outdir:'out',entryNames:'program',jsx:'automatic',platform:'browser',
   define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED':'"false"','process.env.NEXT_PUBLIC_VIBE_SCHEDULED_LIVE_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_DAILY_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_SLIDE_UPDATE_ENABLED':'"false"','process.env':JSON.stringify({NODE_ENV:'production',NEXT_PUBLIC_VIBE_LIVE_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED:'false',NEXT_PUBLIC_VIBE_SCHEDULED_LIVE_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_DAILY_ENABLED:'true',NEXT_PUBLIC_VIBE_LIVE_SLIDE_UPDATE_ENABLED:'false'})},
   plugins:[{name:'isolated-shared-host',setup(b){
     b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},args=>({path:args.path,namespace:'fixture'}))
     b.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'jsx',resolveDir:process.cwd(),contents:args.path==='next/link'?"import React from 'react';export default function Link(p){return <a {...p}/>}":"const owner="+JSON.stringify(account)+";export const supabase={auth:{getUser:async()=>({data:{user:{id:owner}},error:null}),getSession:async()=>({data:{session:window.__accountLost?null:{user:{id:owner}}},error:null}),onAuthStateChange:callback=>{const lost=()=>callback('SIGNED_OUT',null);window.addEventListener('fixture-account-lost',lost);return {data:{subscription:{unsubscribe(){window.removeEventListener('fixture-account-lost',lost)}}}}}},rpc:async(name,params)=>fetch('/fixture-host-rpc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,params})}).then(r=>r.json())};export const getSupabaseClient=()=>supabase;"}))
   }}]
 })
 const js=bundle.outputFiles.find(x=>x.path.endsWith('.js')).text,css=bundle.outputFiles.find(x=>x.path.endsWith('.css'))?.text||''
 const {encodeBoard,emptyBoard,decodeBoard}=await import('../components/live-classroom/LiveBoardProtocol.ts')
 const {encodeSlide,visualSlideBody,visualSlidePayload}=await import('../components/live-classroom/LiveSlideProtocol.ts')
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
  if(id!==room||!owned)throw Object.assign(Error('denied'),{code:'42501'})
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
  if(req.method==='POST'&&url.pathname==='/fixture-host-rpc'){
   res.setHeader('content-type','application/json')
   try{
    const parts=[];for await(const part of req)parts.push(part)
    const {name,params:p}=JSON.parse(Buffer.concat(parts).toString())
    assert.equal(name,'vibe_live_command')
    assert.equal(p.p_payload.host,true)
    assert.equal(p.p_session_id,room)
    return res.end(JSON.stringify({data:await rpc(p.p_action,p.p_session_id,p.p_version,p.p_payload),error:null}))
   }catch(error){return res.end(JSON.stringify({data:null,error:{code:error.code,message:error.message}}))}
  }
  if(req.method==='GET'&&url.pathname==='/onlineteacherv3/studio'){
   // Run the production server page, replacing only identity transport and
   // client component boundary. Do not synthesize successful host authorization.
   const module={exports:{}}
   const NativeHostedClassroom=()=>null
   const identityClient=async()=>({rpc:async(_name,p)=>{try{return {data:await rpc(p.p_action,p.p_session_id,p.p_version,p.p_payload),error:null}}catch(error){return {data:null,error}}}})
   const imports={'react/jsx-runtime':require('react/jsx-runtime'),'@/components/onlineteacherv3/CreatorCanvasSurface':()=>null,'@/lib/identity/server':{identityClient},'../account':{readV3Account:async()=>({id:account,handle:profile.handle})},'next/navigation':{redirect:href=>{throw Error('Unexpected host redirect '+href)}},'@/lib/live/v3-join-route.mjs':{isRoomId,classroomJoinHref},'@/lib/onlineteacherv3/studio-commands':{runStudioCommand},'@/lib/onlineteacherv3/host-program':{hostProgram},'@/components/onlineteacherv3/HostProgram':()=>null,'@/components/live-classroom/LiveClassroom':{NativeHostedClassroom}}
   try{
    const resolve=name=>{if(!Object.hasOwn(imports,name))throw Error('Unmapped host route import '+name);return imports[name]}
    new Function('require','module','exports','process',hostRouteCode)(resolve,module,module.exports,{env:{...process.env,NEXT_PUBLIC_VIBE_LIVE_ENABLED:'true'}})
    const query={};for(const key of new Set(url.searchParams.keys())){const values=url.searchParams.getAll(key);query[key]=values.length===1?values[0]:values}
    const result=await module.exports.default({searchParams:Promise.resolve(query)})
    if(result?.type!==NativeHostedClassroom){res.statusCode=403;return res.end('<p role="alert">Classroom access is unavailable.</p>')}
    res.setHeader('content-type','text/html');res.setHeader('cache-control','no-store')
    return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture-host.css"></head><body style="margin:0"><div id="root"></div><script>window.__hostEntry='+JSON.stringify(result.props).replace(/</g,'\\u003c')+'</script><script src="/fixture-host.js"></script></body></html>')
   }catch(error){res.statusCode=500;return res.end(String(error))}
  }
  if(url.pathname==='/fixture-host.js'){res.setHeader('content-type','application/javascript');return res.end(js)}
  if(url.pathname==='/fixture-host.css'){res.setHeader('content-type','text/css');return res.end(css)}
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
  const workspace=page.locator('#product[data-v3-room-id="'+room+'"][data-v3-session-role="teacher"][data-v3-account-id="'+account+'"][data-v3-reference-layout="true"]')
  const ready=async()=>{
   await page.waitForURL('**'+hostDestination)
   await workspace.waitFor({state:'visible',timeout:15000})
   assert.equal(await workspace.count(),1)
   assert.equal(await workspace.getAttribute('data-vibeclass-workspace'),'shared')
   await workspace.getByRole('region',{name:'Teaching canvas',exact:true}).waitFor()
   assert.equal(await workspace.getByRole('region',{name:'Classroom audio',exact:true}).count(),1)
   assert.equal(await page.locator('#app,iframe[data-v3-host-program],#v3InlineAudio').count(),0)
   assert.equal(new URL(page.url()).searchParams.get('hostRoom'),room)
  }
  const program=workspace.getByRole('region',{name:'Public program',exact:true})
  const draft=workspace.getByRole('region',{name:'Slide canvas',exact:true})
  const showProgram=async()=>{
   await workspace.getByRole('button',{name:'Live program',exact:true}).click()
   await program.getByText('Restored rich slide',{exact:true}).first().waitFor()
   assert.equal(await program.getByText('PRIVATE DRAFT ONLY',{exact:true}).count(),0)
   assert.equal(await program.getByText('Updated private draft',{exact:true}).count(),0)
  }
  const showDraft=async()=>{
   await workspace.getByRole('button',{name:'Open slides workspace',exact:true}).click()
   await draft.waitFor()
   assert.equal(await draft.getByLabel('Title',{exact:true}).inputValue(),'Private classroom draft')
  }
  const returnFromHome=async()=>{
   // Original approved shell: the exact pre-existing Studio DOM is retained.
   await page.evaluate(()=>{window.__fixtureOriginalStudio=document.getElementById('app')})
   await page.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
   const original=page.locator('#app[data-v3-studio-live="original"][data-v3-room-id="'+room+'"][data-v3-session-role="teacher"]')
   await original.waitFor({state:'visible'})
   assert.equal(await page.evaluate(()=>window.__fixtureOriginalStudio===document.getElementById('app')),true)
   assert.equal(new URL(page.url()).pathname,'/onlineteacherv3')
   assert.equal(new URL(page.url()).searchParams.get('resumeRoom'),room)
   assert.equal(await original.locator('#livePresent').count(),1)
   assert.equal(await original.locator('#liveMic').count(),1)
   assert.equal(await page.locator('#product[data-v3-room-id]').count(),0)
   // Keep the existing direct authorized-route regression suite as transitional
   // compatibility coverage, not as evidence for original Studio acceptance.
   await page.goto(origin+hostDestination)
   await ready()
  }
  await page.goto(origin+'/onlineteacherv3')
  await returnFromHome()
  await showProgram()
  await showDraft()
  const drawing=draft.getByRole('img',{name:'Editable drawing board'})
  // Select the actual text glyph, not the centre of the broad SVG object
  // bounding box (which may be empty canvas). Use the existing edit action.
  await draft.getByLabel('Title',{exact:true}).waitFor()
  await draft.getByRole('group',{name:'VibeCanvas tools',exact:true}).getByRole('button',{name:'Select',exact:true}).click()
  const original=drawing.getByText('PRIVATE DRAFT ONLY',{exact:true}).first()
  await original.click()
  await draft.getByRole('button',{name:'Edit text on canvas',exact:true}).click()
  const text=drawing.getByLabel('Edit text on canvas',{exact:true})
  await text.waitFor()
  assert.equal(await text.inputValue(),'PRIVATE DRAFT ONLY')
  await text.fill('Updated private draft')
  const saved=page.waitForResponse(response=>{
   if(!response.url().endsWith('/fixture-host-rpc'))return false
   const p=response.request().postDataJSON()?.params
   return p?.p_action==='workspace_save'&&decodeBoard(visualSlidePayload(p.p_payload?.draft?.slides?.[0]?.body??''))?.objects.some(object=>object.kind==='text'&&object.text==='Updated private draft')
  })
  await text.press('Control+Enter')
  assert.equal((await (await saved).json()).error,null)
  await workspace.getByText(/Private draft · Draft saved$/).waitFor()
  assert.ok(decodeBoard(visualSlidePayload(workspaceState.draft.slides[0].body))?.objects.some(object=>object.kind==='text'&&object.text==='Updated private draft'))
  assert.equal(workspaceState.draft.slides[0].notes,privateSlide.notes)
  await showProgram()
  for(const viewport of [{width:390,height:844},{width:844,height:390},{width:1440,height:900}]){
   await page.setViewportSize(viewport)
   const box=await workspace.getByRole('region',{name:'Teaching canvas',exact:true}).boundingBox()
   assert.ok(box&&box.width>0&&box.height>0&&box.x>=-1&&box.y>=-1&&box.x+box.width<=viewport.width+1&&box.y+box.height<=viewport.height+1,'stage clipped '+JSON.stringify(viewport))
  }
  await workspace.getByRole('button',{name:'Browse VibeSchool',exact:true}).click()
  await page.waitForURL('**/onlineteacherv3')
  await returnFromHome()
  await page.reload();await ready();await showProgram()
  await showDraft()
  await draft.getByText('Updated private draft',{exact:true}).first().waitFor()
  await showProgram()
  sharedKind='board';sharedBody=richBoard
  await page.reload();await ready();await showProgram()
  sharedKind='teach';sharedBody=richSlide
  await context.setOffline(true)
  await context.setOffline(false)
  await ready()
  const another=await context.newPage()
  await another.goto(origin+'/onlineteacherv3?resumeRoom='+room)
  await another.locator('#app[data-v3-studio-live="original"][data-v3-room-id="'+room+'"][data-v3-session-role="teacher"][data-v3-account-id="'+account+'"]').waitFor({state:'visible'})
  assert.equal(new URL(another.url()).pathname,'/onlineteacherv3')
  await another.close()
  await page.goto(origin+'/onlineteacherv3')
  await page.goBack();await ready()
  await page.goForward();await returnFromHome()
  // In-place sign-out must detach the bound workspace rather than expose
  // a new Go Live launcher; the server separately denies a revoked reload.
  await page.evaluate(()=>{window.__accountLost=true;window.dispatchEvent(new Event('fixture-account-lost'))})
  await workspace.waitFor({state:'detached'})
  await page.getByText('Classroom access is no longer available.',{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'Go Live',exact:true}).count(),0)
  owned=false
  await page.reload()
  await page.getByText('Classroom access is unavailable.',{exact:true}).waitFor()
  assert.equal(await workspace.count(),0)
  assert.equal(commands.some(c=>c.action==='start'||c.action==='join'||c.action==='publish'),false)
  assert.deepEqual(errors,[])
  console.log('PASS: actual public owner Return, shared host identity, one audio, rich slide and board, private draft persistence, viewport and navigation recovery, fail-closed revocation')
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
})
