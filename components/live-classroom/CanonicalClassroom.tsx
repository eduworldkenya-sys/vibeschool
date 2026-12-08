'use client'
import {useEffect,useState,useRef,type ReactNode,type Ref,type KeyboardEventHandler} from 'react'
import styles from './CanonicalClassroom.module.css'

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
export type ClassroomSessionPresentationProps={
  kind:'session';title:string;statusLabel:'LIVE'|'PAUSED';
  roomId:string;accountId?:string;role:'teacher'|'viber';
  stageRef:Ref<HTMLElement>;onKeyDown:KeyboardEventHandler<HTMLElement>;
  className:string;referenceLayout:boolean;mobileToolsExpanded:boolean;
  mobileToolGroup:'canvas'|'studio'|'presentation'|'annotation';
  brandMark:ReactNode;statusBadge:ReactNode;connection:ReactNode;
  metrics:ReactNode;clock?:ReactNode;modes?:ReactNode;avatar?:ReactNode;
  browse?:ReactNode;headerActions?:ReactNode;navigation?:ReactNode;
  beforeWorkspace?:ReactNode;tools?:ReactNode;presentation:ReactNode;
  communication?:ReactNode;communicationClassName:string;audio?:ReactNode;
  controls:ReactNode;
}
function Action({action}:{action:ClassroomAction}){
 return <button type="button" disabled={!action.onPress} aria-pressed={action.selected} data-action={action.id} className={action.danger?styles.danger:undefined} onClick={action.onPress}>{action.icon&&<span className={styles.symbol} aria-hidden="true">{action.icon}</span>}{action.label}</button>
}

