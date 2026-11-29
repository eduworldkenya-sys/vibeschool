'use client'
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react'
import {GripVertical,Minus,PanelTop,RotateCcw,SlidersHorizontal,X} from 'lucide-react'
import {attachCanvasOverlay} from './CanvasOverlayController'
import styles from './LiveClassroom.module.css'
import type {OverlayPoint} from './CanvasOverlayGeometry'

const toolStacks=new WeakMap<Document,HTMLElement[]>()
function arrangeStack(stack:HTMLElement[]){
 stack.forEach((panel,index)=>{panel.style.zIndex=String(3+index)})
}
type ToolPreference={side:'left'|'right';position:OverlayPoint|null}
function readPreference(key:string):ToolPreference{
 try{
  const saved=JSON.parse(sessionStorage.getItem(key)??'null')
  return {
   side:saved?.side==='left'?'left':'right',
   position:Number.isFinite(saved?.position?.x)&&Number.isFinite(saved?.position?.y)?saved.position:null,
  }
 }catch{return {side:'right',position:null}}
}

export function CanvasToolPopup({label,children}:{label:string;children:ReactNode}){
 const [visibility,setVisibility]=useState<'closed'|'minimized'|'open'>('closed')
 const toolsOpen=visibility==='open'
 const preferenceKey='vibeschool.canvas.tools.'+label
 const [toolSide,setToolSide]=useState<'left'|'right'>('right')
 const position=useRef<OverlayPoint|null>(null)
 useEffect(()=>{
  const saved=readPreference(preferenceKey)
  position.current=saved.position
  setToolSide(saved.side)
 },[preferenceKey])
 const savePreference=useCallback((side:ToolPreference['side'],next:OverlayPoint|null)=>{
  position.current=next
  try{sessionStorage.setItem(preferenceKey,JSON.stringify({side,position:next}))}catch{/* Position still works in memory. */}
 },[preferenceKey])
 const toolButton=useRef<HTMLButtonElement>(null)
 const floatingPanel=useRef<HTMLDivElement>(null)
 const overlayController=useRef<ReturnType<typeof attachCanvasOverlay>|null>(null)
 const restoreFocus=useRef(false)
 const dragHandle=useRef<HTMLButtonElement>(null)
 useEffect(()=>{
  const overlay=floatingPanel.current,handle=dragHandle.current
  const workspace=overlay?.parentElement
  if(!overlay||!handle||!workspace)return
  const controller=attachCanvasOverlay(workspace,overlay,handle,position.current,next=>savePreference(toolSide,next))
  overlayController.current=controller
  return ()=>{overlayController.current=null;controller.dispose()}
 },[toolSide,preferenceKey,savePreference])
 useEffect(()=>{
  if(toolsOpen&&restoreFocus.current){restoreFocus.current=false;dragHandle.current?.focus({preventScroll:true})}
 },[toolsOpen])
 useEffect(()=>{
  const panel=floatingPanel.current,trigger=toolButton.current
  if(!toolsOpen||!panel||!trigger)return
  const doc=panel.ownerDocument
  const stack=toolStacks.get(doc)??[]
  toolStacks.set(doc,stack)
  const raise=()=>{
   const index=stack.indexOf(panel)
   if(index>=0)stack.splice(index,1)
   stack.push(panel)
   arrangeStack(stack)
  }
  function dismiss(event:KeyboardEvent){
   if(event.defaultPrevented||event.key!=='Escape'||event.isComposing||stack.at(-1)!==panel)return
   const target=event.target
   if(!(target instanceof Node)||!stack.some(item=>item.contains(target)))return
   event.preventDefault()
   setVisibility('closed')
   trigger?.focus({preventScroll:true})
  }
  raise()
  panel.addEventListener('pointerdown',raise,true)
  doc.addEventListener('keydown',dismiss)
  return ()=>{
   panel.removeEventListener('pointerdown',raise,true)
   doc.removeEventListener('keydown',dismiss)
   const index=stack.indexOf(panel)
   if(index>=0)stack.splice(index,1)
   panel.style.removeProperty('z-index')
   arrangeStack(stack)
  }
 },[toolsOpen])
 function moveTools(side:ToolPreference['side']){
  savePreference(side,null)
  setToolSide(side)
 }
 function hideTools(next:'closed'|'minimized'='closed'){setVisibility(next);toolButton.current?.focus({preventScroll:true})}
 function showTools(){
  restoreFocus.current=visibility==='minimized'
  setVisibility('open')
 }
 return <div ref={floatingPanel} className={styles.floatingCanvasTools} data-side={toolSide}>
   <button ref={toolButton} type="button" aria-expanded={toolsOpen} aria-label={label} title={toolsOpen?'Hide '+label:visibility==='minimized'?'Restore '+label:'Show '+label} onClick={()=>toolsOpen?hideTools():showTools()}>{toolsOpen?<X size={18}/>:<SlidersHorizontal size={18}/>}</button>
   <div className={styles.floatingToolPanel} hidden={!toolsOpen}>
    <button ref={dragHandle} type="button" aria-label={'Drag '+label+' or move with arrow keys'} title="Drag or use arrow keys" style={{touchAction:'none',cursor:'grab'}}><GripVertical size={16}/></button>
    <button type="button" onClick={()=>moveTools(toolSide==='left'?'right':'left')} aria-label={toolSide==='right'?'Move tools to left':'Move tools to right'} title="Move tools"><PanelTop size={16}/></button>
    <button type="button" aria-label="Reset tools position" title="Reset tools position" onClick={()=>{overlayController.current?.reset();moveTools('right')}}><RotateCcw size={16}/></button>
    <button type="button" aria-label={'Minimize '+label} title="Minimize tools" onClick={()=>hideTools('minimized')}><Minus size={16}/></button>
    {children}
   </div>
  </div>
}
