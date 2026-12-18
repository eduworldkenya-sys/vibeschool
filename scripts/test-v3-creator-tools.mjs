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
 const roomId='00000000-0000-4000-8000-000000000009',accountId='00000000-0000-4000-8000-000000000008',calls=[]
 const account={id:accountId}
 let response={id:roomId,teacher:true,mode:'open',version:1,title:'Prepared lesson',status:'active',discoveryVisibility:'public'}
 let changeAccount=false
 const context={beginLive:null,v3StartBusy:false,studioMode:'prepare',session:null,surface:'slides',program:null,programBlank:false,view:'draft',programCue:'none',window:{__v3Account:account},user:account,v3RoomId:()=>context.session?.roomId||null,isRoomId:id=>id===roomId||id===accountId,v3LiveCall:async(action,payload)=>{calls.push(action);assert.equal(payload.discoveryVisibility,'public');if(changeAccount)context.window.__v3Account={id:roomId};return response},v3ResetRoster:()=>calls.push('reset'),$:id=>id==='v3InlineAudio'?{remove:()=>calls.push('remove old audio')}:null,v3CloseRefresh:()=>calls.push('close refresh'),toast:()=>{},save:()=>{throw Error('legacy save')},updateMode:()=>{throw Error('legacy chrome')},v3StartRoster:()=>{throw Error('legacy presence')},v3OpenClassControls:()=>{throw Error('legacy audio')}}
 runInNewContext(source.slice(start,end),context)
 await context.beginLive('Prepared lesson','waiting','public')
 assert.equal(context.session.roomId,roomId);assert.equal(context.studioMode,'live');assert.equal(context.view,'draft')
 assert.deepEqual(calls,['start','reset','remove old audio','close refresh'])
 await assert.rejects(context.beginLive('Prepared lesson','waiting','public'),/already starting or live/)
 assert.equal(calls.filter(x=>x==='start').length,1)
 context.session=null;context.studioMode='prepare';const valid=response
 for(const patch of [{id:'invalid'},{teacher:false},{mode:'tuition'},{status:'paused'},{status:'ended'},{version:Number.MAX_SAFE_INTEGER+1}]){
  response={...valid,...patch}
  await assert.rejects(context.beginLive('Prepared lesson','waiting','public'),/not acknowledged/)
  assert.equal(context.session,null);assert.equal(context.studioMode,'prepare')
 }
 response=valid;changeAccount=true
 await assert.rejects(context.beginLive('Prepared lesson','waiting','public'),/account changed/)
 assert.equal(context.session,null);assert.equal(context.studioMode,'prepare')
 assert.equal(context.v3StartBusy,false)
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


// Package 01: exercise the real authenticated HTTP/controller projection with
// independently bound principals. RPC replies are scripted authority evidence,
// not a second lifecycle implementation. The migrated SQL/browser Pilot remains
// the integration gate for membership mutations and actual component mounting.
test('Package 01: independent principals retain canonical roles, admission, presence and revocation',async()=>{
 const {handleClassroomRequest,classroomRpcError}=await import('../lib/onlineteacherv3/classroom-commands.ts')
 const {hostParticipantSnapshot}=await import('../lib/onlineteacherv3/participant-panel.ts')
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
 const hostAccount=id(1),hostPerson=id(2),viberAccount=id(3),viberPerson=id(4),room=id(5),device=id(6),otherRoom=id(7),promptId=id(8)
 const origin='https://classroom.example',queue=[],calls=[]
 const host={accountId:hostAccount,personId:hostPerson,username:'host_actual'}
 const viber={accountId:viberAccount,personId:viberPerson,username:'viber_actual'}
 const metrics=count=>({teachingStartedAt:'2026-12-08T12:00:00Z',endedAt:null,sampledAt:'2026-12-08T12:00:10Z',elapsedSeconds:10,registeredParticipantCount:count})
 const participant={studentId:viberPerson,name:'viber_actual',needsHelp:false,answer:null,connection:'recent'}
 const prompt={id:promptId,kind:'quiz',body:'Question',revealed:false,answerKey:'PRIVATE KEY'}
 const snapshot=(teacher,count,extra={})=>({id:room,mode:'open',title:'Package 01',teacher,status:'active',version:1,participants:count?[participant]:[],prompt,sessionMetrics:metrics(count),...extra})
 const expect=(principal,action,target,payload,response,version=null)=>queue.push({principal,action,target,payload,response,version})
 async function request(principal,action,fields={},expectedId=principal.accountId){
  const req=new Request(origin+'/api/onlineteacherv3/classroom',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({expectedId,action,...fields})})
  const response=await handleClassroomRequest(req,origin,true,async()=>({...principal,invoke:async(action,target,version,payload)=>{
   const expected=queue.shift();assert.ok(expected,'unexpected RPC')
   calls.push([principal.accountId,action,target,version,payload])
   assert.equal(principal.accountId,expected.principal.accountId)
   assert.deepEqual([action,target,version,payload],[expected.action,expected.target,expected.version,expected.payload])
   if(expected.response instanceof Error)throw expected.response
   return expected.response
  }}))
  const body=await response.json();assert.equal(response.headers.get('cache-control'),'private, no-store')
  assert.equal(queue.length,0,'expected authority calls must be consumed')
  if(response.ok)assert.deepEqual(body.identity,{personId:principal.personId,username:principal.username})
  return {status:response.status,...body}
 }
 const viberScope={host:false,presenceDeviceId:device}
 expect(host,'start',null,{host:true,mode:'open',groupId:null,title:'Package 01',discoveryVisibility:'unlisted'},snapshot(true,0))
 const started=await request(host,'start',{title:'Package 01'})
 assert.equal(started.status,200);assert.equal(started.data.roomId,room);assert.equal(started.data.role,'teacher');assert.equal(started.data.phase,'hosting')
 assert.equal(started.data.sessionMetrics.registeredParticipantCount,0)
 expect(viber,'wait_request',room,{host:false},{status:'pending'})
 const waiting=await request(viber,'wait_request',{roomId:room})
 assert.equal(waiting.data.phase,'pending');assert.equal('capabilities' in waiting.data,false);assert.equal('sessionMetrics' in waiting.data,false)
 expect(viber,'wait_status',room,{host:false},{status:'pending'})
 assert.equal((await request(viber,'join',{roomId:room,presenceDeviceId:device})).code,'ADMISSION_REQUIRED')
 expect(host,'get',room,{host:true},snapshot(true,0))
 expect(host,'wait_list',room,{host:true},{requests:[{studentId:viberPerson,name:'viber_actual',requestedAt:'2026-12-08T12:00:00Z',email:'PRIVATE'}]})
 const roster=await request(host,'wait_list',{roomId:room})
 assert.deepEqual(roster.data.requests,[{studentId:viberPerson,name:'viber_actual',requestedAt:'2026-12-08T12:00:00Z'}])
 expect(host,'get',room,{host:true},snapshot(true,0))
 expect(host,'wait_decide',room,{host:true,studentId:viberPerson,admit:true},{decided:true})
 assert.equal((await request(host,'wait_decide',{roomId:room,studentId:viberPerson,admit:true})).data.decided,true)
 expect(viber,'wait_status',room,{host:false},{status:'admitted'})
 assert.equal((await request(viber,'wait_status',{roomId:room})).data.phase,'admitted')
 expect(host,'get',room,{host:false,presenceDeviceId:device},snapshot(true,0))
 assert.equal((await request(host,'get',{roomId:room,presenceDeviceId:device})).data.sessionMetrics.registeredParticipantCount,0)
 expect(viber,'wait_status',room,{host:false},{status:'admitted'})
 expect(viber,'join',room,viberScope,snapshot(false,1,{ownNote:'PRIVATE NOTE'}))
 const registered=await request(viber,'join',{roomId:room,presenceDeviceId:device})
 assert.equal(registered.data.phase,'registered');assert.equal(registered.data.role,'viber');assert.equal(registered.data.roomId,started.data.roomId)
 assert.equal(registered.data.sessionMetrics.registeredParticipantCount,1)
 assert.equal(registered.data.capabilities.admit,false);assert.equal(registered.data.capabilities.end,false);assert.equal(registered.data.capabilities.leave,true)
 assert.equal(registered.data.prompt.answerKey,null);assert.equal('participants' in registered.data,false);assert.equal('ownNote' in registered.data,false)
 const hostRow=snapshot(true,1)
 expect(host,'get',room,{host:false,presenceDeviceId:device},hostRow)
 const hostRead=await request(host,'get',{roomId:room,presenceDeviceId:device})
 assert.equal(hostRead.data.role,'teacher');assert.equal(hostRead.data.sessionMetrics.registeredParticipantCount,registered.data.sessionMetrics.registeredParticipantCount)
 assert.equal(hostRead.data.participants[0].studentId,viberPerson)
 assert.equal(hostParticipantSnapshot(hostRow,room).participants[0].studentId,viberPerson)
 expect(viber,'get',room,{host:true},snapshot(false,1))
 assert.equal((await request(viber,'end',{roomId:room,version:1})).code,'ACCESS_DENIED')
 expect(viber,'get',room,viberScope,snapshot(false,1))
 expect(viber,'get',room,{...viberScope,observePresence:true},snapshot(false,1))
 assert.equal((await request(viber,'get',{roomId:room,presenceDeviceId:device,observePresence:true})).data.sessionMetrics.registeredParticipantCount,1)
 expect(viber,'get',room,viberScope,snapshot(false,1))
 expect(viber,'leave',room,viberScope,{left:true})
 assert.equal((await request(viber,'leave',{roomId:room,presenceDeviceId:device})).data.phase,'left')
 expect(host,'get',room,{host:false,presenceDeviceId:device},snapshot(true,0))
 assert.equal((await request(host,'get',{roomId:room,presenceDeviceId:device})).data.sessionMetrics.registeredParticipantCount,0)
 expect(viber,'wait_status',room,{host:false},{status:'admitted'})
 expect(viber,'join',room,viberScope,snapshot(false,1))
 assert.equal((await request(viber,'join',{roomId:room,presenceDeviceId:device})).data.roomId,room)
 assert.equal((await request(viber,'get',{roomId:room,presenceDeviceId:device},hostAccount)).code,'ACCOUNT_CHANGED')
 expect(viber,'get',otherRoom,viberScope,snapshot(false,1))
 assert.equal((await request(viber,'get',{roomId:otherRoom,presenceDeviceId:device})).code,'ROOM_MISMATCH')
 expect(viber,'get',room,viberScope,classroomRpcError({code:'42501',message:'PRIVATE'}))
 const revoked=await request(viber,'get',{roomId:room,presenceDeviceId:device})
 assert.equal(revoked.status,403);assert.equal(revoked.code,'ACCESS_DENIED');assert.equal('data' in revoked,false)
 assert.equal(calls.filter(c=>c[1]==='start').length,1)
 assert.equal(calls.filter(c=>c[1]==='join').length,2,'initial registration and explicit return only')
})


