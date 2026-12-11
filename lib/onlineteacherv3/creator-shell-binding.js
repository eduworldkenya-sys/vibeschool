// Inserted inside the existing approved creator-tools IIFE by creator-shell-source.ts.
// No layout/CSS replacement, no separate editor, no VibeClass prerequisite.
let creatorController=null,creatorContent=null,creatorMeterFrame=0,creatorRecordFrame=0,creatorPreviewUrl=null,creatorRecordingSaveAbort=null
function clearCreatorPreviewView(){creatorRecordingSaveAbort?.abort();creatorRecordingSaveAbort=null;cancelAnimationFrame(creatorRecordFrame);creatorRecordFrame=0;const media=$('uRecPreview')?.querySelector('audio,video');if(media){media.pause();media.removeAttribute('src');media.load()}if(creatorPreviewUrl){URL.revokeObjectURL(creatorPreviewUrl);creatorPreviewUrl=null}}
function creatorOwnsRecording(){return !!creatorController&&!creatorController.closed&&creatorController.ownerId===window.__v3Account?.id&&user?.id===creatorController.ownerId}
function creatorGet(){
  const account=window.__v3Account
  if(!account?.id||!user||user.id!==account.id)throw Error('Sign in to use creator tools.')
  if(creatorController&&!creatorController.closed&&creatorController.ownerId!==account.id){clearCreatorPreviewView();creatorController.close();creatorController=null;creatorContent=null}
  if(!creatorController||creatorController.closed)creatorController=new CreatorTools({ownerId:account.id,onStatus:uStatus,onMedia:()=>{
    if(!creatorController)return
    cameraStream=creatorController.camera;micStream=creatorController.mic.stream;recording=creatorController.recording
    recordingFlag.hidden=!recording||recording.state==='inactive'
    if(toolPage==='audio')audioPanel()
    if(toolPage==='record')recordPanel()
  },onRecording:()=>{if(creatorOwnsRecording())toast('Recording ready for private preview or download.')},onCompanion:command=>{
    if(command==='play'){if(toolPage==='prompt'||v3PromptActive())promptPlaying?stopPrompt():startPrompt();return}
    if(!P.hidden||studioMode==='ended')return
    selectSlide(idx+(command==='next'?1:-1))
    if(outputEnabled&&studioMode!=='live'){try{creatorContent=creatorSnapshot('draft');syncOutput(true)}catch(error){creatorContent=null;outputEnabled=false;syncOutput(true);uStatus(error.message)}}
  }})
  return creatorController
}
function creatorSnapshot(which){
  // The Canvas integration owner supplies the canonical public projection hook.
  // The legacy fallback intentionally refuses objects/ink rather than silently
  // dropping them or adding another Canvas rendering engine.
  if(typeof window.__v3CanvasPublicSnapshot==='function'){
    const snapshot=window.__v3CanvasPublicSnapshot(which)
    if(snapshot?.kind==='slide')return {kind:'slide',body:snapshot.body,...(snapshot.ownerBoard!==undefined?{ownerBoard:snapshot.ownerBoard}:{})}
    if(snapshot?.kind==='board')return {kind:'board',body:snapshot.body}
    if(snapshot?.kind==='plain-slide')return {kind:'plain-slide',title:snapshot.title,body:snapshot.body,theme:snapshot.theme,layout:snapshot.layout,font:snapshot.font,number:snapshot.number,total:snapshot.total}
  }
  const s=which==='program'?program?.slide:cur()
  const kind=which==='program'?program?.kind:(surface==='board'?'board':'slide')
  if(!s||kind!=='slide'||s.objects?.length||s.ink?.length||s.diagram&&s.diagram!=='none'||/<(?:b|strong|i|em|u|font|ul|ol|li|a|h[1-6])(?:\s|>)/i.test(String(s.body)+String(s.title)))throw Error('Use the canonical Canvas snapshot for drawings, rich text and instruments.')
  return {kind:'plain-slide',title:plain(s.title),body:plain(s.body),theme:s.theme==='dark'?'night':s.theme==='mint'?'forest':s.theme==='ocean'?'ocean':'paper',layout:s.layout==='portrait'?'portrait':'wide',font:s.size==='large'?'large':'normal',number:which==='program'?(program.index??idx)+1:idx+1,total:deck.slides.length}
}
openOutput=function(){try{outputWindow=creatorGet().open('audience');syncOutput(true)}catch(error){uStatus(error.message)}}
syncOutput=function(force=false){
  if(!creatorController||creatorController.closed)return
  try{
    const visible=outputEnabled&&studioMode!=='ended'&&!(studioMode==='live'&&programBlank)
    let content=visible?creatorContent:null
    if(visible&&studioMode==='live'&&!creatorContent)content=creatorSnapshot('program')
    // No automatic copying from private draft changes.
    const frame={enabled:visible,ratio:studioPrefs.orientation==='9:16'?'9:16':'16:9',scene:approvedScene.scene,branding:studioPrefs.branding===true,headline:approvedScene.headline,ticker:approvedScene.ticker,content}
    creatorController.setFrame(frame);return true
  }catch(error){creatorController.hide();uStatus(error.message);return false}
}
toggleCamera=async function(){try{await creatorGet().toggleCamera()}catch(error){uStatus(error.message)}}
toggleMic=async function(){try{await creatorGet().toggleMic()}catch(error){uStatus(error.message)}}
meterLoop=function(){
  cancelAnimationFrame(creatorMeterFrame)
  function update(){const el=$('uMeter');if(!el||!creatorController||creatorController.closed)return;el.value=creatorController.micLevel();creatorMeterFrame=requestAnimationFrame(update)}
  update()
}
const creatorAudioPanel=audioPanel
audioPanel=function(){creatorAudioPanel();if(creatorController)meterLoop()}
toggleRecord=async function(){
  try{
    const c=creatorGet()
    if(c.recording||c.recordPending){c.stopRecording();return}
    const source=$('uRecSource')?.value,consent=$('uRecConsent')?.checked===true
    if(source==='screen')throw Error('Browser screen recording is temporarily unavailable.')
    await c.startRecording(source,consent)
  }catch(error){uStatus(error.message)}
}
recordingFlag.onclick=()=>creatorController?.stopRecording()
companionOpen=function(){try{creatorGet().open('companion')}catch(error){uStatus(error.message)}}
const creatorUrlInfo=urlInfo
urlInfo=function(raw){const id=youtubeVideoId(raw);if(id)return {url:'https://www.youtube.com/watch?v='+id,kind:'YouTube',embed:'https://www.youtube-nocookie.com/embed/'+id};const result=creatorUrlInfo(raw);return result?{url:result.url,kind:'Link',embed:''}:null}
const creatorExternalPanel=externalPanel
externalPanel=function(){
  creatorExternalPanel()
  if(externalCurrent?.kind==='YouTube'&&youtubeVideoId(externalCurrent.url)){
    const preview=$('uEmbed')
    preview?.querySelector('iframe')?.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation')
    preview?.insertAdjacentHTML('afterend','<div class="u-row">'+U('Present','screen','creator-youtube','primary')+'</div>')
  }
}
const creatorBroadcastPanel=broadcastPanel
broadcastPanel=function(){
  creatorBroadcastPanel()
  const note=panel.querySelector('.u-body>small')
  if(note)note.textContent='Capture only the clean output window in OBS or TikTok LIVE Studio, or select it in WhatsApp screen sharing when available. Choose audio in the capture app. No direct RTMP or platform connection.'
}
const creatorRecordOpen=uOpen,creatorRecordClose=uClose
uOpen=function(t='tools'){if(t!=='record')clearCreatorPreviewView();return creatorRecordOpen(t)}
uClose=function(){clearCreatorPreviewView();return creatorRecordClose()}
function creatorDuration(ms){const seconds=Math.floor(Math.max(0,ms)/1000);return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')}
recordPanel=function(){
  const chosen=$('uRecSource')?.value,consent=$('uRecConsent')?.checked===true
  clearCreatorPreviewView()
  const c=creatorOwnsRecording()?creatorController:null,active=c?.recording?.state,pending=c?.recordPending,preview=c?.getRecordingPreview()
  const busy=pending||active==='recording'||active==='paused'||!!c?.recording
  uHead('Record',`<label>Source<select id="uRecSource" ${busy?'disabled':''}><option value="mic">Microphone</option><option value="camera">Camera and microphone</option></select></label><label class="u-check"><input id="uRecConsent" type="checkbox" ${busy?'disabled':''}> I have permission to record this content.</label><div class="u-row">${U(busy?'Stop recording':'Record','record','record-toggle','primary')}${active==='recording'?U('Pause','pause','record-pause'):active==='paused'?U('Resume','play','record-resume'):''}</div><small id="uRecDuration" aria-live="off"></small><div id="uRecPreview"></div><small>Private microphone or camera recording only. Shared slides, whiteboard and remote Viber audio are not included. Screen capture is unavailable. Save or download before leaving.</small>`)
  if(chosen==='camera')$('uRecSource').value=chosen
  $('uRecConsent').checked=consent
  if(preview&&!busy){
    const box=$('uRecPreview'),media=document.createElement(preview.metadata.source==='mic'?'audio':'video')
    creatorPreviewUrl=URL.createObjectURL(preview.blob);media.src=creatorPreviewUrl;media.controls=true;media.preload='metadata';media.style.maxWidth='100%';media.setAttribute('aria-label','Private recording preview')
    box.append(media)
    box.insertAdjacentHTML('beforeend',`<div class="u-row">${U('Download','download','record-download','primary')}${U('Discard','close','record-discard')}${U('Save recording','save','record-save')}</div>`)
  }
  function tick(){if(toolPage!=='record'){clearCreatorPreviewView();return}if(c&&!creatorOwnsRecording()){clearCreatorPreviewView();c.close();$('uRecPreview')?.replaceChildren();return}const el=$('uRecDuration');if(!el)return;el.textContent=pending?'Waiting for permission':busy?creatorDuration(c.recordingDurationMs())+(active==='paused'?' · Paused':' · Recording'):preview?creatorDuration(preview.metadata.durationMs)+' · Private preview':'00:00';if(busy||preview)creatorRecordFrame=requestAnimationFrame(tick)}
  tick()
}
function creatorOpenRecordingSave(){
  const controller=creatorGet(),preview=controller.getRecordingPreview(),owner=controller.ownerId
  if(!preview||!creatorOwnsRecording())throw Error('No completed recording.')
  if(preview.blob.size>32*1024*1024)throw Error('Recording is too large for permanent storage. Download it instead.')
  creatorRecordingSaveAbort?.abort()
  $('v3RecordingSaveFrame')?.remove()
  const frame=document.createElement('iframe')
  frame.id='v3RecordingSaveFrame';frame.title='Save private recording'
  frame.src='/onlineteacherv3/resources/upload?'+new URLSearchParams({expectedOwner:owner,recording:'1'})
  frame.referrerPolicy='no-referrer';frame.style.cssText='width:100%;height:220px;border:0'
  const abort=new AbortController();creatorRecordingSaveAbort=abort
  const active=()=>creatorOwnsRecording()&&controller===creatorController&&controller.getRecordingPreview()===preview&&frame.isConnected&&toolPage==='record'
  let sent=false
  window.addEventListener('message',event=>{
    if(!active()||event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.ownerId!==owner)return
    if(event.data.type==='v3-recording-resource-ready'&&!sent){
      sent=true;frame.contentWindow.postMessage({type:'v3-recording-resource-input',ownerId:owner,preview},location.origin)
    }
    if(event.data.type==='v3-private-resource-uploaded'&&sent){
      abort.abort();creatorRecordingSaveAbort=null;frame.remove();uStatus('Recording saved to your private library.')
    }
  },{signal:abort.signal})
  $('uRecPreview').append(frame)
}
const creatorPriorAction=uAction
uAction=async function(action){
  const [key,...rest]=action.split(':'),id=rest.join(':')
  if(key==='record-save'){try{creatorOpenRecordingSave()}catch(error){uStatus(error.message)}return}
  if(['record-pause','record-resume','record-download','record-discard'].includes(key)){
    try{const c=creatorGet();if(key==='record-pause')c.pauseRecording();else if(key==='record-resume')c.resumeRecording();else if(key==='record-discard')c.discardRecordingPreview();else {const p=c.getRecordingPreview();if(p)downloadBlob(p.blob,p.name)}}catch(error){uStatus(error.message)}return
  }
  if(key==='output-show'){
    try{creatorGet();creatorContent=studioMode==='live'?null:creatorSnapshot('draft');outputResource=null;outputEnabled=true;if(syncOutput(true))uStatus('Selected content is ready for clean output.')}catch(error){outputEnabled=false;creatorContent=null;syncOutput(true);uStatus(error.message)}return
  }
  if(key==='output-hide'){outputEnabled=false;creatorContent=null;syncOutput(true);return}
  if(key==='creator-youtube'){
    const video=youtubeVideoId(externalCurrent?.url||'')
    if(!video)return uStatus('Choose an embeddable YouTube video.')
    try{creatorGet();creatorContent={kind:'youtube',id:video};outputEnabled=true;openOutput();syncOutput(true)}catch(error){uStatus(error.message)}return
  }
  if(key==='asset-output'){
    const r=library.find(x=>x.id===id);if(!r)return
    if(/^text\//i.test(r.type)||/\.(txt|md|csv|srt|vtt|docx)$/i.test(r.name))return uStatus('Private text/script resources cannot be sent to clean output. Use a prepared slide.')
    try{const c=creatorGet();outputWindow=c.open('audience');outputEnabled=false;creatorContent=null;syncOutput(true);const b=await mediaGet(id);if(!b)return uStatus('Resource unavailable.');creatorContent={kind:'local',blob:b,title:r.name};outputEnabled=true;syncOutput(true)}catch(error){outputEnabled=false;creatorContent=null;syncOutput(true);uStatus(error.message)}return
  }
  return creatorPriorAction(action)
}
window.addEventListener('pagehide',()=>{clearCreatorPreviewView();cancelAnimationFrame(creatorMeterFrame);creatorController?.close()})

// Bind the approved studio viewport to the existing canonical VibeCanvas
// editor. The surrounding shell, controls and stylesheet remain unchanged.
// The frame owns the editable canonical document; the shell stores its draft
// separately from the immutable explicitly presented program snapshot.
let v3CanvasFrame=null,v3CanvasLoaded='',v3CanvasPendingTool=null
function v3CanvasEditor(){
  try{const api=v3CanvasFrame?.contentWindow?.__v3CanvasEditor;return api?.ownerId===window.__v3Account?.id?api:null}catch{return null}
}
function v3CanvasKey(){return surface+':'+cur().id}
function v3CanvasVisible(visible){
  for(const el of [$('slideTitle').parentElement,$('objects'),$('ink')])el.style.display=visible?'none':''
  if(v3CanvasFrame)v3CanvasFrame.hidden=!visible
}
function v3CanvasInput(){
  const s=cur(),kind=surface==='board'?'board':'slide'
  if(!s.v3Canvas&&(s.objects?.length||s.ink?.length||s.diagram&&s.diagram!=='none'||/<(?:b|strong|i|em|u|font|ul|ol|li|a|h[1-6])(?:\s|>)/i.test(String(s.body)+String(s.title))))throw Error('This legacy content cannot be converted without losing formatting. Create a new canvas to preserve the original.')
  return {key:v3CanvasKey(),kind,number:idx+1,total:deck.slides.length,disabled:view!=='draft'||studioMode==='rehearse',
    slide:s.v3Canvas||{title:kind==='board'?'':plain(s.title),body:kind==='board'?'':plain(String(s.body).replace(/<br\s*\/?>/gi,'\n').replace(/<\/(?:p|div)>/gi,'\n')),theme:s.theme==='dark'?'night':s.theme==='mint'?'forest':s.theme==='ocean'?'ocean':'paper',layout:s.layout==='portrait'?'portrait':'wide',font:s.size==='large'?'large':'normal'}}
}
function v3CanvasStore(api){
  const next=api.read()
  if(!next||next.key!==v3CanvasKey()||view!=='draft')return
  const s=cur(),old=JSON.stringify(s.v3Canvas)
  if(old===JSON.stringify(next.slide))return
  s.v3Canvas=next.slide;s.title=esc(next.slide.title)
  changed();renderThumbs();decorateBoard()
}
function v3CanvasSync(force=false){
  const preview=view==='preview'
  const enabled=!!window.__v3Account?.id&&(view==='draft'||preview)&&(!!cur().v3Canvas||surface==='board'||!!v3CanvasPendingTool)
  if(!enabled){v3CanvasVisible(false);v3CanvasLoaded='';return}
  if(!v3CanvasFrame){
    const f=document.createElement('iframe');f.title='Canonical VibeCanvas editor';f.src='/onlineteacherv3/studio?canvas=1'
    f.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:0;z-index:3;background:white'
    $('slide').append(f);v3CanvasFrame=f
  }
  // Keep the existing owner-bound editor available for explicit Preview
  // publication, but never expose it or run editing tools in Preview.
  v3CanvasVisible(!preview)
  if(preview){v3CanvasLoaded='';return}
  const api=v3CanvasEditor();if(!api)return
  try{
    const value=v3CanvasInput(),key=JSON.stringify(value)
    if(force||v3CanvasLoaded!==key){api.load(value);v3CanvasStore(api);v3CanvasLoaded=JSON.stringify(v3CanvasInput())}
    if(v3CanvasPendingTool){api.tool(v3CanvasPendingTool);v3CanvasPendingTool=null}
  }catch(error){v3CanvasVisible(false);v3CanvasPendingTool=null;v3CanvasLoaded='';uStatus(error.message)}
}
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==v3CanvasFrame?.contentWindow||e.data?.ownerId!==window.__v3Account?.id)return
  if(e.data.type==='v3-canvas-ready')v3CanvasSync(true)
  if(e.data.type==='v3-canvas-changed'){
    const api=v3CanvasEditor();if(!api)return
    v3CanvasStore(api);v3CanvasLoaded=JSON.stringify(v3CanvasInput())
  }
})
function v3CanvasActivate(category){
  if(!window.__v3Account?.id||view!=='draft'||studioMode==='rehearse')return
  try{v3CanvasInput();v3CanvasPendingTool=category;v3CanvasSync(true)}catch(error){uStatus(error.message)}
}
const creatorCanvasModal=canvasModal
canvasModal=function(){
  creatorCanvasModal()
  const map={'Text':'text','Rectangle':'shapes','Circle':'shapes','Triangle':'shapes','Ruler':'instruments','Protractor':'instruments','Freehand drawing':'draw','Demonstration':'instruments','Photo / PDF':'media'}
  $('modalBody').querySelectorAll('[data-tool]').forEach(b=>{if(map[b.dataset.tool])b.onclick=()=>{closeModal();v3CanvasActivate(map[b.dataset.tool])}})
}
const creatorEditorToolClick=editorToolClick
editorToolClick=function(e){
  const mode=e.target.closest('[data-mode]')?.dataset.mode
  if(mode==='Draw'){setTool('Draw');v3CanvasActivate('draw');return}
  if(mode==='Pointer'&&cur().v3Canvas){setTool('Pointer');v3CanvasActivate('select');return}
  creatorEditorToolClick(e)
}
const creatorCanvasRender=render
render=function(){creatorCanvasRender();v3CanvasSync()}
const creatorCanvasUpdateMode=updateMode
updateMode=function(){creatorCanvasUpdateMode();v3CanvasSync()}
window.__v3CanvasPublicSnapshot=function(which){
  if(which==='program'){
    if(program?.v3CanvasSnapshot)return structuredClone(program.v3CanvasSnapshot)
    if(program?.slide?.v3Canvas)throw Error('Present the canonical canvas before sharing it.')
    return null
  }
  if(which!=='draft')throw Error('Unknown canvas selection.')
  if(!cur().v3Canvas&&surface!=='board'&&!v3CanvasPendingTool)return null
  const api=v3CanvasEditor()
  if(view==='preview'&&api){
    // Preview may select a different slide or board while the iframe is
    // hidden. Reload the selected private source through the incumbent
    // normalizer/projector, never publish whatever the hidden frame held.
    const input=v3CanvasInput(),loaded=api.load(input),current=api.read()
    if(!loaded||!current||current.key!==input.key||current.kind!==input.kind||
       current.number!==input.number||current.total!==input.total||current.disabled!==true||
       JSON.stringify(current)!==JSON.stringify(loaded))throw Error('Wait for the selected canonical canvas to load.')
    return structuredClone(api.snapshot())
  }
  const draft=api?.read()
  if(!api||draft?.key!==v3CanvasKey()||view!=='draft')throw Error('Wait for the selected canonical canvas to load.')
  return structuredClone(api.snapshot())
}
const creatorCanvasPresent=presentCurrent
presentCurrent=function(){
  if(!session||session.paused)return
  try{
    const snapshot=window.__v3CanvasPublicSnapshot('draft')
    creatorCanvasPresent()
    if(program&&snapshot){program.v3CanvasSnapshot=snapshot;if(program.kind==='slide'&&session)session.lastSlide=structuredClone(program)}
    creatorContent=null;syncOutput(true)
  }catch(error){uStatus(error.message)}
}


