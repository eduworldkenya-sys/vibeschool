'use client'
import {useState} from 'react'
import {ObjectBoard} from './LiveObjectBoard'
import {EditableSlideCanvas} from './EditableSlideCanvas'
import {composeVisualSlide,decodeBoard,encodeBoard} from './LiveBoardProtocol'
import {encodeSlide,visualSlideBody,visualSlidePayload,type LiveSlide} from './LiveSlideProtocol'
import styles from './VibeCanvasDock.module.css'
type Props={slide:LiveSlide;number:number;total:number;disabled:boolean;roomId?:string;roomStatus?:'active'|'paused'|'ended';onChange:(patch:Partial<LiveSlide>)=>void}
function canonicalValue(slide:LiveSlide){
 const raw=visualSlidePayload(slide.body)
 if(raw!==null)return decodeBoard(raw)?raw:null
 if(slide.diagram&&slide.diagram!=='none')return null
 // Stable IDs keep legacy draft previews deterministic until the first actual edit.
 let count=0
 const converted=composeVisualSlide(slide.body,undefined,()=> 'import-'+(++count))
 return converted===null?null:visualSlidePayload(converted)
}
export function VibeCanvasSlide({slide,number,total,disabled,roomId,roomStatus,onChange}:Props){
 const [undo,setUndo]=useState<string[]>([]),[redo,setRedo]=useState<string[]>([]),[error,setError]=useState('')
 const value=canonicalValue(slide)
 function accept(next:string){
  const doc=decodeBoard(next);if(!doc)return false
  const canonical=encodeBoard({...doc,page:1,total:1})
  const body=visualSlideBody(canonical)
  if(!canonical||!encodeSlide({...slide,body},number,total)){setError('This slide is full. Use another slide or remove an object.');return false}
  setError('');onChange({body});return true
 }
 function change(next:string){if(disabled||value===null||next===value)return;if(accept(next)){setUndo(items=>[...items.slice(-29),slide.body]);setRedo([])}}
 function back(){if(disabled||!undo.length)return;const body=undo[undo.length-1];onChange({body});setRedo(items=>[...items.slice(-29),slide.body]);setUndo(items=>items.slice(0,-1));setError('')}
 function forward(){if(disabled||!redo.length)return;const body=redo[redo.length-1];onChange({body});setUndo(items=>[...items.slice(-29),slide.body]);setRedo(items=>items.slice(0,-1));setError('')}
 if(value===null)return <div className={styles.legacy}><p className={styles.warning}>Existing lesson format preserved. This slide needs its original editing controls until it can be converted without loss.</p><EditableSlideCanvas slide={slide} number={number} total={total} disabled={disabled} roomId={roomId} roomStatus={roomStatus} allowActivities={false} floatingTools onChange={onChange}/></div>
 return <div className={styles.workspace} aria-label="VibeCanvas workspace">
  <input className={styles.title} aria-label="Title" placeholder="Slide title" maxLength={120} value={slide.title} disabled={disabled} onChange={e=>onChange({title:e.target.value})}/>
  <ObjectBoard value={value} page={1} total={1} onChange={change} disabled={disabled} onUndo={back} onRedo={forward} canUndo={undo.length>0} canRedo={redo.length>0} allowAdjustable allowInstruments allowRoomPhotos floatingTools labTools roomId={roomId} roomStatus={roomStatus}/>
  {error&&<p role="alert" className={styles.warning}>{error}</p>}
 </div>
}
