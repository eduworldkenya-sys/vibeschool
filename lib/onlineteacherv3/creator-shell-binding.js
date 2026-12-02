// Inserted inside the existing approved creator-tools IIFE by creator-shell-source.ts.
// No layout/CSS replacement, no separate editor, no VibeClass prerequisite.
let creatorController=null,creatorContent=null,creatorMeterFrame=0
function creatorGet(){
  const account=window.__v3Account
  if(!account?.id||!user||user.id!==account.id)throw Error('Sign in to use creator tools.')
  if(creatorController&&!creatorController.closed&&creatorController.ownerId!==account.id){creatorController.close();creatorController=null;creatorContent=null}
  if(!creatorController||creatorController.closed)creatorController=new CreatorTools({ownerId:account.id,onStatus:uStatus,onMedia:()=>{
    if(!creatorController)return
    cameraStream=creatorController.camera;micStream=creatorController.mic.stream;recording=creatorController.recording
    recordingFlag.hidden=!recording||recording.state==='inactive'
    if(toolPage==='audio')audioPanel()
    if(toolPage==='record')recordPanel()
  },onRecording:(blob,name)=>{downloadBlob(blob,name);toast('Local recording exported · '+name)},onCompanion:command=>{
    if(command==='play'){if(toolPage==='prompt')promptPlaying?stopPrompt():startPrompt();return}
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
const creatorRecordPanel=recordPanel
recordPanel=function(){
  creatorRecordPanel()
  const source=$('uRecSource')?.querySelector('option[value=screen]')
  if(source){source.remove();const select=$('uRecSource');if(!select.value)select.value='mic'}
  const note=panel.querySelector('.u-body>small')
  if(note)note.textContent=recording?.state==='recording'?'Recording locally · Stop to export.':'Local camera or microphone recording and download. Browser screen recording is temporarily unavailable. No upload.'
}
const creatorPriorAction=uAction
uAction=async function(action){
  const [key,...rest]=action.split(':'),id=rest.join(':')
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
window.addEventListener('pagehide',()=>{cancelAnimationFrame(creatorMeterFrame);creatorController?.close()})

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
    slide:s.v3Canvas||{title:kind==='board'?'':plain(s.title),body:kind==='board'?'':plain(s.body),theme:s.theme==='dark'?'night':s.theme==='mint'?'forest':s.theme==='ocean'?'ocean':'paper',layout:s.layout==='portrait'?'portrait':'wide',font:s.size==='large'?'large':'normal'}}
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
  const enabled=!!window.__v3Account?.id&&view==='draft'&&(!!cur().v3Canvas||surface==='board'||!!v3CanvasPendingTool)
  if(!enabled){v3CanvasVisible(false);v3CanvasLoaded='';return}
  if(!v3CanvasFrame){
    const f=document.createElement('iframe');f.title='Canonical VibeCanvas editor';f.src='/onlineteacherv3/studio?canvas=1'
    f.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:0;z-index:3;background:white'
    $('slide').append(f);v3CanvasFrame=f
  }
  v3CanvasVisible(true)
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
  if(mode==='Draw'){v3CanvasActivate('draw');return}
  if(mode==='Pointer'&&cur().v3Canvas){v3CanvasActivate('select');return}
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
  const api=v3CanvasEditor(),draft=api?.read()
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
function v3RoomId(){return session?.roomId||session?.id||null}
async function v3LiveCall(action,payload={}){
  const account=window.__v3Account
  if(!account?.id||user?.id!==account.id)throw Error('Sign in to use VibeClass.')
  const response=await fetch('/api/onlineteacherv3/studio',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action,expectedId:account.id,...payload})})
  const result=await response.json().catch(()=>null)
  if(!response.ok||!result?.ok)throw Error(result?.message||'VibeClass is temporarily unavailable.')
  return result.data
}
function v3TrackVersion(result){
  if(Number.isInteger(result?.version))session.version=result.version
  else if(Number.isInteger(session?.version))session.version++
}
const v3LocalBegin=beginLive
beginLive=async function(name,access){
  if(surface==='board')switchSurface('slides')
  try{
    const room=await v3LiveCall('start',{title:name})
    session={id:room.id,roomId:room.id,name:room.title||name,access,started:Date.now(),endedAt:null,mic:false,paused:false,people:[],messages:[],events:[],slides:new Set(),boards:new Set(),lastSlide:null,quizzes:0,note:'',takeHome:'',activity:null,version:room.version||0,chatEnabled:room.chat_enabled!==false}
    program=null;programBlank=false;studioMode='live';view='draft';programCue='none';save(false);updateMode()
    toast('VibeClass started · private until you present')
  }catch(error){uStatus(error.message);toast(error.message)}
}
const v3CanvasPresent=presentCurrent
presentCurrent=async function(){
  if(!session||session.paused)return
  try{
    const snapshot=creatorSnapshot('draft')
    let result
    if(snapshot.kind==='board'){
      result=await v3LiveCall('publish_board',{roomId:v3RoomId(),version:session.version,requestId:crypto.randomUUID(),board:snapshot.body})
    }else{
      const slide=snapshot.kind==='slide'
        ?{...cur(),body:snapshot.body}
        :{title:snapshot.title,body:snapshot.body,theme:snapshot.theme,layout:snapshot.layout,font:snapshot.font,diagram:cur().diagram,notes:cur().notes}
      result=await v3LiveCall('publish_slide',{roomId:v3RoomId(),version:session.version,requestId:crypto.randomUUID(),number:idx+1,total:deck.slides.length,slide})
    }
    v3TrackVersion(result)
    v3CanvasPresent()
    if(program&&snapshot.kind==='slide')program.v3CanvasSnapshot=snapshot
    session.slides.add(cur().id);session.lastSlide=structuredClone(program)
    logEvent(snapshot.kind==='board'?'board':'slide',plain(cur().title)||('Slide '+(idx+1)))
    toast(snapshot.kind==='board'?'Whiteboard presented to Vibers':'Slide presented to Vibers')
  }catch(error){uStatus(error.message);toast(error.message)}
}
function v3CloseRefresh(){clearInterval(v3RoomRefreshTimer);v3RoomRefreshTimer=0}
async function v3LoadWaiting(){
  return v3LiveCall('wait_list',{roomId:v3RoomId()})
}
peopleModal=async function(){
  if(!session)return
  try{
    const data=await v3LoadWaiting(),requests=Array.isArray(data?.requests)?data.requests:[]
    const rows=requests.length?requests.map(x=>'<div class="stateRow"><span>'+esc(x.name||'Viber')+'</span><span><button class="secondary" data-v3-wait="'+esc(x.studentId)+'" data-v3-admit="true">Admit</button> <button class="secondary" data-v3-wait="'+esc(x.studentId)+'" data-v3-admit="false">Decline</button></span></div>').join(''):'<p class="muted">No Vibers are waiting to join.</p>'
    modal('Vibers', '<div class="hint">Waiting requests for this VibeClass</div><div id="v3WaitingRows">'+rows+'</div>')
    document.querySelectorAll('[data-v3-wait]').forEach(button=>button.onclick=async()=>{
      try{await v3LiveCall('wait_decide',{roomId:v3RoomId(),studentId:button.dataset.v3Wait,admit:button.dataset.v3Admit==='true'});peopleModal()}catch(error){uStatus(error.message)}
    })
  }catch(error){uStatus(error.message);toast(error.message)}
}
chatModal=async function(){
  if(!session)return
  v3CloseRefresh()
  const bindChatControls=(enabled)=>{
    const send=document.getElementById('v3ChatSend'),input=document.getElementById('v3ChatBody')
    if(send)send.onclick=async()=>{try{await v3LiveCall('chat_send',{roomId:v3RoomId(),body:input.value,requestId:crypto.randomUUID()});input.value='';await draw(true)}catch(error){uStatus(error.message)}}
    const toggle=document.getElementById('v3ChatToggle')
    if(toggle)toggle.onclick=async()=>{try{await v3LiveCall('chat_toggle',{roomId:v3RoomId(),enabled:!enabled});await draw(true)}catch(error){uStatus(error.message)}}
    document.querySelectorAll('[data-v3-hide]').forEach(button=>button.onclick=async()=>{try{await v3LiveCall('chat_hide',{roomId:v3RoomId(),messageId:button.dataset.v3Hide});await draw(true)}catch(error){uStatus(error.message)}})
  }
  const draw=async(updateOnly=false)=>{
    const data=await v3LiveCall('chat_list',{roomId:v3RoomId()})
    const messages=Array.isArray(data?.messages)?data.messages:[]
    const rows=messages.map(m=>'<div class="stateRow"><span><strong>'+esc(m.author||'Viber')+'</strong> · '+esc(m.hidden?'Message hidden':m.body||'')+'</span>'+(m.hidden?'':'<button class="secondary" data-v3-hide="'+esc(m.id)+'">Hide</button>')+'</div>').join('')
    const enabled=data.enabled!==false,body=document.getElementById('v3ChatRows')
    if(updateOnly&&body){
      body.innerHTML=rows||'<p class="muted">No messages yet.</p>'
      const input=document.getElementById('v3ChatBody'),send=document.getElementById('v3ChatSend'),toggle=document.getElementById('v3ChatToggle'),hint=document.getElementById('v3ChatHint')
      if(input)input.disabled=!enabled
      if(send)send.disabled=!enabled
      if(toggle)toggle.textContent=enabled?'Pause chat':'Enable chat'
      if(hint)hint.textContent=enabled?'Messages are visible to this class.':'Class chat is paused.'
      bindChatControls(enabled);return
    }
    modal('Class chat', '<div class="hint" id="v3ChatHint">'+(enabled?'Messages are visible to this class.':'Class chat is paused.')+'</div><div id="v3ChatRows" style="max-height:42vh;overflow:auto">'+(rows||'<p class="muted">No messages yet.</p>')+'</div><div class="field"><label>Message</label><input id="v3ChatBody" maxlength="500" placeholder="Write a class message" '+(!enabled?'disabled':'')+'></div><div class="stateRow"><button class="primary" id="v3ChatSend" '+(!enabled?'disabled':'')+'>Send</button><button class="secondary" id="v3ChatToggle">'+(enabled?'Pause chat':'Enable chat')+'</button></div>')
    bindChatControls(enabled)
  }
  try{await draw();v3RoomRefreshTimer=window.setInterval(()=>{if(document.getElementById('overlay')?.hidden||!document.getElementById('v3ChatRows')){v3CloseRefresh();return}draw(true).catch(()=>{})},4000)}catch(error){uStatus(error.message);toast(error.message)}
}
inviteModal=function(){
  if(!session||!v3RoomId())return
  const link=new URL('/student/live',location.origin);link.searchParams.set('resumeRoom',v3RoomId())
  modal('Invite Vibers','<div class="hint">Share this link to invite Vibers to the live class.</div><div class="field"><input id="v3InviteUrl" readonly value="'+esc(link.toString())+'"></div><button class="primary" id="v3CopyInvite">Copy invite link</button>')
  const button=document.getElementById('v3CopyInvite')
  if(button)button.onclick=async()=>{try{await navigator.clipboard.writeText(link.toString());toast('Invite link copied')}catch{document.getElementById('v3InviteUrl')?.select();toast('Select and copy the invite link')}}
}
const v3PriorAction=doAction
doAction=function(action){
  const [command,...parts]=String(action||'').split(':'),value=parts.join(':').trim()
  if(command==='join-code'||command==='join-submit'||command==='join'){
    const raw=command==='join-submit'?document.getElementById('joinCode')?.value?.trim():value
    const target=new URL('/student/live',location.origin)
    let roomId=raw||''
    try{
      const pasted=new URL(roomId,location.origin)
      if(pasted.origin===location.origin&&pasted.pathname==='/student/live')
        roomId=pasted.searchParams.get('resumeRoom')||pasted.searchParams.get('room')||''
    }catch{/* Treat non-URL input as a possible room ID. */}
    if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roomId))target.searchParams.set('resumeRoom',roomId)
    location.assign(target.toString())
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
  return v3PriorAction(action)
}
const v3FinishLocal=finishSession
finishSession=async function(){
  if(!session)return
  if(v3RoomId()){
    try{await v3LiveCall('end',{roomId:v3RoomId(),version:session.version});session.endedAt=Date.now();session.mic=false;v3TrackVersion({});logEvent('end','Class ended');save(false);if(surface==='board')switchSurface('slides');studioMode='ended';view='draft';summaryTab='Overview';renderSummary();return}
    catch(error){uStatus(error.message);toast('Class was not ended on the server. Try again.');return}
  }
  v3FinishLocal()
}
const v3RenderSummaryLocal=renderSummary
renderSummary=function(){
  v3RenderSummaryLocal()
  const chip=summary.querySelector('.modechip'),copy=summary.querySelector('.muted')
  if(chip)chip.textContent='VibeClass ended'
  if(copy&&copy.textContent.includes('Local demo delivery record'))copy.textContent=copy.textContent.replace('Local demo delivery record','Saved VibeClass delivery record')
}
const v3OpenReadyLocal=openReady
openReady=function(){
  v3OpenReadyLocal()
  const hint=document.getElementById('modalBody')?.querySelector('.hint')
  if(hint&&hint.textContent.includes('simulates a room locally'))hint.textContent='Your presentation remains private until you present it to Vibers. The room will be saved to VibeClass.'
  const option=document.querySelector('#roomAccess option[value="open"]')
  if(option)option.textContent='Open entry'
}

