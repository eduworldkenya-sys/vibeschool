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