// VibeClass shell integration: every live command is sent through the existing
// owner-authenticated route and canonical vibe_live_command RPC.
let v3RoomRefreshTimer=0
function v3RoomId(){return isRoomId(session?.roomId)?session.roomId:null}
let v3StartBusy=false,v3EndBusy=false,v3PresentBusy=false,v3RosterTimer=0,v3RosterBusy=false,v3RosterGeneration=0
let v3RosterKnown=false,v3CuePrompt=null,v3CueBusy=false,v3CueAt=-Infinity
function v3RequireRoom(){const id=v3RoomId();if(!id)throw Error('No confirmed VibeClass. Start a real class first.');return id}
// Lifecycle commands use the native account-bound classroom adapter. Studio
// commands still own content and teacher-private preparation on the same RPC.
let v3PendingNativeStart=null
async function v3NativeHostCall(action,payload={}){
  const account=window.__v3Account
  if(!account?.id||user?.id!==account.id)throw Error('Sign in to use VibeClass.')
  const response=await fetch('/api/onlineteacherv3/classroom',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action,expectedId:account.id,...payload})})
  const result=await response.json().catch(()=>null)
  if(window.__v3Account?.id!==account.id||user?.id!==account.id)throw Error('Your account changed. Return to your classroom.')
  if(!response.ok||!result?.ok){
    const messages={ACCOUNT_CHANGED:'Your account changed. Sign in again.',SIGN_IN_REQUIRED:'Sign in to use VibeClass.',ACCESS_DENIED:'Classroom access denied.',ROOM_ENDED:'This classroom has ended.',STATE_CHANGED:'Classroom state changed. Refresh before retrying.',FEATURE_DISABLED:'VibeClass is temporarily unavailable.'}
    const error=Error(result?.message||messages[result?.code]||'VibeClass is temporarily unavailable.');error.code=result?.code||(response.status===401?'SIGN_IN_REQUIRED':response.status===403?'ACCESS_DENIED':undefined);throw error
  }
  const room=result.data
  if(!isRoomId(result.identity?.personId)||!isRoomId(room?.roomId)||(payload.roomId&&room.roomId!==payload.roomId)){const error=Error('VibeClass '+(action==='start'?'start':'state')+' was not acknowledged. Check your classrooms before retrying.');if(action==='get')error.code='STATE_UNVERIFIED';throw error}
  if(action==='wait_list'){if(!Array.isArray(room.requests))throw Error('Waiting requests were not acknowledged.');return room}
  if(action==='wait_decide'){if(room.decided!==true)throw Error('Admission decision was not acknowledged.');return room}
  if(room.mode!=='open'||room.role!=='teacher'||!Number.isSafeInteger(room.version)||room.version<0||
    !['active','paused','ended'].includes(room.status)||room.phase!==(room.status==='ended'?'ended':'hosting')||
    (action==='start'&&room.status!=='active')||(action==='end'&&(room.status!=='ended'||room.version<payload.version))){const error=Error('VibeClass '+(action==='start'?'start':'state')+' was not acknowledged. Check your classrooms before retrying.');if(action==='get')error.code='STATE_UNVERIFIED';throw error}
  return {...room,id:room.roomId,teacher:true}
}
async function v3LiveCall(action,payload={}){
  const account=window.__v3Account
  if(!account?.id||user?.id!==account.id)throw Error('Sign in to use VibeClass.')
  if(action==='start'){
    if(v3PendingNativeStart?.owner!==account.id)v3PendingNativeStart=null
    if(v3PendingNativeStart&&(v3PendingNativeStart.title!==payload.title||v3PendingNativeStart.visibility!==payload.discoveryVisibility))throw Error('A class was already started. Check your classrooms before changing its title or visibility.')
    if(!v3PendingNativeStart){
      const started=await v3NativeHostCall('start',payload)
      v3PendingNativeStart={owner:account.id,id:started.id,version:started.version,title:payload.title,visibility:payload.discoveryVisibility}
    }
    const pending=v3PendingNativeStart
    // Native start returns a public snapshot, not the actual discovery setting.
    // Recover the same confirmed room via the existing owner read, never start twice.
    const room=await v3LiveCall('get',{roomId:pending.id})
    if(room?.id!==pending.id||room.teacher!==true||room.mode!=='open'||room.status!=='active'||
      !Number.isSafeInteger(room.version)||room.version<pending.version||room.discoveryVisibility!==pending.visibility)throw Error('VibeClass start was not acknowledged. Check your classrooms before retrying.')
    v3PendingNativeStart=null
    return room
  }
  if(action==='end'){
    const ended=await v3NativeHostCall(action,payload)
    // Native lifecycle confirms termination; the existing owner read supplies
    // permanent archive evidence. Never repeat end to recover a lost read.
    const current=await v3LiveCall('get',{roomId:ended.id})
    if(current?.id!==ended.id||current.teacher!==true||current.mode!=='open'||current.status!=='ended'||
      !Number.isSafeInteger(current.version)||current.version<ended.version)throw Error('Classroom termination record was not acknowledged.')
    return current
  }
  if(['wait_list','wait_decide'].includes(action))return v3NativeHostCall(action,payload)
  const response=await fetch('/api/onlineteacherv3/studio',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action,expectedId:account.id,...payload})})
  const result=await response.json().catch(()=>null)
  if(window.__v3Account?.id!==account.id||user?.id!==account.id)throw Error('Your account changed. Return to your classroom.')
  if(!response.ok||!result?.ok){
    const error=Error(result?.message||'VibeClass is temporarily unavailable.')
    // Preserve HTTP authority failures for the scoped class-chat lifecycle.
    if(['chat_list','chat_send','chat_toggle','chat_hide'].includes(action)&&[401,403,409].includes(response.status))error.code='LIVE_ACCESS_REVOKED'
    throw error
  }
  return result.data
}
// Count distinct published prompts, not authored objects or final delivery metrics.
let v3PublishedCounts=null
function v3RememberPublishedCounts(room,owner,account){
  if(!owner||owner!==session||studioMode!=='live'||owner.endedAt!==null||
     !isRoomId(account)||account!==window.__v3Account?.id||account!==user?.id)return false
  const id=v3RoomId()
  if(!isRoomId(id)||owner.id!==id||owner.roomId!==id)return false
  v3PublishedCounts=null
  if(room?.id!==id||room.teacher!==true||room.mode!=='open'||!['active','paused'].includes(room.status)||
     !Number.isSafeInteger(room.version)||room.version<0||room.version!==owner.version||!Array.isArray(room.history)){
    v3PaintEndCounts();return false
  }
  const kinds=new Map()
  const allowed=['teach','board','quiz','poll','exercise','clock']
  for(const item of room.history){
    if(!isRoomId(item?.id)||!allowed.includes(item.kind)||(kinds.has(item.id)&&kinds.get(item.id)!==item.kind)){
      v3PaintEndCounts();return false
    }
    kinds.set(item.id,item.kind)
  }
  if((room.prompt!==null&&(!isRoomId(room.prompt?.id)||kinds.get(room.prompt.id)!==room.prompt.kind))||
     (room.presentedPromptId!=null&&(!isRoomId(room.presentedPromptId)||!kinds.has(room.presentedPromptId)))){
    v3PaintEndCounts();return false
  }
  let slides=0,boards=0
  for(const kind of kinds.values()){if(kind==='teach')slides++;else if(kind==='board')boards++}
  v3PublishedCounts={owner,account,roomId:id,version:room.version,slides,boards}
  v3PaintEndCounts();return true
}
function v3CurrentPublishedCounts(){
  const counts=v3PublishedCounts
  if(!counts||counts.owner!==session||counts.account!==window.__v3Account?.id||counts.account!==user?.id||
     counts.roomId!==v3RoomId()||counts.version!==session?.version||!v3StudioActivated())return null
  return {slides:counts.slides,boards:counts.boards}
}
function v3PaintEndCounts(){
  const slides=$('v3EndSlidePrompts'),boards=$('v3EndBoardPrompts'),note=$('v3EndCountNote')
  if(!slides||!boards||!note)return
  const counts=v3CurrentPublishedCounts()
  slides.textContent=counts?String(counts.slides):'Unavailable'
  boards.textContent=counts?String(counts.boards):'Unavailable'
  note.textContent=counts?'Distinct published prompts, including separate republications. Final delivery totals appear in the saved summary.':'Publication counts not verified. Final delivery totals appear in the saved summary.'
}
function v3TrackVersion(result,rawHistory=false){
  if(Number.isInteger(result?.version))session.version=Math.max(session.version||0,result.version)
  else if(Number.isInteger(session?.version))session.version++
  // Native room projections may substitute empty history; never count those.
  if(rawHistory)v3RememberPublishedCounts(result,session,window.__v3Account?.id)
  v3PaintEndCounts()
}
// Local handoff descriptor, never an access credential. Continuity remains
// the sole owner of the revisioned room draft; the receiving Studio must
// recheck authenticated room/role at its canonical controller boundary.
/** @returns {{mode:'live',role:'teacher',accountId:string,roomId:string,roomVersion:number,draftRevision:number}|null} */
function v3StudioActivated(){
  try{return studioMode==='live'&&session?.endedAt===null&&!!v3RoomId()&&v3ContinuityIsActive()}catch{return false}
}
function v3WithPreparationChrome(draw){
  if(studioMode!=='live'||v3StudioActivated())return draw()
  const mode=studioMode,priorView=view
  studioMode='prepare';view='draft'
  try{return draw()}finally{studioMode=mode;view=priorView}
}
function v3StudioLiveEntry(accountId,roomId){
  if(!isRoomId(accountId)||!isRoomId(roomId)||window.__v3Account?.id!==accountId||user?.id!==accountId||
     studioMode!=='live'||v3RoomId()!==roomId||session?.id!==roomId||session.endedAt!==null||
     !Number.isSafeInteger(session.version)||session.version<0)return null
  const ctx=v3ContinuityDraft
  if(!ctx||ctx.account!==accountId||ctx.id!==roomId||!v3ContinuityDraftCurrent(ctx)||ctx.conflict||
     v3ContinuityDraftSaving||!Number.isSafeInteger(ctx.revision)||ctx.revision<1)return null
  try{
    if(ctx.saved!==JSON.stringify(v3ContinuityDraftPayload(ctx)))return null
  }catch{return null}
  return Object.freeze({mode:'live',role:'teacher',accountId,roomId,roomVersion:session.version,draftRevision:ctx.revision})
}
beginLive=async function(name,access,visibility='unlisted'){
  if(v3StartBusy||v3RoomId()&&studioMode==='live')throw Error('A classroom is already starting or live.')
  const accountId=window.__v3Account?.id
  if(!isRoomId(accountId)||user?.id!==accountId)throw Error('Sign in to use VibeClass.')
  v3StartBusy=true
  try{
    const room=await v3LiveCall('start',{title:name,discoveryVisibility:visibility})
    if(window.__v3Account?.id!==accountId||user?.id!==accountId)throw Error('Your account changed. Return to your classroom.')
    if(!isRoomId(room?.id)||room.teacher!==true||room.mode!=='open'||!Number.isSafeInteger(room.version)||room.version<0||room.status!=='active'||room.discoveryVisibility!==visibility)throw Error('VibeClass start was not acknowledged. Check your classrooms before retrying.')
    if(surface==='board')switchSurface('slides')
    session={id:room.id,roomId:room.id,name:room.title||name,access,discoveryVisibility:room.discoveryVisibility,started:Date.now(),endedAt:null,mic:false,paused:false,people:[],messages:[],events:[],slides:new Set(),boards:new Set(),lastSlide:null,quizzes:0,note:'',takeHome:'',activity:null,version:room.version||0,chatEnabled:room.chat_enabled!==false}
    // Internal room identity is needed by the acknowledged draft handoff only.
    // Do not mount live chrome, presence polling or audio before acknowledged Studio entry.
    program=null;programBlank=false;studioMode='live';view='draft';programCue='none'
    v3ResetRoster();$('v3InlineAudio')?.remove();v3CloseRefresh()
    toast('Classroom confirmed · saving private preparation before entry')
  }finally{v3StartBusy=false}
}
presentCurrent=async function(){
  if(!v3RoomId()||session.paused||v3PresentBusy)return
  if(v3BoardMatches(v3BoardLink)&&v3BoardRetry())return
  v3BoardDetach()
  v3PresentBusy=true
  try{
    const snapshot=creatorSnapshot('draft')
    const context={roomId:v3RoomId(),key:v3CanvasKey(),index:idx,total:deck.slides.length,slideId:cur().id,kind:snapshot.kind}
    const liveEditable=snapshot.kind==='board'||v3LiveModelSnapshot(snapshot)
    const data=pubSlide(cur())
    let result,publishError
    try{
    if(snapshot.kind==='board'){
      result=await v3LiveCall('publish_board',{roomId:v3RoomId(),version:session.version,requestId:crypto.randomUUID(),board:snapshot.body})
    }else{
      const slide=snapshot.kind==='slide'
        ?{...cur(),body:snapshot.body}
        :{title:snapshot.title,body:snapshot.body,theme:snapshot.theme,layout:snapshot.layout,font:snapshot.font,diagram:cur().diagram,notes:cur().notes}
      result=await v3LiveCall('publish_slide',{roomId:v3RoomId(),version:session.version,requestId:crypto.randomUUID(),number:idx+1,total:deck.slides.length,slide})
    }
    }catch(error){publishError=error}
    if(context.roomId!==v3RoomId()||studioMode!=='live')return
    // A lost acknowledgement must not cause a second publish. Read the actual program.
    if(!v3PresentationAcknowledged(result,context,snapshot))result=await v3LiveCall('get',{roomId:context.roomId})
    if(context.roomId!==v3RoomId()||studioMode!=='live')return
    if(!v3PresentationAcknowledged(result,context,snapshot))throw publishError||Error('The shared teaching content was not acknowledged. Refresh before sharing again.')
    v3TrackVersion(result,true)
    program={kind:snapshot.kind==='plain-slide'?'slide':snapshot.kind,slide:data,index:context.index,v3CanvasSnapshot:snapshot}
    // Ordinary public slides must use the acknowledged program, never a
    // private draft or a synthetic prompt. Keep the original slide ID for
    // bookkeeping and leave live-editable board/model publication unchanged.
    if(snapshot.kind==='plain-slide'&&!liveEditable){
      const published=JSON.parse(result.prompt.body.slice('VSLIDE1:'.length))
      const themes={paper:'paper',night:'dark',forest:'mint',ocean:'ocean'}
      Object.assign(data,{title:esc(published.title),body:esc(published.body).replace(/\n/g,'<br>'),
        theme:themes[published.theme]||'paper',layout:published.layout==='portrait'?'portrait':'text',
        size:published.font==='large'?'large':'normal',diagram:published.diagram})
      program.v3CanvasSnapshot={kind:'plain-slide',title:published.title,body:published.body,
        theme:published.theme,layout:published.layout,font:published.font,number:published.number,total:published.total}
      program.v3PublishedPrompt={id:result.prompt.id,roomId:context.roomId,revision:result.version}
    }
    programBlank=false;programCue='none'
    if(snapshot.kind!=='board')program.v3TeachingPrompt={id:result.prompt.id,roomId:context.roomId}
    if(snapshot.kind==='board'){
      // Mount the same authorized public board renderer used on room restore.
      program.v3PublishedPrompt={id:result.prompt.id,roomId:context.roomId,revision:result.version}
      session.boards.add(data.id)
      // Keep the selected canonical editor writable during the live broadcast.
      v3BoardAttach(result,context,snapshot)
    }else{
      session.slides.add(data.id);session.lastSlide=structuredClone(program)
      if(liveEditable)v3BoardAttach(result,context,snapshot)
      else view='program'
    }
    logEvent(snapshot.kind==='board'?'board':'slide',plain(data.title)||('Slide '+(context.index+1)))
    v3CuePrompt=result.prompt.id;updateMode();creatorContent=null;syncOutput(true)
    if(v3BoardLink)v3BoardQueue()
    toast(snapshot.kind==='board'?'Whiteboard presented to Vibers · live editing':liveEditable?'Model presented to Vibers · live editing':'Slide presented to Vibers')
  }catch(error){uStatus(error.message);toast(error.message)}finally{v3PresentBusy=false}
}
function v3CloseRefresh(){clearInterval(v3RoomRefreshTimer);v3RoomRefreshTimer=0}
async function v3LoadWaiting(){
  return v3LiveCall('wait_list',{roomId:v3RoomId()})
}
// Keep admission and hand acknowledgements on the existing account-bound RPC.
const v3RosterActions=new Set()
async function v3RosterAction(action,studentId,admit,roomId,ownerSession){
  if(!roomId||roomId!==v3RoomId()||session!==ownerSession||studioMode!=='live')return false
  const key=roomId+':'+studentId
  if(v3RosterActions.has(key))return false
  v3RosterActions.add(key)
  try{
    if(action==='wait_decide')await v3NativeHostCall(action,{roomId,studentId,admit})
    else if(action==='ack')await v3NativeHostCall(action,{roomId,studentId})
    else throw Error('Unsupported classroom roster action.')
    return roomId===v3RoomId()&&session===ownerSession&&studioMode==='live'
  }finally{v3RosterActions.delete(key)}
}
peopleModal=async function(){
  if(!session)return
  v3OpenHostHeatmap(v3RoomId(),session,'roster')
}
// One canonical ClassroomManager surface for Participants, waiting and heatmap.
function v3OpenHostHeatmap(roomId,ownerSession,initialView='heatmap'){
  if(!isRoomId(roomId)||roomId!==v3RoomId()||session!==ownerSession||studioMode!=='live'||!window.__v3Account?.id||window.__v3Account.id!==user?.id)return false
  const accountId=window.__v3Account.id,view=initialView==='roster'?'roster':'heatmap'
  modal('Vibers','<button class="secondary" id="v3ClassControls">Open microphone controls</button><iframe id="v3HostHeatmap" title="Classroom participants and heatmap" referrerpolicy="same-origin" style="display:block;width:100%;height:min(65dvh,640px);border:0" src="/onlineteacherv3/studio/participants?room='+encodeURIComponent(roomId)+'&amp;view='+view+'"></iframe>')
  const frame=$('v3HostHeatmap'),overlay=$('overlay'),controls=$('v3ClassControls')
  if(!frame||!overlay)return false
  let stopped=false
  const current=()=>frame.isConnected&&!overlay.hidden&&roomId===v3RoomId()&&session===ownerSession&&studioMode==='live'&&window.__v3Account?.id===accountId&&user?.id===accountId
  const cleanup=()=>{
    if(stopped)return true
    if(current())return false
    stopped=true;observer.disconnect();clearInterval(timer);frame.remove()
    if(controls)controls.disabled=true
    return true
  }
  const observer=new MutationObserver(cleanup)
  observer.observe(overlay,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true})
  const timer=setInterval(cleanup,250)
  if(controls)controls.onclick=()=>{if(current()){closeModal();v3OpenClassControls()}else cleanup()}
  return true
}
chatModal=async function(){
  const owner=session,roomId=v3RoomId(),account=window.__v3Account?.id
  if(!owner||!roomId||!account||user?.id!==account||!v3StudioActivated())return
  v3CloseRefresh()
  modal('Class chat','<div class="hint" id="v3ChatHint" role="status">Loading class chat…</div><div id="v3ChatRows" style="max-height:42vh;overflow:auto"></div><div class="field"><label for="v3ChatBody">Message</label><input id="v3ChatBody" maxlength="500" placeholder="Write a class message" disabled></div><div class="stateRow"><button class="primary" id="v3ChatSend" disabled>Send</button><button class="secondary" id="v3ChatToggle" disabled>Pause chat</button><button class="secondary" id="v3ChatRetry" disabled>Retry</button></div>')
  const rows=$('v3ChatRows'),hint=$('v3ChatHint'),input=$('v3ChatBody'),send=$('v3ChatSend'),toggle=$('v3ChatToggle'),retry=$('v3ChatRetry')
  if(!rows||!hint||!input||!send||!toggle||!retry)return
  let reading=false,writing=false,ready=false,enabled=false,terminal=false,timer=0,warning=''
  const samePanel=()=>$('v3ChatRows')===rows&&!$('overlay')?.hidden
  const authority=()=>session===owner&&v3RoomId()===roomId&&window.__v3Account?.id===account&&user?.id===account&&v3StudioActivated()
  const stop=()=>{if(timer){clearInterval(timer);if(v3RoomRefreshTimer===timer)v3RoomRefreshTimer=0;timer=0}}
  const controls=()=>{
    const allowed=ready&&!reading&&!writing&&!terminal
    input.disabled=!allowed||!enabled;send.disabled=!allowed||!enabled;toggle.disabled=!allowed
    retry.disabled=reading||writing||terminal
    rows.querySelectorAll('[data-v3-hide]').forEach(button=>{button.disabled=!allowed})
  }
  const revoke=()=>{
    terminal=true;ready=false;stop()
    if(samePanel()){rows.innerHTML='';input.value='';hint.textContent='Class chat access is no longer available.';controls()}
  }
  const current=()=>{
    if(!samePanel()){stop();return false}
    if(!authority()){revoke();return false}
    return !terminal
  }
  const denied=error=>error?.code==='LIVE_ACCESS_REVOKED'||['ACCESS_DENIED','SIGN_IN_REQUIRED','ACCOUNT_CHANGED','ROOM_ENDED','LIVE_ACCESS_REVOKED'].includes(error?.code)
  const refresh=async()=>{
    if(!current()||reading||writing)return
    reading=true;controls()
    try{
      const data=await v3LiveCall('chat_list',{roomId})
      if(!current())return
      if(data?.scopeDenied===true){revoke();return}
      if(!Array.isArray(data?.messages)||typeof data.enabled!=='boolean')throw Error('Class chat could not be confirmed.')
      enabled=data.enabled;ready=true
      rows.innerHTML=data.messages.map(m=>'<div class="stateRow"><span><strong>'+esc(m.author||'Viber')+'</strong> · '+esc(m.hidden?'Message hidden':m.body||'')+'</span>'+(m.hidden?'':'<button class="secondary" data-v3-hide="'+esc(m.id)+'">Hide</button>')+'</div>').join('')||'<p class="muted">No messages yet.</p>'
      toggle.textContent=enabled?'Pause chat':'Enable chat'
      hint.textContent=warning|| (enabled?'Messages are visible to this class.':'Class chat is paused.')
      rows.querySelectorAll('[data-v3-hide]').forEach(button=>button.onclick=()=>mutate('chat_hide',{messageId:button.dataset.v3Hide}))
    }catch(error){
      if(!current())return
      if(denied(error)){revoke();return}
      ready=false;hint.textContent='Class chat unavailable. Last available messages may be stale. Retry when connected.'
    }finally{reading=false;if(current())controls()}
  }
  const mutate=async(action,payload)=>{
    if(!current()||!ready||reading||writing||(action==='chat_send'&&!enabled))return
    writing=true;warning='';controls()
    try{
      await v3LiveCall(action,{roomId,...payload})
      if(!current())return
      if(action==='chat_send')input.value=''
    }catch(error){
      if(!current())return
      if(denied(error)){revoke();return}
      warning='Action could not be confirmed. Check refreshed chat before trying again.'
      hint.textContent=warning
    }finally{
      writing=false
      if(current()){ready=false;controls();await refresh()}
    }
  }
  send.onclick=()=>{const body=input.value.trim();if(body)void mutate('chat_send',{body,requestId:crypto.randomUUID()})}
  toggle.onclick=()=>mutate('chat_toggle',{enabled:!enabled})
  retry.onclick=()=>{warning='';return refresh()}
  controls()
  timer=window.setInterval(()=>{if(current()&&document.visibilityState!=='hidden')void refresh()},4000)
  v3RoomRefreshTimer=timer
  await refresh()
}
inviteModal=function(){
  if(!session||!isRoomId(v3RoomId()))return
  const link=new URL(classroomJoinHref(v3RoomId()),location.origin)
  modal('Invite Vibers','<div class="hint">Share this link to invite Vibers to the live class.</div><div class="field"><input id="v3InviteUrl" readonly value="'+esc(link.toString())+'"></div><button class="primary" id="v3CopyInvite">Copy invite link</button>')
  const button=document.getElementById('v3CopyInvite')
  if(button)button.onclick=async()=>{try{await navigator.clipboard.writeText(link.toString());toast('Invite link copied')}catch{document.getElementById('v3InviteUrl')?.select();toast('Select and copy the invite link')}}
}
let v3ActivityBusy=false
// One owner/room/session context for each explicit command. The public
// renderer never receives the private assessment or draft identifier.
function v3ActivityContext(){
  return {owner:session,roomId:v3RoomId(),account:window.__v3Account?.id}
}
function v3ActivityCurrent(ctx){
  return !!ctx?.owner&&isRoomId(ctx.roomId)&&!!ctx.account&&ctx.owner===session&&
    ctx.roomId===v3RoomId()&&ctx.account===window.__v3Account?.id&&ctx.account===user?.id&&studioMode==='live'
}
function v3ActivityRoom(room,ctx,allowPaused=false){
  return v3ActivityCurrent(ctx)&&room?.id===ctx.roomId&&room.teacher===true&&room.mode==='open'&&
    (room.status==='active'||allowPaused&&room.status==='paused')&&Number.isSafeInteger(room.version)&&room.version>=(session.version||0)
}
function v3ActivityPrompt(room){
  const id=room.presentedPromptId
  return isRoomId(id)?(room.prompt?.id===id?room.prompt:room.history?.find(p=>p.id===id)):null
}
// Decode only the existing public slide/assessment envelopes. The canonical
// server still validates every publication, option and answer key.
function v3ActivitySlide(prompt){
  if(prompt?.kind!=='teach'||typeof prompt.body!=='string'||!prompt.body.startsWith('VSLIDE1:'))return null
  try{
    const s=JSON.parse(prompt.body.slice(8))
    if(Object.keys(s).length!==8||typeof s.title!=='string'||typeof s.body!=='string'||
       !['paper','night','forest','ocean'].includes(s.theme)||!['wide','portrait'].includes(s.layout)||
       !['normal','large'].includes(s.font)||typeof s.diagram!=='string'||
       !Number.isInteger(s.number)||!Number.isInteger(s.total)||s.number<1||s.number>s.total||s.total>30)return null
    return s
  }catch{return null}
}
function v3ActivityChoice(kind,label,options,answerIndex){
  if(!['quiz','poll'].includes(kind)||typeof label!=='string'||!Array.isArray(options)||
     options.length<2||options.length>6||!label.trim()||label.trim().length>500||/[\r\n]/.test(label)||
     options.some(x=>typeof x!=='string'||!x.trim()||x.trim().length>140||/[\r\n]/.test(x)))return null
  const values=options.map(x=>x.trim())
  if(new Set(values.map(x=>x.toLowerCase())).size!==values.length)return null
  if(kind==='quiz'&&(!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>=values.length))return null
  const body=label.trim()+'\n'+values.map((x,i)=>String.fromCharCode(65+i)+'. '+x).join('\n')
  return {kind,body,answerKey:kind==='poll'?null:String.fromCharCode(65+answerIndex)+'. '+values[answerIndex],label:label.trim(),options:values}
}
function v3ActivityAssessment(body,notes){
  if(typeof body!=='string')return null
  let meta={}
  if(typeof notes==='string'&&notes.startsWith('VSLIDENOTES1:')){
    try{meta=JSON.parse(notes.slice('VSLIDENOTES1:'.length))||{}}catch{return null}
  }
  const encoded=body.startsWith('VSLIDEASK1:')?body:meta.activity
  if(typeof encoded!=='string'||!encoded.startsWith('VSLIDEASK1:')||encoded.length>2000)return null
  try{
    const q=JSON.parse(encoded.slice('VSLIDEASK1:'.length))
    if(!q||Object.keys(q).some(k=>!['kind','question','options'].includes(k)))return null
    const index=meta.assessment?.body===encoded?meta.assessment.option:null
    return v3ActivityChoice(q.kind,q.question,q.options,index)
  }catch{return null}
}
function v3ActivityLegacy(q){
  if(!q||q.kind!=='quiz')return null
  return v3ActivityChoice(q.type==='Poll'?'poll':'quiz',q.label,q.options,Number(q.answer)-1)
}
function v3ActivityDraft(room){
  const slides=surface==='slides'?deck.slides:presentationDeck.slides
  if(view==='draft'||view==='preview'){
    if(surface!=='slides')return null
    const local=cur()
    const legacy=v3ActivityLegacy(local.objects?.find(o=>o.kind==='quiz'))
    if(legacy)return legacy
    try{const s=v3SlideProjection(local,v3TextForMaterial);return v3ActivityAssessment(s.body,s.notes)}catch{return null}
  }
  if(view!=='program'||programBlank||program?.kind!=='slide')return null
  const prompt=v3ActivityPrompt(room),published=v3ActivitySlide(prompt)
  const knownId=program.v3PublishedPrompt?.id??program.v3RestoredPrompt??program.v3TeachingPrompt?.id
  if(!published||prompt.id!==knownId)return null
  // A local legacy quiz, when present, is matched to the public question
  // and its exact source slide; never recover a key from the public copy.
  const publicQuiz=program.slide.objects?.find(o=>o.kind==='quiz')
  if(publicQuiz){
    const matches=slides.filter(s=>s.id===program.slide.id)
    if(matches.length!==1)return null
    const candidates=matches[0].objects?.filter(q=>q.kind==='quiz'&&q.type===publicQuiz.type&&q.label===publicQuiz.label&&
      JSON.stringify(q.options)===JSON.stringify(publicQuiz.options))||[]
    return candidates.length===1?v3ActivityLegacy(candidates[0]):null
  }
  // Canonical imported/prepared assessments live in the owner's private
  // notes. Match the exact public projection and deck position; ambiguity,
  // edits or missing private answers require explicit preparation/relaunch.
  if(published.total!==slides.length)return null
  const matches=[]
  for(let i=0;i<slides.length;i++){
    try{
      const local=v3SlideProjection(slides[i],v3TextForMaterial)
      if(local.title.trim()===published.title&&local.body.trim()===published.body&&local.diagram===published.diagram&&
         local.theme===published.theme&&local.layout===published.layout&&local.font===published.font)matches.push({i,local})
    }catch{}
  }
  if(matches.length!==1||matches[0].i!==published.number-1)return null
  return v3ActivityAssessment(matches[0].local.body,matches[0].local.notes)
}
function v3ActivityAcknowledged(room,ctx,draft,revealed=false,promptId=null){
  if(!v3ActivityRoom(room,ctx)||room.presentationBlank===true)return false
  const p=room.prompt
  return isRoomId(p?.id)&&room.presentedPromptId===p.id&&(!promptId||p.id===promptId)&&
    p.kind===draft.kind&&p.body===draft.body&&p.revealed===revealed&&
    (draft.answerKey===undefined||p.answerKey===draft.answerKey)
}
function v3ApplyActivityProgram(room){
  const p=room.prompt,restored=v3ContinuityProgram(room)
  if(!restored||restored.v3RestoredPrompt!==p.id)throw Error('Shared activity could not be restored.')
  v3TrackVersion(room);v3BoardDetach()
  program=restored;programBlank=false;programCue='none';v3CuePrompt=p.id;view='program'
  const lines=p.body.split(/\r?\n/)
  session.activity={promptId:p.id,kind:p.kind,label:lines[0],options:lines.slice(1).map(x=>x.replace(/^[A-F][.)]\s*/,''))}
  updateMode();creatorContent=null;syncOutput(true)
}
launchQuiz=async function(){
  if(!session||!v3RoomId()){toast('Start a real VibeClass before launching an activity.');return}
  if(v3ActivityBusy||v3PresentBusy||session.paused){toast('Resume the classroom before launching an activity.');return}
  const ctx=v3ActivityContext()
  let room,draft
  try{
    room=await v3LiveCall('get',{roomId:ctx.roomId})
    if(!v3ActivityRoom(room,ctx)||session.paused)throw Error('Classroom changed. Refresh before launching.')
    draft=v3ActivityDraft(room)
    if(!draft)throw Error('Choose a matching prepared question and a correct quiz answer in your private Studio.')
  }catch(error){if(v3ActivityCurrent(ctx)){uStatus(error.message);toast(error.message)}return}
  const startingPrompt=room.presentedPromptId
  modal('Launch live activity',`<strong>${esc(draft.label)}</strong><div class="assetlist">${draft.options.map((x,i)=>`<div class="asset"><span>${String.fromCharCode(65+i)}. ${esc(x)}</span></div>`).join('')}</div><small>This publishes the activity to the real VibeClass. Only joined Vibers can respond.</small>`,`<button class="secondary" id="modalDone">Cancel</button><button class="primary" id="confirmQuiz">Launch activity</button>`)
  const button=document.getElementById('confirmQuiz'),requestId=crypto.randomUUID()
  if(button)button.onclick=async()=>{
    if(v3ActivityBusy||v3PresentBusy||!v3ActivityCurrent(ctx)||session.paused||!button.isConnected)return
    v3ActivityBusy=true;button.disabled=true
    try{
      const current=await v3LiveCall('get',{roomId:ctx.roomId})
      if(!v3ActivityRoom(current,ctx)||!button.isConnected)throw Error('Classroom changed. Refresh before launching.')
      let result=current,publishError
      if(!v3ActivityAcknowledged(current,ctx,draft)){
        if(current.presentedPromptId!==startingPrompt||JSON.stringify(v3ActivityDraft(current))!==JSON.stringify(draft))throw Error('Prepared activity or presentation changed. Reopen the activity.')
        try{result=await v3LiveCall('activity_start',{roomId:ctx.roomId,version:current.version,kind:draft.kind,body:draft.body,answerKey:draft.answerKey,requestId})}catch(error){publishError=error;result=null}
        if(!v3ActivityCurrent(ctx))return
        if(!v3ActivityAcknowledged(result,ctx,draft))result=await v3LiveCall('get',{roomId:ctx.roomId})
      }
      if(!v3ActivityAcknowledged(result,ctx,draft))throw publishError||Error('Shared activity was not acknowledged.')
      const changed=session.activity?.promptId!==result.prompt.id
      v3ApplyActivityProgram(result)
      if(changed){session.quizzes=(session.quizzes||0)+1;logEvent('quiz',draft.label)}
      if(button.isConnected){closeModal();await activityModal()}
    }catch(error){if(v3ActivityCurrent(ctx)){uStatus(error.message);toast(error.message)}}
    finally{v3ActivityBusy=false;if(button.isConnected)button.disabled=false}
  }
}
activityModal=async function(){
  if(!session||!v3RoomId())return
  v3CloseRefresh()
  const ctx=v3ActivityContext()
  const draw=async(previous=null)=>{
    const data=await v3LiveCall('activity_get',{roomId:ctx.roomId}),prompt=data?.prompt
    if(!v3ActivityCurrent(ctx)||previous&&!previous.isConnected)return
    if(!v3ActivityRoom(data,ctx,true)||!isRoomId(prompt?.id)||data.presentedPromptId!==prompt.id||!['quiz','poll','exercise'].includes(prompt.kind))throw Error('There is no current VibeClass activity.')
    const responses=Array.isArray(data.participants)?data.participants.filter(x=>typeof x?.answer==='string'&&x.answer.trim()):[]
    const options=String(prompt.body||'').split(/\r?\n/).slice(1).map(x=>x.match(/^\s*([A-F])[.):]\s*(.+)$/)).filter(Boolean)
    const counts=options.map(match=>responses.filter(x=>String(x.answer).trim()===match[1]+'. '+match[2].trim()).length)
    const answer=prompt.revealed&&prompt.answerKey?`<p class="hint">Correct answer: ${esc(prompt.answerKey)}</p>`:''
    const responseRows=Array.isArray(data.participants)?data.participants.map(x=>`<div class="stateRow"><strong>${esc(x.name||'Viber')}</strong><span>${esc(typeof x.answer==='string'&&x.answer.trim()?x.answer:'No response')}</span></div>`).join(''):''
    const body=`<strong>${esc(String(prompt.body||'').split(/\r?\n/)[0])}</strong>${options.map((x,i)=>`<div class="asset"><span>${esc(x[1]+'. '+x[2])}</span><small>${counts[i]||0} responses</small></div>`).join('')}<p class="hint">${responses.length} real response${responses.length===1?'':'s'} · ${prompt.revealed?'Activity closed':'Activity open'}</p>${answer}<div class="assetlist">${responseRows||'<small>No Vibers have responded yet.</small>'}</div>`
    modal('Live activity',body,`<button class="secondary" id="refreshActivity">Refresh results</button>${prompt.revealed?'':'<button class="primary" id="finishActivity">End activity</button>'}`)
    const refresh=document.getElementById('refreshActivity');if(refresh)refresh.onclick=()=>void draw(refresh).catch(error=>{if(v3ActivityCurrent(ctx)){uStatus(error.message);toast(error.message)}})
    const finish=document.getElementById('finishActivity')
    if(finish)finish.onclick=async()=>{
      if(v3ActivityBusy||v3PresentBusy||!v3ActivityCurrent(ctx)||!finish.isConnected)return
      v3ActivityBusy=true;finish.disabled=true
      try{
        const expected={kind:prompt.kind,body:prompt.body,answerKey:prompt.answerKey}
        const current=await v3LiveCall('get',{roomId:ctx.roomId})
        let result=current,endError
        if(!v3ActivityCurrent(ctx)||!finish.isConnected)return
        if(!v3ActivityAcknowledged(current,ctx,expected,true,prompt.id)){
          if(!v3ActivityAcknowledged(current,ctx,expected,false,prompt.id))throw Error('Activity changed. Refresh before ending.')
          try{result=await v3LiveCall('activity_end',{roomId:ctx.roomId,version:current.version})}catch(error){endError=error;result=null}
          if(!v3ActivityCurrent(ctx))return
          if(!v3ActivityAcknowledged(result,ctx,expected,true,prompt.id))result=await v3LiveCall('get',{roomId:ctx.roomId})
        }
        if(!v3ActivityAcknowledged(result,ctx,expected,true,prompt.id))throw endError||Error('Activity end was not acknowledged.')
        v3ApplyActivityProgram(result)
        if(finish.isConnected)await draw(finish)
      }catch(error){if(v3ActivityCurrent(ctx)){uStatus(error.message);toast(error.message)}}
      finally{v3ActivityBusy=false;if(finish.isConnected)finish.disabled=false}
    }
  }
  try{await draw()}catch(error){if(v3ActivityCurrent(ctx)){uStatus(error.message);toast(error.message)}}
}
function v3HideNavigationForModal(){
  const home=$('roleSwitch')
  const previous=home?.hidden
  const wasInert=P.inert
  P.inert=true
  if(home)home.hidden=true
  const observer=new MutationObserver(()=>{
    if($('overlay').hidden){
      $('v3JoinPanel')?.remove()
      if(home)home.hidden=previous
      P.inert=wasInert
      observer.disconnect()
    }
  })
  observer.observe($('overlay'),{attributes:true,attributeFilter:['hidden']})
}
function v3OpenJoinPanel(roomId){
  modal('Join Class','<p id="v3JoinLoading" role="status">Loading classes…</p><iframe id="v3JoinPanel" title="Join Class" referrerpolicy="no-referrer" allow="microphone; autoplay"></iframe>', '<button type="button" class="secondary" id="modalDone">Close</button>')
  v3HideNavigationForModal()
  const frame=$('v3JoinPanel')
  frame.addEventListener('load',()=>{
    $('v3JoinLoading')?.remove()
    try{frame.dataset.roomView=String(!/^\/(?:onlineteacherv3|vibeclass)\/classroom-panel\/?$/.test(frame.contentWindow?.location.pathname||''))}
    catch{frame.dataset.roomView='true'}
  })
  frame.src=roomId&&window.__v3Account?.id
    ?classroomJoinHref(roomId)
    :'/onlineteacherv3/classroom-panel'+(roomId?'?room='+encodeURIComponent(roomId):'')
}
const v3PopupStyle=document.createElement('style')
v3PopupStyle.textContent=`
#overlay:has(#roomVisibility),#overlay:has(#v3JoinPanel){z-index:1100}
#dialog:has(#roomVisibility),#dialog:has(#v3JoinPanel){width:min(100% - 24px,600px);max-height:calc(100dvh - 24px);overflow:auto;border-radius:16px}
#dialog:has(#roomVisibility) #modalFoot{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
#dialog:has(#roomVisibility) #startDemo{grid-row:1;min-height:48px;border-radius:12px;width:100%;background:#0755ef;color:white}
#dialog:has(#roomVisibility) #modalDone{border:0;background:none;min-height:40px}
#dialog:has(#roomVisibility) #readyName{box-sizing:border-box;width:100%;min-height:44px;border-radius:8px}
.v3-mic-preference{min-height:42px;display:flex;justify-content:space-between;align-items:center;gap:12px}
.v3-mic-preference input{appearance:none;width:38px;height:22px;border:0;border-radius:20px;background:#67758a;position:relative;cursor:pointer}
.v3-mic-preference input:before{content:'';position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:white}
.v3-mic-preference input:checked{background:#0755ef}
.v3-mic-preference input:checked:before{left:19px}
.v3-mic-preference input:focus-visible{outline:2px solid #0755ef;outline-offset:3px}
#v3JoinLoading{margin:8px 16px}
#v3JoinPanel{display:block;width:100%;height:min(51dvh,350px);border:0;background:white}
#v3JoinPanel[data-room-view=true]{height:min(74dvh,680px)}
#dialog:has(#v3JoinPanel){position:relative}
#dialog:has(#v3JoinPanel) .dialoghead{position:absolute;right:12px;top:12px;z-index:1;padding:0;border:0;background:transparent}
#dialog:has(#v3JoinPanel) #modalTitle{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
#dialog:has(#v3JoinPanel) #modalBody{padding:0}
#dialog:has(#v3JoinPanel) #modalFoot{display:none}
#v3InlineAudio{position:fixed;right:12px;bottom:72px;z-index:20;width:min(380px,calc(100% - 24px));background:white;border:1px solid #d8e2f1;border-radius:12px;padding:8px;box-shadow:0 8px 24px #10265020}
#v3InlineAudio iframe{display:block;width:100%;height:min(240px,42dvh);border:0}
body:has(#overlay:not([hidden])) #v3InlineAudio{visibility:hidden}
`
document.head.append(v3PopupStyle)
const v3PriorAction=doAction
doAction=function(action){
  const [command,...parts]=String(action||'').split(':'),value=parts.join(':').trim()
  if(command==='join-code'||command==='join-submit'||command==='join'){
    if(command==='join-code'||command==='join'&&!value){
      v3OpenJoinPanel()
      return
    }
    const raw=command==='join-submit'?document.getElementById('joinCode')?.value?.trim():value
    const roomId=parseClassroomInvitation(raw,location.origin)
    if(!roomId){toast('Enter a valid VibeSchool classroom link or room ID.');return}
    v3OpenJoinPanel(roomId)
    return
  }
  if(command==='remote-admit'||command==='raise-hand'){
    toast('Use a real VibeClass invitation to join the classroom.')
    return
  }
  if(command==='toggle-offline'){
    toast('Offline simulation is unavailable. Reconnect using your actual network.')
    return
  }
  if(command==='answer'){
    toast('Submit a response from your own authorized Viber account in the invited VibeClass.')
    return
  }
  return v3PriorAction(action)
}
finishSession=async function(){
  if(v3EndBusy)return
  if(!v3RoomId()){toast('No confirmed VibeClass to end.');return}
  v3EndBusy=true
  {
    try{const ended=await v3LiveCall('end',{roomId:v3RoomId(),version:session.version});if(ended.id!==v3RoomId())throw Error('Classroom changed before end acknowledgement.');v3TrackVersion(ended);session.endedAt=Date.now();session.mic=false;v3StopRoster();v3CloseRefresh();logEvent('end','Class ended');save(false);if(surface==='board')switchSurface('slides');studioMode='ended';view='draft';summaryTab='Overview';renderSummary();return}
    catch(error){uStatus(error.message);toast('Class was not ended on the server. Try again.');return}finally{v3EndBusy=false}
  }
}
const v3RenderSummaryLocal=renderSummary
renderSummary=function(){
  v3RenderSummaryLocal()
  const confirmed=!!v3RoomId()&&!!session.endedAt
  const chip=summary.querySelector('.modechip');if(chip)chip.textContent=confirmed?'VibeClass ended':'Classroom unverified'
  const content=summary.querySelector('.summaryContent');if(content){content.textContent='';const h=document.createElement('h1');h.textContent=confirmed?'Class ended':'Classroom unverified';const msg=document.createElement('p');msg.className='muted';msg.textContent=confirmed?'The server acknowledged the end of this VibeClass. Permanent attendance and delivery details are not confirmed in this view.':'No server acknowledgement is available.';content.append(h,msg)}
  summary.querySelectorAll('[data-summary]').forEach(button=>{button.hidden=true;button.disabled=true})
  const exportButton=$('exportSummary');if(exportButton){exportButton.hidden=true;exportButton.disabled=true;exportButton.onclick=null}
}
openReady=function(){
  if(surface==='board')switchSurface('slides')
  save(false)
  modal('Go Live',`<div class="field"><label for="readyName">Class title</label><input id="readyName" maxlength="120" value="${esc(deck.title)}" required></div>
  <label class="v3-mic-preference" title="Opens classroom audio controls after the room starts"><span>Microphone</span><input id="v3OpenMicOnStart" type="checkbox" role="switch" aria-describedby="v3MicHint"></label>
  <small id="v3MicHint">Open microphone controls after going live. You can unmute there.</small>
  <div class="field"><label for="roomVisibility">Classroom visibility</label><select id="roomVisibility" required><option value="">Choose visibility</option><option value="public">Public classroom</option><option value="unlisted">Unlisted · invitation only</option></select></div>`,
  `<button type="button" class="secondary" id="modalDone">Cancel</button><button type="button" class="primary" id="startDemo">${ico('live')} Go Live</button>`)
  v3HideNavigationForModal()
  const feedback=document.createElement('p')
  feedback.setAttribute('role','alert');feedback.hidden=true
  $('modalBody').append(feedback)
  const showError=message=>{feedback.textContent=message;feedback.hidden=false}
  const button=$('startDemo')
  if(button){button.innerHTML=ico('live')+' Go Live';button.onclick=async()=>{
    if(button.disabled||v3StartBusy)return
    feedback.hidden=true
    if(studioMode==='live'&&v3RoomId()){
      button.disabled=true;button.textContent='Entering…'
      try{if(!await v3ContinuityRestore(v3RoomId()))showError('Private classroom entry not confirmed. Retry Return to class.')}
      finally{if(button.isConnected){button.disabled=false;button.textContent='Return to class'}}
      return
    }
    const name=$('readyName').value.trim()
    if(!name){showError('Enter a session title');$('readyName').focus();return}
    const visibility=$('roomVisibility').value
    if(!['public','unlisted'].includes(visibility)){showError('Choose Public or Unlisted');toast('Choose Public or Unlisted');$('roomVisibility').focus();return}
    const showMicrophone=$('v3OpenMicOnStart').checked
    button.disabled=true;button.textContent='Starting…'
    try{
      await beginLive(name,'waiting',visibility,()=>{
        const roomId=v3RoomId(),account=window.__v3Account?.id
        if(roomId&&account===user?.id){
          // Preference only; the original Studio owns one muted audio mount after activation.
          try{sessionStorage.setItem('vibe-v3:'+account+':host-audio:'+roomId,showMicrophone?'open':'closed')}catch{}
          $('readyName').disabled=true;$('roomVisibility').disabled=true
          $('v3OpenMicOnStart').disabled=true
          button.textContent='Entering classroom…'
        }
      })
    }catch(error){
      const message=error instanceof Error?error.message:'Could not start VibeClass. Try again.'
      uStatus(message);toast(message);showError(message)
    }finally{if(button.isConnected){button.disabled=false;button.innerHTML=studioMode==='live'&&v3RoomId()?'Return to class':ico('live')+' Go Live'}}
  }}
}

