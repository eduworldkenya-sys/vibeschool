'use client'
import {useEffect,useState,useRef,type ReactNode} from 'react'
import styles from './CanonicalClassroom.module.css'

export type ClassroomAction={id:string;label:string;icon?:string;selected?:boolean;onPress?:()=>void;danger?:boolean}
export type ClassroomSlide={id:string;title:string;aspect:'wide'|'portrait'}
export type ClassroomPresentationProps={
  title:string;statusLabel:string;participantCount:number|null;elapsedLabel:string;identityLabel:string;
  slides:readonly ClassroomSlide[];activeSlideId:string;onSelectSlide?:(id:string)=>void;
  presentation:ReactNode;headerActions:readonly ClassroomAction[];tools:readonly ClassroomAction[];
  communication:ReactNode;privatePreparation?:ReactNode;sessionActions:readonly ClassroomAction[];
  reviewNotice?:ReactNode;
}
function Action({action}:{action:ClassroomAction}){
 return <button type="button" disabled={!action.onPress} aria-pressed={action.selected} data-action={action.id} className={action.danger?styles.danger:undefined} onClick={action.onPress}>{action.icon&&<span className={styles.symbol} aria-hidden="true">{action.icon}</span>}{action.label}</button>
}

// Presentation-only component. All session permissions/actions and public/private
// projections are supplied by its adapter; it never derives or grants authority.
export default function CanonicalClassroom(p:ClassroomPresentationProps){
 const [railOpen,setRailOpen]=useState(true),[communicationOpen,setCommunicationOpen]=useState(true),[toolsOpen,setToolsOpen]=useState(true)
 const shell=useRef<HTMLElement>(null)
 useEffect(()=>{
   const query=window.matchMedia('(max-width: 900px), (max-height: 540px)')
   const apply=()=>{setRailOpen(!query.matches);setCommunicationOpen(!query.matches);setToolsOpen(!query.matches)}
   apply();query.addEventListener('change',apply);return()=>query.removeEventListener('change',apply)
 },[])
 const slide=p.slides.find(s=>s.id===p.activeSlideId)
 const toggleRail=()=>{setRailOpen(!railOpen);if(!railOpen&&window.matchMedia('(max-width: 900px), (max-height: 540px)').matches)setCommunicationOpen(false)}
 const toggleCommunication=()=>{setCommunicationOpen(!communicationOpen);if(!communicationOpen&&window.matchMedia('(max-width: 900px), (max-height: 540px)').matches)setRailOpen(false)}
 return <main ref={shell} className={styles.shell} data-canonical-classroom="true" aria-label="Classroom">
  <header className={styles.header}>
   <div className={styles.brand}><span className={styles.mark} aria-hidden="true">V</span><b>VibeSchool</b></div>
   <div className={styles.heading}><span className={styles.status}>{p.statusLabel}</span><h1>{p.title}</h1></div>
   <div className={styles.headerActions}><span className={styles.count} aria-label="Participants">{p.participantCount??'—'}</span>{p.headerActions.map(a=><Action key={a.id} action={a}/>)}<span className={styles.avatar} aria-label={p.identityLabel}>{p.identityLabel.slice(0,1)}</span></div>
  </header>
  {p.reviewNotice&&<div className={styles.review}>{p.reviewNotice}</div>}
  <div className={styles.workspace} data-rail-open={railOpen} data-communication-open={communicationOpen}>
   {railOpen&&<aside className={styles.rail} aria-label="Slides"><div className={styles.panelTitle}><b>Slides ({p.slides.length})</b><button type="button" onClick={toggleRail} aria-label="Close slides">«</button></div><div className={styles.thumbnails}>{p.slides.map((s,i)=><div className={styles.thumbRow} key={s.id}><span>{i+1}</span><button type="button" aria-current={s.id===p.activeSlideId?'true':undefined} disabled={!p.onSelectSlide} data-slide-id={s.id} onClick={()=>p.onSelectSlide?.(s.id)}><span>{s.title}</span></button></div>)}</div></aside>}
   <section className={styles.center} aria-label="Teaching canvas">
    <div className={styles.toolRow}>
     <button type="button" aria-expanded={railOpen} onClick={toggleRail}>Slides</button>
     <button type="button" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}>Tools</button>
     <button type="button" aria-expanded={communicationOpen} onClick={toggleCommunication}>Chat & notes</button>
    </div>
    {toolsOpen&&<div className={styles.toolbar} aria-label="Teaching tools">{p.tools.map(a=><Action key={a.id} action={a}/>)}</div>}
    <div className={styles.stage} data-classroom-stage="true"><article className={styles.slide} data-classroom-slide="true" data-aspect={slide?.aspect??'wide'}>{p.presentation}</article></div>
   </section>
   {communicationOpen&&<aside className={styles.communication} aria-label="Communication"><div className={styles.panelTitle}><b>Communication</b><button type="button" aria-label="Close communication" onClick={toggleCommunication}>×</button></div><div className={styles.communicateBody}>{p.communication}{p.privatePreparation&&<section className={styles.private} data-private-preparation="true" aria-label="Private preparation">{p.privatePreparation}</section>}</div></aside>}
  </div>
  <footer className={styles.dock}><div className={styles.timer} aria-label="Elapsed time">{p.elapsedLabel}</div><div className={styles.dockActions}>{p.sessionActions.map(a=><Action key={a.id} action={a}/>)}</div><button type="button" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen?.().catch(()=>{});else void shell.current?.requestFullscreen?.().catch(()=>{})}}>Fullscreen</button></footer>
 </main>
}
