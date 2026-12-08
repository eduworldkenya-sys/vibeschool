import assert from 'node:assert/strict'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
import {audienceFrame,youtubeVideoId,recordingExtension,CreatorTools,CREATOR_PROTOCOL} from '../lib/onlineteacherv3/creator-tools.mjs'
import {normalizeCreatorFrame} from '../lib/onlineteacherv3/creator-output.ts'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
import {encodeBoard,emptyBoard} from '../components/live-classroom/LiveBoardProtocol.ts'
import {encodeSlide,visualSlideBody} from '../components/live-classroom/LiveSlideProtocol.ts'

const base={enabled:true,ratio:'16:9',scene:'Canvas',branding:true,headline:'Fractions',ticker:'Welcome',content:null}
const board=encodeBoard({...emptyBoard(),objects:[{id:'ruler-1',kind:'diagram',diagram:'ruler',x:20,y:20,w:120,h:40,angle:0,color:'#1865c0',stroke:2}]})
const slide=encodeSlide({title:'One half',body:visualSlideBody(board),notes:'PRIVATE SCRIPT'},1,1)
test('canonical public projection excludes private content and invalid resources',()=>{
  const projected=audienceFrame({...base,notes:'PRIVATE',script:'PRIVATE',content:{kind:'slide',body:slide,notes:'PRIVATE'}})
  assert.equal(projected.content.body,slide)
  assert.ok(!JSON.stringify(projected).includes('PRIVATE'))
  assert.equal(normalizeCreatorFrame(projected).content.slide.title,'One half')
  const withPhoto=encodeBoard({...emptyBoard(),objects:[{id:'photo',kind:'image',x:1,y:1,w:40,h:40,angle:0,color:'#1865c0',stroke:2,preparedImage:{hash:'a'.repeat(64),mime:'image/png',fit:'contain'}}]})
  const publicPhotoSlide=encodeSlide({title:'Selected photo',body:visualSlideBody(withPhoto),notes:'PRIVATE'},1,1)
  const photoFrame=audienceFrame({...base,content:{kind:'slide',body:publicPhotoSlide,ownerBoard:withPhoto}})
  assert.ok(normalizeCreatorFrame(photoFrame).content.slide.body.includes('preparedImage'))
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'slide',body:slide,ownerBoard:withPhoto}}),null)
  const roomPhoto=encodeBoard({...emptyBoard(),objects:[{id:'roomphoto',kind:'image',x:1,y:1,w:40,h:40,angle:0,color:'#1865c0',stroke:2,image:{roomId:'00000000-0000-4000-8000-000000000001',fileId:'00000000-0000-4000-8000-000000000002',fit:'contain'}}]})
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'board',body:roomPhoto}}),null)
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'slide',body:publicPhotoSlide,ownerBoard:roomPhoto}}),null)
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'board',body:board}}).content.body,board)
  const forged='VSLIDE1:'+JSON.stringify({...JSON.parse(slide.slice(8)),notes:'PRIVATE'})
  assert.throws(()=>audienceFrame({...base,content:{kind:'slide',body:forged}}),/Private fields/)
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'slide',body:forged}}),null)
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'board',body:'invalid'}}),null)
  assert.throws(()=>audienceFrame({...base,content:{kind:'local',blob:new Blob(['private'],{type:'text/plain'})}}),/Unsupported audience/)
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'local',blob:new Blob(['private'],{type:'text/plain'})}}),null)
  assert.equal(normalizeCreatorFrame({...base,content:{kind:'asset',reference:{hash:'a'.repeat(64),mime:'application/pdf'},title:'Selected PDF'}}).content.reference.hash,'a'.repeat(64))
  const hidden=audienceFrame({...base,enabled:false,scene:'Presenter',content:{kind:'slide',body:slide}})
  assert.deepEqual(hidden,{enabled:false,ratio:'16:9',scene:'Canvas',branding:false,headline:'',ticker:'',content:null})
})
test('YouTube uses only exact supported hosts and a valid video ID; recording formats stay truthful',()=>{
  for(const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ','https://youtu.be/dQw4w9WgXcQ','https://youtube.com/shorts/dQw4w9WgXcQ','https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'])assert.equal(youtubeVideoId(url),'dQw4w9WgXcQ')
  for(const url of ['https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ','https://youtube.com@evil.example/watch?v=dQw4w9WgXcQ','javascript:alert(1)','https://youtube.com/embed/invalid','https://youtu.be/dQw4w9WgXcQ/extra'])assert.equal(youtubeVideoId(url),null)
  assert.equal(recordingExtension('video/mp4;codecs=avc1'),'mp4')
  assert.equal(recordingExtension('audio/ogg;codecs=opus'),'ogg')
  assert.equal(recordingExtension('audio/webm;codecs=opus'),'webm')
})
test('approved shell binding preserves markup and script count, and fails on anchor drift',()=>{
  const html=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8')
  const bound=bindV3CreatorShell(html)
  const scripts=source=>Array.from(source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi),m=>m[1])
  const before=scripts(html),after=scripts(bound)
  assert.equal(before.length,after.length)
  assert.equal(html.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi,''),bound.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/gi,''))
  assert.equal(before.filter((s,i)=>s!==after[i]).length,1)
  for(const s of after)new Function(s)
  assert.throws(()=>bindV3CreatorShell('<html></html>'),/binding anchor/)
})
function fakeHost(){
  const sent=[],popups=[],listeners=new Map(),callbacks=new Map()
  let nextTimer=0
  const host={location:{origin:'https://vibe.test'},crypto:{randomUUID:()=>crypto.randomUUID()},navigator:{mediaDevices:{}},addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),setInterval:fn=>{callbacks.set(++nextTimer,fn);return nextTimer},clearInterval:id=>callbacks.delete(id),setTimeout:fn=>{callbacks.set(++nextTimer,fn);return nextTimer},clearTimeout:id=>callbacks.delete(id),open:url=>{
    const video={srcObject:null,play:async()=>{}},win={closed:false,location:new URL(url),document:{getElementById:()=>video},focus(){},close(){this.closed=true},postMessage:(message,origin)=>sent.push({win,message,origin})};popups.push(win);return win
  }}
  return {host,sent,popups,listeners,callbacks}
}
test('audience and companion accept only the paired window, nonce and same account',()=>{
  const {host,sent,popups}=fakeHost(),commands=[]
  const tools=new CreatorTools({host,ownerId:'owner',onCompanion:c=>commands.push(c)})
  const out=tools.open(),token=out.location.hash.slice(1)
  const ready={protocol:CREATOR_PROTOCOL,token,type:'ready',mode:'audience',ownerId:'owner'}
  tools.setFrame({...base,content:{kind:'slide',body:slide}})
  tools.onMessage({origin:'https://evil.test',source:out,data:ready})
  tools.onMessage({origin:host.location.origin,source:{},data:ready})
  tools.onMessage({origin:host.location.origin,source:out,data:{...ready,ownerId:'different'}})
  assert.equal(sent.length,0)
  tools.onMessage({origin:host.location.origin,source:out,data:ready})
  assert.equal(sent.at(-1).message.frame.content.body,slide)
  const companion=tools.open('companion'),ct=companion.location.hash.slice(1)
  tools.onMessage({origin:host.location.origin,source:companion,data:{protocol:CREATOR_PROTOCOL,token:ct,type:'ready',ownerId:'owner',mode:'companion'}})
  tools.onMessage({origin:host.location.origin,source:companion,data:{protocol:CREATOR_PROTOCOL,token:'wrong',type:'command',command:'next'}})
  tools.onMessage({origin:host.location.origin,source:companion,data:{protocol:CREATOR_PROTOCOL,token:ct,type:'command',command:'next'}})
  tools.onMessage({origin:host.location.origin,source:companion,data:{protocol:CREATOR_PROTOCOL,token:ct,type:'command',command:'publish-all'}})
  assert.deepEqual(commands,['next'])
  tools.hide();assert.equal(sent.at(-1).message.frame.content,null)
  tools.close();assert.ok(popups.every(p=>p.closed))
})
function stream(surface='window'){
  let stopped=0
  const track={stop(){stopped++},getSettings:()=>({displaySurface:surface}),addEventListener(){}}
  return {getTracks:()=>[track],getVideoTracks:()=>[track],getAudioTracks:()=>[track],stopped:()=>stopped}
}
test('camera permission cancellation releases a late grant; recording requires consent and screen capture is disabled before any permission request',async()=>{
  const {host}=fakeHost();const t=new CreatorTools({host,ownerId:'owner'})
  let grant;host.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{grant=resolve})
  const pending=t.toggleCamera();await t.toggleCamera()
  const late=stream();grant(late);await pending
  assert.equal(t.camera,null);assert.equal(late.stopped(),1)
  host.MediaRecorder=class {}
  await assert.rejects(t.startRecording('mic',false),/Confirm recording permission/)
  const out=t.open()
  t.onMessage({origin:host.location.origin,source:out,data:{protocol:CREATOR_PROTOCOL,token:out.location.hash.slice(1),type:'ready',mode:'audience',ownerId:'owner'}})
  t.setFrame({...base,content:{kind:'slide',body:slide}})
  let displayRequests=0
  host.navigator.mediaDevices.getDisplayMedia=async()=>{displayRequests++;return stream('browser')}
  await assert.rejects(t.startRecording('screen',true),/temporarily unavailable/)
  assert.equal(displayRequests,0)
  assert.equal(t.recording,null)
  assert.equal(t.recordPending,false)
  t.close()
})