endConfirm=function(){
  if(!v3RoomId()){toast('No confirmed VibeClass to end.');return}
  modal('End class?',`<div class="hint">Ending closes the real VibeClass for all participants. Your private preparation remains separate.</div><div class="panelCard"><div class="stateRow"><strong>Session time</strong><span>${liveTime()}</span></div><div class="stateRow"><span>Published slide prompts</span><strong id="v3EndSlidePrompts">Unavailable</strong></div><div class="stateRow"><span>Published whiteboard prompts</span><strong id="v3EndBoardPrompts">Unavailable</strong></div><p class="muted" id="v3EndCountNote" role="status">Publication counts not verified. Final delivery totals appear in the saved summary.</p></div>`,`<button class="secondary" id="modalDone">Keep teaching</button><button class="danger" id="confirmEnd">End class</button>`)
  v3PaintEndCounts()
  const button=$('confirmEnd');if(button)button.onclick=async()=>{if(button.disabled)return;button.disabled=true;try{await finishSession();if(studioMode==='ended')closeModal()}finally{if(button.isConnected)button.disabled=false}}
}
const v3RenderFooterLocal=renderFooter
renderFooter=function(){
  v3WithPreparationChrome(v3RenderFooterLocal)
  if(!v3StudioActivated())return
  const mic=$('liveMic')
  if(mic){
    mic.classList.remove('mutedMic')
    mic.innerHTML=ico('mic')+'<span>Audio</span>'
    mic.title='Open VibeClass microphone controls'
    mic.setAttribute('aria-label','Open VibeClass microphone controls')
    mic.onclick=v3OpenClassControls
  }
}
function v3OpenClassControls(){
  const roomId=v3RoomId()
  if(!roomId||!v3StudioActivated()||!P.hidden||$('app')?.inert){toast('Confirm classroom entry before opening audio.');return false}
  let panel=$('v3InlineAudio')
  if(panel?.dataset.room===roomId){panel.hidden=false;panel.querySelector('button')?.focus();return true}
  panel?.remove()
  panel=document.createElement('section')
  panel.id='v3InlineAudio'
  panel.dataset.room=roomId
  panel.setAttribute('aria-label','Classroom microphone controls')
  const hide=document.createElement('button')
  hide.type='button';hide.className='secondary';hide.textContent='Hide microphone controls'
  hide.onclick=()=>{panel.hidden=true;$('liveMic')?.focus()}
  const frame=document.createElement('iframe')
  frame.title='Classroom microphone'
  frame.allow='microphone; autoplay'
  frame.src='/onlineteacherv3/studio/audio?room='+encodeURIComponent(roomId)
  panel.append(hide,frame)
  $('app').append(panel)
  hide.focus()
  return true
}
function v3MaybeOpenStartAudio(){
  if(!v3StudioActivated()||!P.hidden||$('app')?.inert)return
  const key='vibe-v3:'+window.__v3Account.id+':host-audio:'+v3RoomId()
  try{
    const preference=sessionStorage.getItem(key)
    if(preference==='open'){if(v3OpenClassControls())sessionStorage.removeItem(key)}
    else if(preference==='closed')sessionStorage.removeItem(key)
  }catch{}
}
const v3ModeLocal=updateMode
function v3HostNavigation(){
  if(!v3StudioActivated()||!P.hidden)return
  R.hidden=false;R.innerHTML=I('link')+' Invite Vibers';R.onclick=inviteModal
}
updateMode=function(){if(studioMode==='live'&&!v3RoomId()){studioMode='prepare';session=null;program=null;programBlank=false;view='draft';v3StopRoster()}v3WithPreparationChrome(v3ModeLocal);if(v3StudioActivated()){
  $('modeChip').innerHTML='<i></i> '+(session.paused?'Paused':'Live');v3HostNavigation();v3MaybeOpenStartAudio()
}else{R.onclick=()=>{if(isHostLive()){toast('Start a confirmed VibeClass first.');return}save(false);go('home')}}}
const v3HostStudioLocal=hostStudio
hostStudio=function(){v3WithPreparationChrome(v3HostStudioLocal);v3HostNavigation()}
join=function(id){
  if(id==='own-live'){if(v3RoomId())inviteModal();else toast('Start a real VibeClass first.');return}
  const room=parseClassroomInvitation(id,location.origin)
  if(room){v3OpenJoinPanel(room);return}
  toast('Use an authorized VibeClass invitation or room ID.')
}
const v3InspectorLocal=renderLiveInspector
renderLiveInspector=function(){v3InspectorLocal();if(studioMode==='live'&&v3RoomId()&&!v3RosterKnown){
  const counts=$('inspector')?.querySelector('.classCounts');if(counts)counts.textContent='Checking participants…'
  const status=$('lPeople')?.parentElement?.querySelector('.stateRow .muted');if(status)status.textContent='Not yet verified'
}}
// Roster refresh and classroom-media teardown are different lifecycles.
function v3ResetRoster(){
  ++v3RosterGeneration;clearInterval(v3RosterTimer);v3RosterTimer=0;v3RosterBusy=false;v3RosterKnown=false;v3CuePrompt=null
}
function v3StopRoster(){
  v3PublishedCounts=null;v3PaintEndCounts()
  v3ResetRoster()
  $('v3InlineAudio')?.remove()
  v3BoardDetach()
  v3PromptCloseDock()
  // Confirmed class termination (or invalid room/page exit) stops capture,
  // but does not close CreatorTools: the completed private preview must survive.
  outputEnabled=false;creatorContent=null
  if(creatorOwnsRecording()){
    creatorController.stopRecording()
    creatorController.hide()
  }
}
function v3ApplyRoster(room,waiting){
  if(!Array.isArray(room.participants)||!Array.isArray(waiting.requests))throw Error('Participant roster was not acknowledged.')
  const joined=room.participants.map(p=>({initial:p.studentId,name:p.name||'Viber',status:'admitted',hand:p.needsHelp===true,connection:['recent','interrupted','unknown','departed','ended'].includes(p.connection)?p.connection:'unknown',mic:false}))
  const pending=waiting.requests.filter(p=>!joined.some(j=>j.initial===p.studentId)).map(p=>({initial:p.studentId,name:p.name||'Viber',status:'waiting',hand:false,mic:false}))
  const next=[...joined,...pending];const changed=!v3RosterKnown||JSON.stringify(session.people)!==JSON.stringify(next)
  session.people=next;v3RosterKnown=true
  if(changed&&studioMode==='live'&&document.activeElement!==$('liveNotes'))renderLiveInspector()
  return next
}
function v3RosterCurrent(generation,owner,account){
  return generation===v3RosterGeneration&&owner===session&&account===window.__v3Account?.id&&account===user?.id&&v3StudioActivated()
}
function v3DeactivateLiveSurface(){
  // Retain the same-account room and draft for recovery; no replacement session.
  v3ContinuityActive=null
  v3StopRoster();v3CloseRefresh()
  if(studioMode==='live')updateMode()
}
async function v3ReadRoster(){
  if(!v3StudioActivated())return null
  const id=v3RequireRoom(),owner=session,account=window.__v3Account.id,generation=v3RosterGeneration
  const current=()=>v3RosterCurrent(generation,owner,account)
  const device=owner.nativeHostDeviceId||(owner.nativeHostDeviceId=crypto.randomUUID())
  const room=await v3NativeHostCall('get',{roomId:id,presenceDeviceId:device})
  if(!current())return null
  if(room?.id!==id||room.teacher!==true||room.mode!=='open'||!Number.isSafeInteger(room.version)||!['active','paused','ended'].includes(room.status)){
    v3DeactivateLiveSurface();throw Error('Classroom authority was not acknowledged.')
  }
  if(room.version<(owner.version||0))return null
  v3TrackVersion(room)
  if(room.status==='ended'){
    v3DeactivateLiveSurface()
    // Existing archive finalizer re-reads the ended room; no new end engine.
    await finishSession()
    return null
  }
  const paused=room.status==='paused'
  if(owner.paused!==paused){owner.paused=paused;updateMode()}
  const waiting=await v3LiveCall('wait_list',{roomId:id})
  if(!current())return null
  v3ApplyRoster(room,waiting)
  if(room.presentedPromptId!==v3CuePrompt)v3CuePrompt=null
  return {room,waiting}
}
function v3StartRoster(){
  if(!v3StudioActivated()||v3RosterTimer)return
  v3ResetRoster()
  const generation=v3RosterGeneration,owner=session,account=window.__v3Account.id
  const existing=$('v3InlineAudio');if(existing&&existing.dataset.room!==v3RoomId())existing.remove()
  const tick=async()=>{
    if(generation!==v3RosterGeneration)return
    if(!v3RosterCurrent(generation,owner,account)){
      v3StopRoster();v3CloseRefresh()
      if(account!==window.__v3Account?.id||account!==user?.id){const app=$('app');if(app)app.inert=true}
      return
    }
    if(v3RosterBusy)return
    v3RosterBusy=true
    try{await v3ReadRoster()}
    catch(error){
      if(!v3RosterCurrent(generation,owner,account))return
      if(['ACCESS_DENIED','SIGN_IN_REQUIRED','ACCOUNT_CHANGED','ROOM_ENDED','STATE_UNVERIFIED'].includes(error.code)){
        v3DeactivateLiveSurface()
        if(error.code==='ROOM_ENDED')await finishSession()
      }else{v3RosterKnown=false;uStatus(error.message);if(document.activeElement!==$('liveNotes'))renderLiveInspector()}
    }finally{if(generation===v3RosterGeneration)v3RosterBusy=false}
  }
  v3RosterTimer=setInterval(tick,4000);void tick()
}
window.addEventListener('pagehide',v3StopRoster)
const v3ShowProgramLocal=showProgram
let v3PendingCue = null
let v3CueTimer = 0
// Browser monotonic clock; isolated hosts may only provide Date.
const v3CueNow = () => typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()