/*
CLASSROOM CAPABILITY CONSERVATION REGISTER — Master 7524899747 / 7524900798
Baseline main 7b6fb107ad00a73f3049ada69aadf9e0eab04736; adaptive candidate #2436.
V1 entry app/onlineteacherv1/page.tsx mounts LiveClassroom; old join redirects
to canonical /vibeclass/join. V2 app/onlineteacherv2/route.ts serves standalone
VibeClass-Pro.html with connect-src none; its demo controls are references,
NOT live authority or evidence of real service operation. V3 HTML preparation
is bound by lib/onlineteacherv3/creator-shell-binding.js and other incumbent
bindings; actual native host and admitted Viber use LiveClassroom -> VibeClassRoom
-> CanonicalClassroom. VIBER.md sections 3–6 are normative. No role is inferred
from account type or UI. SQL/RPC/permission contracts remain final authority.

Fields: ID | capability (reference surface) | existing canonical source/access |
roles (T=host, V=registered Viber, G=guest; scoped means existing permission)
| adaptive destination | evidence status | cumulative positive / negative test.
B = historical #2433 exact-head migrated browser/SQL evidence (not adaptive pass);
S = source-present; actual native reachability/behavior still requires proof;
P = preparation-only, verify outside live if applicable;
D = demo-only/unavailable/deferred, do not enable or silently delete;
I = institution-specific compatibility, outside standalone navigation.
Prior #2433 Pilot run 48103010597, Creator Tools 48103010642. #2436 prior
78ddba22 Pilot 48116227091 fails actual Slides toggle hit target; EVERY applicable
row is pending fresh adaptive acceptance. Register records audit, not certification.

C01 | Start, title, visibility (V1 launch; V2 beginLive demo; V3 Go Live) | classroom-commands.ts, creator-shell-binding.js, continuity-shell-binding.js | T scoped | existing pre-class launch | B | actual start once, unlisted/public, deny forged host and wrong account.
C02 | Discovery/invitation/join (V1 redirect; V2 join demo; V3 Join Class) | JoinPanel.tsx, live-feed.mjs, discovery-shell-binding.js, v3-join-route.mjs | G discover, authenticated eligible V | existing Join/Invite sheet | B | signed-out continuation, exact room, denied/private/ended path.
C03 | Admission request/wait/admit/deny (V2 peopleModal demo) | NativeClassroomAdmission, runClassroomCommand, vibe_live_command, ClassroomManager | T decide; V request | Vibers/Waiting sheet and V waiting screen | B | pending != registered, approval auto-entry, deny/revocation; no duplicate membership.
C04 | Identity/roles/access | readV3Account, classroom-commands.ts, room_participant_key, native entries | T/V verified | header + existing entry | B | two accounts/person IDs, forged role, wrong room/account, no school-role dependency.
C05 | Presence/count/timer/connection | LiveClassroom, NativeSessionMetricsDisplay, SQL sessionMetrics/presence | T/V count, T scoped roster | compact header/dock | B | count before/after join, duplicate device, visible observation, elapsed/freeze; no attendance inference or private roster for V.
C06 | Browse/return/reload/reconnect/leave | continuity-shell-binding.js, NativeClassroomAdmission, LiveClassroom | T/V own session | header Browse and dock Leave/Return | B | one start/join, explicit leave same-device return, account change cleanup, ended/expired denial.
C07 | End/pause/resume | LiveClassroom act, VibeClassRoom decision dialog, vibe_live_command | T scoped, V receives state | dock + confirmation/More | B end; S pause/resume adaptive reachability | real pause/resume/end, reject V/stale/offline actions.
C08 | Roster/search/sort/invite/waiting/hand ack | ClassroomManager compact via VibeClassRoom Vibers popup | T only | single Vibers panel | B | actual populated roster, wait decision and ack, search/sort, no V/outsider roster.
C09 | Class heatmap connection/response/assessment | ClassroomManager compact Heatmap, same participants/currentPrompt, learnerActivity.ts | T only | Vibers > Heatmap | B baseline native click and tiles; adaptive pending | connection/response/assessment correct denominator, stale neutral, no unrelated data, unchanged canvas.
C10 | Individual heatmap/history/attendance/evidence | ClassroomManager Selected Viber, LiveClassroom loadViberEvidence, StudioParticipants | T own authorized room+participant | Vibers > tile > Selected Viber > Back to Vibers | B baseline individual evidence; adaptive path pending | choose actual tile in live host panel, evidence scoped, one-step back, message in place; deny V/outsider/wrong room/participant.
C11 | Private messaging from roster/heatmap | LivePrivateChat via VibeClassRoom privateViber, VibeChat authority | T/V authorized conversation | Vibers detail Message or communication | B legacy fixture and source; live adaptive reachability pending | send/reply/back in place, no cross-room/private leakage.
C12 | Mic/mute/speaking permission/raise/lower/ack | LiveVoice, MeshLiveVoice, ViberVoicePanel, ClassroomManager, vibe_live_mesh/command | T grant/revoke; V permitted capture/hand | persistent mic/hand dock; Vibers roster permission | B | two browser audio, mute/revoke/network/end cleanup; no automatic capture/ungranted speech.
C13 | Class chat/moderation/group discussion | LiveClassChat, LiveBreakoutDiscussion, VibeChat | T/V scoped, T moderation | Chat communication sheet | B chat; S breakout reachability | real message/send/hide/toggle/report, group scope; no unauthorized group or private content.
C14 | Private question/reply | LiveClassroom learnerTool ask, referenceCommunication questions | V ask own, T scoped answer | Questions tab | B | actual question and reply; other V cannot read.
C15 | Private notes/scratchpad/workbook | LiveClassroom notes/work, LiveWorkbook | T private presenter notes; V own notes/work | Notes tab and Canvas/More workpad | B | save/reopen own notes, workbook submission; no draft/answer leakage.
C16 | Prepared slides/create/duplicate/delete/reorder/undo | LiveClassroom slide editor, VibeCanvasSlide, approved HTML slideMenu | T private | preparation Slides drawer | S/B draft and slides | actual edit/save/reopen, undo/delete; V cannot alter draft or receive unpublished slide.
C17 | Slide formatting/theme/layout/text size | VibeCanvasSlide, LiveSlideBodyEditor, LiveSlideProtocol, EditableSlideCanvas compatibility | T private | contextual Tools/design | S; #2427 conversion/theme defect deferred | lossless rich text/layout/theme, no unsupported conversion or private publication.
C18 | Preview/rehearsal/mic test/teacher vs Viber preview | LiveStudioRehearsal, PrivateViberPreview, VibePresentationControls, HTML enterRehearsal | T private | preparation/More Preview | B private preview; S complete rehearsal parity | no session publication/capture after rehearsal, preview public projection only, #2427 assessment projection unresolved.
C19 | Present/previous/next/reveal/blank/return prepared | VibePresentationControls, LiveClassroom presentSlide, LiveSlideProtocol | T publish; V read | canvas delivery controls/Slides | B | ACK before public update, blank/restore, stale/wrong role denial, private notes/key excluded.
C20 | Follow Live/Explore/Return to Live/slide history | LiveClassroom LessonNavigation, LiveReadingSurface, referenceModes | V own view; T public navigation | compact canvas modes + slides drawer | B | follow/independent/return actual sync; V cannot move public program.
C21 | Fullscreen/fit/zoom/pan/scroll/orientation | LiveClassroom focus/localZoom, CanonicalClassroom stage | T/V own view | canvas/contextual Tools and dock | B baseline geometry; adaptive failure open | click all actual hit targets 320x640/390x844/844x390/desktop, restore fit, no stage resize by panels, keyboard/Escape.
C22 | Whiteboard pages/create/share/update/undo/redo | LiveObjectBoard, LiveBoardProtocol, LiveClassroom publishBoard, LivePresentedBoard | T private/edit/share; V read | Slides/Whiteboard drawer + contextual board tools | B | actual board edit/ACK/public update, no private draft leak, no stale overwrite.
C23 | Pointer/spotlight/blank cue | LiveCueSurface, presentation_cue, creator-shell-binding.js | T publish; V view | floating/contextual canvas tools | B cue; S adaptive latency | actual pointer/spotlight coordinate+clear, pause/blank/ended/no wrong prompt, V cannot publish.
C24 | Handwriting/drawing/object collaboration | LiveStageInk, LiveObjectBoard, canonical ink revision/grant | T grant/review; V only authorized contribution or private draft | contextual Draw/Canvas | B ink; S all collaboration paths | actual grant/revoke, proposal/review, private work, no unauthorized shared write.
C25 | Instruments/interactive models/diagrams/science | TeachingModelPicker, TeachingToolModels.mjs, LiveAdjustableDiagram, LiveScienceSimulation, LiveMultiDiagram | T share/edit; V permitted explore | contextual Tools/Models | B selected models; S full catalog | actual model insert/update and remote projection, deny wrong prompt/write.
C26 | Activities/quiz/poll/exercise/answer/reveal | LiveSlideAssessmentEditor, LivePreparedAssessment, LiveClassroom activity callbacks, vibe_live_command | T launch/reveal/finish; V answer | Tools/Activity and canvas activity | B | actual answer, heatmap/evidence, no unrevealed key, invalid/late answer denial.
C27 | Lesson flow/private teaching guidance/activity clock | LiveDeliveryTimers, LiveClassroom flowPanel, AdaptiveTeachingCue, studioMinutes | T private settings; V published clock | More/Lesson flow and shared clock | S/B selected timers; #2427 duration mapping deferred | real planned timing/phase, preserve clock, exclude private flow/notes from V.
C28 | Class files/PDF/photos/resources | LiveClassFiles, LiveFilePresentation, LiveResourcePicker, LiveStudioFiles, LiveSlidePhotos, private storage authority | T share; V authorized read | Resources drawer/More | B selected uploads/sharing; S complete native access | authorized share/reopen, private/unshared/wrong room denied, no cross-account signed URL.
C29 | Reusable library/import/export/print/material save | LiveTeachingLibrary, LivePresentationImport, LiveSlidePowerPoint/PdfImport/PrintPreview, studio-portable.ts, studio-materials-shell.js | T owner | private preparation library | P/B saved material; S full import/export | existing format roundtrip, revision ACK, invalid files fail closed, no parallel material storage.
C30 | Teleprompter/private script | creator-shell-binding.js v3Prompt*, approved HTML promptPanel | T private | private preparation/authorized live contextual tool only if supported | S; #2427 privacy/reachability unresolved | prove actual host entry, sentence/slide behavior, no V script disclosure; do not silently assert live availability.
C31 | Creator output/companion/recording | CreatorOutput, creator-tools.mjs, creator-shell-binding.js, Studio resources | T consent/scoped | existing private creator Tools/More if supported | P/B isolated creator browser; S actual live reachability | pair exact window/account, media cleanup, explicit consent, private preview; no automatic stream/record.
C32 | Camera/teacher sticker | LiveClassroom TeacherSticker local capture; V2/V3 media demo reference | T local only as supported | contextual More if authorized | S; remote video not proven | permission denial/cleanup, no camera by default, never infer remote broadcast.
C33 | Session summary/archive/reflection/follow-up | EndedTeacherWorkspace, archive-shell-binding.js, studio-commands.ts, canonical archive SQL | T owner; V own ended lesson | confirmed End -> existing summary/Past classes | B archive baseline; fresh adaptive end path pending | end once, archived attendance/delivery, owner-only reflection/assignment, V own history.
C34 | Institutional plan/tuition/school/homeschool/independent study | LiveLessonReview, LiveIndependentStudy, ScheduledBookingContext, V1 learners/schedule | existing institutional authority only | preserve existing scoped routes, not standalone role grant | I | institutional regression unchanged, no cross-mode authority.
C35 | Prototype-only admit-all, fake demo Vibers/role switches/local simulated responses | V2/V3 raw peopleModal/activityModal/learner demo branches | none in real room | no live placement unless canonical approved implementation exists | D | no synthetic attendance, fake response or role-switch authority in live classroom.
C36 | Unsupported or unconfirmed remote media/narration/reactions/third-party streaming | HTML resource/media tools and existing creator output are evidence of subset only | no new permission | record separately, preserve supported existing paths | D/S | owner decision and actual service proof required before feature claim; no new feature expansion.
C37 | V1 marketplace/scheduled bookings, V3 discovery/publishing/social | OnlineMarketplace, scheduling-shell-binding.js and existing product routes | existing product permissions | Browse outside classroom | I/P outside relocation scope | retain route continuity; no embedding whole platform in live shell.

Cumulative acceptance: A identity/lifecycle/audio; B slides/fit/whiteboard/cues;
C communication/roster/class and individual heatmap; D activities/resources/private
notes; E preparation/creator/archive. Every completed group retains previous
real browser assertions at exact head. Status only changes to verified on actual
public entry / SQL-backed role interaction evidence at corrected candidate, not
on source marker, fabricated fixture values, or historical workflow green.
*/

