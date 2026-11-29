'use client'
import {useState,type ReactNode} from 'react'
import {decodeAssessment,decodeDemo,isDemoBody,decodeMultiDemo,decodePhotoSlide,visualSlidePayload,slideAssessment,setSlideActivity} from './LiveSlideProtocol'
import styles from './LiveClassroom.module.css'
import {SlideCanvas, type LiveSlide} from './LiveSlideCanvas'
import {SlideBodyEditor} from './LiveSlideBodyEditor'
import {AssessmentEditor} from './LiveSlideAssessmentEditor'
import {CanvasToolPopup} from './CanvasToolPopup'

type Props = {
 slide: LiveSlide
 number: number
 total: number
 disabled: boolean
 titleLabel?: string
 roomId?: string
 roomStatus?: 'active'|'paused'|'ended'
 preview?: ReactNode
 allowActivities?: boolean
 floatingTools?: boolean
 onChange: (patch: Partial<LiveSlide>) => void
}

export function EditableSlideCanvas({slide, number, total, disabled, titleLabel='Title', roomId, roomStatus, preview, allowActivities, floatingTools=false, onChange}: Props) {
 const [toolsHost,setToolsHost]=useState<HTMLDivElement|null>(null)
 const [activityOpen,setActivityOpen]=useState(false)
 const [activityError,setActivityError]=useState('')
 const visual=visualSlidePayload(slide.body)!==null
 const text=!visual&&!isDemoBody(slide.body)&&!decodeDemo(slide.body)&&!decodeMultiDemo(slide.body)&&!decodePhotoSlide(slide.body)&&!decodeAssessment(slide.body)
 const activity=visual&&allowActivities!==false?slideAssessment(slide):null
 function applyActivity(body:string|null){
  const notes=setSlideActivity(slide,body)
  if(notes===null){setActivityError('Shorten the presenter notes or activity to fit this slide.');return}
  onChange({notes})
  setActivityError('')
  setActivityOpen(false)
 }
 const editor=toolsHost&&<SlideBodyEditor slide={slide} disabled={disabled} roomId={roomId} roomStatus={roomStatus} allowActivities={allowActivities} toolsHost={toolsHost} floatingTools={floatingTools} inlineText={text} onChange={body=>onChange({body})}/>
 return <>
  {floatingTools?<CanvasToolPopup label="Slide tools"><div ref={setToolsHost} className={styles.canvasToolRail} role="group" aria-label="Slide tools"/></CanvasToolPopup>:<div ref={setToolsHost} className={styles.canvasToolRail} role="group" aria-label="Slide tools"/>}
  <SlideCanvas slide={slide} number={number} total={total} roomId={roomId} ownerPhotoPreview edit={{
   title: <input className={styles.canvasTitleInput} aria-label={titleLabel} placeholder="Slide title" value={slide.title} maxLength={120} disabled={disabled} onChange={event=>onChange({title:event.target.value})}/>,
   body: preview||text||visual?<div className={styles.canvasBodyEditor}>{preview}{text&&<textarea aria-label="Content" placeholder="Type slide content" value={slide.body} maxLength={3878} disabled={disabled} onChange={event=>onChange({body:event.target.value})}/>} {visual&&editor}</div>:undefined,
  }}/>
  {!visual&&editor}
  {visual&&allowActivities!==false&&<div className={styles.slideToolbar} role="group" aria-label="Slide activity">
   <button type="button" disabled={disabled} onClick={()=>{setActivityError('');setActivityOpen(true)}}>{activity?'Edit attached activity':'Attach quiz or poll'}</button>
   {activity&&<><span>{activity.question}</span><button type="button" disabled={disabled} onClick={()=>applyActivity(null)}>Remove activity</button></>}
   {activityError&&!activityOpen&&<small role="alert">{activityError}</small>}
  </div>}
  {visual&&activityOpen&&allowActivities!==false&&<AssessmentEditor initial={activity??{kind:'quiz',question:'',options:['','']}} disabled={disabled} error={activityError} onApply={applyActivity} onCancel={()=>{setActivityOpen(false);setActivityError('')}}/>}
 </>
}