async function v3FlushCue() {
  if (v3CueBusy || v3CueTimer || !v3PendingCue) return
  const cue = v3PendingCue
  if (studioMode !== 'live' || view !== 'program' || session?.paused || programBlank ||
      cue.roomId !== v3RoomId() || cue.promptId !== v3CuePrompt || cue.mode !== programCue) {
    v3PendingCue = null
    return
  }
  // Bound request starts, not idle time after network completion.
  const delay = 75 - (v3CueNow() - v3CueAt)
  if (delay > 0) {
    v3CueTimer = setTimeout(() => {
      v3CueTimer = 0
      return v3FlushCue()
    }, delay)
    return
  }

  v3PendingCue = null
  v3CueBusy = true
  v3CueAt = v3CueNow()
  try {
    await v3LiveCall('presentation_cue', cue)
  } catch (error) {
    if (cue.roomId === v3RoomId() && cue.promptId === v3CuePrompt && cue.mode === programCue) {
      uStatus(error.message)
    }
  } finally {
    v3CueBusy = false
    void v3FlushCue()
  }
}
// A single normalized cue geometry for local preparation, preview and live.
function v3CueGeometry(page,event){
  const bounds=page.getBoundingClientRect()
  if(!bounds.width||!bounds.height)return null
  return {x:Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width)),
    y:Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height))}
}
function v3SizeSpotlight(page,cue,x='--px',y='--py'){
  const radius=Math.round(Math.min(page.clientWidth,page.clientHeight)*0.14)
  if(radius>0)cue.style.setProperty('background',
    'radial-gradient(circle '+radius+'px at var('+x+', 50%) var('+y+', 50%), transparent 90%, #14223c85 100%)')
}
function v3PlaceCue(page,cue,event,x='--px',y='--py'){
  const position=v3CueGeometry(page,event)
  if(!position)return null
  cue.style.setProperty(x,(position.x*100)+'%')
  cue.style.setProperty(y,(position.y*100)+'%')
  return position
}
let v3ProgramCueResize=null
showProgram=function(){
  const host=$('programStage')
  host.onpointerdown=null
  v3ProgramCueResize?.disconnect()
  v3ProgramCueResize=null
  const shared=studioMode==='live'&&view==='program'&&!!v3RoomId()
  if(shared&&(session?.paused||programBlank)){
    programCue='none'
    v3PendingCue=null
  }
  v3ShowProgramLocal()
  const page=host.querySelector('.programPage'),cue=$('programCue')
  if(host.hidden||!page||!cue)return
  const enabled=programCue==='pointer'||programCue==='spotlight'
  if(page.style)page.style.touchAction=enabled?'none':''
  if(programCue==='spotlight'){
    v3SizeSpotlight(page,cue)
    if(typeof ResizeObserver==='function'){
      v3ProgramCueResize=new ResizeObserver(()=>v3SizeSpotlight(page,cue))
      v3ProgramCueResize.observe(page)
    }
  }
  const moveCue=async event=>{
    const mode=programCue
    if((mode!=='pointer'&&mode!=='spotlight')||(shared&&(session?.paused||programBlank)))return
    const currentPage=host.querySelector('.programPage'),currentCue=$('programCue')
    if(!currentPage||!currentCue)return
    if(mode==='spotlight')v3SizeSpotlight(currentPage,currentCue)
    const position=v3PlaceCue(currentPage,currentCue,event)
    if(!position||!shared||studioMode!=='live'||view!=='program')return
    const promptId=v3CuePrompt,roomId=v3RoomId()
    if(!promptId||!roomId)return
    v3PendingCue={roomId,promptId,mode,x:Math.round(position.x*1000),y:Math.round(position.y*1000)}
    return v3FlushCue()
  }
  host.onpointermove=moveCue
  host.onpointerdown=event=>{if(event.pointerType!=='mouse')return moveCue(event)}
}
const v3RenderToolsLocal=renderTools
renderTools=function(){
  v3RenderToolsLocal()
  if(studioMode!=='live'||view!=='program'||!v3RoomId())return
  const tools=$('tools'),previous=tools.onclick
  tools.onclick=async e=>{
    const name=e.target.closest('[data-session-tool]')?.dataset.sessionTool
    if(name!=='Pointer'&&name!=='Spotlight'){previous?.(e);return}
    if(v3CueBusy)return
    v3CueBusy=true
    try{const id=v3RequireRoom(),room=await v3LiveCall('get',{roomId:id});if(!isRoomId(v3CuePrompt)||room.presentedPromptId!==v3CuePrompt)throw Error('Present the current slide or board first.');const promptId=v3CuePrompt;const mode=programCue===name.toLowerCase()?'none':name.toLowerCase();v3PendingCue=null;clearTimeout(v3CueTimer);v3CueTimer=0;v3CueAt=v3CueNow();await v3LiveCall('presentation_cue',{roomId:id,promptId:room.presentedPromptId,mode,x:500,y:500});if(id!==v3RoomId()||promptId!==v3CuePrompt||view!=='program')return;programCue=mode;showProgram();renderTools()}catch(error){uStatus(error.message);toast(error.message)}finally{v3CueBusy=false;void v3FlushCue()}
  }
}
// The active spotlight intercepts pointer movement even over the canonical
// canvas iframe; every other tool retains its existing editing behavior.
const v3DraftSpot=$('spot'),v3DraftSlide=$('slide'),v3SetToolLocal=setTool
v3DraftSpot.style.touchAction='none'
function v3RefreshDraftSpot(){
  const enabled=activeTool==='Spotlight'
  v3DraftSpot.style.pointerEvents=enabled?'auto':'none'
  if(enabled)v3SizeSpotlight(v3DraftSlide,v3DraftSpot,'--sx','--sy')
}
setTool=function(name){
  const result=v3SetToolLocal(name)
  if(name==='Spotlight'){
    v3DraftSpot.style.setProperty('--sx','50%')
    v3DraftSpot.style.setProperty('--sy','50%')
  }
  v3RefreshDraftSpot()
  return result
}
v3DraftSlide.onpointermove=event=>{
  if(activeTool==='Spotlight'){
    v3RefreshDraftSpot()
    v3PlaceCue(v3DraftSlide,v3DraftSpot,event,'--sx','--sy')
  }
}
v3DraftSpot.onpointerdown=event=>{
  if(activeTool==='Spotlight'){
    event.preventDefault()
    v3DraftSlide.onpointermove(event)
  }
}
if(typeof ResizeObserver==='function'){
  const observer=new ResizeObserver(v3RefreshDraftSpot)
  observer.observe(v3DraftSlide)
}
v3RefreshDraftSpot()
const v3MenuAtLocal=menuAt
menuAt=function(anchor,items){
  const connected=items.map(item=>{
    if(item.label==='Hide presentation'||item.label==='Restore presentation')return {...item,fn:async()=>{try{const room=await v3LiveCall('get',{roomId:v3RequireRoom()});if(!isRoomId(room.presentedPromptId))throw Error('Present something first.');const blank=item.label==='Hide presentation';const result=await v3LiveCall('presentation_blank',{roomId:v3RoomId(),version:room.version,promptId:room.presentedPromptId,blank});v3TrackVersion(result);programBlank=blank;view='program';updateMode()}catch(error){uStatus(error.message);toast(error.message)}}}
    if(item.label==='Pause presentation'||item.label==='Resume session')return {...item,fn:async()=>{
      const next=!session.paused
      try{const result=await v3LiveCall(next?'pause':'resume',{roomId:v3RoomId(),version:session.version});v3TrackVersion(result);session.paused=next;updateMode();toast(next?'Presentation paused. Vibers remain connected.':'Session resumed.')}
      catch(error){uStatus(error.message);toast(error.message)}
    }}
    return item
  })
  return v3MenuAtLocal(anchor,connected)
}