test('pending or navigated popups stay tracked without sending data; close disposes both',()=>{
 const {host,sent,popups}=fakeHost(),t=new CreatorTools({host,ownerId:'owner'})
 const audience=t.open(),companion=t.open('companion'),url=companion.location,token=url.hash.slice(1)
 companion.location=new URL('about:blank')
 t.tick()
 assert.equal(t.windows.size,2)
 t.onMessage({origin:host.location.origin,source:companion,data:{protocol:CREATOR_PROTOCOL,token,type:'ready',ownerId:'owner',mode:'companion'}})
 assert.equal(sent.length,0)
 companion.location=url
 t.onMessage({origin:host.location.origin,source:companion,data:{protocol:CREATOR_PROTOCOL,token,type:'ready',ownerId:'owner',mode:'companion'}})
 assert.equal(t.windows.get('companion').ready,true)
 companion.location=new URL('https://other.test/')
 t.tick()
 assert.equal(t.windows.get('companion').ready,false)
 assert.equal(t.windows.size,2)
 t.close()
 assert.ok(popups.every(p=>p.closed))
 assert.equal(t.heartbeat,null)
 assert.equal(t.windows.size,0)
})

test('recording lifecycle releases media on failed stop, ignores stale events, and permits a new recording',async()=>{
 const {host,callbacks}=fakeHost(),exports=[],statuses=[]
 const streams=[],recorders=[]
 host.navigator.mediaDevices.getUserMedia=async()=>{const x=stream();streams.push(x);return x}
 host.MediaRecorder=class {
   static isTypeSupported(){return true}
   constructor(_stream,options){this.state='inactive';this.mimeType=options.mimeType;recorders.push(this)}
   start(){this.state='recording'}
   pause(){this.state='paused';this.onpause?.()}
   resume(){this.state='recording';this.onresume?.()}
   stop(){if(this.failStop)throw Error('stop failed');this.state='inactive'}
 }
 const t=new CreatorTools({host,ownerId:'owner',onRecording:(...args)=>exports.push(args),onStatus:s=>statuses.push(s)})
 await t.startRecording('mic',true)
 const first=recorders[0],firstTimer=t.recordTimer
 assert.equal(t.pauseRecording(),true);assert.equal(first.state,'paused')
 assert.equal(t.resumeRecording(),true);assert.equal(first.state,'recording')
 first.failStop=true;t.stopRecording()
 assert.equal(t.recording,null);assert.equal(t.recordTimer,null)
 assert.equal(callbacks.has(firstTimer),false);assert.equal(streams[0].stopped(),1)
 assert.match(statuses.at(-1),/could not be finalized/)
 await t.startRecording('camera',true)
 const second=recorders[1],secondTimer=t.recordTimer
 first.ondataavailable({data:new Blob(['stale'])});first.onstop();first.onerror()
 assert.equal(t.recording,second);assert.equal(t.recordTimer,secondTimer);assert.equal(callbacks.has(secondTimer),true)
 second.ondataavailable({data:new Blob(['valid'],{type:'video/webm'})});t.stopRecording();second.onstop()
 await Promise.resolve()
 assert.equal(exports.length,1);assert.equal(exports[0][0].size,5);assert.equal(exports[0][2].source,'camera')
 assert.ok(exports[0][2].durationMs>=0);assert.equal(streams[1].stopped(),1)
 second.onstop();assert.equal(exports.length,1)
 t.close()
})
test('closing creator after stop but before export suppresses private media delivery',async()=>{
 const {host}=fakeHost(),exports=[]
 host.navigator.mediaDevices.getUserMedia=async()=>stream()
 host.MediaRecorder=class {
  static isTypeSupported(){return true}
  constructor(){this.state='inactive';this.mimeType='audio/webm'}
  start(){this.state='recording'}
  stop(){this.state='inactive'}
 }
 const t=new CreatorTools({host,ownerId:'owner',onRecording:(...args)=>exports.push(args)})
 await t.startRecording('mic',true)
 const r=t.recording;r.ondataavailable({data:new Blob(['private'])});t.stopRecording();r.onstop();t.close()
 await Promise.resolve()
 assert.equal(exports.length,0)
})

