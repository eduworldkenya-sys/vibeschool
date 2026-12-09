'use client'
import {useEffect,useState,useRef,type ReactNode,type Ref,type KeyboardEventHandler} from 'react'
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
export function StudioSessionWorkspace(p:ClassroomSessionPresentationProps){return <StudioWorkspace {...p}/>}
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
  <header className={styles.header+' '+studio.header+' p-header'} data-classroom-part="header" data-compact-controls-open={headerControlsOpen}>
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
   <div className={styles.workspace+' '+studio.work+' p-learner-layout'} data-classroom-part="workspace"
    data-has-navigation={showRail} data-rail-open={showRail} data-communication-open={showCommunication} data-adaptive-panel={showCommunication?'communication':showRail?'slides':'none'}>
    {showRail&&<aside className={styles.rail+' '+studio.rail} data-classroom-part="rail" aria-label="Slides" ref={bindRail}>
     {session?session.navigation:review&&<><div className={styles.panelTitle+' '+studio.panelHead}><b>Slides ({review.slides.length})</b><button type="button" onClick={toggleRail} aria-label="Close slides">«</button></div><div className={styles.thumbnails+' '+studio.thumbs}>{review.slides.map((s,i)=><div className={styles.thumbRow+' '+studio.thumbRow} key={s.id}><span>{i+1}</span><button className={studio.thumb} data-studio-thumbnail={s.aspect} type="button" aria-current={s.id===review.activeSlideId?'true':undefined} disabled={!review.onSelectSlide} data-slide-id={s.id} onClick={()=>review.onSelectSlide?.(s.id)}><span>{s.title}</span></button></div>)}</div></>}
    </aside>}
    <section className={styles.center+' '+studio.center+' p-learner-stage'} data-classroom-part="center" aria-label="Teaching canvas" data-v3-canvas="true" data-show-content="true">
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
       <div className={styles.studioToolGroup} role="group" aria-label="Teaching tools">{session.controls.teaching}</div>
       <div className={styles.studioToolGroup} role="group" aria-label="Classroom communication">{session.controls.communication}</div>
       <div className={styles.studioToolGroup} role="group" aria-label="Session controls">{session.controls.delivery}</div>
      </>:<nav className={styles.studioLearnerTools} aria-label="Learner tools" data-v3-participant-tools="true">{session.controls.learner}</nav>}
     </footer>{session.controls.reveal}{session.controls.overlays}</>:review?.sessionActions.map(a=><Action key={a.id} action={a}/>)}
    </div>
    {session?session.referenceLayout&&session.headerActions&&<div className={styles.dockExit} data-classroom-dock-exit="true">{session.headerActions}</div>:<button type="button" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen?.().catch(()=>{});else void shell.current?.requestFullscreen?.().catch(()=>{})}}>Fullscreen</button>}
   </div>
  </section>
 </main>
}