// Return to a server-published teaching snapshot, not an editable deck
// object. This reuses the same canonical publication command and ACK.
function v3LastTeachingPrompt(room){
  const current=v3ActivityPrompt(room)
  if(v3ActivitySlide(current))return current
  const history=Array.isArray(room.history)?room.history:[]
  const selected=history.find(p=>p.id===current?.id)
  const limit=Number.isSafeInteger(selected?.position)?selected.position:Infinity
  return history.filter(p=>isRoomId(p.id)&&Number.isSafeInteger(p.position)&&p.position<limit&&v3ActivitySlide(p))
    .sort((a,b)=>b.position-a.position)[0]||null
}
resumeLastSlide=async function(){
  if(!v3RoomId()||session.paused||v3PresentBusy||v3ActivityBusy)return
  const ctx=v3ActivityContext()
  v3PresentBusy=true
  try{
    const room=await v3LiveCall('get',{roomId:ctx.roomId})
    if(!v3ActivityRoom(room,ctx))throw Error('Classroom changed. Refresh before returning.')
    const previous=v3LastTeachingPrompt(room),slide=v3ActivitySlide(previous)
    if(!slide)throw Error('No previously published slide is available.')
    let result=room,publishError
    if(room.presentedPromptId===previous.id&&room.presentationBlank===true){
      try{result=await v3LiveCall('presentation_blank',{roomId:ctx.roomId,version:room.version,promptId:previous.id,blank:false})}
      catch(error){publishError=error;result=null}
    }else if(room.presentedPromptId!==previous.id){
      try{result=await v3LiveCall('publish_slide',{roomId:ctx.roomId,version:room.version,requestId:crypto.randomUUID(),
        number:slide.number,total:slide.total,slide:{title:slide.title,body:previous.body,theme:slide.theme,layout:slide.layout,font:slide.font,diagram:slide.diagram}})}
      catch(error){publishError=error;result=null}
    }
    if(!v3ActivityCurrent(ctx))return
    const ack=r=>v3ActivityRoom(r,ctx)&&r.presentationBlank!==true&&
      v3ActivityPrompt(r)?.kind==='teach'&&v3ActivityPrompt(r)?.body===previous.body
    if(!ack(result))result=await v3LiveCall('get',{roomId:ctx.roomId})
    if(!ack(result))throw publishError||Error('Return to the published slide was not acknowledged.')
    const restored=v3ContinuityProgram(result)
    if(!restored||restored.v3RestoredPrompt!==result.presentedPromptId)throw Error('Shared slide could not be restored.')
    v3TrackVersion(result);v3BoardDetach()
    if(surface==='board')switchSurface('slides')
    program=restored;session.lastSlide=structuredClone(restored);session.activity=null
    programBlank=false;programCue='none';v3CuePrompt=result.presentedPromptId;view='program'
    logEvent('slide','Resumed: '+slide.title);updateMode();creatorContent=null;syncOutput(true)
  }catch(error){if(v3ActivityCurrent(ctx)){uStatus(error.message);toast(error.message)}}
  finally{v3PresentBusy=false}
}

