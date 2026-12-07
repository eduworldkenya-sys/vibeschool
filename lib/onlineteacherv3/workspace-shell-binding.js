// Extend the approved shell's existing fit and Focus controls; never persist a
// screen orientation or viewport preference in lesson data.
const v3WorkspaceCanvasInput=v3CanvasInput
v3CanvasInput=function(){
 const draft=v3WorkspaceCanvasInput()
 if(draft.kind==='slide'&&draft.slide.layout===undefined)draft.slide={...draft.slide,layout:cur().layout==='portrait'?'portrait':'wide'}
 return draft
}
// Only an explicit layout action updates the canonical field from the shell.
const v3WorkspaceMutate=mutate
mutate=function(fn){
 return v3WorkspaceMutate(s=>{
  const previous=s.layout
  fn(s)
  if(surface!=='board'&&s.v3Canvas&&s.layout!==previous)s.v3Canvas={...s.v3Canvas,layout:s.layout==='portrait'?'portrait':'wide'}
 })
}
const v3WorkspaceCanvasStore=v3CanvasStore
v3CanvasStore=function(api){
 const next=api.read()
 if(next?.kind==='slide'&&next.key===v3CanvasKey()&&view==='draft'&&['wide','portrait'].includes(next.slide?.layout)){
  const s=cur(),layout=next.slide.layout
  if(layout==='portrait')s.layout='portrait'
  else if(s.layout==='portrait')s.layout='text'
  $('slide').classList.toggle('portrait',layout==='portrait')
  $('slide').dataset.layout=s.layout
 }
 v3WorkspaceCanvasStore(api)
 requestAnimationFrame(fit)
}
// The account/avatar menu is hidden at phone widths. Expose orientation in the
// existing Slide settings panel, without editing the approved shell markup.
const v3WorkspaceInspectorPanel=$('inspector')
function v3WorkspaceRenderOrientation(){
 if(studioMode!=='prepare'||surface==='board'||inspectorMode!=='Slide')return
 const panel=v3WorkspaceInspectorPanel
 if(panel.querySelector('[data-workspace-orientation]'))return
 const field=document.createElement('div')
 field.className='field'
 const label=document.createElement('label');label.textContent='Slide orientation'
 const controls=document.createElement('div');controls.className='layoutgrid'
 controls.style.gridTemplateColumns='repeat(2,minmax(0,1fr))'
 controls.setAttribute('role','group');controls.setAttribute('aria-label','Slide orientation')
 for(const [value,name] of [['wide','Landscape'],['portrait','Portrait']]){
  const b=document.createElement('button');b.type='button';b.textContent=name
  b.dataset.workspaceOrientation=value
  const active=(cur().layout==='portrait')===(value==='portrait')
  b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active))
  b.disabled=view!=='draft'||studioMode==='rehearse'
  b.onclick=()=>{if(!active)mutate(s=>{s.layout=value==='portrait'?'portrait':'text'})}
  controls.append(b)
 }
 field.append(label,controls);panel.prepend(field)
}
// The approved shell also redraws this panel through its original renderer.
const v3WorkspaceInspectorObserver=new MutationObserver(v3WorkspaceRenderOrientation)
v3WorkspaceInspectorObserver.observe(v3WorkspaceInspectorPanel,{childList:true})
v3WorkspaceRenderOrientation()
// Keyboard overlay can reduce visualViewport without changing the CSS layout
// viewport. Shrink the actual app grid, not just the slide: otherwise the grid
// still centers the fitted content under the keyboard.
let v3WorkspaceKeyboardStyle=null
function v3WorkspaceKeyboardLayout(){
 const app=$('app'),viewport=window.visualViewport,active=document.activeElement
 const editing=active?.id==='slideTitle'||active?.id==='slideBody'||(active?.tagName==='IFRAME'&&active.title==='Canonical VibeCanvas editor')
 const keyboard=!!viewport&&Math.abs((viewport.scale||1)-1)<.05&&window.innerHeight-viewport.height>100&&(editing||app.dataset.v3Keyboard==='true')
 if(keyboard){
  if(!v3WorkspaceKeyboardStyle){
   v3WorkspaceKeyboardStyle=document.createElement('style')
   v3WorkspaceKeyboardStyle.textContent='.app[data-v3-keyboard="true"]{height:var(--v3-keyboard-height)!important;grid-template-rows:0 0 minmax(0,1fr) 0!important;gap:0!important}.app[data-v3-keyboard="true"]>.top,.app[data-v3-keyboard="true"]>.nav,.app[data-v3-keyboard="true"]>.bottom{visibility:hidden;overflow:hidden;pointer-events:none}'
   document.head.append(v3WorkspaceKeyboardStyle)
  }
  app.style.setProperty('--v3-keyboard-height',viewport.height+'px');app.dataset.v3Keyboard='true'
 }else if(app.dataset.v3Keyboard==='true'){
  delete app.dataset.v3Keyboard;app.style.removeProperty('--v3-keyboard-height')
 }
}
// Replace the existing fit binding in the approved creator script; retain the
// original resize observer's notification but let the later shared observer
// provide the final frame size. No approved earlier script bytes are changed.
const v3PreviousFit=fit
window.removeEventListener('resize',v3PreviousFit)
fit=function(){
 v3WorkspaceKeyboardLayout()
 const stage=$('stage'),slide=$('slide'),size=workspaceVisibleSize(stage,window.visualViewport),layout=window.__studioBoardMode?'board':cur().layout==='portrait'?'portrait':'wide',frame=fitWorkspaceFrame(layout,size.width-24,size.height-55)
 if(!frame)return
 slide.style.width=frame.width+'px';slide.style.height=frame.height+'px';slide.style.transform='scale('+(zoom/100)+')'
 $('zoomLabel').textContent=zoom+'%';positionFormat()
}
window.addEventListener('resize',fit)
const v3WorkspaceFitObserver=new ResizeObserver(fit)
v3WorkspaceFitObserver.observe($('stage'))
window.visualViewport?.addEventListener('resize',fit)
window.visualViewport?.addEventListener('scroll',fit)
const v3WorkspaceFocus=$('focus')
const v3WorkspaceApp=$('app')
function v3WorkspaceFocusLabel(){
 const expanded=v3WorkspaceApp.classList.contains('focus')
 v3WorkspaceFocus.setAttribute('aria-pressed',String(expanded))
 v3WorkspaceFocus.setAttribute('aria-label',expanded?'Return to compact workspace':'Expand workspace')
}
const v3WorkspacePriorFocus=v3WorkspaceFocus.onclick
v3WorkspaceFocus.onclick=function(event){
 v3WorkspacePriorFocus?.call(this,event)
 v3WorkspaceFocusLabel()
 if(v3WorkspaceApp.classList.contains('focus')){
  if(document.fullscreenEnabled&&v3WorkspaceApp.requestFullscreen)void v3WorkspaceApp.requestFullscreen().catch(()=>{})
 }else if(document.fullscreenElement===v3WorkspaceApp&&document.exitFullscreen)void document.exitFullscreen().catch(()=>{})
}
document.addEventListener('fullscreenchange',()=>{
 if(document.fullscreenElement!==v3WorkspaceApp){v3WorkspaceApp.classList.remove('focus');v3WorkspaceFocusLabel();requestAnimationFrame(fit)}
})
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&!document.fullscreenElement&&v3WorkspaceApp.classList.contains('focus')&&!event.target?.closest?.('input,textarea,[contenteditable]')){
  v3WorkspaceApp.classList.remove('focus');v3WorkspaceFocusLabel();requestAnimationFrame(fit)
 }
})
v3WorkspaceFocusLabel()

