'use client'
import {useEffect,useRef,type ReactNode} from 'react'
import {MousePointer2,Pen,Type,Shapes,Ruler,Image as ImageIcon,Undo2,Redo2,GripVertical,X} from 'lucide-react'
import {attachCanvasOverlay} from './CanvasOverlayController'
import ClassroomIconButton from './ClassroomIconButton'
import styles from './VibeCanvasDock.module.css'
export type CanvasCategory='select'|'draw'|'text'|'shapes'|'instruments'|'media'
const categories=[['select','Select',MousePointer2],['draw','Draw',Pen],['text','Text',Type],['shapes','Shapes',Shapes],['instruments','Instruments',Ruler],['media','Media',ImageIcon]] as const
export function VibeCanvasDock({category,onCategory,disabled,onUndo,onRedo,canUndo,canRedo,context,onClose,mediaAvailable,instrumentsAvailable}:{category:CanvasCategory;onCategory:(value:CanvasCategory)=>void;disabled:boolean;onUndo:()=>void;onRedo:()=>void;canUndo:boolean;canRedo:boolean;context:ReactNode;onClose:()=>void;mediaAvailable:boolean;instrumentsAvailable:boolean}){
 const dock=useRef<HTMLDivElement>(null)
 const bar=useRef<HTMLDivElement>(null),handle=useRef<HTMLButtonElement>(null)
 const open=!!context
 const focusReturn=useRef<HTMLButtonElement|null>(null)
 useEffect(()=>{const el=dock.current;if(!el||!el.parentElement)return
  const controller=attachCanvasOverlay(el.parentElement,el,null)
  return()=>controller.dispose()
 },[])
 useEffect(()=>{const el=bar.current,h=handle.current;if(!open||!el||!h||!el.parentElement)return
  const controller=attachCanvasOverlay(el.parentElement,el,h)
  return()=>controller.dispose()
 },[open])
 return <>
  <div ref={dock} className={styles.dock} role="group" aria-label="VibeCanvas tools">
   {categories.map(([key,label,Icon])=><ClassroomIconButton key={key} type="button" label={label} disabled={disabled||key==='media'&&!mediaAvailable||key==='instruments'&&!instrumentsAvailable} aria-pressed={category===key} onClick={event=>{focusReturn.current=event.currentTarget;onCategory(key)}}><Icon size={20} aria-hidden="true"/></ClassroomIconButton>)}
   <span className={styles.separator}/>
   <ClassroomIconButton type="button" label="Undo" disabled={disabled||!canUndo} onClick={onUndo}><Undo2 size={18}/></ClassroomIconButton>
   <ClassroomIconButton type="button" label="Redo" disabled={disabled||!canRedo} onClick={onRedo}><Redo2 size={18}/></ClassroomIconButton>
  </div>
  {open&&<div ref={bar} className={styles.context} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();onClose();focusReturn.current?.focus({preventScroll:true})}}} role="group" aria-label={category==='text'?'Text controls':'Contextual canvas controls'}>
    <button ref={handle} type="button" className={styles.handle} aria-label="Drag formatting toolbar or move with arrow keys"><GripVertical size={18}/></button>
    <div className={styles.fields}>{context}</div>
    <ClassroomIconButton type="button" label="Close formatting toolbar" onClick={()=>{onClose();focusReturn.current?.focus({preventScroll:true})}}><X size={17}/></ClassroomIconButton>
  </div>}
 </>
}