// Persistent private teleprompter: reuse the approved renderer, scroll loop and
// account-scoped preferences; never copy private scripts to the public program.
const v3PromptDock=document.createElement('section')
v3PromptDock.id='v3PromptDock'
v3PromptDock.hidden=true
v3PromptDock.setAttribute('aria-label','Private teleprompter')
$('work').append(v3PromptDock)
const v3PromptStyle=document.createElement('style')
v3PromptStyle.textContent=
 '#nav:has(#v3PromptToggle){grid-template-columns:repeat(6,minmax(0,1fr))}'+
 '#v3PromptToggle{min-width:0;white-space:nowrap}'+
 '#work:has(>#v3PromptDock:not([hidden])){grid-template-rows:minmax(0,1fr) auto}'+
 '#v3PromptDock{grid-column:1/-1;min-width:0;max-height:min(32dvh,240px);display:flex;flex-direction:column;overflow:hidden;background:#fff;border:1px solid #c8d7ef;border-radius:10px;color:#101c3c;z-index:1}'+
 '#v3PromptDock[hidden]{display:none!important}'+
 '#v3PromptDock .v3PromptHead{display:flex;gap:6px;align-items:center;padding:3px 6px;background:#f7faff;flex-shrink:0}'+
 '#v3PromptDock #roleSwitch{position:static;z-index:auto;flex:none;margin:0;box-shadow:none;white-space:nowrap}'+
 '#v3PromptDock .v3PromptHead strong{font-size:12px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'+
 '#v3PromptSource{font-size:10px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'+
 '#v3PromptDock button{font-size:12px;min-height:30px;padding:3px 7px}'+
 '#v3PromptDock .v3PromptBody{min-height:0;overflow:auto;padding:4px 6px;display:grid;gap:4px}'+
 '#v3PromptDock .u-prompt{height:clamp(42px,12dvh,110px);min-height:42px}'+
 '#v3PromptDock #uWords{padding:6px 12px 35px;line-height:1.35}'+
 '#v3PromptDock .u-row{gap:4px;flex-wrap:wrap}'+
 '#v3PromptDock details>summary{cursor:pointer;font-size:12px}'+
 '#v3PromptDock[data-collapsed=true] .v3PromptBody{display:none}'+
 '@media(max-width:700px){#v3PromptDock{max-height:30dvh}#v3PromptToggle{font-size:10px}}'+
 '@media(max-height:450px){#v3PromptDock{max-height:35dvh}#v3PromptDock .u-prompt{height:42px}#v3PromptDock .v3PromptHead{padding:1px 4px}}'+
 // Short landscape: place the private script beside, not over, the stage.
 '@media(min-width:560px) and (max-height:450px){'+
 '#work:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true])){grid-template-columns:minmax(0,1fr) minmax(180px,32vw);grid-template-rows:minmax(0,1fr)}'+
 '#work:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true]))>.center{grid-column:1;grid-row:1}'+
 '#work:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true]))>.rail,#work:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true]))>.right{display:none}'+
 '#work.showrail:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true]))>.rail,#work.showright:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true]))>.right{display:flex;position:absolute;top:0;bottom:0;z-index:10;width:min(285px,80vw);max-height:100%}'+
 '#work.showrail:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true]))>.rail{left:0}'+
 '#work.showright:has(>#v3PromptDock:not([hidden]):not([data-collapsed=true]))>.right{right:0}'+
 '#app:has(#v3PromptDock:not([hidden]):not([data-collapsed=true])) :is(#mobileRail,#mobileRight){display:inline-flex}'+
 '#work>#v3PromptDock:not([hidden]):not([data-collapsed=true]){grid-column:2;grid-row:1;max-height:100%;min-height:0}'+
 '#v3PromptDock .v3PromptHead{flex-wrap:wrap}#v3PromptDock .v3PromptHead strong{flex-basis:100%}'+
 '#v3PromptDock .u-prompt{height:clamp(42px,22dvh,110px)}}'+
 // Preserve usable teaching space on short landscape phones without hiding
 // classroom controls or changing the approved workspace / saved orientation.
 '@media(min-width:560px) and (max-height:450px){'+
 '#app[data-mode=live]:has(#v3PromptDock:not([hidden])){grid-template-rows:36px 38px minmax(0,1fr) 42px;gap:3px;padding:4px}'+
 '#app[data-mode=live]:has(#v3PromptDock:not([hidden])) .center{grid-template-rows:34px minmax(0,1fr);gap:3px}'+
 '#app[data-mode=live]:has(#v3PromptDock:not([hidden])) #nav{padding:2px}'+
 '#app[data-mode=live]:has(#v3PromptDock:not([hidden])) #nav button{height:30px}'+
 '#app[data-mode=live]:has(#v3PromptDock:not([hidden])) .sessionFooter button{height:32px}'+
 '#app[data-mode=live]:has(#v3PromptDock:not([hidden])) #tools button{min-height:28px}'+
 '#app[data-mode=live]:has(#v3PromptDock:not([hidden])) .stagefoot{bottom:4px}}'