// Preserve the actual host roster projection used by the heatmap. This is a
// contract regression, not a replacement for the actual browser tile/detail,
// private-message and authorized evidence RPC checks.
test('capability C09/C10: heatmap roster retains separate canonical identities and fails closed across rooms',async()=>{
 const {hostParticipantSnapshot,hostWaitingSnapshot}=await import('../lib/onlineteacherv3/participant-panel.ts')
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
 const room=id(10),first=id(11),second=id(12),foreign=id(13),promptId=id(14)
 const prompt={id:promptId,kind:'quiz',body:'One question',answerKey:'A',revealed:true}
 const base={id:room,teacher:true,mode:'open',status:'active',version:4,prompt,history:[prompt],participants:[
  {studentId:first,name:'Same name',needsHelp:true,answer:'A',connection:'recent',observedAttendanceSeconds:12,privateNote:'private first'},
  {studentId:second,name:'Same name',needsHelp:false,answer:null,connection:'interrupted',observedAttendanceSeconds:3,privateNote:'private second'}
 ]}
 const result=hostParticipantSnapshot(base,room)
 assert.deepEqual(result.participants.map(p=>[p.studentId,p.needsHelp,p.answer,p.connection,p.observedAttendanceSeconds]),[
  [first,true,'A','recent',12],[second,false,null,'interrupted',3]
 ])
 assert.equal(result.participants.some(p=>'privateNote' in p),false)
 assert.equal(result.activityActive,true)
 assert.throws(()=>hostParticipantSnapshot(base,foreign),/LIVE_ACCESS_REVOKED/)
 assert.throws(()=>hostParticipantSnapshot({...base,teacher:false},room),/LIVE_ACCESS_REVOKED/)
 assert.throws(()=>hostParticipantSnapshot({...base,participants:[base.participants[0],base.participants[0]]},room),/INVALID_RESPONSE/)
 assert.throws(()=>hostWaitingSnapshot({roomId:foreign,requests:[]},room),/INVALID_RESPONSE/)
})