test('private preview is transient, duration excludes paused time, and close discards preview',async()=>{
 const {host}=fakeHost();let now=1000;host.performance={now:()=>now}
 host.navigator.mediaDevices.getUserMedia=async()=>stream()
 host.MediaRecorder=class {
  static isTypeSupported(){return true}
  constructor(){this.state='inactive';this.mimeType='audio/webm'}
  start(){this.state='recording'}
  pause(){this.state='paused';this.onpause?.()}
  resume(){this.state='recording';this.onresume?.()}
  stop(){this.state='inactive'}
 }
 const t=new CreatorTools({host,ownerId:'owner'})
 await t.startRecording('mic',true)
 now=2000;assert.equal(t.recordingDurationMs(),1000)
 t.pauseRecording();now=5000;assert.equal(t.recordingDurationMs(),1000)
 t.resumeRecording();now=6500;assert.equal(t.recordingDurationMs(),2500)
 const r=t.recording;r.ondataavailable({data:new Blob(['local'],{type:'audio/webm'})});t.stopRecording();r.onstop()
 assert.equal(t.recordingDurationMs(),0)
 const preview=t.getRecordingPreview()
 assert.equal(preview.blob.size,5);assert.equal(preview.metadata.durationMs,2500)
 assert.equal(preview.metadata.source,'mic')
 t.discardRecordingPreview();assert.equal(t.getRecordingPreview(),null)
 await t.startRecording('mic',true)
 const r2=t.recording;r2.ondataavailable({data:new Blob(['private'])});t.stopRecording();r2.onstop()
 assert.ok(t.getRecordingPreview());t.close();assert.equal(t.getRecordingPreview(),null)
})

