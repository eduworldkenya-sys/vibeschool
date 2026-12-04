'use client'
import {useState,useEffect,useRef,useImperativeHandle,type Ref} from 'react'
import {ObjectBoard} from './LiveObjectBoard'
import {EditableSlideCanvas} from './EditableSlideCanvas'
import {composeVisualSlide,decodeBoard,encodeBoard,appendResourceObjects} from './LiveBoardProtocol'
import {encodeSlide,visualSlideBody,visualSlidePayload,studioFile,studioResource,type LiveSlide} from './LiveSlideProtocol'
import styles from './VibeCanvasDock.module.css'
import {attachWorkspaceFrame} from './CanvasOverlayController'
import type {CanvasCategory} from './VibeCanvasDock'
export type VibeCanvasInsert={insert:(source:LiveSlide)=>boolean}
type Props={contentKind?:'slide'|'board';layoutControls?:boolean;studioMode?:boolean;studioZoomRequest?:{zoom:number;serial:number};onStudioZoomChange?:(zoom:number)=>void;studioToolRequest?:{category:CanvasCategory;serial:number};insertRef?:Ref<VibeCanvasInsert>;slide:LiveSlide;number:number;total:number;disabled:boolean;roomId?:string;roomStatus?:'active'|'paused'|'ended';onChange:(patch:Partial<LiveSlide>)=>void}
function canonicalValue(slide:LiveSlide){
 const raw=visualSlidePayload(slide.body)
 if(raw!==null)return decodeBoard(raw)?raw:null
 if(slide.diagram&&slide.diagram!=='none')return null
 // Stable IDs keep legacy draft previews deterministic until the first actual edit.
 let count=0
 const converted=composeVisualSlide(slide.body,undefined,()=> 'import-'+(++count))
 return converted===null?null:visualSlidePayload(converted)
}
export function canUseVibeCanvas(slide:LiveSlide){return canonicalValue(slide)!==null}
export function VibeCanvasSlide({slide,number,total,disabled,roomId,roomStatus,onChange,insertRef,studioMode=false,studioToolRequest,studioZoomRequest,onStudioZoomChange,contentKind='slide',layoutControls=false}:Props){
 const [undo,setUndo]=useState<string[]>([]),[redo,setRedo]=useState<string[]>([]),[error,setError]=useState('')
 const value=canonicalValue(slide)
 const viewport=useRef<HTMLDivElement>(null),frame=useRef<HTMLDivElement>(null)
 const layout=contentKind==='board'?'board':slide.layout??'wide'
 const hasCanvas=value!==null
 useEffect(()=>{
  if(!hasCanvas||!viewport.current||!frame.current)return
  return attachWorkspaceFrame(viewport.current,frame.current,layout)
 },[layout,hasCanvas])

 function accept(next:string){
  const doc=decodeBoard(next);if(!doc)return false
  const canonical=encodeBoard({...doc,page:1,total:1})
  const body=visualSlideBody(canonical)
  if(!canonical||!encodeSlide({...slide,body},number,total)){setError('This slide is full. Use another slide or remove an object.');return false}
  setError('');onChange({body});return true
 }
 function change(next:string){if(disabled||value===null||next===value)return;if(accept(next)){setUndo(items=>[...items.slice(-29),slide.body]);setRedo([])}}
 useImperativeHandle(insertRef,()=>({insert(source){if(disabled||value===null||studioFile(slide)||studioResource(slide))return false;const doc=decodeBoard(value);const next=doc&&appendResourceObjects(doc,source,()=>crypto.randomUUID());if(!next||!accept(next))return false;setUndo(items=>[...items.slice(-29),slide.body]);setRedo([]);return true}}))
 function back(){if(disabled||!undo.length)return;const body=undo[undo.length-1];onChange({body});setRedo(items=>[...items.slice(-29),slide.body]);setUndo(items=>items.slice(0,-1));setError('')}
 function forward(){if(disabled||!redo.length)return;const body=redo[redo.length-1];onChange({body});setUndo(items=>[...items.slice(-29),slide.body]);setRedo(items=>items.slice(0,-1));setError('')}
 if(value===null)return <div className={styles.legacy}><p className={styles.warning}>Existing lesson format preserved. This slide needs its original editing controls until it can be converted without loss.</p><EditableSlideCanvas slide={slide} number={number} total={total} disabled={disabled} roomId={roomId} roomStatus={roomStatus} allowActivities={false} floatingTools={!studioMode} onChange={onChange}/></div>
 return <div className={styles.workspace} data-content-layout={layout} aria-label="VibeCanvas workspace">
  <input className={styles.title} aria-label={studioMode?"Slide title":"Title"} placeholder="Slide title" maxLength={120} value={slide.title} disabled={disabled} onChange={e=>onChange({title:e.target.value})}/>
  {layoutControls&&contentKind==='slide'&&<label className={styles.orientation}>Content orientation<select aria-label="Content orientation" value={slide.layout??'wide'} disabled={disabled} onChange={e=>onChange({layout:e.target.value==='portrait'?'portrait':'wide'})}><option value="wide">Landscape</option><option value="portrait">Portrait</option></select></label>}
  <div ref={viewport} className={styles.viewport}><div ref={frame} className={styles.frame} data-content-layout={layout}>
  <ObjectBoard value={value} page={1} total={1} onChange={change} disabled={disabled} onUndo={back} onRedo={forward} canUndo={undo.length>0} canRedo={redo.length>0} allowAdjustable allowInstruments allowRoomPhotos floatingTools labTools studioMode={studioMode} studioToolRequest={studioToolRequest} studioZoomRequest={studioZoomRequest} onStudioZoomChange={onStudioZoomChange} roomId={roomId} roomStatus={roomStatus}/>
  {error&&<p role="alert" className={styles.warning}>{error}</p>}
  </div></div>
 </div>
}