test('Studio live entry requires matching account, room and acknowledged current private draft before mode handoff',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('function v3StudioLiveEntry('),end=source.indexOf('beginLive=async function',start)
 assert.ok(start>=0&&end>start)
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
 const accountId=id(1),roomId=id(2),foreign=id(3)
 const account={id:accountId},draft={slides:[{title:'Prepared lesson',notes:'PRIVATE SCRIPT'}],boardPages:['Private board'],slideIndex:0,boardPage:0}
 const ctx={account:accountId,id:roomId,revision:1,saved:JSON.stringify(draft),conflict:false}
 const session={id:roomId,roomId,version:2,endedAt:null,paused:false}
 let latest=draft,current=true,invalidDraft=false
 const context={window:{__v3Account:account},user:account,studioMode:'live',session,isRoomId:x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x),v3RoomId:()=>context.session.roomId,v3ContinuityDraft:ctx,v3ContinuityDraftSaving:null,v3ContinuityDraftCurrent:c=>current&&c===ctx,v3ContinuityDraftPayload:()=>{if(invalidDraft)throw Error('private draft invalid');return latest}}
 runInNewContext(source.slice(start,end),context)
 const entry=()=>context.v3StudioLiveEntry(accountId,roomId)
 const result=entry()
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{mode:'live',role:'teacher',accountId,roomId,roomVersion:2,draftRevision:1})
 assert.equal(Object.isFrozen(result),true)
 assert.equal(JSON.stringify(result).includes('PRIVATE'),false)
 assert.equal(context.v3StudioLiveEntry(accountId,foreign),null)
 assert.equal(context.v3StudioLiveEntry(foreign,roomId),null)
 for(const [target,key,value] of [[context,'studioMode','prepare'],[context,'user',{id:foreign}],[context.window,'__v3Account',{id:foreign}],[session,'id',foreign],[session,'endedAt',1],[session,'version',-1],[session,'version',Number.MAX_SAFE_INTEGER+1],[ctx,'account',foreign],[ctx,'id',foreign],[ctx,'revision',0],[ctx,'revision',1.5],[ctx,'conflict',true],[context,'v3ContinuityDraftSaving',Promise.resolve(true)],[ctx,'saved','unacknowledged']]){
  const previous=target[key];target[key]=value;assert.equal(entry(),null,key);target[key]=previous
 }
 current=false;assert.equal(entry(),null);current=true
 invalidDraft=true;assert.equal(entry(),null);invalidDraft=false
 latest={...draft,slideIndex:1};assert.equal(entry(),null,'An edit during the save must not disappear in mode switch')
 ctx.saved=JSON.stringify(latest);ctx.revision=2;session.paused=true
 assert.equal(entry().draftRevision,2,'Confirmed paused recovery retains the same session')
})

test('in-place Studio hides pre-ACK chrome without dropping the recovery state',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('function v3StudioActivated('),end=source.indexOf('function v3StudioLiveEntry(',start)
 assert.ok(start>=0&&end>start)
 const context={studioMode:'live',view:'program',session:{endedAt:null},v3RoomId:()=> 'room',v3ContinuityIsActive:()=>false}
 runInNewContext(source.slice(start,end),context)
 const draw=()=>[context.studioMode,context.view]
 assert.equal(context.v3StudioActivated(),false)
 assert.deepEqual(context.v3WithPreparationChrome(draw),['prepare','draft'])
 assert.equal(context.studioMode,'live');assert.equal(context.view,'program')
 assert.throws(()=>context.v3WithPreparationChrome(()=>{throw Error('draw')}),/draw/)
 assert.equal(context.studioMode,'live');assert.equal(context.view,'program')
 context.v3ContinuityIsActive=()=>true
 assert.equal(context.v3StudioActivated(),true)
 assert.deepEqual(context.v3WithPreparationChrome(draw),['live','program'])
 context.session.endedAt=1
 assert.equal(context.v3StudioActivated(),false)
})
test('original Studio starts one roster and rejects stale, ended and revoked responses',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('function v3RosterCurrent('),end=source.indexOf("window.addEventListener('pagehide',v3StopRoster)",start)
 assert.ok(start>=0&&end>start)
 const account={id:'owner'},roomId='room',calls=[],timers=[]
 let response={id:roomId,teacher:true,mode:'open',version:2,status:'active'},release
 const context={session:{version:1,paused:false},studioMode:'live',window:{__v3Account:account},user:account,v3ContinuityActive:{},v3RosterGeneration:0,v3RosterTimer:0,v3RosterBusy:false,v3RosterKnown:false,v3CuePrompt:null,crypto:{randomUUID:()=> 'device'},v3StudioActivated:()=>!!context.v3ContinuityActive,v3RoomId:()=>roomId,v3RequireRoom:()=>roomId,v3TrackVersion:r=>context.session.version=r.version,v3NativeHostCall:async()=>{calls.push('get');if(release)await release;return response},v3LiveCall:async()=>{calls.push('wait');return {requests:[]}},v3ApplyRoster:()=>calls.push('apply'),v3ResetRoster:()=>{context.v3RosterGeneration++;context.v3RosterTimer=0;context.v3RosterBusy=false},v3StopRoster:()=>{calls.push('stop');context.v3ResetRoster()},v3CloseRefresh:()=>calls.push('close'),updateMode:()=>calls.push('mode'),finishSession:async()=>calls.push('archive'),$:()=>null,setInterval:fn=>{timers.push(fn);return timers.length},document:{activeElement:null},uStatus:()=>{},renderLiveInspector:()=>{}}
 runInNewContext(source.slice(start,end),context)
 context.v3StartRoster();context.v3StartRoster()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(timers.length,1);assert.deepEqual(calls,['get','wait','apply'])
 let resolve;release=new Promise(r=>{resolve=r})
 const old=timers[0]()
 context.v3StopRoster();context.session={version:1,paused:false};resolve();await old;release=null
 assert.equal(calls.filter(x=>x==='apply').length,1)
 context.v3StartRoster();await new Promise(r=>setImmediate(r))
 assert.equal(timers.length,2)
 response={...response,version:3,status:'ended'}
 await timers[1]()
 assert.equal(context.v3ContinuityActive,null)
 assert.equal(calls.filter(x=>x==='archive').length,1)
 assert.equal(calls.filter(x=>x==='wait').length,2)
 context.v3StartRoster();assert.equal(timers.length,2)
 context.v3ContinuityActive={};context.session={version:1,paused:false}
 response={...response,status:'active',teacher:false}
 context.v3StartRoster();await new Promise(r=>setImmediate(r))
 assert.equal(context.v3ContinuityActive,null)
 assert.equal(calls.filter(x=>x==='apply').length,2)
})

