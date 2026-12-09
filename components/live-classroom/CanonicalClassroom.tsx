'use client'
import {useEffect,useState,useRef,type ReactNode,type Ref,type KeyboardEventHandler} from 'react'
import {createPortal} from 'react-dom'
import styles from './CanonicalClassroom.module.css'
// Reuse the incumbent Studio's visual primitives without mounting its preparation runtime.
import studio from './VibeStudioPro.module.css'

export type ClassroomAction={id:string;label:string;icon?:string;selected?:boolean;onPress?:()=>void;danger?:boolean}
export type ClassroomSlide={id:string;title:string;aspect:'wide'|'portrait'}
export type ClassroomPresentationProps={
  kind?:'review';title:string;statusLabel:string;participantCount:number|null;elapsedLabel:string;identityLabel:string;
  slides:readonly ClassroomSlide[];activeSlideId:string;onSelectSlide?:(id:string)=>void;
  presentation:ReactNode;headerActions:readonly ClassroomAction[];tools:readonly ClassroomAction[];
  communication:ReactNode;privatePreparation?:ReactNode;sessionActions:readonly ClassroomAction[];
  reviewNotice?:ReactNode;
}
// Incumbent authenticated controller supplies these presentation slots.
// This is not an authority token, session store, or independent engine.
export type StudioSessionControls={
  teaching?:ReactNode;communication?:ReactNode;delivery?:ReactNode;learner?:ReactNode;
  hidden?:boolean;reveal?:ReactNode;overlays?:ReactNode;anchorRef?:Ref<HTMLDivElement>;
}
export type ClassroomSessionPresentationProps={
  kind:'session';title:string;statusLabel:'LIVE'|'PAUSED';
  roomId:string;accountId?:string;role:'teacher'|'viber';
  stageRef:Ref<HTMLElement>;onKeyDown:KeyboardEventHandler<HTMLElement>;
  className:string;referenceLayout:boolean;mobileToolsExpanded:boolean;
  mobileToolGroup:'canvas'|'studio'|'presentation'|'annotation';onDismissTools?:()=>void;
  connection:ReactNode;
  metrics:ReactNode;clock?:ReactNode;modes?:ReactNode;avatar?:ReactNode;
  browse?:ReactNode;headerActions?:ReactNode;navigation?:ReactNode;
  toolControls?:ReactNode;tools?:ReactNode;presentation:ReactNode;
  communication?:ReactNode;communicationClassName:string;onDismissCommunication?:()=>void;audio?:ReactNode;
  controls:StudioSessionControls;
  privateSettings?:{expanded:boolean;content:ReactNode};
  stageOverlays?:ReactNode;
}
function Action({action}:{action:ClassroomAction}){
 return <button type="button" disabled={!action.onPress} aria-pressed={action.selected} data-action={action.id} className={action.danger?styles.danger:undefined} onClick={action.onPress}>{action.icon&&<span className={styles.symbol} aria-hidden="true">{action.icon}</span>}{action.label}</button>
}