test('discarding a private preview before deferred export prevents delivery',async()=>{
 const {host}=fakeHost(),exports=[]
 host.navigator.mediaDevices.getUserMedia=async()=>stream()
 host.MediaRecorder=class {
  static isTypeSupported(){return true}
  constructor(){this.state='inactive';this.mimeType='audio/webm'}
  start(){this.state='recording'}
  stop(){this.state='inactive'}
 }
 const t=new CreatorTools({host,ownerId:'owner',onRecording:(...args)=>exports.push(args)})
 await t.startRecording('mic',true)
 const r=t.recording;r.ondataavailable({data:new Blob(['private'])});t.stopRecording();r.onstop()
 assert.ok(t.getRecordingPreview());t.discardRecordingPreview()
 await Promise.resolve()
 assert.equal(t.getRecordingPreview(),null);assert.equal(exports.length,0)
 t.close()
})
test('a final recorder flush that exceeds the hard byte cap never exports a partial file',async()=>{
 const {host,callbacks}=fakeHost(),exports=[],statuses=[],media=stream()
 host.navigator.mediaDevices.getUserMedia=async()=>media
 host.MediaRecorder=class {
  static isTypeSupported(){return true}
  constructor(){this.state='inactive';this.mimeType='audio/webm'}
  start(){this.state='recording'}
  stop(){this.state='inactive'}
 }
 const t=new CreatorTools({host,ownerId:'owner',onRecording:(...args)=>exports.push(args),onStatus:x=>statuses.push(x)})
 await t.startRecording('mic',true)
 const r=t.recording,timer=t.recordTimer
 const oneMiB=new Blob([new Uint8Array(1024*1024)],{type:'audio/webm'})
 const exactlyLimit=new Blob(Array(100).fill(oneMiB),{type:'audio/webm'})
 assert.equal(exactlyLimit.size,100*1024*1024)
 r.ondataavailable({data:exactlyLimit})
 assert.equal(r.state,'inactive')
 // The browser can emit a final non-empty chunk after stop was requested.
 r.ondataavailable({data:new Blob(['overflow'],{type:'audio/webm'})});r.onstop()
 await Promise.resolve()
 assert.equal(t.recording,null);assert.equal(t.recordTimer,null)
 assert.equal(callbacks.has(timer),false);assert.equal(media.stopped(),1)
 assert.equal(t.getRecordingPreview(),null);assert.equal(exports.length,0)
 assert.match(statuses.at(-1),/No oversized or partial file was exported/)
 t.close()
})