test('native host get fails closed on wrong role, room or missing authority',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('async function v3NativeHostCall('),end=source.indexOf('async function v3LiveCall(',start)
 assert.ok(start>=0&&end>start)
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
 const account={id:id(1)},room=id(2),person=id(3),other=id(4)
 let status=200,body={ok:true,identity:{personId:person},data:{roomId:room,role:'teacher',mode:'open',version:3,status:'active',phase:'hosting'}}
 const context={window:{__v3Account:account},user:account,isRoomId:x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x),fetch:async()=>({status,ok:status===200,json:async()=>body})}
 runInNewContext(source.slice(start,end),context)
 const get=()=>context.v3NativeHostCall('get',{roomId:room})
 assert.equal((await get()).teacher,true)
 const valid=body
 for(const patch of [{role:'viber'},{roomId:other},{version:-1},{status:'unverified'}]){
  body={...valid,data:{...valid.data,...patch}}
  await assert.rejects(get(),{code:'STATE_UNVERIFIED'})
 }
 body={...valid,identity:null};await assert.rejects(get(),{code:'STATE_UNVERIFIED'})
 status=403;body={ok:false};await assert.rejects(get(),{code:'ACCESS_DENIED'})
})


// Group A regression: run the actual original Teacher IIFE functions.
function groupASetup(){
 const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
 const binding=read('../lib/onlineteacherv3/creator-shell-binding.js'),continuity=read('../lib/onlineteacherv3/continuity-shell-binding.js'),material=read('../lib/onlineteacherv3/studio-materials-model.mjs'),original=read('../app/onlineteacherv3/VibeSchool-Pro-Universal.html')
 const extract=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b)}
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
 const account={id:id(1)},roomId=id(2),slideId=id(3),quizId=id(4),returnedId=id(5)
 const question='VSLIDEASK1:'+JSON.stringify({kind:'quiz',question:'Choose one',options:['One','Two']})
 const notes='VSLIDENOTES1:'+JSON.stringify({text:'PRIVATE_NOTES',assessment:{body:question,option:1,explanation:'PRIVATE_EXPLANATION'}})
 const slide={title:'Prepared',body:question,diagram:'none',theme:'paper',layout:'wide',font:'normal',number:1,total:1}
 const slidePrompt={id:slideId,kind:'teach',body:'VSLIDE1:'+JSON.stringify(slide),revealed:false,answerKey:null,position:1}
 const quizPrompt={id:quizId,kind:'quiz',body:'Choose one\nA. One\nB. Two',answerKey:'B. Two',revealed:false,position:2}
 const local={id:'private-id',title:'Prepared',body:'',theme:'paper',layout:'text',size:'normal',diagram:'none',objects:[],ink:[],v3Canvas:{...slide},v3StoredNotes:notes,notes:'PRIVATE_NOTES'}
 let room={id:roomId,teacher:true,mode:'open',status:'active',version:8,presentedPromptId:slideId,presentationBlank:false,prompt:slidePrompt,history:[slidePrompt]}
 const messages=[],calls=[],buttons={}
 const clear=()=>{for(const b of Object.values(buttons))b.isConnected=false;for(const k of Object.keys(buttons))delete buttons[k]}
 const sandbox={window:{__v3Account:account},user:account,studioMode:'live',session:{version:8,paused:false,lastSlide:null,activity:null,quizzes:0},surface:'slides',deck:{slides:[local]},presentationDeck:{slides:[local]},view:'program',program:{kind:'slide',slide:{id:local.id,objects:[]},v3TeachingPrompt:{id:slideId,roomId}},programBlank:false,programCue:'pointer',v3CuePrompt:slideId,v3PresentBusy:false,creatorContent:null,launchQuiz:null,activityModal:null,resumeLastSlide:null,structuredClone,esc:String,
  v3RoomId:()=>roomId,isRoomId:x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x),cur:()=>sandbox.deck.slides[0],v3TextForMaterial:String,
  v3TrackVersion:r=>{sandbox.session.version=Math.max(sandbox.session.version,r.version)},v3BoardDetach:()=>{},v3CloseRefresh:()=>{},switchSurface:x=>{sandbox.surface=x},updateMode:()=>{},syncOutput:()=>{},logEvent:()=>{},toast:x=>messages.push(x),uStatus:()=>{},crypto:{randomUUID:()=>id(9)},
  modal:(_title,_body,footer)=>{clear();for(const k of ['confirmQuiz','refreshActivity','finishActivity'])if(footer.includes('id="'+k+'"'))buttons[k]={isConnected:true,disabled:false}},
  document:{getElementById:k=>buttons[k]||null},closeModal:clear}
 const invoke=fn=>{sandbox.v3LiveCall=async(action,payload)=>{calls.push({action,payload});return fn(action,payload)}}
 invoke(async action=>{if(action==='get'||action==='activity_get')return room;throw Error('Unexpected '+action)})
 const code=original.match(/function pubSlide\(s\)\{[^\n]+\}/)[0]+'\n'+material.replace(/^export \{[^\n]*\}\s*$/m,'')+'\n'+extract(continuity,'function v3ContinuityProgram(room){','// Fresh ordinary publication')+'\n'+extract(binding,'let v3ActivityBusy=false','function v3HideNavigationForModal(){')+'\n'+extract(binding,'function v3LastTeachingPrompt(room){','// Persistent private teleprompter')
 runInNewContext(code,sandbox)
 const activityRoom=(revealed=false)=>({...room,version:room.version+1,prompt:{...quizPrompt,revealed},presentedPromptId:quizId,history:[slidePrompt,{...quizPrompt,revealed}]})
 return {sandbox,account,roomId,slideId,quizId,returnedId,question,notes,slide,slidePrompt,quizPrompt,local,calls,buttons,messages,getRoom:()=>room,setRoom:r=>{room=r},activityRoom,invoke}
}
test('Group A D1: canonical private key resolves only a matching published slide',()=>{
 const t=groupASetup(),s=t.sandbox
 assert.equal(s.v3ActivityDraft(t.getRoom()).answerKey,'B. Two')
 assert.doesNotMatch(JSON.stringify(s.program),/PRIVATE_|answerKey/)
 s.view='draft';assert.equal(s.v3ActivityDraft(t.getRoom()).answerKey,'B. Two')
 s.view='program';t.local.v3StoredNotes='VSLIDENOTES1:'+JSON.stringify({text:'private',assessment:{body:'wrong',option:1,explanation:''}})
 assert.equal(s.v3ActivityDraft(t.getRoom()),null)
 t.local.v3StoredNotes=t.notes;t.local.v3Canvas={...t.slide,title:'Edited'}
 assert.equal(s.v3ActivityDraft(t.getRoom()),null)
 t.local.v3Canvas={...t.slide};s.program.v3TeachingPrompt.id=t.quizId
 assert.equal(s.v3ActivityDraft(t.getRoom()),null)
})
test('Group A D1: legacy public quiz redaction remains; mismatched private options denied',()=>{
 const t=groupASetup(),s=t.sandbox
 t.local.objects=[{kind:'quiz',label:'Legacy question',type:'Quiz',options:['One','Two'],answer:2,explanation:'PRIVATE'}]
 s.program.slide=s.pubSlide(t.local)
 assert.equal(s.program.slide.objects[0].answer,undefined)
 assert.equal(s.v3ActivityDraft(t.getRoom()).answerKey,'B. Two')
 t.local.objects[0].options=['One','Changed'];assert.equal(s.v3ActivityDraft(t.getRoom()),null)
})
test('Group A D2: start and reveal use the acknowledged activity, not the previous slide',async()=>{
 const t=groupASetup(),s=t.sandbox
 t.invoke(async(action,payload)=>{
  if(action==='get'||action==='activity_get')return t.getRoom()
  if(action==='activity_start'){assert.equal(payload.answerKey,'B. Two');t.setRoom(t.activityRoom());return t.getRoom()}
  if(action==='activity_end'){t.setRoom(t.activityRoom(true));return t.getRoom()}
  throw Error(action)
 })
 await s.launchQuiz();assert.ok(t.buttons.confirmQuiz);await t.buttons.confirmQuiz.onclick()
 assert.equal(s.program.v3RestoredPrompt,t.quizId);assert.equal(s.session.activity.promptId,t.quizId);assert.equal(s.v3CuePrompt,t.quizId)
 assert.equal(s.programCue,'none');assert.equal(s.session.quizzes,1);assert.doesNotMatch(JSON.stringify(s.program),/answerKey|PRIVATE_/)
 assert.ok(t.buttons.finishActivity);await t.buttons.finishActivity.onclick()
 assert.equal(s.program.v3RestoredRevision,t.getRoom().version);assert.equal(t.getRoom().prompt.revealed,true)
 assert.equal(t.calls.filter(x=>x.action==='activity_start').length,1);assert.equal(t.calls.filter(x=>x.action==='activity_end').length,1)
})
test('Group A D2: wrong acknowledgment preserves old program; retry and lost ACK reconcile',async()=>{
 const t=groupASetup(),s=t.sandbox
 let lost=false
 t.invoke(async action=>{
  if(action==='get'||action==='activity_get')return t.getRoom()
  if(action==='activity_start'){if(lost){t.setRoom(t.activityRoom());throw Error('Lost ACK')}return {...t.activityRoom(),id:t.quizId}}
  throw Error(action)
 })
 await s.launchQuiz();const button=t.buttons.confirmQuiz;await button.onclick()
 assert.equal(button.disabled,false);assert.equal(s.program.v3TeachingPrompt.id,t.slideId);assert.equal(s.session.quizzes,0)
 lost=true;await button.onclick()
 assert.equal(s.program.v3RestoredPrompt,t.quizId);assert.equal(s.session.quizzes,1)
 assert.equal(t.calls.filter(x=>x.action==='activity_start').length,2)
})
test('Group A D2: edited selection and changed account deny stale confirmation',async()=>{
 const t=groupASetup(),s=t.sandbox
 await s.launchQuiz();const button=t.buttons.confirmQuiz
 t.local.v3Canvas={...t.slide,title:'Edited'};await button.onclick()
 assert.equal(t.calls.filter(x=>x.action==='activity_start').length,0);assert.equal(button.disabled,false)
 s.window.__v3Account={id:t.quizId};await button.onclick()
 assert.equal(t.calls.filter(x=>x.action==='activity_start').length,0)
})
test('Group A D3: cold return reuses exact historical public snapshot, never edited draft',async()=>{
 const t=groupASetup(),s=t.sandbox
 t.setRoom(t.activityRoom(true));s.session.version=t.getRoom().version;s.program=s.v3ContinuityProgram(t.getRoom())
 s.deck.slides=[{id:'unrelated',title:'PRIVATE_CHANGED_DRAFT'}]
 t.invoke(async(action,payload)=>{
  if(action==='get')return t.getRoom()
  if(action==='publish_slide'){
   assert.equal(payload.slide.body,t.slidePrompt.body);assert.equal(payload.number,1);assert.equal(payload.total,1)
   const p={...t.slidePrompt,id:t.returnedId,position:3}
   t.setRoom({...t.getRoom(),version:t.getRoom().version+1,prompt:p,presentedPromptId:p.id,history:[...t.getRoom().history,p]})
   throw Error('Lost ACK')
  }
  throw Error(action)
 })
 await s.resumeLastSlide()
 assert.equal(s.program.v3RestoredPrompt,t.returnedId);assert.equal(s.session.activity,null);assert.equal(s.v3CuePrompt,t.returnedId)
 assert.equal(t.calls.filter(x=>x.action==='publish_slide').length,1);assert.doesNotMatch(JSON.stringify(s.program),/PRIVATE_/)
})
test('Group A D3: hidden current slide is restored without republishing',async()=>{
 const t=groupASetup(),s=t.sandbox
 t.setRoom({...t.getRoom(),presentationBlank:true})
 t.invoke(async(action,payload)=>{
  if(action==='get')return t.getRoom()
  if(action==='presentation_blank'){assert.equal(payload.promptId,t.slideId);assert.equal(payload.blank,false);t.setRoom({...t.getRoom(),presentationBlank:false,version:9});return t.getRoom()}
  throw Error(action)
 })
 await s.resumeLastSlide();assert.equal(s.program.v3RestoredPrompt,t.slideId);assert.equal(s.programBlank,false)
 assert.equal(t.calls.filter(x=>x.action==='publish_slide').length,0)
})
test('Group A D3: failed historical publication retains the current activity',async()=>{
 const t=groupASetup(),s=t.sandbox
 t.setRoom(t.activityRoom(true));s.session.version=t.getRoom().version;s.program=s.v3ContinuityProgram(t.getRoom())
 t.invoke(async action=>{if(action==='get')return t.getRoom();throw Error('Publication refused')})
 await s.resumeLastSlide();assert.equal(s.program.v3RestoredPrompt,t.quizId)
 assert.equal(t.calls.filter(x=>x.action==='publish_slide').length,1);assert.ok(t.messages.includes('Publication refused'))
})

