'use client'
import {useEffect,useRef,useState,type ReactNode,type PointerEvent} from 'react'
export type CueMode='pointer'|'spotlight'
export type PresentationCue={promptId:string;mode:CueMode;x:number;y:number;remainingMs:number}
type Point={x:number;y:number}
type Bounds={left:number;top:number;width:number;height:number;matrix:DOMMatrix|null}
type Props={children:ReactNode;roomId:string;promptId:string;active:boolean;teacher?:boolean;mode?:CueMode|null;cue?:PresentationCue|null;command?:(action:string,id:string|null,version:number|null,payload:Record<string,unknown>)=>Promise<unknown>}
const clamp=(v:number)=>Math.round(Math.min(1000,Math.max(0,v)))
function valid(c:PresentationCue|null|undefined,promptId:string):c is PresentationCue{
 return !!c&&c.promptId===promptId&&(c.mode==='pointer'||c.mode==='spotlight')&&[c.x,c.y].every(v=>Number.isInteger(v)&&v>=0&&v<=1000)&&Number.isFinite(c.remainingMs)&&c.remainingMs>0&&c.remainingMs<=3000
}
export function LiveCueSurface({children,roomId,promptId,active,teacher=false,mode,cue,command}:Props){
 const root=useRef<HTMLDivElement>(null),bounds=useRef<Bounds|null>(null)
 const [geometry,setGeometry]=useState<Bounds|null>(null),[point,setPoint]=useState<Point|null>(null),[remote,setRemote]=useState<PresentationCue|null>(null),[failed,setFailed]=useState(false)
 const pending=useRef<{mode:CueMode|'none';x:number;y:number}|null>(null),inFlight=useRef<Promise<unknown>|null>(null),lastSent=useRef(false)
 const pointRef=useRef<Point|null>(null)
 // Only the active program surface is measured. Draft content is never published.
 useEffect(()=>{
  if(!active||(!teacher&&!remote)||teacher&&!mode){bounds.current=null;setGeometry(null);return}
  let frame=0
  function measure(){
   const el=root.current
   const target=el?.querySelector<HTMLElement|SVGSVGElement>('[data-layout][data-mini="false"],svg[aria-label="Editable drawing board"],svg[aria-label^="Shared board page"]')
   if(el&&target){
    const r=target.getBoundingClientRect(),outer=el.getBoundingClientRect()
    const matrix=target instanceof SVGSVGElement?target.getScreenCTM():null
    const next={left:r.left-outer.left+el.scrollLeft,top:r.top-outer.top+el.scrollTop,width:r.width,height:r.height,matrix}
    const prev=bounds.current
    if(!prev||prev.left!==next.left||prev.top!==next.top||prev.width!==next.width||prev.height!==next.height||prev.matrix?.toString()!==next.matrix?.toString()){bounds.current=next;setGeometry(next)}
   }else if(bounds.current){bounds.current=null;setGeometry(null)}
   frame=requestAnimationFrame(measure)
  }
  measure();return()=>cancelAnimationFrame(frame)
 },[active,teacher,mode,!!remote])
 useEffect(()=>{
  if(!active||teacher||!valid(cue,promptId)){setRemote(null);return}
  setRemote(cue)
  const timer=window.setTimeout(()=>setRemote(null),cue.remainingMs)
  return()=>window.clearTimeout(timer)
 },[cue,promptId,active,teacher])
 useEffect(()=>{
  if(!teacher||!command)return
  let alive=true
  const send=()=>{
   if(inFlight.current||!pending.current)return
   const payload=pending.current;pending.current=null
   lastSent.current=payload.mode!=='none'
   const request=command('presentation_cue',roomId,null,{promptId,...payload})
   inFlight.current=request
   void request.then(()=>{if(alive)setFailed(false)},()=>{if(alive)setFailed(true)}).finally(()=>{if(inFlight.current===request)inFlight.current=null})
  }
  const timer=window.setInterval(send,350)
  return()=>{alive=false;clearInterval(timer);pending.current=null;if(lastSent.current){const clear=()=>command('presentation_cue',roomId,null,{promptId,mode:'none',x:0,y:0}).catch(()=>{});void Promise.resolve(inFlight.current).catch(()=>{}).then(clear)}}
 },[roomId,promptId,teacher,command])
 useEffect(()=>{
  pointRef.current=null;setPoint(null)
  if(teacher&&lastSent.current)pending.current={mode:'none',x:0,y:0}
  else pending.current=null
 },[mode,active,teacher])
 // Refresh a stationary pointer only while it is over the public surface.
 useEffect(()=>{
  if(!active||!teacher||!mode)return
  const timer=window.setInterval(()=>{if(pointRef.current)pending.current={mode,...pointRef.current}},1000)
  return()=>clearInterval(timer)
 },[active,teacher,mode])
 function move(e:PointerEvent<HTMLDivElement>){
  if(!mode||!active||!bounds.current)return
  const b=bounds.current,r=e.currentTarget.getBoundingClientRect()
  let next:Point
  if(b.matrix){
   const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(b.matrix.inverse())
   next={x:clamp(p.x/320*1000),y:clamp(p.y/220*1000)}
  }else next={x:clamp((e.clientX-r.left)/r.width*1000),y:clamp((e.clientY-r.top)/r.height*1000)}
  pointRef.current=next;setPoint(next);pending.current={mode,...next}
 }
 function leave(){pointRef.current=null;setPoint(null);if(lastSent.current)pending.current={mode:'none',x:0,y:0};else pending.current=null}
 if(!active&&!teacher)return <>{children}</>
 const visible=active?(teacher&&mode&&point?{mode,...point}:!teacher?remote:null):null
 const g=geometry
 let x=visible&&g?visible.x/1000*g.width:0,y=visible&&g?visible.y/1000*g.height:0
 if(visible&&g?.matrix&&root.current){
  const p=new DOMPoint(visible.x/1000*320,visible.y/1000*220).matrixTransform(g.matrix)
  const r=root.current.getBoundingClientRect()
  x=p.x-r.left+root.current.scrollLeft-g.left;y=p.y-r.top+root.current.scrollTop-g.top
 }
 const onSurface=!!g&&x>=0&&y>=0&&x<=g.width&&y<=g.height
 return <div ref={root} style={{position:'relative',display:'flex',flexDirection:'column',flex:'1 1 auto',minWidth:0,minHeight:0,maxWidth:'100%'}}>
  {children}
  {g&&active&&(teacher&&mode||visible)&&<div data-live-cue-surface={teacher?'host':'viber'} onPointerMove={teacher?move:undefined} onPointerDown={teacher?move:undefined} onPointerLeave={teacher?leave:undefined} onPointerCancel={teacher?leave:undefined} onPointerUp={teacher?e=>{if(e.pointerType!=='mouse')leave()}:undefined}
   style={{position:'absolute',left:g.left,top:g.top,width:g.width,height:g.height,overflow:'hidden',zIndex:8,pointerEvents:teacher&&mode?'auto':'none',touchAction:teacher&&mode?'none':undefined,cursor:teacher&&mode?'crosshair':undefined}}>
   {visible&&onSurface&&<div aria-hidden="true" data-live-cue={visible.mode} style={{position:'absolute',left:x,top:y,pointerEvents:'none',transform:'translate(-50%,-50%)',width:visible.mode==='pointer'?14:Math.min(g.width,g.height)*.28,height:visible.mode==='pointer'?14:Math.min(g.width,g.height)*.28,borderRadius:'50%',background:visible.mode==='pointer'?'#ef4444':'transparent',boxShadow:visible.mode==='pointer'?'0 0 0 3px #ffffffb0,0 0 16px #ef4444':'0 0 0 200vmax #0008'}}/>}
  </div>}
  {teacher&&active&&mode&&failed&&<span role="status" style={{position:'absolute',bottom:4,left:4,zIndex:9,background:'white',padding:4,fontSize:12}}>Cue sync unavailable</span>}
 </div>
}