document.head.append(v3PromptStyle)
let v3PromptFitFrame=0
function v3PromptRefit(){
  cancelAnimationFrame(v3PromptFitFrame)
  v3PromptFitFrame=requestAnimationFrame(()=>{
    v3PromptFitFrame=requestAnimationFrame(()=>{v3PromptFitFrame=0;if(P.hidden)fit()})
  })
}
if(typeof ResizeObserver==='function'){
  const v3PromptFitObserver=new ResizeObserver(v3PromptRefit)
  v3PromptFitObserver.observe($('stage'))
  v3PromptFitObserver.observe(v3PromptDock)
}
window.addEventListener('resize',v3PromptRefit)
let v3PromptFollow=true,v3PromptNoteKey=null,v3PromptNoteText=null
let v3PromptBuilding=false,v3PromptPreserveStop=false,v3PromptExternal=0
const v3PromptRole=$('roleSwitch')
const v3PromptRoleParent=v3PromptRole?.parentNode
const v3PromptRoleNext=v3PromptRole?.nextSibling
function v3PromptRestoreRole(){
  if(v3PromptRole&&v3PromptRoleParent&&v3PromptDock.contains(v3PromptRole))
    v3PromptRoleParent.insertBefore(v3PromptRole,v3PromptRoleNext?.parentNode===v3PromptRoleParent?v3PromptRoleNext:null)
}
const v3PromptOriginalStop=stopPrompt
const v3PromptOriginalClose=uClose
const v3PromptOriginalOpen=uOpen
const v3PromptOriginalHead=uHead
const v3PromptOriginalPanel=promptPanel
const v3PromptOriginalAction=uAction
const v3PromptOriginalPaintNav=paintNav
const v3PromptOriginalRender=render
const v3PromptOriginalMode=updateMode
function v3PromptActive(){return !v3PromptDock.hidden&&P.hidden&&studioMode!=='ended'}
function v3PromptSlide(){
  // A board interlude retains the selected presentation slide as the script
  // context. Never replace that script with an empty/private board note.
  const slide=surface==='board'?presentationDeck?.slides[presentationIndex]:cur()
  if(!slide)return {key:'',text:''}
  let value=typeof slide.notes==='string'?slide.notes:''
  if(value.startsWith('VSLIDENOTES1:')){
    try{const data=JSON.parse(value.slice('VSLIDENOTES1:'.length));value=typeof data?.text==='string'?data.text:''}catch{value=''}
  }
  return {key:String(slide.id??'')+':'+String(surface==='board'?presentationIndex:idx),text:value}
}
function v3PromptLabel(){
  const label=$('v3PromptSource')
  if(label)label.textContent=v3PromptFollow?'Following slide notes':'Manual script'
  $('v3PromptToggle')?.setAttribute('aria-pressed',String(v3PromptActive()))
}
function v3PromptSync(force=false){
  if(!v3PromptActive()||!v3PromptFollow)return
  const note=v3PromptSlide()
  if(!force&&note.key===v3PromptNoteKey&&note.text===v3PromptNoteText)return
  const playing=promptPlaying
  v3PromptOriginalStop()
  v3PromptNoteKey=note.key;v3PromptNoteText=note.text
  // View-only synchronization: do not overwrite saved manual scripts or notes.
  promptY=0
  const words=$('uWords'),input=$('uScript')
  if(words){words.textContent=note.text;words.scrollTop=0}
  if(input)input.value=note.text
  if(playing&&note.text&&v3PromptDock.dataset.collapsed!=='true')startPrompt()
  v3PromptLabel()
}
function v3PromptCloseDock(){
  if(v3PromptDock.hidden)return
  v3PromptOriginalStop()
  v3PromptRestoreRole()
  v3PromptDock.hidden=true;v3PromptDock.replaceChildren()
  v3PromptDock.dataset.collapsed='false'
  v3PromptNoteKey=null;v3PromptNoteText=null
  v3PromptLabel();v3PromptRefit()
}
stopPrompt=function(){if(!v3PromptPreserveStop)return v3PromptOriginalStop()}
uClose=function(){
  // Preserve general tool cleanup (including recording/resource previews).
  // Closing the other tool must not stop the independent private dock.
  const previous=v3PromptPreserveStop
  v3PromptPreserveStop=v3PromptActive()||previous
  try{return v3PromptOriginalClose()}finally{v3PromptPreserveStop=previous}
}
uHead=function(title,body){
  if(!v3PromptBuilding)return v3PromptOriginalHead(title,body)
  v3PromptRestoreRole()
  v3PromptDock.innerHTML='<div class="v3PromptHead"><strong>Private teleprompter</strong><small id="v3PromptSource"></small><button type="button" data-v3-prompt="collapse" aria-expanded="true">Collapse</button><button type="button" data-v3-prompt="close" aria-label="Close teleprompter">Close</button></div><div class="v3PromptBody">'+body+'</div>'
  if(v3PromptRole)v3PromptDock.querySelector('.v3PromptHead').append(v3PromptRole)
  const content=v3PromptDock.querySelector('.v3PromptBody')
  const settings=document.createElement('details')
  const summary=document.createElement('summary');summary.textContent='Script and settings'
  settings.append(summary)
  for(const node of Array.from(content.children).slice(2))settings.append(node)
  content.append(settings)
}
promptPanel=function(){
  if(!P.hidden||studioMode==='ended'){v3PromptCloseDock();return v3PromptOriginalPanel()}
  const existing=v3PromptActive(),collapsed=existing&&v3PromptDock.dataset.collapsed==='true'
  if(!existing){
    uClose();panel.replaceChildren()
    v3PromptDock.hidden=false;v3PromptDock.dataset.collapsed='false'
  }
  v3PromptBuilding=true
  try{v3PromptOriginalPanel()}finally{v3PromptBuilding=false}
  $('uScript')?.addEventListener('input',()=>{v3PromptFollow=false;v3PromptLabel()})
  v3PromptDock.dataset.collapsed=String(collapsed)
  if(collapsed){const b=v3PromptDock.querySelector('[data-v3-prompt=collapse]');b.textContent='Expand';b.setAttribute('aria-expanded','false')}
  v3PromptSync(true);v3PromptLabel();v3PromptRefit()
}
uOpen=function(t='tools'){
  if(!P.hidden||studioMode==='ended'){v3PromptCloseDock();return v3PromptOriginalOpen(t)}
  if(t!=='prompt')return v3PromptOriginalOpen(t)
  if(D.open)D.close()
  if(v3PromptExternal){v3PromptFollow=false;v3PromptNoteKey=null;v3PromptNoteText=null;promptY=0;v3PromptOriginalStop()}
  else if(!v3PromptActive()){v3PromptFollow=true;v3PromptNoteKey=null;v3PromptNoteText=null;promptY=0}
  else return
  return promptPanel()
}
uAction=async function(action){
  if(action==='prompt-notes'&&v3PromptActive()){
    v3PromptFollow=true;v3PromptSync(true);return
  }
  // Existing script save/export actions take studioPrefs.script synchronously.
  // Supply the displayed follow-mode text without replacing the manual draft.
  if(v3PromptActive()&&v3PromptFollow&&['prompt-save','script-export'].includes(action)){
    const manual=studioPrefs.script
    studioPrefs.script=$('uScript')?.value||''
    let pending
    try{pending=v3PromptOriginalAction(action)}finally{studioPrefs.script=manual}
    return await pending
  }
  const external=/^(asset-prompt:|transcript-prompt$)/.test(action)
  if(external)v3PromptExternal++
  try{return await v3PromptOriginalAction(action)}finally{if(external)v3PromptExternal--}
}
v3PromptDock.addEventListener('click',e=>{
  const button=e.target.closest('button')
  if(!button)return
  if(button.dataset.v3Prompt==='close'){v3PromptCloseDock();$('v3PromptToggle')?.focus();return}
  if(button.dataset.v3Prompt==='collapse'){
    const collapsed=v3PromptDock.dataset.collapsed!=='true'
    v3PromptDock.dataset.collapsed=String(collapsed)
    button.textContent=collapsed?'Expand':'Collapse';button.setAttribute('aria-expanded',String(!collapsed))
    if(collapsed)v3PromptOriginalStop()
    v3PromptRefit();return
  }
  if(button.dataset.u)void uAction(button.dataset.u).catch(error=>toast(error?.message||'Teleprompter unavailable'))
})
paintNav=function(){
  v3PromptOriginalPaintNav()
  const button=document.createElement('button')
  button.type='button';button.id='v3PromptToggle';button.title='Private teleprompter'
  button.setAttribute('aria-label','Teleprompter')
  button.innerHTML=ico('note')+'Script'
  button.onclick=()=>{if(v3PromptActive())v3PromptCloseDock();else uOpen('prompt')}
  $('nav').append(button);v3PromptLabel()
}
function v3PromptRefresh(){
  if(!P.hidden||studioMode==='ended'){v3PromptCloseDock();return}
  v3PromptSync()
}
render=function(){const result=v3PromptOriginalRender();v3PromptRefresh();return result}
updateMode=function(){const result=v3PromptOriginalMode();v3PromptRefresh();return result}
// Product navigation can hide the workspace without calling updateMode.
if(typeof MutationObserver==='function')new MutationObserver(v3PromptRefresh).observe(P,{attributes:true,attributeFilter:['hidden']})
paintNav()