const v3RenderFooterLocal=renderFooter
renderFooter=function(){
  v3RenderFooterLocal()
  if(studioMode!=='live'||!v3RoomId())return
  const mic=$('liveMic')
  if(mic){
    mic.title='Open VibeClass microphone controls'
    mic.setAttribute('aria-label','Open VibeClass microphone controls')
    mic.onclick=()=>{
      const target=new URL('/onlineteacherv3/studio',location.origin)
      target.searchParams.set('resumeRoom',v3RoomId())
      const popup=window.open(target.toString(),'v3-live-room')
      if(!popup)toast('Allow the VibeClass window to open for microphone controls.')
      else toast('Use the VibeClass window to connect or mute your microphone.')
    }
  }
}
const v3MenuAtLocal=menuAt
menuAt=function(anchor,items){
  const connected=items.map(item=>{
    if(item.label==='Pause presentation'||item.label==='Resume session')return {...item,fn:async()=>{
      const next=!session.paused
      try{const result=await v3LiveCall(next?'pause':'resume',{roomId:v3RoomId(),version:session.version});v3TrackVersion(result);session.paused=next;updateMode();toast(next?'Presentation paused. Vibers remain connected.':'Session resumed.')}
      catch(error){uStatus(error.message);toast(error.message)}
    }}
    return item
  })
  return v3MenuAtLocal(anchor,connected)
}