test('Studio cues move locally while a room cue request is in flight', async () => {
  const source = readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js', import.meta.url), 'utf8')
  const start = source.indexOf('const v3ShowProgramLocal=showProgram')
  const end = source.indexOf('const v3RenderToolsLocal=renderTools')
  assert.ok(start >= 0 && end > start)
  const styles = new Map()
  const cue = { style: { setProperty: (name, value) => styles.set(name, value) } }
  const page = {
    clientWidth: 800, clientHeight: 400,
    getBoundingClientRect: () => ({ left: 50, top: 25, width: 400, height: 200 }),
  }
  const host = { querySelector: () => page }
  const requests = []
  let completeRequest, failRequest
  const failures = []
  let now = 1000
  let timerId = 0
  const timers = new Map()
  const context = {
    showProgram() {}, studioMode: 'live', view: 'program', programCue: 'pointer',
    v3RoomId: () => 'room', v3CuePrompt: 'prompt', v3CueBusy: false, v3CueAt: 0,
    session: { paused: false }, programBlank: false,
    Date: { now: () => now },
    setTimeout(callback, delay) {
      timers.set(++timerId, { callback, delay })
      return timerId
    },
    $: id => id === 'programStage' ? host : cue,
    uStatus: message => failures.push(message),
    v3LiveCall(action, payload) {
      requests.push({ action, ...payload })
      return new Promise((resolve, reject) => { completeRequest = resolve; failRequest = reject })
    },
  }
  runInNewContext(source.slice(start, end), context)
  context.showProgram()
  const first = host.onpointermove({ clientX: 150, clientY: 75 })
  assert.equal(styles.get('--px'), '25%')
  assert.equal(styles.get('--py'), '25%')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].x, 250)
  assert.equal(requests[0].y, 250)
  await host.onpointermove({ clientX: 350, clientY: 175 })
  assert.equal(styles.get('--px'), '75%')
  assert.equal(styles.get('--py'), '75%')
  assert.equal(requests.length, 1)
  now += 30 // Time already spent in flight counts toward the 75 ms interval.
  completeRequest()
  await first
  assert.equal(styles.get('--px'), '75%', 'A late acknowledgement cannot move the local cue backward')
  assert.equal(timers.size, 1)
  await host.onpointermove({ clientX: 370, clientY: 185 })
  assert.equal(timers.size, 1)
  const [id, next] = timers.entries().next().value
  assert.equal(next.delay, 45, 'Only the remaining start-to-start interval is scheduled')
  timers.delete(id)
  now += next.delay
  const dispatch = next.callback()
  assert.equal(requests.length, 2)
  assert.equal(requests[1].x, 800)
  assert.equal(requests[1].y, 800)
  completeRequest()
  await dispatch

  context.programCue = 'spotlight'
  context.v3CuePrompt = null
  await host.onpointerdown({ pointerType: 'touch', clientX: 650, clientY: -25 })
  assert.match(styles.get('background'), /circle 56(?:\.0+)?px at/)
  assert.equal(styles.get('--px'), '100%')
  assert.equal(styles.get('--py'), '0%')
  assert.equal(requests.length, 2, 'A missing prompt suppresses the remote update')

  context.v3CuePrompt = 'prompt'
  context.v3CueAt = 0
  const failed = host.onpointermove({ clientX: 250, clientY: 125 })
  failRequest(new Error('Cue sync refused'))
  await failed
  assert.deepEqual(failures, ['Cue sync refused'])
  assert.equal(context.programCue, 'spotlight')
  assert.equal(styles.get('--px'), '50%')
  assert.equal(styles.get('--py'), '50%')

  await host.onpointermove({ clientX: 330, clientY: 165 })
  const [expiredId, expired] = timers.entries().next().value
  timers.delete(expiredId)
  now += expired.delay
  context.session.paused = true
  await expired.callback()
  assert.equal(requests.length, 3, 'Pausing discards a queued position')
  context.showProgram()
  assert.equal(context.programCue, 'none')

  // Private rehearsal and preview must use the same normalized geometry
  // without invoking any live room transport, even at 50% zoom.
  context.studioMode='rehearse'
  context.view='preview'
  context.programCue='spotlight'
  context.showProgram()
  assert.match(styles.get('background'), /circle 56px at/)
  await host.onpointerdown({pointerType:'touch',clientX:150,clientY:175})
  assert.equal(styles.get('--px'),'25%')
  assert.equal(styles.get('--py'),'75%')
  assert.equal(requests.length,3)
  // Preparation shares the same geometry with its draft overlay.
  const draft=runInNewContext('({size:v3SizeSpotlight,place:v3PlaceCue})',context)
  draft.size(page,cue,'--sx','--sy')
  draft.place(page,cue,{clientX:350,clientY:75},'--sx','--sy')
  assert.match(styles.get('background'), /circle 56px at var\(--sx/)
  assert.equal(styles.get('--sx'),'75%')
  assert.equal(styles.get('--sy'),'25%')
  // A slow request consumes the whole scheduling interval. A pending update
  // must dispatch immediately after completion, never overlap the request.
  context.studioMode='live'
  context.view='program'
  context.session.paused=false
  context.programCue='pointer'
  context.v3CueAt=0
  context.showProgram()
  const slow=host.onpointermove({clientX:150,clientY:75})
  await host.onpointermove({clientX:350,clientY:175})
  assert.equal(requests.length,4)
  now+=75
  completeRequest()
  await slow
  assert.equal(timers.size,0)
  assert.equal(requests.length,5)
  assert.equal(requests[4].x,750)
  assert.equal(requests[4].y,750)
  completeRequest()
  await Promise.resolve()
})