// One structural shell for the disconnected review and both session roles.
// Live slots reuse incumbent controls, content renderers, and authoritative
// metrics; no nested classroom or additional join/presence/audio controller.
// Package 01 retains incumbent live geometry classes and approved review CSS.
export default function CanonicalClassroom(p:ClassroomPresentationProps|ClassroomSessionPresentationProps){
 const session=p.kind==='session'?p:null
 const review=p.kind==='session'?null:p
 const [railOpen,setRailOpen]=useState(true),[communicationOpen,setCommunicationOpen]=useState(true),[toolsOpen,setToolsOpen]=useState(true)
 const shell=useRef<HTMLElement>(null)
 useEffect(()=>{
   if(p.kind==='session')return
   const query=window.matchMedia('(max-width: 900px), (max-height: 540px)')
   const apply=()=>{setRailOpen(!query.matches);setCommunicationOpen(!query.matches);setToolsOpen(!query.matches)}
   apply();query.addEventListener('change',apply);return()=>query.removeEventListener('change',apply)
 },[p.kind])
 const slide=review?.slides.find(s=>s.id===review.activeSlideId)
 const toggleRail=()=>{setRailOpen(!railOpen);if(!railOpen&&window.matchMedia('(max-width: 900px), (max-height: 540px)').matches)setCommunicationOpen(false)}
 const toggleCommunication=()=>{setCommunicationOpen(!communicationOpen);if(!communicationOpen&&window.matchMedia('(max-width: 900px), (max-height: 540px)').matches)setRailOpen(false)}
 const Dock=session?'div':'footer'
 return <main ref={session?session.stageRef:shell} id={session?'product':undefined} className={session?session.className:styles.shell}
  data-canonical-classroom="true" data-classroom-kind={session?'session':'review'}
  tabIndex={session?-1:undefined} role={session?'dialog':undefined} aria-modal={session?true:undefined}
  aria-label={session?'Live classroom':'Classroom'} onKeyDown={session?.onKeyDown}
  data-vibeclass-workspace={session?'shared':undefined} data-v3-classroom-workspace={session?true:undefined} data-v3-approved-shell={session?true:undefined}
  data-v3-room-id={session?.roomId} data-v3-account-id={session?.accountId} data-v3-session-role={session?.role} data-online-viber={session?.role==='viber'?true:undefined}
  data-v3-reference-layout={session?.referenceLayout?true:undefined} data-v3-mobile-tools-expanded={session?.mobileToolsExpanded} data-v3-mobile-tool-group={session?.mobileToolGroup}>
  <header className={session?'p-header':styles.header}>
   {session?<span className="brand">{session.brandMark}VibeSchool</span>:<div className={styles.brand}><span className={styles.mark} aria-hidden="true">V</span><b>VibeSchool</b></div>}
   {session?.referenceLayout&&session.statusBadge}
   {session?<div className="p-title"><div><h2 title={p.title}>{p.title}</h2></div></div>:<div className={styles.heading}><span className={styles.status}>{p.statusLabel}</span><h1>{p.title}</h1></div>}
   {session?<>
    {!session.referenceLayout&&session.statusBadge}{session.connection}{session.metrics}{session.modes}{session.avatar}{session.browse}{!session.referenceLayout&&session.headerActions}
   </>:review&&<div className={styles.headerActions}><span className={styles.count} aria-label="Participants">{review.participantCount??'—'}</span>{review.headerActions.map(a=><Action key={a.id} action={a}/>)}<span className={styles.avatar} aria-label={review.identityLabel}>{review.identityLabel.slice(0,1)}</span></div>}
  </header>
  {review?.reviewNotice&&<div className={styles.review}>{review.reviewNotice}</div>}
  <section className={session?'p-learner':styles.reviewBody} aria-label={session?(session.role==='viber'?'Viber classroom':'Teacher classroom'):undefined}>
   {session?.beforeWorkspace}
   <div className={session?'p-learner-layout':styles.workspace}
    data-has-navigation={session?!!session.navigation:undefined}
    data-rail-open={review?railOpen:undefined}
    data-communication-open={session?!!session.communication:communicationOpen}>
    {session?session.navigation:review&&railOpen&&<aside className={styles.rail} aria-label="Slides"><div className={styles.panelTitle}><b>Slides ({review.slides.length})</b><button type="button" onClick={toggleRail} aria-label="Close slides">«</button></div><div className={styles.thumbnails}>{review.slides.map((s,i)=><div className={styles.thumbRow} key={s.id}><span>{i+1}</span><button type="button" aria-current={s.id===review.activeSlideId?'true':undefined} disabled={!review.onSelectSlide} data-slide-id={s.id} onClick={()=>review.onSelectSlide?.(s.id)}><span>{s.title}</span></button></div>)}</div></aside>}
    <section className={session?'p-learner-stage':styles.center} aria-label="Teaching canvas" data-v3-canvas={session?true:undefined} data-show-content={session?true:undefined}>
     {session?session.tools:review&&<>
      <div className={styles.toolRow}><button type="button" aria-expanded={railOpen} onClick={toggleRail}>Slides</button><button type="button" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}>Tools</button><button type="button" aria-expanded={communicationOpen} onClick={toggleCommunication}>Chat & notes</button></div>
      {toolsOpen&&<div className={styles.toolbar} aria-label="Teaching tools">{review.tools.map(a=><Action key={a.id} action={a}/>)}</div>}
     </>}
     {session?p.presentation:<div className={styles.stage} data-classroom-stage="true"><article className={styles.slide} data-classroom-slide="true" data-aspect={slide?.aspect??'wide'}>{p.presentation}</article></div>}
    </section>
    {session?session.communication&&<aside className={session.communicationClassName} aria-label="Classroom communication panel">{session.communication}</aside>:review&&communicationOpen&&<aside className={styles.communication} aria-label="Communication"><div className={styles.panelTitle}><b>Communication</b><button type="button" onClick={toggleCommunication} aria-label="Close communication">×</button></div><div className={styles.communicateBody}>{review.communication}{review.privatePreparation&&<section className={styles.private} data-private-preparation="true" aria-label="Private preparation">{review.privatePreparation}</section>}</div></aside>}
   </div>
   <Dock className={session?'p-learner-bar':styles.dock}>
    {session?<>{session.clock}{session.audio}{session.controls}{session.referenceLayout&&session.headerActions}</>:review&&<><div className={styles.timer} aria-label="Elapsed time">{review.elapsedLabel}</div><div className={styles.dockActions}>{review.sessionActions.map(a=><Action key={a.id} action={a}/>)}</div><button type="button" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen?.().catch(()=>{});else void shell.current?.requestFullscreen?.().catch(()=>{})}}>Fullscreen</button></>}
   </Dock>
  </section>
 </main>
}