test('canonical Preview publication reloads selected source, stays private and fails closed on stale editor',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('window.__v3CanvasPublicSnapshot=function(which)'),end=source.indexOf('const creatorCanvasPresent=presentCurrent',start)
 assert.ok(start>=0&&end>start)
 const base={title:'Selected slide',body:'Selected content',theme:'paper',layout:'wide',font:'normal',diagram:'none',notes:'PRIVATE_CANARY'}
 let selected={key:'slides:two',kind:'slide',number:2,total:3,disabled:true,slide:base}
 let current={...selected,key:'slides:one',number:1,slide:{...base,title:'STALE'}}
 let loads=0,projects=0,stale=false,available=true
 const clone=value=>JSON.parse(JSON.stringify(value))
 const api={load(value){loads++;if(!stale)current=clone(value);return clone(value)},read(){return clone(current)},snapshot(){projects++;return current.kind==='board'?{kind:'board',body:current.slide.body}:{kind:'slide',body:encodeSlide(current.slide,current.number,current.total)}}}
 const program={v3CanvasSnapshot:{kind:'slide',body:'previous-public'}}
 const ctx={window:{},view:'preview',surface:'slides',program,cur:()=>({v3Canvas:selected.slide}),v3CanvasPendingTool:null,v3CanvasEditor:()=>available?api:null,v3CanvasKey:()=>selected.key,v3CanvasInput:()=>clone(selected),structuredClone:clone}
 runInNewContext(source.slice(start,end),ctx)
 const snapshot=()=>ctx.window.__v3CanvasPublicSnapshot('draft')
 let result=snapshot()
 assert.equal(JSON.parse(result.body.slice(8)).title,'Selected slide')
 assert.equal(JSON.parse(result.body.slice(8)).number,2)
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE_CANARY|STALE/)
 assert.equal(current.disabled,true);assert.equal(loads,1)
 selected={...selected,key:'slides:three',number:3,slide:{...base,title:'Third slide'}}
 result=snapshot();assert.equal(JSON.parse(result.body.slice(8)).title,'Third slide');assert.equal(loads,2)
 stale=true;selected={...selected,key:'slides:two',number:2}
 assert.throws(snapshot,/Wait for the selected canonical canvas/);assert.equal(projects,2)
 stale=false;ctx.surface='board';selected={...selected,key:'board:two',kind:'board',number:2,total:2,slide:{...base,body:'board-public'}}
 assert.equal(snapshot().body,'board-public');assert.equal(current.kind,'board')
 available=false;assert.throws(snapshot,/Wait for the selected canonical canvas/)
 assert.equal(ctx.window.__v3CanvasPublicSnapshot('program').body,'previous-public')
 ctx.view='program';available=true;assert.throws(snapshot,/Wait for the selected canonical canvas/)
 ctx.view='draft';ctx.surface='slides';selected={...selected,key:'slides:three',kind:'slide',number:3,total:3}
 assert.throws(snapshot,/Wait for the selected canonical canvas/)
 current=clone(selected);const before=loads;assert.equal(snapshot().kind,'slide');assert.equal(loads,before)
 assert.equal(program.v3CanvasSnapshot.body,'previous-public')
})

test('canonical Preview keeps the existing owner editor hidden and does not store or activate tools',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('function v3CanvasSync('),end=source.indexOf("window.addEventListener('message'",start)
 assert.ok(start>=0&&end>start)
 let visible,appended=0
 const frame={style:{}},ctx={window:{__v3Account:{id:'owner'}},view:'preview',surface:'slides',cur:()=>({v3Canvas:{}}),v3CanvasPendingTool:'draw',v3CanvasFrame:null,v3CanvasLoaded:'stale',v3CanvasVisible:value=>{visible=value},document:{createElement:()=>frame},$:()=>({append(){appended++}}),v3CanvasEditor:()=>{throw Error('Preview must not run editor operations')}}
 runInNewContext(source.slice(start,end),ctx)
 ctx.v3CanvasSync()
 assert.equal(appended,1);assert.equal(visible,false);assert.equal(ctx.v3CanvasLoaded,'')
 assert.equal(ctx.v3CanvasPendingTool,'draw')
 ctx.v3CanvasSync();assert.equal(appended,1)
 ctx.view='program';ctx.v3CanvasSync();assert.equal(visible,false)
})

