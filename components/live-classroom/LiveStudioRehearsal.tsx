'use client'
import {useEffect,useRef,useState} from 'react'
import {SlideCanvas,type LiveSlide} from './LiveSlideCanvas'
import {PrivateViberPreview} from './PrivateViberPreview'
import {decodeAssessment,slideAssessment,preparedAssessment,presenterNotes,studioMinutes,studioFile} from './LiveSlideProtocol'
import styles from './LiveClassroom.module.css'
import pro from './VibeStudioPro.module.css'
import {ArrowLeft,Eye,GraduationCap,Mic,Play,Pause,RotateCcw,ChevronLeft,ChevronRight,Radio,CloudUpload,Shapes} from 'lucide-react'
import {hasSlidePhotos} from './LivePhotoDeckReuse'
import {StudioFilePreview} from './LiveStudioFiles'
import {SharedObjectBoard} from './LiveObjectBoard'

// This rehearsal has no classroom command, room ID, or learner identity.
type Props={
 vibeStudio?:boolean
 title?:string
 exitLabel?:string
 slides:LiveSlide[]
 boardPages?:string[]
 initialIndex:number
 onClose:(index:number)=>void
 onSave?:()=>void
 onPrepare:()=>void
 saveDisabled:boolean
 prepareLabel:string
 status:string
 error:string
}

