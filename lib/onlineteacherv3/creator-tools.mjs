import {MicController} from '../live/mesh-mic.mjs'

export const CREATOR_PROTOCOL='vibe-creator-v1'
const modes=new Set(['audience','companion'])
const scenes=new Set(['Canvas','Presenter','Picture in picture','Audio','Product'])
const privateKeys=new Set(['notes','script','answer','answerKey','explanation','transcript','draft','composers','resources'])
const stop=stream=>{for(const track of stream?.getTracks?.()||[])track.stop()}
const clipped=(v,n)=>typeof v==='string'?v.slice(0,n):''
export function youtubeVideoId(raw){
  try{
    const u=new URL(raw)
    if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port)return null
    const h=u.hostname.toLowerCase(),path=u.pathname.split('/').filter(Boolean)
    let id=null
    if(h==='youtu.be')id=path.length===1?path[0]:null
    else if(['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com','youtube-nocookie.com'].includes(h)){
      if(path[0]==='watch'&&path.length===1)id=u.searchParams.get('v')
      else if(['shorts','live','embed'].includes(path[0])&&path.length===2)id=path[1]
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id||'')?id:null
  }catch{return null}
}
function assertPublic(value,depth=0){
  if(depth>12)throw Error('Invalid audience content.')
  if(value&&typeof value==='object'){
    for(const [key,child] of Object.entries(value)){
      if(privateKeys.has(key))throw Error('Private fields cannot be sent to audience output.')
      assertPublic(child,depth+1)
    }
  }
}
function encodedBody(body,prefix,max){
  if(typeof body!=='string'||!body.startsWith(prefix)||body.length>max)throw Error('Use a canonical Canvas snapshot.')
  let parsed
  try{parsed=JSON.parse(body.slice(prefix.length))}catch{throw Error('Invalid Canvas snapshot.')}
  assertPublic(parsed)
  if(prefix==='VSLIDE1:'&&typeof parsed?.body==='string'&&parsed.body.startsWith('VSLIDEVIS1:'))encodedBody(parsed.body.slice('VSLIDEVIS1:'.length),'VBOARD1:',3500)
  return body
}
export function audienceFrame(raw){
  if(!raw||typeof raw!=='object'||typeof raw.enabled!=='boolean'||!['16:9','9:16'].includes(raw.ratio)||!scenes.has(raw.scene))throw Error('Invalid audience scene.')
  const frame={enabled:raw.enabled,ratio:raw.ratio,scene:raw.enabled?raw.scene:'Canvas',branding:raw.enabled&&raw.branding===true,headline:raw.enabled?clipped(raw.headline,120):'',ticker:raw.enabled?clipped(raw.ticker,160):'',content:null}
  if(!raw.enabled||raw.content===null)return frame
  const c=raw.content
  if(!c||typeof c!=='object')throw Error('Select a public resource first.')
  if(c.kind==='slide'){
    frame.content={kind:'slide',body:encodedBody(c.body,'VSLIDE1:',4000)}
    if(c.ownerBoard!==undefined)frame.content.ownerBoard=encodedBody(c.ownerBoard,'VBOARD1:',3500)
  }
  else if(c.kind==='board')frame.content={kind:'board',body:encodedBody(c.body,'VBOARD1:',3500)}
  else if(c.kind==='plain-slide'){
    if(typeof c.title!=='string'||typeof c.body!=='string'||c.title.length>120||c.body.length>3878||!Number.isInteger(c.number)||!Number.isInteger(c.total)||c.number<1||c.total<c.number||c.total>30)throw Error('This slide needs the canonical Canvas adapter.')
    frame.content={kind:'plain-slide',title:c.title,body:c.body,theme:['paper','ocean','forest','night'].includes(c.theme)?c.theme:'paper',layout:c.layout==='portrait'?'portrait':'wide',font:c.font==='large'?'large':'normal',number:c.number,total:c.total}
  }else if(c.kind==='youtube'&&/^[A-Za-z0-9_-]{11}$/.test(c.id||''))frame.content={kind:'youtube',id:c.id}
  else if(c.kind==='asset'&&/^[a-f0-9]{64}$/.test(c.reference?.hash||'')&&['image/png','image/jpeg','image/webp','image/gif','application/pdf'].includes(c.reference?.mime))frame.content={kind:'asset',reference:{hash:c.reference.hash,mime:c.reference.mime},title:clipped(c.title,120)}
  else if(c.kind==='local'&&c.blob instanceof Blob&&c.blob.size>0&&c.blob.size<=100*1024*1024&&/^(?:image\/(?:png|jpeg|webp|gif)|application\/pdf|video\/(?:webm|mp4)|audio\/(?:webm|mp4|mpeg|ogg|wav|x-wav|aac))(?:;[a-z0-9=., -]+)?$/i.test(c.blob.type))frame.content={kind:'local',blob:c.blob,title:clipped(c.title,120)}
  else throw Error('Unsupported audience content. Select a slide, board, supported file or YouTube video.')
  return frame
}
export function recordingExtension(mime){
  const t=String(mime).toLowerCase().split(';')[0]
  return t.endsWith('/mp4')?'mp4':t.endsWith('/ogg')?'ogg':t.endsWith('/wav')||t.endsWith('/x-wav')?'wav':t.endsWith('/mpeg')?'mp3':t.endsWith('/aac')?'aac':'webm'
}
function recorderMime(Recorder,audioOnly){
  const candidates=audioOnly?['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']:['video/webm;codecs=vp8,opus','video/webm','video/mp4']
  return candidates.find(x=>Recorder.isTypeSupported?.(x))||''
}
export class CreatorTools{
  constructor({host=window,ownerId,onStatus=()=>{},onMedia=()=>{},onRecording=()=>{},onCompanion=()=>{}}){
    if(typeof ownerId!=='string'||!ownerId)throw Error('Sign in to use creator tools.')
    Object.assign(this,{host,ownerId,onStatus,onMedia,onRecording,onCompanion,origin:host.location.origin,windows:new Map(),closed:false,camera:null,cameraEpoch:0,cameraPending:false,audioContext:null,analyser:null,recording:null,recordStream:null,recordPending:false,recordEpoch:0,recordTimer:null,recordClock:null,recordingPreview:null,heartbeat:null,revision:0})
    this.frame=audienceFrame({enabled:false,ratio:'16:9',scene:'Canvas',branding:false,content:null})
    this.receive=event=>this.onMessage(event)
    this.dispose=()=>this.close()
    host.addEventListener('message',this.receive)
    host.addEventListener('pagehide',this.dispose)
    this.mic=new MicController({allowed:false,capture:()=>this.devices().getUserMedia({audio:true,video:false}),attach:async stream=>{
      const Context=host.AudioContext||host.webkitAudioContext
      if(Context){const ctx=new Context();this.audioContext=ctx;this.analyser=ctx.createAnalyser();ctx.createMediaStreamSource(stream).connect(this.analyser);await ctx.resume().catch(()=>{})}
    },detach:()=>{const ctx=this.audioContext;this.audioContext=null;this.analyser=null;void ctx?.close().catch(()=>{})},onState:()=>this.onMedia()})
  }
  devices(){const d=this.host.navigator?.mediaDevices;if(!d)throw Error('Media capture is unavailable in this browser.');return d}
  open(mode='audience'){
    if(this.closed||!modes.has(mode))throw Error('Invalid creator window.')
    const old=this.windows.get(mode)
    if(old&&!old.win.closed){old.win.focus();return old.win}
    const token=this.host.crypto.randomUUID()
    const u=new URL('/onlineteacherv3/output',this.origin)
    u.searchParams.set('mode',mode);u.hash=token
    const win=this.host.open(u.href,'vibe-'+mode+'-'+token,mode==='audience'?'popup,width=960,height=600':'popup,width=400,height=500')
    if(!win)throw Error('Allow popups to open this creator window.')
    this.windows.set(mode,{win,token,ready:false})
    if(!this.heartbeat)this.heartbeat=this.host.setInterval(()=>this.tick(),1000)
    return win
  }
  pairedLocation(slot){
    try{return slot.win.location.origin===this.origin&&slot.win.location.pathname==='/onlineteacherv3/output'&&slot.win.location.hash==='#'+slot.token}catch{return false}
  }
  send(slot,type,extra={}){
    if(slot.win.closed||!this.pairedLocation(slot))return
    try{slot.win.postMessage({protocol:CREATOR_PROTOCOL,token:slot.token,type,...extra},this.origin)}catch{slot.ready=false}
  }
  onMessage(event){
    if(this.closed||event.origin!==this.origin||!event.data||event.data.protocol!==CREATOR_PROTOCOL)return
    const d=event.data
    const pair=[...this.windows.entries()].find(([,s])=>s.win===event.source&&s.token===d.token)
    if(!pair)return
    const [mode,slot]=pair
    if(!this.pairedLocation(slot)){slot.ready=false;return}
    if(d.type==='ready'&&d.ownerId===this.ownerId&&d.mode===mode){
      slot.ready=true
      if(mode==='audience'){this.send(slot,'frame',{revision:this.revision,frame:this.frame});this.attachCamera(slot)}
      else this.send(slot,'heartbeat')
    }else if(slot.ready&&mode==='companion'&&d.type==='command'&&['prev','next','play'].includes(d.command))this.onCompanion(d.command)
  }
  tick(){
    for(const [mode,slot] of this.windows){
      if(slot.win.closed){this.windows.delete(mode);continue}
      // A popup may still be on about:blank, reload, or navigate elsewhere.
      // Retain its handle for deterministic disposal, but invalidate the
      // handshake and never send content to a different location.
      if(!this.pairedLocation(slot)){slot.ready=false;continue}
      if(slot.ready){this.send(slot,'heartbeat');if(mode==='audience')this.attachCamera(slot)}
    }
    if(!this.windows.size&&this.heartbeat){this.host.clearInterval(this.heartbeat);this.heartbeat=null}
  }
  setFrame(raw){
    const frame=audienceFrame(raw)
    this.frame=frame;this.revision++
    const slot=this.windows.get('audience')
    if(slot?.ready&&!slot.win.closed){this.send(slot,'frame',{revision:this.revision,frame});this.attachCamera(slot)}
  }
  hide(){this.setFrame({enabled:false,ratio:this.frame.ratio,scene:'Canvas',branding:false,content:null})}
  attachCamera(slot=this.windows.get('audience')){
    if(!slot?.ready||slot.win.closed)return
    try{
      if(!this.pairedLocation(slot))return
      const video=slot.win.document.getElementById('vibe-creator-camera')
      const allowed=this.frame.enabled&&['Presenter','Picture in picture'].includes(this.frame.scene)
      const source=allowed?this.camera:null
      if(video&&video.srcObject!==source){video.srcObject=source;if(source)void video.play().catch(()=>{})}
    }catch{}
  }
  async toggleCamera(){
    if(this.closed)return
    const epoch=++this.cameraEpoch
    if(this.camera||this.cameraPending){
      stop(this.camera);this.camera=null;this.cameraPending=false;this.attachCamera();this.onMedia();return
    }
    this.cameraPending=true;this.onMedia()
    try{
      const stream=await this.devices().getUserMedia({video:true,audio:false})
      if(this.closed||epoch!==this.cameraEpoch){stop(stream);return}
      this.camera=stream
      for(const t of stream.getVideoTracks())t.addEventListener('ended',()=>{if(this.camera===stream){stop(stream);this.camera=null;this.attachCamera();this.onMedia()}},{once:true})
    }catch{if(epoch===this.cameraEpoch&&!this.closed)this.onStatus('Camera unavailable or permission denied.')}
    finally{if(epoch===this.cameraEpoch){this.cameraPending=false;this.attachCamera();this.onMedia()}}
  }
  async toggleMic(){
    if(this.closed)return
    if(this.mic.state==='on'||this.mic.state==='requesting'){this.mic.setAllowed(false);return}
    this.mic.setAllowed(true);await this.mic.toggle()
    if(this.mic.state==='error')this.onStatus('Microphone unavailable or permission denied.')
  }
  micLevel(){
    if(!this.analyser||this.mic.state!=='on')return 0
    const samples=new Uint8Array(this.analyser.fftSize);this.analyser.getByteTimeDomainData(samples)
    return Math.min(1,Math.sqrt(samples.reduce((n,x)=>n+(x-128)**2,0)/samples.length)/45)
  }
  recordingNow(){return this.host.performance?.now?.()??Date.now()}
  recordingDurationMs(){
    const clock=this.recordClock
    return clock?Math.max(0,(clock.pausedAt??this.recordingNow())-clock.startedAt-clock.pausedMs):0
  }
  getRecordingPreview(){return this.closed?null:this.recordingPreview}
  discardRecordingPreview(){
    if(!this.recordingPreview)return
    this.recordingPreview=null;this.onMedia()
  }
  async startRecording(source,consent){
    if(this.closed||this.recording||this.recordPending)return
    if(consent!==true)throw Error('Confirm recording permission.')
    // Release hold: native audience capture has not been positively certified.
    // Keep the capture identity checks below intact for future re-certification.
    if(source==='screen')throw Error('Browser screen recording is temporarily unavailable. Use camera or microphone recording.')
    if(!['mic','camera'].includes(source))throw Error('Choose a recording source.')
    const Recorder=this.host.MediaRecorder
    if(!Recorder)throw Error('Recording is not supported in this browser.')
    const audience=source==='screen'?this.windows.get('audience'):null
    if(source==='screen'&&(!audience?.ready||!this.frame.enabled))throw Error('Open and show the clean audience output before recording its tab.')
    const verifiedCapture=track=>{
      if(!audience?.ready||!this.frame.enabled||audience.win.closed||!this.pairedLocation(audience))return false
      if(track?.getSettings?.().displaySurface!=='browser')return false
      try{const handle=track.getCaptureHandle?.();return handle?.origin===this.origin&&handle?.handle===audience.token}catch{return false}
    }
    this.recordPending=true;const epoch=++this.recordEpoch;let stream
    this.onMedia()
    try{
      const devices=this.devices()
      if(source==='screen'){
        if(!devices.getDisplayMedia)throw Error('Screen recording is not supported here. Use OBS or LIVE Studio.')
        stream=await devices.getDisplayMedia({video:{displaySurface:'browser'},audio:true,selfBrowserSurface:'exclude',monitorTypeSurfaces:'exclude'})
        const track=stream.getVideoTracks()[0]
        if(track?.getSettings?.().displaySurface==='monitor')throw Error('Select only the clean audience tab, not the entire screen.')
        if(!verifiedCapture(track))throw Error('Cannot verify this capture source. Select the VibeSchool audience tab. For window capture use OBS or LIVE Studio.')
      }else stream=await devices.getUserMedia({audio:true,video:source==='camera'})
      if(this.closed||epoch!==this.recordEpoch){stop(stream);return}
      const mimeType=recorderMime(Recorder,source==='mic')
      const options={...(mimeType?{mimeType}:{}),...(source==='mic'?{}:{videoBitsPerSecond:2500000})}
      const recorder=new Recorder(stream,options),parts=[]
      let bytes=0,failed=false,limit=false
      const clock={startedAt:this.recordingNow(),pausedAt:null,pausedMs:0};this.recordClock=clock
      this.recordStream=stream;this.recording=recorder
      const maxRecordingBytes=100*1024*1024
      recorder.ondataavailable=e=>{
        if(this.recording!==recorder||epoch!==this.recordEpoch||this.closed||failed||!e.data?.size)return
        // The final MediaRecorder flush can exceed the budget after stop().
        // Never accumulate or export an oversized/truncated recording.
        if(e.data.size>maxRecordingBytes-bytes){
          failed=true;parts.length=0;bytes=0
          this.onStatus('Recording exceeded the local size limit. No oversized or partial file was exported.')
          this.stopRecording();return
        }
        parts.push(e.data);bytes+=e.data.size
        if(bytes===maxRecordingBytes&&!limit){limit=true;this.onStatus('Local recording size limit reached. Finalizing captured content.');this.stopRecording()}
      }
      recorder.onerror=()=>{if(this.recording!==recorder||epoch!==this.recordEpoch||this.closed)return;failed=true;this.onStatus('Recording failed. Media access has been stopped.');this.stopRecording()}
      recorder.onstop=()=>{
        // Ignore duplicate/stale stop events: they must not clear a newer recording's timer.
        if(this.recording!==recorder)return
        this.host.clearTimeout(this.recordTimer);this.recordTimer=null;stop(stream)
        const durationMs=this.recordingDurationMs();this.recordClock=null
        this.recording=null;this.recordStream=null
        if(!failed&&parts.length&&!this.closed&&epoch===this.recordEpoch){
          const blob=new Blob(parts,{type:recorder.mimeType||parts[0].type||mimeType||'video/webm'})
          const name='VibeSchool-recording-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+recordingExtension(blob.type)
          if(blob.size){
            const metadata=Object.freeze({source,durationMs})
            const preview=Object.freeze({blob,name,metadata})
            this.recordingPreview=preview
            const current=()=>!this.closed&&this.recordEpoch===epoch&&this.recordingPreview===preview
            Promise.resolve().then(()=>{if(current())return this.onRecording(blob,name,metadata)}).catch(()=>{if(current())this.onStatus('Recording export failed.')})
          }
        }
        this.onMedia()
      }
      recorder.onpause=()=>{if(this.recording===recorder&&clock.pausedAt===null){clock.pausedAt=this.recordingNow();this.onMedia()}}
      recorder.onresume=()=>{if(this.recording===recorder&&clock.pausedAt!==null){clock.pausedMs+=this.recordingNow()-clock.pausedAt;clock.pausedAt=null;this.onMedia()}}
      for(const t of stream.getTracks())t.addEventListener('ended',()=>{if(this.recording===recorder)this.stopRecording()},{once:true})
      if(source==='screen'){
        const track=stream.getVideoTracks()[0]
        track.addEventListener('capturehandlechange',()=>{if(this.recording===recorder&&!verifiedCapture(track)){this.onStatus('Audience capture changed; recording stopped to protect private content.');this.stopRecording()}})
      }
      recorder.start(1000)
      this.recordingPreview=null
      if(this.recording===recorder)this.recordTimer=this.host.setTimeout(()=>{if(this.recording!==recorder||epoch!==this.recordEpoch||this.closed)return;this.onStatus('30-minute local recording limit reached. Exporting captured content.');this.stopRecording()},30*60*1000)
    }catch(error){
      stop(stream)
      if(epoch===this.recordEpoch){this.recordStream=null;this.recording=null;this.recordClock=null;if(!this.closed)throw error}
    }finally{if(epoch===this.recordEpoch){this.recordPending=false;this.onMedia()}}
  }
  pauseRecording(){
    const r=this.recording
    if(this.closed||r?.state!=='recording'||typeof r.pause!=='function')return false
    try{r.pause();return true}catch{this.onStatus('Unable to pause this recording.');return false}
  }
  resumeRecording(){
    const r=this.recording
    if(this.closed||r?.state!=='paused'||typeof r.resume!=='function')return false
    try{r.resume();return true}catch{this.onStatus('Unable to resume this recording.');return false}
  }
  stopRecording(){
    if(this.recordPending&&!this.recording){this.recordEpoch++;this.recordPending=false;this.onMedia();return}
    const r=this.recording
    if(r&&r.state!=='inactive'){try{r.stop()}catch{
      // A thrown stop must release the devices, invalidate late recorder events and clear the timer.
      this.recordEpoch++;this.host.clearTimeout(this.recordTimer);this.recordTimer=null
      stop(this.recordStream);this.recordStream=null;this.recording=null;this.recordClock=null
      if(!this.closed)this.onStatus('Recording could not be finalized. Media access has been stopped.')
      this.onMedia()
    }}
  }
  close(){
    if(this.closed)return
    try{this.hide()}catch{}this.closed=true;this.cameraEpoch++;this.recordEpoch++;this.stopRecording();stop(this.recordStream);stop(this.camera);this.camera=null;this.mic.close()
    if(this.heartbeat)this.host.clearInterval(this.heartbeat)
    if(this.recordTimer)this.host.clearTimeout(this.recordTimer)
    this.heartbeat=null;this.recordTimer=null;this.recordClock=null;this.recordingPreview=null
    // Snapshot both handles: close events are asynchronous in real browsers.
    // A paired receiver also clears its frame and closes itself on shutdown.
    const slots=[...this.windows.values()]
    for(const slot of slots){this.send(slot,'shutdown');try{slot.win.close()}catch{}}
    this.windows.clear()
    this.host.removeEventListener('message',this.receive);this.host.removeEventListener('pagehide',this.dispose)
  }
}