test('teacher class chat mounts immediately, retries reads, and never automatically replays a mutation',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const a=source.indexOf('chatModal=async function(){'),b=source.indexOf('inviteModal=function(){',a)
 assert.ok(a>=0&&b>a)
 const room='room',account={id:'owner'},calls=[],timers=new Map()
 let elements={},nextTimer=0,pending,mode='pending'
 const node=()=>({disabled:false,value:'',textContent:'',innerHTML:'',querySelectorAll:()=>[]})
 const ctx={chatModal:null,session:{},window:{__v3Account:account,setInterval:fn=>{timers.set(++nextTimer,fn);return nextTimer}},user:account,v3RoomId:()=>room,v3StudioActivated:()=>true,v3RoomRefreshTimer:0,
  v3CloseRefresh:()=>{timers.delete(ctx.v3RoomRefreshTimer);ctx.v3RoomRefreshTimer=0},clearInterval:id=>timers.delete(id),document:{visibilityState:'visible'},crypto:{randomUUID:()=>'request-id'},esc:String,
  modal:()=>{elements=Object.fromEntries(['v3ChatRows','v3ChatHint','v3ChatBody','v3ChatSend','v3ChatToggle','v3ChatRetry','overlay'].map(k=>[k,node()]));elements.overlay.hidden=false},
  $:id=>elements[id],v3LiveCall:async(action,payload)=>{calls.push({action,payload});if(action==='chat_send')throw Error('Lost ACK');if(mode==='pending')return new Promise((resolve,reject)=>{pending={resolve,reject}});if(mode==='deny')throw Object.assign(Error('Forbidden'),{code:'LIVE_ACCESS_REVOKED'});return {enabled:mode!=='paused',messages:[]}}}
 runInNewContext(source.slice(a,b),ctx)
 const open=ctx.chatModal()
 assert.match(elements.v3ChatHint.textContent,/^$/);assert.equal(elements.v3ChatSend.disabled,true);assert.equal(calls.length,1)
 pending.reject(Error('503'));await open
 assert.match(elements.v3ChatHint.textContent,/unavailable/);assert.equal(elements.v3ChatRetry.disabled,false)
 mode='ready';await elements.v3ChatRetry.onclick()
 assert.match(elements.v3ChatRows.innerHTML,/No messages yet/);assert.equal(elements.v3ChatSend.disabled,false)
 elements.v3ChatBody.value='test'
 elements.v3ChatSend.onclick();await new Promise(r=>setImmediate(r))
 assert.equal(calls.filter(x=>x.action==='chat_send').length,1);assert.equal(elements.v3ChatBody.value,'test');assert.match(elements.v3ChatHint.textContent,/could not be confirmed/)
 mode='paused';await elements.v3ChatRetry.onclick();assert.equal(elements.v3ChatSend.disabled,true);assert.equal(elements.v3ChatToggle.disabled,false)
 mode='deny';await elements.v3ChatRetry.onclick();assert.match(elements.v3ChatHint.textContent,/access is no longer available/);assert.equal(elements.v3ChatRows.innerHTML,'');assert.equal(elements.v3ChatRetry.disabled,true);assert.equal(timers.size,0)
})

test('late teacher chat response cannot reopen, overwrite, or clear a newer panel timer',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const a=source.indexOf('chatModal=async function(){'),b=source.indexOf('inviteModal=function(){',a)
 const account={id:'owner'},timers=new Map(),requests=[]
 let elements={},serial=0,mounts=0
 const ctx={chatModal:null,session:{},window:{__v3Account:account,setInterval:fn=>{timers.set(++serial,fn);return serial}},user:account,v3RoomId:()=> 'room',v3StudioActivated:()=>true,v3RoomRefreshTimer:0,v3CloseRefresh:()=>{timers.delete(ctx.v3RoomRefreshTimer);ctx.v3RoomRefreshTimer=0},clearInterval:id=>timers.delete(id),document:{visibilityState:'visible'},esc:String,
  modal:()=>{mounts++;elements=Object.fromEntries(['v3ChatRows','v3ChatHint','v3ChatBody','v3ChatSend','v3ChatToggle','v3ChatRetry','overlay'].map(k=>[k,{value:'',innerHTML:'',textContent:'',querySelectorAll:()=>[]}]))},$:id=>elements[id],v3LiveCall:()=>new Promise(resolve=>requests.push(resolve))}
 runInNewContext(source.slice(a,b),ctx)
 const first=ctx.chatModal();const second=ctx.chatModal()
 requests[0]({enabled:true,messages:[{id:'old',author:'OLD',body:'stale'}]});await first
 assert.equal(mounts,2);assert.equal(elements.v3ChatRows.innerHTML,'');assert.equal(ctx.v3RoomRefreshTimer,2);assert.ok(timers.has(2))
 ctx.window.__v3Account={id:'other'};requests[1]({enabled:true,messages:[{id:'private',author:'PRIVATE',body:'secret'}]});await second
 assert.equal(elements.v3ChatRows.innerHTML,'');assert.equal(elements.v3ChatSend.disabled,true);assert.equal(timers.size,0)
})