// Native workspace expansion is presentation only. Preserve the existing
// frame and its media mount; never infer registration from a waiting status.
function v3NativeWorkspaceMatches(frame,locationOrigin){
 try{
  const url=new URL(frame.contentWindow.location.href)
  if(url.origin!==locationOrigin||!['/vibeclass/join','/onlineteacherv3/join'].includes(url.pathname))return false
  const room=url.searchParams.get('room')
  if(!isRoomId(room)||url.searchParams.getAll('room').length!==1)return false
  const marker=frame.contentDocument?.querySelector('[data-v3-classroom-workspace][data-v3-session-role="viber"]')
  return !!marker&&marker.dataset.v3RoomId===room&&!marker.hidden&&marker.isConnected
 }catch{return false}
}
const v3NativeWorkspaceStyle=`
/* Keep admission compact. After registration, the native workspace owns its
   leave/browse/fullscreen controls and the existing frame remains mounted. */
#dialog:has(#v3JoinPanel[data-room-view="true"]):not(:has(#v3JoinPanel[data-v3-expanded="true"])){width:min(calc(100% - 16px),520px);background:#edf3fc;color:#101c3c}
#dialog:has(#v3JoinPanel[data-room-view="true"]):not(:has(#v3JoinPanel[data-v3-expanded="true"])) #v3JoinPanel{height:min(280px,calc(100dvh - 80px));background:#edf3fc}
#dialog:has(#v3JoinPanel[data-room-view="true"]):not(:has(#v3JoinPanel[data-v3-expanded="true"])) .dialoghead{position:relative;inset:auto;display:flex;justify-content:flex-end;padding:4px 8px;flex:none}
#overlay:has(#v3JoinPanel[data-v3-expanded="true"]){padding:0}
#dialog:has(#v3JoinPanel[data-v3-expanded="true"]){width:100%;height:100dvh;max-width:none;max-height:none;margin:0;border-radius:0;overflow:hidden;display:flex;flex-direction:column}
#dialog:has(#v3JoinPanel[data-v3-expanded="true"]) #modalBody{flex:1;min-height:0;display:flex;padding:0;overflow:hidden}
#dialog:has(#v3JoinPanel[data-v3-expanded="true"]) #v3JoinPanel{flex:1;width:100%;height:100%;max-height:none;min-height:0}
#dialog:has(#v3JoinPanel[data-v3-expanded="true"]) .dialoghead{display:none}
#dialog:has(#v3JoinPanel[data-v3-expanded="true"]){border:0;background:#edf3fc}
`
let v3NativeFrameCleanup=null
let v3NativeWorkspaceInstalled=false
function v3InstallNativeWorkspace(){
 if(v3NativeWorkspaceInstalled)return
 const style=document.createElement('style')
 style.textContent=v3NativeWorkspaceStyle
 document.head.append(style)
 new MutationObserver(()=>{
  if(!$('v3JoinPanel')){v3NativeFrameCleanup?.();v3NativeFrameCleanup=null}
 }).observe($('overlay'),{subtree:true,childList:true})
 v3NativeWorkspaceInstalled=true
}
function v3ObserveNativeWorkspace(frame){
 let observer=null
 const sync=()=>{
  if(!frame.isConnected)return
  const expanded=v3NativeWorkspaceMatches(frame,location.origin)
  if(expanded)frame.dataset.v3Expanded='true'
  else delete frame.dataset.v3Expanded
 }
 const attach=()=>{
  observer?.disconnect();observer=null
  sync()
  try{
   const root=frame.contentDocument?.documentElement
   if(root){
    observer=new MutationObserver(sync)
    observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-v3-classroom-workspace','data-v3-room-id','data-v3-session-role','hidden']})
   }
  }catch{}
 }
 frame.addEventListener('load',attach)
 attach()
 return ()=>{observer?.disconnect();frame.removeEventListener('load',attach)}
}
// The geometry binding also runs independently of the creator Join controller.
// Install DOM resources only when that real controller opens its first frame.
if(typeof v3OpenJoinPanel==='function'){
 const v3WorkspacePriorJoin=v3OpenJoinPanel
 v3OpenJoinPanel=function(...args){
  v3InstallNativeWorkspace()
  v3NativeFrameCleanup?.();v3NativeFrameCleanup=null
  const result=v3WorkspacePriorJoin(...args)
  const frame=$('v3JoinPanel')
  if(frame){
   frame.setAttribute('allow','microphone; autoplay; fullscreen')
   frame.setAttribute('allowfullscreen','')
   v3NativeFrameCleanup=v3ObserveNativeWorkspace(frame)
  }
  return result
 }
}