test('V3 sender cadence, transport delay and coalescing regression', async () => {
  await import('./test-v3-pointer-latency-browser.mjs')
})


test('all direct classroom joins use the existing compact modal; both discovery aliases keep compact geometry',()=>{
  const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
  const panelCode=source.slice(source.indexOf('function v3OpenJoinPanel('),source.indexOf('const v3PopupStyle='))
  const joinCode=source.slice(source.indexOf('join=function(id){'),source.indexOf('const v3InspectorLocal='))
  const room='00000000-0000-4000-8000-000000000009'
  const events=[]
  const frame={dataset:{},contentWindow:{location:{pathname:'/vibeclass/classroom-panel'}},addEventListener(type,fn){assert.equal(type,'load');this.loaded=fn}}
  const context={join:null,window:{__v3Account:{id:'account'}},location:{origin:'https://vibeschool.co.ke',assign(){assert.fail('Direct join must not navigate away from the shell')}},$:id=>id==='v3JoinPanel'?frame:null,
    modal:(title,body)=>{assert.equal(title,'Join Class');assert.match(body,/id="v3JoinPanel"/);events.push('modal')},v3HideNavigationForModal(){},
    classroomJoinHref:id=>'/vibeclass/join?room='+id,parseClassroomInvitation:raw=>raw===room?room:null,v3RoomId:()=>room,inviteModal:()=>events.push('invite'),toast:message=>events.push(message)}
  runInNewContext(panelCode+';'+joinCode,context)
  context.join(room)
  assert.deepEqual(events,['modal'])
  assert.equal(frame.src,'/vibeclass/join?room='+room)
  for(const pathname of ['/onlineteacherv3/classroom-panel','/vibeclass/classroom-panel','/vibeclass/classroom-panel/']){
    frame.contentWindow.location.pathname=pathname;frame.loaded();assert.equal(frame.dataset.roomView,'false')
  }
  frame.contentWindow.location.pathname='/vibeclass/join';frame.loaded();assert.equal(frame.dataset.roomView,'true')
  context.join('invalid');assert.match(events.at(-1),/authorized/)
  context.join('own-live');assert.equal(events.at(-1),'invite')
  context.window.__v3Account=null;context.join(room)
  assert.match(frame.src,/classroom-panel\?room=/)
  assert.equal(events.at(-1),'modal')
})