// A board remains private until the teacher explicitly publishes it. Updates
// use the existing classroom prompt, never a new prompt for each stroke.
let v3BoardLink=null,v3BoardTimer=0
function v3LiveModelSnapshot(snapshot){
  if(snapshot?.kind!=='slide'||typeof snapshot.body!=='string'||!snapshot.body.startsWith('VSLIDE1:'))return false
  try{
    const body=JSON.parse(snapshot.body.slice('VSLIDE1:'.length)).body
    if(typeof body!=='string')return false
    if(body.startsWith('VSLIDEDEMO1:')||body.startsWith('VSLIDEMULTIDEMO1:'))return true
    const prefix='VSLIDEVIS1:VBOARD1:'
    return body.startsWith(prefix)&&JSON.parse(body.slice(prefix.length)).objects.some(o=>o.kind==='diagram'&&!!o.demo)
  }catch{return false}
}
function v3BoardMatches(link){
  return !!link&&link.roomId===v3RoomId()&&studioMode==='live'&&!session?.paused&&!programBlank&&
    P.hidden&&surface===(link.kind==='slide'?'slides':'board')&&view==='draft'&&v3CanvasKey()===link.key&&
    idx===link.index&&deck.slides.length===link.total
}
function v3BoardLabel(){
  const button=$('livePresent')
  if(!button||studioMode!=='live')return
  const link=v3BoardLink
  const model=link?.kind==='slide'
  if(v3BoardMatches(link)){
    const label=model?(link.failed?'Retry model':link.sent||link.pending?'Model syncing…':'Model live'):(link.failed?'Retry board':link.sent||link.pending?'Board syncing…':'Board live')
    button.textContent=label;button.title=label;button.setAttribute('aria-label',label)
  }else{
    const label=surface==='board'?'Share board':'Present slide'
    button.innerHTML=ico('live')+' '+label
    button.title=label;button.setAttribute('aria-label',label)
  }
}
function v3BoardDetach(){
  clearTimeout(v3BoardTimer);v3BoardTimer=0;v3BoardLink=null;v3BoardLabel()
}
function v3BoardAcknowledged(room,roomId,promptId,body,kind='board'){
  return room?.id===roomId&&room.teacher===true&&room.mode==='open'&&room.status==='active'&&
    !room.presentationBlank&&room.presentedPromptId===promptId&&room.prompt?.kind===(kind==='slide'?'teach':'board')&&
    room.prompt.id===promptId&&room.prompt.body===body&&Number.isInteger(room.version)
}
// Match the server's public projection, not the private draft or an HTTP success alone.
function v3PresentationAcknowledged(room,context,snapshot){
  const promptId=room?.prompt?.id
  if(!isRoomId(promptId)||!Number.isInteger(room?.version)||room.version<(session.version||0))return false
  if(snapshot.kind!=='plain-slide')return v3BoardAcknowledged(room,context.roomId,promptId,snapshot.body,context.kind)
  const body=room.prompt.body
  if(typeof body!=='string'||!body.startsWith('VSLIDE1:')||!v3BoardAcknowledged(room,context.roomId,promptId,body,'slide'))return false
  try{
    const slide=JSON.parse(body.slice('VSLIDE1:'.length))
    return Object.keys(slide).length===8&&slide.title===snapshot.title.trim()&&slide.body===snapshot.body.trim()&&
      slide.theme===snapshot.theme&&slide.layout===snapshot.layout&&slide.font===snapshot.font&&
      slide.diagram==='none'&&slide.number===context.index+1&&slide.total===context.total
  }catch{return false}
}
function v3BoardAttach(room,context,snapshot){
  const promptId=room?.prompt?.id
  if(!isRoomId(promptId)||!v3BoardAcknowledged(room,context.roomId,promptId,snapshot.body,context.kind))throw Error('The shared board was not acknowledged.')
  if(!v3BoardMatches(context))return
  v3BoardLink={...context,promptId,body:snapshot.body,version:room.version,pending:null,sent:null,failed:false}
  v3BoardLabel()
}
function v3BoardSchedule(){
  const link=v3BoardLink
  if(!v3BoardMatches(link)){if(link)v3BoardDetach();return}
  if(link.failed||link.sent||!link.pending||v3BoardTimer)return
  v3BoardTimer=setTimeout(()=>{v3BoardTimer=0;void v3BoardFlush()},250)
}
function v3BoardQueue(){
  const link=v3BoardLink
  if(!v3BoardMatches(link)){if(link)v3BoardDetach();return}
  try{
    const snap=creatorSnapshot('draft')
    if(link.kind==='slide'){
      if(!v3LiveModelSnapshot(snap)){v3BoardDetach();toast('Model removed. Present the edited slide when ready.');return}
    }else if(snap.kind!=='board')throw Error('The selected board is unavailable.')
    // Latest full canonical snapshot wins, including undo/erase during flight.
    link.pending=snap.body===(link.sent||link.body)?null:snap.body
    v3BoardLabel();v3BoardSchedule()
  }catch(error){link.failed=true;v3BoardLabel();uStatus(error.message)}
}
async function v3BoardFlush(){
  const link=v3BoardLink
  if(!v3BoardMatches(link)){if(link)v3BoardDetach();return}
  if(link.failed||link.sent||!link.pending)return
  if(v3PresentBusy){v3BoardSchedule();return}
  const body=link.pending,expectedBody=link.body
  link.pending=null;link.sent=body;v3PresentBusy=true;v3BoardLabel()
  try{
    const send=version=>v3LiveCall(link.kind==='slide'?'slide_update':'board_update',{roomId:link.roomId,version,promptId:link.promptId,expectedBody,...(link.kind==='slide'?{slide:body}:{board:body})})
    let result
    try{result=await send(Math.max(link.version,session.version||0))}
    catch(error){
      // One bounded recovery: handle attendance version changes and dropped
      // acknowledgements without overwriting a different teacher's program.
      if(v3BoardLink!==link||!v3BoardMatches(link))return
      const current=await v3LiveCall('get',{roomId:link.roomId})
      if(v3BoardAcknowledged(current,link.roomId,link.promptId,body,link.kind))result=current
      else if(v3BoardAcknowledged(current,link.roomId,link.promptId,expectedBody,link.kind)&&v3BoardLink===link&&v3BoardMatches(link))result=await send(current.version)
      else{v3BoardDetach();toast(link.kind==='slide'?'Shared model changed. Your edits are private; present the slide again.':'Shared board changed. Your edits are private; use Share board to present again.');return}
    }
    if(!v3BoardAcknowledged(result,link.roomId,link.promptId,body,link.kind)||
       (link.kind==='board'&&result.version<=link.version))throw Error('Board update was not acknowledged.')
    if(v3BoardLink!==link||link.roomId!==v3RoomId())return
    link.body=body;link.version=result.version
    v3TrackVersion(result,true)
    if(program?.kind===link.kind&&program.slide.id===link.slideId){
      if(link.kind==='board'){
        const published=program.v3PublishedPrompt
        // Never redirect a different or newer acknowledged public program.
        if(!published||published.id!==link.promptId||published.roomId!==link.roomId||
           published.revision>=result.version||program.v3CanvasSnapshot?.kind!=='board'||
           program.v3CanvasSnapshot.body!==expectedBody)return
        program.v3PublishedPrompt={id:link.promptId,roomId:link.roomId,revision:result.version}
      }
      program.v3CanvasSnapshot={kind:link.kind,body}
      if(link.kind==='slide')session.lastSlide=structuredClone(program)
      creatorContent=null;syncOutput(true)
    }
  }catch(error){
    if(v3BoardLink===link){link.pending=link.pending??body;link.failed=true;uStatus(error.message);toast(link.kind==='slide'?'Model sync failed. Edits remain in your draft. Retry model.':'Board sync failed. Your edits remain saved privately. Retry board.')}
  }finally{
    link.sent=null;v3PresentBusy=false
    if(v3BoardLink===link){if(link.pending===link.body)link.pending=null;v3BoardLabel();v3BoardSchedule()}
  }
}
function v3BoardRetry(){
  const link=v3BoardLink
  if(!v3BoardMatches(link))return false
  link.failed=false;v3BoardQueue();v3BoardSchedule();return true
}
const v3BoardStore=v3CanvasStore
v3CanvasStore=function(api){const result=v3BoardStore(api);if(v3BoardLink)v3BoardQueue();return result}
const v3BoardRender=render
render=function(){const result=v3BoardRender();if(v3BoardLink&&!v3BoardMatches(v3BoardLink))v3BoardDetach();v3BoardLabel();return result}
const v3BoardMode=updateMode
updateMode=function(){const result=v3BoardMode();if(v3BoardLink&&!v3BoardMatches(v3BoardLink))v3BoardDetach();v3BoardLabel();return result}
const v3BoardFooter=renderFooter
renderFooter=function(){const result=v3BoardFooter();v3BoardLabel();return result}
if(typeof MutationObserver==='function')new MutationObserver(()=>{if(!P.hidden)v3BoardDetach()}).observe(P,{attributes:true,attributeFilter:['hidden']})
window.addEventListener('pagehide',v3BoardDetach)
