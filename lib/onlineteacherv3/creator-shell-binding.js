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