test('host roster actions use canonical admission and hand RPC, suppress duplicates and stale room results',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('const v3RosterActions=new Set()'),end=source.indexOf('peopleModal=async function(){',start)
 assert.ok(start>=0&&end>start)
 const room='room',student='student',session={roomId:room},calls=[]
 let finish,fail
 const context={session,studioMode:'live',v3RoomId:()=>context.session.roomId,v3NativeHostCall(action,payload){calls.push({action,...payload});return new Promise((resolve,reject)=>{finish=resolve;fail=reject})}}
 runInNewContext(source.slice(start,end),context)
 const pending=context.v3RosterAction('wait_decide',student,true,room,session)
 assert.equal(await context.v3RosterAction('wait_decide',student,false,room,session),false)
 assert.equal(calls.length,1)
 assert.equal(calls[0].admit,true)
 finish({decided:true})
 assert.equal(await pending,true)
 const ack=context.v3RosterAction('ack',student,undefined,room,session)
 assert.deepEqual(calls[1],{action:'ack',roomId:room,studentId:student})
 context.session={roomId:'other'}
 finish({})
 assert.equal(await ack,false)
 assert.equal(await context.v3RosterAction('ack',student,undefined,room,session),false)
 context.session=session
 const rejected=context.v3RosterAction('ack',student,undefined,room,session)
 fail(Error('refused'))
 await assert.rejects(rejected,/refused/)
 const retry=context.v3RosterAction('ack',student,undefined,room,session)
 finish({})
 assert.equal(await retry,true)
})

test('canonical host heatmap projection retains only authorized evidence and rejects wrong scope',async()=>{
 const {hostParticipantSnapshot,hostWaitingSnapshot}=await import('../lib/onlineteacherv3/participant-panel.ts')
 const {liveResponseOutcome}=await import('../lib/live/learnerActivity.ts')
 const room='00000000-0000-4000-8000-000000000009',student='00000000-0000-4000-8000-000000000010',promptId='00000000-0000-4000-8000-000000000011'
 const prompt={id:promptId,kind:'quiz',body:'Choose\nA. One\nB. Two',answerKey:'A. One',revealed:true}
 const participant={studentId:student,name:'Viber',needsHelp:true,answer:'A. One',connection:'recent',privateNote:'private',messages:['private']}
 const row={id:room,mode:'open',teacher:true,status:'active',version:1,participants:[participant],prompt,history:[prompt]}
 const projected=hostParticipantSnapshot(row,room)
 assert.equal(projected.participants[0].observedAttendanceSeconds,null)
 assert.equal(projected.participants[0].needsHelp,true)
 assert.equal(liveResponseOutcome(projected.currentPrompt,projected.participants[0].answer),'correct')
 assert.equal('privateNote' in projected.participants[0],false)
 assert.equal('messages' in projected.participants[0],false)
 assert.equal(hostParticipantSnapshot({...row,participants:[{...participant,answer:null,connection:'departed'}]},room).participants[0].connection,'unknown')
 for(const patch of [{teacher:false},{id:student},{mode:'tuition'},{status:'ended'},{participants:[participant,participant]},{participants:[{...participant,answer:undefined}]}])assert.throws(()=>hostParticipantSnapshot({...row,...patch},room))
 assert.deepEqual(hostWaitingSnapshot({roomId:room,requests:[{studentId:student,name:'Viber',privateNote:'private'}]},room),[{studentId:student,name:'Viber'}])
 assert.throws(()=>hostWaitingSnapshot({roomId:student,requests:[]},room))
})
test('host heatmap opens only the confirmed account and room and disposes on close',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('peopleModal=async function(){'),end=source.indexOf('chatModal=async function(){',start)
 assert.ok(start>=0&&end>start)
 const room='00000000-0000-4000-8000-000000000009',session={roomId:room},overlay={hidden:false},frame={isConnected:true,remove(){this.isConnected=false}}
 const account={id:'host'},events=[]
 let tick
 const context={peopleModal:null,session,studioMode:'live',window:{__v3Account:account},user:account,isRoomId:id=>id===room,v3RoomId:()=>context.session.roomId,modal:(title,body)=>events.push({title,body}),$:id=>id==='v3HostHeatmap'?frame:id==='overlay'?overlay:null,MutationObserver:class{observe(){}disconnect(){events.push('disconnected')}},setInterval:fn=>{tick=fn;return 1},clearInterval:()=>events.push('cleared')}
 runInNewContext(source.slice(start,end),context)
 assert.equal(context.v3OpenHostHeatmap(room,{}),false)
 assert.equal(context.v3OpenHostHeatmap('wrong',session),false)
 void context.peopleModal()
 assert.match(events[0].body,/studio\/participants\?room=/)
 assert.match(events[0].body,/view=roster/)
 assert.match(events[0].body,/Open microphone controls/)
 assert.doesNotMatch(events[0].body,/v3WaitingRows|v3ClassHeatmap/)
 overlay.hidden=true;tick()
 assert.equal(frame.isConnected,false)
 assert.ok(events.includes('cleared'))
 context.window.__v3Account={id:'other'}
 assert.equal(context.v3OpenHostHeatmap(room,session),false)
})


