'use client'
import {useState,type ReactNode,type PointerEvent,type KeyboardEvent} from 'react'
import {Crosshair,Focus,MousePointer2,ZoomIn,ZoomOut,RotateCcw} from 'lucide-react'
import ClassroomIconButton from './ClassroomIconButton'
import styles from './PrivateViberPreview.module.css'

/** Read-only rehearsal surface. It cannot send or modify classroom content. */
export function PrivateViberPreview({children,label}:{children:ReactNode;label:string}){
 const [mode,setMode]=useState<'pointer'|'spotlight'|null>(null)
 const [point,setPoint]=useState({x:50,y:50})
 const [zoom,setZoom]=useState(1)
 function move(e:PointerEvent<HTMLDivElement>){
  if(!mode)return
  const r=e.currentTarget.getBoundingClientRect()
  if(!r.width||!r.height)return
  setPoint({x:Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)),y:Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100))})
 }
 function keys(e:KeyboardEvent<HTMLDivElement>){
  if(!mode||e.target!==e.currentTarget)return
  const delta:Record<string,[number,number]>={ArrowLeft:[-2,0],ArrowRight:[2,0],ArrowUp:[0,-2],ArrowDown:[0,2]}
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setMode(null);return}
  const d=delta[e.key];if(!d)return
  e.preventDefault();setPoint(p=>({x:Math.max(0,Math.min(100,p.x+d[0])),y:Math.max(0,Math.min(100,p.y+d[1]))}))
 }
 return <section className={styles.preview} aria-label={label}>
  <div className={styles.header}><strong>Viber preview</strong><small>Private · not sent to class</small></div>
  <div className={styles.tools} role="group" aria-label="Private preview presentation tools">
   <ClassroomIconButton type="button" label="Pointer (private preview)" aria-pressed={mode==='pointer'} onClick={()=>setMode(m=>m==='pointer'?null:'pointer')}><MousePointer2 size={18}/></ClassroomIconButton>
   <ClassroomIconButton type="button" label="Spotlight (private preview)" aria-pressed={mode==='spotlight'} onClick={()=>setMode(m=>m==='spotlight'?null:'spotlight')}><Focus size={18}/></ClassroomIconButton>
   <ClassroomIconButton type="button" label="Zoom in preview" disabled={zoom>=2} onClick={()=>setZoom(z=>Math.min(2,z+.25))}><ZoomIn size={18}/></ClassroomIconButton>
   <ClassroomIconButton type="button" label="Zoom out preview" disabled={zoom<=1} onClick={()=>setZoom(z=>Math.max(1,z-.25))}><ZoomOut size={18}/></ClassroomIconButton>
   <ClassroomIconButton type="button" label="Reset private preview" onClick={()=>{setZoom(1);setMode(null);setPoint({x:50,y:50})}}><RotateCcw size={18}/></ClassroomIconButton>
  </div>
  <div className={styles.viewport} data-mode={mode??'none'}>
   <div className={styles.zoomed} style={{width:(zoom*100)+'%'}}>{children}</div>
   {mode&&<div className={styles.cueSurface} role="group" aria-label={mode==='pointer'?'Move private pointer with pointer or arrow keys':'Move private spotlight with pointer or arrow keys'} tabIndex={0} onPointerMove={move} onPointerDown={move} onKeyDown={keys}>
    {mode==='pointer'?<span className={styles.pointer} aria-hidden="true" style={{left:point.x+'%',top:point.y+'%'}}><Crosshair size={19}/></span>:<span className={styles.spotlight} aria-hidden="true" style={{background:'radial-gradient(circle 76px at '+point.x+'% '+point.y+'%, transparent 58px, #071426b5 77px)'}}/>}
   </div>}
  </div>
 </section>
}
