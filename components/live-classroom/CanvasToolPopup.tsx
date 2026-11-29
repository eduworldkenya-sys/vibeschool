'use client'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {GripVertical,Minus,PanelTop,RotateCcw,SlidersHorizontal,X} from 'lucide-react'
import {attachCanvasOverlay} from './CanvasOverlayController'
import styles from './LiveClassroom.module.css'

export function CanvasToolPopup({label,children}:{label:string;children:ReactNode}){
 const [visibility,setVisibility]=useState<'closed'|'minimized'|'open'>('closed')
 const toolsOpen=visibility==='open'
 const [toolSide,setToolSide]=useState<'left'|'right'>('right')
 const toolButton=useRef<HTMLButtonElement>(null)
 const floatingPanel=useRef<HTMLDivElement>(null)
 const overlayController=useRef<ReturnType<typeof attachCanvasOverlay>|null>(null)
 const restoreFocus=useRef(false)
 const dragHandle=useRef<HTMLButtonElement>(null)
 useEffect(()=>{
  const overlay=floatingPanel.current,handle=dragHandle.current
  const workspace=overlay?.parentElement
  if(!overlay||!handle||!workspace)return
  const controller=attachCanvasOverlay(workspace,overlay,handle)
  overlayController.current=controller
  return ()=>{overlayController.current=null;controller.dispose()}
 },[toolSide])
 useEffect(()=>{
  if(toolsOpen&&restoreFocus.current){restoreFocus.current=false;dragHandle.current?.focus({preventScroll:true})}
 },[toolsOpen])
 function hideTools(next:'closed'|'minimized'='closed'){setVisibility(next);toolButton.current?.focus({preventScroll:true})}
 function showTools(){
  restoreFocus.current=visibility==='minimized'
  setVisibility('open')
 }
 return <div ref={floatingPanel} className={styles.floatingCanvasTools} data-side={toolSide} onKeyDown={e=>{if(e.key==='Escape'&&toolsOpen){e.stopPropagation();hideTools()}}}>
   <button ref={toolButton} type="button" aria-expanded={toolsOpen} aria-label={label} title={toolsOpen?'Hide '+label:visibility==='minimized'?'Restore '+label:'Show '+label} onClick={()=>toolsOpen?hideTools():showTools()}>{toolsOpen?<X size={18}/>:<SlidersHorizontal size={18}/>}</button>
   <div className={styles.floatingToolPanel} hidden={!toolsOpen}>
    <button ref={dragHandle} type="button" aria-label={'Drag '+label+' or move with arrow keys'} title="Drag or use arrow keys" style={{touchAction:'none',cursor:'grab'}}><GripVertical size={16}/></button>
    <button type="button" onClick={()=>setToolSide(v=>v==='left'?'right':'left')} aria-label={toolSide==='right'?'Move tools to left':'Move tools to right'} title="Move tools"><PanelTop size={16}/></button>
    <button type="button" aria-label="Reset tools position" title="Reset tools position" onClick={()=>{overlayController.current?.reset();setToolSide('right')}}><RotateCcw size={16}/></button>
    <button type="button" aria-label={'Minimize '+label} title="Minimize tools" onClick={()=>hideTools('minimized')}><Minus size={16}/></button>
    {children}
   </div>
  </div>
}