test('confirmed teacher start preserves preparation and defers live UI and audio to shared handoff',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('beginLive=async function(name,access'),end=source.indexOf('presentCurrent=async function',start)
 assert.ok(start>=0&&end>start)
 const roomId='00000000-0000-4000-8000-000000000009',calls=[]
 let response={id:roomId,version:1,title:'Prepared lesson',status:'active',discoveryVisibility:'public'}
 const context={beginLive:null,v3StartBusy:false,studioMode:'prepare',session:null,surface:'slides',program:null,programBlank:false,view:'draft',programCue:'none',v3RoomId:()=>context.session?.roomId||null,isRoomId:id=>id===roomId,v3LiveCall:async(action,payload)=>{calls.push(action);assert.equal(payload.discoveryVisibility,'public');return response},v3ResetRoster:()=>calls.push('reset'),$:id=>id==='v3InlineAudio'?{remove:()=>calls.push('remove old audio')}:null,v3CloseRefresh:()=>calls.push('close refresh'),toast:()=>{},save:()=>{throw Error('legacy save')},updateMode:()=>{throw Error('legacy chrome')},v3StartRoster:()=>{throw Error('legacy presence')},v3OpenClassControls:()=>{throw Error('legacy audio')}}
 runInNewContext(source.slice(start,end),context)
 await context.beginLive('Prepared lesson','waiting','public')
 assert.equal(context.session.roomId,roomId);assert.equal(context.studioMode,'live');assert.equal(context.view,'draft')
 assert.deepEqual(calls,['start','reset','remove old audio','close refresh'])
 await assert.rejects(context.beginLive('Prepared lesson','waiting','public'),/already starting or live/)
 assert.equal(calls.filter(x=>x==='start').length,1)
 context.session=null;context.studioMode='prepare';response={...response,id:'invalid'}
 await assert.rejects(context.beginLive('Prepared lesson','waiting','public'),/not acknowledged/)
 assert.equal(context.session,null);assert.equal(context.studioMode,'prepare')
})


test('material wrapper saves reusable preparation before native start and leaves room revision to continuity',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/studio-materials-shell.js',import.meta.url),'utf8')
 const start=source.indexOf('const v3PreviousBegin=beginLive'),end=source.indexOf("window.addEventListener('pagehide'",start)
 assert.ok(start>=0&&end>start)
 const calls=[];let saved=true,ready=true,started=true
 const context={beginLive:async()=>{calls.push('start');if(!started)throw Error('native refused')},v3EnsureMaterial:async()=>{calls.push('ensure');return ready},v3SaveMaterial:async force=>{calls.push('save material');assert.equal(force,true);return saved},v3LiveCall:()=>{throw Error('competing room workspace command')}}
 runInNewContext(source.slice(start,end),context)
 await context.beginLive('Prepared','waiting','unlisted',()=>calls.push('confirmed'))
 assert.deepEqual(calls,['ensure','save material','start','confirmed'])
 calls.length=0;saved=false
 await assert.rejects(context.beginLive('Prepared','waiting','unlisted',()=>calls.push('confirmed')),/Save the prepared lesson/)
 assert.deepEqual(calls,['ensure','save material'])
 calls.length=0;saved=true;started=false
 await assert.rejects(context.beginLive('Prepared','waiting','unlisted',()=>calls.push('confirmed')),/native refused/)
 assert.deepEqual(calls,['ensure','save material','start'])
 calls.length=0;ready=false
 await assert.rejects(context.beginLive('Prepared','waiting','unlisted',()=>calls.push('confirmed')),/Save the prepared lesson/)
 assert.deepEqual(calls,['ensure'])
})
