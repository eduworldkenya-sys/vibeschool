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
    if(source==='screen'&&consent&&!confirm('Select the clean VibeSchool audience tab in the browser picker. Unverified capture sources are rejected. For window capture use OBS or LIVE Studio.'))return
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
  if(source)source.textContent='Clean audience tab'
  const note=panel.querySelector('.u-body>small')
  if(note)note.textContent=recording?.state==='recording'?'Recording locally · Stop to export.':'Local recording and download. Select the verified audience tab; no upload.'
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