export function LiveStudioRehearsal({vibeStudio=false,title='Presentation',exitLabel='Back to preparation',slides,boardPages=[],initialIndex,onClose,onSave,onPrepare,saveDisabled,prepareLabel,status,error}:Props){
 const [index,setIndex]=useState(initialIndex)
 const [contentType,setContentType]=useState<'slides'|'boards'>('slides')
 const [boardIndex,setBoardIndex]=useState(0)
 const [teacherView,setTeacherView]=useState(false)
 const [choice,setChoice]=useState<number|null>(null)
 const [mic,setMic]=useState<'idle'|'checking'|'ready'|'error'>('idle')
 const [running,setRunning]=useState(false)
 const [seconds,setSeconds]=useState(0)
 useEffect(()=>{if(!running)return;const timer=window.setInterval(()=>setSeconds(v=>v+1),1000);return()=>window.clearInterval(timer)},[running])
 const alive=useRef(false)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 async function testMicrophone(){
  if(mic==='checking')return
  setMic('checking')
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true})
   const ready=stream.getAudioTracks().some(t=>t.readyState==='live')
   stream.getTracks().forEach(t=>t.stop())
   if(alive.current)setMic(ready?'ready':'error')
  }catch{if(alive.current)setMic('error')}
 }
 const slide=slides[index]
 if(!slide)return <section className={pro.shell} aria-label="Private lesson rehearsal"><header className={pro.header}><strong>VibeStudio · Rehearsal</strong><button type="button" onClick={()=>onClose(0)}>{exitLabel}</button></header><p>No prepared slides yet.</p></section>
 const assessment=slideAssessment(slide)
 const attachedActivity=assessment&&!decodeAssessment(slide.body)
 const answer=preparedAssessment(slide)
 const {notes:privateNotes,...publicSlide}=slide
 function navigate(next:number){setIndex(next);setChoice(null)}
 if(vibeStudio)return <section className={pro.shell+' '+pro.rehearsal} aria-label="Private slide rehearsal" data-studio-mode="rehearsal">
  <header className={pro.header}><button type="button" aria-label={exitLabel} title={exitLabel} onClick={()=>onClose(index)}><ArrowLeft size={19}/></button><span className={pro.brand}><span className={pro.logo} aria-hidden="true"/>VibeStudio</span><strong className={pro.rehearsalTitle}>{title}</strong><span className={pro.practiceBadge}>Private rehearsal</span>{onSave&&<button type="button" aria-label="Save presentation" disabled={saveDisabled} onClick={onSave}><CloudUpload size={17}/>Save</button>}</header>
  <div className={pro.tabs} role="group" aria-label="Rehearsal views"><button type="button" aria-pressed={contentType==='slides'} onClick={()=>setContentType('slides')}><Eye size={18}/>Slides</button><button type="button" aria-pressed={contentType==='boards'} disabled={!boardPages.length} onClick={()=>setContentType('boards')}><Shapes size={18}/>Whiteboards</button><button type="button" aria-pressed={teacherView} onClick={()=>setTeacherView(true)}><GraduationCap size={18}/>Teacher view</button><button type="button" aria-pressed={!teacherView} onClick={()=>setTeacherView(false)}><Eye size={18}/>Viber preview</button><button type="button" disabled={mic==='checking'} onClick={()=>void testMicrophone()}><Mic size={17}/>Test microphone</button><button type="button" onClick={()=>setRunning(v=>!v)}>{running?<Pause size={17}/>:<Play size={17}/>}<span>{running?'Pause timer':'Start timer'}</span></button></div>
  <section className={pro.rehearsalWork} aria-label="Private rehearsal workspace">
   <aside className={pro.rail} aria-label="Rehearsal slides"><div className={pro.panelHead}><strong>Slides ({slides.length})</strong></div><div className={pro.thumbs}>{slides.map((item,i)=><button type="button" key={i} className={pro.thumb} aria-label={'Rehearse slide '+(i+1)} aria-pressed={i===index} onClick={()=>navigate(i)}><SlideCanvas slide={item} number={i+1} total={slides.length} mini ownerPhotoPreview={teacherView}/></button>)}</div></aside>
   <div className={pro.rehearsalCenter}><div className={pro.rehearsalInfo}><span role="timer" aria-label="Rehearsal elapsed time">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span><span>No Vibers connected · Nothing is published or recorded</span></div><div className={pro.rehearsalStage}>{contentType==='boards'&&boardPages[boardIndex]?teacherView?<SharedObjectBoard value={boardPages[boardIndex]} ownerPreview/>:<PrivateViberPreview key={'board-'+boardIndex} label="Private rehearsal Viber preview"><SharedObjectBoard value={boardPages[boardIndex]}/></PrivateViberPreview>:teacherView?(studioFile(slide)?<StudioFilePreview reference={studioFile(slide)!} title={slide.title}/>:<SlideCanvas slide={publicSlide} number={index+1} total={slides.length} ownerPhotoPreview/>):<PrivateViberPreview key={index} label="Private rehearsal Viber preview">{studioFile(slide)?<p>Private file is not shared with Vibers until presentation.</p>:<SlideCanvas slide={publicSlide} number={index+1} total={slides.length} explore/>}</PrivateViberPreview>}</div><div className={pro.stageFoot}>{contentType==='boards'?<div className={pro.pill}><button type="button" aria-label="Previous whiteboard" disabled={boardIndex===0} onClick={()=>setBoardIndex(value=>Math.max(0,value-1))}><ChevronLeft size={17}/></button><span>Whiteboard {boardIndex+1} of {boardPages.length}</span><button type="button" aria-label="Next whiteboard" disabled={boardIndex===boardPages.length-1} onClick={()=>setBoardIndex(value=>Math.min(boardPages.length-1,value+1))}><ChevronRight size={17}/></button></div>:<div className={pro.pill}><button type="button" aria-label="Previous" disabled={index===0} onClick={()=>navigate(index-1)}><ChevronLeft size={17}/></button><span>Slide {index+1} of {slides.length}</span><button type="button" aria-label="Next" disabled={index===slides.length-1} onClick={()=>navigate(index+1)}><ChevronRight size={17}/></button></div>}<small>{status}</small></div></div>
   <aside className={pro.rehearsalInspector} aria-label={teacherView?'Private presenter notes':'Rehearsal checks'}><strong>{teacherView?'Teacher notes':'Viber preview'}</strong>{teacherView?<><p>{presenterNotes(privateNotes)||'No notes'}</p><p>Planned stage: {studioMinutes(slide)||'Not set'} {studioMinutes(slide)?'min':''} · Total: {slides.reduce((sum,s)=>sum+studioMinutes(s),0)} min</p>{answer&&<p>Prepared answer: {answer.answer}</p>}</>:<>{hasSlidePhotos(slide.body)&&<p>Photos become available after sharing in the live room.</p>}{assessment&&<div className={pro.practiceActivity} aria-label="Simulated learner response">{attachedActivity&&<p>{assessment.question}</p>}{assessment.options.map((option,i)=><button key={i} type="button" aria-pressed={choice===i} onClick={()=>setChoice(i)}>{option}</button>)}{choice!==null&&<small role="status">Practice response selected. No results saved.</small>}</div>}<p>Only the public slide is shown here.</p></>}{mic!=='idle'&&<small role="status">{mic==='checking'?'Checking permission…':mic==='ready'?'Microphone access verified; microphone released.':'Microphone unavailable. Check device permissions.'}</small>}{error&&<p role="alert">{error}</p>}</aside>
  </section>
  <footer className={pro.footer}><button type="button" className={pro.secondary} onClick={()=>onClose(index)}>{exitLabel==='Exit rehearsal'?'Back to session setup':'Edit this slide'}</button><button type="button" className={pro.primary} disabled={saveDisabled} onClick={onPrepare}><Radio size={20}/>{prepareLabel}</button></footer>
 </section>
 return <section className={styles.slideFields} aria-label="Private slide rehearsal">
  <div className={styles.slideToolbar}><strong>Private rehearsal</strong><button type="button" onClick={()=>onClose(initialIndex)}>Back to preparation</button><button type="button" onClick={()=>onClose(index)}>Edit this slide</button></div>
  <div className={styles.controls}>
   <button type="button" disabled={saveDisabled} onClick={onSave}>Save presentation</button>
   <button type="button" className={styles.primary} disabled={saveDisabled} onClick={onPrepare}>{prepareLabel}</button>
   <small role="status">{status}</small>
  </div>
  {error&&<p role="alert">{error}</p>}
  <p role="status">{vibeStudio?'No Vibers are connected. Nothing is published or recorded.':'No students are connected. Nothing is published or recorded.'}</p>
  <div className={styles.controls}><button type="button" aria-pressed={!teacherView} onClick={()=>setTeacherView(false)}>{vibeStudio?'Viber preview':'Student preview'}</button><button type="button" aria-pressed={teacherView} onClick={()=>setTeacherView(true)}>Teacher view</button><button type="button" disabled={mic==='checking'} onClick={()=>void testMicrophone()}>Test microphone</button></div>
  {mic!=='idle'&&<small role="status">{mic==='checking'?'Checking permission…':mic==='ready'?'Microphone access verified; microphone released.':'Microphone unavailable. Check device permissions.'}</small>}
  {(teacherView||!vibeStudio)?(studioFile(slide)?<StudioFilePreview reference={studioFile(slide)!} title={slide.title}/>:<SlideCanvas slide={publicSlide} number={index+1} total={slides.length} explore={!teacherView} ownerPhotoPreview={teacherView}/>):<PrivateViberPreview key={index} label="Private rehearsal Viber preview">{studioFile(slide)?<p>Private file is not shared with Vibers until presentation.</p>:<SlideCanvas slide={publicSlide} number={index+1} total={slides.length} explore/>}</PrivateViberPreview>}
  {hasSlidePhotos(slide.body)&&!teacherView&&<small role="status">Photos become available after sharing in the live room.</small>}
  {assessment&&!teacherView&&<div className={styles.controls} aria-label="Simulated learner response">{attachedActivity&&<p>{assessment.question}</p>}{assessment.options.map((option,i)=><button key={i} type="button" aria-pressed={choice===i} onClick={()=>setChoice(i)}>{option}</button>)}{choice!==null&&<small role="status">Practice response selected. No results saved.</small>}</div>}
  {teacherView&&<section aria-label="Private presenter notes"><strong>Teacher notes</strong>{attachedActivity&&<p>{assessment.question}</p>}<p>Planned stage: {studioMinutes(slide)||'Not set'} {studioMinutes(slide)?'min':''} · Total: {slides.reduce((sum,s)=>sum+studioMinutes(s),0)} min</p><p>{presenterNotes(privateNotes)||'No notes'}</p>{answer&&<p>Prepared answer: {answer.answer}</p>}</section>}
  <div className={styles.slideToolbar}><button type="button" disabled={index===0} onClick={()=>navigate(index-1)}>Previous</button><span>{index+1} / {slides.length}</span><button type="button" disabled={index===slides.length-1} onClick={()=>navigate(index+1)}>Next</button><button type="button" onClick={()=>navigate(0)}>Restart</button></div>
 </section>
}
