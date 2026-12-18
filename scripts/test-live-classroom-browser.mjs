import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {readFileSync,mkdirSync,existsSync,writeFileSync} from 'node:fs'
import {createLiveFixture,installUniversalViberFixture} from './live-classroom-test-fixture.mjs'
import {handleClassroomRequest,classroomRpcError} from '../lib/onlineteacherv3/classroom-commands.ts'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {extractNeutralStudioShell} from '../lib/onlineteacherv3/neutral-studio-shell.mjs'
import {publicV3Destination,publicImplementationPath} from '../lib/auth-routing.ts'
const neutralShell=extractNeutralStudioShell(readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8'))
const neutralCanary='PRIVATE_NEUTRAL_SHELL_BOOTSTRAP_CANARY'
const neutralRequests=[]
const neutralFullDocumentFetches=[]
const neutralLegacyRequests=[]
const neutralInternal='/onlineteacherv3/studio/shell'
const neutralPublic='/vibestudio/shell'
assert.equal(publicV3Destination(neutralInternal,()=>null),neutralPublic)
assert.equal(publicImplementationPath(neutralPublic),neutralInternal)
function serveNeutralShell(req,res,path){
 if(path==='/onlineteacherv3'&&['cors','same-origin'].includes(req.headers['sec-fetch-mode']))neutralFullDocumentFetches.push(path)
 // Model the production middleware's retired implementation GET redirect,
 // and public-to-internal rewrite using the actual canonical routing helpers.
 if(req.method!=='GET')return false
 if(path===neutralInternal){
  neutralLegacyRequests.push(path)
  res.writeHead(307,{Location:publicV3Destination(path,()=>null),'Cache-Control':'private, no-store'})
  res.end();return true
 }
 if(publicImplementationPath(path)!==neutralInternal)return false
 neutralRequests.push({cookie:req.headers.cookie??null,path})

 const body=JSON.stringify(neutralShell)
 assert.equal(body.includes(neutralCanary),false)
 res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
 res.end(body);return true
}

import {runStudioCommand,StudioCommandError} from '../lib/onlineteacherv3/studio-commands.ts'
import {hostProgram} from '../lib/onlineteacherv3/host-program.ts'

// Same committed SQL and React classroom as the pilot. Test-only identity
// transport is restricted to loopback; no real Supabase project or credentials.
const require=createRequire(import.meta.url)
const testModules='/tmp/live-test/node_modules'
const {build,transformSync}=require(testModules+'/esbuild')
// Execute the actual server page, substituting only fixture identity transport
// and client-component boundary. Never reproduce its host authorization logic.
const hostRouteCode=transformSync(readFileSync('app/onlineteacherv3/studio/page.tsx','utf8'),{loader:'tsx',format:'cjs',jsx:'automatic'}).code
const {isRoomId,classroomJoinHref}=await import('../lib/live/v3-join-route.mjs')
const routeModule=async(viewer,query)=>{
 const module={exports:{}}
 const NativeHostedClassroom=()=>null,HostProgram=()=>null,CreatorCanvasSurface=()=>null
 const identityClient=async()=>({rpc:async(_name,p)=>{try{return {data:await fixture.rpc(identity[viewer],p.p_action,p.p_session_id,p.p_version,p.p_payload,p.p_class_id),error:null}}catch(error){return {data:null,error}}}})
 const imports={'react/jsx-runtime':require(testModules+'/react/jsx-runtime'),'@/components/onlineteacherv3/CreatorCanvasSurface':CreatorCanvasSurface,'@/lib/identity/server':{identityClient},'../account':{readV3Account:async()=>({id:identity[viewer],handle:'@'+viewer})},'next/navigation':{redirect:href=>{throw Error('Unexpected host route redirect: '+href)}},'@/lib/live/v3-join-route.mjs':{isRoomId,classroomJoinHref},'@/lib/onlineteacherv3/studio-commands':{runStudioCommand},'@/lib/onlineteacherv3/host-program':{hostProgram},'@/components/onlineteacherv3/HostProgram':HostProgram,'@/components/live-classroom/LiveClassroom':{NativeHostedClassroom}}
 const resolve=name=>{if(!Object.hasOwn(imports,name))throw Error('Unmapped host route import '+name);return imports[name]}
 new Function('require','module','exports','process',hostRouteCode)(resolve,module,module.exports,{env:{...process.env,NEXT_PUBLIC_VIBE_LIVE_ENABLED:'true'}})
 const result=await module.exports.default({searchParams:Promise.resolve(query)})
 return result?.type===NativeHostedClassroom?{kind:'host',props:result.props}:result?.type===HostProgram?{kind:'program',props:result.props}:result?.type===CreatorCanvasSurface?{kind:'canvas',props:result.props}:null
}
const {chromium}=require(testModules+'/playwright')
// Exercise public sample-only design review before the existing protected live pilot.
const layoutContractPath=(process.env.CLASSROOM_PREVIEW_SCREENSHOTS||'/tmp/live-test/v3-populated-screenshots')+'/canonical-layout-contract.json'
if(process.env.TEST_LIVE_SLIDE_UPDATE!=='1'||!existsSync(layoutContractPath)){
 if(process.env.CLASSROOM_PREVIEW_BASE_URL)throw Error('The classroom pilot must use the isolated design fixture, never a hosted deployment')
 console.log('Running direct public design review and responsive browser isolation regression')
 await import('./test-classroom-preview-browser.mjs')
}
let fixture=await createLiveFixture({learning:true})
await fixture.db.exec('alter table public.vibetutor_student_invitations add primary key(id); alter table public.vibetutor_private_groups alter column id set default gen_random_uuid()')
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261106123211_vibetutor_private_lessons.sql',import.meta.url),'utf8'))
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261128070000_live_tuition_booking.sql',import.meta.url),'utf8'))
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261125000100_live_slide_study.sql',import.meta.url),'utf8'))
const liveUpdateEnabled=process.env.TEST_LIVE_SLIDE_UPDATE==='1'
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261127173000_live_classroom_slide_update.sql',import.meta.url),'utf8'))
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261129142400_live_classroom_canvas_image_objects.sql',import.meta.url),'utf8'))
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261129194203_live_classroom_viber_evidence.sql',import.meta.url),'utf8'))
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261129200004_live_classroom_viber_presence.sql',import.meta.url),'utf8'))
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261129213000_live_canvas_whiteboard_objects.sql',import.meta.url),'utf8'))
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261130110000_live_classroom_board_update.sql',import.meta.url),'utf8'))
await fixture.db.exec("create schema storage; create table storage.buckets(id text primary key,name text,public boolean not null,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb); alter table storage.objects enable row level security; grant usage on schema storage to authenticated,anon; grant select,insert,delete on storage.objects to authenticated; grant select on storage.buckets to authenticated;")
await fixture.db.exec(readFileSync(new URL('../supabase/migrations/20261121073938_live_private_session_assets.sql',import.meta.url),'utf8'))
const photoFixtureId=fixture.id(978)
const identity={teacher:fixture.teacher,learner:fixture.a,'learner-b':fixture.b,outsider:fixture.outsider,'metrics-viber':fixture.id(99),'metrics-viber-b':fixture.id(98),'metrics-host':fixture.parent,'metrics-outsider':fixture.otherTeacher}
const canvasPartFixture = `
import {CanvasToolPopup} from './components/live-classroom/CanvasToolPopup';
import {ObjectBoard} from './components/live-classroom/LiveObjectBoard';
const transferRoom='00000000-0000-4000-8000-000000000901';
function PhotoTransferFixture(){
 const empty={background:'plain',page:1,total:1,objects:[]};
 const [from,setFrom]=React.useState('VBOARD1:'+JSON.stringify({...empty,objects:[
  {id:'source-photo',kind:'image',x:30,y:30,w:90,h:70,angle:0,color:'#182b3a',stroke:1,image:{fit:'contain',roomId:transferRoom,fileId:'00000000-0000-4000-8000-000000000902'}}
 ]}));
 const [to,setTo]=React.useState('VBOARD1:'+JSON.stringify(empty));
 return <>{[['Slide',from,setFrom],['Whiteboard',to,setTo]].map(([label,value,onChange])=><section key={label} aria-label={label}>
  <ObjectBoard value={value} page={1} total={1} onChange={onChange} roomId={transferRoom} roomStatus="active" allowRoomPhotos disabled={false} onUndo={()=>{}} onRedo={()=>{}} canUndo={false} canRedo={false}/>
 </section>)}</>;
}
function CanvasPartFixture(){
 const [value,setValue]=React.useState('VBOARD1:'+JSON.stringify({background:'plain',page:1,total:1,objects:[
  {id:'photo',kind:'image',x:30,y:30,w:90,h:70,angle:0,color:'#182b3a',stroke:1,preparedImage:{fit:'contain',mime:'image/png',hash:'a'.repeat(64)}}
 ]}));
 return <>
  <div style={{position:'relative',height:180}}><CanvasToolPopup label="First tool palette"><p>First tool content</p></CanvasToolPopup><CanvasToolPopup label="Second tool palette"><p>Second tool content</p></CanvasToolPopup></div>
  <ObjectBoard value={value} page={1} total={1} onChange={setValue} disabled={false} onUndo={()=>{}} onRedo={()=>{}} canUndo={false} canRedo={false}/>
 </>;
}`;
const result=await build({
  stdin:{contents:canvasPartFixture+"\nimport React from 'react'; import {createRoot} from 'react-dom/client'; import LiveClassroom,{NativeInvitedClassroom,NativeHostedClassroom} from './components/live-classroom/LiveClassroom'; import ScheduledLiveClassroom from './components/vibetutor/ScheduledLiveClassroom'; import StudioParticipants from './app/onlineteacherv3/studio/participants/StudioParticipants'; import HostProgram from './components/onlineteacherv3/HostProgram'; import CreatorCanvasSurface from './components/onlineteacherv3/CreatorCanvasSurface'; import StudioAudio from './app/onlineteacherv3/studio/audio/StudioAudio'; const role=window.__fixtureRole||location.pathname.slice(1); const booking=new URLSearchParams(location.search).get('booking'); createRoot(document.getElementById('root')).render(window.__fixtureCanvasEntry?<CreatorCanvasSurface {...window.__fixtureCanvasEntry}/>:window.__fixtureProgramEntry?<HostProgram {...window.__fixtureProgramEntry}/>:window.__fixtureAudioEntry?<StudioAudio {...window.__fixtureAudioEntry}/>:window.__fixtureHostEntry?<NativeHostedClassroom {...window.__fixtureHostEntry}/>:new URLSearchParams(location.search).has('hostHeatmap')?<StudioParticipants accountId={"+JSON.stringify(identity)+"[role]} roomId={new URLSearchParams(location.search).get('room')} initialView={new URLSearchParams(location.search).get('view')==='roster'?'roster':'heatmap'}/>:new URLSearchParams(location.search).has('canvasParts')?<CanvasPartFixture/>:new URLSearchParams(location.search).has('photoTransfer')?<PhotoTransferFixture/>:booking?<ScheduledLiveClassroom lessonId={booking}/>:new URLSearchParams(location.search).has('native')?<NativeInvitedClassroom room={new URLSearchParams(location.search).get('room')} expectedId={"+JSON.stringify(identity)+"[role]}/>:<LiveClassroom classId={role==='teacher'&&!new URLSearchParams(location.search).has('standalone')?'"+fixture.cls+"':null} teacher={role==='teacher'||role==='metrics-host'} instantEntry={new URLSearchParams(location.search).get('executive')==='1'} launchOnly={new URLSearchParams(location.search).get('launch')==='1'} back='/'/>);",loader:'tsx',resolveDir:process.cwd()},
  bundle:true,write:false,outdir:'out',entryNames:'app',jsx:'automatic',platform:'browser',
  nodePaths:[testModules],define:{'process.env.NEXT_PUBLIC_VIBE_SCHEDULED_LIVE_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED':'"true"','process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VIBE_LIVE_DAILY_ENABLED':'"true"','process.env.NEXT_PUBLIC_VIBE_LIVE_VOICE_ENABLED':'"false"','process.env.NEXT_PUBLIC_VIBE_LIVE_MESH_PILOT_ENABLED':'"false"','process.env.NEXT_PUBLIC_VIBE_LIVE_SLIDE_UPDATE_ENABLED':JSON.stringify(liveUpdateEnabled?'true':'false')},
  plugins:[{name:'loopback-fixture',setup(b){
    b.onResolve({filter:/^(@\/lib\/supabase|next\/link)$/},args=>({path:args.path,namespace:'fixture'}))
    b.onLoad({filter:/.*/,namespace:'fixture'},args=>({loader:'jsx',resolveDir:process.cwd(),contents:args.path==='next/link'?
      "import React from 'react'; export default function Link({children,...props}) {return <a {...props}>{children}</a>}" :
      "const role=window.__fixtureRole||location.pathname.slice(1); const ids="+JSON.stringify(identity)+"; export const supabase={from:(name)=>{const root={id:'00000000-0000-4000-8000-000000000060',title:'Live fraction reading',subject:'Mathematics',grade:'Grade 4',asset_kind:'learner_notes',status:'active',visibility:'public'};const version={id:'00000000-0000-4000-8000-000000000061',resource_id:root.id,version:1,payload:{content_text:'One quarter means one of four equal parts.'},lifecycle_status:'certified',rights_status:'cleared',certified_at:'2026-11-21T08:00:00Z'};const scheme={id:'00000000-0000-4000-8000-000000000062',topic:'Fractions',teacher_id:ids.teacher,class_id:'00000000-0000-4000-8000-000000000010'};const link={scheme_lesson_id:scheme.id,resource_id:root.id,resource_version_id:version.id,target_type:'scheme_lesson'};const forbiddenNotes={...root,id:'00000000-0000-4000-8000-000000000063',title:'Private marking scheme',asset_kind:'teacher_notes'};const forbiddenCPA={...root,id:'00000000-0000-4000-8000-000000000064',title:'CPA lesson',grade:'Professional Studies'};const rows=name==='live_classroom_assets'&&location.search.includes('photoTransfer')&&!globalThis.__denyPhotoTransfer?[{id:'00000000-0000-4000-8000-000000000902',session_id:'00000000-0000-4000-8000-000000000901',mime_type:'image/png'}]:name==='learning_resources'?[{...root,learning_resource_versions:globalThis.__testResourceWithdrawn?[]:[version]},forbiddenNotes,forbiddenCPA]:name==='learning_resource_versions'?(globalThis.__testResourceWithdrawn?[]:[version]):name==='scheme_of_work'?[scheme]:name==='teaching_resource_links'?[link]:[];const filters=[];let start=0,end;const read=(row,key)=>key.startsWith('learning_resource_versions.')?row.learning_resource_versions?.[0]?.[key.split('.')[1]]:row[key];const matching=()=>rows.filter(row=>filters.every(fn=>fn(row))).slice(start,end);const q={select:()=>q,range:(from,to)=>{start=from;end=to+1;return q},abortSignal:()=>q,or:(filter)=>{const term=filter.split('%')[1]?.toLowerCase();if(term)filters.push(row=>[row.title,row.subject,row.grade].some(field=>field?.toLowerCase().includes(term)));return q},eq:(key,val)=>{filters.push(row=>read(row,key)===val);return q},in:(key,values)=>{filters.push(row=>values.includes(read(row,key)));return q},not:(key,op,val)=>{if(op==='is'&&val===null)filters.push(row=>read(row,key)!=null);return q},is:(key,val)=>{filters.push(row=>row[key]===val);return q},order:()=>q,limit:()=>q,maybeSingle:async()=>name==='live_classroom_assets'&&!location.search.includes('photoTransfer')?fetch('/fixture-photo').then(r=>r.json()).then(result=>({data:result.data&&filters.every(fn=>fn(result.data))?result.data:null,error:null})):({data:matching()[0]??null,error:null}),then:(resolve,reject)=>(name==='live_classroom_assets'&&globalThis.__holdPhotoTransfer?new Promise(done=>{globalThis.__resumePhotoTransfer=done}):Promise.resolve()).then(()=>({data:matching(),error:null})).then(resolve,reject)};return q},auth:{getUser:async()=>({data:{user:{id:ids[role]}},error:null}),getSession:async()=>({data:{session:!globalThis.__fixtureAccountLost&&(window.__fixtureHostEntry||window.__fixtureProgramEntry||window.__fixtureAudioEntry||window.__fixtureCanvasEntry||location.search.includes('native=1'))?{user:{id:ids[role]}}:null},error:null}),onAuthStateChange:callback=>{const lost=()=>callback('SIGNED_OUT',null);window.addEventListener('fixture-account-lost',lost);return {data:{subscription:{unsubscribe(){window.removeEventListener('fixture-account-lost',lost)}}}}}},rpc:async(name,params)=>{if(name==='vibetutor_my_lessons'&&globalThis.__testScheduleReadFailure)return {data:null,error:{message:'Schedule temporarily unavailable'}};try { const r=await fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,params})});return await r.json()} catch(e){return {data:null,error:{message:'Connection interrupted'}}}}}; supabase.storage={from:()=>({createSignedUrl:async()=>({data:{signedUrl:'/fixture-photo?bytes=1'},error:null})})}; export const getSupabaseClient=()=>supabase;"}))
  }}]
})
const assets=new Map(result.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
assert.ok(assets.has('/app.js')&&assets.has('/app.css'),'Actual UI and CSS bundle must exist')
const bookedAt=Date.now()
const scheduleFixture={id:'00000000-0000-4000-8000-000000000099',invitation_id:'00000000-0000-4000-8000-000000000098',title:'Fixture scheduled tuition',starts_at:new Date(bookedAt).toISOString(),ends_at:new Date(bookedAt+3600000).toISOString(),status:'scheduled'}
const bookingRows=[scheduleFixture]
let bookingPayload
let queue=Promise.resolve()
// Record exact HTTP adapter responses at the loopback transport boundary.
// A successful leave immediately navigates away, so Chromium may discard its
// response body before Playwright's Network.getResponseBody can retrieve it.
// Keep the actual serialized response, not a fabricated acknowledgement.
const nativeHttpEvidence=[]
// Test-only two-read barrier. Claim requests before the SQL queue, so the
// host publication can complete while the Viber's scoped private GET is held.
let scopedReadGate=null
function makeScopedReadGate(roomId,deviceId){
 const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
 const slots=Array.from({length:2},()=>{
  const arrival=deferred(),release=deferred(),completion=deferred()
  return {claimed:false,arrival:arrival.promise,released:release.promise,completion:completion.promise,
   arrive:arrival.resolve,release:release.resolve,complete:completion.resolve}
 })
 let count=0
 return {slots,claim(role,wire){
  const p=wire?.params
  if(count>=slots.length||role!=='metrics-viber'||wire?.name!=='vibe_live_command'||p?.p_action!=='get'||
    p.p_session_id!==roomId||p.p_class_id!==null||p.p_version!==null||
    p.p_payload?.host!==false||p.p_payload?.presenceDeviceId!==deviceId)return null
  const slot=slots[count++];slot.claimed=true;slot.arrive(wire);return slot
 },releaseAll(){for(const slot of slots)slot.release()}}
}
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname
  if(serveNeutralShell(req,res,path))return
  if(assets.has(path)){res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':'text/css'});return res.end(assets.get(path))}
  const role=path.slice(1)
  if(Object.hasOwn(identity,role)&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/html','Set-Cookie':'role='+role+'; HttpOnly; SameSite=Strict; Path=/'})
    return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><style>body{margin:0;font-family:system-ui}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>')
  }
  // Official public alias rewrites to the actual authorized Studio route.
  if((path==='/onlineteacherv3/studio'||publicImplementationPath(path)==='/onlineteacherv3/studio')&&req.method==='GET'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    if(!viewer||!Object.hasOwn(identity,viewer)){res.writeHead(403);return res.end()}
    const search=new URL(req.url,'http://127.0.0.1').searchParams
    const query={};for(const key of new Set(search.keys())){const values=search.getAll(key);query[key]=values.length===1?values[0]:values}
    const job=queue.then(()=>routeModule(viewer,query));queue=job.then(()=>undefined,()=>undefined)
    try{
      const entry=await job
      if(!entry){res.writeHead(403,{'Content-Type':'text/html'});return res.end('<p role="alert">Classroom access is unavailable.</p>')}
      res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body style="margin:0"><div id="root"></div><script>window.__fixtureRole='+JSON.stringify(viewer)+';window.'+(entry.kind==='canvas'?'__fixtureCanvasEntry':entry.kind==='program'?'__fixtureProgramEntry':'__fixtureHostEntry')+'='+JSON.stringify(entry.props).replace(/</g,'\\u003c')+'</script><script src="/app.js"></script></body></html>')
    }catch(error){res.writeHead(500);return res.end(String(error))}
  }
  // Use actual StudioAudio with SQL-backed owner read; no fabricated region.
  // Mesh transport remains disabled in this fixture, not production.
  if(path==='/onlineteacherv3/studio/audio'&&req.method==='GET'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    const room=new URL(req.url,'http://127.0.0.1').searchParams.get('room')
    if(!viewer||!Object.hasOwn(identity,viewer)||!isRoomId(room)){res.writeHead(403);return res.end()}
    const props={accountId:identity[viewer],roomId:room,enabled:true}
    res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'})
    return res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body style="margin:0"><div id="root"></div><script>window.__fixtureRole='+JSON.stringify(viewer)+';window.__fixtureAudioEntry='+JSON.stringify(props)+'</script><script src="/app.js"></script></body></html>')
  }
  // Fixture transport maps the real shell iframe URL onto the same bundled
  // production StudioParticipants; no fabricated participant response.
  if(path==='/onlineteacherv3/studio/participants'&&req.method==='GET'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    if(!viewer||!Object.hasOwn(identity,viewer)){res.writeHead(403);return res.end()}
    const query=new URL(req.url,'http://127.0.0.1').searchParams
    query.set('native','1');query.set('hostHeatmap','1')
    res.writeHead(302,{Location:'/'+viewer+'?'+query.toString(),'Cache-Control':'no-store'});return res.end()
  }
  if(path==='/onlineteacherv3'&&req.method==='GET'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    if(!viewer||!Object.hasOwn(identity,viewer)){res.writeHead(403);return res.end()}
    const profile={id:identity[viewer],name:'Lifecycle Fixture',email:'fixture@example.test',handle:'@lifecyclefixture',bio:'',professional:{headline:'',skills:'',location:'',available:false,rate:'',publicProfile:false,link:''}}
    const html=bindV3CreatorShell(readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')).replace('</head>',()=>'<script>window.__v3Account='+JSON.stringify(profile)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";window.__fixturePrivateCanary="'+neutralCanary+'";</script></head>')
    res.writeHead(200,{'Content-Type':'text/html'});return res.end(html)
  }
  if(path==='/api/onlineteacherv3/studio'&&req.method==='POST'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    if(!viewer||!Object.hasOwn(identity,viewer)){res.writeHead(403);return res.end()}
    let raw='';for await(const part of req)raw+=part
    const input=JSON.parse(raw)
    const job=queue.then(async()=>{
      if(input.action==='get'||(viewer==='metrics-host'&&['continuity','workspace_get','workspace_save','chat_list','chat_send','chat_toggle','chat_hide','publish_slide','publish_board','board_update','activity_start','activity_get','activity_end','presentation_blank'].includes(input.action))){
        if(input.expectedId!==identity[viewer])throw new StudioCommandError('Account changed.',409)
        return runStudioCommand(input,async(action,room,version,payload)=>{
          try{return await fixture.rpc(identity[viewer],action,room,version,payload,null)}
          catch(error){if(error.code==='42501')throw new StudioCommandError('Classroom access denied.',403);throw error}
        })
      }
      if(input.action!=='continuity')return {}
      const rows=await fixture.rpc(identity[viewer],'list',null,null,{host:false,continuityOnly:true},null)
      return {rooms:rows.filter(row=>['active','paused'].includes(row.status)&&['admitted','pending'].includes(row.waitingStatus))}
    })
    queue=job.then(()=>undefined,()=>undefined)
    try{const data=await job;res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({ok:true,data}))}catch(error){res.writeHead(error instanceof StudioCommandError?error.status:503,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({ok:false,message:error.message}))}
  }
  if(path==='/vibeclass/join'&&req.method==='GET'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    if(!viewer||!Object.hasOwn(identity,viewer)){res.writeHead(403);return res.end()}
    const search=new URL(req.url,'http://127.0.0.1').searchParams
    assert.equal(search.get('room'),search.get('resumeRoom'))
    search.set('native','1')
    res.writeHead(302,{Location:'/'+viewer+'?'+search.toString()});return res.end()
  }
  if(path==='/fixture-photo'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    if(!viewer||!Object.hasOwn(identity,viewer)){res.writeHead(403);return res.end()}
    const request=queue.then(async()=>{
      await fixture.db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+identity[viewer]+"',false)")
      try{
        return (await fixture.db.query('select id,title,session_id,uploader_id,mime_type,object_path,shared_at from public.live_classroom_assets where id=$1',[photoFixtureId])).rows[0]
      }finally{await fixture.db.exec('reset role')}
    })
    queue=request.then(()=>undefined,()=>undefined)
    const data=await request
    if(new URL(req.url,'http://127.0.0.1').searchParams.has('bytes')){
      if(!data){res.writeHead(403);return res.end()}
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'})
      return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZioAAAAASUVORK5CYII=','base64'))
    }
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
    return res.end(JSON.stringify({data:data??null}))
  }
  if(path==='/api/onlineteacherv3/classroom'&&req.method==='POST'){
    const viewer=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
    if(!viewer||!Object.hasOwn(identity,viewer)){res.writeHead(403);return res.end()}
    let raw='';for await(const part of req){raw+=part;if(raw.length>8192){res.writeHead(413);return res.end()}}
    const request=queue.then(async()=>{
      const localOrigin='http://127.0.0.1:'+server.address().port
      const person={teacher:fixture.teacher,learner:fixture.id(30),'learner-b':fixture.id(31),outsider:fixture.id(32),'metrics-viber':fixture.id(199),'metrics-viber-b':fixture.id(198),'metrics-host':fixture.id(196),'metrics-outsider':fixture.id(195)}[viewer]
      return handleClassroomRequest(new Request(localOrigin+path,{method:'POST',headers:{origin:req.headers.origin??'', 'content-type':req.headers['content-type']??''},body:raw}),localOrigin,true,async()=>({
        accountId:identity[viewer],personId:person,username:viewer==='outsider'?'fixture_viber':viewer==='teacher'?'fixture_teacher':'fixture_learner',
        invoke:async(action,room,version,payload)=>{try{return await fixture.rpc(identity[viewer],action,room,version,payload,null)}catch(e){throw classroomRpcError(e)}}
      }))
    })
    queue=request.then(()=>undefined,()=>undefined)
    const reply=await request
    const wireBody=await reply.text()
    const requestBody=JSON.parse(raw)
    nativeHttpEvidence.push({viewer,request:requestBody,status:reply.status,body:JSON.parse(wireBody)})
    res.writeHead(reply.status,Object.fromEntries(reply.headers));return res.end(wireBody)
  }
  if(path!=='/rpc'||req.method!=='POST'){res.writeHead(404);return res.end()}
  const userRole=(req.headers.cookie??'').match(/(?:^|;\s*)role=([a-z-]+)(?:;|$)/)?.[1]
  if(!userRole||!Object.hasOwn(identity,userRole)){res.writeHead(403);return res.end()}
  let body='';for await(const part of req){body+=part;if(body.length>300000){res.writeHead(413);return res.end()}}
  let gateWire
  if(scopedReadGate){try{gateWire=JSON.parse(body)}catch{/* Existing RPC parser returns its normal error. */}}
  const held=scopedReadGate?.claim(userRole,gateWire)
  let heldResponse
  if(held){
    res.once('finish',()=>held.complete({response:heldResponse}))
    res.once('close',()=>{if(!res.writableFinished)held.complete({error:'Scoped GET connection closed before response finished'})})
    await held.released
    if(res.destroyed)return
  }
  const job=async()=>{
    try{
      const {name,params:p}=JSON.parse(body)
      if(name==='vibetutor_my_lessons')return {data:userRole==='teacher'?bookingRows:[],error:null}
      if(name==='vibetutor_my_student_invites')return {data:userRole==='teacher'?[{id:scheduleFixture.invitation_id,student:'Fixture learner',status:'accepted'},{id:'pending-fixture',student:'Pending learner',status:'pending_guardian'}]:[],error:null}
      if(name==='vibetutor_schedule_lesson'){
        if(userRole!=='teacher'||p.p_invitation!==scheduleFixture.invitation_id)throw Error('Accepted tutor connection required')
        bookingPayload=p
        const id='00000000-0000-4000-8000-000000000100'
        bookingRows.push({id,invitation_id:p.p_invitation,title:p.p_title,starts_at:p.p_start,ends_at:p.p_end,status:'scheduled'})
        return {data:id,error:null}
      }
      if(name==='vibe_live_tuition_booking'){
        await fixture.db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+identity[userRole]+"',false)")
        try{return {data:(await fixture.db.query('select public.vibe_live_tuition_booking($1,$2) as out',[p.p_booking,p.p_action])).rows[0].out,error:null}}
        finally{await fixture.db.exec('reset role')}
      }
      if(name==='vibe_live_study_command'){
        await fixture.db.exec("set role authenticated; select set_config('request.jwt.claim.sub','"+identity[userRole]+"',false)")
        try{return {data:(await fixture.db.query('select public.vibe_live_study_command($1,$2,$3,$4::jsonb) as out',[p.p_action,p.p_class,p.p_id,JSON.stringify(p.p_payload)])).rows[0].out,error:null}}
        finally{await fixture.db.exec('reset role')}
      }
      if(name!=='vibe_live_command')throw Error('Unexpected RPC')
      const data=await fixture.rpc(identity[userRole],p.p_action,p.p_session_id,p.p_version,p.p_payload,p.p_class_id)
      return {data,error:null}
    }catch(e){return {data:null,error:{code:e.code,message:e.message}}}
  }
  const done=queue.then(job);queue=done.then(()=>undefined,()=>undefined)
  const response=await done
  if(held)heldResponse=response
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(response))
})
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)})
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({headless:true,executablePath:process.env.LIVE_TEST_CHROMIUM||undefined})
const contexts=[],errors=[]
const evidenceDirectory=process.env.V3_POPULATED_SCREENSHOTS||'/tmp/live-test/v3-populated-screenshots'
const evidenceVariant=liveUpdateEnabled?'sync':'standard'
let failureSequence=0
// Capture only isolated fixture browser state, never real user sessions.
// Call before nested finally blocks close the corresponding contexts.
async function captureClassroomFailure(page,label,error){
 if(page.isClosed())return
 const prefix=evidenceDirectory+'/failure-'+evidenceVariant+'-'+String(++failureSequence).padStart(2,'0')+'-'+label.replace(/[^a-zA-Z0-9_-]/g,'-')
 mkdirSync(evidenceDirectory,{recursive:true})
 const diagnostic=await page.evaluate(()=>{
  const rect=e=>e.getBoundingClientRect().toJSON()
  const inspect=e=>{const c=getComputedStyle(e);return {part:e.getAttribute('data-classroom-part'),label:e.getAttribute('aria-label'),rect:rect(e),position:c.position,visibility:c.visibility,overflowX:c.overflowX,overflowY:c.overflowY,transform:c.transform,animation:c.animation,scroll:[e.scrollWidth,e.scrollHeight],client:[e.clientWidth,e.clientHeight],inert:e.inert,animations:e.getAnimations().map(a=>({state:a.playState,time:a.currentTime}))}}
  const root=document.querySelector('[data-canonical-classroom]')
  return {viewport:{width:innerWidth,height:innerHeight,visual:visualViewport?{width:visualViewport.width,height:visualViewport.height,offsetLeft:visualViewport.offsetLeft,offsetTop:visualViewport.offsetTop,scale:visualViewport.scale}:null},role:root?.getAttribute('data-v3-session-role'),compact:root?.getAttribute('data-adaptive-compact'),parts:root?[inspect(root),...Array.from(root.querySelectorAll('[data-classroom-part]')).map(inspect)]:[],activeElement:document.activeElement?.getAttribute('aria-label')}
 }).catch(e=>({captureError:String(e)}))
 const record={label,error:String(error),diagnostic}
 console.error('CLASSROOM FAILURE GEOMETRY '+JSON.stringify(record))
 writeFileSync(prefix+'.json',JSON.stringify(record,null,2))
 await page.screenshot({path:prefix+'.png',animations:'allow',timeout:4000}).catch(e=>console.error('Failure screenshot unavailable '+String(e)))
}
async function communicationGeometry(panel){
 return panel.evaluate(el=>{
  const rect=e=>e.getBoundingClientRect().toJSON()
  const c=getComputedStyle(el),workspace=el.closest('[data-classroom-part="workspace"]')
  return {rect:rect(el),workspace:workspace?rect(workspace):null,viewport:{width:innerWidth,height:innerHeight,visual:visualViewport?{width:visualViewport.width,height:visualViewport.height,offsetLeft:visualViewport.offsetLeft,offsetTop:visualViewport.offsetTop,scale:visualViewport.scale}:null},position:c.position,transform:c.transform,animation:c.animation,boxSizing:c.boxSizing,inset:{top:c.top,right:c.right,bottom:c.bottom,left:c.left},animations:el.getAnimations().map(a=>({state:a.playState,time:a.currentTime,endTime:a.effect?.getComputedTiming().endTime}))}
 })
}
const measureCanvas=process.env.CANVAS_MEASURE==='1'
const publicationTimes=[]
function percentiles(samples){
 const sorted=[...samples].sort((a,b)=>a-b)
 const at=p=>Number(sorted[Math.ceil(sorted.length*p)-1].toFixed(1))
 return {samples:sorted.length,p50:at(.5),p95:at(.95)}
}
async function measurePresentation(buttonLocator,viewer,title){
 const started=performance.now()
 await buttonLocator.click()
 await see(viewer,title)
 if(measureCanvas)publicationTimes.push(performance.now()-started)
}
async function open(role,width=360,height=780,resume=''){
  const context=await browser.newContext({viewport:{width,height}})
  contexts.push(context);const page=await context.newPage()
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>errors.push(role+': '+e.message))
  await page.goto(origin+'/'+role+resume)
  return {page,context}
}
const button=(p,name)=>p.getByRole('button',{name,exact:true})
async function teacherTool(p,name){
 if(await button(p,name).count()===0)await button(p,'Tools').click()
 await button(p,name).click()
}
const dialog=p=>p.getByRole('dialog',{name:'Live classroom'})
async function see(p,text){await p.getByText(text,{exact:true}).first().waitFor({state:'visible'})}
async function noPageOverflow(p){
 const sizes=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.clientWidth])
 assert.ok(sizes[0]<=sizes[1]+1,'Page overflow: '+sizes.join('/'))
}
async function join(p){await p.getByRole('button',{name:/Browser lesson/}).click();await dialog(p).waitFor()}
async function assertStageUsesViewport(p,minHeightRatio){
 const bounds=await p.getByLabel('Shared lesson',{exact:true}).evaluate(el=>{
   const r=el.getBoundingClientRect();return {width:r.width,height:r.height,viewportWidth:innerWidth,viewportHeight:innerHeight}
 })
 assert.ok(bounds.width/bounds.viewportWidth>0.93,'Reading stage must use the device width: '+JSON.stringify(bounds))
 assert.ok(bounds.height/bounds.viewportHeight>minHeightRatio,'Reading stage must dominate the device height: '+JSON.stringify(bounds))
}
try{
 {
 // Test-only authenticated RPC transport; verify admission is not participation,
 // then the actual invited Viber component joins without another button click.
 // This is an isolated browser regression, never production acceptance.
 const command=async(role,action,id=null,payload={})=>{
   const response=await fetch(origin+'/rpc',{method:'POST',headers:{'Content-Type':'application/json',Cookie:'role='+role},body:JSON.stringify({name:'vibe_live_command',params:{p_action:action,p_class_id:null,p_session_id:id,p_version:null,p_payload:{...payload,host:role==='teacher'}}})})
   const result=await response.json()
   if(result.error)throw Error(result.error.message)
   return result.data
 }
 const invitedRoom=await command('teacher','start',null,{mode:'open',title:'Invited Viber fixture'})
 const invited=await open('outsider',390,844,'?launch=1&room='+invitedRoom.id)
 const denied=await open('learner',844,390,'?launch=1&room='+invitedRoom.id)
 try{
   const v=invited.page,d=denied.page
   await v.bringToFront()
   await button(v,'Request admission').click()
   await v.getByRole('heading',{name:'Waiting for admission'}).waitFor()
   await d.bringToFront()
   await button(d,'Request admission').click()
   await d.getByRole('heading',{name:'Waiting for admission'}).waitFor()
   assert.equal(await v.getByLabel('Find live lessons').count(),0,'An invitation must not detour through discovery')
   await noPageOverflow(v);await noPageOverflow(d)
   assert.equal((await command('teacher','get',invitedRoom.id)).participants.length,0)
   const waiting=(await command('teacher','wait_list',invitedRoom.id)).requests
   assert.equal(waiting.length,2)
   await command('teacher','wait_decide',invitedRoom.id,{studentId:fixture.id(30),admit:false})
   await command('teacher','wait_decide',invitedRoom.id,{studentId:fixture.id(32),admit:true})
   await v.bringToFront()
   await dialog(v).waitFor()
   assert.equal(new URL(v.url()).searchParams.get('resumeRoom'),invitedRoom.id)
   assert.equal((await command('teacher','get',invitedRoom.id)).participants.length,1)
   const assertV3ViberPalette=async()=>{
     assert.equal(await dialog(v).getAttribute('data-online-viber'),'true')
     assert.equal(await dialog(v).getAttribute('data-vibeclass-workspace'),'shared')
     assert.equal(await dialog(v).getAttribute('data-vibestudio-connected'),'true')
     assert.equal(await v.getByRole('region',{name:'Teaching canvas',exact:true}).count(),1)
     assert.equal(await button(v,'End class').count(),0,'Participant cannot see host-only controls')
     const colors=await dialog(v).evaluate(el=>({background:getComputedStyle(el).backgroundImage,blue:getComputedStyle(el).getPropertyValue('--vco-blue').trim()}))
     assert.ok(colors.background.includes('gradient'),'Admitted Viber uses the approved V3 blue shell, not the legacy green shell')
     assert.equal(colors.blue,'#0754d1')
     assert.equal(await v.getByLabel('Shared lesson',{exact:true}).evaluate(el=>getComputedStyle(el.parentElement).backgroundColor),'rgb(255, 255, 255)')
     assert.equal(await button(v,'Raise hand').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)')
   }
   await assertV3ViberPalette()
   const admittedRoom=await command('teacher','get',invitedRoom.id)
   const publicSlide='VSLIDE1:'+JSON.stringify({title:'V3 shared slide regression',body:'Canonical slide delivery',diagram:'none',theme:'paper',layout:'portrait',font:'normal',number:1,total:1})
   await fixture.rpc(fixture.teacher,'publish',invitedRoom.id,admittedRoom.version,{host:true,kind:'teach',body:publicSlide},null)
   await see(v,'V3 shared slide regression')
   await see(v,'Canonical slide delivery')
   await button(v,'Explore independently').click()
   await see(v,'Browsing independently')
   const beforeAdvance=await command('teacher','get',invitedRoom.id)
   const nextSlide='VSLIDE1:'+JSON.stringify({title:'V3 next shared page',body:'Host advances without interrupting exploration',diagram:'none',theme:'paper',layout:'portrait',font:'normal',number:1,total:1})
   await fixture.rpc(fixture.teacher,'publish',invitedRoom.id,beforeAdvance.version,{host:true,kind:'teach',body:nextSlide},null)
   // History count confirms the new server page reached the participant.
   await v.getByRole('navigation',{name:'Lesson progress'}).getByText('1 / 2',{exact:true}).waitFor()
   await see(v,'V3 shared slide regression')
   assert.equal(await v.getByLabel('Shared lesson',{exact:true}).getByText('V3 next shared page',{exact:true}).count(),0)
   await button(v,'Follow Live').click()
   await see(v,'V3 next shared page')
   await see(v,'Following live')
   const localView=v.getByLabel('Shared lesson',{exact:true})
   await button(v,'Zoom in lesson').click()
   await see(v,'Browsing independently')
   assert.equal(await localView.getAttribute('data-v3-zoom'),'1.25')
   await v.waitForFunction(()=>{const el=document.querySelector('[aria-label="Shared lesson"]');return el&&el.scrollWidth>el.clientWidth})
   await localView.evaluate(el=>{el.scrollLeft=el.scrollWidth})
   assert.ok(await localView.evaluate(el=>el.scrollLeft)>0,'Magnified content can pan horizontally inside the stage')
   await noPageOverflow(v)
   assert.equal((await command('teacher','get',invitedRoom.id)).prompt.body,nextSlide,'Zoom does not modify the shared lesson')
   await button(v,'Follow Live').click()
   assert.equal(await localView.getAttribute('data-v3-zoom'),null,'Follow Live restores fitted content')
   const viewportBounds=await localView.boundingBox();assert.ok(viewportBounds&&viewportBounds.width>100&&viewportBounds.height>100)
   const midpoint={x:Math.round(viewportBounds.x+viewportBounds.width/2),y:Math.round(viewportBounds.y+viewportBounds.height/2)}
   const points=distance=>[-distance,distance].map((dx,id)=>({x:midpoint.x+dx,y:midpoint.y,id}))
   const touch=await v.context().newCDPSession(v)
   try{
     await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2})
     await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(16)})
     await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(24)})
     await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(32)})
     await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
     await v.waitForFunction(()=>Number(document.querySelector('[aria-label="Shared lesson"]')?.getAttribute('data-v3-zoom'))>=1.8)
   }finally{await touch.send('Emulation.setTouchEmulationEnabled',{enabled:false});await touch.detach()}
   await button(v,'Follow Live').click()
   assert.equal(await localView.getAttribute('data-v3-zoom'),null)
   await button(v,'Notes').click()
   await v.getByLabel('Personal notes',{exact:true}).fill('Private V3 exploration note')
   await button(v,'Save notes').click()
   await see(v,'Notes saved privately')
   await v.getByRole('region',{name:'My notes'}).getByRole('button',{name:'Close',exact:true}).click()
   await button(v,'More').click()
   await button(v,'My workpad').click()
   await v.getByLabel('Private working',{exact:true}).fill('Private workbook draft')
   await v.getByRole('region',{name:'Private workpad'}).getByRole('button',{name:'Close',exact:true}).click()
   await see(v,'V3 next shared page')
   await button(v,'Full screen').click()
   await button(v,'Exit full screen').waitFor()
   await button(v,'Exit full screen').click()
   await noPageOverflow(v)
   await v.setViewportSize({width:844,height:390})
   await assertV3ViberPalette()
   await see(v,'V3 next shared page')
   await noPageOverflow(v)
   // Exercise the actual flagship host UI, not only fixture publication RPCs.
   const realHost=await open('teacher',1280,800,'?executive=1&standalone=1&launch=1&resumeRoom='+invitedRoom.id)
   try{
     const h=realHost.page
     await h.bringToFront()
     const hostRoom=dialog(h)
     await hostRoom.waitFor()
     assert.equal(await hostRoom.getAttribute('data-v3-approved-shell'),'true','Open host must mount the approved shared V3 renderer')
     assert.equal(await hostRoom.getAttribute('data-canonical-classroom'),'true')
     assert.equal(await hostRoom.getAttribute('data-classroom-kind'),'session')
     assert.equal(await h.locator('[data-canonical-classroom]').count(),1,'Host must have one canonical classroom')
     assert.equal(await hostRoom.getAttribute('data-v3-session-role'),'teacher')
     assert.equal(await hostRoom.getAttribute('data-v3-room-id'),invitedRoom.id)
     assert.equal(await hostRoom.locator('.p-learner-stage[data-v3-canvas]').count(),1)
     assert.equal(await hostRoom.getAttribute('data-vibeclass-workspace'),'shared')
     // Resuming an existing public program opens the program, not a blank draft.
     await hostRoom.getByRole('button',{name:'Open slides workspace',exact:true}).click()
     const canvas=hostRoom.getByRole('region',{name:'Slide canvas',exact:true})
     await canvas.waitFor()
     await hostRoom.getByRole('button',{name:'Resources',exact:true}).click()
     const resources=hostRoom.getByRole('complementary',{name:'Resources',exact:true})
     await resources.getByLabel('Import resource',{exact:true}).setInputFiles({name:'host-publication.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'vibeschool-slides',version:1,title:'Actual host presentation',slides:[{title:'Host Studio delivery',body:'Shared by the live Studio interface.'}]}))})
     await resources.getByRole('button',{name:'Insert',exact:true}).click()
     await resources.waitFor({state:'hidden'})
     await canvas.getByText('Host Studio delivery',{exact:true}).waitFor()
     const beforeHostPublish=await command('teacher','get',invitedRoom.id)
     assert.equal(beforeHostPublish.prompt.body,nextSlide,'Private Studio editing must not publish')
     const delivery=hostRoom.getByRole('group',{name:'Presentation controls',exact:true})
     await delivery.getByRole('button',{name:'Preview privately',exact:true}).click()
     await hostRoom.getByRole('region',{name:'Private presentation preview',exact:true}).waitFor()
     assert.equal((await command('teacher','get',invitedRoom.id)).prompt.id,beforeHostPublish.prompt.id,'Private preview must not publish')
     await delivery.getByRole('button',{name:'Present',exact:true}).click()
     await hostRoom.getByRole('region',{name:'Public program',exact:true}).waitFor()
     const delivered=await command('teacher','get',invitedRoom.id)
     assert.notEqual(delivered.prompt.id,beforeHostPublish.prompt.id,'Actual host UI publishes a new canonical prompt')
     await v.bringToFront()
     await see(v,'Host Studio delivery')
     await see(v,'Shared by the live Studio interface.')
     await noPageOverflow(v)
     // Verify the real host's existing server-authorized drawing grant in V3.
     assert.equal(await button(v,'Draw for teacher').count(),0,'No participant annotation without a grant')
     await h.bringToFront()
     await hostRoom.getByLabel('Invite learner to draw').selectOption(fixture.id(32))
     await hostRoom.getByLabel('Presentation annotation controls').getByRole('button',{name:'Invite',exact:true}).click()
     await v.bringToFront()
     await button(v,'Draw for teacher').click()
     const drawing=v.getByRole('img',{name:'Drawing surface',exact:true})
     // The SVG may extend past the scrollable landscape viewport. Draw only
     // on actual unobstructed hit targets, not arbitrary full-page coordinates.
     await drawing.scrollIntoViewIfNeeded()
     const points=await drawing.evaluate(svg=>{
       const r=svg.getBoundingClientRect()
       const stage=svg.closest('[aria-label="Shared lesson"]').getBoundingClientRect()
       const left=Math.max(r.left,stage.left,0),right=Math.min(r.right,stage.right,innerWidth)
       const top=Math.max(r.top,stage.top,0),bottom=Math.min(r.bottom,stage.bottom,innerHeight)
       const visible=[]
       for(const y of [.25,.5,.75])for(const x of [.2,.4,.6,.8]){
         const p={x:left+(right-left)*x,y:top+(bottom-top)*y}
         if(svg.contains(document.elementFromPoint(p.x,p.y)))visible.push(p)
       }
       return visible
     })
     assert.ok(points.length>=2,'An unobstructed drawing surface must be available in landscape')
     const first=points[0],last=points[points.length-1]
     await v.mouse.move(first.x,first.y)
     await v.mouse.down();await v.mouse.move(last.x,last.y,{steps:10});await v.mouse.up()
     await v.getByText(/1\/24 strokes/).waitFor()
     await button(v,'Submit drawing').click()
     await see(v,'Drawing sent for teacher review.')
     await h.bringToFront()
     await button(h,'Preview learner drawing').click()
     await button(h,'Share learner drawing').click()
     await hostRoom.getByRole('img',{name:'Shared presentation annotations',exact:true}).waitFor()
     await v.bringToFront()
     await v.getByRole('img',{name:'Shared presentation annotations',exact:true}).waitFor()
     // The original teaching-model catalogue is available inside the same V3 host workspace.
     await h.bringToFront()
     await hostRoom.getByRole('button',{name:'More',exact:true}).click()
     await hostRoom.getByRole('button',{name:'Interactive models',exact:true}).click()
     const models=hostRoom.getByRole('region',{name:'Interactive models',exact:true})
     await models.getByRole('combobox',{name:'Tool',exact:true}).selectOption('ruler')
     await models.getByRole('button',{name:'Add to private lesson',exact:true}).click()
     await models.waitFor({state:'hidden'})
     assert.equal((await command('teacher','get',invitedRoom.id)).prompt.id,delivered.prompt.id,'Adding a model is private')
     await delivery.getByRole('button',{name:'Preview privately',exact:true}).click()
     await hostRoom.getByRole('region',{name:'Private presentation preview',exact:true}).waitFor()
     assert.equal((await command('teacher','get',invitedRoom.id)).prompt.id,delivered.prompt.id,'Model preview is private')
     await delivery.getByRole('button',{name:'Present',exact:true}).click()
     await hostRoom.getByRole('region',{name:'Public program',exact:true}).waitFor()
     const modelProgram=await command('teacher','get',invitedRoom.id)
     assert.notEqual(modelProgram.prompt.id,delivered.prompt.id)
     await v.bringToFront()
     const explorer=v.getByRole('region',{name:'Explore diagram independently',exact:true})
     await explorer.waitFor()
     const slider=explorer.getByRole('slider').first()
     const original=await slider.inputValue()
     const max=await slider.getAttribute('max')
     await slider.press(original===max?'ArrowLeft':'ArrowRight')
     assert.notEqual(await slider.inputValue(),original,'Participant can manipulate the actual model')
     assert.equal((await command('teacher','get',invitedRoom.id)).prompt.body,modelProgram.prompt.body,'Personal exploration cannot modify the host program')
     await noPageOverflow(v)
   }finally{await realHost.context.close()}
   await v.reload()
   await dialog(v).waitFor()
   assert.equal((await command('teacher','get',invitedRoom.id)).participants.length,1,'Rejoining must not duplicate participation')
   await d.bringToFront()
   await d.getByRole('heading',{name:'Admission declined'}).waitFor()
   assert.equal(await dialog(d).count(),0)
   assert.equal((await command('teacher','get',invitedRoom.id)).participants.length,1,'Denied Viber cannot enter')
 }finally{
   await invited.context.close();await denied.context.close()
   const latest=await command('teacher','get',invitedRoom.id)
   await fixture.rpc(fixture.teacher,'end',invitedRoom.id,latest.version,{host:true},null)
 }
 }
 // Native registered entry uses the actual HTTP adapter and the existing
 // renderer, with only isolated authenticated fixture identity/SQL transport.
 {
 const hosted=await fixture.rpc(fixture.teacher,'start',null,null,{host:true,mode:'open',title:'Native workspace fixture'},null)
 const entered=await open('outsider',390,844,'?native=1&room='+hosted.id)
 const v=entered.page
 const nativeActions=[],directObservations=[]
 v.on('request',req=>{
   if(req.method()!=='POST')return
   const path=new URL(req.url()).pathname
   if(path==='/api/onlineteacherv3/classroom')nativeActions.push(req.postDataJSON())
   if(path==='/rpc'){
     const body=req.postDataJSON()
     if(body?.name==='vibe_live_command'&&body.params?.p_action==='get'&&body.params?.p_payload?.observePresence===true)directObservations.push(body.params)
   }
 })
 try{
   await v.bringToFront()
   await v.locator('[data-v3-action="request-admission"]').click()
   await v.getByText('Waiting for teacher approval. You will enter automatically when admitted.',{exact:true}).waitFor()
   assert.equal(await dialog(v).count(),0)
   assert.equal((await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)).participants.length,0)
   await fixture.rpc(fixture.teacher,'wait_decide',hosted.id,null,{host:true,studentId:fixture.id(32),admit:true},null)
   const joined=v.locator('#product.p-classroom[data-v3-approved-shell="true"][data-v3-classroom-workspace][data-v3-session-role="viber"][data-v3-room-id="'+hosted.id+'"][data-v3-account-id="'+fixture.outsider+'"]')
   await joined.waitFor()
   assert.equal(await joined.count(),1)
   assert.equal(await joined.getAttribute('data-canonical-classroom'),'true')
   assert.equal(await joined.getAttribute('data-v3-studio-live'),'original','Registered Viber mounts original Studio')
   assert.equal(await joined.locator('#app[data-readonly=true]').count(),1)
   assert.equal(await joined.locator('#slideTitle,#slideBody,#add,#save').count(),0)
   assert.equal(await joined.getAttribute('data-classroom-kind'),'session')
   assert.equal(await v.locator('[data-canonical-classroom]').count(),1,'Registered Viber must have one canonical classroom')
   assert.equal(await joined.locator('.p-learner-stage[data-v3-canvas]').count(),1)
   assert.equal(await joined.getAttribute('data-vibestudio-connected'),null,'No legacy renderer substitution')
   assert.match(await joined.evaluate(el=>getComputedStyle(el).backgroundImage),/^radial-gradient\((?:ellipse )?at 50% 0(?:px|%), rgb\(255, 255, 255\) 0(?:px|%), rgba\(0, 0, 0, 0\) 70%\)$/,'Actual live Viber must use the approved Studio radial backdrop')
   assert.equal(await joined.locator('.p-header').count(),1)
   assert.equal(await joined.locator('.p-learner-bar').count(),1)
   assert.equal(await button(v,'End class').count(),0)
   const joins=nativeActions.filter(x=>x.action==='join')
   assert.equal(joins.length,1,'Entry must register exactly once, then mount the existing renderer')
   await v.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/classroom'&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='get'&&res.request().postDataJSON()?.observePresence===true&&res.ok())
   const observed=nativeActions.filter(x=>x.action==='get'&&x.observePresence===true)
   assert.ok(observed.length>0,'Mounted visible Viber refresh must observe native presence')
   assert.ok(observed.every(x=>x.roomId===hosted.id&&x.presenceDeviceId===joins[0].presenceDeviceId),'Presence uses exactly the registered device')
   assert.equal(directObservations.length,0,'Canonical private reads must not duplicate native heartbeat')
   const metricsPanel=joined.locator('[aria-label="Session metrics"]')
   await metricsPanel.waitFor()
   const serverSnapshot=await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)
   if(serverSnapshot.sessionMetrics==null){
     assert.equal(await metricsPanel.getAttribute('data-metrics-available'),'false','Pre-migration metrics must remain unknown')
     assert.equal(await joined.locator('[aria-label="Elapsed teaching time"]').innerText(),'—')
     assert.match(await metricsPanel.locator('[aria-label="Registered Vibers"]').innerText(),/^—\s+registered$/)
   }else{
     await metricsPanel.locator('[aria-label="Registered Vibers"]').getByText(String(serverSnapshot.sessionMetrics.registeredParticipantCount),{exact:false}).waitFor()
     assert.equal(await metricsPanel.getAttribute('data-metrics-available'),'true')
   }
   const current=await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)
   await fixture.rpc(fixture.teacher,'publish',hosted.id,current.version,{host:true,kind:'teach',body:'Native synchronized presentation'},null)
   await see(v,'Native synchronized presentation')
   const rail=joined.getByRole('navigation',{name:'Lesson progress'})
   const openOriginalRail=async()=>{
     if(!await rail.isVisible()){
       const open=joined.getByRole('button',{name:'Open slide rail',exact:true})
       await open.waitFor({state:'visible'});await open.click()
       await rail.waitFor({state:'visible'})
       assert.equal(await joined.getByRole('button',{name:'Close slide rail',exact:true}).getAttribute('aria-expanded'),'true')
     }
   }
   await openOriginalRail()
   assert.equal(await rail.getAttribute('data-expanded'),'false','Canvas-first native classroom starts with slides collapsed')
   await rail.getByRole('button',{name:/^Slides/}).click()
   await rail.getByRole('button',{name:'Lesson page 1',exact:true}).waitFor()
   const original=await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)
   const nativeSlide='VSLIDE1:'+JSON.stringify({title:'Native populated slide',body:'Actual shared classroom slide',diagram:'none',theme:'paper',layout:'wide',font:'normal',number:2,total:2})
   await fixture.rpc(fixture.teacher,'publish',hosted.id,original.version,{host:true,kind:'teach',body:nativeSlide},null)
   const shared=joined.getByRole('region',{name:'Shared lesson',exact:true})
   try{await shared.getByText('Native populated slide',{exact:true}).waitFor()}
   catch(error){
     // Preserve the existing visibility assertion and capture its actual
     // mounted ancestor chain before this fixture closes the context.
     const slideGeometry=await shared.getByText('Native populated slide',{exact:true}).evaluate(el=>{
       const nodes=[]
       for(let node=el;node;node=node.parentElement){
         const c=getComputedStyle(node)
         nodes.push({tag:node.tagName,id:node.id,className:typeof node.className==='string'?node.className:null,rect:node.getBoundingClientRect().toJSON(),
          display:c.display,visibility:c.visibility,contentVisibility:c.contentVisibility,hidden:node.hidden,inert:node.inert,
          position:c.position,overflow:[c.overflowX,c.overflowY],boxSizing:c.boxSizing,containerType:c.containerType,
          width:c.width,height:c.height,minWidth:c.minWidth,minHeight:c.minHeight,maxWidth:c.maxWidth,maxHeight:c.maxHeight,
          flex:c.flex,flexDirection:c.flexDirection,alignItems:c.alignItems,alignSelf:c.alignSelf,gridTemplateRows:c.gridTemplateRows,
          gridTemplateColumns:c.gridTemplateColumns,fontSize:c.fontSize,lineHeight:c.lineHeight,client:[node.clientWidth,node.clientHeight],scroll:[node.scrollWidth,node.scrollHeight]})
       }
       return nodes
     },undefined,{timeout:2000}).catch(e=>({captureError:String(e)}))
     console.error('NATIVE STRUCTURED SLIDE GEOMETRY '+JSON.stringify(slideGeometry))
     await captureClassroomFailure(v,'native-structured-slide',error)
     throw error
   }
   const programSlot=joined.locator('#programStage')
   const programGeometry=await programSlot.evaluate(el=>({display:getComputedStyle(el).display,alignItems:getComputedStyle(el).alignItems,width:el.clientWidth,height:el.clientHeight,stage:el.querySelector('[aria-label="Shared lesson"]')?.getBoundingClientRect().toJSON()}))
   assert.equal(programGeometry.display,'flex','Original program slot must allocate a bounded live flex stage')
   assert.equal(programGeometry.alignItems,'stretch')
   assert.ok(programGeometry.stage&&programGeometry.stage.width>=programGeometry.width*.8&&programGeometry.stage.height>100,'Populated lesson must not collapse inside the program slot '+JSON.stringify(programGeometry))
   await rail.getByRole('button',{name:'Lesson page 2',exact:true}).waitFor()
   const modes=joined.getByRole('group',{name:'Presentation mode'})
   const screenshotDir=process.env.V3_POPULATED_SCREENSHOTS||'/tmp/live-test/v3-populated-screenshots'
   mkdirSync(screenshotDir,{recursive:true})
   const captureNative=async(width,height,state)=>v.screenshot({path:screenshotDir+'/native-'+(liveUpdateEnabled?'sync':'standard')+'-'+width+'x'+height+'-'+state+'.png',animations:'disabled'})
   // Audit all active mobile control regions together. Deliberately scroll
   // each control into its own slot; never bypass browser hit-testing.
   const auditTouchRegions=async(width,height,state,selectors)=>{
     if(width>900&&height>540)return
     const failures=[],checked=[]
     for(const selector of selectors){
       const region=joined.locator(selector)
       if(!await region.count()||!await region.isVisible())continue
       const controls=region.locator('button,select,input:not([type="hidden"]),a[href],[role="button"]')
       for(let i=0;i<await controls.count();i++){
         const control=controls.nth(i)
         if(!await control.isVisible())continue
         const result=await control.evaluate(el=>{
           el.scrollIntoView({block:'nearest',inline:'center',behavior:'instant'})
           const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,top=document.elementFromPoint(x,y)
           const label=el.getAttribute('aria-label')||el.textContent?.trim()||el.getAttribute('title')||el.tagName
           return {label,rect:r.toJSON(),hit:!!top&&el.contains(top),interceptor:top?.closest('button,select,input,a,[role="button"]')?.outerHTML.slice(0,240)||top?.outerHTML.slice(0,240)}
         })
         checked.push(result.label)
         if(!result.hit||result.rect.width<=0||result.rect.height<=0)failures.push({selector,...result})
       }
     }
     console.log('Mobile touch audit '+JSON.stringify({width,height,state,checked,failures}))
     assert.deepEqual(failures,[],'All active mobile touch regions must receive actual center hits '+width+'x'+height+' '+state)
   }
   for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
     await v.setViewportSize({width,height})
     await metricsPanel.waitFor({state:'visible'})
     assert.equal(await joined.locator('[aria-label="Elapsed teaching time"]').isVisible(),true,'Authoritative clock visible at '+width+'x'+height)
     assert.equal(await joined.locator('[aria-label="Registered Vibers"]').isVisible(),true,'Registered count visible at '+width+'x'+height)
     const exploreMode=modes.getByRole('button',{name:'Explore Independently',exact:true})
     const modeRegions=await modes.evaluate(el=>{const group=el.getBoundingClientRect();return {group:group.toJSON(),buttons:[...el.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {label:b.textContent,rect:r.toJSON(),hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),contained:r.left>=group.left-1&&r.right<=group.right+1}})}})
     assert.ok(modeRegions.buttons.length===3&&modeRegions.buttons.every(b=>b.hit&&b.contained&&b.rect.width>0&&b.rect.height>0),'All mode targets must be independently reachable at '+width+'x'+height+' '+JSON.stringify(modeRegions))
     const modeTool=joined.getByRole('button',{name:/^(Expand|Collapse) teaching tools$/})
     if(await modeTool.isVisible()){
       const [modeBox,toolBox]=await Promise.all([exploreMode.boundingBox(),modeTool.boundingBox()])
       assert.ok(modeBox&&toolBox&&(modeBox.x+modeBox.width<=toolBox.x+1||toolBox.x+toolBox.width<=modeBox.x+1||modeBox.y+modeBox.height<=toolBox.y+1||toolBox.y+toolBox.height<=modeBox.y+1),'Presentation mode and tool controls must not overlap '+JSON.stringify({width,height,modeBox,toolBox}))
       for(const control of [exploreMode,modeTool])assert.equal(await control.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true,'Compact navigation control must receive its own center hit at '+width+'x'+height)
     }
     await modes.getByRole('button',{name:'Explore Independently',exact:true}).click()
     await openOriginalRail()
     // Verify real collapse/reopen and independent hit targets before selecting a slide.
     const railToggle=rail.getByRole('button',{name:/^Slides(?: · \d+)?$/})
     const assertIndependentTargets=async()=>{
       const tool=joined.getByRole('button',{name:/^(Expand|Collapse) teaching tools$/})
       if(!await tool.isVisible())return
       const boxes=await Promise.all([railToggle.boundingBox(),tool.boundingBox()])
       const [r,t]=boxes
       assert.ok(r&&t&&(r.x+r.width<=t.x+1||t.x+t.width<=r.x+1||r.y+r.height<=t.y+1||t.y+t.height<=r.y+1),'Slide and contextual tool triggers must occupy distinct hit regions '+JSON.stringify({width,height,boxes}))
       for(const target of [railToggle,tool]){
        assert.equal(await target.evaluate(el=>{const r=el.getBoundingClientRect();const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!top&&el.contains(top)}),true,'Visible trigger must receive actual center hit')
       }
     }
     await assertIndependentTargets()
     if(width<=900||height<=540){
       const tracks=await rail.evaluate(el=>Array.from(el.children).map(n=>({label:n.getAttribute('aria-label')||n.textContent?.slice(0,80),rect:n.getBoundingClientRect().toJSON(),scroll:[n.scrollWidth,n.scrollHeight],client:[n.clientWidth,n.clientHeight]})))
       assert.equal(tracks.length,3,'Expanded drawer retains toggle, thumbnail list and return action')
       for(let i=0;i<tracks.length;i++){const a=tracks[i].rect;assert.ok(a.width>0&&a.height>0,'Drawer track collapsed '+JSON.stringify({width,height,tracks}));if(i>0)assert.ok(tracks[i-1].rect.bottom<=a.top+1,'Vertical drawer tracks overlap '+JSON.stringify({width,height,tracks}))}
       console.log('Compact slide drawer tracks '+JSON.stringify({width,height,tracks}))
     }
     await auditTouchRegions(width,height,'drawer-open',['#app>.top','#nav','[data-classroom-part="rail"]','#bottom'])
     await railToggle.click()
     assert.equal(await railToggle.getAttribute('aria-expanded'),'false')
     assert.equal(await rail.getByRole('button',{name:'Lesson page 1',exact:true}).count(),0)
     assert.ok(await rail.getByRole('button',{name:'Return to Live',exact:true}).isVisible(),'Collapsed rail retains Return to Live')
     await railToggle.click()
     assert.equal(await railToggle.getAttribute('aria-expanded'),'true')
     await assertIndependentTargets()
     const railBoxes=await rail.evaluate(n=>Array.from(n.children).map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}}))
     assert.equal(railBoxes.length,3,'Expanded rail must retain toggle, list and return')
     for(let i=0;i<railBoxes.length;i++)for(let j=i+1;j<railBoxes.length;j++){
       const a=railBoxes[i],b=railBoxes[j]
       assert.ok(a.width>0&&a.height>0&&b.width>0&&b.height>0&&(a.x+a.width<=b.x+1||b.x+b.width<=a.x+1||a.y+a.height<=b.y+1||b.y+b.height<=a.y+1),'Expanded canonical rail tracks must not overlap '+JSON.stringify({width,height,a,b}))
     }
     await rail.getByRole('button',{name:'Lesson page 1',exact:true}).click()
     await shared.getByText('Native synchronized presentation',{exact:true}).waitFor()
     await captureNative(width,height,'explore')
     assert.equal(await rail.getByRole('button',{name:'Lesson page 1',exact:true}).getAttribute('aria-current'),'page')
     await rail.getByRole('button',{name:'Return to Live',exact:true}).click()
     await shared.getByText('Native populated slide',{exact:true}).waitFor()
     assert.equal(await modes.getByRole('button',{name:'Follow Live',exact:true}).getAttribute('aria-pressed'),'true')
     if(width<=900||height<=540){
       const closeRail=joined.getByRole('button',{name:'Close slide rail',exact:true})
       assert.equal(await closeRail.count(),1,'Compact open drawer must expose exactly one close action')
       assert.equal(await closeRail.evaluate(el=>{const r=el.getBoundingClientRect();return !!el.closest('[data-classroom-part="rail"]')&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true,'Drawer close must be reachable inside the visible rail at '+width+'x'+height)
       await closeRail.click()
       await rail.waitFor({state:'hidden'})
       assert.equal(await joined.getByRole('button',{name:'Open slide rail',exact:true}).getAttribute('aria-expanded'),'false')
     }
     const bounds=await shared.boundingBox()
     console.log('Native populated viewport geometry '+width+'x'+height+' '+JSON.stringify(await shared.evaluate(el=>{const nodes=[el,el.parentElement,el.parentElement?.parentElement,el.closest('.p-learner-layout'),el.closest('.p-learner'),el.closest('#product'),document.querySelector('#product .p-header'),document.querySelector('#product .p-learner-bar')];return nodes.filter(Boolean).map(node=>{const rect=node.getBoundingClientRect(),style=getComputedStyle(node);return {label:node.getAttribute('aria-label')||node.className,x:rect.x,y:rect.y,width:rect.width,height:rect.height,scrollWidth:node.scrollWidth,scrollHeight:node.scrollHeight,display:style.display,flex:style.flex,gridTemplateRows:style.gridTemplateRows}})})))
     assert.ok(bounds&&bounds.width>=100&&bounds.height>=100&&bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=height+1,'Populated native stage must fit viewport')
     await noPageOverflow(v)
     await captureNative(width,height,'follow-live')
     if(width===320){
       const head=joined.locator('[data-classroom-part="header"]'),dock=joined.locator('[data-classroom-part="dock"]')
       const headerToggle=joined.getByRole('button',{name:'Toggle classroom header controls',exact:true})
       const dockToggle=joined.getByRole('button',{name:'Toggle classroom session controls',exact:true})
       const headBox=await head.boundingBox(),dockBox=await dock.boundingBox()
       assert.ok(headBox&&headBox.height<=100,'Compact populated header must stay bounded '+JSON.stringify(headBox))
       assert.ok(dockBox&&dockBox.height<=116,'Compact populated dock must stay bounded '+JSON.stringify(dockBox))
       await headerToggle.click()
       assert.equal(await headerToggle.getAttribute('aria-expanded'),'false')
       assert.equal(await joined.locator('[data-classroom-header-controls]').isVisible(),false)
       await dockToggle.click()
       assert.equal(await dockToggle.getAttribute('aria-expanded'),'false')
       assert.equal(await joined.locator('[data-classroom-dock-controls]').isVisible(),false)
       assert.ok(await joined.getByRole('button',{name:'Leave classroom',exact:true}).isVisible(),'Exit stays accessible with collapsed session controls')
       const expandedCanvas=await shared.boundingBox()
       assert.ok(expandedCanvas&&expandedCanvas.height>bounds.height,'Collapsing secondary controls must return space to the populated lesson')
       await captureNative(width,height,'controls-collapsed')
       await headerToggle.click()
       await dockToggle.click()
       assert.equal(await headerToggle.getAttribute('aria-expanded'),'true')
       assert.equal(await dockToggle.getAttribute('aria-expanded'),'true')
       assert.ok(await modes.getByRole('button',{name:'Follow Live',exact:true}).isVisible())
       await captureNative(width,height,'controls-reopened')
     }
     // Actual hit-testing, not merely visibility: the exit/fullscreen group
     // must occupy a separate box from the incumbent communication strip.
     const dockBounds=await joined.locator('[data-classroom-dock-controls]').boundingBox()
     const exitBounds=await joined.locator('[data-classroom-dock-exit]').boundingBox()
     assert.ok(dockBounds&&exitBounds&&(dockBounds.x+dockBounds.width<=exitBounds.x+1||exitBounds.x+exitBounds.width<=dockBounds.x+1||dockBounds.y+dockBounds.height<=exitBounds.y+1||exitBounds.y+exitBounds.height<=dockBounds.y+1),'Canonical dock control and exit slots must not overlap '+JSON.stringify({dockBounds,exitBounds,width,height}))
     if(width<=900||height<=540){
       const dockSlots=await joined.locator('#bottom>.sessionFooter').evaluate(el=>Array.from(el.children).filter(n=>n.matches('[data-classroom-dock-audio],[data-classroom-dock-controls],[data-classroom-dock-exit]')&&!n.hidden).map(n=>({slot:n.getAttributeNames().find(k=>k.startsWith('data-classroom-dock-')),rect:n.getBoundingClientRect().toJSON()})))
       assert.equal(dockSlots.length,3)
       for(let i=0;i<dockSlots.length;i++)for(let j=i+1;j<dockSlots.length;j++){const a=dockSlots[i].rect,b=dockSlots[j].rect;assert.ok(a.width>0&&a.height>0&&b.width>0&&b.height>0&&(a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1),'All three session dock slots must be disjoint '+JSON.stringify({width,height,dockSlots}))}
       await auditTouchRegions(width,height,'follow-live',['#app>.top','#nav','#tools','.stagefoot','#bottom'])
     }
     await joined.getByRole('button',{name:'Questions',exact:true}).click()
     await joined.getByRole('region',{name:'Ask teacher',exact:true}).waitFor()
     await captureNative(width,height,'questions')
     await joined.getByRole('region',{name:'Ask teacher',exact:true}).getByRole('button',{name:'Close',exact:true}).click()
     await joined.getByRole('button',{name:'My Notes',exact:true}).click()
     await joined.getByRole('region',{name:'My notes',exact:true}).waitFor()
     await captureNative(width,height,'notes')
     await joined.getByRole('region',{name:'My notes',exact:true}).getByRole('button',{name:'Close',exact:true}).click()
     const chatButton=joined.getByRole('navigation',{name:'Learner tools'}).getByRole('button',{name:/^Chat(?: · .*)?$/})
     await chatButton.click()
     const chatPanel=joined.getByRole('dialog',{name:'Class chat',exact:true})
     await chatPanel.waitFor()
     await chatPanel.getByRole('navigation',{name:'Chat channels'}).waitFor()
     const comm=joined.getByRole('complementary',{name:'Classroom communication panel'})
     await comm.getByRole('tab',{name:'Chat',exact:true}).waitFor()
     if(width<=900||height<=540)assert.equal(await comm.evaluate(e=>getComputedStyle(e).position),'absolute','Compact chat uses a sheet or drawer without consuming canvas tracks')
     assert.equal(await comm.getByRole('tab',{name:'Chat',exact:true}).getAttribute('aria-selected'),'true')
     if(width>=1100){const p=await comm.boundingBox(),s=await shared.boundingBox();assert.ok(p&&s&&p.x>=s.x+s.width-1,'Reference communication must occupy the right column')}
     const commTracks=await comm.locator('#inspector').evaluate(el=>{
       const tabs=el.querySelector(':scope>[role=tablist]'),content=el.querySelector(':scope>section[aria-label="Class chat"]')
       return {tabs:tabs?.getBoundingClientRect().toJSON(),content:content?.getBoundingClientRect().toJSON(),position:content&&getComputedStyle(content).position,body:el.getBoundingClientRect().toJSON()}
     })
     assert.equal(commTracks.position,'relative','Class chat must be docked inside the canonical inspector rather than floating over tabs')
     assert.ok(commTracks.tabs&&commTracks.content&&commTracks.tabs.height>0&&commTracks.content.height>0&&commTracks.tabs.bottom<=commTracks.content.top+1,'Communication navigation and chat content must not overlap '+JSON.stringify({width,height,commTracks}))
     console.log('Docked communication tracks '+JSON.stringify({width,height,commTracks}))
     await auditTouchRegions(width,height,'chat-open',['[data-classroom-part="communication"]','#bottom'])
     await captureNative(width,height,'chat')
     await comm.getByRole('tab',{name:'Questions',exact:true}).click()
     await comm.getByRole('region',{name:'Ask teacher',exact:true}).waitFor()
     await auditTouchRegions(width,height,'questions-tab',['[data-classroom-part="communication"]','#bottom'])
     await comm.getByRole('tab',{name:'Notes',exact:true}).click()
     await comm.getByRole('region',{name:'My notes',exact:true}).waitFor()
     await auditTouchRegions(width,height,'notes-tab',['[data-classroom-part="communication"]','#bottom'])
     await comm.getByRole('tab',{name:'Chat',exact:true}).click()
     await chatPanel.waitFor()
     await chatPanel.getByRole('button',{name:'Close class chat',exact:true}).click()
     await chatPanel.waitFor({state:'hidden'})
     await noPageOverflow(v)
     console.log('PASS: populated native Viber slide navigation and private communication at '+width+'x'+height)
   }
   // Restore the original published page for the existing recovery assertions.
   const restore=await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)
   await fixture.rpc(fixture.teacher,'publish',hosted.id,restore.version,{host:true,kind:'teach',body:'Native synchronized presentation'},null)
   await shared.getByText('Native synchronized presentation',{exact:true}).waitFor()
   await v.locator('[data-v3-action="raise-hand"]').click()
   await v.getByText('Hand raised — teacher notified',{exact:true}).waitFor()
   const host=await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)
   assert.equal(host.participants.length,1);assert.equal(host.participants[0].needsHelp,true)
   await v.reload()
   await joined.waitFor()
   await see(v,'Native synchronized presentation')
   const recovered=nativeActions.filter(x=>x.action==='join')
   assert.equal(recovered.length,1,'Registered recovery must not issue another join')
   assert.ok(nativeActions.filter(x=>x.action==='get').every(x=>x.roomId===hosted.id&&x.presenceDeviceId===recovered[0].presenceDeviceId))
   for(const [width,height] of [[390,844],[844,390],[1440,900]]){
     await v.setViewportSize({width,height})
     const bounds=await joined.locator('.p-learner-stage').boundingBox()
     assert.ok(bounds&&bounds.width>0&&bounds.height>0&&bounds.x>=-1&&bounds.x+bounds.width<=width+1,'Native approved canvas clipped')
     await noPageOverflow(v)
   }
   await entered.context.setOffline(true)
   await entered.context.setOffline(false)
   await see(v,'Native synchronized presentation')
   await joined.getByRole('button',{name:'Browse VibeSchool',exact:true}).click()
   await v.waitForURL('**/onlineteacherv3')
   await v.getByRole('navigation',{name:'Current classrooms'}).getByRole('button',{name:'Return to class',exact:true}).click()
   await v.waitForURL(url=>url.searchParams.get('resumeRoom')===hosted.id)
   await joined.waitFor()
   await see(v,'Native synchronized presentation')
   assert.equal(nativeActions.filter(x=>x.action==='join').length,1,'Browse and Return cannot register twice')
   assert.ok(nativeActions.filter(x=>x.observePresence===true).every(x=>x.action==='get'&&x.presenceDeviceId===recovered[0].presenceDeviceId))
   assert.equal(directObservations.length,0,'Recovery retains one native presence authority')
   assert.equal((await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)).participants.length,1)
   const latest=await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)
   await fixture.rpc(fixture.teacher,'end',hosted.id,latest.version,{host:true},null)
   await v.locator('[data-v3-classroom-ended]').waitFor()
   console.log('PASS: native invitation, automatic registered Viber workspace, real SQL presentation, raise hand, same-device reload and end (isolated fixture)')
 }finally{
   await entered.context.close()
   const latest=await fixture.rpc(fixture.teacher,'get',hosted.id,null,{host:true},null)
   if(latest.status!=='ended')await fixture.rpc(fixture.teacher,'end',hosted.id,latest.version,{host:true},null)
 }
 }
 // The approved online editor is a distinct fixed workspace, not the school form.
 const proSession=await open('teacher',1366,641,'?executive=1&launch=1&standalone=1')
 try{
  const p=proSession.page
  await p.locator('[data-online-product=true]').waitFor()
  await p.getByRole('navigation',{name:'Online product navigation'}).getByRole('button',{name:'Settings',exact:true}).click()
  await p.getByRole('heading',{name:'Settings',exact:true}).waitFor()
  await p.getByRole('link',{name:'VibeChat preferences'}).waitFor()
  await p.getByRole('navigation',{name:'Online product navigation'}).getByRole('button',{name:'Home',exact:true}).click()
  await p.getByRole('textbox',{name:'Search sessions',exact:true}).fill('Unmatched fixture')
  await p.getByRole('textbox',{name:'Search sessions',exact:true}).press('Enter')
  await p.getByRole('heading',{name:'Discover',exact:true}).waitFor()
  assert.equal(await p.getByRole('searchbox',{name:'Search live sessions'}).inputValue(),'Unmatched fixture')
  await p.getByRole('navigation',{name:'Online product navigation'}).getByRole('button',{name:'Home',exact:true}).click()
  await button(p,'Open private studio').click()
  await button(p,'+ New presentation').click()
  const pro=p.locator('[data-vibestudio-pro="true"]')
  await pro.waitFor()
  await pro.getByLabel('Presentation name').fill('Online studio viewport test')
  await pro.getByLabel('Slide title',{exact:true}).fill('Online title')
  const bounds=await pro.evaluate(el=>({height:el.clientHeight,scroll:el.scrollHeight,width:el.clientWidth,scrollWidth:el.scrollWidth,viewport:innerHeight}))
  assert.ok(bounds.height<=bounds.viewport+1&&bounds.scroll<=bounds.height+1&&bounds.scrollWidth<=bounds.width+1,'Online studio must fit one viewport: '+JSON.stringify(bounds))
  await pro.getByRole('button',{name:'Theme',exact:true}).click()
  await p.getByRole('dialog',{name:'Slide theme'}).getByRole('button',{name:'Ocean blue'}).click()
  assert.equal(await pro.getByLabel('Slide workspace').locator('[data-layout][data-theme=ocean]').count(),1)
  await pro.getByRole('button',{name:'Add slide',exact:true}).click()
  await pro.getByRole('button',{name:'Actions for slide 2'}).click()
  await p.getByRole('dialog',{name:'Slide 2 actions'}).getByRole('button',{name:'Duplicate slide'}).click()
  await pro.getByText('Slides (3)',{exact:true}).waitFor()
  await pro.getByRole('button',{name:'Notes',exact:true}).click()
  await p.getByRole('dialog',{name:'Private presenter notes'}).getByLabel('Presenter notes (private)').fill('private online fixture')
  await p.getByRole('dialog',{name:'Private presenter notes'}).getByRole('button',{name:'Done',exact:true}).click()
  await p.setViewportSize({width:360,height:780})
  await pro.getByRole('button',{name:'Open slide settings'}).click()
  await pro.getByRole('complementary',{name:'Slide settings'}).getByRole('button',{name:'Theme',exact:true}).waitFor()
  await pro.getByRole('button',{name:'Toggle settings'}).click()
  await noPageOverflow(p)
  await pro.getByRole('button',{name:'Rehearse',exact:true}).click()
  const rehearsal=p.locator('[data-studio-mode=rehearsal]')
  await rehearsal.waitFor()
  assert.equal(await p.getByText('private online fixture',{exact:true}).count(),0,'Viber rehearsal hides presenter notes')
  await rehearsal.getByRole('button',{name:'Teacher view',exact:true}).click()
  await rehearsal.getByText('private online fixture',{exact:true}).waitFor()
  await rehearsal.getByRole('button',{name:'Viber preview',exact:true}).click()
  assert.equal(await p.getByText('private online fixture',{exact:true}).count(),0)
  await noPageOverflow(p)
  await rehearsal.getByRole('button',{name:'Prepare for Live',exact:true}).click()
  await p.getByText('Ready to present · Online studio viewport test',{exact:true}).waitFor()
  await button(p,'Go Live').click()
  const ready=p.getByRole('dialog',{name:'Prepare for Live'})
  await ready.waitFor()
  assert.equal(await ready.getByLabel('Session title').inputValue(),'Online studio viewport test')
  await ready.getByRole('button',{name:'Keep preparing'}).click()
  assert.equal(await dialog(p).count(),0,'Cancelled setup must not start a room')
 }finally{await proSession.context.close()}
 const mobile=await open('teacher',320,720),m=mobile.page
 await button(m,'Live Studio').waitFor();await noPageOverflow(m)
 await button(m,'Live Studio').click();await button(m,'+ New presentation').click()
 await noPageOverflow(m)
 const studio=m.getByRole('main',{name:'Live Studio'});await studio.waitFor()
 const widths=await studio.evaluate(el=>[el.scrollWidth,el.clientWidth]);assert.ok(widths[0]<=widths[1]+1,'Studio overflow: '+widths.join('/'))
 await m.getByLabel('Slide title').waitFor();await noPageOverflow(m)
 await mobile.context.close()
 const teacher=await open('teacher',1280,800),t=teacher.page
 await button(t,'Live Studio').click()
 await button(t,'+ New presentation').click()
 await t.getByLabel('Presentation name').fill('Prepared fractions')
 await t.getByLabel('Slide title').fill('Equivalent fractions')
 await t.getByLabel('Content',{exact:true}).fill('Two quarters make one half.')
 await button(t,'Theme').click()
 await t.getByLabel('Diagram',{exact:true}).selectOption('fraction-bars')
 await button(t,'Notes').click()
 await t.getByLabel('Presenter notes (private)').fill('Private presenter fixture')
 await button(t,'Flow').click()
 await t.getByLabel('Stage duration (minutes)').selectOption('5')
 await t.getByText('Lesson flow · 5 min planned',{exact:true}).waitFor()
 await button(t,'Rehearse').click()
 await t.getByLabel('Private slide rehearsal').waitFor()
 assert.equal(await dialog(t).count(),0,'Rehearsal must not create a live classroom')
 assert.equal(await t.getByText('Private presenter fixture',{exact:true}).count(),0,'Learner preview must exclude private notes')
 await button(t,'Teacher view').click()
 await see(t,'Private presenter fixture')
 await t.getByText('Planned stage: 5 min · Total: 5 min',{exact:true}).waitFor()
 await button(t,'Student preview').click()
 assert.equal(await t.getByText('Private presenter fixture',{exact:true}).count(),0)
 await button(t,'Back to preparation').click()
 await button(t,'Resources').click()
 await button(t,'Add approved resource page').click()
 await t.getByLabel('Search resources').fill('fraction')
 assert.equal(await t.getByText('Private marking scheme',{exact:true}).count(),0)
 await t.getByRole('button',{name:/Live fraction reading/}).click()
 await button(t,'Add to lesson').click()
 await button(t,'Slides').click()
 if(!await t.getByLabel('Slide title').isVisible())await button(t,'Text / objects / quiz').click()
 await t.getByLabel('Slide title').waitFor()
 assert.equal(await t.getByLabel('Slide title').inputValue(),'Live fraction reading')
 await t.evaluate(()=>{globalThis.__testResourceWithdrawn=true})
 await button(t,'Prepare for Live').click()
 await t.getByText('A prepared resource version is unavailable. Add the approved resource again.',{exact:true}).waitFor()
 assert.equal(await dialog(t).count(),0,'Withdrawn resource cannot launch a room')
 await t.evaluate(()=>{globalThis.__testResourceWithdrawn=false})
 await button(t,'Delete slide').click()
 await button(t,'Prepare for Live').click()
 await t.getByText(/Ready for next lesson: Prepared fractions/).waitFor()
 await t.getByLabel('Lesson title').fill('Browser lesson')
 await button(t,'Go Live').click()
 await dialog(t).waitFor()
 await t.getByRole('button',{name:'Unmute',exact:true}).waitFor()
 assert.equal(await t.getByRole('button',{name:'Unmute',exact:true}).isDisabled(),true,'Voice feature gate must keep the mic unavailable')
 await assertStageUsesViewport(t,0.68)
 // Exercise the standalone Executive shell against the same real room.
 const executiveId=new URL(t.url()).searchParams.get('resumeRoom')
 assert.ok(executiveId)
 const executive=await open('teacher',1024,768,'?resumeRoom='+executiveId+'&executive=1'),e=executive.page
 await dialog(e).waitFor()
 const modes=e.getByRole('group',{name:'Teaching workspace'})
 await modes.getByRole('button',{name:'Produce',exact:true}).click()
 await e.getByLabel('Live Production Studio',{exact:true}).waitFor()
 await button(e,'Find a teaching action').click()
 const palette=e.getByRole('dialog',{name:'Find a teaching action'})
 await palette.waitFor()
 await palette.getByRole('textbox',{name:'Search tools'}).fill('not-a-real-tool')
 await palette.getByText('No matching actions. Try another search.',{exact:true}).waitFor()
 await palette.getByRole('textbox',{name:'Search tools'}).fill('invite')
 await palette.getByRole('textbox',{name:'Search tools'}).press('Enter')
 const invite=e.getByRole('dialog',{name:'Invite learners'})
 await invite.waitFor()
 assert.ok((await invite.getByRole('textbox',{name:'Lesson link'}).inputValue()).includes(executiveId))
 await invite.getByRole('button',{name:'Close dialog'}).click()
 await e.getByLabel('Live Production Studio',{exact:true}).waitFor()
 await e.keyboard.press('Control+k')
 await palette.waitFor()
 await e.keyboard.press('Escape')
 await palette.waitFor({state:'hidden'})
 await button(e,'End class').click()
 const confirm=e.getByRole('dialog',{name:'End class?'})
 await confirm.waitFor()
 await confirm.getByRole('button',{name:'Keep teaching'}).click()
 await e.getByLabel('Live Production Studio',{exact:true}).waitFor()
 assert.equal((await fixture.rpc(fixture.teacher,'get',executiveId)).status,'active')
 await noPageOverflow(e)
 await executive.context.close()
 await t.bringToFront()
 assert.equal(await button(t,'Slides').count(),0,'Optional tools should be closed until requested')
 await button(t,'Tools').click()
 await button(t,'Slides').click()
 await t.getByLabel('Title',{exact:true}).waitFor()
 assert.equal(await t.getByLabel('Title',{exact:true}).inputValue(),'Equivalent fractions')
 await button(t,'Present slide').click()
 assert.equal(await button(t,'Hide tools').count(),0,'Choosing a tool should close the floating shelf to avoid obscuring lesson controls')
 const learner=await open('learner'),l=learner.page
 await join(l);await see(l,'Equivalent fractions')
 await l.getByRole('button',{name:'Unmute',exact:true}).waitFor()
 assert.equal(await l.getByRole('button',{name:'Unmute',exact:true}).isDisabled(),true,'Learners cannot unmute without audio commissioning')
 assert.equal(await l.getByText('Private presenter fixture',{exact:true}).count(),0)
 await noPageOverflow(l);await noPageOverflow(t)
 // Draw on the actual presentation and share only approved learner drawings.
 await t.bringToFront()
 await t.getByRole('button',{name:'Annotate presentation'}).click()
 const ink=t.getByRole('img',{name:'Drawing surface'})
 const r=await ink.boundingBox();assert.ok(r&&r.width>50&&r.height>50)
 await t.mouse.move(r.x+r.width*.2,r.y+r.height*.2)
 await t.mouse.down();await t.mouse.move(r.x+r.width*.5,r.y+r.height*.5,{steps:12});await t.mouse.up()
 await button(t,'Share marks').click()
 await l.bringToFront()
 await l.getByRole('img',{name:'Shared presentation annotations'}).waitFor()
 await t.bringToFront()
 await t.getByLabel('Invite learner to draw').selectOption(fixture.id(30))
 await button(t,'Invite').click()
 await l.bringToFront()
 await button(l,'Draw for teacher').click()
 const lr=await l.getByRole('img',{name:'Drawing surface'}).boundingBox()
 assert.ok(lr&&lr.width>50&&lr.height>50)
 await l.mouse.move(lr.x+lr.width*.6,lr.y+lr.height*.4)
 await l.mouse.down();await l.mouse.move(lr.x+lr.width*.8,lr.y+lr.height*.6,{steps:10});await l.mouse.up()
 await button(l,'Submit drawing').click()
 await l.getByText('Drawing sent for teacher review.',{exact:true}).waitFor()
 await t.bringToFront()
 await button(t,'Preview learner drawing').click()
 await button(t,'Share learner drawing').click()
 await l.bringToFront()
 await l.waitForFunction(()=>document.querySelector('[aria-label="Shared presentation annotations"]')?.querySelectorAll('polyline').length===2)
 await t.bringToFront()
 if(liveUpdateEnabled){
  const sid=new URL(t.url()).searchParams.get('resumeRoom')
  assert.ok(sid)
  const prior=await fixture.rpc(fixture.teacher,'get',sid)
  await button(t,'Edit current slide').click()
  await t.getByLabel('Edit presented slide').waitFor()
  assert.equal(await t.getByLabel('Title',{exact:true}).inputValue(),'Equivalent fractions')
  const content=t.getByLabel('Content',{exact:true})
  let resumeShare,finishShare
  const shareFinished=new Promise(resolve=>{finishShare=resolve})
  let intercepted=false
  const shareBarrier=new Promise(resolve=>{resumeShare=resolve})
  const delayFirstUpdate=async route=>{
   if(intercepted||route.request().postDataJSON()?.params?.p_action!=='slide_update'){
    await route.continue()
    return
   }
   intercepted=true
   await shareBarrier
   try{await route.continue()}finally{finishShare()}
  }
  await t.route('**/rpc',delayFirstUpdate)
  try{
   await content.fill('Two quarters equal one half.')
   await t.getByText('Sharing changes…',{exact:true}).waitFor()
   assert.ok(await content.isEnabled(),'Sync must keep the live editor interactive')
   await content.press('End')
   await content.pressSequentially(' Revised.')
  }finally{
   resumeShare()
   if(intercepted)await shareFinished
   await t.unroute('**/rpc',delayFirstUpdate)
  }
  await t.getByText('Shared with class',{exact:true}).waitFor()
  await l.bringToFront()
  await see(l,'Two quarters equal one half. Revised.')
  const after=await fixture.rpc(fixture.teacher,'get',sid)
  assert.equal(after.prompt.id,prior.prompt.id)
  assert.equal(after.history.length,prior.history.length)
  await t.bringToFront()
  await button(t,'Done').click()
  await teacherTool(t,'Slides')
  assert.equal(await t.getByLabel('Content',{exact:true}).inputValue(),'Two quarters equal one half. Revised.')
  assert.equal(await t.getByRole('button',{name:/^Slide \d+:/}).count(),1)
 }else{
 await button(t,'Edit current slide').click()
 assert.equal(await t.getByLabel('Title',{exact:true}).inputValue(),'Equivalent fractions')
 assert.equal(await t.getByRole('button',{name:/^Slide \d+:/}).count(),1,'Editing must not add a slide')
 await t.getByLabel('Content',{exact:true}).fill('Two quarters equal one half. Revised.')
 await see(l,'Two quarters make one half.')
 await button(t,'Apply & present').click()
 await see(l,'Two quarters equal one half. Revised.')
 await button(t,'Edit current slide').click()
 assert.equal(await t.getByLabel('Content',{exact:true}).inputValue(),'Two quarters equal one half. Revised.')
 }
 await t.getByRole('button',{name:'Add slide'}).click()
 await t.getByLabel('Title',{exact:true}).fill('Three quarters')
 await t.getByLabel('Content',{exact:true}).fill('Three of four equal parts.')
 await measurePresentation(button(t,'Present slide'),l,'Three quarters')
 await measurePresentation(button(t,'Previous slide'),l,'Equivalent fractions')
 await measurePresentation(button(t,'Next slide'),l,'Three quarters')
 await t.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
 const sid=new URL(t.url()).searchParams.get('resumeRoom')
 assert.ok(sid)
 const saved=await fixture.rpc(fixture.teacher,'workspace_get',sid)
 assert.equal(saved.draft.slideIndex,1,'Server must save the latest selected slide')
 assert.equal(saved.draft.slides.length,2,'Server must save both slides')
 assert.equal(saved.draft.slides[0].body,'Two quarters equal one half. Revised.')
 assert.equal(saved.draft.slides[1].title,'Three quarters')
 await teacherTool(t,'Slides')
 const draftTitle=t.getByLabel('Title',{exact:true})
 await draftTitle.waitFor()
 let failedWrite=false
 const failDraftSave=async route=>{
  if(!failedWrite&&route.request().postDataJSON()?.params?.p_action==='workspace_save'){
   failedWrite=true
   await route.abort('connectionfailed')
   return
  }
  await route.continue()
 }
 await t.route('**/rpc',failDraftSave)
 try{
  await draftTitle.fill('Private draft after a failed save')
  await button(t,'Retry draft sync').waitFor()
  assert.equal(await draftTitle.inputValue(),'Private draft after a failed save')
  const afterFailure=await fixture.rpc(fixture.teacher,'workspace_get',sid)
  assert.equal(afterFailure.draft.slides[1].title,'Three quarters','A failed write leaves the acknowledged draft intact')
  await see(l,'Three quarters')
 }finally{
  await t.unroute('**/rpc',failDraftSave)
 }
 await button(t,'Retry draft sync').click()
 await t.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
 const retrySaved=await fixture.rpc(fixture.teacher,'workspace_get',sid)
 assert.equal(retrySaved.draft.slides[1].title,'Private draft after a failed save','Retry saves the retained local draft')
 const offlineTitle='Private draft written offline'
 try{
  await t.context().setOffline(true)
  await draftTitle.fill(offlineTitle)
  await t.waitForFunction(title=>Object.keys(sessionStorage).some(key=>{
   if(!key.startsWith('vibe-live-draft:v1:'))return false
   return JSON.parse(sessionStorage.getItem(key)).slides.some(slide=>slide.title===title)
  }),offlineTitle)
  const offlineSaved=await fixture.rpc(fixture.teacher,'workspace_get',sid)
  assert.equal(offlineSaved.revision,retrySaved.revision,'An offline draft cannot change the acknowledged server revision')
  await see(l,'Three quarters')
 }finally{
  await t.context().setOffline(false)
 }
 await t.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
 const reconnected=await fixture.rpc(fixture.teacher,'workspace_get',sid)
 assert.equal(reconnected.draft.slides[1].title,offlineTitle,'Reconnect saves the retained offline edit')
 assert.equal(reconnected.revision,retrySaved.revision+1,'Reconnect acknowledges the draft exactly once')
 const lostAckTitle='Private draft saved before connection failed'
 let droppedAcknowledgement=false
 const dropDraftAcknowledgement=async route=>{
  if(droppedAcknowledgement||route.request().postDataJSON()?.params?.p_action!=='workspace_save'){
   await route.continue()
   return
  }
  droppedAcknowledgement=true
  const savedResponse=await route.fetch()
  assert.equal((await savedResponse.json()).data.revision,reconnected.revision+1)
  await route.abort('connectionfailed')
 }
 await t.route('**/rpc',dropDraftAcknowledgement)
 try{
  await draftTitle.fill(lostAckTitle)
  await button(t,'Retry draft sync').waitFor()
 }finally{
  await t.unroute('**/rpc',dropDraftAcknowledgement)
 }
 await button(t,'Retry draft sync').click()
 await t.getByText('Draft restored from server',{exact:true}).first().waitFor({state:'attached'})
 assert.equal(await button(t,'Restore local copy').count(),0,'A lost acknowledgement of identical content is not a conflict')
 const acknowledged=await fixture.rpc(fixture.teacher,'workspace_get',sid)
 assert.equal(acknowledged.revision,reconnected.revision+1,'Retry does not duplicate the committed write')
 assert.equal(acknowledged.draft.slides[1].title,lostAckTitle)
 const concurrent=await open('teacher',360,780,'?resumeRoom='+sid)
 try{
  await dialog(concurrent.page).waitFor()
  await teacherTool(concurrent.page,'Slides')
  const concurrentTitle=concurrent.page.getByLabel('Title',{exact:true})
  await concurrentTitle.waitFor()
  assert.equal(await concurrentTitle.inputValue(),lostAckTitle)
  await t.bringToFront()
  await draftTitle.fill('Newer teacher draft')
  await t.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
  const newer=await fixture.rpc(fixture.teacher,'workspace_get',sid)
  assert.equal(newer.draft.slides[1].title,'Newer teacher draft')
  await concurrent.page.bringToFront()
  await concurrentTitle.fill('Stale teacher draft')
  await button(concurrent.page,'Retry draft sync').click()
  await button(concurrent.page,'Keep server copy').click()
  assert.equal(await concurrentTitle.inputValue(),'Newer teacher draft')
  assert.deepEqual(await fixture.rpc(fixture.teacher,'workspace_get',sid),newer)
  await t.bringToFront()
  await draftTitle.fill('Another newer teacher draft')
  await t.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
  await concurrent.page.bringToFront()
  await concurrentTitle.fill('Recovered teacher draft')
  await button(concurrent.page,'Retry draft sync').click()
  await button(concurrent.page,'Restore local copy').click()
  await concurrent.page.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
  const recoveredConflict=await fixture.rpc(fixture.teacher,'workspace_get',sid)
  assert.equal(recoveredConflict.draft.slides[1].title,'Recovered teacher draft')
  assert.equal(recoveredConflict.revision,newer.revision+2)
  await see(l,'Three quarters')
 }finally{
  await concurrent.context.close()
  await t.bringToFront()
 }
 // Reopen from the authoritative revision before continuing the classroom scenario.
 await t.reload()
 await dialog(t).waitFor()
 await teacherTool(t,'Slides')
 await button(t,'Keep server copy').click()

 await see(l,'Three quarters')
 await draftTitle.fill('Three quarters')
 await t.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
 await t.getByText('Prepare slides',{exact:true}).locator('xpath=../..').getByRole('button',{name:'Close',exact:true}).click()
 const recovered=await open('teacher',360,780,'?resumeRoom='+sid)
 await dialog(recovered.page).waitFor()
 await assertStageUsesViewport(recovered.page,0.62)
 await button(recovered.page,'Tools').click()
 await button(recovered.page,'Slides').click()
 assert.equal(await recovered.page.getByLabel('Title',{exact:true}).inputValue(),'Three quarters')
 await noPageOverflow(recovered.page)
 await recovered.context.close()
 if(liveUpdateEnabled){
  await t.bringToFront()
  const beforeMixed=await fixture.rpc(fixture.teacher,'get',sid)
  await button(t,'Edit current slide').click()
  const editor=t.getByLabel('Edit presented slide')
  await editor.getByLabel('Adjustable demonstration').selectOption('ruler')
  await editor.getByLabel('Editable drawing board').waitFor()
  await editor.getByText('Insert and canvas settings',{exact:true}).click()
  await editor.getByLabel('Adjustable teaching tool').selectOption('protractor')
  await editor.getByRole('button',{name:'Insert tool',exact:true}).click()
  const selection=editor.getByRole('group',{name:'Selected object controls',exact:true})
  await selection.getByRole('slider',{name:'Angle (degrees)',exact:true}).press('ArrowRight')
  await editor.getByText('Three of four equal parts.',{exact:true}).click()
  const formatting=editor.getByRole('group',{name:'Text formatting'})
  await button(formatting,'Bold').click()
  await button(formatting,'Italic').click()
  await button(formatting,'Underline').click()
  await formatting.getByLabel('Font').selectOption('serif')
  await formatting.getByLabel('Size').selectOption('16')
  await formatting.getByLabel('Alignment').selectOption('center')

  await editor.getByText('Shared with class',{exact:true}).waitFor()
  await l.bringToFront()
  const stage=l.getByLabel('Shared lesson',{exact:true})
  await stage.getByText('Three of four equal parts.',{exact:true}).waitFor()
  await stage.locator('svg[aria-label^="Ruler:"]').waitFor()
  await stage.locator('svg[aria-label^="Protractor:"]').waitFor()
  await l.reload()
  await dialog(l).waitFor()
  await stage.locator('svg[aria-label^="Protractor:"]').waitFor()
  await noPageOverflow(l)
  const learnerMixed=await fixture.rpc(fixture.a,'get',sid,null,{},fixture.cls)
  assert.equal(learnerMixed.prompt.id,beforeMixed.prompt.id)
  assert.equal(learnerMixed.history.length,beforeMixed.history.length)
  const projected=JSON.parse(learnerMixed.prompt.body.slice('VSLIDE1:'.length))
  const mixed=JSON.parse(projected.body.slice('VSLIDEVIS1:VBOARD1:'.length))
  assert.deepEqual(mixed.objects.map(object=>object.demo?.kind??object.kind),['text','ruler','protractor'])
  assert.equal(mixed.objects[2].demo.a,61)
  assert.deepEqual(mixed.objects[0].textStyle,{bold:true,italic:true,underline:true,size:16,font:'serif',align:'center'})
  const learnerText=stage.locator('text[font-weight="bold"][font-style="italic"][text-decoration="underline"][text-anchor="middle"]')
  assert.match(await learnerText.textContent(),/Three of four equal parts/)

  assert.equal(await stage.getByRole('slider').count(),0,'Published mixed tools are read-only for learners')
  await t.bringToFront()
  await editor.getByRole('button',{name:'Done',exact:true}).click()
  await teacherTool(t,'Slides')
  await button(t,'Attach quiz or poll').click()
  const activity=t.getByRole('dialog',{name:'Slide assessment editor'})
  await activity.getByLabel('Question',{exact:true}).fill('Which fraction equals three quarters?')
  await activity.getByLabel('Option A').fill('3/4')
  await activity.getByLabel('Option B').fill('1/4')
  await button(activity,'Apply activity').click()
  await t.getByRole('group',{name:'Slide editing tools'}).getByRole('button',{name:'Notes',exact:true}).click()
  await t.getByLabel('Correct answer (private)').selectOption('0')
  await t.getByLabel('Explanation (private)').fill('Three parts out of four equal parts.')
  await t.getByRole('status').filter({hasText:/^Draft saved$/}).waitFor({state:'attached'})
  const privateActivity=await fixture.rpc(fixture.teacher,'workspace_get',sid)
  assert.match(privateActivity.draft.slides[1].notes,/Which fraction equals three quarters/)
  const beforeLaunch=await fixture.rpc(fixture.a,'get',sid,null,{},fixture.cls)
  assert.equal(beforeLaunch.prompt.body,learnerMixed.prompt.body)
  assert.ok(!JSON.stringify(beforeLaunch).includes('Which fraction equals three quarters'))
  await t.getByText('Prepare slides',{exact:true}).locator('xpath=../..').getByRole('button',{name:'Close',exact:true}).click()
  await button(t,'Launch quiz').click()
  assert.match(await t.getByLabel('Question or instruction').inputValue(),/Which fraction equals three quarters/)
  assert.match(await t.getByLabel('Answer (hidden until reveal)').inputValue(),/Three parts out of four equal parts/)
  await button(t,'Share with class').click()
  await l.getByText(/Which fraction equals three quarters/).first().waitFor()
  const launched=await fixture.rpc(fixture.a,'get',sid,null,{},fixture.cls)
  assert.equal(launched.prompt.kind,'quiz')
  assert.ok(!JSON.stringify(launched).includes('Three parts out of four equal parts'))
 }
 // Resources must display an existing certified payload through the actual
 // Live publish/history path, not through a separate learner data channel.
 await teacherTool(t,'Resources')
 await t.getByLabel('Search resources').fill('Fractions')
 await t.getByText(/Prepared · Fractions/).waitFor()
 assert.equal(await t.getByText('Private marking scheme',{exact:true}).count(),0)
 assert.equal(await t.getByText('CPA lesson',{exact:true}).count(),0)
 await t.getByRole('button',{name:/Live fraction reading/}).click()
 await button(t,'Present this page').click()
 await l.getByText(/One quarter means one of four equal parts/).waitFor()
 await button(l,'Make reading text bigger').click()
 // The reader presents the approved snapshot without injecting source HTML.
 assert.equal(await l.locator('article').filter({hasText:'One quarter means one of four equal parts.'}).count(),1)
 await l.evaluate(()=>{
   const article=[...document.querySelectorAll('article')].find(el=>el.textContent.includes('One quarter means one of four equal parts.'))
   const element=[...(article?.querySelectorAll('p')??[])].find(p=>p.textContent?.includes('One quarter means one of four equal parts.'))
   if(!element)throw new Error('Missing readable paragraph')
   const selection=window.getSelection(),range=document.createRange()
   range.selectNodeContents(element);selection.removeAllRanges();selection.addRange(range)
 })
 await button(l,'Save selected passage to private notes').click()
 assert.match(await l.getByLabel('Personal notes').inputValue(),/One quarter means one of four equal parts/)
 await button(l,'Save notes').click()
 await l.getByRole('button',{name:'Close',exact:true}).click()

 await teacherTool(t,'Resources')
 await noPageOverflow(t)
 await button(t,'Return to lesson').click()
 await teacherTool(t,'Board')
 await button(t,'Whiteboard tools').click()
 const canvasTools=t.getByRole('group',{name:'Canvas tools'})
 const pen=button(canvasTools,'Pen')
 assert.equal(await pen.locator('svg').count(),1)
 assert.equal(await pen.innerText(),'')
 await button(canvasTools,'Text').click()
 const newBoardText=t.getByLabel('Board text',{exact:true})
 assert.equal(await newBoardText.evaluate(input=>input===document.activeElement),true)
 await newBoardText.fill('Replace this text')
 await newBoardText.press('Enter')
 await button(t,'Edit text on canvas').click()
 const selectedBoardText=t.getByLabel('Edit text on canvas',{exact:true})
 await selectedBoardText.fill('')
 assert.equal(await selectedBoardText.inputValue(),'')
 await selectedBoardText.pressSequentially('2 + 3 = 5')
 await selectedBoardText.evaluate(input=>input.setSelectionRange(0,1))
 await selectedBoardText.press('Control+b')
 await selectedBoardText.press('Control+Enter')
 await button(t,'Rotate').click()
 const editorBoard=t.getByRole('img',{name:'Editable drawing board'})
 const objectScene=board=>board.locator('[data-object]').evaluateAll(objects=>objects.map(object=>({
  id:object.getAttribute('data-object'),
  transform:object.getAttribute('transform'),
  text:object.querySelector('text')?.textContent,
  bold:[...object.querySelectorAll('tspan[font-weight="bold"]')].map(span=>span.textContent),
 })))
 const editorScene=await objectScene(editorBoard)
 assert.match(editorScene[0].transform,/rotate\(15 /)
 assert.deepEqual(editorScene[0].bold,['2'])
 await button(t,'Share board').click()
 const viberBoard=l.getByRole('img',{name:'Shared board page 1 of 1'})
 await viberBoard.waitFor()
 assert.deepEqual(await objectScene(viberBoard),editorScene,'The Viber receives the same text, emphasis, object identity, and geometry')
 assert.equal(await viberBoard.locator('[data-selection-outline], [data-resize-handle], [data-rotation-control]').count(),0)
 await see(l,'2 + 3 = 5')
 const liveBoard=t.getByRole('img',{name:'Editable drawing board'})
 const previouslyShared=await fixture.rpc(fixture.teacher,'get',sid)
 await liveBoard.locator('[data-object]').first().click()
 await liveBoard.press('ArrowRight')
 await l.waitForFunction(original=>{
   const board=document.querySelector('[aria-label="Shared board page 1 of 1"]')
   const transform=board?.querySelector('[data-object]')?.getAttribute('transform')
   return !!transform&&transform!==original
 },editorScene[0].transform)
 const presented=await fixture.rpc(fixture.teacher,'get',sid)
 assert.equal(presented.prompt.id,previouslyShared.prompt.id)
 assert.equal(presented.history.length,previouslyShared.history.length)
 const undone=()=>l.waitForFunction(original=>document.querySelector('[aria-label="Shared board page 1 of 1"] [data-object]')?.getAttribute('transform')===original,editorScene[0].transform)
 await t.getByRole('button',{name:'Undo',exact:true}).click()
 await undone()
 await teacher.context.setOffline(true)
 await t.getByRole('button',{name:'Redo',exact:true}).click()
 await t.getByText('Offline. Board changes are saved in this tab.').waitFor()
 assert.equal((await fixture.rpc(fixture.teacher,'get',sid)).prompt.body,previouslyShared.prompt.body)
 await teacher.context.setOffline(false)
 await l.waitForFunction(original=>document.querySelector('[aria-label="Shared board page 1 of 1"] [data-object]')?.getAttribute('transform')!==original,editorScene[0].transform)
 await t.getByRole('button',{name:'Undo',exact:true}).click()
 await undone()
 const nativeBoardRoom=await fixture.rpc(fixture.teacher,'get',sid)
 await fixture.db.query("insert into public.live_classroom_assets(id,session_id,uploader_id,title,mime_type,byte_size) values($1,$2,$3,'Fixture board photo','image/png',68)",[photoFixtureId,sid,fixture.teacher])
 await fixture.db.query("insert into storage.objects(bucket_id,name) values('vibe-live-private',$1)",[sid+'/'+photoFixtureId+'.png'])
 const photoBoard='VBOARD1:'+JSON.stringify({page:1,total:1,background:'plain',objects:[{
  id:'fixture-photo',kind:'image',x:10,y:20,w:100,h:80,angle:0,color:'#182b3a',stroke:1,
  image:{roomId:sid,fileId:photoFixtureId,fit:'contain'},
 }]})
 await assert.rejects(fixture.rpc(fixture.teacher,'publish',sid,nativeBoardRoom.version,{kind:'board',body:photoBoard}),/live_invalid_board/)
 assert.equal(await l.evaluate(async()=> (await (await fetch('/fixture-photo')).json()).data),null)
 await fixture.db.exec("select set_config('request.jwt.claim.sub','"+fixture.teacher+"',false)")
 await fixture.db.query('update public.live_classroom_assets set shared_at=now() where id=$1',[photoFixtureId])
 const sharedPhotoRoom=await fixture.rpc(fixture.teacher,'publish',sid,nativeBoardRoom.version,{kind:'board',body:photoBoard})
 const sharedPhoto=l.getByAltText('Fixture board photo',{exact:true})
 await sharedPhoto.waitFor()
 assert.ok(await sharedPhoto.evaluate(async image=>{await image.decode();return image.naturalWidth>0}))
 await l.reload()
 await sharedPhoto.waitFor()
 assert.ok(await sharedPhoto.evaluate(async image=>{await image.decode();return image.naturalWidth>0}),'Photo reloads in the authenticated Viber view')
 const legacyBoard='10,20;80,20;80,70;|100,120;'
 await fixture.rpc(fixture.teacher,'publish',sid,sharedPhotoRoom.version,{kind:'board',body:legacyBoard})
 const legacyStage=l.getByRole('img',{name:'Shared drawing board',exact:true})
 await legacyStage.waitFor()
 assert.equal(await legacyStage.getAttribute('viewBox'),'0 0 320 220')
 assert.equal(await legacyStage.locator('polyline').getAttribute('points'),'10,20 80,20 80,70')
 assert.equal(await legacyStage.locator('circle').getAttribute('cx'),'100')
 assert.equal(await legacyStage.locator('circle').getAttribute('cy'),'120')
 await button(t,'Return to slide 2').click()
 await l.getByRole('heading',{name:'Three quarters',exact:true}).first().waitFor()
 await button(l,'Raise hand').click()
 await see(l,'Hand raised — teacher notified')
 await t.getByRole('button',{name:/^Learners · /}).click()
 await button(t,'Heatmap').click()
 await see(t,'Class heatmap')
 await button(t,'Hands up').click()
 await t.getByRole('button',{name:/Learner A.*Hand up/}).click()
 await see(t,'Observed attendance')
 await see(t,'Recently synced')
 // Keep the same detail open. No new individual history request or prompt change is needed.
 const duration=t.locator('[data-observed-seconds]')
 const priorSeconds=Number(await duration.getAttribute('data-observed-seconds'))
 assert.ok(Number.isSafeInteger(priorSeconds))
 await new Promise(resolve=>setTimeout(resolve,4500))
 await fixture.rpc(fixture.a,'get',sid,null,{observePresence:true})
 await t.waitForFunction(previous=>Number(document.querySelector('[data-observed-seconds]')?.getAttribute('data-observed-seconds'))>previous,priorSeconds,{timeout:18000})
 await button(t,'Acknowledge hand').click()
 await see(l,'Teacher acknowledged your hand')
 // Teacher starts the private conversation before learner asks anything.
 await button(t,'Message privately').click()
 await t.getByLabel('Private message').fill('Typing to Learner A')
 await l.getByRole('button',{name:/^More/}).click()
 await l.getByRole('button',{name:/^Teacher messages/}).click()
 await see(l,'Teacher is typing…')
 await t.getByLabel('Private message').fill('Can I help you with equivalent fractions?')
 await button(t,'Send privately').click()
 await see(t,'Can I help you with equivalent fractions?')
 await see(l,'Can I help you with equivalent fractions?')
 await see(t,'Read')
 await l.getByLabel('Private message').fill('Yes, please explain the denominator.')
 await button(l,'Send privately').click()
 await see(t,'Yes, please explain the denominator.')
 await see(l,'Read')
 await l.getByRole('button',{name:'Close private conversation'}).click()
 await t.getByRole('button',{name:'Close private conversation'}).click()
 await t.getByRole('button',{name:/^Learners · /}).click()
 await button(l,'Ask privately').click()
 await l.getByLabel('Your question').fill('Please explain the denominator.')
 await button(l,'Send privately').click()
 await see(l,'You → Teacher')
 await see(l,'Sent · Awaiting reply')
 await see(t,'Please explain the denominator.')
 await t.getByLabel('Reply privately').fill('The denominator counts equal parts.')
 await button(t,'Send reply').click()
 await see(l,'Teacher → You')
 await see(l,'The denominator counts equal parts.')
 await see(l,'Sent · Replied')
 await see(t,'You → Learner A')
 await l.getByRole('button',{name:'Close',exact:true}).click()
 await t.getByRole('button',{name:'Close tools'}).click()
 await t.getByRole('button',{name:/^Chat/}).click()
 await button(t,'Chat settings').click()
 await t.locator('[role="switch"][aria-label="Class messaging"][aria-checked="false"]').waitFor()
 await t.getByRole('switch',{name:'Class messaging',exact:true}).click()
 await t.locator('[role="switch"][aria-label="Class messaging"][aria-checked="true"]').waitFor()
 await button(t,'Done').click()
 await button(l,'Chat · On').click()
 await l.getByLabel('Message the class').fill('Can we review this publicly?')
 await button(l,'Send to class').click()
 await see(t,'Can we review this publicly?')
 t.once('dialog',d=>void d.accept())
 await t.locator('[data-direction="incoming"]').filter({hasText:'Can we review this publicly?'}).getByRole('button',{name:'Message actions',exact:true}).click()
 await button(t,'Hide message').click()
 await l.getByText('Can we review this publicly?',{exact:true}).waitFor({state:'hidden'})
 await l.getByRole('button',{name:'Close class chat'}).click()
 await t.getByRole('button',{name:'Close class chat'}).click()
 await button(l,'Notes').click()
 await l.getByLabel('Personal notes').fill('My private learner note')
 await button(l,'Save notes').click()
 await see(l,'Notes saved privately')
 await l.getByRole('button',{name:'Close',exact:true}).click()
 const second=await open('learner-b',390,844)
 await join(second.page)
 await button(second.page,'Ask').click()
 assert.equal(await second.page.getByText('Please explain the denominator.',{exact:true}).count(),0)
 assert.equal(await second.page.getByText('The denominator counts equal parts.',{exact:true}).count(),0)
 await second.page.getByRole('button',{name:'Close',exact:true}).click()
 await button(second.page,'Notes').click()
 assert.equal(await second.page.getByLabel('Personal notes').inputValue(),'')
 await second.context.close()
 // Separate-user browser must be visible after the auxiliary learner context closes.
 await l.bringToFront()
 assert.equal(await l.evaluate(() => document.visibilityState),'visible','Learner page must be foreground for realtime delivery assertions')
 await teacherTool(t,'Quiz')
 await t.getByLabel('Question or instruction').fill('How many quarters make one half?')
 await t.getByLabel('Answer (hidden until reveal)').fill('Two quarters')
 const beforeQuiz=await fixture.rpc(fixture.a,'get',sid,null,{},fixture.cls)
 await button(t,'Share with class').click()
 await t.getByLabel('Question or instruction').waitFor({state:'hidden'})
 const serverAfterQuiz=await fixture.rpc(fixture.a,'get',sid,null,{},fixture.cls)
 assert.equal(serverAfterQuiz.prompt?.body,'How many quarters make one half?','Teacher quiz must persist after concurrent chat changes the room version')
 assert.equal(serverAfterQuiz.history.length,beforeQuiz.history.length+1,'The quiz adds one history item in either slide-editing mode')
 assert.equal(serverAfterQuiz.history.at(-1)?.id,serverAfterQuiz.prompt.id)
 assert.ok(serverAfterQuiz.history.some(item=>item.body.includes('Two quarters equal one half. Revised.')),'The revised slide remains available in lesson history')
 await l.bringToFront()
 await see(l,'How many quarters make one half?')
 assert.equal(await l.getByText('Two quarters',{exact:true}).count(),0)
 // Workpad remains private until an explicit learner action.
 await button(l,'Work it out').click()
 await l.getByLabel('Show your working').fill('Four quarters make a whole.')
 await button(l,'Save work').click()
 await l.getByText('Saved',{exact:true}).waitFor()
 await button(l,'Submit work').click()
 await l.getByText('Submitted to teacher',{exact:true}).waitFor()
 await t.bringToFront()
 await t.getByRole('button',{name:/Learners · /}).click()
 await button(t,'Inspect work').click()
 await t.getByLabel('Individual feedback').fill('Explain how two quarters make a half.')
 await button(t,'Return for correction').click()
 await t.getByText('Feedback saved',{exact:true}).waitFor()
 await t.getByRole('button',{name:'Close tools'}).click()
 await l.bringToFront()
 await l.getByText('Teacher feedback: Explain how two quarters make a half.',{exact:true}).waitFor()
 await l.getByLabel('Show your working').fill('Two quarters equal one half.')
 await button(l,'Submit work').click()
 await l.getByText('Submitted to teacher',{exact:true}).waitFor()
 await l.getByLabel('Private working').fill('One quarter plus one quarter equals one half.')
 assert.equal(await t.getByText('One quarter plus one quarter equals one half.',{exact:true}).count(),0)
 await button(l,'Add to private notes').click()
 assert.match(await l.getByLabel('Personal notes').inputValue(),/One quarter plus one quarter equals one half/)
 await button(l,'Save notes').click()
 await l.getByRole('button',{name:'Close',exact:true}).click()
 await l.getByLabel('Your answer').fill('2')
 await button(l,'Submit').click()
 await l.getByText(/Submitted:/).waitFor()
 const openQuiz=await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)
 assert.equal(openQuiz.prompt.revealed,false)
 await t.reload();await dialog(t).waitFor()
 await t.getByLabel('Question controls').getByText('Current question',{exact:true}).waitFor()
 await teacherTool(t,'More')
 await button(t,'Reveal / close answers').click()
 await see(l,'Two quarters')
 await l.getByRole('button',{name:'First lesson page'}).click()
 await see(l,'Equivalent fractions')
 await button(l,'Return to Live').click()
 await see(l,'How many quarters make one half?')
 await learner.context.setOffline(true)
 await see(l,'How many quarters make one half?')
 await learner.context.setOffline(false)
 await noPageOverflow(l)
 await l.reload();await dialog(l).waitFor();await see(l,'How many quarters make one half?')
 const denied=await open('outsider',360,780,'?resumeRoom='+sid)
 await denied.page.getByRole('alert').waitFor()
 assert.equal(await denied.page.getByRole('dialog',{name:'Live classroom'}).count(),0)
 await denied.context.close()
 await t.reload();await dialog(t).waitFor()
 await t.getByLabel('Question controls').getByText('Responses closed',{exact:true}).waitFor()
 assert.equal((await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)).prompt.id,openQuiz.prompt.id,'Refresh preserves the revealed quiz identity')
 await button(t,'Edit as new question').click()
 assert.equal(await t.getByLabel('Question or instruction').inputValue(),'How many quarters make one half?')
 assert.equal(await t.getByLabel('Answer (hidden until reveal)').inputValue(),'Two quarters')
 await t.getByLabel('Question or instruction').fill('How many quarters make one whole?')
 await t.getByLabel('Answer (hidden until reveal)').fill('Four quarters')
 await button(t,'Share with class').click()
 await see(l,'How many quarters make one whole?')
 assert.equal(await l.getByText('Four quarters',{exact:true}).count(),0)
 await l.getByLabel('Your answer').waitFor()
 await l.getByRole('button',{name:'Previous lesson page'}).click()
 await see(l,'How many quarters make one half?')
 await see(l,'Two quarters')
 await button(l,'Return to Live').click()
 await see(l,'How many quarters make one whole?')
 // Explicit choices use the authorized prompt and answer RPC, never a shadow poll.
 const beforeChoices=await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)
 await fixture.rpc(fixture.teacher,'publish',sid,beforeChoices.version,{kind:'poll',body:'How many quarters are in one whole?\nA. Two\nB) Four\nC: Ten'})
 await l.getByLabel('Shared lesson',{exact:true}).getByText(/How many quarters are in one whole\?/).first().waitFor()
 await l.getByRole('radio',{name:'B. Four'}).check()
 await button(l,'Submit').click()
 await l.getByText(/Submitted:/).waitFor()
 await t.getByRole('button',{name:/^Learners · /}).click()
 await button(t,'Heatmap').click()
 await button(t,'Responses').click()
 await button(t,'Answered').click()
 await t.getByRole('button',{name:/^Learner A.*Submitted/}).click()
 await see(t,'B. Four')
 await see(t,'First joined')
 await see(t,'Activity history')
 await t.getByRole('button',{name:'Close tools'}).click()
 // Publish a genuinely scrollable teaching document through the same
 // authoritative room. Multiple mobile viewports follow a normalized offset.
 const longText='Live reading guide.\n'+Array.from({length:72},(_,i)=>'Step '+(i+1)+': Read the analogue clock carefully.').join('\n')
 const beforeLong=await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)
 await fixture.rpc(fixture.teacher,'publish',sid,beforeLong.version,{kind:'teach',body:longText})
 const hostStage=t.getByLabel('Shared lesson',{exact:true})
 const pupilStage=l.getByLabel('Shared lesson',{exact:true})
 await t.getByText(/Live reading guide/).first().waitFor()
 await l.getByText(/Live reading guide/).waitFor()
 await t.getByRole('button',{name:'Previous lesson page'}).click()
 await l.getByLabel('Shared lesson',{exact:true}).getByText(/How many quarters are in one whole\?/).first().waitFor()
 await t.getByRole('button',{name:'Return to Live'}).click()
 await l.getByText(/Live reading guide/).waitFor()
 await hostStage.evaluate(element=>{
   if(element.scrollHeight<=element.clientHeight+100)throw Error('Teacher reading area must be scrollable')
   element.scrollTop=(element.scrollHeight-element.clientHeight)*0.7
   element.dispatchEvent(new Event('scroll',{bubbles:true}))
 })
 await l.waitForFunction(()=>{
   const element=document.querySelector('[aria-label="Shared lesson"]')
   return element&&element.scrollHeight>element.clientHeight+100&&
     element.scrollTop/(element.scrollHeight-element.clientHeight)>0.5
 },null,{timeout:18000})
 await pupilStage.evaluate(element=>{
   element.dispatchEvent(new WheelEvent('wheel',{deltaY:-150,bubbles:true}))
   element.scrollTop=0
 })
 await l.getByText('Browsing independently',{exact:true}).waitFor()
 await hostStage.evaluate(element=>{
   element.scrollTop=(element.scrollHeight-element.clientHeight)*0.25
   element.dispatchEvent(new Event('scroll',{bubbles:true}))
 })
 // Teacher updates must not hijack a learner who chose independent browsing.
 await l.waitForTimeout(1500)
 assert.equal(await pupilStage.evaluate(element=>element.scrollTop),0)
 await button(l,'Jump to teacher').click()
 await l.waitForFunction(()=>{
   const element=document.querySelector('[aria-label="Shared lesson"]')
   const max=element.scrollHeight-element.clientHeight
   return max>0&&Math.abs(element.scrollTop/max-0.25)<0.14
 },null,{timeout:18000})
 // Restore the server-acknowledged presenter viewport in the teacher's own tab.
 const beforeReconnect=await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)
 assert.ok(Math.abs(beforeReconnect.presentedScrollRatio-0.25)<0.14)
 await t.reload();await dialog(t).waitFor()
 await t.waitForFunction(()=>{
   const el=document.querySelector('[aria-label="Shared lesson"]')
   const max=el?el.scrollHeight-el.clientHeight:0
   return max>0&&Math.abs(el.scrollTop/max-0.25)<0.14
 },null,{timeout:18000})
 await t.getByRole('button',{name:'Previous lesson page'}).click()
 await l.getByLabel('Shared lesson',{exact:true}).getByText(/How many quarters are in one whole\?/).first().waitFor()
 const beforeHistoryReconnect=await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)
 assert.notEqual(beforeHistoryReconnect.presentedPromptId,beforeHistoryReconnect.prompt.id)
 await t.reload();await dialog(t).waitFor()
 await t.getByLabel('Shared lesson',{exact:true}).getByText(/How many quarters are in one whole\?/).first().waitFor()
 await t.getByRole('button',{name:'Return to Live'}).click()
 await l.getByText(/Live reading guide/).waitFor()
 const afterReconnect=await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)
 assert.equal(afterReconnect.prompt.id,beforeReconnect.prompt.id,'Reconnect does not republish a lesson page')
 assert.equal(afterReconnect.history.length,beforeReconnect.history.length)
 // An actual teacher publishes a bounded model over the authorized classroom
 // transport. A learner can explore it and reconnect to the shared values.
 await button(t,'Teaching Kit').click()
 await button(t,'Teaching Kit: Interactive tools').click()
 await t.getByRole('searchbox',{name:'Search tools'}).fill('counters')
 await t.getByRole('slider',{name:'Group A',exact:true}).press('ArrowRight')
 await button(t,'Present to class').click()
 await see(l,'4 + 5 = 9 counters')
 await button(l,'+ B').click()
 await see(l,'4 + 6 = 10 counters')
 await see(t,'4 + 5 = 9 counters')
 assert.equal(await button(l,'Present to class').count(),0)
 const modelRoom=await fixture.rpc(fixture.teacher,'get',sid,null,{},fixture.cls)
 assert.match(modelRoom.prompt.body,/counter-groups/)
 await l.reload();await dialog(l).waitFor()
 await see(l,'4 + 5 = 9 counters')
 await noPageOverflow(l)
 // Browse while the currently shared model stays visible; adding a draft
 // must not change the learner's authoritative prompt or history.
 const contentTeacher=await open('teacher',1280,800,'?resumeRoom='+sid+'&executive=1'),ct=contentTeacher.page
 await dialog(ct).waitFor()
 const now=ct.getByLabel('Shared lesson',{exact:true})
 const stageBefore=await now.boundingBox()
 await ct.getByRole('navigation',{name:'Classroom tool rail'}).getByRole('button',{name:'Add content',exact:true}).click()
 const drawer=ct.getByRole('complementary',{name:'Add content'})
 await drawer.waitFor()
 assert.ok(stageBefore)
 assert.deepEqual(await now.boundingBox(),stageBefore,'Opening Resources preserves teaching stage bounds')
 await now.getByText('4 + 5 = 9 counters',{exact:true}).waitFor()
 await drawer.getByRole('button',{name:'Browse resources'}).click()
 await drawer.getByLabel('Search resources').fill('fraction')
 await drawer.getByRole('button',{name:/Live fraction reading/}).click()
 await drawer.getByLabel('Selected resource page').waitFor()
 const beforeAdd=await fixture.rpc(fixture.teacher,'get',sid)
 await drawer.getByRole('button',{name:'Add to lesson',exact:true}).click()
 await ct.getByText('Added privately to the lesson.',{exact:true}).waitFor()
 const afterAdd=await fixture.rpc(fixture.teacher,'get',sid)
 assert.equal(afterAdd.prompt.id,beforeAdd.prompt.id)
 assert.equal(afterAdd.history.length,beforeAdd.history.length)
 await now.getByText('4 + 5 = 9 counters',{exact:true}).waitFor()
 await drawer.getByRole('button',{name:'My presentations'}).click()
 await drawer.getByLabel('Search presentations').waitFor()
 await drawer.getByRole('button',{name:'Upload files'}).click()
 await drawer.getByLabel('Import resource').waitFor()
 const nativeFractions={
   format:'vibeschool-slides',version:1,title:'Grade 4 Fractions',
   slides:Array.from({length:12},(_,index)=>({
     title:'Fractions stage '+(index+1),body:'Explain and practise equal parts.',
     notes:'Private rehearsal guidance '+(index+1),
   })),
 }
 await drawer.getByLabel('Import resource').setInputFiles({
   name:'fractions.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(nativeFractions)),
 })
 await drawer.getByRole('heading',{name:'Fractions stage 1',exact:true}).waitFor()
 await drawer.getByRole('button',{name:'Next',exact:true}).click()
 await drawer.getByRole('heading',{name:'Fractions stage 2',exact:true}).waitFor()
 await drawer.getByRole('button',{name:'Add all 12 slides',exact:true}).click()
 await ct.getByText('Added 12 slides privately to the lesson.',{exact:true}).waitFor()
 const afterDeck=await fixture.rpc(fixture.teacher,'get',sid)
 assert.equal(afterDeck.prompt.id,beforeAdd.prompt.id)
 assert.equal(afterDeck.history.length,beforeAdd.history.length)
 await now.getByText('4 + 5 = 9 counters',{exact:true}).waitFor()
 await drawer.getByRole('button',{name:'Browse resources'}).click()
 await drawer.getByLabel('Search resources').fill('fraction')
 await drawer.getByRole('button',{name:/Live fraction reading/}).click()
 await drawer.getByLabel('Selected resource page').waitFor()
 await learner.context.setOffline(true)
 await drawer.getByRole('button',{name:'Show to class',exact:true}).click()
 await now.getByText(/One quarter means one of four equal parts/).waitFor()
 await learner.context.setOffline(false)
 await l.bringToFront()
 // No reload: recover the authoritative new page in the same room.
 await l.getByLabel('Shared lesson',{exact:true}).getByText(/One quarter means one of four equal parts/).waitFor({timeout:30000})
 await ct.bringToFront()
 await drawer.getByRole('button',{name:'Close content drawer'}).click()
 await noPageOverflow(ct)
 const rail=ct.getByRole('navigation',{name:'Classroom tool rail'})
 const beforeSwitch=await fixture.rpc(fixture.teacher,'get',sid)
 await rail.getByRole('button',{name:'Add content',exact:true}).click()
 await rail.getByRole('button',{name:'Activities',exact:true}).click()
 await drawer.waitFor({state:'hidden'})
 await button(ct,'Poll').waitFor()
 await rail.getByRole('button',{name:'Add content',exact:true}).click()
 await rail.getByRole('button',{name:'Board',exact:true}).click()
 await drawer.waitFor({state:'hidden'})
 await ct.getByLabel('Editable drawing board').waitFor()
 await rail.getByRole('button',{name:'Board',exact:true}).click()
 await ct.getByLabel('Editable drawing board').waitFor({state:'hidden'})
 const afterSwitch=await fixture.rpc(fixture.teacher,'get',sid)
 assert.equal(afterSwitch.prompt.id,beforeSwitch.prompt.id)
 assert.equal(afterSwitch.history.length,beforeSwitch.history.length)
 await contentTeacher.context.close()
 await t.bringToFront()
 await button(t,'End').click()
 await button(t,'Confirm end').click()
 await see(l,'This session has ended.')
 await l.getByRole('button',{name:'First lesson page'}).click()
 await see(l,'Equivalent fractions')
 // A published tutor with no accepted learners must still be able to go live.
 const changedInvites=(await fixture.db.query("update public.vibetutor_student_invitations set status='pending_guardian' where tutor_id=$1 and status='accepted' returning id",[fixture.teacher])).rows
 try{
   const policy=(await fixture.db.query("select vibe_live.host_allowed($1,'tuition',null,null,null) as tuition,vibe_live.host_allowed($1,'open',null,null,null) as open",[fixture.teacher])).rows[0]
   assert.equal(policy.tuition,false)
   assert.equal(policy.open,true)
   const soloLaunch=await open('teacher',360,780,'?executive=1&standalone=1&launch=1')
   const soloPage=soloLaunch.page
   await button(soloPage,'Go Live').click()
   await dialog(soloPage).waitFor()
   const soloRoomId=new URL(soloPage.url()).searchParams.get('resumeRoom')
   assert.ok(soloRoomId)
   const soloRoom=await fixture.rpc(fixture.teacher,'get',soloRoomId,null,{},null)
   assert.equal(soloRoom.mode,'open')
   assert.equal(soloRoom.status,'active')
   await dialog(soloPage).getByRole('button',{name:'Vibers (0)',exact:true}).waitFor()
   await button(soloPage,'End class').click()
   await soloPage.getByRole('dialog',{name:'End class?'}).getByRole('button',{name:'End class',exact:true}).click()
   await soloPage.getByRole('dialog',{name:'Live classroom'}).waitFor({state:'hidden'})
   assert.equal((await fixture.rpc(fixture.teacher,'get',soloRoomId,null,{},null)).status,'ended')
   await soloLaunch.context.close()
   await fixture.db.query("update vibe_live.sessions set created_at=now()-interval '20 seconds' where id=$1",[soloRoomId])
 }finally{
   for(const invite of changedInvites)await fixture.db.query("update public.vibetutor_student_invitations set status='accepted' where id=$1",[invite.id])
 }
 const oldTrial=await fixture.rpc(fixture.teacher,'start',null,null,{mode:'tuition',title:'Earlier invited class'},null)
 // The public VibeClass entry resumes without duplicating a live room.
 const launch=await open('teacher',360,780,'?executive=1&standalone=1&launch=1&studio=1'),lp=launch.page
 await lp.getByRole('main',{name:'VibeClass'}).waitFor()
 await lp.getByRole('button',{name:'Go Live',exact:true}).waitFor()
 await button(lp,'Open private studio').waitFor()
 await lp.getByRole('button',{name:'Join a class'}).click()
 const joinDialog=lp.getByRole('dialog',{name:'Join a class',exact:true})
 await joinDialog.getByRole('textbox',{name:'Class link or room ID'}).fill('https://example.invalid/onlineteacherv1/join?room=11111111-1111-1111-1111-111111111111')
 await joinDialog.getByRole('button',{name:'Continue',exact:true}).click()
 await joinDialog.getByRole('alert').waitFor()
 await joinDialog.getByRole('button',{name:'Close account'}).click()
 await joinDialog.waitFor({state:'hidden'})
 const accountButton=lp.getByRole('button',{name:'Your account',exact:true})
 await accountButton.waitFor()
 await accountButton.click()
 const accountDialog=lp.getByRole('dialog',{name:'Your account',exact:true})
 await accountDialog.waitFor()
 await accountDialog.getByText('One account to teach and learn.',{exact:true}).waitFor()
 await accountDialog.getByRole('button',{name:'Log out',exact:true}).waitFor()
 await accountDialog.getByRole('button',{name:'Close account',exact:true}).click()
 await accountDialog.waitFor({state:'hidden'})
 assert.equal(await accountButton.evaluate(el=>document.activeElement===el),true,'Closing account restores keyboard focus')
 await lp.getByRole('navigation',{name:'Online product navigation'}).waitFor()
 assert.equal(await lp.getByRole('navigation',{name:'Slide thumbnails'}).count(),0)
 await noPageOverflow(lp)
 await button(lp,'Go Live').click()
 await dialog(lp).waitFor()
 assert.equal(new URL(lp.url()).searchParams.get('resumeRoom'),oldTrial.id,'Go Live resumes the existing room')
 const minimal=dialog(lp)
 assert.equal((await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{host:true},null)).mode,'tuition','This is the preserved private tuition regression, not a public V3 room')
 assert.equal(await minimal.getAttribute('data-vibestudio-connected'),'true','Private tuition retains its existing delivery surface')
 assert.equal(await minimal.getAttribute('data-vibeclass-workspace'),'shared')
 assert.equal(await minimal.getByRole('region',{name:'Teaching canvas'}).count(),1)
 await minimal.getByRole('region',{name:'Slide canvas',exact:true}).waitFor()
 assert.equal(await minimal.getByRole('heading',{name:'VibeClass ready'}).count(),0,'The approved live studio never defaults to the old empty screen')
 const initialRoom=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 assert.equal(initialRoom.prompt?.id??null,null,'Opening the private live studio does not publish content')
 await lp.setViewportSize({width:1366,height:641})
 await minimal.getByRole('group',{name:'Studio workspace tabs'}).waitFor()
 await minimal.getByRole('navigation',{name:'Slide thumbnails'}).waitFor()
 await minimal.getByRole('complementary',{name:'Studio delivery settings'}).waitFor()
 await noPageOverflow(lp)
 await lp.setViewportSize({width:360,height:780})
 await minimal.getByRole('navigation',{name:'Slide thumbnails'}).waitFor({state:'hidden'})
 await minimal.getByRole('button',{name:'Vibers (0)',exact:true}).waitFor()
 await minimal.getByRole('button',{name:'Invite',exact:true}).waitFor()
 await minimal.getByRole('button',{name:'Full screen',exact:true}).waitFor()
 assert.equal(await minimal.getByRole('navigation').count(),0,'Mobile thumbnails start collapsed, while the editing surface is immediately visible')
 const canvas=minimal.getByRole('region',{name:'Teaching canvas'})
 const before=await canvas.boundingBox()
 const learnersButton=minimal.getByRole('button',{name:'Vibers (0)',exact:true})
 await learnersButton.click()
 const learners=minimal.getByRole('region',{name:'learners',exact:true})
 await learners.getByText('No Vibers have joined yet.').waitFor()
 await learners.getByRole('textbox',{name:'Find a Viber'}).fill('Nobody')
 await learners.getByRole('button',{name:'Hands up',exact:true}).click()
 await learners.getByRole('button',{name:'Waiting',exact:true}).click()
 await learners.getByText('No pending requests.').waitFor()
 await learners.getByRole('button',{name:'Heatmap',exact:true}).click()
 await learners.getByText('Class heatmap', {exact:true}).waitFor()
 await learners.getByText('Submitted work', {exact:true}).waitFor()
 await learners.getByRole('button',{name:/^Vibers 0$/}).click()
 await learners.getByText('No Vibers have joined yet.').waitFor()
 const rosterBounds=await learners.boundingBox()
 assert.ok(rosterBounds&&rosterBounds.x>=0&&rosterBounds.x+rosterBounds.width<=360,'Vibers panel fits a narrow viewport')
 assert.deepEqual(await canvas.boundingBox(),before,'Popup never resizes the canvas')
 await learners.getByRole('button',{name:'Close popup'}).click()
 assert.equal(await learners.count(),0)
 assert.equal(await learnersButton.getAttribute('aria-expanded'),'false')
 await lp.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(Error('clipboard denied'))}}))
 await button(lp,'Invite').click()
 const invitation=minimal.getByRole('region',{name:'invite',exact:true})
 await invitation.getByLabel('Lesson link').waitFor()
 assert.ok((await invitation.getByLabel('Lesson link').inputValue()).includes('/student/live?room='+oldTrial.id),'Invite uses the actual classroom ID')
 await invitation.getByRole('button',{name:'Copy link'}).click()
 await invitation.getByText('Copy the link from the field above.').waitFor()
 await invitation.getByRole('button',{name:'Close popup'}).click()
 await minimal.getByRole('button',{name:'Hands',exact:true}).click()
 await minimal.getByRole('region',{name:'hands',exact:true}).getByText('No raised hands.').waitFor()
 await minimal.getByRole('button',{name:'Chat',exact:true}).click()
 await minimal.getByRole('dialog',{name:'Class chat',exact:true}).waitFor()
 assert.equal(await minimal.getByRole('region',{name:'hands',exact:true}).count(),0,'One popup at a time')
 await minimal.getByRole('button',{name:'Close class chat'}).click()
 await minimal.getByRole('button',{name:'More',exact:true}).click()
 await minimal.getByRole('region',{name:'more',exact:true}).getByRole('button',{name:'Slides',exact:true}).click()
 await minimal.getByRole('button',{name:'Slides',exact:true}).waitFor()
 assert.equal(await minimal.getByRole('navigation').count(),0,'Slide thumbnails are hidden by default')
 const slideCanvas=minimal.getByRole('region',{name:'Slide canvas',exact:true})
 const slideBounds=async()=>{const r=await slideCanvas.boundingBox();assert.ok(r);return {x:r.x,y:r.y,width:r.width,height:r.height}}
 await minimal.getByText(/Private draft · Draft saved$/).waitFor()
 const initialSlideBounds=await slideBounds()
 const resourceButton=minimal.getByRole('button',{name:'Resources',exact:true})
 await resourceButton.click()
 const compactResources=minimal.getByRole('complementary',{name:'Resources',exact:true})
 await compactResources.waitFor()
 assert.deepEqual(await slideBounds(),initialSlideBounds,'Opening resources must not change slide bounds')
 await compactResources.getByRole('button',{name:'Library',exact:true}).waitFor()
 await compactResources.getByRole('button',{name:'Mine',exact:true}).waitFor()
 await compactResources.getByRole('button',{name:'Import',exact:true}).waitFor()
 await compactResources.getByLabel('Search resources',{exact:true}).fill('fraction')
 await compactResources.getByRole('button',{name:/Live fraction reading/}).click()
 await compactResources.getByLabel('Selected resource page').waitFor()
 assert.deepEqual(await slideBounds(),initialSlideBounds,'Private resource preview preserves canvas geometry')
 await compactResources.getByRole('button',{name:'Close resources',exact:true}).click()
 assert.equal(await compactResources.count(),0)
 assert.deepEqual(await slideBounds(),initialSlideBounds)
 await resourceButton.click()
 await compactResources.getByRole('button',{name:'Recent',exact:true}).waitFor()
 await compactResources.getByRole('button',{name:/Live fraction reading/}).waitFor()
 await compactResources.getByLabel('Filter resource type').selectOption('text')
 await compactResources.getByRole('button',{name:/Live fraction reading/}).waitFor()
 const beforeInsert=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 const beforeObjects=await slideCanvas.locator('[data-object]').count()
 await compactResources.getByLabel('Import resource',{exact:true}).setInputFiles({name:'insert.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'vibeschool-slides',version:1,title:'Resource insert test',slides:[{title:'Inserted example',body:'Two equal parts.'}]}))})
 await compactResources.getByRole('button',{name:'Insert',exact:true}).click()
 await compactResources.waitFor({state:'hidden'})
 await slideCanvas.getByText('Inserted example',{exact:true}).waitFor()
 assert.equal(await slideCanvas.locator('[data-object]').count(),beforeObjects+2)
 const afterInsert=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 assert.equal(afterInsert.prompt?.id,beforeInsert.prompt?.id)
 assert.equal(afterInsert.history.length,beforeInsert.history.length)
 await slideCanvas.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await slideCanvas.locator('[data-object]').count(),beforeObjects)
 assert.deepEqual(await slideBounds(),initialSlideBounds,'Insert and undo preserve canvas bounds')
 const slideDock=slideCanvas.getByRole('group',{name:'VibeCanvas tools',exact:true})
 await slideDock.waitFor()
 for(const name of ['Select','Draw','Text','Shapes','Instruments','Media'])await slideDock.getByRole('button',{name,exact:true}).waitFor()
 assert.equal(await minimal.getByRole('button',{name:'Slide tools',exact:true}).count(),0,'Rejected grouped editor is absent')
 assert.equal(await slideCanvas.getByLabel('Board text',{exact:true}).count(),0,'No external text field')
 const slideDrawing=slideCanvas.getByRole('img',{name:'Editable drawing board'})
 await slideDrawing.waitFor()
 const drawingBounds=await slideDrawing.boundingBox()
 assert.ok(drawingBounds&&drawingBounds.width>0&&drawingBounds.height>0)
 await slideDock.getByRole('button',{name:'Text',exact:true}).click()
 const textControls=slideCanvas.getByRole('group',{name:'Text controls',exact:true})
 await textControls.waitFor()
 assert.equal(await textControls.getByLabel('Pen colour').count(),0)
 assert.deepEqual(await slideBounds(),initialSlideBounds,'Tools overlay rather than shrink the slide')
 const dragSlideTools=slideCanvas.getByRole('button',{name:'Drag formatting toolbar or move with arrow keys'})
 const beforeMove=await dragSlideTools.boundingBox()
 assert.ok(beforeMove)
 await dragSlideTools.press('ArrowDown')
 const afterMove=await dragSlideTools.boundingBox()
 assert.ok(afterMove&&afterMove.y>beforeMove.y,'Keyboard moves contextual toolbar')
 await lp.evaluate(y=>{const viewport=window.visualViewport;Object.defineProperty(viewport,'offsetTop',{configurable:true,value:y});Object.defineProperty(viewport,'height',{configurable:true,value:window.innerHeight-y});viewport.dispatchEvent(new Event('resize'))},afterMove.y+12)
 const shiftedTools=await dragSlideTools.boundingBox()
 assert.ok(shiftedTools&&shiftedTools.y>afterMove.y,'The toolbar follows the visible viewport')
 assert.deepEqual(await slideBounds(),initialSlideBounds)
 await lp.evaluate(()=>{const viewport=window.visualViewport;delete viewport.offsetTop;delete viewport.height;viewport.dispatchEvent(new Event('resize'))})
 assert.deepEqual(await dragSlideTools.boundingBox(),afterMove)
 await slideCanvas.getByRole('button',{name:'Close formatting toolbar',exact:true}).click()
 assert.equal(await textControls.count(),0)
 assert.deepEqual(await slideBounds(),initialSlideBounds)
 await minimal.getByRole('button',{name:'Slides',exact:true}).click()
 await minimal.getByRole('navigation',{name:'Slide thumbnails'}).waitFor()
 assert.deepEqual(await slideBounds(),initialSlideBounds,'Thumbnails overlay rather than shrink the slide')
 await minimal.getByRole('button',{name:'Slides',exact:true}).click()
 assert.equal(await minimal.getByRole('navigation').count(),0)
 await slideDock.getByRole('button',{name:'Text',exact:true}).click()
 const insertionPoint=await slideDrawing.evaluate(svg=>{const p=new DOMPoint(55,100).matrixTransform(svg.getScreenCTM());return {x:p.x,y:p.y}})
 await lp.mouse.click(insertionPoint.x,insertionPoint.y)
 const firstText=slideDrawing.getByLabel('Edit text on canvas',{exact:true})
 await firstText.fill('Before canvas edit')
 await firstText.press('Control+Enter')
 await slideDrawing.getByText('Before canvas edit',{exact:true}).waitFor()
 await slideCanvas.getByRole('button',{name:'Edit text on canvas',exact:true}).click()
 const inlineText=slideDrawing.getByLabel('Edit text on canvas',{exact:true})
 assert.equal(await inlineText.inputValue(),'Before canvas edit')
 await inlineText.fill('Discard this')
 await inlineText.press('Escape')
 assert.equal(await slideDrawing.getByText('Before canvas edit',{exact:true}).count(),1)
 await slideCanvas.getByRole('button',{name:'Edit text on canvas',exact:true}).click()
 await inlineText.fill('After canvas edit')
 await inlineText.press('Control+Enter')
 await slideDrawing.getByText('After canvas edit',{exact:true}).waitFor()
 await slideCanvas.getByRole('button',{name:'Undo',exact:true}).click()
 await slideDrawing.getByText('Before canvas edit',{exact:true}).waitFor()
 await slideCanvas.getByRole('button',{name:'Edit text on canvas',exact:true}).click()
 await inlineText.selectText()
 await inlineText.dispatchEvent('compositionstart',{data:''})
 await inlineText.fill('仮')
 await inlineText.dispatchEvent('keydown',{key:'Enter',ctrlKey:true})
 assert.equal(await inlineText.count(),1,'Confirm does not commit a partial composition')
 await inlineText.fill('確定')
 await inlineText.dispatchEvent('compositionend',{data:'確定'})
 await inlineText.press('Control+Enter')
 await slideDrawing.getByText('確定',{exact:true}).waitFor()
 await slideCanvas.getByRole('button',{name:'Undo',exact:true}).click()
 await slideDrawing.getByText('Before canvas edit',{exact:true}).waitFor()
 await slideCanvas.getByRole('button',{name:'Edit text on canvas',exact:true}).click()
 await inlineText.evaluate(input=>input.setSelectionRange(7,13))
 await inlineText.press('Control+b')
 const tapItalic=slideCanvas.getByRole('button',{name:'Italic selected text',exact:true})
 await tapItalic.click()
 assert.deepEqual(await inlineText.evaluate(input=>[input.selectionStart,input.selectionEnd,input===document.activeElement]),[7,13,true],'The formatting button keeps selection and focus')
 await inlineText.press('Control+Enter')
 await slideDrawing.locator('tspan[font-weight="bold"]').getByText('canvas',{exact:true}).waitFor()
 assert.equal(await slideDrawing.locator('tspan[font-weight="bold"]').count(),1,'Only the selected range is formatted')
 assert.equal(await slideDrawing.locator('tspan[font-style="italic"]').filter({hasText:/^canvas$/}).count(),1,'The tap control formats only the selected word')
 await slideCanvas.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await slideDrawing.locator('tspan[font-weight="bold"]').count(),0,'Undo removes only the range formatting')
 await slideDrawing.getByText('Before canvas edit',{exact:true}).waitFor()
 await minimal.getByRole('button',{name:'Whiteboard',exact:true}).click()
 const boardWorkspace=minimal.getByRole('region',{name:'Whiteboard canvas'})
 const drawing=boardWorkspace.getByRole('img',{name:'Editable drawing board'})
 const boardBounds=await drawing.boundingBox()
 assert.ok(boardBounds&&boardBounds.width>0&&boardBounds.height>0)
 const boardDock=boardWorkspace.getByRole('group',{name:'VibeCanvas tools',exact:true})
 await boardDock.waitFor()
 const boardContext=boardWorkspace.getByRole('group',{name:'Contextual canvas controls',exact:true})
 const hideContext=async()=>{const close=boardWorkspace.getByRole('button',{name:'Close formatting toolbar',exact:true});if(await close.count())await close.click()}
 const showContext=async()=>{if(!await boardContext.count())await boardDock.getByRole('button',{name:'Select',exact:true}).click()}
 const chooseInstrument=async kind=>{await boardDock.getByRole('button',{name:'Instruments',exact:true}).click();await boardWorkspace.getByLabel('Adjustable teaching tool').selectOption(kind);await boardWorkspace.getByRole('button',{name:'Insert tool',exact:true}).click();await hideContext()}
 // Check visible glyph bounds, not only textContent (the old renderer retained the full string).
 for(const [marker,multiline] of [['Whiteboard QA check 0912',true],['QA OK',false],['ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',true],['First line\nUnicode 🧪 é second line',true]]){
  await boardDock.getByRole('button',{name:'Text',exact:true}).click()
  await hideContext()
  const point=await drawing.evaluate(svg=>{const p=new DOMPoint(160,110).matrixTransform(svg.getScreenCTM());return {x:p.x,y:p.y}})
  await lp.mouse.click(point.x,point.y)
  const field=drawing.getByLabel('Edit text on canvas',{exact:true})
  await field.fill(marker)
  await field.press('Control+Enter')
  const rendered=drawing.locator('[data-object] text')
  await rendered.waitFor()
  await rendered.locator('tspan[data-board-text-line]').first().waitFor()
  const geometry=await rendered.evaluate(text=>{
   const box=text.getBBox(),inner=text.ownerSVGElement,outer=text.closest('svg[aria-label="Editable drawing board"]')
   const corners=[[box.x,box.y],[box.x+box.width,box.y+box.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(text.getScreenCTM()).matrixTransform(outer.getScreenCTM().inverse()))
   const lines=[...text.querySelectorAll('[data-board-text-line]')].map(line=>line.textContent)
   return {lines,left:box.x,top:box.y,right:box.x+box.width,bottom:box.y+box.height,w:inner.width.baseVal.value,h:inner.height.baseVal.value,boardLeft:corners[0].x,boardTop:corners[0].y,boardRight:corners[1].x,boardBottom:corners[1].y}
  })
  assert.equal(geometry.lines.join(''),marker.replace(/\n/g,''),'Soft wrapping must not discard code points')
  assert.equal(geometry.lines.length>1,multiline,'Long text wraps; short text stays on one line')
  assert.ok(geometry.left>=-1&&geometry.top>=-1&&geometry.right<=geometry.w+1&&geometry.bottom<=geometry.h+1,'Glyphs fit their SVG clipping rectangle')
  assert.ok(geometry.boardLeft>=-1&&geometry.boardTop>=-1&&geometry.boardRight<=321&&geometry.boardBottom<=221,'Glyphs fit the board')
  await boardWorkspace.getByRole('button',{name:'Edit text on canvas',exact:true}).click()
  assert.equal(await field.inputValue(),marker,'Re-edit recovers raw text without inserted soft newlines')
  await field.press('Escape')
  await boardDock.getByRole('button',{name:'Undo',exact:true}).click()
  assert.equal(await drawing.locator('[data-object]').count(),0,'One undo removes the original text commit')
  await hideContext()
 }
 await boardDock.getByRole('button',{name:'Draw',exact:true}).click()
 await boardContext.waitFor()
 assert.deepEqual(await drawing.boundingBox(),boardBounds,'Independent tools leave the viewport unchanged')
 await hideContext()
 assert.deepEqual(await drawing.boundingBox(),boardBounds,'Hiding controls leaves the viewport unchanged')
 await drawing.evaluate(el=>el.addEventListener('pointerdown',event=>{
  el.setAttribute('data-test-pointer',String(event.pointerId))
 },{once:true}))
 const strokeX=boardBounds.x+boardBounds.width/2,strokeY=boardBounds.y+boardBounds.height/2
 await lp.mouse.move(strokeX,strokeY)
 await lp.mouse.down()
 await lp.mouse.move(strokeX+20,strokeY+12)
 await drawing.locator('[data-stroke-preview][d*="L"]').waitFor({state:'attached'})
 assert.equal(await drawing.locator('[data-object]').count(),0,'A transient preview is not a committed board object')
 await drawing.evaluate(el=>{
  const pointer=Number(el.getAttribute('data-test-pointer'))
  if(!el.hasPointerCapture(pointer))throw Error('Stroke pointer capture missing')
  el.releasePointerCapture(pointer)
 })
 await lp.mouse.move(strokeX+24,strokeY+16)
 await lp.mouse.up()
 assert.equal(await drawing.locator('[data-object]').count(),0,'Lost pointer capture discards the uncommitted stroke')
 assert.equal(await drawing.locator('[data-stroke-preview]').getAttribute('d'),'','Lost capture clears the transient preview')
 // Long physical mouse gestures must retain the last point, not the first 100 samples.
 const longStroke=await drawing.evaluate(el=>Array.from({length:161},(_,i)=>{
  const x=20+i*1.7,y=110+20*Math.sin(i/5)
  const p=new DOMPoint(x,y).matrixTransform(el.getScreenCTM())
  return {x:p.x,y:p.y}
 }))
 await lp.mouse.move(longStroke[0].x,longStroke[0].y)
 await lp.mouse.down()
 for(const p of longStroke.slice(1))await lp.mouse.move(p.x,p.y)
 assert.equal(await drawing.locator('[data-object]').count(),0,'The long preview does not write committed objects')
 await lp.mouse.up()
 const finalStroke=async()=>drawing.locator('[data-object] polyline').last().evaluate(el=>{
  const p=el.points.getItem(el.points.numberOfItems-1)
  const q=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM()).matrixTransform(el.ownerSVGElement.getScreenCTM().inverse())
  return {x:q.x,y:q.y}
 })
 await drawing.locator('[data-object] polyline').last().waitFor()
 const end=await finalStroke()
 assert.ok(Math.abs(end.x-292)<=1&&Math.abs(end.y-Math.round(110+20*Math.sin(32)))<=1,'The saved path retains the final pointer-up endpoint')
 const committedCount=await drawing.locator('[data-object]').count()
 await boardDock.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await drawing.locator('[data-object]').count(),0,'One undo removes the entire continuous stroke')
 await boardDock.getByRole('button',{name:'Redo',exact:true}).click()
 assert.equal(await drawing.locator('[data-object]').count(),committedCount)
 assert.deepEqual(await finalStroke(),end,'Redo restores the complete path')
 await boardDock.getByRole('button',{name:'Undo',exact:true}).click()
 await boardDock.getByRole('button',{name:'Draw',exact:true}).click()
 await boardWorkspace.getByRole('button',{name:'Highlighter',exact:true}).click()
 await hideContext()
 await lp.mouse.move(strokeX,strokeY)
 await lp.mouse.down()
 await lp.mouse.move(strokeX+20,strokeY+12,{steps:8})
 await lp.mouse.up()
 const highlight=drawing.locator('[data-object] polyline')
 await highlight.waitFor()
 assert.equal(Number(await highlight.locator('..').getAttribute('opacity')),.32,'Highlighter retains canonical opacity')
 assert.ok(Number(await highlight.getAttribute('stroke-width'))>=7,'Highlighter retains canonical width')
 await boardDock.getByRole('button',{name:'Undo',exact:true}).click()
 await boardDock.getByRole('button',{name:'Draw',exact:true}).click()
 await boardWorkspace.getByRole('button',{name:'Pen',exact:true}).click()
 await hideContext()
 // Excessively complex paths must be rejected atomically, never save a prefix.
 await drawing.evaluate(el=>el.addEventListener('pointerdown',event=>el.setAttribute('data-test-pointer',String(event.pointerId)),{once:true}))
 await lp.mouse.move(longStroke[0].x,longStroke[0].y)
 await lp.mouse.down()
 await drawing.evaluate(el=>{
  const id=Number(el.getAttribute('data-test-pointer'))
  for(let i=0;i<1100;i++){
   const p=new DOMPoint(20+i%280,i%2?30:180).matrixTransform(el.getScreenCTM())
   el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:id,pointerType:'mouse',isPrimary:true,buttons:1,clientX:p.x,clientY:p.y}))
  }
 })
 await lp.mouse.up()
 await boardWorkspace.getByText('Stroke not saved. The page is full or the stroke is too detailed. Use a new page or shorter strokes.',{exact:true}).waitFor()
 assert.equal(await drawing.locator('[data-object]').count(),0,'A rejected stroke cannot silently persist a prefix')
 assert.equal(await drawing.locator('[data-stroke-preview]').getAttribute('d'),'')
 await chooseInstrument('ruler')
 const ruler=drawing.locator('svg[data-draggable=true]')
 await ruler.waitFor()
 const beforeRuler=await ruler.getAttribute('aria-label')
 const rulerPoint=x=>ruler.evaluate((el,x)=>{
   const point=new DOMPoint(x,80).matrixTransform(el.getScreenCTM())
   return {x:point.x,y:point.y}
 },x)
 const rulerStart=await rulerPoint(76)
 const rulerEnd=await rulerPoint(132)
 await lp.mouse.move(rulerStart.x,rulerStart.y)
 await lp.mouse.down()
 await lp.mouse.move(rulerEnd.x,rulerEnd.y,{steps:5})
 await lp.mouse.up()
 assert.match(await ruler.getAttribute('aria-label'),/4 to 7 cm/,'Drag the selected ruler marker directly')
 await boardWorkspace.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await ruler.getAttribute('aria-label'),beforeRuler,'One undo reverses the whole instrument gesture')
 await boardWorkspace.getByRole('button',{name:'Redo',exact:true}).click()
 assert.match(await ruler.getAttribute('aria-label'),/4 to 7 cm/,'Redo restores the instrument gesture')
 const rulerObject=ruler.locator('xpath=ancestor::*[@data-object][1]')
 const beforeNudge=await rulerObject.getAttribute('transform')
 await drawing.press('ArrowRight')
 assert.notEqual(await rulerObject.getAttribute('transform'),beforeNudge,'Arrow keys move the selected object as a whole')
 assert.match(await ruler.getAttribute('aria-label'),/4 to 7 cm/,'Moving the object preserves the ruler measurement')
 await boardWorkspace.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await rulerObject.getAttribute('transform'),beforeNudge,'Undo restores the object position')
 await hideContext()
 const rotationHandle=rulerObject.locator('[data-rotate-handle]')
 const rotation=await rotationHandle.evaluate(handle=>{
   const object=handle.parentElement
   const matrix=object.getScreenCTM()
   const x=Number(handle.getAttribute('cx')),y=Number(handle.getAttribute('cy'))
   const centerY=Number(object.firstElementChild.getAttribute('height'))/2
   const start=new DOMPoint(x,y).matrixTransform(matrix)
   const end=new DOMPoint(x+centerY-y,centerY).matrixTransform(matrix)
   return {start:{x:start.x,y:start.y},end:{x:end.x,y:end.y}}
 })
 assert.equal(await rotationHandle.evaluate((handle,point)=>document.elementFromPoint(point.x,point.y)===handle,rotation.start),true,'Rotation handle is reachable')
 await lp.mouse.move(rotation.start.x,rotation.start.y)
 await lp.mouse.down()
 await lp.mouse.move(rotation.end.x,rotation.end.y,{steps:5})
 await lp.mouse.up()
 assert.match(await rulerObject.getAttribute('transform'),/rotate\(90 /,'A quarter turn rotates the object around its center')
 assert.match(await ruler.getAttribute('aria-label'),/4 to 7 cm/,'Rotating preserves instrument measurements')
 await boardWorkspace.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await rulerObject.getAttribute('transform'),beforeNudge,'One undo restores the full rotation gesture')
 await chooseInstrument('protractor')
 const bothObjects=drawing.locator('[data-object]')
 const readPositions=()=>bothObjects.evaluateAll(objects=>objects.map(object=>object.getAttribute('transform')))
 const positions=await readPositions()
 assert.equal(positions.length,2)
 const rulerCorner=await bothObjects.first().evaluate(object=>{
  const p=new DOMPoint(8,8).matrixTransform(object.getScreenCTM())
  return {x:p.x,y:p.y}
 })
 await lp.keyboard.down('Shift')
 await lp.mouse.click(rulerCorner.x,rulerCorner.y)
 await lp.keyboard.up('Shift')
 assert.equal(await drawing.locator('[data-selection-outline]').count(),2,'Shift-click adds an object to the selection')
 await drawing.press('Shift+ArrowDown')
 const moved=await readPositions()
 for(let index=0;index<2;index++){
  const before=positions[index].match(/translate\((-?\d+) (-?\d+)\)/)
  assert.ok(moved[index].startsWith(`translate(${before[1]} ${Number(before[2])+10})`),'Every selected object moves by the same amount')
 }
 await boardWorkspace.getByRole('button',{name:'Undo',exact:true}).click()
 assert.deepEqual(await readPositions(),positions,'One undo restores the entire selection')
 await showContext()
 await boardWorkspace.getByRole('button',{name:'Align left',exact:true}).click()
 const aligned=await readPositions()
 assert.equal(aligned[0].match(/translate\((-?\d+) /)[1],aligned[1].match(/translate\((-?\d+) /)[1],'Align left uses the same edge for both objects')
 await boardWorkspace.getByRole('button',{name:'Undo',exact:true}).click()
 assert.deepEqual(await readPositions(),positions,'One undo restores both objects after alignment')
 await showContext()
 const multiSelect=boardWorkspace.getByRole('button',{name:'Multi-select',exact:true})
 await multiSelect.click()
 await hideContext()
 await lp.mouse.click(rulerCorner.x,rulerCorner.y)
 assert.equal(await drawing.locator('[data-selection-outline]').count(),1,'Selection mode can remove an object without a keyboard')
 await lp.mouse.click(rulerCorner.x,rulerCorner.y)
 assert.equal(await drawing.locator('[data-selection-outline]').count(),2,'Selection mode can add an object without a keyboard')
 await showContext()
 await multiSelect.click()
 await boardWorkspace.getByRole('button',{name:'Group selected',exact:true}).click()
 await boardWorkspace.getByRole('button',{name:'Clear selection',exact:true}).click()
 await hideContext()
 await lp.mouse.click(rulerCorner.x,rulerCorner.y)
 assert.equal(await drawing.locator('[data-selection-outline]').count(),2,'Clicking one grouped member selects the group')
 const copies=await drawing.evaluate(canvas=>{
  canvas.focus()
  const clipboardData=new DataTransfer()
  canvas.dispatchEvent(new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData}))
  const body=clipboardData.getData('application/x-vibeschool-canvas')
  canvas.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}))
  return JSON.parse(body.slice('VBOARD1:'.length)).objects
 })
 assert.equal(copies.length,2)
 assert.ok(copies[0].groupId&&copies[0].groupId===copies[1].groupId)
 assert.equal(await bothObjects.count(),4,'Paste adds the selected group')
 const allObjectIds=await bothObjects.evaluateAll(objects=>objects.map(object=>object.getAttribute('data-object')))
 assert.equal(new Set(allObjectIds).size,4,'Pasted objects get fresh IDs')
 assert.equal(await drawing.locator('[data-selection-outline]').count(),2,'Paste selects only the cloned group')
 await boardWorkspace.getByRole('button',{name:'Undo',exact:true}).click()
 assert.deepEqual(await readPositions(),positions,'One undo removes the complete paste')
 await hideContext()
 await lp.mouse.click(rulerCorner.x,rulerCorner.y)
 await showContext()
 await boardWorkspace.getByRole('button',{name:'Ungroup selected',exact:true}).click()
 await boardWorkspace.getByRole('button',{name:'Clear selection',exact:true}).click()
 await hideContext()
 await lp.mouse.click(rulerCorner.x,rulerCorner.y)
 assert.equal(await drawing.locator('[data-selection-outline]').count(),1,'Ungroup restores independent selection')
 // The contextual controls deliberately intercept their own touch input. Dismiss
 // them before exercising a two-finger gesture on the actual teaching surface.
 await hideContext()
 const beforePinch=await drawing.getAttribute('viewBox')
 const fixedObjects=await readPositions()
 const center=await drawing.evaluate(svg=>{
  const point=new DOMPoint(195,108).matrixTransform(svg.getScreenCTM())
  return {x:Math.round(point.x),y:Math.round(point.y)}
 })
 const worldAt=point=>drawing.evaluate((svg,point)=>{
  const world=new DOMPoint(point.x,point.y).matrixTransform(svg.getScreenCTM().inverse())
  return {x:world.x,y:world.y}
 },point)
 const anchor=await worldAt(center)
 const endCenter={x:center.x+12,y:center.y+9}
 const touchPoints=(point,distance)=>[-distance,distance].map((dx,id)=>({x:point.x+dx,y:point.y,id}))
 for(const point of touchPoints(center,16))assert.equal(await drawing.evaluate((svg,p)=>svg.contains(document.elementFromPoint(p.x,p.y)),point),true,'Pinch starts on the unobstructed canvas')
 const touchSession=await lp.context().newCDPSession(lp)
 try{
  await touchSession.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2})
  await touchSession.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touchPoints(center,16)})
  await touchSession.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touchPoints(endCenter,36)})
  await touchSession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 }finally{
  await touchSession.send('Emulation.setTouchEmulationEnabled',{enabled:false})
  await touchSession.detach()
 }
 assert.notEqual(await drawing.getAttribute('viewBox'),beforePinch,'Pinching changes the camera')
 const afterPinch=await worldAt(endCenter)
 assert.ok(Math.hypot(afterPinch.x-anchor.x,afterPinch.y-anchor.y)<1,'The same canvas point stays under the moving midpoint')
 assert.deepEqual(await readPositions(),fixedObjects,'Pinching leaves the document unchanged')
 await showContext()
 await boardWorkspace.getByText('Canvas settings',{exact:true}).click()
 await boardWorkspace.getByRole('button',{name:'Fit canvas',exact:true}).click()
 assert.equal(await drawing.getAttribute('viewBox'),beforePinch,'Fit restores the full page')
 assert.deepEqual(await readPositions(),fixedObjects,'Fit leaves the document unchanged')
 const pngDownload=lp.waitForEvent('download')
 await boardWorkspace.getByRole('button',{name:'Export PNG',exact:true}).click()
 const png=readFileSync(await (await pngDownload).path())
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[960,660])
 const containsInk=await lp.evaluate(async data=>{
  const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(data),value=>value.charCodeAt(0))],{type:'image/png'}))
  const surface=new OffscreenCanvas(bitmap.width,bitmap.height)
  const ctx=surface.getContext('2d')
  ctx.drawImage(bitmap,0,0)
  bitmap.close()
  return ctx.getImageData(0,0,surface.width,surface.height).data.some((channel,index)=>index%4!==3&&channel<180)
 },png.toString('base64'))
 assert.equal(containsInk,true,'The exported raster contains visible board content')
 const svgDownload=lp.waitForEvent('download')
 await boardWorkspace.getByRole('button',{name:'Export SVG',exact:true}).click()
 const exported=readFileSync(await (await svgDownload).path(),'utf8')
 const exportScene=await lp.evaluate(svg=>{
  const root=new DOMParser().parseFromString(svg,'image/svg+xml')
  return {viewBox:root.documentElement.getAttribute('viewBox'),geometry:[...root.querySelectorAll('[data-object]')].map(object=>object.getAttribute('transform')),privateControls:root.querySelectorAll('[data-selection-outline], [data-rotation-control], [data-resize-handle]').length}
 },exported)
 assert.deepEqual(exportScene,{viewBox:'0 0 320 220',geometry:fixedObjects,privateControls:0},'SVG export preserves committed geometry and excludes editor controls')
 if(measureCanvas){
  await hideContext()
  await drawing.focus()
  const times=[]
  const object=drawing.locator('[data-selection-outline]').locator('..')
  for(let i=0;i<20;i++){
   const old=await object.getAttribute('transform')
   const begin=performance.now()
   await drawing.press(i%2?'ArrowLeft':'ArrowRight')
   await object.evaluate(async(element,old)=>{
    await new Promise(requestAnimationFrame)
    if(element.getAttribute('transform')===old)throw Error('Measurement did not move the object')
   },old)
   times.push(performance.now()-begin)
  }
  assert.deepEqual(await readPositions(),fixedObjects)
  console.log('Canvas loopback Chromium timings (ms)',JSON.stringify({
   viewport:'360x780',boardObjects:fixedObjects.length,
   keyDispatchToNextFrame:percentiles(times),teacherClickToViberVisible:percentiles(publicationTimes),
  }))
  await hideContext()
 }
 await hideContext()


 assert.equal(await minimal.locator('[data-studio-workspace=board]').count(),1,'Whiteboard stays in the connected studio')
 const beforeBoardPresent=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 await minimal.getByRole('button',{name:'Share board',exact:true}).click()
 const liveProgram=minimal.getByRole('region',{name:'Public program',exact:true})
 const programBoard=liveProgram.getByRole('img',{name:'Editable drawing board'})
 await programBoard.waitFor()
 const programBounds=await programBoard.boundingBox()
 assert.ok(programBounds.height>=boardBounds.height-24,'Program retains the full whiteboard viewport')
 assert.equal(await liveProgram.getByLabel('Presentation annotation controls').count(),0)
 const liveBoardAck=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 assert.equal(liveBoardAck.prompt.kind,'board')
 assert.notEqual(liveBoardAck.prompt.id,beforeBoardPresent.prompt?.id)
 await liveProgram.getByRole('group',{name:'VibeCanvas tools',exact:true}).getByRole('button',{name:'Draw',exact:true}).click()
 assert.deepEqual(await programBoard.boundingBox(),programBounds,'Floating tools do not resize the presented board')
 await minimal.getByRole('button',{name:'More',exact:true}).click()
 await minimal.getByRole('button',{name:'Slides',exact:true}).click()
 const presentation=minimal.getByRole('group',{name:'Presentation controls',exact:true})
 const beforePreview=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 await presentation.getByRole('button',{name:'Preview privately',exact:true}).click()
 await minimal.getByRole('region',{name:'Private presentation preview',exact:true}).waitFor()
 const afterPreview=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 assert.equal(afterPreview.prompt?.id,beforePreview.prompt?.id,'Private preview does not change the program')
 assert.equal(afterPreview.history.length,beforePreview.history.length,'Private preview never publishes')
 await presentation.getByRole('button',{name:'Present',exact:true}).click()
 await minimal.getByRole('region',{name:'Public program',exact:true}).waitFor()
 const presentationAck=await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)
 assert.ok(presentationAck.prompt?.id&&presentationAck.prompt.id!==beforePreview.prompt?.id,'Program changes only after explicit publication')
 await presentation.getByRole('button',{name:'Edit private draft',exact:true}).click()
 await slideCanvas.waitFor()
 assert.equal((await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)).prompt.id,presentationAck.prompt.id,'Returning to edit leaves the program intact')
 await presentation.getByRole('button',{name:'Return to program',exact:true}).click()
 await minimal.getByRole('region',{name:'Public program',exact:true}).waitFor()
 await noPageOverflow(lp)
 for(const name of ['Prepare','Produce','Tools','Board','Add content','Settings','Find a teaching action']) assert.equal(await minimal.getByRole('button',{name,exact:true}).count(),0,name+' must remain hidden')
 await minimal.getByRole('button',{name:'Hide controls'}).click()
 await minimal.getByRole('button',{name:'Show controls'}).click()
 await learnersButton.waitFor()
 await button(lp,'End class').click()
 await lp.getByRole('dialog',{name:'End class?'}).getByRole('button',{name:'Keep teaching'}).click()
 assert.equal((await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)).status,'active')
 await noPageOverflow(lp)
 await lp.reload()
 await dialog(lp).waitFor()
 assert.equal(new URL(lp.url()).searchParams.get('resumeRoom'),oldTrial.id)
 await launch.context.close()
 const standalone=await open('teacher',1024,768,'?executive=1&standalone=1')
 const st=standalone.page
 const calendar=st.getByRole('region',{name:'My teaching schedule'})
 await calendar.getByRole('link',{name:/Fixture scheduled tuition/}).waitFor()
 assert.equal(await calendar.getByRole('link',{name:/Fixture scheduled tuition/}).getAttribute('href'),'/tuition/lessons/'+scheduleFixture.id)
 await calendar.getByRole('button',{name:'Next week'}).click()
 assert.equal(await calendar.getByRole('link',{name:/Fixture scheduled tuition/}).count(),0,'Next week uses actual dated records')
 await calendar.getByRole('button',{name:'Today',exact:true}).click()
 await calendar.getByRole('link',{name:/Fixture scheduled tuition/}).waitFor()
 await st.evaluate(()=>{globalThis.__testScheduleReadFailure=true})
 await calendar.getByRole('button',{name:'Refresh',exact:true}).click()
 await calendar.getByRole('alert').waitFor()
 assert.equal(await calendar.getByText('No lessons',{exact:true}).count(),0,'Read errors cannot look like availability')
 await st.evaluate(()=>{globalThis.__testScheduleReadFailure=false})
 await calendar.getByRole('button',{name:'Retry schedule'}).click()
 await calendar.getByRole('link',{name:/Fixture scheduled tuition/}).waitFor()
 await calendar.getByRole('button',{name:'Schedule lesson',exact:true}).click()
 const form=calendar.getByRole('form',{name:'Schedule a private lesson'})
 await form.waitFor()
 assert.deepEqual(await calendar.getByLabel('Connected learner').locator('option').allTextContents(),['Fixture learner'])
 await form.getByLabel('Lesson topic').fill('New 40 minute lesson')
 const scheduledDate=new Date(Date.now()+86400000*8).toISOString().slice(0,10)
 await form.getByLabel('Date and time (EAT)').fill(scheduledDate+'T14:00')
 await form.getByLabel('Duration (minutes)').fill('40')
 await form.getByRole('button',{name:'Schedule lesson',exact:true}).click()
 await form.getByRole('status').getByText('Lesson scheduled for both accounts.').waitFor()
 assert.equal(bookingPayload.p_invitation,scheduleFixture.invitation_id)
 assert.equal(bookingPayload.p_start,scheduledDate+'T11:00:00.000Z')
 assert.equal(Date.parse(bookingPayload.p_end)-Date.parse(bookingPayload.p_start),40*60000)
 await calendar.getByRole('button',{name:'Close booking'}).click()
 await st.setViewportSize({width:360,height:780});await noPageOverflow(st)
 await st.setViewportSize({width:1024,height:768})
 await button(st,'Prepare lesson').click()
 await st.getByRole('heading',{name:'My presentations'}).waitFor()
 await st.getByRole('button',{name:/Prepared fractions/}).first().click()
 await button(st,'Prepare for Live').click()
 await st.getByText(/Ready for next lesson: Prepared fractions/).waitFor()
 await button(st,'Rehearse privately').click()
 await st.getByLabel('Private rehearsal',{exact:true}).first().waitFor()
 assert.equal(await dialog(st).count(),0,'Standalone rehearsal must not start a room')
 await button(st,'Exit rehearsal').click()
 await button(st,'Resume Earlier invited class').click()
 await dialog(st).waitFor()
 await st.getByRole('group',{name:'Teaching workspace'}).getByRole('button',{name:'Prepare',exact:true}).click()
 await st.getByRole('heading',{name:'Untitled slide',exact:true}).first().waitFor()
 assert.equal(await st.getByRole('heading',{name:'Equivalent fractions',exact:true}).count(),0)
 await button(st,'Leave classroom').click()
 await st.getByText(/Ready for next lesson: Prepared fractions/).waitFor()
 st.once('dialog',d=>d.dismiss())
 await button(st,'Start Prepared fractions').click()
 assert.equal((await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)).status,'active')
 await fixture.db.query("update vibe_live.sessions set created_at=now()-interval '20 seconds' where id=$1",[oldTrial.id])
 st.once('dialog',async d=>{
   assert.match(d.message(),/Earlier invited class.*Prepared fractions/)
   await d.accept()
 })
 await button(st,'Start Prepared fractions').click()
 await dialog(st).waitFor()
 await st.getByText('Prepared fractions',{exact:true}).first().waitFor()
 await button(st,'Present slide').waitFor()
 assert.equal(await button(st,'Present slide').isEnabled(),true,'Opening slide is ready to present')
 assert.notEqual(new URL(st.url()).searchParams.get('resumeRoom'),oldTrial.id)
 assert.equal((await fixture.rpc(fixture.teacher,'get',oldTrial.id,null,{},null)).status,'ended')
 await st.getByLabel('Presenter notes (private)').waitFor()
 await button(st,'Present slide').click()
 const guidance=st.getByLabel('Private teaching guidance')
 await guidance.getByText('Slide 1 of 1 · 5 min planned',{exact:true}).waitFor()
 await guidance.getByText('Private teacher notes',{exact:true}).click()
 await guidance.getByText('Private presenter fixture',{exact:true}).waitFor()
 const standaloneRoomId=new URL(st.url()).searchParams.get('resumeRoom')
 const sharedStandalone=await fixture.rpc(fixture.teacher,'get',standaloneRoomId,null,{},null)
 assert.ok(!sharedStandalone.prompt.body.includes('Private presenter fixture'),'Published slide excludes private notes')
 await st.getByText(/^Teaching elapsed: \d+:\d{2}$/).waitFor()
 await guidance.getByRole('button',{name:'Start activity timer · 5 min',exact:true}).click()
 await guidance.getByRole('timer',{name:'Activity countdown'}).waitFor()
 assert.match(await guidance.getByRole('timer',{name:'Activity countdown'}).innerText(),/^[45]:\d{2}$/)
 await st.reload()
 await st.getByLabel('Private teaching guidance').getByRole('timer',{name:'Activity countdown'}).waitFor()
 await st.getByLabel('Private teaching guidance').getByRole('button',{name:'Stop timer',exact:true}).click()
 await st.getByLabel('Private teaching guidance').getByRole('button',{name:'Start activity timer · 5 min',exact:true}).waitFor()
 const afterTimer=await fixture.rpc(fixture.teacher,'get',standaloneRoomId,null,{},null)
 assert.equal(afterTimer.prompt.id,sharedStandalone.prompt.id,'Private activity timer never publishes or advances')
 // A standalone model must not become the prepared lesson's resume target,
 // even though both the model and this prepared deck are encoded as 1/1.
 await st.getByRole('navigation',{name:'Classroom tool rail'}).getByRole('button',{name:'Tools',exact:true}).click()
 await st.getByRole('searchbox',{name:'Search tools'}).fill('counters')
 await st.getByRole('slider',{name:'Group A',exact:true}).press('ArrowRight')
 await button(st,'Present to class').click()
 await st.getByText('4 + 5 = 9 counters',{exact:true}).first().waitFor()
 await st.getByRole('button',{name:'Return to slide 1',exact:true}).waitFor()
 await st.reload()
 await st.getByRole('button',{name:'Return to slide 1',exact:true}).click()
 await st.getByLabel('Private teaching guidance').getByText('Slide 1 of 1 · 5 min planned',{exact:true}).waitFor()
 const restoredStandalone=await fixture.rpc(fixture.teacher,'get',standaloneRoomId,null,{},null)
 assert.equal(restoredStandalone.prompt.body,sharedStandalone.prompt.body,'Return restores the exact previously shared prepared page, not the temporary model')
 // Preview a different draft without changing the canonical learner prompt.
 const teachingModes=st.getByRole('group',{name:'Teaching workspace'})
 await teachingModes.getByRole('button',{name:'Prepare',exact:true}).click()
 await st.getByRole('button',{name:'Add slide',exact:true}).click()
 await st.getByRole('group',{name:'Slide editing tools'}).getByRole('button',{name:'Content',exact:true}).click()
 await st.getByLabel('Title',{exact:true}).fill('Private preview fixture')
 await st.getByLabel('Content',{exact:true}).fill('Preview first, then share explicitly.')
 await teachingModes.getByRole('button',{name:'Teach',exact:true}).click()
 const previewBefore=await fixture.rpc(fixture.teacher,'get',standaloneRoomId,null,{},null)
 await button(st,'Preview slides').click()
 const production=st.getByLabel('Live Production Studio',{exact:true})
 await production.waitFor()
 await production.getByRole('button',{name:'Select previous slide',exact:true}).click()
 await production.getByRole('button',{name:'Select next slide',exact:true}).click()
 await production.getByText('Private · 2/2',{exact:true}).waitFor()
 const previewDuring=await fixture.rpc(fixture.teacher,'get',standaloneRoomId,null,{},null)
 assert.equal(previewDuring.prompt.id,previewBefore.prompt.id,'Selecting a private preview never publishes')
 assert.equal(previewDuring.history.length,previewBefore.history.length)
 await production.getByRole('button',{name:'Standard classroom',exact:true}).click()
 const previewClosed=await fixture.rpc(fixture.teacher,'get',standaloneRoomId,null,{},null)
 assert.equal(previewClosed.prompt.id,previewBefore.prompt.id,'Closing preview leaves learner content unchanged')
 await button(st,'Preview slides').click()
 await production.getByRole('button',{name:'Show selected slide',exact:true}).click()
 await production.getByRole('region',{name:'Shared program monitor'}).getByText('Private preview fixture',{exact:true}).waitFor()
 const previewPublished=await fixture.rpc(fixture.teacher,'get',standaloneRoomId,null,{},null)
 assert.notEqual(previewPublished.prompt.id,previewBefore.prompt.id,'Explicit presentation publishes a new prompt')
 assert.match(previewPublished.prompt.body,/Private preview fixture/)
 await production.getByRole('button',{name:'Standard classroom',exact:true}).click()



 const endedReviewId=new URL(st.url()).searchParams.get('resumeRoom')
 assert.ok(endedReviewId,'Standalone lesson keeps its canonical room id')
 await fixture.db.query("update vibe_live.sessions set created_at=now()-interval '20 seconds' where id=$1",[endedReviewId])
 await button(st,'End class').click()
 await st.getByRole('dialog',{name:'End class?'}).getByRole('button',{name:'End class',exact:true}).click()
 const review=st.getByRole('main',{name:'Completed lesson review'})
 await review.waitFor()
 await review.getByRole('heading',{name:'Prepared fractions',exact:true}).waitFor()
 assert.equal(await review.getByLabel('Lesson items',{exact:true}).count(),0,'Overview must not open a material preview automatically')
 await review.getByRole('button',{name:'Review teaching materials'}).click()
 await review.getByRole('region',{name:'Presented teaching materials'}).waitFor()
 await review.getByLabel('Lesson items',{exact:true}).getByRole('button').first().waitFor()
 await review.getByRole('button',{name:'Learner work',exact:true}).click()
 await review.getByText('No quizzes, polls or exercises were presented in this lesson.').waitFor()
 await review.getByRole('button',{name:'Follow-up',exact:true}).click()
 await review.getByRole('button',{name:'Assign presentations',exact:true}).waitFor()
 await review.getByRole('button',{name:'Overview',exact:true}).click()
 await st.setViewportSize({width:360,height:780});await noPageOverflow(st)
 await review.getByRole('button',{name:'Back to teaching',exact:true}).click()
 await st.getByRole('heading',{name:'Online teaching',exact:true}).waitFor()
 assert.equal(new URL(st.url()).searchParams.has('resumeRoom'),false,'Leaving review clears the ended room URL')
 await standalone.context.close()
 // A real booked session uses the very same Live Studio and student renderer.
 const bookingId=fixture.id(110)
 await fixture.db.query("update vibe_live.sessions set created_at=now()-interval '30 seconds' where teacher_id=$1",[fixture.teacher])
 await fixture.db.query("insert into public.vibetutor_lessons(id,invitation_id,tutor_id,student_id,title,starts_at,ends_at) values($1,$2,$3,$4,'Scheduled fractions',now()+interval '2 minutes',now()+interval '42 minutes')",[bookingId,fixture.id(40),fixture.teacher,fixture.id(30)])
 const bookedTeacher=await open('teacher',1024,768,'?booking='+bookingId),bt=bookedTeacher.page
 await bt.getByRole('heading',{name:'Scheduled fractions',exact:true}).waitFor()
 const bookedLearner=await open('learner',360,780,'?booking='+bookingId),bl=bookedLearner.page
 await bl.getByText('Waiting for your teacher to start the lesson.').waitFor()
 await bt.bringToFront()
 await button(bt,'Prepare lesson').click()
 await bt.getByRole('heading',{name:'My presentations'}).waitFor()
 await bt.getByRole('button',{name:/Prepared fractions/}).first().click()
 await button(bt,'Prepare for Live').click()
 await bt.getByText(/Prepared: Prepared fractions/).waitFor()
 assert.equal(await dialog(bt).count(),0,'Preparation must not create a room')
 await button(bt,'Start booked lesson').click()
 await dialog(bt).waitFor()
 await button(bt,'Present slide').click()
 const bookedRoomId=new URL(bt.url()).searchParams.get('resumeRoom')
 assert.ok(bookedRoomId)
 await bl.bringToFront()
 await button(bl,'Refresh lesson').click()
 await button(bl,'Join lesson').click()
 await dialog(bl).waitFor()
 assert.equal(new URL(bl.url()).searchParams.get('resumeRoom'),bookedRoomId)
 await bl.getByLabel('Shared lesson',{exact:true}).getByText('Equivalent fractions',{exact:true}).first().waitFor()
 const bookedOutsider=await open('learner-b',360,780,'?booking='+bookingId)
 await bookedOutsider.page.getByRole('alert').waitFor()
 assert.equal(await button(bookedOutsider.page,'Join lesson').count(),0)
 await bookedOutsider.context.close()
 await bt.bringToFront()
 await button(bt,'End class').click()
 await bt.getByRole('dialog',{name:'End class?'}).getByRole('button',{name:'End class',exact:true}).click()
 await bt.getByRole('main',{name:'Completed lesson review'}).waitFor()
 await bl.bringToFront()
 await bl.getByText('This session has ended.').waitFor()
 await bookedTeacher.context.close();await bookedLearner.context.close()

 const parts=await open('teacher',980,780,'?canvasParts=1')
 const partsPage=parts.page
 await partsPage.evaluate(()=>sessionStorage.setItem('vibeschool.canvas.tools.First tool palette',JSON.stringify({side:'left',position:null})))
 await partsPage.reload()
 const firstTools=button(partsPage,'First tool palette'),secondTools=button(partsPage,'Second tool palette')
 await firstTools.click()
 await secondTools.click()
 const firstHandle=button(partsPage,'Drag First tool palette or move with arrow keys')
 await firstHandle.press('Escape')
 assert.equal(await secondTools.getAttribute('aria-expanded'),'false','Escape dismisses the top popup even when another popup has focus')
 assert.equal(await firstTools.getAttribute('aria-expanded'),'true')
 assert.equal(await secondTools.evaluate(element=>document.activeElement===element),true)
 await firstHandle.press('ArrowDown')
 const preferred=await firstHandle.boundingBox()
 await partsPage.reload()
 await firstTools.click()
 assert.deepEqual(await firstHandle.boundingBox(),preferred,'The preferred position survives remounting in the same tab')
 await button(partsPage,'Select').click()
 const privateCanvas=partsPage.getByRole('img',{name:'Editable drawing board'})
 await privateCanvas.locator('[data-object="photo"]').click()
 const privateCopy=await privateCanvas.evaluate(canvas=>{
  canvas.focus()
  const clipboardData=new DataTransfer()
  canvas.dispatchEvent(new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData}))
  return [...clipboardData.types].map(type=>[type,clipboardData.getData(type)])
 })
 assert.deepEqual(privateCopy.map(([type])=>type),['application/x-vibeschool-canvas-local'],'Photo copy must not place its asset reference on the system clipboard')
 async function pastePrivate(entries){
  await privateCanvas.evaluate((canvas,entries)=>{
   const clipboardData=new DataTransfer()
   for(const [type,value] of entries)clipboardData.setData(type,value)
   canvas.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}))
  },entries)
 }
 await pastePrivate([[privateCopy[0][0],'wrong-token']])
 assert.equal(await privateCanvas.locator('[data-object]').count(),1,'Unknown photo tokens are ignored')
 await pastePrivate(privateCopy)
 assert.equal(await privateCanvas.locator('[data-object]').count(),2,'A valid photo token copies within the original canvas')
 await partsPage.reload()
 await button(partsPage,'Select').click()
 await pastePrivate(privateCopy)
 assert.equal(await privateCanvas.locator('[data-object]').count(),1,'A photo token expires when its editor is replaced')
 await parts.context.close()
 const transfer=await open('teacher',980,900,'?photoTransfer=1')
 const source=transfer.page.getByRole('region',{name:'Slide',exact:true})
 const destination=transfer.page.getByRole('region',{name:'Whiteboard',exact:true})
 await button(source,'Select').click()
 await button(destination,'Select').click()
 async function transferPhoto(from,to){
  const sourceBoard=from.getByRole('img',{name:'Editable drawing board'})
  await sourceBoard.locator('[data-object]').first().click()
  const data=await sourceBoard.evaluate(canvas=>{
   const clipboardData=new DataTransfer()
   canvas.dispatchEvent(new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData}))
   return clipboardData.getData('application/x-vibeschool-canvas-local')
  })
  assert.ok(data)
  await to.getByRole('img',{name:'Editable drawing board'}).evaluate((canvas,data)=>{
   const clipboardData=new DataTransfer()
   clipboardData.setData('application/x-vibeschool-canvas-local',data)
   canvas.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}))
  },data)
 }
 await transfer.page.evaluate(()=>{globalThis.__denyPhotoTransfer=true})
 await transferPhoto(source,destination)
 await see(destination,'One or more photos are unavailable in this classroom.')
 assert.equal(await destination.locator('[data-object]').count(),0)
 await transfer.page.evaluate(()=>{globalThis.__denyPhotoTransfer=false})
 await transfer.page.evaluate(()=>{globalThis.__holdPhotoTransfer=true})
 await transferPhoto(source,destination)
 await transfer.page.waitForFunction(()=>typeof globalThis.__resumePhotoTransfer==='function')
 await button(destination,'Pen').click()
 await transfer.page.evaluate(async()=>{
  globalThis.__holdPhotoTransfer=false
  globalThis.__resumePhotoTransfer()
  await new Promise(requestAnimationFrame)
 })
 assert.equal(await destination.locator('[data-object]').count(),0,'Authorization completion does not paste into Pen mode')
 await button(destination,'Select').click()
 await transferPhoto(source,destination)
 await destination.locator('[data-object]').waitFor()
 assert.notEqual(await destination.locator('[data-object]').getAttribute('data-object'),'source-photo')
 await transferPhoto(destination,source)
 await source.locator('[data-object]').nth(1).waitFor()
 assert.equal(await source.locator('[data-object="source-photo"]').count(),1)
 await transfer.context.close()

 // Preserve every legacy fixture assertion above. A separate disposable SQL
 // database uses the same canonical predecessor sequence as the core test.
 // No mock metrics, new RPC, production database, or relaxed authorization.
 for(const context of contexts)await context.close()
 await queue
 const legacyFixture=fixture
 const migrated=await createLiveFixture({learning:true,publicStudio:true})
 try{
  fixture=migrated
  const {db,id,parent,otherTeacher,cpa}=migrated
  // Browser transports already serialize JWT/role changes on the single SQL
  // connection. Direct fixture reads must join the same queue or an overlapping
  // read may observe another identity and wrongly report access loss.
  const rpc=(...args)=>{const job=queue.then(()=>migrated.rpc(...args));queue=job.then(()=>undefined,()=>undefined);return job}
  const viber=id(99),denied=id(98),minor=id(97),viberPerson=id(199),deniedPerson=id(198),minorPerson=id(197),hostPerson=id(196),otherPerson=id(195)
  const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
  await db.exec("alter table storage.buckets add primary key(id); alter table storage.objects add column metadata jsonb; alter table storage.objects enable row level security;")
  for(const name of ['20261121073938_live_private_session_assets.sql','20261125000100_live_slide_study.sql'])await db.exec(migration(name))
  await db.query("insert into profiles(id,account_status,role,date_of_birth) values ($1,'active',null,date '1980-01-01'),($2,'active',null,date '1980-01-01'),($3,'active',null,date '2018-01-01')",[viber,denied,minor])
  await db.query("update profiles set date_of_birth=date '1980-01-01' where id in ($1,$2,$3)",[parent,otherTeacher,cpa])
  await db.query("update independent_learner_identities set age_band='adult' where user_id=$1",[cpa])
  for(const name of ['20261130140000_live_presentation_cue.sql','20261130140100_live_presentation_cue_blank.sql'])await db.exec(migration(name))
  await installUniversalViberFixture(db,[{account:viber,identity:viberPerson},{account:denied,identity:deniedPerson},{account:minor,identity:minorPerson,verified:false},{account:parent,identity:hostPerson},{account:otherTeacher,identity:otherPerson}],parent)
  // Shared identity/chat setup already installs the four earlier predecessors.
  // Install only the missing board validation and update command, in dependency order.
  for(const name of ['20261129213000_live_canvas_whiteboard_objects.sql','20261130110000_live_classroom_board_update.sql'])await db.exec(migration(name))
  const globalSql=migration('20261104150000_global_public_choice_profiles.sql')
  const start=globalSql.indexOf('create table if not exists public.global_public_profiles'),end=globalSql.indexOf('create table if not exists public.global_profile_follows',start)
  assert.ok(start>=0&&end>start);await db.exec(globalSql.slice(start,end))
  await db.exec("create view public.vibetutor_online_public_tutors as select profile_id,display_name from public.vibetutor_tutors where status='published'")
  const schedule=migration('20261202072856_online_scheduling_appointments.sql')
  const eventStart=schedule.indexOf('create table if not exists vibe_live.online_class_events'),eventEnd=schedule.indexOf('-- Candidate: private appointment agreement',eventStart)
  assert.ok(eventStart>=0&&eventEnd>eventStart);await db.exec(schedule.slice(eventStart,eventEnd))
  await db.exec(migration('20261203130814_v3_classroom_discovery_visibility.sql'))
  for(const name of ['20261202193200_vibeclass_session_archive.sql','20261202195000_vibeclass_archive_attendance_delivery.sql','20261203133700_vibeclass_archive_person_followup.sql'])await db.exec(migration(name))
  // The shared fixture installs the identity table but not its self-read RLS section.
  const identity=migration('20261123090000_unified_identity_foundation.sql')
  const policy=identity.match(/create policy vs_identity_self_read on public\.vs_identities[\s\S]*?;/i)?.[0]
  assert.ok(policy)
  await db.exec('alter table public.vs_identities enable row level security; revoke all on public.vs_identities from anon,authenticated; grant select on public.vs_identities to authenticated;'+policy)
  await db.query("update public.vs_identities set username='host_actual',display_name='Host Display' where id=$1",[hostPerson])
  await db.query("update public.vs_identities set username='viber_actual',display_name='Viber Display' where id=$1",[viberPerson])
  await db.query("update public.vs_identities set username=null,display_name='Unclaimed Display' where id=$1",[deniedPerson])
  // Apply the actual reserved migration; never patch the fixture view inline.
  await db.exec(migration('20261205070500_v3_classroom_canonical_username_projection.sql'))
  await db.exec(migration('20261207155000_v3_classroom_session_metrics.sql'))
  // Production continuity authorizes rediscovery of admitted unlisted rooms.
  await db.exec(migration('20261203172500_v3_classroom_continuity.sql'))

  const boardCommand=await db.query("select pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure) as source")
  assert.match(boardCommand.rows[0].source,/elsif p_action='board_update' then/,'Migrated browser fixture must execute the actual canonical board update')
  const hosted=await rpc(parent,'start',null,null,{host:true,mode:'open',title:'Native metrics classroom'},null)
  const roomId=hosted.id
  assert.equal(hosted.sessionMetrics.registeredParticipantCount,0)
  assert.ok(hosted.sessionMetrics.teachingStartedAt)
  const first='VSLIDE1:'+JSON.stringify({title:'Metrics slide one',body:'Actual migrated classroom',diagram:'none',theme:'paper',layout:'wide',font:'normal',number:1,total:2})
  await rpc(parent,'publish',roomId,hosted.version,{host:true,kind:'teach',body:first},null)
  const entered=await open('metrics-viber',1440,900)
  const v=entered.page
  await v.goto(origin+'/vibeclass/join?room='+roomId+'&resumeRoom='+roomId)
  const evidenceStart=nativeHttpEvidence.length
  const actualResponses=()=>nativeHttpEvidence.slice(evidenceStart).filter(x=>x.viewer==='metrics-viber'&&x.request.roomId===roomId)
  const assertPrivateMetrics=()=>{
   const observed=actualResponses().filter(x=>x.status===200&&x.body.data?.sessionMetrics).map(x=>x.body.data)
   assert.ok(observed.length>0,'Actual browser HTTP responses must include metrics')
   for(const row of observed){assert.equal('participants' in row,false);assert.deepEqual(Object.keys(row.sessionMetrics).sort(),['elapsedSeconds','endedAt','registeredParticipantCount','sampledAt','teachingStartedAt'])}
  }
  const joined=v.locator('#product[data-v3-session-role="viber"]')
  const count=joined.locator('[aria-label="Registered Vibers"]')
  const timer=joined.locator('[aria-label="Elapsed teaching time"]')
  const expectCount=async(n)=>{await v.waitForFunction(n=>document.querySelector('[aria-label="Registered Vibers"]')?.textContent?.trim()===n+' registered',n);assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).sessionMetrics.registeredParticipantCount,n)}
  const seconds=async()=>{const t=(await timer.innerText()).trim();assert.match(t,/^\d{2,}:\d{2}:\d{2}$/);return t.split(':').reduce((sum,x)=>sum*60+Number(x),0)}
  try{
   await v.locator('[data-v3-action="request-admission"]').click()
   await v.getByText('Waiting for teacher approval. You will enter automatically when admitted.',{exact:true}).waitFor()
   assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).sessionMetrics.registeredParticipantCount,0)
   await rpc(parent,'wait_decide',roomId,null,{host:true,studentId:viberPerson,admit:true},null)
   await joined.waitFor()
   await expectCount(1)
   const participantControl=joined.getByRole('navigation',{name:'Learner tools'}).getByRole('button',{name:'Participants (1)',exact:true})
   await participantControl.click()
   const participantPanel=joined.getByRole('region',{name:'Classroom participants'})
   await participantPanel.getByText('1 registered participants',{exact:true}).waitFor()
   await participantPanel.getByRole('button',{name:'Close participants'}).click()
   await participantPanel.waitFor({state:'hidden'})
   await v.waitForFunction(()=>{const t=document.querySelector('[aria-label="Elapsed teaching time"]')?.textContent?.trim();return /^\d{2,}:\d{2}:\d{2}$/.test(t||'')&&t!=='00:00:00'})
   const actual=await rpc(viber,'get',roomId,null,{host:false},null)
   assert.ok(actual.sessionMetrics.elapsedSeconds>0)
   assert.ok(Math.abs(await seconds()-actual.sessionMetrics.elapsedSeconds)<=3,'Displayed elapsed must track actual server sample')
   assert.equal(await joined.getAttribute('data-v3-reference-layout'),'true')
   assert.equal(await joined.getByRole('navigation',{name:'Canvas tools'}).count(),1)
   // The approved original Studio has a distinct #nav presentation-mode row.
   // Preserve the one-mount assertion both globally and in that exact slot.
   assert.equal(await joined.getByRole('group',{name:'Presentation mode'}).count(),1)
   assert.equal(await joined.locator('#app>#nav[data-classroom-part="context"]').getByRole('group',{name:'Presentation mode'}).count(),1)
   assert.equal(await joined.locator('.p-header').getByRole('group',{name:'Presentation mode'}).count(),0,'Do not duplicate the original Studio mode row')
   assert.equal(await joined.locator('.p-learner-bar').getByRole('button',{name:'Leave classroom'}).count(),1)
   const soleRail=joined.getByRole('navigation',{name:'Lesson progress'})
   const soleModes=joined.getByRole('group',{name:'Presentation mode'})
   // Diagnose the actual single-slide transition, rather than treating an
   // immediate Playwright read as proof that React never handled a click.
   // Keep the original final assertions and check persistence across live SQL.
   const modeTrace=await soleModes.evaluateHandle(group=>{
    const root=group.closest('#product')
    const describe=n=>n instanceof Element?{tag:n.tagName,id:n.id,label:n.getAttribute('aria-label'),text:n.closest('button')?.textContent?.trim(),cls:String(n.className).slice(0,120)}:null
    const geometry=b=>{const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return {rect:r.toJSON(),hit:!!hit&&b.contains(hit),top:describe(hit),stack:document.elementsFromPoint(x,y).slice(0,5).map(describe)}}
    const read=()=>({time:performance.now(),room:root?.getAttribute('data-v3-room-id'),connected:group.isConnected,focus:describe(document.activeElement),visibility:document.visibilityState,hasFocus:document.hasFocus(),nav:group.parentElement?.getBoundingClientRect().toJSON(),tracks:getComputedStyle(group.parentElement).gridTemplateColumns,group:geometry(group),modes:[...group.querySelectorAll('button')].map(b=>({text:b.textContent,pressed:b.getAttribute('aria-pressed'),disabled:b.disabled,...geometry(b)}))})
    const events=[{kind:'before',...read()}]
    const record=e=>{events.push({kind:e.type,target:describe(e.target),trusted:e.isTrusted,point:[e.clientX,e.clientY],path:e.composedPath().slice(0,6).map(describe),...read()});if(e.type==='click'){queueMicrotask(()=>events.push({kind:'microtask',...read()}));requestAnimationFrame(()=>events.push({kind:'frame',...read()}))}}
    const types=['pointerdown','mousedown','pointerup','mouseup','click','focusin']
    const observer=new MutationObserver(()=>events.push({kind:'mutation',...read()}))
    observer.observe(group,{subtree:true,attributes:true,attributeFilter:['aria-pressed','disabled'],childList:true})
    for(const type of types)document.addEventListener(type,record,true)
    return {events,read,stop:()=>{observer.disconnect();for(const type of types)document.removeEventListener(type,record,true)}}
   })
   try{
    const explore=soleModes.getByRole('button',{name:'Explore Independently',exact:true})
    const before=await modeTrace.evaluate(t=>t.read())
    console.log('SINGLE SLIDE MODE GEOMETRY '+JSON.stringify(before))
    assert.ok(before.modes.every(b=>b.hit&&b.rect.width>0&&b.rect.height>0),'All three presentation-mode centers must be reachable even when Return to Live is disabled '+JSON.stringify(before))
    assert.ok(before.modes.every(b=>b.rect.left>=before.group.rect.left-1&&b.rect.right<=before.group.rect.right+1),'Mode buttons must remain in their allocated region '+JSON.stringify(before))
    await explore.click()
    console.log('SINGLE SLIDE MODE IMMEDIATE '+JSON.stringify(await modeTrace.evaluate(t=>({events:t.events,state:t.read()}))))
    await soleModes.locator('button[aria-pressed="true"]').filter({hasText:'Explore Independently'}).waitFor({state:'visible',timeout:2000})
    assert.equal(await explore.getAttribute('aria-pressed'),'true')
    assert.equal(await soleModes.getByRole('button',{name:'Return to Live',exact:true}).isEnabled(),true,'Return to Live must be enabled even while exploring the only slide')
    await v.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/classroom'&&res.request().method()==='POST'&&res.request().postDataJSON()?.roomId===roomId&&res.request().postDataJSON()?.action==='get'&&res.request().postDataJSON()?.observePresence===true&&res.ok(),{timeout:15000})
    await v.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    assert.equal(await explore.getAttribute('aria-pressed'),'true','Independent exploration must survive an authorized same-room presence refresh')
    await soleModes.getByRole('button',{name:'Return to Live',exact:true}).click()
    await soleModes.locator('button[aria-pressed="true"]').filter({hasText:'Follow Live'}).waitFor({state:'visible',timeout:2000})
    assert.equal(await soleModes.getByRole('button',{name:'Follow Live',exact:true}).getAttribute('aria-pressed'),'true')
   }finally{
    console.log('SINGLE SLIDE MODE TRACE '+JSON.stringify(await modeTrace.evaluate(t=>({events:t.events,state:t.read()}))))
    await modeTrace.evaluate(t=>t.stop());await modeTrace.dispose()
   }
   // An actual authorized, unexpired cue must follow the live program only.
   // Use the migrated SQL command and the normal browser GET, not a synthetic DOM cue.
   const cuePrompt=actual.prompt.id
   const cueOverlay=joined.locator('[data-live-cue]')
   const waitCue=mode=>v.waitForResponse(async response=>{
    const request=response.request()
    if(new URL(response.url()).pathname!=='/api/onlineteacherv3/classroom'||request.method()!=='POST'||!response.ok())return false
    const payload=request.postDataJSON()
    if(payload?.roomId!==roomId||payload?.action!=='get')return false
    const snapshot=(await response.json()).data
    if(snapshot?.roomId!==roomId||snapshot?.role!=='viber'||snapshot?.prompt?.id!==cuePrompt)return false
    const cue=snapshot.presentationCue
    return mode===null?cue===null:cue?.promptId===cuePrompt&&cue.mode===mode&&cue.remainingMs>0
   },{timeout:15000})
   let cueMode='pointer',cueBusy=false,cueFailure=null,cueRequest=Promise.resolve()
   const sendCue=()=>{
    if(cueBusy||cueFailure)return
    cueBusy=true
    cueRequest=rpc(parent,'presentation_cue',roomId,null,{host:true,promptId:cuePrompt,mode:cueMode,x:500,y:500},null)
     .then(ack=>{assert.ok(ack?.ok===true||ack?.ignored===true,'Canonical cue command must acknowledge or rate-limit')})
     .catch(error=>{cueFailure=error}).finally(()=>{cueBusy=false})
   }
   const settleCue=()=>v.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
   const initialCue=waitCue('pointer')
   const cueTimer=setInterval(sendCue,550)
   try{
    sendCue()
    await initialCue
    await joined.locator('[data-live-cue="pointer"]').waitFor({state:'visible',timeout:15000})
    await soleModes.getByRole('button',{name:'Explore Independently',exact:true}).click()
    await soleModes.locator('button[aria-pressed="true"]').filter({hasText:'Explore Independently'}).waitFor({state:'visible'})
    cueMode='spotlight'
    await waitCue('spotlight')
    await settleCue()
    assert.equal(await cueOverlay.count(),0,'A fresh same-prompt teacher spotlight must not enter native Explore')
    assert.equal(await joined.getByRole('region',{name:'Shared lesson',exact:true}).getByText('Metrics slide one',{exact:true}).isVisible(),true,'Explore retains the same authored slide')
    await soleModes.getByRole('button',{name:'Return to Live',exact:true}).click()
    await waitCue('spotlight')
    await joined.locator('[data-live-cue="spotlight"]').waitFor({state:'visible',timeout:15000})
    await soleModes.getByRole('button',{name:'Explore Independently',exact:true}).click()
    await soleModes.locator('button[aria-pressed="true"]').filter({hasText:'Explore Independently'}).waitFor({state:'visible'})
    assert.equal(await cueOverlay.count(),0,'Entering Explore hides the current valid cue')
    clearInterval(cueTimer)
    await cueRequest
    if(cueFailure)throw cueFailure
    // Observe server expiry while exploring; Return must not resurrect an expired cue.
    await waitCue(null)
    await soleModes.getByRole('button',{name:'Return to Live',exact:true}).click()
    await soleModes.locator('button[aria-pressed="true"]').filter({hasText:'Follow Live'}).waitFor({state:'visible'})
    await waitCue(null)
    await settleCue()
    assert.equal(await cueOverlay.count(),0,'Expired cue stays absent on Return to Live')
   }finally{
    clearInterval(cueTimer)
    await cueRequest
    await rpc(parent,'presentation_cue',roomId,null,{host:true,promptId:cuePrompt,mode:'none',x:0,y:0},null)
    console.log('CUE ISOLATION RESPONSES '+JSON.stringify(actualResponses().filter(x=>x.request.action==='get').slice(-8).map(x=>({status:x.status,roomId:x.body.data?.roomId,role:x.body.data?.role,promptId:x.body.data?.prompt?.id,cue:x.body.data?.presentationCue}))))
    if(cueFailure)throw cueFailure
   }
   const current=await rpc(parent,'get',roomId,null,{host:true},null)
   const second='VSLIDE1:'+JSON.stringify({title:'Metrics slide two',body:'Authoritative classroom clock and registered Vibers',diagram:'none',theme:'paper',layout:'portrait',font:'normal',number:2,total:2})
   await rpc(parent,'publish',roomId,current.version,{host:true,kind:'teach',body:second},null)
   const shared=joined.getByRole('region',{name:'Shared lesson',exact:true})
   await shared.getByText('Metrics slide two',{exact:true}).waitFor()
   const duplicate=id(903)
   await rpc(viber,'join',roomId,null,{host:false,presenceDeviceId:duplicate},null)
   await expectCount(1)
   await rpc(viber,'leave',roomId,null,{host:false,presenceDeviceId:duplicate},null)
   await expectCount(1)
   await rpc(denied,'wait_request',roomId,null,{host:false},null)
   await expectCount(1)
   // The actual host panel is mounted against the same disposable SQL and
   // production Studio/native adapters; only account transport is fixture-bound.
   const heatmapUrl='?native=1&hostHeatmap=1&room='+roomId
   const hostAdmission=await open('metrics-host',1440,900,heatmapUrl)
   try{
    const host=hostAdmission.page
    await see(host,'Class heatmap')
    await host.getByRole('button',{name:/^Vibers/}).click()
    await host.getByRole('button',{name:/^Waiting/}).click()
    const decision=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/classroom'&&res.request().postDataJSON()?.action==='wait_decide')
    await host.getByRole('button',{name:'Admit',exact:true}).click()
    const response=await decision
    assert.equal(response.status(),200)
    assert.deepEqual((await response.json()).data,{roomId,decided:true})
    await see(host,'Admission approved. Waiting for Viber to join.')
   }finally{await hostAdmission.context.close();await queue}
   assert.equal((await rpc(denied,'wait_status',roomId,null,{host:false},null)).status,'admitted')
   await expectCount(1)
   const lateDevice=id(904)
   await rpc(denied,'join',roomId,null,{host:false,presenceDeviceId:lateDevice},null)
   await expectCount(2)
   await rpc(denied,'leave',roomId,null,{host:false,presenceDeviceId:lateDevice},null)
   await expectCount(1)
   await rpc(denied,'join',roomId,null,{host:false,presenceDeviceId:lateDevice},null)
   await expectCount(2)
   await v.reload();await joined.waitFor();await expectCount(2)
   await shared.getByText('Metrics slide two',{exact:true}).waitFor()
   assertPrivateMetrics()
   const rail=joined.getByRole('navigation',{name:'Lesson progress'})
   const modes=joined.getByRole('group',{name:'Presentation mode'})
   const directory='/tmp/live-test/v3-populated-screenshots';mkdirSync(directory,{recursive:true})
   for(const [width,height] of [[1440,900],[1366,768],[1366,641],[390,844],[844,390]]){
    await v.setViewportSize({width,height})
    const leave=joined.getByRole('button',{name:'Leave classroom',exact:true})
    const fit=await leave.evaluate(button=>{const text=button.querySelector('span'),r=button.getBoundingClientRect(),t=text.getBoundingClientRect(),header=button.closest('.p-learner-bar').getBoundingClientRect(),range=document.createRange();range.selectNodeContents(text);const ink=range.getBoundingClientRect();return {ok:ink.left>=r.left-1&&ink.right<=r.right+1&&ink.top>=r.top-1&&ink.bottom<=r.bottom+1&&r.left>=header.left-1&&r.right<=Math.min(innerWidth,header.right)+1&&t.width>=ink.width-1&&text.scrollWidth<=text.clientWidth+1,button:r.toJSON(),label:ink.toJSON(),header:header.toJSON()}})
    assert.ok(fit.ok,'Leave Class label must fit actual reference dock: '+JSON.stringify(fit))
    await modes.getByRole('button',{name:'Explore Independently',exact:true}).click()
    assert.equal(await modes.getByRole('button',{name:'Explore Independently',exact:true}).getAttribute('aria-pressed'),'true')
    // Reload at desktop restores the existing default chat panel. In the
    // adaptive compact layout it owns the interactive panel region, so the
    // slide drawer is deliberately inaccessible until chat is dismissed.
    // Inspect the real mounted state, then use the public close/Slides actions;
    // never force a click or read a hidden thumbnail to bypass the UI.
    const communication=joined.getByRole('complementary',{name:'Classroom communication panel',exact:true})
    // Wait for the media-query subscription to settle; do not wait away
    // a missing native inert binding. Its state is asserted independently.
    await v.waitForFunction(({width,height})=>document.querySelector('#product[data-v3-session-role="viber"]')?.getAttribute('data-adaptive-compact')===String(width<=900||height<=540),{width,height},{timeout:2000})
    const navigationState=await joined.evaluate(el=>{
     const workspace=el.querySelector('[data-classroom-part="workspace"]')
     const rail=workspace?.querySelector('[data-classroom-part="rail"]')
     const nav=rail?.querySelector('nav')
     return {compact:el.getAttribute('data-adaptive-compact'),communication:workspace?.getAttribute('data-communication-open'),railMounted:!!rail,navMounted:!!nav,inert:rail?.inert??null,inertAttribute:rail?.hasAttribute('inert')??null,visibility:rail?getComputedStyle(rail).visibility:null,expanded:nav?.getAttribute('data-expanded')}
    })
    console.log('Migrated metrics navigation before selection '+width+'x'+height+' '+JSON.stringify(navigationState))
    assert.ok(navigationState.railMounted&&navigationState.navMounted,'Real lesson navigation must stay mounted after reload and Explore Independently')
    if(width<=900||height<=540){
     if(await communication.isVisible()){
      assert.equal(navigationState.inert,true,'Open compact communication owns the interactive panel region')
      assert.equal(navigationState.inertAttribute,true,'Native inert attribute must be present under React 18')
      assert.equal(navigationState.visibility,'hidden','Responsive CSS and native interaction state agree')
      assert.equal(await rail.count(),0,'Inert slide drawer must not be exposed as an interactive navigation landmark')
      await communication.getByRole('button',{name:'Collapse communication panel',exact:true}).click()
      await communication.waitFor({state:'detached'})
      const restored=await joined.locator('[data-classroom-part="rail"]').evaluate(el=>({inert:el.inert,attribute:el.hasAttribute('inert'),visibility:getComputedStyle(el).visibility}))
      assert.deepEqual(restored,{inert:false,attribute:false,visibility:'visible'},'Dismissing communication restores native interactive navigation')
      console.log('PASS: compact communication dismissed through public control before lesson navigation '+width+'x'+height)
     }
    }else{
     assert.equal(navigationState.inert,false,'Desktop communication must not disable the separate slide rail')
     assert.equal(navigationState.inertAttribute,false,'Desktop rail must not retain compact inert attribute')
    }
    // Original Studio compact rails are closed on resize. Use the actual
    // stage-foot opener before exercising the existing thumbnail assertions.
    if(width<=900||height<=540){
     if(!await rail.isVisible()){
      const opener=joined.getByRole('button',{name:'Open slide rail',exact:true})
      await opener.click()
      await rail.waitFor({state:'visible'})
      assert.equal(await joined.getByRole('button',{name:'Close slide rail',exact:true}).getAttribute('aria-expanded'),'true')
     }
    }
    await rail.waitFor({state:'visible'})
    const toggle=rail.getByRole('button',{name:/^Slides(?: · \d+)?$/})
    await toggle.waitFor({state:'visible'})
    if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click()
    assert.equal(await toggle.getAttribute('aria-expanded'),'true','Visible Slides trigger opens actual lesson drawer')
    await rail.getByRole('button',{name:'Lesson page 1',exact:true}).click()
    await shared.getByText('Metrics slide one',{exact:true}).waitFor()
    const wide=shared.locator('[data-layout="wide"][data-mini="false"]')
    assert.equal(await wide.count(),1)
    assert.equal(await wide.evaluate(el=>getComputedStyle(el).aspectRatio),'16 / 9')
    assert.equal(await rail.locator('[data-mini="true"][data-layout="wide"]').count(),1)
    assert.equal(await rail.getByRole('button',{name:'Lesson page 1',exact:true}).getAttribute('aria-current'),'page')
    await rail.getByRole('button',{name:'Return to Live',exact:true}).click()
    await shared.getByText('Metrics slide two',{exact:true}).waitFor()
    const portrait=shared.locator('[data-layout="portrait"][data-mini="false"]')
    assert.equal(await portrait.count(),1)
    assert.equal(await portrait.evaluate(el=>getComputedStyle(el).aspectRatio),'3 / 4')
    const portraitMini=rail.locator('[data-mini="true"][data-layout="portrait"]')
    assert.equal(await portraitMini.count(),1)
    assert.equal(await portraitMini.evaluate(el=>getComputedStyle(el).aspectRatio),'3 / 4')
    assert.equal(await modes.getByRole('button',{name:'Follow Live',exact:true}).getAttribute('aria-pressed'),'true')
    await expectCount(2)
    const bounds=await shared.boundingBox()
    assert.ok(bounds&&bounds.width>=100&&bounds.height>=100&&bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=height+1,'Migrated populated stage must fit viewport')
    await noPageOverflow(v)
    await v.screenshot({path:directory+'/metrics-'+(liveUpdateEnabled?'sync':'standard')+'-'+width+'x'+height+'.png',animations:'disabled'})
    console.log('PASS: actual migrated reload, explore, select, return, thumbnail geometry, privacy and count at '+width+'x'+height)
   }
   // This fixture publishes directly through SQL, not the Teacher editor.
   // Prepare the equivalent private deck explicitly before either host route
   // restores it. Published history is not an editable workspace revision.
   const initialWorkspace=await rpc(parent,'workspace_get',roomId,null,{host:true},null)
   assert.equal(initialWorkspace.revision,0,'Direct SQL publishing does not save private preparation')
   const privateNote='PRIVATE metrics preparation sentinel'
   const privateSlides=[first,second].map((encoded,index)=>{
    const {title,body,diagram,theme,layout,font}=JSON.parse(encoded.slice('VSLIDE1:'.length))
    return {title,body,diagram,theme,layout,font,notes:index===1?privateNote:''}
   })
   const preparedDraft={slides:privateSlides,slideIndex:1,boardPages:[''],board:'',boardPage:0,mode:'teach',body:'',key:'',clock:'0:00',composers:{}}
   const prepared=await rpc(parent,'workspace_save',roomId,null,{host:true,revision:initialWorkspace.revision,draft:preparedDraft},null)
   assert.equal(prepared.revision,initialWorkspace.revision+1)
   const ownerWorkspace=await rpc(parent,'workspace_get',roomId,null,{host:true},null)
   assert.deepEqual(ownerWorkspace.draft,preparedDraft,'Owner gets the acknowledged private draft')
   assert.deepEqual(ownerWorkspace.draft.slides.map(slide=>slide.layout),['wide','portrait'])
   // Both private workspace operations share the canonical teacher-role gate.
   // Require the precise PostgreSQL denial, not a generic rejected promise.
   await assert.rejects(rpc(viber,'workspace_get',roomId,null,{host:false},null),{code:'42501',message:'live_teacher_required'})
   await assert.rejects(rpc(viber,'workspace_save',roomId,null,{host:false,revision:prepared.revision,draft:preparedDraft},null),{code:'42501',message:'live_teacher_required'})
   assert.deepEqual(await rpc(parent,'workspace_get',roomId,null,{host:true},null),ownerWorkspace,'Denied private workspace access cannot change the acknowledged owner revision or draft')
   assert.equal(JSON.stringify(await rpc(viber,'get',roomId,null,{host:false},null)).includes(privateNote),false,'Published Viber state must not expose private notes')
   console.log('Prepared canonical private workspace '+JSON.stringify({revision:ownerWorkspace.revision,layouts:ownerWorkspace.draft.slides.map(slide=>slide.layout)}))
   // Same migrated SQL room, actual host program and registered Viber.
   const hostReference=await open('metrics-host',1440,900)
   try{
    const host=hostReference.page
    await host.goto(origin+'/onlineteacherv3')
    await host.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
    await host.waitForURL('**/onlineteacherv3?resumeRoom='+roomId)
    const originalHost=host.locator('#app[data-v3-studio-live="original"][data-v3-session-role="teacher"]')
    await originalHost.waitFor({state:'visible'})
    assert.equal(await originalHost.getAttribute('data-v3-room-id'),roomId)
    assert.equal(await originalHost.getAttribute('data-v3-account-id'),parent)
    assert.equal(await originalHost.getAttribute('data-v3-classroom-workspace'),'true')
    assert.equal(await host.locator('#product[data-v3-session-role="teacher"]').count(),0,'Public return must not mount the retired native host workspace')
    for(const selector of ['.top','#nav','#work','.rail','.center','#tools','#stage','#programStage','.right','#inspector','#bottom'])assert.equal(await originalHost.locator(selector).count(),1,'Exactly one original Teacher Studio slot '+selector)
    assert.equal(await joined.getAttribute('data-v3-room-id'),roomId,'Both actual session roles use the same SQL room')
    assert.equal(await joined.getAttribute('data-v3-account-id'),viber)
    assert.equal(await originalHost.locator('#slideTitle').count(),1,'Teacher private preparation remains available')
    const restoredWorkspace=await rpc(parent,'workspace_get',roomId,null,{host:true},null)
    assert.deepEqual(restoredWorkspace.draft.slides.map(slide=>slide.layout),['wide','portrait'],'Public return must preserve the prepared private deck')
    assert.equal(restoredWorkspace.draft.slides[1].notes,privateNote,'Public return preserves private notes')
    assert.equal(await originalHost.locator('#thumbs .thumbrow').count(),2,'Original Teacher restores both private thumbnails')
    assert.equal((await joined.innerText()).includes(privateNote),false,'Private notes never render in the Viber classroom')
    assert.equal(await joined.locator('#slideTitle,#slideBody,#saved,#save,#add').count(),0,'Private preparation never mounts for the Viber')
    const programFrame=originalHost.locator('iframe[data-v3-host-program]')
    await programFrame.waitFor({state:'visible'})
    assert.equal(await programFrame.count(),1)
    assert.equal(new URL(await programFrame.getAttribute('src'),origin).pathname,'/vibestudio','Restored host uses the direct official program route')
    const displayed=await rpc(parent,'get',roomId,null,{host:true},null)
    const promptId=displayed.presentedPromptId??displayed.prompt.id
    assert.equal(await programFrame.getAttribute('data-v3-host-program'),promptId)
    const projected=originalHost.frameLocator('iframe[data-v3-host-program]').locator('[data-v3-host-program="'+roomId+'"][data-v3-prompt-id="'+promptId+'"]')
    await projected.getByText('Metrics slide two',{exact:true}).waitFor()
    assert.equal(await projected.locator('input,textarea,[contenteditable=true]').count(),0)
    await originalHost.locator('#liveMic').click()
    const audioPanel=originalHost.locator('#v3InlineAudio')
    await audioPanel.waitFor({state:'visible'})
    const originalAudio=audioPanel.frameLocator('iframe[title="Classroom microphone"]').getByRole('region',{name:'Classroom audio',exact:true})
    await originalAudio.waitFor({state:'visible'})
    assert.equal(await audioPanel.locator('iframe').count(),1)
    assert.equal(await originalAudio.count(),1)
    await audioPanel.getByRole('button',{name:'Hide microphone controls'}).click()
    for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
      await host.setViewportSize({width,height})
      const bounds=await originalHost.locator('#stage').boundingBox()
      const slide=await originalHost.locator('#programStage .programPage').boundingBox()
      assert.ok(bounds&&bounds.width>=100&&bounds.height>=100&&bounds.x>=-1&&bounds.y>=-1&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=height+1,'Original teacher stage fits '+width+'x'+height)
      assert.ok(slide&&slide.width>=44&&slide.height>=44&&Math.abs(slide.width/slide.height-3/4)<.035&&slide.x>=bounds.x-2&&slide.y>=bounds.y-2&&slide.x+slide.width<=bounds.x+bounds.width+2&&slide.y+slide.height<=bounds.y+bounds.height+2,'Original teacher portrait program fits '+width+'x'+height)
      await projected.getByText('Metrics slide two',{exact:true}).waitFor({state:'visible'})
      await noPageOverflow(host)
      await host.screenshot({path:directory+'/original-teacher-'+width+'x'+height+'-'+(liveUpdateEnabled?'sync':'standard')+'.png',animations:'disabled'})
    }
    const originalCount=originalHost.locator('[aria-label="Registered Vibers"]')
    const originalTimer=originalHost.locator('[aria-label="Elapsed teaching time"]')
    await host.waitForFunction(()=>document.querySelector('#app [aria-label="Registered Vibers"]')?.textContent?.trim()==='2 registered')
    assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).sessionMetrics.registeredParticipantCount,2)
    await originalTimer.waitFor({state:'visible'})
    const displayedSeconds=(await originalTimer.innerText()).trim()
    assert.match(displayedSeconds,/^\d{2,}:\d{2}:\d{2}$/)
    const authoritative=await rpc(parent,'get',roomId,null,{host:true},null)
    assert.ok(Math.abs(displayedSeconds.split(':').reduce((sum,n)=>sum*60+Number(n),0)-authoritative.sessionMetrics.elapsedSeconds)<=3,'Original Teacher timer tracks canonical SQL')
    assert.equal(await originalCount.innerText(),'2 registered')
    await host.screenshot({path:directory+'/original-teacher-return-'+(liveUpdateEnabled?'sync':'standard')+'.png',animations:'disabled'})
    console.log('PASS: real public Teacher Return to class restores the original Studio and same admitted Viber room')
    // Preserve the incumbent server-route component regression independently.
    // This direct authorized compatibility route is not the public Return path
    // and must never be counted as acceptance evidence for the original host.
    await host.setViewportSize({width:1440,height:900})
    await host.goto(origin+'/onlineteacherv3/studio?hostRoom='+roomId)
    const hostWorkspace=host.locator('#product[data-v3-session-role="teacher"][data-v3-reference-layout="true"]')
    await hostWorkspace.waitFor()
    assert.equal(await hostWorkspace.getAttribute('data-v3-room-id'),roomId)
    assert.equal(await hostWorkspace.getAttribute('data-v3-account-id'),parent)
    assert.equal(await joined.getAttribute('data-v3-room-id'),roomId)
    const originalViber=joined.locator('#app[data-mode="live"][data-readonly="true"][data-v3-studio-live="original"]')
    await originalViber.waitFor({state:'visible'})
    for(const selector of ['.top','#nav','#work','.rail','.center','#tools','#stage','#programStage','.right','#inspector','#bottom'])assert.equal(await originalViber.locator(selector).count(),1,'Exactly one approved Studio slot '+selector)
    assert.equal(await originalViber.locator('#slide,#slideTitle,#slideBody,#saved,#save,#add,#prepare,#rehearse').count(),0,'Viber does not mount private teacher preparation')
    assert.equal(await originalViber.locator('[contenteditable=true]').count(),0,'No editable shared presentation')
    assert.equal(await originalViber.locator('script').count(),0,'No duplicated Studio runtime')
    assert.equal(await originalViber.getByRole('region',{name:'Classroom audio'}).count(),1)
   assert.ok(neutralRequests.length>0,'Migrated registered Viber requests real neutral contract')
   assert.ok(neutralRequests.every(request=>request.cookie===null&&request.path===neutralPublic),'Neutral chrome requests use public route and never carry identity cookies')
   assert.deepEqual(neutralLegacyRequests,[],'Registered workspace never requests retired redirecting route')
   assert.deepEqual(neutralFullDocumentFetches,[],'No participant fetch of complete authenticated Studio')
   assert.equal(await originalViber.evaluate((el,canary)=>el.outerHTML.includes(canary),neutralCanary),false)

    for(const root of [hostWorkspace,joined]){
     assert.equal(await root.getAttribute('data-canonical-classroom'),'true','Both real session roles mount the shared component')
     assert.equal(await root.getAttribute('data-classroom-kind'),'session')
     assert.equal(await root.locator('.p-header').count(),1)
     assert.equal(await root.locator('.p-learner-layout').count(),1)
     assert.equal(await root.locator('.p-learner-stage[data-v3-canvas]').count(),1)
     assert.equal(await root.locator('.p-learner-bar').count(),1)
     for(const part of ['header','context','workspace','center','tool-controls','toolbar','stage','dock'])assert.equal(await root.locator('[data-classroom-part="'+part+'"]').count(),1,'One canonical '+part)
     const structural=await root.evaluate(el=>{const parts=['header','context','workspace','center','stage','dock'];return {background:getComputedStyle(el).backgroundImage,display:getComputedStyle(el).display,parts:parts.map(name=>{const node=el.querySelector('[data-classroom-part="'+name+'"]');return [name,node.className.split(' ')[0],getComputedStyle(node).display]})}})
     assert.match(structural.background,/^radial-gradient\((?:ellipse )?at 50% 0(?:px|%), rgb\(255, 255, 255\) 0(?:px|%), rgba\(0, 0, 0, 0\) 70%\)$/,'Approved Studio palette is actual live chrome')
     assert.equal(await root.getAttribute('data-studio-workspace'),'true','Both roles reuse the Studio workspace visual primitives')
     assert.equal(await root.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(237, 243, 252)','Approved Studio background color')
     if(root===joined){assert.equal(await root.locator('#app').evaluate(el=>getComputedStyle(el).display),'grid');assert.equal(structural.display,'block','Original Viber mount wraps the approved grid once')}
     else assert.equal(structural.display,'grid')
     assert.equal(structural.parts.find(x=>x[0]==='workspace')[2],'grid')
     assert.equal(structural.parts.find(x=>x[0]==='center')[2],'grid')
     assert.equal(await root.getByRole('region',{name:'Classroom audio'}).count(),1,'Exactly one audio instance per role')
    }
    assert.equal(await joined.getAttribute('data-v3-account-id'),viber)
    assert.equal(await host.locator('[data-canonical-classroom]').count(),1)
    assert.equal(await v.locator('[data-canonical-classroom]').count(),1)
    assert.equal(await host.locator('#app,iframe[data-v3-host-program],#v3HostHeatmap').count(),0,'No legacy host workspace mounted')
    assert.equal(await hostWorkspace.getByRole('region',{name:'Classroom audio'}).count(),1,'Only one incumbent host audio control')
    assert.equal(await hostWorkspace.getByRole('button',{name:'Browse VibeSchool'}).count(),1,'Host can return to discovery without ending the class')
    await hostWorkspace.getByRole('button',{name:'Live program',exact:true}).click()
    await hostWorkspace.getByRole('region',{name:'Public program'}).getByText('Metrics slide two',{exact:true}).waitFor()
    const hostCount=hostWorkspace.locator('[aria-label="Registered Vibers"]')
    await hostCount.waitFor()
    assert.equal((await hostCount.innerText()).replace(/\s+/g,' ').trim(),'2 registered')
    assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).sessionMetrics.registeredParticipantCount,2,'Teacher count must agree with the canonical SQL room')
    const mobileToggle=root=>root.getByRole('button',{name:/^(Expand|Collapse) teaching tools$/})
    const setMobileTools=async(root,expanded)=>{
     const toggle=mobileToggle(root)
     if(!await toggle.isVisible())return
     if((await toggle.getAttribute('aria-expanded'))!==String(expanded))await toggle.click()
     assert.equal(await toggle.getAttribute('aria-expanded'),String(expanded))
     const tools=root.locator('nav[aria-label="Canvas tools"]')
     const pointer=tools.locator('button').filter({hasText:'Pointer'})
     await pointer.waitFor({state:expanded?'visible':'hidden'})
     if(expanded)assert.equal(await tools.getByRole('button',{name:'Pointer',exact:true}).isEnabled(),root===hostWorkspace,'Expanded controls retain role-specific pointer permission')
     if(root===joined)assert.equal(await tools.getByRole('button',{name:'Open classroom communication'}).isVisible(),true,'Viber chat stays accessible in both states')
    }
    await setMobileTools(joined,true)
    const hostTools=hostWorkspace.getByRole('navigation',{name:'Canvas tools'})
    assert.equal(await hostTools.getByRole('button',{name:'Pointer',exact:true}).isEnabled(),true)
    assert.equal(await joined.getByRole('navigation',{name:'Canvas tools'}).getByRole('button',{name:'Pointer',exact:true}).isEnabled(),false)
    assert.equal(await joined.getByRole('button',{name:'End class',exact:true}).count(),0)
    await setMobileTools(joined,false)
    // The fixture's existing room starts with chat disabled; the paused banner
    // is intentional, not a paused classroom. Check authorized reads through
    // the real SQL contract and reject any unexpected access loss.
    for(const [account,isHost] of [[parent,true],[viber,false]]){
     const chat=await rpc(account,'chat_list',roomId,null,{host:isHost},null)
     assert.equal(chat.enabled,false,'Fixture chat is intentionally disabled')
     assert.notEqual(chat.scopeDenied,true,'Admitted fixture role must retain chat read scope')
     assert.ok(Array.isArray(chat.messages))
    }
    const panelOf=root=>root.getByRole('complementary',{name:'Classroom communication panel'})
    const collapse=async root=>{
     const panel=panelOf(root)
     if(await panel.count())await panel.getByRole('button',{name:'Collapse communication panel'}).click()
     await panel.waitFor({state:'detached'})
    }
    const fitSlide=async(root,ratio,label)=>{
     const slide=root.locator('[data-v3-fit-slide="true"] [data-mini="false"]:visible')
     await slide.waitFor({state:'visible'})
     const geometry=await slide.evaluate(el=>{
      const rect=el.getBoundingClientRect(),stage=el.closest('[data-v3-canvas]').getBoundingClientRect()
      let visible={left:stage.left,top:stage.top,right:stage.right,bottom:stage.bottom}
      for(let p=el.parentElement;p&&p!==el.closest('[data-v3-canvas]');p=p.parentElement){
       const css=getComputedStyle(p),b=p.getBoundingClientRect()
       if(/hidden|auto|scroll|clip/.test(css.overflowX)){visible.left=Math.max(visible.left,b.left);visible.right=Math.min(visible.right,b.right)}
       if(/hidden|auto|scroll|clip/.test(css.overflowY)){visible.top=Math.max(visible.top,b.top);visible.bottom=Math.min(visible.bottom,b.bottom)}
      }
      const describe=node=>{const css=getComputedStyle(node),b=node.getBoundingClientRect();return {tag:node.tagName,cls:String(node.className).slice(0,160),label:node.getAttribute('aria-label'),rect:[b.x,b.y,b.width,b.height].map(n=>Math.round(n*100)/100),display:css.display,flex:css.flex,gridRows:css.gridTemplateRows,minHeight:css.minHeight,height:css.height,overflow:css.overflow,padding:css.padding,gap:css.gap,scrollHeight:node.scrollHeight,clientHeight:node.clientHeight}}
      const chain=[];for(let p=el;p;p=p.parentElement){chain.push({node:describe(p),siblings:Array.from(p.parentElement?.children??[]).filter(n=>n!==p&&getComputedStyle(n).display!=='none').map(describe)});if(p.id==='product')break}
      return {chain,rect:rect.toJSON(),visible,ratio:rect.width/rect.height,ok:rect.width>=44&&rect.height>=44&&rect.left>=visible.left-2&&rect.top>=visible.top-2&&rect.right<=visible.right+2&&rect.bottom<=visible.bottom+2}
     })
     assert.ok(geometry.ok&&Math.abs(geometry.ratio-ratio)<.035,'Whole proportional slide must fit '+label+' '+JSON.stringify(geometry))
     // The authored fixture is short enough to fit at its original composition.
     // Check actual text ink, not just the enclosing proportional frame.
     const content=await slide.evaluate(el=>{
      const frame=el.getBoundingClientRect(),body=el.querySelector('h2')?.parentElement
      const nodes=Array.from(el.querySelectorAll('h2,p')).filter(n=>n.textContent?.trim())
      const text=nodes.map(n=>{
       const range=document.createRange();range.selectNodeContents(n)
       const bounds=Array.from(range.getClientRects()).filter(r=>r.width&&r.height).map(r=>r.toJSON())
       const clip=body?.getBoundingClientRect()??frame
       return {text:n.textContent,font:parseFloat(getComputedStyle(n).fontSize),bounds,ok:bounds.length>0&&bounds.every(r=>r.left>=Math.max(frame.left,clip.left)-1&&r.right<=Math.min(frame.right,clip.right)+1&&r.top>=Math.max(frame.top,clip.top)-1&&r.bottom<=Math.min(frame.bottom,clip.bottom)+1)}
      })
      return {text,frame:frame.toJSON(),overflow:body?{x:body.scrollWidth-body.clientWidth,y:body.scrollHeight-body.clientHeight}:null}
     })
     assert.ok(content.text.length>=2&&content.text.every(n=>n.ok),'Authored slide title and body must remain fully visible '+label+' '+JSON.stringify(content))
     assert.ok(content.overflow&&content.overflow.x<=2&&content.overflow.y<=2,'Short authored slide must not acquire viewport-induced scrolling '+label+' '+JSON.stringify(content))
    }
    const contrast=async locator=>{
     const result=await locator.evaluate(el=>{
      const css=getComputedStyle(el)
      const luminance=s=>{const rgb=s.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>{const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]}
      const a=luminance(css.color),b=luminance(css.backgroundColor)
      const alpha=css.backgroundColor.startsWith('rgba(')?Number(css.backgroundColor.match(/[\d.]+/g).at(-1)):1
      return {alpha,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),foreground:css.color,background:css.backgroundColor}
     })
     assert.ok(result.alpha===1&&result.ratio>=4.5,'Selected button contrast '+JSON.stringify(result))
    }
    const thumbnails=async(root,label)=>{
     const nav=root.getByRole('navigation',{name:label,exact:true})
     if(root===joined&&!await nav.isVisible())await root.getByRole('button',{name:'Open slide rail',exact:true}).click()
     await nav.waitFor({state:'visible'})
     if(await nav.getAttribute('data-expanded')==='false')await nav.getByRole('button',{name:/^Slides/}).click()
     for(const [layout,ratio] of [['wide',16/9],['portrait',3/4]]){
      const thumb=nav.locator('[data-mini="true"][data-layout="'+layout+'"]').first()
      await thumb.waitFor({state:'visible'})
      const box=await thumb.boundingBox()
      assert.ok(box&&box.width>0&&box.height>0&&Math.abs(box.width/box.height-ratio)<.06,'Actual thumbnail aspect '+label+' '+layout+' '+JSON.stringify(box))
     }
    }
    // Sweep every role/viewport chrome signature before the deeper feature
    // scenarios, so a single mismatch cannot hide the other seven results.
    const chromeMatrix=[]
    const neutralChrome=JSON.parse(readFileSync(layoutContractPath,'utf8'))
    for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
     await host.setViewportSize({width,height});await v.setViewportSize({width,height})
     await collapse(hostWorkspace);await collapse(joined)
     for(const [root,role] of [[hostWorkspace,'teacher'],[joined,'viber']]){
      const expected=neutralChrome[width+'x'+height]
      const actual=await root.evaluate(el=>{const read=(node,keys)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(node)[k]])),part=name=>el.querySelector('[data-classroom-part="'+name+'"]');return {shell:read(el,['display','padding','gap','backgroundImage','color']),header:read(part('header'),['display','padding','borderRadius','backgroundColor']),workspace:read(part('workspace'),['display','gap']),center:read(part('center'),['display','gap']),stage:read(part('stage'),['display']),dock:read(part('dock'),['display','padding','borderRadius','backgroundColor'])}})
      const differences=[]
      if(role==='teacher'){
       for(const [part,fields] of Object.entries(expected))for(const [key,value] of Object.entries(fields))if(actual[part]?.[key]!==value)differences.push({part,key,expected:value,actual:actual[part]?.[key]})
      }else{
       const original=await root.locator('#app[data-v3-studio-live="original"]').evaluate(el=>({display:getComputedStyle(el).display,slots:['.top','#nav','#work','.rail','.center','#tools','#stage','#programStage','.right','#inspector','#bottom'].map(s=>el.querySelectorAll(s).length)}))
       assert.equal(original.display,'grid');assert.ok(original.slots.every(n=>n===1),'Every approved original slot remains unique')
       assert.equal(actual.workspace.display,'grid');assert.equal(actual.center.display,'grid')
       assert.equal(actual.shell.backgroundImage,expected.shell.backgroundImage,'Original Viber preserves approved palette')
      }
      const result={role,width,height,differences,actual}
      chromeMatrix.push(result)
      console.log('CANONICAL CHROME MATRIX '+JSON.stringify(result))
     }
    }
    assert.equal(chromeMatrix.length,8,'All actual role/viewport chrome signatures collected')
    assert.deepEqual(chromeMatrix.flatMap(row=>row.differences.map(diff=>({role:row.role,width:row.width,height:row.height,...diff}))),[],'Native compatibility host equals neutral; original Viber retains approved unique slots and palette at every viewport')
    for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
     await host.setViewportSize({width,height});await v.setViewportSize({width,height})
     await collapse(hostWorkspace);await collapse(joined)
     for(const [page,root,role] of [[host,hostWorkspace,'teacher'],[v,joined,'viber']]){
      await thumbnails(root,role==='teacher'?'Slide thumbnails':'Lesson progress')
      if(role==='viber'){
       const close=root.getByRole('button',{name:'Close slide rail',exact:true})
       if(await close.isVisible())await close.click()
      }
      const compact=width<=700||height<=480
      const toggle=mobileToggle(root)
      assert.equal(await toggle.isVisible(),compact,'Mobile tools toggle must not alter desktop')
      await setMobileTools(root,false)
      const selected=root.getByRole('group',{name:role==='teacher'?'Host presentation mode':'Presentation mode',exact:true}).getByRole('button',{name:role==='teacher'?'Live program':'Follow Live',exact:true})
      await contrast(selected)
      assert.equal(await root.getAttribute('data-studio-session-surface'),role==='teacher'?'native':'original','Authenticated session mounts its approved Studio-owned surface')
      assert.equal(await root.locator('[data-studio-session-controls="'+role+'"]').count(),1,'Exactly one Studio-owned controls mount')
      assert.equal(await root.locator('[data-classroom-dock-controls] [data-docked=true]').count(),0,'Legacy nested dock is not mounted in native Studio')
      const approved=JSON.parse(readFileSync(layoutContractPath,'utf8'))[width+'x'+height]
      const actual=await root.evaluate(el=>{const read=(node,keys)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(node)[k]])),part=name=>el.querySelector('[data-classroom-part="'+name+'"]');return {shell:read(el,['display','padding','gap','backgroundImage','color']),header:read(part('header'),['display','padding','borderRadius','backgroundColor']),workspace:read(part('workspace'),['display','gap']),center:read(part('center'),['display','gap']),stage:read(part('stage'),['display']),dock:read(part('dock'),['display','padding','borderRadius','backgroundColor'])}})
      if(role==='teacher')assert.deepEqual(actual,approved,'Authorized compatibility teacher chrome must match rendered neutral foundation at '+width+'x'+height)
      else{assert.equal(actual.shell.backgroundImage,approved.shell.backgroundImage);assert.equal(actual.workspace.display,'grid');assert.equal(actual.center.display,'grid');assert.equal(await root.locator('#app').evaluate(e=>getComputedStyle(e).display),'grid')}
      const stage=root.locator('[data-v3-canvas]'),box=await stage.boundingBox()
      assert.ok(box&&box.width>=100&&box.height>=100&&box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,'Reference stage must fit '+role+' '+width+'x'+height)
      await fitSlide(root,3/4,role+' closed '+width+'x'+height)
      await noPageOverflow(page)
      const filename=directory+'/reference-'+role+'-'+(liveUpdateEnabled?'sync':'standard')+'-'+width+'x'+height
      await page.screenshot({path:filename+'-closed.png',animations:'disabled'})
      const exerciseTools=async(suffix)=>{
       if(!compact)return
       const frame=root.locator('[data-v3-fit-slide="true"] [data-mini="false"]:visible')
       const before=await frame.boundingBox()
       await setMobileTools(root,true)
       await fitSlide(root,3/4,role+' expanded '+suffix+' '+width+'x'+height)
       const expanded=await frame.boundingBox()
       assert.ok(before&&expanded&&expanded.height>=before.height-2,'Floating contextual tools must not shrink the proportional slide')
       assert.equal(await root.locator('[data-classroom-part="toolbar"]').evaluate(e=>getComputedStyle(e).position),'absolute','Contextual controls are a floating tray')
       await page.screenshot({path:filename+'-'+suffix+'-expanded.png',animations:'disabled'})
       if(role==='teacher'){
        const selector=root.getByRole('combobox',{name:'Teaching tool group'})
        const groups={canvas:'nav[aria-label="Canvas tools"]',studio:'[role=group][aria-label="Studio workspace tabs"]',presentation:'[role=group][aria-label="Presentation controls"]',annotation:'[aria-label="Presentation annotation controls"]'}
        for(const group of ['studio','presentation','annotation','canvas']){
         await selector.selectOption(group)
         assert.equal(await selector.inputValue(),group)
         for(const [name,locator] of Object.entries(groups)){
          const row=root.locator(locator)
          if(name!==group)assert.equal(await row.first().isVisible(),false,'Inactive secondary group must not stack: '+name)
          else if(await row.count())await row.first().waitFor({state:'visible'})
         }
         await fitSlide(root,3/4,role+' group '+group+' '+suffix+' '+width+'x'+height)
         await page.screenshot({path:filename+'-'+suffix+'-expanded-'+group+'.png',animations:'disabled'})
        }
       }
       if(suffix==='closed'){
        await mobileToggle(root).focus()
        await page.keyboard.press('Escape')
        assert.equal(await mobileToggle(root).getAttribute('aria-expanded'),'false','Escape dismisses contextual controls')
       }else await setMobileTools(root,false)
       await fitSlide(root,3/4,role+' recollapsed '+suffix+' '+width+'x'+height)
       const restored=await frame.boundingBox()
       assert.ok(restored&&before&&Math.abs(restored.height-before.height)<=2,'Collapsing tools restores original canvas height')
      }
      await exerciseTools('closed')
      const trigger=role==='teacher'?root.getByRole('group',{name:'Classroom communication',exact:true}).getByRole('button',{name:'Chat',exact:true}):root.getByRole('button',{name:'Open classroom communication',exact:true})
      await page.bringToFront()
      const chatRead=page.waitForResponse(response=>new URL(response.url()).pathname==='/rpc'&&response.request().postDataJSON()?.params?.p_action==='chat_list')
      await trigger.click()
      const panel=panelOf(root)
      await panel.waitFor({state:'visible'})
      const opening=await communicationGeometry(panel)
      console.log('COMMUNICATION OPENING '+JSON.stringify({role,width,height,opening}))
      const observedChat=await (await chatRead).json()
      assert.equal(observedChat.error,null,'Actual role chat read must succeed: '+JSON.stringify(observedChat.error))
      assert.equal(observedChat.data.enabled,false)
      assert.notEqual(observedChat.data.scopeDenied,true)
      await panel.getByText('Class messaging is paused.',{exact:true}).waitFor()
      assert.equal(await panel.getByText('Your class access has changed.',{exact:true}).count(),0)
      // Opening CSS translates the drawer/sheet by 12px for 180ms. Keep
      // both opening and final measurements; assert bounds only after real
      // animations finish, with a bounded wait (no forced finish or sleep).
      await panel.evaluate(async el=>{
       const animations=el.getAnimations().filter(a=>a.playState==='running'||a.playState==='pending')
       if(animations.length){
        let timer
        try{await Promise.race([Promise.all(animations.map(a=>a.finished)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Communication opening animation did not settle')),1200)})])}
        finally{clearTimeout(timer)}
       }
       await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      })
      const settled=await communicationGeometry(panel)
      const pb=await panel.boundingBox(),sb=await stage.boundingBox()
      const geometry={role,width,height,opening,settled,pb,sb,closed:box}
      console.log('COMMUNICATION SETTLED '+JSON.stringify(geometry))
      assert.ok(!settled.animations.some(a=>a.state==='running'||a.state==='pending'),'Opening animation must finish '+JSON.stringify(geometry))
      assert.ok(pb&&sb&&pb.width>=100&&pb.height>=65&&sb.width>=100&&sb.height>=65,'Open communication and canvas must keep existing minimum geometry '+JSON.stringify(geometry))
      if(width<=900||height<=540){
       assert.equal(await panel.evaluate(el=>getComputedStyle(el).position),'absolute','Compact panel is a transient sheet/drawer')
       assert.ok(Math.abs(sb.width-box.width)<=2&&Math.abs(sb.height-box.height)<=2,'Transient panel must not shrink the teaching canvas '+JSON.stringify({closed:box,open:sb,role,width,height}))
       assert.ok(pb.x>=-1&&pb.y>=-1&&pb.x+pb.width<=width+1&&pb.y+pb.height<=height+1,'Transient panel must remain inside viewport '+JSON.stringify(geometry))
       assert.equal(await root.locator('[data-classroom-part="rail"]').evaluate(el=>el.inert),true,'Only one major compact panel may be interactive '+JSON.stringify(geometry))
      }else assert.ok(pb.x>=sb.x+sb.width-2||pb.y>=sb.y+sb.height-2,'Desktop communication must not cover teaching canvas')
      await fitSlide(root,3/4,role+' open '+width+'x'+height)
      await contrast(panel.getByRole('tab',{name:'Chat',exact:true}))
      await page.screenshot({path:filename+'-open.png',animations:'disabled'})
      await exerciseTools('open')
      await panel.waitFor({state:'visible'})
      if(width<=900||height<=540){
       await panel.getByRole('button',{name:'Collapse communication panel'}).focus()
       await page.keyboard.press('Escape')
       await panel.waitFor({state:'detached'})
       assert.equal(await root.locator('[data-classroom-part="rail"]').evaluate(el=>el.inert),false,'Dismissal restores slide navigation')
       await page.screenshot({path:filename+'-dismissed.png',animations:'disabled'})
      }else await collapse(root)
      await fitSlide(root,3/4,role+' restored '+width+'x'+height)
     }
    }
    // Public wide-slide fit in both roles, without using a private preview
    // or substituting a DOM element. Restore the portrait for existing tests.
    const publishForFit=async(body,title,ratio)=>{
     const current=await rpc(parent,'get',roomId,null,{host:true},null)
     await rpc(parent,'publish',roomId,current.version,{host:true,kind:'teach',body},null)
     await hostWorkspace.getByRole('region',{name:'Public program'}).getByText(title,{exact:true}).waitFor()
     await shared.getByText(title,{exact:true}).waitFor()
     for(const [width,height] of [[1440,900],[390,844],[844,390]]){
      await host.setViewportSize({width,height});await v.setViewportSize({width,height})
      await fitSlide(hostWorkspace,ratio,'teacher '+title+' '+width+'x'+height)
      await fitSlide(joined,ratio,'viber '+title+' '+width+'x'+height)
     }
    }
    await publishForFit(first,'Metrics slide one',16/9)
    await publishForFit(second,'Metrics slide two',3/4)
    console.log('PASS: same populated migrated classroom, reference host and Viber workspace, role-specific controls, proportional frame/thumbnail geometry, selected contrast and open/closed four viewport screenshots')
   }catch(error){
    await captureClassroomFailure(hostReference.page,'reference-teacher',error)
    await captureClassroomFailure(v,'reference-viber',error)
    throw error
   }finally{await hostReference.context.close();await queue}
   // Fresh original-Studio publication, not pre-encoded direct SQL:
   // reuse the already-authorized private deck and the same admitted Viber.
   const parityHost=await open('metrics-host',1440,900)
   try{
    const host=parityHost.page
    await v.setViewportSize({width:1440,height:900})
    await host.goto(origin+'/onlineteacherv3')
    await host.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
    const original=host.locator('#app[data-v3-studio-live="original"][data-v3-session-role="teacher"]')
    await original.waitFor({state:'visible'})
    const frame=original.locator('iframe[data-v3-host-program]')
    const hostSlide=original.frameLocator('iframe[data-v3-host-program]').locator('[data-studio-appearance="original"][data-mini="false"]')
    const viberSlide=shared.locator('[data-studio-appearance="original"][data-mini="false"]')
    const signature=async locator=>locator.evaluate(el=>{
      const r=el.getBoundingClientRect(),style=getComputedStyle(el),body=el.querySelector('h2')?.parentElement
      if(!body)throw Error('Missing ordinary slide text')
      const br=body.getBoundingClientRect(),title=body.querySelector('h2'),text=body.querySelector('p')
      return {title:title?.textContent,text:text?.textContent,theme:el.getAttribute('data-theme'),layout:el.getAttribute('data-layout'),font:el.getAttribute('data-font'),ratio:r.width/r.height,
       left:(br.left-r.left)/r.width,right:(r.right-br.right)/r.width,top:(br.top-r.top)/r.height,bottom:(r.bottom-br.bottom)/r.height,
       titleSize:parseFloat(getComputedStyle(title).fontSize),bodySize:parseFloat(getComputedStyle(text).fontSize),width:el.clientWidth,
       background:style.backgroundColor,ink:style.color,align:getComputedStyle(body).textAlign,
       before:getComputedStyle(el,'::before').backgroundImage,after:getComputedStyle(el,'::after').backgroundImage,
       overflow:{x:body.scrollWidth-body.clientWidth,y:body.scrollHeight-body.clientHeight},inkVisible:[title,text].every(node=>{const range=document.createRange();range.selectNodeContents(node);return Array.from(range.getClientRects()).filter(b=>b.width&&b.height).every(b=>b.left>=br.left-1&&b.right<=br.right+1&&b.top>=br.top-1&&b.bottom<=br.bottom+1)})}
    })
    const compare=async(layout,title,expectedBody)=>{
      await hostSlide.getByText(title,{exact:true}).waitFor()
      await viberSlide.getByText(title,{exact:true}).waitFor()
      const [a,b]=await Promise.all([signature(hostSlide),signature(viberSlide)])
      for(const x of [a,b]){
       assert.equal(x.title,title);assert.equal(x.text,expectedBody);assert.equal(x.layout,layout);assert.equal(x.theme,'paper');assert.equal(x.align,'left')
       assert.ok(Math.abs(x.ratio-(layout==='portrait'?3/4:16/9))<.035,'Shared page ratio '+JSON.stringify(x))
       for(const [key,n] of [['left',.09],['right',.09],['top',.15],['bottom',.12]])assert.ok(Math.abs(x[key]-n)<.025,'Approved normalized text inset '+key+' '+JSON.stringify(x))
       // Original desktop bounds are unchanged; tiny fitted canvases use
       // the previously verified portrait/wide proportional lower bound.
       const portrait=x.layout==='portrait',large=x.font==='large'
       const titleSize=Math.min(48,Math.max(Math.min(18,(portrait?.08:.058)*x.width),.058*x.width))
       const bodySize=large?Math.min(32,Math.max(Math.min(14,(portrait?.062:.038)*x.width),.037*x.width)):Math.min(25,Math.max(Math.min(12,(portrait?.05:.03)*x.width),.028*x.width))
       assert.ok(Math.abs(x.titleSize-titleSize)<=1,'Shared fitted title typography '+JSON.stringify(x))
       assert.ok(Math.abs(x.bodySize-bodySize)<=1,'Shared fitted body typography '+JSON.stringify(x))
       assert.match(x.before,/rgb\(29, 128, 239\).*rgb\(143, 211, 250\)/)
       assert.equal(x.after,x.before)
       assert.ok(x.inkVisible&&x.overflow.x<=2&&x.overflow.y<=2,'Fresh shared short slide text fully visible '+JSON.stringify(x))
      }
      for(const key of ['title','text','theme','layout','font','background','ink','align','before','after'])assert.equal(a[key],b[key],'Same acknowledged public appearance '+key)
    }
    for(const [index,layout,title,body] of [[0,'wide','Metrics slide one','Actual migrated classroom'],[1,'portrait','Metrics slide two','Authoritative classroom clock and registered Vibers']]){
      await host.setViewportSize({width:1440,height:900});await v.setViewportSize({width:1440,height:900})
      const before=await rpc(parent,'get',roomId,null,{host:true},null)
      await original.locator('#thumbs button[data-select="'+index+'"]').click()
      const ackResponse=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().postDataJSON()?.action==='publish_slide'&&res.ok())
      await original.locator('#livePresent').click()
      const wire=await (await ackResponse).json()
      assert.ok(wire.ok&&wire.data?.prompt?.id&&wire.data.prompt.id!==before.prompt.id,'Fresh teacher publish acknowledged')
      const acknowledged=await rpc(parent,'get',roomId,null,{host:true},null)
      assert.equal(acknowledged.presentedPromptId,wire.data.prompt.id)
      await frame.waitFor({state:'visible'})
      await host.waitForFunction(id=>document.querySelector('iframe[data-v3-host-program]')?.dataset.v3HostProgram===id,acknowledged.presentedPromptId)
      const frameUrl=new URL(await frame.getAttribute('src'),origin)
      assert.equal(frameUrl.pathname,'/vibestudio')
      assert.equal(frameUrl.searchParams.get('programPrompt'),acknowledged.presentedPromptId)
      assert.equal(frameUrl.searchParams.get('programRevision'),String(wire.data.version))
      assert.equal(await frame.count(),1)
      for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
       await host.setViewportSize({width,height});await v.setViewportSize({width,height})
       await compare(layout,title,body)
       await host.screenshot({path:directory+'/fresh-host-'+layout+'-'+width+'x'+height+'-'+(liveUpdateEnabled?'sync':'standard')+'.png',animations:'disabled'})
       await v.screenshot({path:directory+'/fresh-viber-'+layout+'-'+width+'x'+height+'-'+(liveUpdateEnabled?'sync':'standard')+'.png',animations:'disabled'})
      }
    }
    await host.setViewportSize({width:1440,height:900});await v.setViewportSize({width:1440,height:900})
    const modes=joined.getByRole('group',{name:'Presentation mode'})
    await modes.getByRole('button',{name:'Explore Independently',exact:true}).click()
    const rail=joined.getByRole('navigation',{name:'Lesson progress'})
    if(!await rail.isVisible())await joined.getByRole('button',{name:'Open slide rail',exact:true}).click()
    const railToggle=rail.getByRole('button',{name:/^Slides(?: · \d+)?$/})
    if(await railToggle.getAttribute('aria-expanded')==='false')await railToggle.click()
    await rail.getByRole('button',{name:'Lesson page 1',exact:true}).click()
    await viberSlide.getByText('Metrics slide one',{exact:true}).waitFor()
    await hostSlide.getByText('Metrics slide two',{exact:true}).waitFor()
    const current=await rpc(parent,'get',roomId,null,{host:true},null)
    assert.equal(current.prompt.id,await frame.getAttribute('data-v3-host-program'),'Exploration cannot change the host publication')
    await modes.getByRole('button',{name:'Return to Live',exact:true}).click()
    await compare('portrait','Metrics slide two','Authoritative classroom clock and registered Vibers')
    // P0: actual original Studio -> migrated SQL -> separately registered Viber.
    // Re-publish slide 2 from Preview, then exercise Edit and Preview board paths.
    await original.locator('#thumbs button[data-select="1"]').click()
    await original.locator('#livePreview').click()
    await original.locator('#programStage').getByText('Private preview',{exact:false}).waitFor()
    const previewSlide=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='publish_slide')
    await original.locator('#livePresent').click()
    const slideResponse=await previewSlide,slideWire=await slideResponse.json()
    assert.ok(slideResponse.ok()&&slideWire.ok,'Preview slide publication must be acknowledged')
    assert.equal(slideWire.data.prompt.kind,'teach')
    assert.equal((await rpc(viber,'get',roomId,null,{host:false},null)).prompt.id,slideWire.data.prompt.id)
    await compare('portrait','Metrics slide two','Authoritative classroom clock and registered Vibers')
    await original.locator('#liveDraft').click()
    await original.locator('#slideTab').click()
    await original.locator('#lBoard').click()
    const canvas=original.frameLocator('iframe[title="Canonical VibeCanvas editor"]')
    const drawing=canvas.getByRole('img',{name:'Editable drawing board'})
    const pen=async(offset=0)=>{
     await drawing.waitFor({state:'visible'})
     await canvas.getByRole('button',{name:'Draw',exact:true}).click()
     const bounds=await drawing.boundingBox()
     assert.ok(bounds&&bounds.width>0&&bounds.height>0)
     const x=bounds.x+bounds.width*(.45+offset),y=bounds.y+bounds.height*.45
     await host.mouse.move(x,y);await host.mouse.down()
     await host.mouse.move(x+20,y+10,{steps:8});await host.mouse.up()
     await drawing.locator('[data-object] polyline').last().waitFor({state:'attached'})
     await host.waitForFunction(()=>{try{return window.__v3CanvasPublicSnapshot('draft')?.kind==='board'&&window.__v3CanvasPublicSnapshot('draft')?.body.includes('"stroke"')}catch{return false}})
    }
    const assertBoardProgram=async(result,strokeCount,restored=false)=>{
     await frame.waitFor({state:'visible'})
     await host.waitForFunction(({id,revision,restored})=>{const el=document.querySelector('iframe[data-v3-host-program]');if(el?.dataset.v3HostProgram!==id)return false;const actual=Number(new URL(el.src).searchParams.get('programRevision'));return restored?Number.isSafeInteger(actual)&&actual>=revision:actual===revision},{id:result.prompt.id,revision:result.version,restored})
     assert.equal(await frame.count(),1,'Exactly one canonical Teacher Program frame')
     const frameUrl=new URL(await frame.getAttribute('src'),origin)
     assert.equal(frameUrl.pathname,'/vibestudio');assert.equal(frameUrl.searchParams.get('programRoom'),roomId)
     assert.equal(frameUrl.searchParams.get('programPrompt'),result.prompt.id)
     if(restored){
      const authoritative=await rpc(parent,'get',roomId,null,{host:true},null)
      const revision=Number(frameUrl.searchParams.get('programRevision'))
      assert.ok(revision>=result.version&&revision<=authoritative.version,'Restored revision must be acknowledged and not from the future')
     }else assert.equal(frameUrl.searchParams.get('programRevision'),String(result.version))
     const projected=original.frameLocator('iframe[data-v3-host-program]').locator('[data-v3-host-program="'+roomId+'"][data-v3-prompt-id="'+result.prompt.id+'"]')
     const teacherBoard=projected.getByRole('img',{name:/^Shared board page /})
     const viberBoard=shared.getByRole('img',{name:/^Shared board page /})
     const strokeSelector='[data-object] polyline'
     const readStrokes=async board=>{
      await board.waitFor({state:'visible'})
      await board.locator(strokeSelector).nth(strokeCount-1).waitFor({state:'visible'})
      const bounds=await board.boundingBox();assert.ok(bounds&&bounds.width>0&&bounds.height>0)
      const strokes=await board.locator(strokeSelector).evaluateAll(nodes=>nodes.map(node=>({points:node.getAttribute('points'),stroke:node.getAttribute('stroke'),'stroke-width':node.getAttribute('stroke-width')})))
      assert.equal(strokes.length,strokeCount);assert.ok(strokes.every(stroke=>stroke.points?.trim()),'Visible shared board contains the acknowledged pen strokes')
      return strokes
     }
     const [teacherStrokes,viberStrokes]=await Promise.all([readStrokes(teacherBoard),readStrokes(viberBoard)])
     assert.deepEqual(teacherStrokes,viberStrokes,'Teacher Program and actual registered Viber render identical shared strokes')
     assert.equal((await projected.innerText()).includes(privateNote),false)
     assert.equal((await joined.innerText()).includes(privateNote),false)
     const stable=await frame.elementHandle();assert.ok(stable)
     await host.setViewportSize({width:1400,height:900});await teacherBoard.waitFor({state:'visible'})
     assert.ok(await frame.evaluate((el,previous)=>el===previous,stable),'Repaint preserves the same current Program frame')
     await host.setViewportSize({width:1440,height:900});await stable.dispose()
     return teacherStrokes
    }
    const publishBoard=async(preview,update=false)=>{
     await drawing.waitFor({state:'visible'})
     const expected=await host.evaluate(()=>window.__v3CanvasPublicSnapshot('draft').body)
     let strokeCount=await drawing.locator('[data-object] polyline').count();assert.ok(strokeCount>0)
     assert.equal(await original.locator('iframe[data-v3-host-program]:visible').count(),0,'Private Edit cannot show the public Program frame')
     const before=await rpc(parent,'get',roomId,null,{host:true},null)
     if(preview){
      await original.locator('#livePreview').click()
      await original.locator('#programStage').getByText('Private preview',{exact:false}).waitFor()
      assert.equal(await original.locator('iframe[data-v3-host-program]:visible').count(),0,'Private Preview must not mount the public frame')
      assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).prompt.id,before.prompt.id)
     }
     const response=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='publish_board')
     await original.locator('#livePresent').click()
     const ack=await response,wire=await ack.json()
     assert.ok(ack.ok()&&wire.ok,'Canonical board publication must be acknowledged')
     const request=ack.request().postDataJSON()
     assert.equal(request.roomId,roomId);assert.equal(request.version,before.version)
     assert.equal(request.board,expected)
     const result=wire.data
     assert.equal(result.prompt.kind,'board');assert.equal(result.presentedPromptId,result.prompt.id)
     assert.notEqual(result.prompt.id,before.prompt.id);assert.equal(result.prompt.body,expected)
     const received=await rpc(viber,'get',roomId,null,{host:false},null)
     assert.equal(received.prompt.id,result.prompt.id);assert.equal(received.prompt.body,expected)
     await host.waitForFunction(()=>document.getElementById('toast').textContent.includes('Whiteboard presented to Vibers'))
     let displayed=result
     if(update){
      assert.equal(preview,false)
      const updateRequests=[],updateResponses=[]
      const relevant=req=>new URL(req.url()).pathname==='/api/onlineteacherv3/studio'&&req.method()==='POST'&&req.postDataJSON()?.action==='board_update'
      const onRequest=req=>{if(relevant(req)&&updateRequests.length<8){const p=req.postDataJSON();updateRequests.push({roomMatches:p.roomId===roomId,promptMatches:p.promptId===result.prompt.id,version:p.version,previousMatches:p.expectedBody===expected,changed:p.board!==expected,bodyLength:p.board?.length})}}
      const onResponse=res=>{if(relevant(res.request())&&updateResponses.length<8)updateResponses.push({status:res.status(),ok:res.ok()})}
      const draftState=()=>host.evaluate(()=>{const f=document.querySelector('iframe[title="Canonical VibeCanvas editor"]'),d=f?.contentWindow?.__v3CanvasEditor?.read();let snap;try{snap=window.__v3CanvasPublicSnapshot('draft')}catch{};return {button:document.getElementById('livePresent')?.textContent.trim(),frameVisible:!!f&&!f.hidden,kind:d?.kind,disabled:d?.disabled,keyPresent:!!d?.key,number:d?.number,total:d?.total,objects:d?.slide?.objects?.length,bodyLength:snap?.body?.length,programKind:window.__v3CanvasPublicSnapshot('program')?.kind}})
      const beforePen=await draftState();let updateResponse
      host.on('request',onRequest);host.on('response',onResponse)
      try{
       const pending=host.waitForResponse(res=>relevant(res.request())&&res.ok())
       // Attach rejection handling immediately, including if the pen fails.
       const settled=pending.then(response=>({response}),error=>({error}))
       await pen(.12)
       const outcome=await settled;if(outcome.error)throw outcome.error
       updateResponse=outcome.response
      }catch(error){
       const authoritative=await rpc(parent,'get',roomId,null,{host:true},null)
       console.log('P0 BOARD UPDATE DIAGNOSTIC '+JSON.stringify({beforePen,afterPen:await draftState().catch(()=>null),requests:updateRequests,responses:updateResponses,canonical:{promptMatches:authoritative.prompt?.id===result.prompt.id,version:authoritative.version,bodyChanged:authoritative.prompt?.body!==expected},errorType:error.name}))
       throw error
      }finally{host.off('request',onRequest);host.off('response',onResponse)}
      const updated=await updateResponse.json(),request=updateResponse.request().postDataJSON()
      assert.ok(updated.ok);assert.equal(request.promptId,result.prompt.id);assert.equal(request.expectedBody,expected)
      displayed=updated.data
      assert.equal(displayed.prompt.id,result.prompt.id);assert.ok(displayed.version>result.version)
      assert.notEqual(displayed.prompt.body,expected);assert.equal(displayed.prompt.body,request.board)
      await host.waitForFunction(()=>document.getElementById('livePresent')?.textContent.trim()==='Board live')
      strokeCount=await drawing.locator('[data-object] polyline').count();assert.ok(strokeCount>=2)
      const current=await rpc(viber,'get',roomId,null,{host:false},null)
      assert.equal(current.prompt.id,displayed.prompt.id);assert.equal(current.prompt.body,displayed.prompt.body)
     }
     await original.locator('#liveProgram').click()
     await original.locator('#programStage').getByText('Viber program',{exact:false}).waitFor()
     await assertBoardProgram(displayed,strokeCount)
     console.log('P0 BOARD ACK '+JSON.stringify({preview,update,roomId,promptId:displayed.prompt.id,version:displayed.version,sha:createHash('sha256').update(displayed.prompt.body).digest('hex')}))
     return {displayed,strokeCount}
    }
    await original.locator('#add').click()
    await pen();await publishBoard(false)
    await original.locator('#liveDraft').click()
    await original.locator('#add').click()
    await pen();await publishBoard(true)
    await original.locator('#liveDraft').click()
    const updatedBoard=await publishBoard(false,true)
    // Publication counts are distinct authoritative prompt IDs, not local
    // authored deck objects or the number of live revision updates.
    const publishedCounts=async()=>{
     const room=await rpc(parent,'get',roomId,null,{host:true},null)
     assert.ok(Array.isArray(room.history))
     return ['teach','board'].map(kind=>String(new Set(room.history.filter(row=>row.kind===kind).map(row=>row.id)).size))
    }
    const checkEndCounts=async(expected)=>{
     const actions=[]
     const observe=req=>{if(req.method()==='POST'&&new URL(req.url()).pathname==='/api/onlineteacherv3/studio')actions.push(req.postDataJSON()?.action)}
     host.on('request',observe)
     try{
      await original.locator('#endClass').click()
      const dialog=host.getByRole('dialog',{name:'End class?'})
      await dialog.waitFor({state:'visible'})
      assert.equal(await dialog.getByText('Published slide prompts',{exact:true}).count(),1)
      assert.equal(await dialog.getByText('Published whiteboard prompts',{exact:true}).count(),1)
      assert.deepEqual(await Promise.all(['v3EndSlidePrompts','v3EndBoardPrompts'].map(id=>dialog.locator('#'+id).innerText())),expected)
      assert.match(await dialog.locator('#v3EndCountNote').innerText(),/Final delivery totals appear in the saved summary/)
      assert.equal(await dialog.getByRole('button',{name:'End class',exact:true}).isEnabled(),true)
      await dialog.getByRole('button',{name:'Keep teaching',exact:true}).click()
      await dialog.waitFor({state:'hidden'})
      assert.equal(actions.filter(action=>action==='get'||action==='archive_get'||action==='end').length,0,'Opening/cancelling counts must not fetch history or end the class')
     }finally{host.off('request',observe)}
     assert.equal(await joined.getByRole('button',{name:'End class',exact:true}).count(),0)
    }
    const publicationTotals=await publishedCounts()
    assert.ok(Number(publicationTotals[0])>=2)
    assert.equal(publicationTotals[1],'3','Three board publications; same-prompt revision is not a fourth')
    await checkEndCounts(publicationTotals)
    // Hiding the public program must never leave the board frame visible.
    await original.locator('#liveMore').click()
    await host.locator('#menu').getByText('Hide presentation',{exact:true}).click()
    await original.locator('#programStage').getByText('Presentation hidden',{exact:true}).waitFor()
    assert.equal(await frame.count(),0,'Blank presentation must remove the public board frame')
    assert.equal((await rpc(viber,'get',roomId,null,{host:false},null)).presentationBlank,true)
    await original.locator('#liveMore').click()
    await host.locator('#menu').getByText('Restore presentation',{exact:true}).click()
    await assertBoardProgram(updatedBoard.displayed,updatedBoard.strokeCount,true)
    // A new Teacher page must recover the same acknowledged board without republishing.
    await host.goto(origin+'/onlineteacherv3')
    await host.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
    await original.waitFor({state:'visible'})
    await assertBoardProgram(updatedBoard.displayed,updatedBoard.strokeCount,true)
    const recoveredBoard=await rpc(parent,'get',roomId,null,{host:true},null)
    assert.equal(recoveredBoard.prompt.id,updatedBoard.displayed.prompt.id)
    assert.equal(recoveredBoard.prompt.body,updatedBoard.displayed.prompt.body)
    assert.deepEqual(await publishedCounts(),publicationTotals)
    await checkEndCounts(publicationTotals)
    // Perturb only the synthetic owner's actual GET response. No production
    // endpoint or SQL mutation: verify deduplication and missing raw history
    // via the same cold recovery path, rather than defaulting to local zero.
    const studioUrl='**/api/onlineteacherv3/studio'
    for(const fault of ['duplicate','missing','conflicting']){
     let injected=0
     const inject=async route=>{
      const request=route.request()
      if(request.method()!=='POST'||request.postDataJSON()?.action!=='get'||request.postDataJSON()?.roomId!==roomId)return route.continue()
      const response=await route.fetch(),wire=await response.json()
      if(response.ok()&&wire.ok&&wire.data?.id===roomId&&wire.data.teacher===true&&Array.isArray(wire.data.history)){
       injected++
       if(fault==='missing')delete wire.data.history
       else if(fault==='duplicate')wire.data.history.push({...wire.data.history.find(row=>row.kind==='board')})
       else wire.data.history.push({...wire.data.history.find(row=>row.kind==='board'),kind:'teach'})
      }
      await route.fulfill({response,json:wire})
     }
     await host.route(studioUrl,inject)
     try{
      await host.goto(origin+'/onlineteacherv3')
      await host.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
      await original.waitFor({state:'visible'})
      await assertBoardProgram(updatedBoard.displayed,updatedBoard.strokeCount,true)
      assert.ok(injected>0,'Actual owner GET fault exercised '+fault)
      await checkEndCounts(fault==='duplicate'?publicationTotals:['Unavailable','Unavailable'])
     }finally{await host.unroute(studioUrl,inject)}
    }
    await host.goto(origin+'/onlineteacherv3')
    await host.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
    await original.waitFor({state:'visible'})
    await checkEndCounts(publicationTotals)
    assert.deepEqual(await publishedCounts(),publicationTotals)
    console.log('PASS: authoritative distinct publication counts after board revision and cold recovery; duplicate/missing/conflicting history, no extra modal fetch and Viber denied')
    if(await original.locator('#lReturn').isVisible())await original.locator('#lReturn').click()
    await original.locator('#thumbs button[data-select="1"]').click()
    const restoreSlide=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='publish_slide'&&res.ok())
    await original.locator('#livePresent').click();await restoreSlide
    await compare('portrait','Metrics slide two','Authoritative classroom clock and registered Vibers')
    console.log('PASS: P0 original Studio Preview slide, Edit/Preview board Program parity, live revision and cold board recovery via actual registered Viber and migrated SQL')
    console.log('PASS: fresh original Teacher publication, authorized public iframe and registered Viber paper wide/portrait visual geometry at four viewports; independent explore and return')
   }finally{await parityHost.context.close();await queue}
   // Group A uses the same actual original Studio and migrated registered
   // Viber, with a prepared canonical assessment whose key remains private.
   const assessment='VSLIDEASK1:'+JSON.stringify({kind:'quiz',question:'Prepared activity checkpoint',options:['Alpha','Beta']})
   const assessmentNotes='VSLIDENOTES1:'+JSON.stringify({text:'PRIVATE activity preparation',assessment:{body:assessment,option:1,explanation:'PRIVATE rationale'}})
   const activityWorkspace=await rpc(parent,'workspace_get',roomId,null,{host:true},null)
   const assessmentSlide={title:'Prepared activity',body:assessment,diagram:'none',theme:'paper',layout:'wide',font:'normal',notes:assessmentNotes}
   await rpc(parent,'workspace_save',roomId,null,{host:true,revision:activityWorkspace.revision,draft:{...activityWorkspace.draft,slides:[...activityWorkspace.draft.slides,assessmentSlide],slideIndex:activityWorkspace.draft.slides.length}},null)
   const activityHost=await open('metrics-host',1440,900)
   try{
    const host=activityHost.page
    const openOriginal=async()=>{
     await host.goto(origin+'/onlineteacherv3')
     await host.getByRole('button',{name:'LIVE · Return to class',exact:true}).first().click()
     const root=host.locator('#app[data-v3-studio-live="original"][data-v3-session-role="teacher"]')
     await root.waitFor({state:'visible'})
     return root
    }
    let original=await openOriginal()
    await original.locator('#thumbs button[data-select="'+activityWorkspace.draft.slides.length+'"]').click()
    // The real canonical Canvas iframe loads asynchronously; await the
    // same owner-bound public snapshot that the production action consumes.
    await host.waitForFunction(expected=>{
     try{
      const snapshot=window.__v3CanvasPublicSnapshot('draft')
      return snapshot?.kind==='slide'&&JSON.parse(snapshot.body.slice(8)).body===expected
     }catch{return false}
    },assessment)
    const publication=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().postDataJSON()?.action==='publish_slide')
    await original.locator('#livePresent').click()
    const publicationResponse=await publication
    const publicationWire=await publicationResponse.json()
    assert.ok(publicationResponse.ok()&&publicationWire.ok,'Prepared assessment publication rejected: '+JSON.stringify(publicationWire))
    const published=publicationWire.data
    assert.equal(published.prompt.kind,'teach')
    assert.equal(JSON.parse(published.prompt.body.slice(8)).body,assessment)
    assert.equal(JSON.stringify(await rpc(viber,'get',roomId,null,{host:false},null)).includes('PRIVATE activity preparation'),false)
    await original.locator('[data-session-tool="Quiz"]').click()
    await host.locator('#confirmQuiz').waitFor({state:'visible'})
    const started=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().postDataJSON()?.action==='activity_start'&&res.ok())
    await host.locator('#confirmQuiz').click()
    const active=(await (await started).json()).data
    assert.equal(active.prompt.kind,'quiz')
    assert.equal(active.prompt.answerKey,'B. Beta')
    await host.waitForFunction(id=>document.querySelector('iframe[data-v3-host-program]')?.dataset.v3HostProgram===id,active.prompt.id)
    const privateRead=await rpc(viber,'get',roomId,null,{host:false},null)
    assert.equal(privateRead.prompt.id,active.prompt.id)
    assert.equal(privateRead.prompt.answerKey,null,'Unrevealed assessment key is not public')
    await v.bringToFront()
    await joined.getByRole('radio',{name:'B. Beta',exact:true}).check()
    await joined.getByRole('button',{name:'Submit',exact:true}).click()
    await joined.getByText(/Submitted:.*B\. Beta/).waitFor()
    await host.bringToFront()
    const revealed=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().postDataJSON()?.action==='activity_end'&&res.ok())
    await host.locator('#finishActivity').click()
    assert.equal((await (await revealed).json()).data.prompt.revealed,true)
    // Cold recovery must keep the actual activity selected and the last
    // teaching publication available even if the private deck was edited.
    await host.goto('about:blank')
    const edited=await rpc(parent,'workspace_get',roomId,null,{host:true},null)
    await rpc(parent,'workspace_save',roomId,null,{host:true,revision:edited.revision,draft:{...edited.draft,slides:edited.draft.slides.map((slide,i)=>i===activityWorkspace.draft.slides.length?{...slide,title:'Private edited activity title'}:slide)}},null)
    original=await openOriginal()
    await host.waitForFunction(id=>document.querySelector('iframe[data-v3-host-program]')?.dataset.v3HostProgram===id,active.prompt.id)
    await original.locator('#liveMore').click()
    const resume=host.locator('#menu').getByText('Resume last shared slide',{exact:true})
    await resume.waitFor({state:'visible'})
    const returned=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().postDataJSON()?.action==='publish_slide'&&res.ok())
    await resume.click()
    const back=(await (await returned).json()).data
    assert.equal(back.prompt.body,published.prompt.body,'Return republishes exact canonical public snapshot')
    await host.waitForFunction(id=>document.querySelector('iframe[data-v3-host-program]')?.dataset.v3HostProgram===id,back.prompt.id)
    // Restore prior portrait publication for the unchanged lifecycle tests.
    await original.locator('#thumbs button[data-select="1"]').click()
    const restored=host.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/studio'&&res.request().postDataJSON()?.action==='publish_slide'&&res.ok())
    await original.locator('#livePresent').click()
    await restored
    await v.bringToFront()
    await shared.getByText('Metrics slide two',{exact:true}).waitFor()
    console.log('PASS: original Teacher prepared quiz, registered Viber answer, reveal, cold return to exact public slide')
   }catch(error){await captureClassroomFailure(activityHost.page,'original-activity-teacher',error);throw error}finally{await activityHost.context.close();await queue}
   // The old fixture omitted archive attendance/leave. Run the original
   // departure regression against the actual migrated SQL authority instead.
   const lifecycleRequests=[]
   v.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname==='/api/onlineteacherv3/classroom')lifecycleRequests.push(req.postDataJSON())})
   const originalDevice=await v.evaluate(({account,room})=>sessionStorage.getItem('v3:native-device:'+account+':'+room),{account:viber,room:roomId})
   const departureStart=nativeHttpEvidence.length
   // Observe the real browser response status before the navigation. Read
   // its exact JSON from the server's serialized transport evidence instead
   // of trying to retrieve an evicted CDP resource after clicking Leave.
   const departure=v.waitForResponse(res=>new URL(res.url()).pathname==='/api/onlineteacherv3/classroom'&&res.request().method()==='POST'&&res.request().postDataJSON()?.action==='leave'&&res.request().postDataJSON()?.roomId===roomId)
   const [departed]=await Promise.all([departure,joined.getByRole('button',{name:'Leave classroom',exact:true}).click()])
   await v.waitForURL('**/onlineteacherv3')
   const departureEvidence=nativeHttpEvidence.slice(departureStart).filter(x=>x.viewer==='metrics-viber'&&x.request.roomId===roomId&&x.request.action==='leave')
   assert.equal(departureEvidence.length,1,'Exactly one actual HTTP departure response')
   const departureBody=departureEvidence[0].body
   assert.deepEqual(departureEvidence[0].request,departed.request().postDataJSON(),'Evidence belongs to the observed browser request')
   assert.equal(departed.status(),200,'Departure command response: '+JSON.stringify(departureBody))
   assert.equal(departureEvidence[0].status,departed.status(),'Wire status matches browser status')
   assert.equal(departureBody.data?.phase,'left','Departure must be confirmed by the canonical command')
   assert.equal('participants' in departureBody.data,false,'Departure response must not expose roster')
   assert.equal(lifecycleRequests.filter(x=>x.action==='leave').length,1,'Explicit departure must issue exactly one leave')
   assert.equal(await v.evaluate(({account,room})=>sessionStorage.getItem('v3:native-resume:'+account+':'+room),{account:viber,room:roomId}),null,'Explicit departure must clear the registered resume marker')
   assert.equal(await joined.count(),0,'Departure must unmount the classroom')
   assert.equal(await v.locator('[data-canonical-classroom]').count(),0,'Departure must also unmount canonical frame')
   assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).sessionMetrics.registeredParticipantCount,1,'Final device departure must decrement server registration count')
   const returnable=await rpc(viber,'list',null,null,{host:false,continuityOnly:true},null)
   assert.ok(returnable.some(row=>row.id===roomId&&row.waitingStatus==='admitted'),'Canonical continuity must retain admitted unlisted room after departure')
   await v.getByRole('navigation',{name:'Current classrooms'}).getByRole('button',{name:'Return to class',exact:true}).click()
   await joined.waitFor()
   await expectCount(2)
   await shared.getByText('Metrics slide two',{exact:true}).waitFor()
   assert.equal(lifecycleRequests.filter(x=>x.action==='join').length,1,'Explicit re-entry must register exactly once')
   const rejoined=lifecycleRequests.find(x=>x.action==='join')
   const left=lifecycleRequests.find(x=>x.action==='leave')
   assert.equal(rejoined.presenceDeviceId,left.presenceDeviceId,'Re-entry uses the same tab device')
   if(originalDevice!==null)assert.equal(rejoined.presenceDeviceId,originalDevice)
   const joinEvidence=nativeHttpEvidence.slice(departureStart).filter(x=>x.viewer==='metrics-viber'&&x.request.roomId===roomId&&x.request.action==='join')
   assert.equal(joinEvidence.length,1,'Exactly one actual HTTP re-entry response')
   assert.equal(joinEvidence[0].status,200)
   assert.equal(joinEvidence[0].body.data?.phase,'registered')
   assert.deepEqual(joinEvidence[0].request,rejoined)
   assert.equal(joinEvidence[0].body.data?.sessionMetrics?.registeredParticipantCount,2)
   assertPrivateMetrics()
   // Exercise the real populated ClassroomManager on its new host surface.
   // Use the canonical answer and help commands, not fabricated heatmap rows.
   // Deterministically interleave the real native public GET and scoped SQL
   // GET. Keep the next private read held until the browser proves it did not
   // replace its saved private note with the incomplete public projection.
   await v.bringToFront()
   const savedRaceNote='Private note survives interleaved publication'
   await joined.getByRole('button',{name:'My Notes',exact:true}).click()
   const notes=joined.getByRole('region',{name:'My notes',exact:true})
   await notes.getByLabel('Personal notes').fill(savedRaceNote)
   await notes.getByRole('button',{name:'Save notes',exact:true}).click()
   await notes.getByRole('button',{name:'Save notes',exact:true}).waitFor()
   await v.waitForFunction(value=>document.querySelector('[aria-label="My notes"] textarea')?.value===value&&document.querySelector('[aria-label="My notes"]')?.textContent?.includes('Notes saved privately'),savedRaceNote)
   assert.equal((await rpc(viber,'get',roomId,null,{host:false},null)).ownNote,savedRaceNote)
   const bounded=async(p,label)=>{
    let timer
    try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),15000)})])}
    finally{clearTimeout(timer)}
   }
   assert.ok(rejoined.presenceDeviceId,'Registered Viber must have a scoped device')
   assert.equal(scopedReadGate,null,'Only one scoped read barrier may be active')
   const gate=makeScopedReadGate(roomId,rejoined.presenceDeviceId)
   const [firstRead,secondRead]=gate.slots
   const checkCompletion=async(slot,label)=>{
    const completed=await bounded(slot.completion,label+' did not finish')
    assert.ok(!completed.error,label+': '+completed.error)
    assert.equal(completed.response?.error,null,label+' must return authorized SQL state')
    assert.equal(completed.response?.data?.id,roomId,label+' must return this classroom')
    return completed.response.data
   }
   let quiz,raceError
   scopedReadGate=gate
   try{
    await bounded(firstRead.arrival,'Expected first scoped classroom GET')
    const quizBefore=await rpc(parent,'get',roomId,null,{host:true},null)
    const firstPublic=actualResponses().filter(x=>x.status===200&&x.request.action==='get'&&x.request.presenceDeviceId===rejoined.presenceDeviceId).at(-1)
    assert.equal(firstPublic?.body.data?.prompt?.id,quizBefore.prompt.id,'First native public read precedes publication')
    quiz=await rpc(parent,'publish',roomId,quizBefore.version,{host:true,kind:'quiz',body:'Heatmap evidence question\nA. One\nB. Two',answerKey:'A. One'},null)
    assert.notEqual(quiz.prompt.id,quizBefore.prompt.id)
    firstRead.release()
    const firstPrivate=await checkCompletion(firstRead,'First scoped private GET')
    assert.equal(firstPrivate.prompt.id,quiz.prompt.id,'First private read observes the interleaved publication')
    await bounded(secondRead.arrival,'Expected coherent classroom retry')
    const retryPublic=actualResponses().filter(x=>x.status===200&&x.request.action==='get'&&x.request.presenceDeviceId===rejoined.presenceDeviceId).at(-1)
    assert.equal(retryPublic?.body.data?.prompt?.id,quiz.prompt.id,'Retry re-reads the new native public prompt')
    assert.notEqual(retryPublic?.request.observePresence,true,'Retry does not repeat presence observation')
    assert.equal(await notes.getByLabel('Personal notes').inputValue(),savedRaceNote,'Interleaved public/private refresh cannot blank the saved note')
    assert.equal(await shared.getByText('Heatmap evidence question',{exact:false}).count(),0,'Do not commit a partially reconciled new prompt')
    secondRead.release()
    const secondPrivate=await checkCompletion(secondRead,'Second scoped private GET')
    assert.equal(secondPrivate.prompt.id,quiz.prompt.id)
    assert.equal(secondPrivate.ownNote,savedRaceNote)
   }catch(error){raceError=error;throw error}
   finally{
    // Release and drain only claimed requests. Never close/unroute an active
    // browser handler, and keep the original assertion if cleanup also fails.
    scopedReadGate=null
    gate.releaseAll()
    try{
     await bounded(Promise.all(gate.slots.filter(slot=>slot.claimed).map(slot=>slot.completion)),'Scoped classroom GET cleanup did not finish')
    }catch(cleanupError){
     if(!raceError)throw cleanupError
     console.error('Scoped classroom GET cleanup after original failure:',cleanupError)
    }
   }
   await shared.getByText('Heatmap evidence question',{exact:false}).waitFor()
   assert.equal(await notes.getByLabel('Personal notes').inputValue(),savedRaceNote)
   await notes.getByRole('button',{name:'Close',exact:true}).click()
   console.log('PASS: native scoped classroom GET publication race retains private note and commits only coherent prompt')
   await rpc(viber,'answer',roomId,quiz.version,{host:false,promptId:quiz.prompt.id,body:'A. One'},null)
   await rpc(viber,'help',roomId,null,{host:false},null)
   const hostHeatmap=await open('metrics-host',1440,900,heatmapUrl)
   const host=hostHeatmap.page
   try{
    await see(host,'Class heatmap')
    const metric=host.getByRole('combobox',{name:'Heatmap metric'})
    await metric.selectOption('response')
    await host.getByRole('button',{name:'viber_actual, Submitted',exact:true}).waitFor()
    await metric.selectOption('assessment')
    const tile=host.getByRole('button',{name:'viber_actual, Correct',exact:true})
    await tile.waitFor()
    assert.equal(await tile.getAttribute('data-state'),'correct')
    await tile.click()
    await host.getByText('Heatmap evidence question',{exact:true}).waitFor()
    await host.getByRole('button',{name:'Acknowledge hand',exact:true}).click()
    await see(host,'Hand acknowledgment sent.')
    await host.getByRole('button',{name:'Back to Vibers',exact:true}).click()
    for(const [width,height] of [[1440,900],[390,844],[844,390]]){
     await host.setViewportSize({width,height})
     await noPageOverflow(host)
     await see(host,'Class heatmap')
     await host.screenshot({path:directory+'/host-heatmap-'+(liveUpdateEnabled?'sync':'standard')+'-'+width+'x'+height+'.png',animations:'disabled'})
    }
   }finally{await hostHeatmap.context.close();await queue}
   const hostEvidence=await rpc(parent,'get',roomId,null,{host:true,viberEvidenceStudentId:viberPerson},null)
   assert.equal(hostEvidence.participants.find(p=>p.studentId===viberPerson).needsHelp,false)
   assert.ok(hostEvidence.viberEvidence.activities.some(a=>a.promptId===quiz.prompt.id&&a.answer==='A. One'))
   await assert.rejects(rpc(viber,'get',roomId,null,{host:false,viberEvidenceStudentId:viberPerson},null),/not_authorized/)
   await assert.rejects(rpc(parent,'get',roomId,null,{host:true,viberEvidenceStudentId:id(990)},null),/not_authorized/)
   await assert.rejects(rpc(parent,'get',id(990),null,{host:true,viberEvidenceStudentId:viberPerson},null),/not_authorized|not_found|missing/i)
   for(const role of ['metrics-viber','metrics-outsider']){
    const unauthorized=await open(role,390,844,heatmapUrl)
    try{
     await see(unauthorized.page,'Classroom access is no longer available.')
     assert.equal(await unauthorized.page.locator('[data-vibers-compact]').count(),0)
     assert.equal(await unauthorized.page.getByText('viber_actual',{exact:true}).count(),0)
    }finally{await unauthorized.context.close();await queue}
   }
   // Return through the public HTML entry and actual server host route;
   // exercise the shared workspace's incumbent ClassroomManager, no iframe.
   const shellFixture=await open('metrics-host',1440,900)
   const shell=shellFixture.page
   const heatmapAuditFailures=[]
   const auditHeatmapControls=async(scope,role,width,height,state)=>{
    const findings=await scope.evaluate(el=>{
     const rows=[]
     for(const control of el.querySelectorAll('button,select,input:not([type="hidden"]),textarea,a[href],[role="button"]')){
      if(control.matches(':disabled,[aria-disabled=true]')||control.closest('[inert],[hidden]')||!control.getClientRects().length||getComputedStyle(control).visibility!=='visible')continue
      control.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
      const r=control.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y)
      rows.push({label:control.getAttribute('aria-label')||control.textContent?.trim()||control.getAttribute('placeholder')||control.tagName,rect:r.toJSON(),hit:!!hit&&control.contains(hit),interceptor:hit?.closest('button,select,input,textarea,a,[role="button"]')?.outerHTML.slice(0,200)||hit?.outerHTML.slice(0,200)})
     }
     return rows
    })
    const blocked=findings.filter(x=>!x.hit||x.rect.width<=0||x.rect.height<=0)
    console.log('HEATMAP TOUCH AUDIT '+JSON.stringify({role,width,height,state,checked:findings.length,blocked}))
    for(const row of blocked)heatmapAuditFailures.push({role,width,height,state,...row})
   }
   try{
    await shell.goto(origin+'/onlineteacherv3?resumeRoom='+roomId)
    const originalHost=shell.locator('#app[data-v3-studio-live="original"][data-v3-session-role="teacher"][data-v3-room-id="'+roomId+'"]')
    await originalHost.waitFor({state:'visible'})
    assert.equal(await originalHost.getAttribute('data-v3-account-id'),parent)
    assert.equal(await shell.locator('#product[data-v3-session-role="teacher"]').count(),0)
    await originalHost.locator('#liveMic').click()
    const originalAudioPanel=originalHost.locator('#v3InlineAudio')
    await originalAudioPanel.frameLocator('iframe').getByRole('region',{name:'Classroom audio',exact:true}).waitFor({state:'visible'})
    await originalAudioPanel.getByRole('button',{name:'Hide microphone controls'}).click()
    // P0 resilience: actual original Studio and SQL-backed registered Viber.
    // Only the disposable browser transport is fault-injected.
    const studioUrl='**/api/onlineteacherv3/studio',nativeUrl='**/api/onlineteacherv3/classroom'
    const responseError=(route,status)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify({ok:false,code:status===403?'ACCESS_DENIED':'TEMPORARILY_UNAVAILABLE',message:'Disposable test response'})})
    let chatFault='hold',chatWrites=0,releaseChat,chatArrived,chatDrained
    const heldChat=new Promise(resolve=>{releaseChat=resolve})
    const enteredChat=new Promise(resolve=>{chatArrived=resolve})
    const drainedChat=new Promise(resolve=>{chatDrained=resolve})
    const chatRoute=async route=>{
     const action=route.request().method()==='POST'?route.request().postDataJSON()?.action:null
     if(action==='chat_list'){
      if(chatFault==='hold'){chatFault='fail';chatArrived();try{await heldChat;await responseError(route,503)}finally{chatDrained()}return}
      if(chatFault==='fail')return responseError(route,503)
      if(chatFault==='deny')return responseError(route,403)
     }
     if(action==='chat_send'){
      chatWrites++
      if(chatFault==='lost-send'){const result=await route.fetch();assert.equal(result.status(),200);chatFault='none';return responseError(route,503)}
     }
     return route.continue()
    }
    await shell.route(studioUrl,chatRoute)
    const chatHint=shell.locator('#v3ChatHint'),chatRows=shell.locator('#v3ChatRows'),chatInput=shell.locator('#v3ChatBody'),chatSend=shell.locator('#v3ChatSend'),chatRetry=shell.locator('#v3ChatRetry'),chatToggle=shell.locator('#v3ChatToggle')
    const chatMessage='P0 classroom resilience fixture message'
    try{
     await shell.bringToFront()
     await originalHost.locator('#liveChat').click()
     await bounded(enteredChat,'Initial chat read did not arrive')
     assert.equal(await chatHint.innerText(),'Loading class chat…')
     assert.equal(await chatSend.isDisabled(),true);assert.equal(await chatInput.isDisabled(),true)
     // Close the old loading panel, open a newer panel, then deliver the old
     // response; the newer panel must retain its own lifecycle and error state.
     await shell.locator('#closeModal').click()
     await originalHost.locator('#liveChat').click()
     await chatHint.getByText(/Class chat unavailable/).waitFor()
     releaseChat();await bounded(drainedChat,'Old chat read did not drain')
     assert.equal(await chatSend.isDisabled(),true)
     assert.match(await chatHint.innerText(),/Class chat unavailable/)
     assert.equal(await chatRows.getByText('No messages yet.',{exact:true}).count(),0)
     chatFault='none';await chatRetry.click()
     await shell.waitForFunction(()=>document.getElementById('v3ChatToggle')?.disabled===false)
     assert.equal(await chatToggle.innerText(),'Enable chat')
     await chatToggle.click()
     await shell.waitForFunction(()=>document.getElementById('v3ChatSend')?.disabled===false)
     await chatInput.fill(chatMessage);chatFault='lost-send'
     await chatSend.click()
     await chatRows.getByText(chatMessage,{exact:false}).waitFor()
     assert.equal(chatWrites,1,'Ambiguous committed send is not replayed')
     assert.match(await chatHint.innerText(),/Action could not be confirmed/)
     assert.equal(await chatInput.inputValue(),chatMessage)
     const received=await rpc(viber,'chat_list',roomId,null,{host:false},null)
     assert.equal(received.messages.filter(x=>x.body===chatMessage).length,1)
     // The separate registered Viber must render the actual canonical message.
     await v.bringToFront()
     await joined.getByRole('button',{name:'Open classroom communication',exact:true}).click()
     const viberChat=joined.getByRole('dialog',{name:'Class chat',exact:true})
     await viberChat.getByText(chatMessage,{exact:true}).waitFor()
     await shell.bringToFront()
     await chatRows.locator('div.stateRow').filter({hasText:chatMessage}).getByRole('button',{name:'Hide',exact:true}).click()
     await chatRows.getByText('Message hidden',{exact:false}).waitFor()
     await v.bringToFront()
     // SQL excludes moderated messages entirely from non-host chat_list.
     // Require the same persisted message ID to be absent on the Viber wire
     // and the previously visible body to disappear from the open panel.
     const hiddenId=received.messages.find(x=>x.body===chatMessage).id
     const hiddenHost=await rpc(parent,'chat_list',roomId,null,{host:true},null)
     assert.equal(hiddenHost.messages.find(x=>x.id===hiddenId)?.hidden,true)
     const hiddenViber=await rpc(viber,'chat_list',roomId,null,{host:false},null)
     assert.equal(hiddenViber.messages.some(x=>x.id===hiddenId),false,'Moderated message must not be returned to Viber')
     await viberChat.getByText(chatMessage,{exact:true}).waitFor({state:'detached'})
     await viberChat.getByRole('button',{name:'Close class chat',exact:true}).click()
     await shell.bringToFront()
     await chatToggle.click()
     await chatHint.getByText('Class chat is paused.',{exact:true}).waitFor()
     assert.equal(await chatSend.isDisabled(),true)
     // A terminal HTTP denial clears the previously visible rows and input.
     chatFault='deny';await chatRetry.click()
     await chatHint.getByText('Class chat access is no longer available.',{exact:true}).waitFor()
     assert.equal(await chatRows.innerText(),'');assert.equal(await chatInput.inputValue(),'')
     assert.equal(await chatSend.isDisabled(),true)
     assert.equal(chatWrites,1)
     await shell.locator('#closeModal').click()
    }finally{releaseChat();await shell.unroute(studioUrl,chatRoute)}
    console.log('PASS: original Studio chat immediate loading, failed initial read, stale panel, committed lost send ACK, separate Viber receipt, hide, pause and terminal denial')
    // Freshly reopen the real participant iframe while only wait_list fails.
    let waitingFault=true
    const waitingRoute=route=>route.request().method()==='POST'&&route.request().postDataJSON()?.action==='wait_list'&&waitingFault?responseError(route,503):route.continue()
    await shell.route(nativeUrl,waitingRoute)
    const originalPeople=shell.frameLocator('#v3HostHeatmap').getByRole('main',{name:'Classroom participants',exact:true})
    try{
     await originalHost.locator('#livePeople').click()
     await originalPeople.getByText('Waiting requests unavailable. Roster shown read-only.',{exact:false}).waitFor()
     await originalPeople.getByRole('button',{name:/^Vibers/}).click()
     await originalPeople.getByText('viber_actual',{exact:true}).waitFor()
     await originalPeople.getByRole('button',{name:/^Waiting/}).click()
     await originalPeople.getByText('Waiting requests are unavailable, not confirmed empty.',{exact:true}).waitFor()
     assert.equal(await originalPeople.getByText('No pending requests.',{exact:true}).count(),0)
     waitingFault=false
     await originalPeople.getByRole('region',{name:'Waiting requests'}).getByRole('button',{name:'Retry',exact:true}).click()
     await originalPeople.getByText('No pending requests.',{exact:true}).waitFor()
     await originalPeople.getByRole('button',{name:/^Vibers/}).click()
     await v.bringToFront()
     await joined.locator('[data-v3-action="raise-hand"]').click()
     await joined.locator('[data-v3-action="lower-hand"]').waitFor()
     await joined.locator('[data-v3-action="lower-hand"]').click()
     await joined.locator('[data-v3-action="raise-hand"]').waitFor()
     assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).participants.find(p=>p.studentId===viberPerson).needsHelp,false)
     await joined.locator('[data-v3-action="raise-hand"]').click()
     await joined.locator('[data-v3-action="lower-hand"]').waitFor()
     await shell.bringToFront()
     const ackButton=originalPeople.getByRole('button',{name:'Acknowledge hand for viber_actual',exact:true})
     await ackButton.waitFor({state:'visible'})
     const ackStart=nativeHttpEvidence.length
     await ackButton.click()
     await originalPeople.getByText('Hand acknowledgment sent.',{exact:true}).waitFor()
     assert.equal(nativeHttpEvidence.slice(ackStart).filter(x=>x.viewer==='metrics-host'&&x.request.action==='ack').length,1)
     assert.equal((await rpc(parent,'get',roomId,null,{host:true},null)).participants.find(p=>p.studentId===viberPerson).needsHelp,false)
     await v.bringToFront();await joined.locator('[data-v3-action="raise-hand"]').waitFor()
     await shell.bringToFront()
     await shell.locator('#closeModal').click()
     await shell.locator('#v3HostHeatmap').waitFor({state:'detached'})
    }finally{await shell.unroute(nativeUrl,waitingRoute)}
    console.log('PASS: original participant iframe partial roster, unknown waiting queue, retry and registered Viber raise/lower/teacher ack')
    await originalHost.locator('#livePeople').click()
    await originalPeople.waitFor({state:'visible'})
    await shell.locator('#closeModal').click()
    await shell.locator('#v3HostHeatmap').waitFor({state:'detached'})
    const originalCanvas=originalHost.locator('#stage')
    for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
      await shell.setViewportSize({width,height})
      const before=await originalCanvas.boundingBox()
      await originalHost.locator('#livePeople').click()
      await originalPeople.waitFor({state:'visible'})
      await originalPeople.getByRole('button',{name:'Heatmap',exact:true}).click()
      const metric=originalPeople.getByRole('combobox',{name:'Heatmap metric'})
      await metric.selectOption('connection')
      await originalPeople.getByText('Class heatmap',{exact:true}).waitFor()
      await auditHeatmapControls(originalPeople,'original-teacher',width,height,'class')
      await metric.selectOption('response')
      await originalPeople.getByRole('button',{name:'viber_actual, Submitted',exact:true}).waitFor()
      await metric.selectOption('assessment')
      const tile=originalPeople.getByRole('button',{name:'viber_actual, Correct',exact:true})
      await tile.waitFor({state:'visible'})
      const assertUnchanged=async label=>{const opened=await originalCanvas.boundingBox();assert.ok(before&&opened&&Math.abs(before.width-opened.width)<=2&&Math.abs(before.height-opened.height)<=2,label+' '+JSON.stringify({width,height,before,opened}))}
      await assertUnchanged('Original heatmap must not resize canvas')
      await noPageOverflow(shell)
      const filename=directory+'/original-host-heatmap-'+(liveUpdateEnabled?'sync':'standard')+'-'+width+'x'+height
      await shell.screenshot({path:filename+'-class.png',animations:'disabled'})
      await tile.click()
      const detail=originalPeople.locator('[aria-label="Selected Viber"]')
      await detail.getByText('Heatmap evidence question',{exact:true}).waitFor()
      await detail.getByText('Activity history',{exact:true}).waitFor()
      await auditHeatmapControls(detail,'original-teacher',width,height,'individual')
      const message=detail.getByRole('button',{name:'Message privately',exact:true})
      assert.equal(await message.isEnabled(),true)
      await assertUnchanged('Original individual evidence must not resize canvas')
      await shell.screenshot({path:filename+'-individual.png',animations:'disabled'})
      await detail.getByRole('button',{name:'Back to Vibers',exact:true}).click()
      await originalPeople.getByText('Class heatmap',{exact:true}).waitFor()
      await tile.click()
      await detail.getByText('Heatmap evidence question',{exact:true}).waitFor()
      await message.click()
      const conversation=shell.frameLocator('#v3HostHeatmap').getByRole('dialog',{name:'Private conversation',exact:true})
      await conversation.getByText('viber_actual · Private',{exact:true}).waitFor()
      await conversation.getByLabel('Private message').waitFor({state:'visible'})
      await auditHeatmapControls(conversation,'original-teacher',width,height,'private-message')
      assert.equal(await originalHost.getAttribute('data-v3-room-id'),roomId)
      await assertUnchanged('Original private messaging must not resize canvas')
      await shell.screenshot({path:filename+'-private-message.png',animations:'disabled'})
      await conversation.getByRole('button',{name:'Close private conversation',exact:true}).click()
      await conversation.waitFor({state:'detached'})
      await originalPeople.getByText('Class heatmap',{exact:true}).waitFor()
      await shell.locator('#closeModal').click()
      await shell.locator('#v3HostHeatmap').waitFor({state:'detached'})
      await originalHost.waitFor({state:'visible'})
      assert.equal(await originalAudioPanel.locator('iframe').count(),1)
      console.log('PASS: original public teacher heatmap, private messaging and unchanged canvas at '+width+'x'+height)
    }
    // Retain full existing independent authorized React component regression,
    // including geometry, private messaging and account revocation.
    // Start in the requested desktop viewport, not the previous original
    // landscape viewport. React's responsive defaults must settle before
    // capturing the pre-interaction canvas baseline.
    await shell.setViewportSize({width:1440,height:900})
    await shell.goto(origin+'/onlineteacherv3/studio?hostRoom='+roomId)
    const workspace=shell.locator('#product[data-v3-session-role="teacher"][data-v3-room-id="'+roomId+'"]')
    await workspace.waitFor({state:'visible'})
    const participants=workspace.getByRole('button',{name:/^Vibers \(/})
    const panel=workspace.getByRole('region',{name:'learners',exact:true})
    const canvas=workspace.getByRole('region',{name:'Teaching canvas',exact:true})
    const slideRail=workspace.getByRole('navigation',{name:'Slide thumbnails',exact:true})
    for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
     try{
     await shell.setViewportSize({width,height})
     // No user-selected rail override in this fixture. Require the actual
     // responsive React state and compact shell state, not an arbitrary sleep
     // or a baseline sampled after opening the heatmap.
     const expectedRail=String(width>=1001),expectedCompact=String(width<=900||height<=540)
     await shell.waitForFunction(({roomId,expectedRail,expectedCompact})=>{
      const root=document.querySelector('#product[data-v3-room-id="'+roomId+'"][data-v3-session-role="teacher"]')
      return root?.getAttribute('data-adaptive-compact')===expectedCompact&&root.querySelector('nav[aria-label="Slide thumbnails"]')?.getAttribute('data-expanded')===expectedRail
     },{roomId,expectedRail,expectedCompact})
     const before=await canvas.boundingBox()
     const beforeRail=await slideRail.getAttribute('data-expanded')
     assert.equal(beforeRail,expectedRail,'Responsive slide rail settles before the heatmap baseline')
     console.log('HEATMAP CANVAS BASELINE '+JSON.stringify({width,height,before,rail:beforeRail,compact:expectedCompact}))
     await participants.click()
     await panel.waitFor()
     await auditHeatmapControls(panel,'compatibility-teacher',width,height,'opened')
     await panel.getByRole('button',{name:'Heatmap',exact:true}).click()
     const metric=panel.getByRole('combobox',{name:'Heatmap metric'})
     await metric.selectOption('connection')
     await panel.getByText('Class heatmap',{exact:true}).waitFor()
     await auditHeatmapControls(panel,'compatibility-teacher',width,height,'class')
     await metric.selectOption('response')
     await panel.getByRole('button',{name:'viber_actual, Submitted',exact:true}).waitFor()
     await metric.selectOption('assessment')
     const tile=panel.getByRole('button',{name:'viber_actual, Correct',exact:true})
     await tile.waitFor({state:'visible'})
     const opened=await canvas.boundingBox()
     assert.equal(await slideRail.getAttribute('data-expanded'),beforeRail,'Opening class heatmap must preserve responsive slide rail state')
     assert.ok(before&&opened&&Math.abs(before.width-opened.width)<=2&&Math.abs(before.height-opened.height)<=2,'Host heatmap must not resize live canvas '+JSON.stringify({width,height,before,opened}))
     await noPageOverflow(shell)
     const filename=directory+'/host-shell-heatmap-'+(liveUpdateEnabled?'sync':'standard')+'-'+width+'x'+height
     await shell.screenshot({path:filename+'-class.png',animations:'disabled'})
     await tile.click()
     const detail=panel.locator('[aria-label="Selected Viber"]')
     await detail.getByText('Heatmap evidence question',{exact:true}).waitFor()
     await detail.getByText('Activity history',{exact:true}).waitFor()
     await auditHeatmapControls(panel,'compatibility-teacher',width,height,'individual')
     await detail.getByRole('button',{name:'Message privately',exact:true}).waitFor({state:'visible'})
     assert.equal(await detail.getByRole('button',{name:'Message privately',exact:true}).isEnabled(),true)
     const individual=await canvas.boundingBox()
     assert.equal(await slideRail.getAttribute('data-expanded'),beforeRail,'Individual evidence must preserve slide rail state')
     assert.ok(individual&&Math.abs(before.width-individual.width)<=2&&Math.abs(before.height-individual.height)<=2,'Individual evidence must not resize live canvas')
     await shell.screenshot({path:filename+'-individual.png',animations:'disabled'})
     await detail.getByRole('button',{name:'Back to Vibers',exact:true}).click()
     await panel.getByText('Class heatmap',{exact:true}).waitFor()
     await tile.click()
     await detail.getByText('Heatmap evidence question',{exact:true}).waitFor()
     await detail.getByRole('button',{name:'Message privately',exact:true}).click()
     const privateConversation=panel.getByRole('dialog',{name:'Private conversation',exact:true})
     await privateConversation.getByText('viber_actual · Private',{exact:true}).waitFor()
     await privateConversation.getByLabel('Private message').waitFor({state:'visible'})
     await auditHeatmapControls(privateConversation,'compatibility-teacher',width,height,'private-message')
     assert.equal(await workspace.getAttribute('data-v3-room-id'),roomId,'Private conversation remains inside the same host room')
     const messageCanvas=await canvas.boundingBox()
     assert.equal(await slideRail.getAttribute('data-expanded'),beforeRail,'Private messaging must preserve slide rail state')
     assert.ok(messageCanvas&&Math.abs(before.width-messageCanvas.width)<=2&&Math.abs(before.height-messageCanvas.height)<=2,'In-place messaging preserves teaching canvas')
     await shell.screenshot({path:filename+'-private-message.png',animations:'disabled'})
     await privateConversation.getByRole('button',{name:'Close private conversation',exact:true}).click()
     await privateConversation.waitFor({state:'detached'})
     await panel.getByText('Class heatmap',{exact:true}).waitFor()
     await panel.getByRole('button',{name:'Close popup',exact:true}).click()
     await panel.waitFor({state:'detached'})
     await workspace.waitFor({state:'visible'})
     assert.equal(await workspace.getByRole('region',{name:'Classroom audio'}).count(),1,'Heatmap navigation retains one incumbent audio mount')
     console.log('PASS: actual shared host class and individual heatmap, canonical evidence and unchanged canvas at '+width+'x'+height)
     }catch(error){
      heatmapAuditFailures.push({role:'compatibility-teacher',width,height,error:String(error)})
      await captureClassroomFailure(shell,'compatibility-heatmap-'+width+'x'+height,error)
      // Keep independent viewport checks running, using the same authorized
      // route and SQL room. Every recorded failure remains fatal at the end.
      await shell.goto(origin+'/onlineteacherv3/studio?hostRoom='+roomId)
      await workspace.waitFor({state:'visible'})
     }
    }
    console.log('CUMULATIVE HEATMAP AUDIT '+JSON.stringify(heatmapAuditFailures))
    await participants.click()
    await panel.waitFor({state:'visible'})
    await shell.evaluate(()=>{window.__fixtureAccountLost=true;window.dispatchEvent(new Event('fixture-account-lost'))})
    await panel.waitFor({state:'detached'})
    await workspace.waitFor({state:'detached'})
    assert.equal(await shell.locator('[data-canonical-classroom]').count(),0,'Account revocation unmounts the canonical frame')
   }catch(error){
    await captureClassroomFailure(shell,'public-host-heatmap',error)
    throw error
   }finally{await shellFixture.context.close();await queue}
   for(const role of ['metrics-viber','metrics-outsider']){
    const unauthorized=await open(role,390,844)
    try{
     const denied=await unauthorized.page.goto(origin+'/onlineteacherv3/studio?hostRoom='+roomId)
     assert.equal(denied.status(),403)
     assert.equal(await unauthorized.page.locator('#product[data-v3-session-role="teacher"]').count(),0)
     const current=await rpc(parent,'get',roomId,null,{host:true},null)
     const promptId=current.presentedPromptId??current.prompt.id
     const forbidden=await unauthorized.page.goto(origin+'/onlineteacherv3/studio?programRoom='+roomId+'&programPrompt='+promptId+'&programRevision='+current.version)
     assert.equal(forbidden.status(),403)
     assert.equal(await unauthorized.page.locator('[data-v3-host-program]').count(),0)
    }finally{await unauthorized.context.close();await queue}
   }
   const wrongRoom=await open('metrics-host',390,844,'?native=1&hostHeatmap=1&room='+id(990))
   try{
    await wrongRoom.page.getByText(/Classroom access is no longer available|Classroom evidence could not sync/).first().waitFor()
    assert.equal(await wrongRoom.page.locator('[data-vibers-compact]').count(),0)
    assert.equal(await wrongRoom.page.getByText('viber_actual',{exact:true}).count(),0)
   }finally{await wrongRoom.context.close();await queue}
   console.log('PASS: actual populated StudioParticipants/ClassroomManager, SQL admission, hand acknowledgment, response/assessment, individual evidence, Viber and outsider denial, three viewport screenshots, public shared host open/close, wrong room and account cleanup')
   const beforeEnd=await rpc(parent,'get',roomId,null,{host:true},null)
   const ended=await rpc(parent,'end',roomId,beforeEnd.version,{host:true},null)
   const endPanel=v.locator('[data-v3-classroom-ended]')
   await endPanel.waitFor()
   const endTimer=endPanel.locator('[aria-label="Elapsed teaching time"]')
   const finalSeconds=ended.sessionMetrics.elapsedSeconds
   assert.ok(ended.sessionMetrics.endedAt&&finalSeconds>=0)
   const formatted=String(Math.floor(finalSeconds/3600)).padStart(2,'0')+':'+String(Math.floor(finalSeconds/60)%60).padStart(2,'0')+':'+String(finalSeconds%60).padStart(2,'0')
   assert.equal(await endTimer.innerText(),formatted)
   assert.match(await endPanel.locator('[aria-label="Registered Vibers"]').innerText(),/^0\s+registered$/)
   await new Promise(resolve=>setTimeout(resolve,1200))
   assert.equal(await endTimer.innerText(),formatted,'Confirmed end must freeze elapsed')
   await v.goto(origin+'/vibeclass/join?room='+roomId+'&resumeRoom='+roomId)
   await v.getByRole('alert').waitFor()
   assert.equal(await joined.count(),0,'Ended room cannot be restored')
   assert.equal(lifecycleRequests.filter(x=>x.action==='join').length,1,'Ended recovery must not register again')
   assertPrivateMetrics()
   console.log('PASS: migrated SQL native browser metrics, late join, duplicate device, departure, reconnect, privacy, confirmed end and three populated viewports')
   console.log('PASS: actual home Return to class, explicit confirmed departure, same-device re-entry and ended recovery denial')
   assert.deepEqual(heatmapAuditFailures,[],'All heatmap viewport and active-control audits must pass')
  }catch(error){
   await captureClassroomFailure(v,'migrated-viber',error)
   throw error
  }finally{await entered.context.close();await queue}
 }finally{fixture=legacyFixture;await migrated.db.close()}

 assert.deepEqual(errors,[],'Browser runtime errors')
 console.log('PASS: actual responsive classroom UI with synthetic authenticated RPC transport, separate learner views, library reuse, draft recovery, slide navigation, board, private workpad, one-tap polls, hand acknowledgement, quiz reveal, offline/reconnect, outsider denial and ended history')
}catch(e){
 for(const c of contexts)for(const p of c.pages()){
  await captureClassroomFailure(p,'remaining-browser',e)
  console.error(p.url(),(await p.locator('body').innerText().catch(()=>'' )).slice(0,3500))
 }
 throw e
}finally{
 await browser.close();await new Promise(ok=>server.close(ok));await fixture.db.close()
}

// Execute the focused shared-renderer regression in the standard mandatory
// classroom pilot, retaining the complete migrated SQL browser suite above.
if(!liveUpdateEnabled)await import('./test-v3-presentation-parity-browser.mjs')
