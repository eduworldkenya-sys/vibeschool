'use client'
import {useEffect,useRef,useState} from 'react'
import {VibeCanvasSlide} from '@/components/live-classroom/VibeCanvasSlide'
import {decodeBoard,encodeBoard,composeVisualSlide,emptyBoard} from '@/components/live-classroom/LiveBoardProtocol'
import {encodeSlide,validSlide,decodeAssessment,visualSlideBody,visualSlidePayload,type LiveSlide} from '@/components/live-classroom/LiveSlideProtocol'
import type {CanvasCategory} from '@/components/live-classroom/VibeCanvasDock'

type Draft={key:string;kind:'slide'|'board';slide:LiveSlide;number:number;total:number;disabled:boolean}
type Snapshot={kind:'slide';body:string;ownerBoard?:string}|{kind:'board';body:string}
type Request={category:CanvasCategory;serial:number}
const categories:CanvasCategory[]=['select','draw','text','shapes','instruments','media']
function normalize(value:Draft):Draft{
 if(!value||typeof value.key!=='string'||(value.kind!=='slide'&&value.kind!=='board')||!Number.isInteger(value.number)||!Number.isInteger(value.total)||value.number<1||value.number>value.total||value.total>30||!validSlide(value.slide))throw Error('Invalid Canvas draft.')
 const {title,body,theme,layout,font}=value.slide
 const visual=visualSlidePayload(body)
 const legacy=():Draft=>({key:value.key,kind:value.kind,number:value.number,total:value.total,disabled:value.disabled===true,slide:{title,body,theme,layout,font,diagram:value.slide.diagram}})
 if(value.kind==='slide'&&visual===null&&(decodeAssessment(body)||value.slide.diagram&&value.slide.diagram!=='none'))return legacy()
 const canonical=visual===null?(value.kind==='board'&&!body?visualSlideBody(encodeBoard(emptyBoard())):composeVisualSlide(body,undefined,()=>crypto.randomUUID())):body
 if(value.kind==='slide'&&visual===null&&canonical===null&&!/^VSLIDE[A-Z0-9]*:/.test(body))return legacy()
 const doc=canonical&&decodeBoard(visualSlidePayload(canonical)||'')
 if(!canonical||!doc||doc.objects.some(o=>o.image))throw Error('This content cannot be transferred to the creator canvas without losing content or private image protection.')
 const slide:LiveSlide={title,body:visualSlideBody(encodeBoard({...doc,page:1,total:1})),theme,layout,font}
 return {key:value.key,kind:value.kind,number:value.number,total:value.total,disabled:value.disabled===true,slide}
}
function project(value:Draft):Snapshot{
 if(value.kind==='slide'&&visualSlidePayload(value.slide.body)===null){
  const body=encodeSlide(value.slide,value.number,value.total)
  if(!body)throw Error('Slide is empty or too large to present.')
  return {kind:'slide',body}
 }
 const doc=decodeBoard(visualSlidePayload(value.slide.body)||'')
 if(!doc||doc.objects.some(o=>o.image))throw Error('Private classroom images cannot be presented here.')
 const board=encodeBoard({...doc,page:value.kind==='board'?value.number:1,total:value.kind==='board'?value.total:1})
 if(!board)throw Error('Canvas is too large to present.')
 if(value.kind==='board')return {kind:'board',body:board}
 const body=encodeSlide({...value.slide,body:visualSlideBody(board)},value.number,value.total)
 if(!body)throw Error('Slide is empty or too large to present.')
 return {kind:'slide',body,ownerBoard:board}
}
export default function CreatorCanvasSurface({ownerId}:{ownerId:string}){
 const [draft,setDraft]=useState<Draft|null>(null)
 const ref=useRef<Draft|null>(null)
 const [tool,setTool]=useState<Request>()
 const serial=useRef(0)
 const update=(value:Draft)=>{ref.current=value;setDraft(value)}
 useEffect(()=>{
  if(window.parent===window)return
  const target=window as Window & {__v3CanvasEditor?:unknown}
  const notify=(type:string)=>window.parent.postMessage({type,ownerId},location.origin)
  const api={ownerId,load(value:Draft){const next=normalize(value);update(next);return structuredClone(next)},read(){return ref.current?structuredClone(ref.current):null},snapshot(){if(!ref.current)throw Error('Canvas is not ready.');return project(ref.current)},tool(category:CanvasCategory){if(!categories.includes(category))return;setTool({category,serial:++serial.current})}}
  target.__v3CanvasEditor=api
  notify('v3-canvas-ready')
  return()=>{delete target.__v3CanvasEditor}
 },[ownerId])
 function change(patch:Partial<LiveSlide>){
  const current=ref.current
  if(!current||current.disabled)return
  const next=normalize({...current,slide:{...current.slide,...patch}})
  update(next)
  window.parent.postMessage({type:'v3-canvas-changed',ownerId},location.origin)
 }
 if(!draft)return <main aria-label="Canonical creator canvas" style={{padding:12}}>Loading canvas…</main>
 return <main aria-label="Canonical creator canvas" className={draft.kind==='board'?'v3-creator-board':undefined} style={{width:'100%',height:'100dvh',display:'flex',flexDirection:'column',overflow:'hidden',background:'#fff'}}>
  <style>{'body{margin:0}.v3-creator-board input[aria-label="Slide title"]{display:none}'}</style>
  <VibeCanvasSlide key={draft.key} slide={draft.slide} number={draft.number} total={draft.total} disabled={draft.disabled} onChange={change} studioMode contentKind={draft.kind} layoutControls studioToolRequest={tool}/>
 </main>
}