// The approved neutral layout is the actual renderer for every role. Only
// data, authorized controls and content widgets vary; session mode never
// selects another structural stylesheet or renders another classroom shell.
// The sample is an adapter to this workspace; authenticated callers must use
// the explicit session contract rather than a generic rendered legacy footer.
export function StudioSessionWorkspace(p:ClassroomSessionPresentationProps){return p.role==='viber'?<OriginalStudioViber {...p}/>:<StudioWorkspace {...p}/>}
export default function CanonicalClassroom(p:ClassroomPresentationProps){return <StudioWorkspace {...p}/>}
function StudioWorkspace(p:ClassroomPresentationProps|ClassroomSessionPresentationProps){
 const session=p.kind==='session'?p:null
 const review=p.kind==='session'?null:p
 const [railOpen,setRailOpen]=useState(false),[communicationOpen,setCommunicationOpen]=useState(false),[toolsOpen,setToolsOpen]=useState(false)
 const [headerControlsOpen,setHeaderControlsOpen]=useState(true),[dockControlsOpen,setDockControlsOpen]=useState(true)
 const shell=useRef<HTMLElement>(null)
 const [compact,setCompact]=useState(false)
 const [keyboardHeight,setKeyboardHeight]=useState<number|null>(null)
 const previousFocus=useRef<HTMLElement|null>(null)
 const communicationPanel=useRef<HTMLElement>(null)
 useEffect(()=>{
   const query=window.matchMedia('(max-width: 900px), (max-height: 540px)')
   const apply=()=>setCompact(query.matches)
   apply();query.addEventListener('change',apply)
   const viewport=window.visualViewport
   const resize=()=>setKeyboardHeight(viewport&&Math.abs(viewport.scale-1)<.01&&viewport.height<window.innerHeight-80?Math.floor(viewport.height):null)
   resize();viewport?.addEventListener('resize',resize)
   return()=>{query.removeEventListener('change',apply);viewport?.removeEventListener('resize',resize)}
 },[])
 const slide=review?.slides.find(s=>s.id===review.activeSlideId)
 const toggleRail=()=>{setRailOpen(!railOpen);if(!railOpen&&window.matchMedia('(max-width: 900px), (max-height: 540px)').matches)setCommunicationOpen(false)}
 const toggleCommunication=()=>{setCommunicationOpen(!communicationOpen);if(!communicationOpen&&window.matchMedia('(max-width: 900px), (max-height: 540px)').matches)setRailOpen(false)}
 const showRail=session?!!session.navigation:railOpen
 const showCommunication=session?!!session.communication:communicationOpen
 // React 18 does not forward a boolean inert JSX prop. Apply the native
 // attribute during the DOM commit, including subsequent responsive renders.
 const bindRail=(node:HTMLElement|null)=>{if(node)node.toggleAttribute('inert',compact&&showCommunication)}
 const dismissCommunication=()=>{if(session)session.onDismissCommunication?.();else setCommunicationOpen(false)}
 useEffect(()=>{
   if(showCommunication){
     previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null
     if(compact)communicationPanel.current?.focus({preventScroll:true})
   }else if(previousFocus.current?.isConnected){
     previousFocus.current.focus({preventScroll:true});previousFocus.current=null
   }
 },[showCommunication])
 const onShellKeyDown:KeyboardEventHandler<HTMLElement>=e=>{
   if(e.key==='Escape'&&!e.defaultPrevented&&showCommunication&&!(e.target as HTMLElement).closest('dialog[aria-modal="true"]')){
     e.preventDefault();e.stopPropagation();dismissCommunication();return
   }
   if(e.key==='Escape'&&!e.defaultPrevented&&compact&&session?.mobileToolsExpanded&&!(e.target as HTMLElement).closest('dialog,[data-panel]')){
     e.preventDefault();e.stopPropagation();session.onDismissTools?.();
     e.currentTarget.querySelector<HTMLButtonElement>('[data-classroom-part="tool-controls"] button')?.focus({preventScroll:true});return
   }
   session?.onKeyDown(e)
 }
 return <main ref={session?session.stageRef:shell} id={session?'product':undefined} className={styles.shell+(session?' '+session.className:'')}
  data-canonical-classroom="true" data-studio-workspace="true" data-studio-session-surface={session?'native':undefined} data-adaptive-navigation="true" data-classroom-kind={session?'session':'review'}
  data-adaptive-compact={compact} style={keyboardHeight===null?undefined:{height:keyboardHeight,maxHeight:keyboardHeight}}
  tabIndex={session?-1:undefined} role={session?'dialog':undefined} aria-modal={session?true:undefined}
  aria-label={session?'Live classroom':'Classroom'} onKeyDown={onShellKeyDown}
  data-vibeclass-workspace={session?'shared':undefined} data-v3-classroom-workspace={session?true:undefined} data-v3-approved-shell={session?true:undefined}
  data-v3-room-id={session?.roomId} data-v3-account-id={session?.accountId} data-v3-session-role={session?.role} data-online-viber={session?.role==='viber'?true:undefined}
  data-v3-reference-layout={session?.referenceLayout?true:undefined} data-v3-mobile-tools-expanded={session?.mobileToolsExpanded} data-v3-mobile-tool-group={session?.mobileToolGroup}>
  <header className={styles.header+' p-header'} data-classroom-part="header" data-compact-controls-open={headerControlsOpen}>
   <div className={styles.brand+' '+studio.brand}><span className={studio.logo} aria-hidden="true"/><b>VibeStudio</b></div>
   <div className={styles.heading+' p-title'}><span className={styles.status}>{p.statusLabel}</span><h1 title={p.title}>{p.title}</h1></div>
   <button type="button" className={styles.compactToggle} aria-label="Toggle classroom header controls" aria-expanded={headerControlsOpen} onClick={()=>setHeaderControlsOpen(v=>!v)}>Modes</button>
   <div className={styles.headerActions} data-classroom-header-controls="true">
    <div className={styles.count} aria-label={review?'Participants':undefined}>{session?session.metrics:review?.participantCount??'—'}</div>
    {session?session.modes:<div className={studio.tabs} role="group" aria-label="Presentation mode">{review?.headerActions.map(a=><Action key={a.id} action={a}/>)}</div>}
    {session?session.avatar:<span className={styles.avatar} aria-label={review?.identityLabel}>{review?.identityLabel.slice(0,1)}</span>}
    {session&&!session.referenceLayout&&session.headerActions}
   </div>
  </header>
  <div className={styles.review} data-classroom-part="context">{session?<><span>{session.role==='teacher'?'Teacher':'Viber'} · {session.connection}</span>{session.browse}</>:review?.reviewNotice}</div>
  <section className={styles.reviewBody} aria-label={session?(session.role==='viber'?'Viber classroom':'Teacher classroom'):undefined}>
   <div className={styles.workspace+' p-learner-layout'} data-classroom-part="workspace"
    data-has-navigation={showRail} data-rail-open={showRail} data-communication-open={showCommunication} data-adaptive-panel={showCommunication?'communication':showRail?'slides':'none'}>
    {showRail&&<aside className={styles.rail+' '+studio.rail} data-classroom-part="rail" aria-label="Slides" ref={bindRail}>
     {session?session.navigation:review&&<><div className={styles.panelTitle+' '+studio.panelHead}><b>Slides ({review.slides.length})</b><button type="button" onClick={toggleRail} aria-label="Close slides">«</button></div><div className={styles.thumbnails+' '+studio.thumbs}>{review.slides.map((s,i)=><div className={styles.thumbRow+' '+studio.thumbRow} key={s.id}><span>{i+1}</span><button className={studio.thumb} data-studio-thumbnail={s.aspect} type="button" aria-current={s.id===review.activeSlideId?'true':undefined} disabled={!review.onSelectSlide} data-slide-id={s.id} onClick={()=>review.onSelectSlide?.(s.id)}><span>{s.title}</span></button></div>)}</div></>}
    </aside>}
    <section className={styles.center+' p-learner-stage'} data-classroom-part="center" aria-label="Teaching canvas" data-v3-canvas="true" data-show-content="true">
     <div className={styles.toolRow} data-classroom-part="tool-controls">{session?session.toolControls:<><button type="button" aria-expanded={railOpen} onClick={toggleRail}>Slides</button><button type="button" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}>Tools</button><button type="button" aria-expanded={communicationOpen} onClick={toggleCommunication}>Chat & notes</button></>}</div>
     <div className={styles.toolbar+' '+studio.toolstrip} data-classroom-part="toolbar" data-contextual-tools={session?.mobileToolsExpanded??toolsOpen} aria-label={review?'Teaching tools':undefined}>{session?session.tools:toolsOpen&&review?.tools.map(a=><Action key={a.id} action={a}/>)}</div>
     <div className={styles.stage+' '+studio.stage} data-classroom-part="stage" data-classroom-stage="true">
      {session?session.privateSettings?<div className={styles.studioTeachingStage} data-studio-teaching-stage="true" data-settings-expanded={session.privateSettings.expanded}>
       <div className={styles.studioCanvasArea}>{session.presentation}</div>
       <aside className={styles.studioSettings+' '+studio.inspector} aria-label="Studio delivery settings" data-studio-settings="true">{session.privateSettings.content}</aside>
      </div>:session.presentation:<article className={styles.slide} data-classroom-slide="true" data-aspect={slide?.aspect??'wide'}>{p.presentation}</article>}
      {session?.stageOverlays}
     </div>
    </section>
    {showCommunication&&<button type="button" className={styles.panelBackdrop} aria-label="Dismiss communication overlay" onClick={dismissCommunication}/>}
    {showCommunication&&<aside ref={communicationPanel} tabIndex={-1} className={styles.communication+' '+studio.inspector+(session?' '+session.communicationClassName:'')} data-classroom-part="communication" aria-label={session?'Classroom communication panel':'Communication'}>
     <div className={styles.panelTitle+' '+studio.panelHead}><b>Communication</b>{review&&<button type="button" aria-label="Close communication" onClick={dismissCommunication}>×</button>}</div>
     <div className={styles.communicateBody} data-classroom-content="communication">{p.communication}{review?.privatePreparation&&<section className={styles.private} data-private-preparation="true" aria-label="Private preparation">{review.privatePreparation}</section>}</div>
    </aside>}
   </div>
   <div className={styles.dock+' '+studio.footer+' p-learner-bar'} data-classroom-part="dock" data-compact-controls-open={dockControlsOpen} role="group" aria-label="Session dock">
    <div className={styles.dockPrimary} data-classroom-dock-primary="true">
     <div className={styles.timer} aria-label={review?'Elapsed time':undefined}>{session?session.clock:review?.elapsedLabel}</div>
     {session?.audio}
    </div>
    <button type="button" className={styles.compactToggle} aria-label="Toggle classroom session controls" aria-expanded={dockControlsOpen} onClick={()=>setDockControlsOpen(v=>!v)}>Tools</button>
    <div ref={session?.controls.anchorRef} className={styles.dockActions} data-classroom-dock-controls="true">
     {session?<><footer className={styles.studioSessionTools} data-studio-session-controls={session.role} aria-label={session.role==='teacher'?'Live classroom controls':'Viber session controls'} hidden={session.controls.hidden}>
      {session.role==='teacher'?<>
       {session.controls.teaching}{session.controls.communication}{session.controls.delivery}
      </>:<nav className={styles.studioLearnerTools} aria-label="Learner tools" data-v3-participant-tools="true">{session.controls.learner}</nav>}
     </footer>{session.controls.reveal}{session.controls.overlays}</>:review?.sessionActions.map(a=><Action key={a.id} action={a}/>)}
    </div>
    {session?session.referenceLayout&&session.headerActions&&<div className={styles.dockExit} data-classroom-dock-exit="true">{session.headerActions}</div>:<button type="button" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen?.().catch(()=>{});else void shell.current?.requestFullscreen?.().catch(()=>{})}}>Fullscreen</button>}
   </div>
  </section>
 </main>
}

