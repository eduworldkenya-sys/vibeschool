'use client'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {GripVertical,PanelTop,SlidersHorizontal,X} from 'lucide-react'
import {attachCanvasOverlay} from './CanvasOverlayController'
import styles from './LiveClassroom.module.css'

export function CanvasToolPopup({label,children}:{label:string;children:ReactNode}){
 const [toolsOpen,setToolsOpen]=useState(false)
 const [toolSide,setToolSide]=useState<'left'|'right'>('right')
 const toolButton=useRef<HTMLButtonElement>(null)
 const floatingPanel=useRef<HTMLDivElement>(null)
 const dragHandle=useRef<HTMLButtonElement>(null)
 useEffect(()=>{
  const overlay=floatingPanel.current,handle=dragHandle.current
  const workspace=overlay?.offsetParent
  if(!overlay||!handle||!(workspace instanceof HTMLElement))return
  const controller=attachCanvasOverlay(workspace,overlay,handle)
  return ()=>controller.dispose()
 },[toolSide])
 function hideTools(){setToolsOpen(false);toolButton.current?.focus()}
 return <div ref={floatingPanel} className={styles.floatingCanvasTools} data-side={toolSide} onKeyDown={e=>{if(e.key==='Escape'&&toolsOpen){e.stopPropagation();hideTools()}}}>
   <button ref={toolButton} type="button" aria-expanded={toolsOpen} aria-label={label} title={toolsOpen?'Hide '+label:'Show '+label} onClick={()=>setToolsOpen(v=>!v)}>{toolsOpen?<X size={18}/>:<SlidersHorizontal size={18}/>}</button>
   <div className={styles.floatingToolPanel} hidden={!toolsOpen}>
    <button ref={dragHandle} type="button" aria-label={'Drag '+label+' or move with arrow keys'} title="Drag or use arrow keys" style={{touchAction:'none',cursor:'grab'}}><GripVertical size={16}/></button>
    <button type="button" onClick={()=>setToolSide(v=>v==='left'?'right':'left')} aria-label={toolSide==='right'?'Move tools to left':'Move tools to right'} title="Move tools"><PanelTop size={16}/></button>
    {children}
   </div>
  </div>
}