function boardProgramFixture(){
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const extract=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b)}
 const room='00000000-0000-4000-8000-000000000001',prompt='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003'
 const privateSlide={id:'local-board',title:'PRIVATE',ink:[],objects:[]},old={kind:'slide',slide:{id:'old'},v3CanvasSnapshot:{kind:'plain-slide',body:'old'}}
 const calls=[],errors=[]
 let snapshot={kind:'board',body:'VBOARD1:public-stroke'},handler
 const ack=(body=snapshot.body,version=8,patch={})=>({id:room,teacher:true,mode:'open',status:'active',presentationBlank:false,presentedPromptId:prompt,prompt:{id:prompt,kind:'board',body},version,...patch})
 const clone=value=>JSON.parse(JSON.stringify(value))
 const ctx={presentCurrent:null,session:{paused:false,version:7,slides:new Set(),boards:new Set()},program:old,programBlank:false,programCue:'none',studioMode:'live',view:'draft',idx:0,deck:{slides:[privateSlide]},v3PresentBusy:false,v3BoardLink:null,v3CuePrompt:null,creatorContent:null,
  cur:()=>privateSlide,v3RoomId:()=>room,v3CanvasKey:()=> 'board:local-board',creatorSnapshot:()=>clone(snapshot),v3LiveModelSnapshot:()=>false,pubSlide:s=>({id:s.id,title:'Shared board',ink:[],objects:[]}),plain:String,esc:String,structuredClone:clone,isRoomId:x=>[room,prompt,other].includes(x),crypto:{randomUUID:()=>other},
  v3BoardMatches:link=>!!link&&link.roomId===room,v3BoardRetry:()=>false,v3BoardDetach:()=>{ctx.v3BoardLink=null},v3BoardAttach:(result,context,snap)=>{ctx.v3BoardLink={...context,promptId:result.prompt.id,version:result.version,body:snap.body,pending:null,sent:null,failed:false}},v3TrackVersion:r=>{ctx.session.version=Math.max(ctx.session.version,r.version)},v3BoardLabel:()=>{},v3BoardSchedule:()=>{},v3BoardQueue:()=>{},updateMode:()=>{},syncOutput:()=>{},logEvent:()=>{},toast:()=>{},uStatus:e=>errors.push(e),v3LiveCall:async(action,payload)=>{calls.push({action,payload});return handler(action,payload)}}
 handler=async()=>ack()
 runInNewContext(extract('function v3BoardAcknowledged(', 'function v3BoardAttach(')+'\n'+extract('presentCurrent=async function(){','function v3CloseRefresh')+'\n'+extract('async function v3BoardFlush(){','function v3BoardRetry'),ctx)
 return {ctx,room,prompt,other,old,calls,errors,ack,setSnapshot:x=>{snapshot=x},invoke:fn=>{handler=fn}}
}
test('fresh acknowledged board carries the canonical public Program descriptor; failed share preserves prior Program',async()=>{
 const t=boardProgramFixture(),s=t.ctx
 t.invoke(async(action)=>{if(action==='publish_board')throw Error('Lost ACK');return t.ack()})
 await s.presentCurrent()
 assert.equal(s.program.kind,'board');assert.equal(s.program.v3PublishedPrompt.id,t.prompt);assert.equal(s.program.v3PublishedPrompt.roomId,t.room);assert.equal(s.program.v3PublishedPrompt.revision,8)
 assert.equal(s.program.v3CanvasSnapshot.body,'VBOARD1:public-stroke')
 assert.equal(t.calls.filter(c=>c.action==='publish_board').length,1)
 assert.equal(s.view,'draft');assert.equal(s.v3BoardLink.promptId,t.prompt)
 const prior=s.program
 t.setSnapshot({kind:'board',body:'VBOARD1:new'})
 t.invoke(async()=>t.ack('VBOARD1:wrong',9))
 await s.presentCurrent()
 assert.equal(s.program,prior);assert.equal(s.program.v3PublishedPrompt.revision,8)
 assert.ok(t.errors.length)
})
test('same-board acknowledged update advances descriptor and snapshot; stale, rejected or wrong prompt does not',async()=>{
 const t=boardProgramFixture(),s=t.ctx
 await s.presentCurrent()
 const next='VBOARD1:second-stroke'
 s.v3BoardLink.pending=next
 t.invoke(async(action)=>{if(action==='board_update')throw Error('Lost ACK');return t.ack(next,9)})
 await s.v3BoardFlush()
 assert.equal(s.program.v3PublishedPrompt.revision,9);assert.equal(s.program.v3CanvasSnapshot.body,next);assert.equal(s.program.v3PublishedPrompt.id,t.prompt)
 assert.equal(t.calls.filter(c=>c.action==='board_update').length,1)
 for(const result of [t.ack('VBOARD1:third',9),t.ack('VBOARD1:third',10,{presentedPromptId:t.other}),t.ack('VBOARD1:wrong',10)]){
  s.v3BoardLink.pending='VBOARD1:third';s.v3BoardLink.failed=false;t.invoke(async()=>result)
  await s.v3BoardFlush()
  assert.equal(s.program.v3PublishedPrompt.revision,9);assert.equal(s.program.v3CanvasSnapshot.body,next);assert.equal(s.v3BoardLink.failed,true)
 }
 s.v3BoardLink.pending='VBOARD1:third';s.v3BoardLink.failed=false
 s.program.v3PublishedPrompt={id:t.other,roomId:t.room,revision:10}
 t.invoke(async()=>t.ack('VBOARD1:third',11))
 await s.v3BoardFlush()
 assert.equal(s.program.v3PublishedPrompt.id,t.other);assert.equal(s.program.v3PublishedPrompt.revision,10);assert.equal(s.program.v3CanvasSnapshot.body,next)
})
test('ordinary slide descriptor and structured slide path remain unchanged',async()=>{
 const t=boardProgramFixture(),s=t.ctx
 const plain={kind:'plain-slide',title:'Title',body:'Body',theme:'paper',layout:'wide',font:'normal'}
 t.setSnapshot(plain)
 t.invoke(async()=>t.ack('unused',8,{prompt:{id:t.prompt,kind:'teach',body:'VSLIDE1:'+JSON.stringify({title:'Title',body:'Body',theme:'paper',layout:'wide',font:'normal',diagram:'none',number:1,total:1})}}))
 await s.presentCurrent()
 assert.equal(s.program.v3PublishedPrompt.id,t.prompt);assert.equal(s.program.v3CanvasSnapshot.kind,'plain-slide')
 t.setSnapshot({kind:'slide',body:'VSLIDE1:structured'})
 t.invoke(async()=>t.ack('unused',9,{prompt:{id:t.prompt,kind:'teach',body:'VSLIDE1:structured'}}))
 await s.presentCurrent()
 assert.equal(s.program.v3PublishedPrompt,undefined);assert.equal(s.program.v3TeachingPrompt.id,t.prompt)
})

test('end confirmation uses only current authorized distinct published prompt counts, not local sets or native default history',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('let v3PublishedCounts=null'),end=source.indexOf('// Local handoff descriptor',start)
 assert.ok(start>=0&&end>start)
 const room='00000000-0000-4000-8000-000000000001',account='00000000-0000-4000-8000-000000000002',other='00000000-0000-4000-8000-000000000003'
 const a='00000000-0000-4000-8000-000000000004',b='00000000-0000-4000-8000-000000000005',c='00000000-0000-4000-8000-000000000006',quiz='00000000-0000-4000-8000-000000000007'
 const owner={id:room,roomId:room,version:8,endedAt:null,slides:new Set(),boards:new Set()}
 const nodes=Object.fromEntries(['v3EndSlidePrompts','v3EndBoardPrompts','v3EndCountNote'].map(k=>[k,{textContent:''}]))
 let active=true
 const ctx={session:owner,studioMode:'live',window:{__v3Account:{id:account}},user:{id:account},isRoomId:x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x),v3RoomId:()=>ctx.session.roomId,v3StudioActivated:()=>active,$:id=>nodes[id]}
 runInNewContext(source.slice(start,end),ctx)
 const history=[{id:a,kind:'teach'},{id:b,kind:'teach'},{id:c,kind:'board'},{id:c,kind:'board'},{id:quiz,kind:'quiz'}]
 const base={id:room,teacher:true,mode:'open',status:'active',version:8,history,prompt:{id:c,kind:'board'},presentedPromptId:c}
 const remember=(row=base,who=owner,identity=account)=>ctx.v3RememberPublishedCounts(row,who,identity)
 const check=(slides,boards)=>{assert.equal(nodes.v3EndSlidePrompts.textContent,slides);assert.equal(nodes.v3EndBoardPrompts.textContent,boards)}
 assert.equal(remember(),true);check('2','1')
 assert.equal(remember({...base,status:'paused'}),true);check('2','1')
 for(const patch of [{history:undefined},{version:7},{id:other},{teacher:false},{mode:'tuition'},{status:'ended'},{history:[{id:'bad',kind:'teach'}]},{history:[...history,{id:c,kind:'teach'}]},{history:[...history,{id:other,kind:'unknown'}]},{prompt:undefined},{prompt:{id:other,kind:'teach'}},{presentedPromptId:other}]){
  assert.equal(remember({...base,...patch}),false);check('Unavailable','Unavailable')
 }
 assert.equal(remember({...base,history:[],prompt:null,presentedPromptId:null}),true);check('0','0')
 assert.equal(remember(),true)
 ctx.v3TrackVersion({...base,version:9,history:[]});check('Unavailable','Unavailable')
 assert.equal(remember({...base,version:9}),true);check('2','1')
 ctx.v3TrackVersion({...base,version:10,history:[...history,{id:other,kind:'teach'}]},true);check('3','1')
 ctx.window.__v3Account={id:other};ctx.v3PaintEndCounts();check('Unavailable','Unavailable')
 assert.equal(remember({...base,version:10}),false)
 ctx.window.__v3Account={id:account};active=false;ctx.v3PaintEndCounts();check('Unavailable','Unavailable')
 active=true;ctx.session={...owner};ctx.v3PaintEndCounts();check('Unavailable','Unavailable')
 assert.equal(remember({...base,version:10}),false)
})
test('end confirmation preserves end action and summary boundary without fetching counts or reading browser sets',async()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-binding.js',import.meta.url),'utf8')
 const start=source.indexOf('endConfirm=function(){'),end=source.indexOf('const v3RenderFooterLocal',start)
 assert.ok(start>=0&&end>start)
 let body='',footer='',painted=0,ends=0,closed=0
 const button={disabled:false,isConnected:true}
 const ctx={endConfirm:null,v3RoomId:()=> 'room',liveTime:()=> '01:23',v3PaintEndCounts:()=>{painted++},modal:(title,content,actions)=>{assert.equal(title,'End class?');body=content;footer=actions},$:id=>id==='confirmEnd'?button:null,finishSession:async()=>{ends++;ctx.studioMode='ended'},studioMode:'live',closeModal:()=>{closed++},toast:()=>{}}
 runInNewContext(source.slice(start,end),ctx)
 ctx.endConfirm()
 assert.match(body,/Published slide prompts/);assert.match(body,/Published whiteboard prompts/)
 assert.match(body,/Unavailable/);assert.match(body,/Final delivery totals appear in the saved summary/)
 assert.match(footer,/confirmEnd/);assert.equal(painted,1)
 await button.onclick();assert.equal(ends,1);assert.equal(closed,1);assert.equal(button.disabled,false)
})