type OriginalStudioSlots={app:HTMLElement;work:HTMLElement;rail:HTMLElement;center:HTMLElement;stage:HTMLElement;right:HTMLElement;header:HTMLElement;title:HTMLElement;status:HTMLElement;clock:HTMLElement;nav:HTMLElement;thumbs:HTMLElement;tools:HTMLElement;program:HTMLElement;railHead:HTMLElement;rightHead:HTMLElement;inspector:HTMLElement;stageFoot:HTMLElement;footer:HTMLElement}
const originalScope='[data-original-studio-viber]'
// Scope the original stylesheet without changing its declarations or media
// queries. Only the first Studio stylesheet is used, not product-shell CSS.
function scopeOriginalStudioCSS(source:string){
 const sheet=new CSSStyleSheet()
 sheet.replaceSync(source)
 const render=(rules:CSSRuleList):string=>Array.from(rules).map(rule=>{
  if(rule instanceof CSSMediaRule)return '@media '+rule.conditionText+'{'+render(rule.cssRules)+'}'
  if(!(rule instanceof CSSStyleRule))throw Error('Unexpected Studio stylesheet rule.')
  // Approved source contains ordinary selector lists, not comma-containing
  // functional selectors. Reject a changed contract rather than mis-scope it.
  if(/:(?:is|not|has|where)\(/.test(rule.selectorText))throw Error('Studio selector contract changed.')
  const selectors=rule.selectorText.split(',').map(value=>{
   const sel=value.trim()
   return sel===':root'||sel==='body'?originalScope:originalScope+' '+sel
  }).join(',')
  return selectors+'{'+rule.style.cssText+'}'
 }).join('\n')
 return render(sheet.cssRules)
}
// The endpoint contains only reviewed static markup and CSS, never the
// authenticated Studio document. Validate before inserting any DOM or CSS.
// Use the public route: middleware redirects the retired implementation
// URL, and this loader deliberately rejects all redirects.
const neutralStudioPath='/vibestudio/shell'
type StudioShellFailure='transport'|'http'|'response-url'|'mime'|'body'|'json'|'schema'|'integrity'|'crypto'|'dom'|'css'|'mount'
const neutralFragmentHash='116d24438a96384e68e245e7bb8f5f0dc169a0f8223e1c626a26f4e5b61edc20'
const neutralStyleHash='13eb075288102f5c95d1aa06639f0d0a4fec4bbfe4de3f1f821454c833956849'
const neutralMarkupHash='c02e0787ce7b186c40b7b6ff693ac9d96ad0da78626dd3d27aff087061f8b32e'
async function neutralDigest(text:string){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
}
async function originalStudioTemplate(payload:unknown,stage:(code:StudioShellFailure)=>void){
 stage('schema')
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Invalid Studio shell.')
 const value=payload as Record<string,unknown>
 const keys=['version','html','css','fragmentSha256','styleSha256','htmlSha256']
 if(Object.keys(value).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(value,k))||
  value.version!==1||typeof value.html!=='string'||typeof value.css!=='string'||
  value.html.length!==796||value.css.length!==33089)throw Error('Invalid Studio shell.')
 stage('integrity')
 if(value.fragmentSha256!==neutralFragmentHash||value.styleSha256!==neutralStyleHash||value.htmlSha256!==neutralMarkupHash)throw Error('Studio shell signature changed.')
 stage('crypto')
 const htmlHash=await neutralDigest(value.html),styleHash=await neutralDigest(value.css)
 stage('integrity')
 if(htmlHash!==neutralMarkupHash||styleHash!==neutralStyleHash)throw Error('Studio shell signature changed.')
 stage('dom')
 const template=document.createElement('template')
 template.innerHTML=value.html
 const app=template.content.firstElementChild
 if(!(app instanceof HTMLElement)||app.id!=='app'||template.content.childElementCount!==1)throw Error('Invalid Studio structure.')
 const allowedTags=new Set(['DIV','HEADER','SPAN','NAV','MAIN','ASIDE','SECTION','FOOTER'])
 const allowedAttrs=new Set(['class','id','hidden'])
 for(const node of [app,...Array.from(app.querySelectorAll('*'))]){
  if(!allowedTags.has(node.tagName)||Array.from(node.attributes).some(a=>!allowedAttrs.has(a.name)))throw Error('Unexpected Studio template element.')
 }
 const get=(selector:string)=>{const matches=app.querySelectorAll(selector),node=matches[0];if(matches.length!==1||!(node instanceof HTMLElement))throw Error('Studio slot unavailable: '+selector);return node}
 const slots:OriginalStudioSlots={app,work:get('#work'),rail:get('.rail'),center:get('.center'),stage:get('#stage'),right:get('.right'),header:get('.top'),title:get('.title-edit'),status:get('#modeChip'),clock:get('#sessionClock'),nav:get('#nav'),thumbs:get('#thumbs'),tools:get('#tools'),program:get('#programStage'),railHead:get('.railhead'),rightHead:get('.righthead'),inspector:get('#inspector'),stageFoot:get('.stagefoot'),footer:get('#bottom')}
 for(const slot of [slots.title,slots.status,slots.clock,slots.nav,slots.thumbs,slots.tools,slots.program,slots.railHead,slots.rightHead,slots.inspector,slots.stageFoot,slots.footer])if(slot.childNodes.length!==0)throw Error('Nonempty neutral Studio slot.')
 app.dataset.mode='live';app.dataset.readonly='true'
 slots.clock.hidden=false;slots.program.hidden=false
 slots.header.classList.add('p-header');slots.work.classList.add('p-learner-layout');slots.center.classList.add('p-learner-stage');slots.footer.classList.add('p-learner-bar')
 slots.footer.setAttribute('aria-label','Session dock')
 slots.railHead.querySelector('button')?.remove()
 slots.app.dataset.studioWorkspace='true'
 slots.center.setAttribute('aria-label','Teaching canvas')
 slots.center.dataset.v3Canvas='true';slots.center.dataset.showContent='true'
 // Reuse the registered classroom stage sizing contract inside the original program slot.
 slots.program.dataset.classroomStage='true'
 for(const [part,node] of Object.entries({header:slots.header,context:slots.nav,workspace:slots.work,center:slots.center,toolbar:slots.tools,stage:slots.stage,dock:slots.footer,rail:slots.rail}))node.dataset.classroomPart=part
 slots.rail.setAttribute('aria-label','Slides')
 // Identify the original inspector as the canonical docked communication body.
 slots.inspector.dataset.classroomContent='communication'
 stage('css')
 return {slots,css:scopeOriginalStudioCSS(value.css)}
}
function OriginalStudioViber(p:ClassroomSessionPresentationProps){
 const mount=useRef<HTMLDivElement>(null)
 const [layout,setLayout]=useState<{slots:OriginalStudioSlots;css:string}|null>(null)
 const [error,setError]=useState<StudioShellFailure|null>(null),[attempt,setAttempt]=useState(0)
 const [railOpen,setRailOpen]=useState(true),[compact,setCompact]=useState(false)
 const [headerControlsOpen,setHeaderControlsOpen]=useState(true),[dockControlsOpen,setDockControlsOpen]=useState(true)
 const focusBeforeCommunication=useRef<HTMLElement|null>(null)
 const previousCommunication=useRef(false)
 const communicationOpen=!!p.communication
 useEffect(()=>{
  const q=window.matchMedia('(max-width:900px), (max-height:540px)')
  const update=()=>{setCompact(q.matches);setRailOpen(!q.matches);if(!q.matches){setHeaderControlsOpen(true);setDockControlsOpen(true)}}
  update();q.addEventListener('change',update)
  return()=>q.removeEventListener('change',update)
 },[])
 useEffect(()=>{
  const abort=new AbortController()
  const host=mount.current
  setLayout(null);setError(null)
  let stage:StudioShellFailure='transport'
  // Inert source-derived chrome only. Admission and session authority
  // remain on the existing native controller; never fall back to host HTML.
  void fetch(neutralStudioPath,{credentials:'omit',cache:'no-store',redirect:'error',signal:abort.signal}).then(async response=>{
   stage='http'
   if(!response.ok)throw Error('Studio unavailable.')
   stage='response-url'
   if(response.url!==new URL(neutralStudioPath,location.origin).href)throw Error('Studio unavailable.')
   stage='mime'
   if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('Studio unavailable.')
   stage='body'
   const body=await response.text()
   if(body.length>100000)throw Error('Studio shell response too large.')
   stage='json'
   const result=await originalStudioTemplate(JSON.parse(body),code=>{stage=code})
   if(abort.signal.aborted||!host)return
   stage='mount'
   host.replaceChildren(result.slots.app)
   setLayout(result)
  }).catch(()=>{if(!abort.signal.aborted)setError(stage)})
  return()=>{abort.abort();host?.replaceChildren()}
 },[p.roomId,p.accountId,attempt])
 useEffect(()=>{
  if(!layout)return
  const {work,right,rail,inspector,app,nav}=layout.slots
  app.dataset.v3StudioLive='original'
  app.dataset.studioHeaderOpen=String(!compact||headerControlsOpen)
  nav.dataset.classroomHeaderControls='true'
  nav.hidden=compact&&!headerControlsOpen
  work.classList.toggle('railclosed',!railOpen)
  work.classList.toggle('rightclosed',!communicationOpen)
  work.classList.toggle('showrail',compact&&railOpen&&!communicationOpen)
  work.classList.toggle('showright',compact&&communicationOpen)
  rail.classList.toggle('closed',!railOpen)
  right.classList.toggle('closed',!communicationOpen)
  rail.toggleAttribute('inert',compact&&communicationOpen)
  right.setAttribute('aria-label',communicationOpen?'Classroom communication panel':'Classroom inspector')
  if(communicationOpen)right.dataset.classroomPart='communication';else delete right.dataset.classroomPart
  work.dataset.railOpen=String(railOpen);work.dataset.communicationOpen=String(communicationOpen)
  right.toggleAttribute('inert',!communicationOpen)
  if(communicationOpen&&!previousCommunication.current){
   focusBeforeCommunication.current=document.activeElement instanceof HTMLElement?document.activeElement:null
   if(compact){inspector.tabIndex=-1;inspector.focus({preventScroll:true})}
  }else if(!communicationOpen&&previousCommunication.current&&focusBeforeCommunication.current?.isConnected)focusBeforeCommunication.current.focus({preventScroll:true})
  previousCommunication.current=communicationOpen
 },[layout,railOpen,compact,communicationOpen,headerControlsOpen])
 const keyDown:KeyboardEventHandler<HTMLElement>=event=>{
  if(event.key==='Escape'&&!event.defaultPrevented&&communicationOpen&&!(event.target as HTMLElement).closest('dialog[aria-modal="true"]')){
   event.preventDefault();event.stopPropagation();p.onDismissCommunication?.();return
  }
  if(event.key==='Escape'&&!event.defaultPrevented&&p.mobileToolsExpanded&&compact){
   event.preventDefault();event.stopPropagation();p.onDismissTools?.();return
  }
  p.onKeyDown(event)
 }
 const slots=layout?.slots
 return <main id="product" ref={p.stageRef} className={p.className+' '+styles.originalViber} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Live classroom" onKeyDown={keyDown}
  data-original-studio-viber="true" data-canonical-classroom={layout?'true':undefined} data-v3-studio-live={layout?'original':undefined} data-v3-classroom-workspace={layout?true:undefined} data-vibeclass-workspace="shared" data-studio-workspace="true" data-studio-session-surface="original" data-classroom-kind="session" data-v3-approved-shell="true" data-v3-session-role="viber" data-v3-room-id={p.roomId} data-v3-account-id={p.accountId} data-v3-reference-layout={p.referenceLayout?true:undefined} data-online-viber="true" data-v3-mobile-tools-expanded={p.mobileToolsExpanded} data-adaptive-compact={compact}>
  {layout&&<style>{layout.css}</style>}
  <div ref={mount} className={styles.originalMount}/>
  {!slots&&<section role="status" className={styles.originalLoading}>{error?<><p>Studio layout could not be loaded.</p><p data-studio-shell-error={error}>Diagnostic: {error}.{error==='crypto'||error==='css'?' Try an updated browser.':''}</p><button type="button" onClick={()=>setAttempt(n=>n+1)}>Retry</button>{p.headerActions}{p.browse}</>:<p>Opening VibeStudio…</p>}</section>}
  {slots&&<>
   {createPortal(<h1 title={p.title}>{p.title}</h1>,slots.title)}
   {createPortal(<><i/>{p.statusLabel}</>,slots.status)}
   {createPortal(<>{p.clock}{p.metrics}{p.connection}</>,slots.clock)}
   {createPortal(<button type="button" className={styles.originalCompactToggle} aria-label="Toggle classroom header controls" aria-expanded={headerControlsOpen} onClick={()=>setHeaderControlsOpen(v=>!v)}>Modes</button>,slots.header)}
   {createPortal(<>{p.modes}<div data-classroom-part="tool-controls">{p.toolControls}</div></>,slots.nav)}
   {createPortal(<><h2>Slides</h2><button type="button" aria-label={railOpen?(compact?'Close slide rail':'Collapse slide rail'):'Expand slide rail'} aria-expanded={railOpen} onClick={()=>setRailOpen(v=>!v)}>{compact&&railOpen?'Close':railOpen?'«':'»'}</button></>,slots.railHead)}
   {createPortal(p.navigation,slots.thumbs)}
   {createPortal(p.tools,slots.tools)}
   {createPortal(<>{p.presentation}{p.stageOverlays}</>,slots.program)}
   {createPortal(compact&&railOpen&&!communicationOpen?null:<div className="pill"><button type="button" aria-label={railOpen?'Close slide rail':'Open slide rail'} aria-expanded={railOpen} onClick={()=>{if(communicationOpen)p.onDismissCommunication?.();setRailOpen(v=>!v)}}>Slides</button></div>,slots.stageFoot)}
   {createPortal(<strong>Communication</strong>,slots.rightHead)}
   {createPortal(communicationOpen?p.communication:null,slots.inspector)}
   {createPortal(<div className="sessionFooter"><div className="group" data-classroom-dock-audio="true">{p.audio}<button type="button" className={styles.originalCompactToggle} aria-label="Toggle classroom session controls" aria-expanded={dockControlsOpen} onClick={()=>setDockControlsOpen(v=>!v)}>Tools</button></div><nav className="group" aria-label="Learner tools" data-classroom-dock-controls="true" data-v3-participant-tools="true" data-studio-session-controls="viber" hidden={p.controls.hidden||(compact&&!dockControlsOpen)}>{p.controls.learner}</nav><div className="group" data-classroom-dock-exit="true">{p.headerActions}{p.browse}</div>{p.controls.reveal}{p.controls.overlays}</div>,slots.footer)}
  </>}
 </main>
}
