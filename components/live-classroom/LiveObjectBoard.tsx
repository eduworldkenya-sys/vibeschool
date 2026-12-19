'use client'
import {ArrowUpRight, Combine, Bold, Circle, Eraser, Hand, Highlighter, Italic, Minus, MousePointer2, Pen, Redo2, Shapes, Square, Triangle, Type, Underline, Undo2} from 'lucide-react'
import {supabase} from '@/lib/supabase'
import {createPortal} from 'react-dom'
import {useEffect,useImperativeHandle,useLayoutEffect,useRef,useState,type Ref,type ClipboardEvent,type PointerEvent,type ReactNode} from 'react'
import {TeachingDiagram} from './LiveTeachingDiagram'
import {diagramLabel,defaultDemo,DEMO_RANGES,type DemoKind,type SlideDemo} from './LiveSlideProtocol'
import {DemoDrawing,DemoControls} from './LiveAdjustableDiagram'
import {TeachingModelOptions} from './TeachingModelPicker'
import {BOARD_COLORS,BOARD_DIAGRAMS,BOARD_LIMIT,BOARD_TEXT_ALIGNMENTS,BOARD_TEXT_FONTS,BOARD_TEXT_LISTS,type BoardTextStyle,type BoardTextRun,boardTextEmphasis,boardTextMarks,boardTextRuns,boardFromLegacy,encodeBoard,decodeBoard,emptyBoard,nextBoardDemoPosition,type BoardDocument,type BoardObject,type BoardKind,type BoardColor} from './LiveBoardProtocol'
import {LiveFilePresentation} from './LiveFilePresentation'
import {StudioFilePreview,uploadStudioFile} from './LiveStudioFiles'
import {CanvasToolPopup} from './CanvasToolPopup'
import {LiveClassFiles} from './LiveClassFiles'
import {VibeCanvasDock,type CanvasCategory} from './VibeCanvasDock'
import labStyles from './VibeCanvasDock.module.css'
import styles from './LiveClassroom.module.css'

type TextPart={text:string;mark:number}
type TextMeasure=(text:string,mark:number,size:number,font:string)=>number
const textInset=2
let textMeasureContext:CanvasRenderingContext2D|null|undefined
function browserTextMeasure():TextMeasure|undefined{
 if(typeof document==='undefined')return undefined
 if(textMeasureContext===undefined)textMeasureContext=document.createElement('canvas').getContext('2d')
 const ctx=textMeasureContext
 if(!ctx)return undefined
 return (text,mark,size,font)=>{
  ctx.font=(mark&2?'italic':'normal')+' '+(mark&1?'bold':'normal')+' '+size+'px '+font
  const m=ctx.measureText(text)
  return Math.max(m.width,(m.actualBoundingBoxLeft||0)+(m.actualBoundingBoxRight||0))
 }
}
function mergeTextParts(parts:TextPart[]):TextPart[]{
 const merged:TextPart[]=[]
 for(const part of parts){
  const last=merged.at(-1)
  if(last&&last.mark===part.mark)last.text+=part.text
  else merged.push({...part})
 }
 return merged
}
function layoutStyledBoardText(o:BoardObject,measure?:TextMeasure){
 const style=o.textStyle??{},size=style.size??Math.max(11,Math.min(32,o.h))
 const font=style.font??'sans-serif',base=boardTextEmphasis(style)
 const marks=boardTextMarks(o.text??'',style,o.textRuns)
 const limit=Math.max(1,o.w-2*textInset),lines:TextPart[][]=[]
 const width=(parts:TextPart[])=>measure?mergeTextParts(parts).reduce((n,p)=>n+measure(p.text,p.mark,size,font),0):0
 let offset=0
 for(const [index,raw] of (o.text??'').split('\n').entries()){
  const paragraph=raw.replace(/\r$/,'')
  const prefix=style.list==='bullet'?'• ':style.list==='number'?(index+1)+'. ':''
  let line:TextPart[]=prefix?[{text:prefix,mark:base}]:[]
  let content=false,position=offset
  const flush=()=>{lines.push(mergeTextParts(line));line=[];content=false}
  for(const token of paragraph.split(/(\s+)/).filter(Boolean)){
   const parts=Array.from(token,(text,i)=>({text,mark:marks[position+i]??base}))
   position+=parts.length
   if(width([...line,...parts])<=limit){line.push(...parts);content=true;continue}
   // Prefer word boundaries; split overlong words without splitting graphemes.
   if(content&&!/^\s+$/.test(token)&&width(parts)<=limit)flush()
   if(width([...line,...parts])<=limit){line.push(...parts);content=true;continue}
   const clusters=typeof Intl.Segmenter==='function'
    ?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(token),part=>part.segment)
    :Array.from(token)
   let start=0
   for(const cluster of clusters){
    const end=start+Array.from(cluster).length,piece=parts.slice(start,end)
    if(line.length&&width([...line,...piece])>limit)flush()
    line.push(...piece);content=true;start=end
   }
  }
  flush()
  // Style offsets remain code points of the raw text, including CRLF.
  offset+=Array.from(raw).length+1
 }
 return {lines,size,font,width:Math.max(0,...lines.map(width)),height:Math.ceil(2*textInset+lines.length*size*1.25)}
}
function fitStyledBoardText(o:BoardObject,newObject=false){
 const layout=layoutStyledBoardText(o,browserTextMeasure())
 const h=Math.min(440,Math.max(o.h,layout.height))
 const y=newObject&&h<=220?Math.min(o.y,220-h):o.y
 return {...o,h,y,...(h!==o.h&&o.textStyle?.size===undefined?{textStyle:{...o.textStyle,size:layout.size}}:{})}
}
function styledBoardTextNeedsRoom(o:BoardObject){
 const layout=layoutStyledBoardText(o,browserTextMeasure())
 return layout.width>Math.max(1,o.w-2*textInset)+.01||layout.height>o.h||
  (o.angle===0&&o.x>=0&&o.x<320&&o.y>=0&&o.y<220&&(o.x+o.w>320||o.y+o.h>220))
}
function StyledBoardText({object:o}:{object:BoardObject}){
 // Keep server/hydration markup identical, then measure before the first client paint.
 // Never expose the provisional hard-line layout as visible committed text.
 const [ready,setReady]=useState(false)
 useLayoutEffect(()=>setReady(true),[])
 const style=o.textStyle??{},layout=layoutStyledBoardText(o,ready?browserTextMeasure():undefined)
 const {size,font,lines}=layout,marks=!!o.textRuns
 const anchor=style.align==='center'?'middle':style.align==='right'?'end':'start'
 const x=anchor==='middle'?o.w/2:anchor==='end'?Math.max(0,o.w-textInset):textInset
 // Keep the rendered clip, hitbox, selection and rotation pivot on the same canonical geometry.
 return <svg width={o.w} height={o.h} overflow="hidden" visibility={ready?undefined:'hidden'} data-board-text-measured={ready}>
  <text x={x} y={size+textInset} fill={o.color} fontSize={size} fontFamily={font} textAnchor={anchor}
   fontWeight={style.bold?'bold':undefined} fontStyle={style.italic?'italic':undefined}
   textDecoration={!marks&&style.underline?'underline':undefined} xmlSpace="preserve">
   {lines.map((line,index)=><tspan key={index} data-board-text-line="" x={x} y={size+textInset+index*size*1.25}>
    {marks?line.map((part,i)=><tspan key={i} fontWeight={part.mark&1?'bold':'normal'} fontStyle={part.mark&2?'italic':'normal'} textDecoration={part.mark&4?'underline':'none'}>{part.text}</tspan>):line.map(part=>part.text).join('')}
   </tspan>)}
  </text>
 </svg>
}

function objectContent(o:BoardObject,roomId:string|undefined,ownerPreview:boolean,thumbnail:boolean,onDemoCommit?: (demo:SlideDemo)=>void){
 if(o.preparedImage)return <foreignObject width={o.w} height={o.h}>
  {ownerPreview&&!thumbnail?<StudioFilePreview reference={o.preparedImage} title="Prepared photo" fit={o.preparedImage.fit}/>:<span>Photo</span>}
 </foreignObject>
 if(o.image){
  const canOpen=!thumbnail&&(ownerPreview||roomId===o.image.roomId)
  return <foreignObject width={o.w} height={o.h}>
   {canOpen?<LiveFilePresentation key={o.image.roomId+":"+o.image.fileId} roomId={o.image.roomId} fileId={o.image.fileId} photoFit={o.image.fit} ownerPreview={ownerPreview}/>:<span>Photo</span>}
  </foreignObject>
 }
 const common={stroke:o.color,strokeWidth:o.stroke,fill:'none',strokeLinecap:'round' as const,strokeLinejoin:'round' as const}
 const pts=(o.points??[]).reduce<string[]>((a,n,i,arr)=>i%2===0?[...a,`${Math.round(n*o.w/1000)},${Math.round(arr[i+1]*o.h/1000)}`]:a,[])
 if(o.kind==='pen'||o.kind==='highlighter'||o.kind==='line'||o.kind==='arrow'){
  const tip=pts.at(-1)?.split(',').map(Number),prev=pts.at(-2)?.split(',').map(Number)
  const angle=tip&&prev?Math.atan2(tip[1]-prev[1],tip[0]-prev[0]):0
  return <g opacity={o.kind==='highlighter'?.32:1}>{pts.length===1?<circle cx={pts[0].split(',')[0]} cy={pts[0].split(',')[1]} r={o.stroke/2} fill={o.color}/>:<polyline points={pts.join(' ')} {...common}/>}
   {o.kind==='arrow'&&tip&&prev&&<path d={`M${tip[0]-12*Math.cos(angle-.5)} ${tip[1]-12*Math.sin(angle-.5)}L${tip[0]} ${tip[1]}L${tip[0]-12*Math.cos(angle+.5)} ${tip[1]-12*Math.sin(angle+.5)}`} {...common}/>}</g>
 }
 if(o.kind==='rectangle')return <rect width={o.w} height={o.h} {...common}/>
 if(o.kind==='ellipse')return <ellipse cx={o.w/2} cy={o.h/2} rx={o.w/2} ry={o.h/2} {...common}/>
 if(o.kind==='triangle')return <path d={`M${o.w/2} 0L${o.w} ${o.h}H0Z`} {...common}/>
  if(o.kind==='text'&&(o.textStyle||o.textRuns))return <StyledBoardText object={o}/>
 if(o.kind==='text')return <text x="0" y={Math.max(11,Math.min(32,o.h))} fontSize={Math.max(11,Math.min(32,o.h))} fill={o.color} textLength={o.text&&o.text.length>4?o.w:undefined} lengthAdjust="spacingAndGlyphs">{o.text}</text>
 if(o.kind==='diagram'&&o.demo)return <svg x="0" y="0" width={o.w} height={o.h} viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet"><DemoDrawing demo={o.demo} onCommit={onDemoCommit}/></svg>
 if(o.kind==='diagram'&&o.diagram)return <svg x="0" y="0" width={o.w} height={o.h} viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet"><TeachingDiagram diagram={o.diagram} embedded/></svg>
 return null
}
function marksAfterTextChange(before:string,after:string,marks:number[],base:number):number[]{
 if(before===after)return marks
 const from=Array.from(before),to=Array.from(after)
 let start=0,tail=0
 while(start<from.length&&start<to.length&&from[start]===to[start])start++
 while(tail<from.length-start&&tail<to.length-start&&from[from.length-tail-1]===to[to.length-tail-1])tail++
 return [...marks.slice(0,start),...to.slice(start,to.length-tail).map(()=>base),...marks.slice(from.length-tail)]
}
function InlineBoardText({object,onFinish,emphasisControl}:{object:BoardObject;emphasisControl:Ref<(bit:number)=>void>;onFinish:(original:BoardObject,text?:string,runs?:BoardTextRun[])=>void}){
 const field=useRef<HTMLTextAreaElement>(null)
 const finished=useRef(false)
 const original=useRef(object)
 const base=boardTextEmphasis(original.current.textStyle)
 const markedText=useRef(original.current.text??'')
 const marks=useRef(boardTextMarks(markedText.current,original.current.textStyle,original.current.textRuns))
 function reconcile(text:string){
  marks.current=marksAfterTextChange(markedText.current,text,marks.current,base)
  markedText.current=text
 }
 const composing=useRef(false)
 const blurredDuringComposition=useRef(false)
 useEffect(()=>{field.current?.focus({preventScroll:true})},[])
 function finish(text?:string){
  if(finished.current)return
  finished.current=true
  if(text!==undefined)reconcile(text)
  onFinish(original.current,text,boardTextRuns(marks.current,base))
 }
 function applyEmphasis(bit:number){
  const input=field.current
  if(!input||composing.current||input.selectionStart===input.selectionEnd)return
  reconcile(input.value)
  const start=Array.from(input.value.slice(0,input.selectionStart)).length
  const end=Array.from(input.value.slice(0,input.selectionEnd)).length
  const remove=marks.current.slice(start,end).every(mark=>(mark&bit)!==0)
  for(let i=start;i<end;i++)marks.current[i]=remove?marks.current[i]&~bit:marks.current[i]|bit
 }
 useImperativeHandle(emphasisControl,()=>applyEmphasis)
 const style=object.textStyle
 return <foreignObject width={Math.max(70,object.w)} height={Math.max(34,object.h)}>
  <textarea ref={field} aria-label="Edit text on canvas" aria-keyshortcuts="Control+B Control+I Control+U Meta+B Meta+I Meta+U" title="Select text, then use Ctrl or Command with B, I, or U" className={styles.inlineBoardText}
   defaultValue={object.text??''} maxLength={180} spellCheck={false}
   style={{color:object.color,fontFamily:style||object.textRuns?style?.font??'sans-serif':undefined,overflowWrap:'anywhere',whiteSpace:'pre-wrap',fontSize:style?.size??Math.max(11,Math.min(32,object.h)),
    fontWeight:style?.bold?'bold':undefined,fontStyle:style?.italic?'italic':undefined,
    textDecoration:style?.underline?'underline':undefined,textAlign:style?.align}}
   onPointerDown={event=>event.stopPropagation()}
   onDoubleClick={event=>event.stopPropagation()}
   onChange={event=>{if(!composing.current)reconcile(event.currentTarget.value)}}
   onCompositionStart={()=>{composing.current=true}}
   onCompositionEnd={event=>{
    composing.current=false
    reconcile(event.currentTarget.value)
    if(blurredDuringComposition.current)finish(event.currentTarget.value)
   }}
   onFocus={()=>{blurredDuringComposition.current=false}}
   onBlur={event=>{
    if(composing.current){blurredDuringComposition.current=true;return}
    finish(event.currentTarget.value)
   }}
   onKeyDown={event=>{
    event.stopPropagation()
    if(composing.current||event.nativeEvent.isComposing)return
    if(event.key==='Escape'){event.preventDefault();finish()}
    if(!event.ctrlKey&&!event.metaKey)return
    const input=event.currentTarget
    if(event.key==='Enter'){event.preventDefault();finish(input.value);return}
    const key=event.key.toLowerCase()
    const bit=key==='b'?1:key==='i'?2:key==='u'?4:0
    if(!bit||input.selectionStart===input.selectionEnd||event.altKey)return
    event.preventDefault()
    applyEmphasis(bit)
   }}/>
 </foreignObject>
}
function DrawObjects({doc,selected,selection,resizable=false,roomId,ownerPreview=false,thumbnail=false,onDemoCommit,textEditor}:{doc:BoardDocument;selected?:string|null;selection?:ReadonlySet<string>;resizable?:boolean;roomId?:string;ownerPreview?:boolean;thumbnail?:boolean;onDemoCommit?:(demo:SlideDemo)=>void;textEditor?:{id:string;content:ReactNode}}){
 return <><rect width="100%" height="100%" fill="#fff"/>
 {doc.background!=='plain'&&Array.from({length:34},(_,i)=><g key={i} stroke="#d5e3ed" strokeWidth=".6"><path d={`M-320 ${i*20-220}H640`}/>{doc.background==='grid'&&<path d={`M${i*20-320} -220V440`}/>}</g>)}
 {doc.objects.map(o=><g key={o.id} data-object={o.id} transform={`translate(${o.x} ${o.y}) rotate(${o.angle} ${o.w/2} ${o.h/2})`}>
  <rect width={o.w} height={o.h} fill="transparent" stroke="none"/>{textEditor?.id===o.id?textEditor.content:objectContent(o,roomId,ownerPreview,thumbnail,selected===o.id&&!o.locked&&(o.demo?.kind==='ruler'||o.demo?.kind==='protractor')?onDemoCommit:undefined)}
  {selection?.has(o.id)&&<rect data-selection-outline="" x="-3" y="-3" width={o.w+6} height={o.h+6} stroke="#077e72" strokeDasharray="4 3" strokeWidth="1.5" fill="none" pointerEvents="none"/>}
  {resizable&&selected===o.id&&!o.locked&&textEditor?.id!==o.id&&<>
   <path d={`M${o.w/2} -3V-18`} stroke="#077e72" pointerEvents="none" data-rotation-control=""/>
   <circle data-rotation-control="" data-rotate-handle="" cx={o.w/2} cy="-22" r="6" fill="white" stroke="#077e72" strokeWidth="1.5" className={styles.boardRotateHandle}/>
   <rect
   data-resize-handle="" x={o.w-8} y={o.h-8} width="16" height="16" rx="2"
   fill="white" stroke="#077e72" strokeWidth="1.5" className={styles.boardResizeHandle}
   />
  </>}
 </g>)}</>
}
export function SharedObjectBoard({value,animate=false,roomId,ownerPreview=false,thumbnail=false}:{value:string;animate?:boolean;roomId?:string;ownerPreview?:boolean;thumbnail?:boolean}){
 const doc=decodeBoard(value);if(!doc)return null
 return <svg className={styles.board} data-reveal-motion={animate?'true':undefined} viewBox="0 0 320 220" role="img" aria-label={`Shared board page ${doc.page} of ${doc.total}`}><DrawObjects doc={doc} roomId={roomId} ownerPreview={ownerPreview} thumbnail={thumbnail}/></svg>
}
type Tool=BoardKind|'select'|'erase'|'pan'
type Point={x:number;y:number}
type Pinch={ids:[number,number];distance:number;zoom:number;cameraCenter:Point;anchor:Point;screenToWorld:DOMMatrix}
const midpoint=(a:Point,b:Point)=>new DOMPoint((a.x+b.x)/2,(a.y+b.y)/2)
let roomPhotoCopy:{token:string;roomId:string;expires:number;objects:BoardObject[]}|undefined
const privatePhotoClipboardType='application/x-vibeschool-canvas-local'
const canvasClipboardType='application/x-vibeschool-canvas'
const primaryTools = [
 ['select', 'Select', MousePointer2], ['pan', 'Hand', Hand], ['pen', 'Pen', Pen],
 ['highlighter', 'Highlighter', Highlighter], ['erase', 'Eraser', Eraser],
] as const
const shapeTools = [
 ['line', 'Line', Minus], ['rectangle', 'Rectangle', Square], ['triangle', 'Triangle', Triangle],
 ['ellipse', 'Ellipse', Circle], ['arrow', 'Arrow', ArrowUpRight],
] as const
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(n)))
function moveObjects(doc:BoardDocument,objects:BoardObject[],dx:number,dy:number):BoardDocument{
 const moving=new Set(objects.map(object=>object.id))
 const x=clamp(dx,Math.max(...objects.map(object=>-320-object.x)),Math.min(...objects.map(object=>640-object.x)))
 const y=clamp(dy,Math.max(...objects.map(object=>-220-object.y)),Math.min(...objects.map(object=>440-object.y)))
 return {...doc,objects:doc.objects.map(object=>moving.has(object.id)?{...object,x:object.x+x,y:object.y+y}:object)}
}
const box=(points:Point[])=>{const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y)),w=Math.max(1,...points.map(p=>p.x-x)),h=Math.max(1,...points.map(p=>p.y-y));return {x,y,w,h,points:points.flatMap(p=>[clamp((p.x-x)*1000/w,0,1000),clamp((p.y-y)*1000/h,0,1000)])}}
// A gesture is transient until the complete, compatible board document validates.
const MAX_CAPTURED_STROKE_POINTS=16384
const STROKE_TOLERANCE_SQUARED=.5625
type FreehandStroke={object:BoardObject;points:Point[];path:string;overflow:boolean}
function appendStrokePoint(stroke:FreehandStroke,point:Point){
 const last=stroke.points.at(-1)
 if(stroke.overflow||last&&last.x===point.x&&last.y===point.y)return
 if(stroke.points.length>=MAX_CAPTURED_STROKE_POINTS){stroke.overflow=true;return}
 stroke.points.push(point)
 stroke.path+=`L${point.x} ${point.y}`
}
// Bounded-error simplification retains both endpoints and significant corners.
// Abort rather than silently replacing a detailed stroke with a truncated prefix.
function simplifyStroke(points:Point[]):Point[]|null{
 if(points.length<=2)return points
 const keep=new Uint8Array(points.length),stack:[number,number][]=[[0,points.length-1]]
 keep[0]=keep[points.length-1]=1
 let count=2
 // Even the shortest coordinate pair takes at least four encoded characters.
 const budget=Math.floor(BOARD_LIMIT/4)
 while(stack.length){
  const [start,end]=stack.pop()!,a=points[start],b=points[end]
  const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy
  let farthest=-1,max=STROKE_TOLERANCE_SQUARED
  for(let i=start+1;i<end;i++){
   const p=points[i],t=length?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/length)):0
   const ex=p.x-a.x-t*dx,ey=p.y-a.y-t*dy,d=ex*ex+ey*ey
   if(d>max){max=d;farthest=i}
  }
  if(farthest<0)continue
  if(++count>budget)return null
  keep[farthest]=1
  stack.push([start,farthest],[farthest,end])
 }
 return points.filter((_,i)=>keep[i])
}
function completedStroke(stroke:FreehandStroke,source:BoardDocument):BoardDocument|null{
 if(stroke.overflow||!stroke.points.length||source.objects.length>=40)return null
 const points=simplifyStroke(stroke.points)
 if(!points)return null
 const chunks:Point[][]=[]
 let chunk:Point[]=[points[0]],minX=points[0].x,maxX=minX,minY=points[0].y,maxY=minY
 for(const p of points.slice(1)){
  if(chunk.length>=240||Math.max(maxX,p.x)-Math.min(minX,p.x)>640||Math.max(maxY,p.y)-Math.min(minY,p.y)>440){
   if(chunk.length<2)return null
   chunks.push(chunk)
   const last=chunk.at(-1)!
   chunk=[last];minX=maxX=last.x;minY=maxY=last.y
  }
  if(Math.max(maxX,p.x)-Math.min(minX,p.x)>640||Math.max(maxY,p.y)-Math.min(minY,p.y)>440)return null
  chunk.push(p);minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y)
 }
 chunks.push(chunk)
 if(chunks.length+source.objects.length>40)return null
 const objects=chunks.map((part,i)=>({...stroke.object,...box(part),id:i===0?stroke.object.id:crypto.randomUUID().replaceAll('-',''),groupId:chunks.length>1?stroke.object.id:undefined}))
 return {...source,objects:[...source.objects,...objects]}
}
function BoardTextEditor({value,disabled,multiline,onChange}:{value:string;disabled:boolean;multiline:boolean;onChange:(value:string)=>void}){
 const [draft,setDraft]=useState<string|null>(null)
 const composing=useRef(false)
 function update(text:string){
  if(disabled)return
  setDraft(text)
  if(text.trim())onChange(text)
 }
 const Input=multiline?'textarea':'input'
 return <label className={styles.boardTextEditor}>Edit selected text
  <Input aria-label="Edit selected text" value={draft??value} maxLength={180} disabled={disabled}
   onChange={event=>{
    const text=event.target.value
    if(composing.current)setDraft(text)
    else update(text)
   }}
   onCompositionStart={()=>{composing.current=true}}
   onCompositionEnd={event=>{composing.current=false;update(event.currentTarget.value)}}
   onBlur={()=>setDraft(null)}
   onKeyDown={event=>{if(!multiline&&event.key==='Enter'&&!composing.current&&!event.nativeEvent.isComposing){event.preventDefault();event.currentTarget.blur()}}}
  />
 </label>
}
const textEmphasis=[['bold','Bold',Bold],['italic','Italic',Italic],['underline','Underline',Underline]] as const
function TextFormatting({object,disabled,onChange,onRangeEmphasis}:{object:BoardObject;disabled:boolean;onRangeEmphasis?:(bit:number)=>void;onChange:(patch:Partial<BoardObject>)=>void}){
 const style=object.textStyle??{}
 function format(patch:BoardTextStyle){
  const textStyle={...style,size:Math.max(11,Math.min(32,object.h)),...object.textStyle,...patch}
  const h=fitStyledBoardText({...object,textStyle}).h
  onChange({textStyle,h})
 }
 return <div className={styles.boardTools+' '+styles.boardIconToolbar} role="group" aria-label="Text formatting">
  {textEmphasis.map(([key,label,Icon],index)=><button key={key} type="button" aria-label={onRangeEmphasis?label+" selected text":label} title={onRangeEmphasis?label+" selected text":label} aria-pressed={onRangeEmphasis?undefined:!!style[key]} disabled={disabled} onPointerDown={event=>{if(onRangeEmphasis)event.preventDefault()}} onClick={()=>onRangeEmphasis?onRangeEmphasis(1<<index):format({[key]:!style[key]})}><Icon aria-hidden="true"/></button>)}
  <label>Font<select value={style.font??'sans-serif'} disabled={disabled} onChange={event=>format({font:event.target.value as BoardTextStyle['font']})}>{BOARD_TEXT_FONTS.map(font=><option key={font} value={font}>{font}</option>)}</select></label>
  <label>Size<select value={style.size??''} disabled={disabled} onChange={event=>format({size:Number(event.target.value)})}><option value="" disabled>Auto</option>{Array.from({length:31},(_,index)=>index+10).map(size=><option key={size}>{size}</option>)}</select></label>
  <label>Alignment<select value={style.align??'left'} disabled={disabled} onChange={event=>format({align:event.target.value as BoardTextStyle['align']})}>{BOARD_TEXT_ALIGNMENTS.map(align=><option key={align}>{align}</option>)}</select></label>
  <label>List<select value={style.list??'none'} disabled={disabled} onChange={event=>format({list:event.target.value as BoardTextStyle['list']})}>{BOARD_TEXT_LISTS.map(list=><option key={list}>{list}</option>)}</select></label>
 </div>
}
type ObjectBoardProps={studioMode?:boolean;studioZoomRequest?:{zoom:number;serial:number};onStudioZoomChange?:(zoom:number)=>void;studioToolRequest?:{category:CanvasCategory;serial:number};value:string;page:number;total:number;onChange:(value:string)=>void;disabled:boolean;onUndo:()=>void;onRedo:()=>void;canUndo:boolean;canRedo:boolean;allowAdjustable?:boolean;allowInstruments?:boolean;allowRoomPhotos?:boolean;floatingTools?:boolean;labTools?:boolean;toolsHost?:HTMLElement|null;roomId?:string;roomStatus?:'active'|'paused'|'ended'}
export function ObjectBoard(props:ObjectBoardProps){
 const doc=boardFromLegacy(props.value,props.page,props.total)
 if(!doc)return <p role="alert">This saved board could not be opened. Its contents have been preserved.</p>
 return <EditableObjectBoard {...props} doc={doc}/>
}
function EditableObjectBoard({value,page,onChange,disabled,onUndo,onRedo,canUndo,canRedo,allowAdjustable=false,allowInstruments=allowAdjustable,allowRoomPhotos=allowAdjustable,floatingTools=false,labTools=false,toolsHost,roomId,roomStatus,doc,studioMode=false,studioToolRequest,studioZoomRequest,onStudioZoomChange}:ObjectBoardProps&{doc:BoardDocument}){
 const [tool,setTool]=useState<Tool>(labTools?'select':'pen'),[color,setColor]=useState<BoardColor>(BOARD_COLORS[0]),[width,setWidth]=useState(3),[selectionIds,setSelectionIds]=useState<string[]>([]),[message,setMessage]=useState(''),[preview,setPreview]=useState<BoardDocument|null>(null),[zoom,setZoom]=useState(1),[pan,setPan]=useState<Point>({x:0,y:0}),[text,setText]=useState(''),[diagram,setDiagram]=useState(BOARD_DIAGRAMS[0])
 const [category,setCategory]=useState<CanvasCategory>('select')
 const [contextOpen,setContextOpen]=useState(false)
 const [newText,setNewText]=useState<BoardObject|null>(null)
 const toolOptions=useRef<HTMLDetailsElement>(null)
 const shapesMenu=useRef<HTMLDetailsElement>(null)
 const textInput=useRef<HTMLInputElement>(null)
 const alive=useRef(false)
 const uploadState=useRef({doc,disabled,onChange,value,tool,roomId,roomStatus,allowRoomPhotos})
 uploadState.current={doc,disabled,onChange,value,tool,roomId,roomStatus,allowRoomPhotos}
 const [uploading,setUploading]=useState(false)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 const [photoPicker,setPhotoPicker]=useState(false)
 const [demoKind,setDemoKind]=useState<DemoKind>('ruler')
 const gesture=useRef<{id:number;start:Point;points:Point[];source:BoardDocument;sourceValue:string;object?:BoardObject;moving:BoardObject[];transform?:'resize'|'rotate';pan?:{origin:Point;client:Point;unitsPerPixel:number};createdId?:string;freehand?:FreehandStroke}|null>(null)
 const touches=useRef(new Map<number,Point>()),pinch=useRef<Pinch|null>(null)
 const pendingTouchSelection=useRef<{pointerId:number;objectId:string}|null>(null)
 const touchTextCandidate=useRef<{pointerId:number;objectId:string;x:number;y:number}|null>(null)
 const lastTextTap=useRef<{objectId:string;at:number}|null>(null)
 const latest=useRef<BoardDocument|null>(null),svg=useRef<SVGSVGElement>(null)
 const strokePreview=useRef<SVGPathElement>(null),strokeFrame=useRef<number|null>(null)
 useEffect(()=>()=>{if(strokeFrame.current!==null)cancelAnimationFrame(strokeFrame.current)},[])
 function clearStrokePreview(){
  if(strokeFrame.current!==null)cancelAnimationFrame(strokeFrame.current)
  strokeFrame.current=null;strokePreview.current?.setAttribute('d','')
 }
 function scheduleStrokePreview(){
  if(strokeFrame.current!==null)return
  strokeFrame.current=requestAnimationFrame(()=>{
   strokeFrame.current=null
   const stroke=gesture.current?.freehand,el=strokePreview.current
   if(!stroke||!el)return
   el.setAttribute('d',stroke.path)
   el.setAttribute('stroke',stroke.object.color)
   el.setAttribute('stroke-width',String(stroke.object.stroke))
   el.setAttribute('opacity',stroke.object.kind==='highlighter'?'.32':'1')
  })
 }
 function captureStroke(e:PointerEvent<SVGSVGElement>,stroke:FreehandStroke){
  const inverse=e.currentTarget.getScreenCTM()?.inverse()
  if(!inverse)return
  const native=e.nativeEvent
  const events=native.getCoalescedEvents?.()??[]
  for(const event of [...events,native]){
   const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(inverse)
   appendStrokePoint(stroke,{x:clamp(p.x,-320,640),y:clamp(p.y,-220,440)})
  }
  if(stroke.overflow)setMessage('Stroke is too detailed to save. Release and draw in shorter strokes.')
  scheduleStrokePreview()
 }
 const photoClipboard=useRef<{token:string;objects:BoardObject[]}|null>(null)
 const [extendSelection,setExtendSelection]=useState(false)
 const directlySelected=new Set(selectionIds)
 const selectedGroups=new Set(doc.objects.filter(object=>directlySelected.has(object.id)&&object.groupId).map(object=>object.groupId))
 const selectedObjects=doc.objects.filter(object=>directlySelected.has(object.id)||selectedGroups.has(object.groupId))
 const selection=new Set(selectedObjects.map(object=>object.id))
 const selectedObject=selectedObjects.length===1?selectedObjects[0]:undefined
 const selected=selectedObject?.id
 function setSelected(id:string|null){
  setSelectionIds(id?[id]:[])
  // Only explicit single-object selection opens the toolbar. Multi-select gestures
  // must preserve its visibility, not race with an effect that reopens it.
  if(labTools&&id)setContextOpen(true)
 }
 const [textEditing,setTextEditing]=useState<string|null>(null)
 const inlineEmphasis=useRef<((bit:number)=>void)|null>(null)
 const inlineTextObject=!disabled?(newText??doc.objects.find(object=>object.id===textEditing&&object.kind==='text'&&!object.locked)):undefined

 const commit=(next:BoardDocument)=>{const encoded=encodeBoard(next);if(!encoded){setMessage('Board page full. Add a page or remove an object.');return false}setMessage('');if(encoded!==value)onChange(encoded);return true}
 function patchObject(p:Partial<BoardObject>,allowLocked=false){
  if(disabled||!selectedObject||(!allowLocked&&selectedObject.locked))return false
  const next={...selectedObject,...p}
  const saved=commit({...doc,objects:doc.objects.map(o=>o.id===selected?next:o)})
  if(saved&&next.kind==='text'&&(next.textStyle||next.textRuns)&&
   (p.text!==undefined||p.textStyle!==undefined||p.textRuns!==undefined||p.w!==undefined||p.h!==undefined)&&styledBoardTextNeedsRoom(next))
   setMessage('Text retained. Move, widen or resize the text object to see every line.')
  return saved
 }
 function setGroup(group:boolean){
  if(disabled||selectedObjects.some(object=>object.locked))return
  const groupId=group?crypto.randomUUID().replaceAll('-',''):undefined
  const next={...doc,objects:doc.objects.map(object=>selection.has(object.id)?{...object,groupId}:object)}
  if(commit(next))setSelectionIds(selectedObjects.map(object=>object.id))
 }
 function copyObjects(event:ClipboardEvent<SVGSVGElement>){
  if(event.target!==event.currentTarget||disabled||tool!=='select'||!selectedObjects.length)return
  if(selectedObjects.some(object=>object.kind==='image')){
   const token=crypto.randomUUID()
   photoClipboard.current={token,objects:selectedObjects}
   roomPhotoCopy=roomId&&selectedObjects.every(object=>object.kind!=='image'||object.image?.roomId===roomId)
    ?{token,roomId,expires:Date.now()+120000,objects:selectedObjects}:undefined
   event.preventDefault()
   event.clipboardData.setData(privatePhotoClipboardType,token)
   return
  }
  const encoded=encodeBoard({...emptyBoard(),objects:selectedObjects})
  if(!encoded)return
  event.preventDefault()
  event.clipboardData.setData(canvasClipboardType,encoded)
 }
 async function pasteObjects(event:ClipboardEvent<SVGSVGElement>){
  if(event.target!==event.currentTarget||disabled||tool!=='select'||gesture.current)return
  const token=event.clipboardData.getData(privatePhotoClipboardType)
  const local=photoClipboard.current
  let objects:BoardObject[]|undefined
  if(token){
   if(!local||local.token!==token){
    const transfer=roomPhotoCopy
    if(!transfer||transfer.token!==token||transfer.expires<=Date.now()||transfer.roomId!==roomId||!allowRoomPhotos||roomStatus!=='active')return
    event.preventDefault()
    const snapshot=uploadState.current
    const fileIds=[...new Set(transfer.objects.flatMap(object=>object.image?[object.image.fileId]:[]))]
    const {data,error}=await supabase.from('live_classroom_assets').select('id')
     .eq('session_id',roomId).in('id',fileIds).in('mime_type',['image/jpeg','image/png','image/webp'])
    const current=uploadState.current
    if(!alive.current||current.disabled||current.value!==snapshot.value||current.tool!=='select'||
     current.roomId!==transfer.roomId||current.roomStatus!=='active'||!current.allowRoomPhotos||
     gesture.current||roomPhotoCopy!==transfer||transfer.expires<=Date.now())return
    if(error||data?.length!==fileIds.length){setMessage('One or more photos are unavailable in this classroom.');return}
    pasteSelection(transfer.objects)
    return
   }
   // Keep private photos inside the same authorized canvas. The clipboard carries only a token.
   const assets=local.objects.filter(object=>object.kind==='image')
   if(assets.some(photo=>!doc.objects.some(current=>current.id===photo.id&&
    JSON.stringify(current.image)===JSON.stringify(photo.image)&&
    JSON.stringify(current.preparedImage)===JSON.stringify(photo.preparedImage))))return
   objects=local.objects
  }else{
   objects=decodeBoard(event.clipboardData.getData(canvasClipboardType))?.objects
   if(objects?.some(object=>object.kind==='image'))return
  }
  if(!objects?.length)return
  event.preventDefault()
  pasteSelection(objects)
 }
 function pasteSelection(objects:BoardObject[]){
  const groups=new Map<string,string>()
  const copies=objects.map(object=>{
   if(object.groupId&&!groups.has(object.groupId))groups.set(object.groupId,crypto.randomUUID().replaceAll('-',''))
   return {...object,id:crypto.randomUUID().replaceAll('-',''),groupId:object.groupId?groups.get(object.groupId):undefined}
  })
  const moved=moveObjects({...emptyBoard(),objects:copies},copies,8,8)
  if(commit({...doc,objects:[...doc.objects,...moved.objects]}))setSelectionIds(copies.map(object=>object.id))
 }
 function finishInlineText(original:BoardObject,text?:string,textRuns?:BoardTextRun[]){
  setTextEditing(null)
  if(newText?.id===original.id){
   setNewText(null);setTool('select');setCategory('select')
   if(disabled||text===undefined||!text.trim())return
    const next=fitStyledBoardText({...newText,text,textRuns,textStyle:newText.textStyle??{size:18}},true)
    if(commit({...doc,objects:[...doc.objects,next]})){
     setSelected(original.id)
     if(styledBoardTextNeedsRoom(next))setMessage('Text retained. Move, widen or resize the text object to see every line.')
    }
   return
  }
  const object=doc.objects.find(item=>item.id===original.id)
  if(disabled||!object||object.locked||text===undefined||!text.trim())return
  const sameRuns=JSON.stringify(textRuns)===JSON.stringify(object.textRuns)
  if(text===object.text&&sameRuns)return
  if(object.text!==original.text||JSON.stringify(object.textRuns)!==JSON.stringify(original.textRuns)){
   setMessage('The text changed during this edit. Open it again to edit the latest text.')
   return
  }
  const size=object.textStyle?.size??Math.max(11,Math.min(32,object.h))
   const textStyle=text.includes('\n')||object.textStyle||textRuns?{...object.textStyle,size}:undefined
   const candidate={...object,text,textStyle,textRuns}
   const next=textStyle?fitStyledBoardText(candidate):candidate
   if(commit({...doc,objects:doc.objects.map(item=>item.id===original.id?next:item)})&&textStyle&&styledBoardTextNeedsRoom(next))setMessage('Text retained. Move, widen or resize the text object to see every line.')
 }
 function alignSelection(axis:'x'|'y'){
  if(disabled||selectedObjects.length<2||selectedObjects.some(object=>object.locked))return
  const offsets=new Map(selectedObjects.map(object=>{
   const radians=object.angle*Math.PI/180
   const cos=Math.abs(Math.cos(radians)),sin=Math.abs(Math.sin(radians))
   const offset=axis==='x'?(object.w-object.w*cos-object.h*sin)/2:(object.h-object.w*sin-object.h*cos)/2
   return [object.id,offset]
  }))
  const edge=Math.min(...selectedObjects.map(object=>object[axis]+(offsets.get(object.id)??0)))
  const min=axis==='x'?-320:-220,max=axis==='x'?640:440
  if(selectedObjects.some(object=>edge-(offsets.get(object.id)??0)<min)){
   setMessage('Move the selection away from the canvas edge before aligning.')
   return
  }
  commit({...doc,objects:doc.objects.map(object=>{
   const offset=offsets.get(object.id)
   return offset===undefined?object:{...object,[axis]:clamp(edge-offset,min,max)}
  })})
 }
 function layer(dir:number){if(!selectedObject||selectedObject.locked||disabled)return;const a=doc.objects.findIndex(o=>o.id===selected),b=a+dir;if(b<0||b>=doc.objects.length)return;const next=[...doc.objects];[next[a],next[b]]=[next[b],next[a]];commit({...doc,objects:next})}
 function createObject(kind:BoardKind,xy:Point):BoardObject{return {id:crypto.randomUUID().replaceAll('-',''),kind,x:xy.x,y:xy.y,w:1,h:1,angle:0,color,stroke:kind==='highlighter'?Math.max(7,width):width}}
 function add(kind:'text'|'diagram'){
  if(disabled||kind==='text'&&!text.trim())return
  const o={...createObject(kind,{x:55,y:45}),w:kind==='diagram'?210:150,h:kind==='diagram'?118:20,...(kind==='diagram'?{diagram}:{text:text.trim()})}
  commit({...doc,objects:[...doc.objects,o]});setSelected(o.id);setTool('select');setText('')
 }
 async function addPreparedPhoto(file:File){
  if(disabled||uploading)return
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setMessage('Choose a JPEG, PNG or WebP photo.');return}
  setUploading(true);setMessage('')
  try{
   const reference=await uploadStudioFile(file)
   if(!alive.current)return
   const current=uploadState.current
   if(current.disabled){setMessage('The editor is unavailable. Try inserting the photo again.');return}
   const object:BoardObject={...createObject('image',{x:45,y:40}),w:136,h:102,preparedImage:{...reference,fit:'contain'}}
   const next=encodeBoard({...current.doc,objects:[...current.doc.objects,object]})
   if(!next){setMessage('The canvas is full. Remove an object before inserting another photo.');return}
   current.onChange(next);setSelected(object.id);setTool('select')
  }catch(error){if(alive.current)setMessage(error instanceof Error?error.message:'Could not upload the photo.')}
  finally{if(alive.current)setUploading(false)}
 }
 function addImage(fileId:string){
  if(disabled||!roomId||roomStatus!=='active')return
  const image:BoardObject={...createObject('image',{x:45,y:40}),w:136,h:102,image:{roomId,fileId,fit:'contain'}}
  commit({...doc,objects:[...doc.objects,image]})
  setSelected(image.id);setTool('select');setPhotoPicker(false)
 }
 function addDemo(){
  if(disabled||!allowInstruments)return
  const o:BoardObject={...createObject('diagram',nextBoardDemoPosition(doc.objects)),w:150,h:85,demo:defaultDemo(demoKind)}
  commit({...doc,objects:[...doc.objects,o]});setSelected(o.id);setTool('select')
 }
 const point=(e:PointerEvent<SVGSVGElement>):Point=>{const root=e.currentTarget,m=root.getScreenCTM();if(!m)return {x:0,y:0};const p=root.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const r=p.matrixTransform(m.inverse());return {x:clamp(r.x,-320,640),y:clamp(r.y,-220,440)}}
 // Observe contacts before nested instruments can consume the bubbling event.
 // Keep single-finger instrument interaction; two contacts control the camera.
 function startTouch(e:PointerEvent<SVGSVGElement>){
  if(disabled||e.pointerType!=='touch')return
  if((e.target as Element).closest('textarea,input,select,button'))return
  touches.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
  if(touches.current.size>=2){
   if(touches.current.size===2){
    const [[first,a],[second,b]]=[...touches.current]
    const screenToWorld=e.currentTarget.getScreenCTM()?.inverse()
    if(screenToWorld)pinch.current={
     ids:[first,second],distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom,
     cameraCenter:{x:160+pan.x,y:110+pan.y},anchor:midpoint(a,b).matrixTransform(screenToWorld),screenToWorld,
    }
    pendingTouchSelection.current=null;touchTextCandidate.current=null;lastTextTap.current=null
    if(gesture.current?.freehand&&gesture.current.freehand.points.length>1)setMessage('Drawing cancelled for pinch zoom.')
    gesture.current=null;latest.current=null;setPreview(null);clearStrokePreview()
    if(pinch.current){
     e.currentTarget.setPointerCapture(first)
     e.currentTarget.setPointerCapture(second)
    }
   }
   if(pinch.current){
    e.currentTarget.setPointerCapture(e.pointerId)
    e.stopPropagation()
   }
  }
 }
 function start(e:PointerEvent<SVGSVGElement>){
  if(disabled||e.button!==0)return
  if(e.pointerType==='touch'&&touches.current.has(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId)
  if(!e.isPrimary||pinch.current)return
  const xy=point(e),target=(e.target as Element).closest('[data-object]')?.getAttribute('data-object'),o=doc.objects.find(a=>a.id===target)
  if(e.pointerType==='touch'){
   touchTextCandidate.current=tool==='select'&&labTools&&!extendSelection&&!e.shiftKey&&o?.kind==='text'&&!o.locked&&!o.groupId&&!inlineTextObject
    ?{pointerId:e.pointerId,objectId:o.id,x:e.clientX,y:e.clientY}:null
   if(!touchTextCandidate.current)lastTextTap.current=null
  }
  if(tool==='erase'){if(o&&!o.locked)commit({...doc,objects:doc.objects.filter(a=>a.id!==o.id)});return}
  if(labTools&&(tool==='text'||studioMode&&tool==='select'&&!doc.objects.length&&!o)){
   // Keep the newly mounted inline field focused: the SVG's default pointer focus would otherwise blur it immediately.
   e.preventDefault()
   if(newText||inlineTextObject){releaseTouch(e.pointerId);return}
   if(o?.kind==='text'&&!o.locked){setSelected(o.id);setTextEditing(o.id);setCategory('text');setContextOpen(true);releaseTouch(e.pointerId);return}
   if(o){releaseTouch(e.pointerId);return}
   releaseTouch(e.pointerId);setSelected(null);if(studioMode){setCategory('text');setTool('text')}
   const x=clamp(xy.x,0,250),y=clamp(xy.y,0,184)
   setNewText({...createObject('text',{x,y}),w:Math.min(180,320-x),h:36,text:'',textStyle:{size:18}});setContextOpen(true);return
  }
  if(tool==='text'||tool==='diagram'||tool==='image')return
  let moving:BoardObject[]=[]
  if(tool==='select'&&o){
   const members=o.groupId?doc.objects.filter(object=>object.groupId===o.groupId):[o]
   if(e.shiftKey||extendSelection){
    const memberIds=new Set(members.map(object=>object.id))
    setSelectionIds(selection.has(o.id)?selectedObjects.filter(object=>!memberIds.has(object.id)).map(object=>object.id):[...selection,o.id])
    return
   }
   if(!selection.has(o.id)){
    // A first touch must not open the contextual popup over a second contact.
    if(e.pointerType==='touch')pendingTouchSelection.current={pointerId:e.pointerId,objectId:o.id}
    else setSelected(o.id)
   }
   moving=selection.has(o.id)?selectedObjects:members
   if(moving.some(object=>object.locked))return
  }else{
   setSelected(null)
   if(tool==='select')return
  }
  e.currentTarget.setPointerCapture(e.pointerId)
  const scale=e.currentTarget.getScreenCTM()?.a
  gesture.current={id:e.pointerId,start:xy,points:[xy],source:doc,sourceValue:value,object:o,moving,transform:tool==='select'?((e.target as Element).hasAttribute('data-rotate-handle')?'rotate':(e.target as Element).hasAttribute('data-resize-handle')?'resize':undefined):undefined,pan:tool==='pan'&&scale?{origin:pan,client:{x:e.clientX,y:e.clientY},unitsPerPixel:1/scale}:undefined,createdId:crypto.randomUUID().replaceAll('-','')}
  latest.current=null
  if(tool==='pen'||tool==='highlighter'){
   const object=createObject(tool,xy)
   gesture.current.freehand={object,points:[xy],path:`M${xy.x} ${xy.y}L${xy.x} ${xy.y}`,overflow:false}
   setMessage('');scheduleStrokePreview()
  }
 }
 function moveTouch(e:PointerEvent<SVGSVGElement>){
  const tap=touchTextCandidate.current
  if(tap?.pointerId===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8){touchTextCandidate.current=null;lastTextTap.current=null}
  if(e.pointerType==='touch'&&touches.current.has(e.pointerId)){
   touches.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
   const active=pinch.current
   if(active){
    e.stopPropagation()
    const a=touches.current.get(active.ids[0]),b=touches.current.get(active.ids[1])
    if(!a||!b)return
    const nextZoom=Math.max(1,Math.min(4,active.zoom*Math.hypot(a.x-b.x,a.y-b.y)/active.distance))
    const position=midpoint(a,b).matrixTransform(active.screenToWorld)
    const ratio=active.zoom/nextZoom
    // Keep the same world point under the moving midpoint, even on a letterboxed surface.
    setPan({
     x:Math.max(-240,Math.min(240,active.anchor.x-(position.x-active.cameraCenter.x)*ratio-160)),
     y:Math.max(-160,Math.min(160,active.anchor.y-(position.y-active.cameraCenter.y)*ratio-110)),
    })
    setZoom(nextZoom)
    return
   }
  }
 }
 function move(e:PointerEvent<SVGSVGElement>){
  const g=gesture.current;if(!g||g.id!==e.pointerId)return
  if(g.freehand){if(!disabled)captureStroke(e,g.freehand);return}
  if(g.pan){
   const {origin,client,unitsPerPixel}=g.pan
   setPan({
    x:clamp(origin.x-(e.clientX-client.x)*unitsPerPixel,-240,240),
    y:clamp(origin.y-(e.clientY-client.y)*unitsPerPixel,-160,160),
   })
   return
  }
  const xy=point(e)
  let next:BoardDocument
  if(tool==='select'&&g.object){
   const o=g.object
   const dx=xy.x-g.start.x,dy=xy.y-g.start.y
   let updated=o
   if(g.transform==='rotate'){
    const center={x:o.x+o.w/2,y:o.y+o.h/2}
    const startAngle=Math.atan2(g.start.y-center.y,g.start.x-center.x)
    const endAngle=Math.atan2(xy.y-center.y,xy.x-center.x)
    if(Math.hypot(xy.x-center.x,xy.y-center.y)<1)return
    const angle=Math.round(o.angle+(endAngle-startAngle)*180/Math.PI)
    updated={...o,angle:(angle%360+360)%360}
   }else if(g.transform==='resize'){
    const radians=o.angle*Math.PI/180
    const cos=Math.cos(radians),sin=Math.sin(radians)
    const w=clamp(o.w+dx*cos+dy*sin,1,640)
    const h=clamp(o.h-dx*sin+dy*cos,1,440)
    const dw=w-o.w,dh=h-o.h
    // Board objects rotate around their centers. Offset the new center to keep the opposite corner fixed.
    updated={...o,w,h,
     x:clamp(o.x+(dw*cos-dh*sin-dw)/2,-320,640),
     y:clamp(o.y+(dw*sin+dh*cos-dh)/2,-220,440),
    }
   }
   next=g.transform?{...g.source,objects:g.source.objects.map(item=>item.id===o.id?updated:item)}:moveObjects(g.source,g.moving,dx,dy)
  }
  else if(tool!=='select'&&tool!=='erase'&&tool!=='pan'&&tool!=='text'&&tool!=='diagram'&&tool!=='image'&&tool!=='pen'&&tool!=='highlighter'){
   const bounds=box([g.start,xy]),o={...createObject(tool,g.start),id:g.createdId!,x:bounds.x,y:bounds.y,w:bounds.w,h:bounds.h,...(['line','arrow'].includes(tool)?{points:bounds.points}:{})}
   next={...g.source,objects:[...g.source.objects,o]}
  }else return
  if(encodeBoard(next)){latest.current=next;setPreview(next)}else setMessage('Page full. Add another page.')
 }
 function releaseTouch(id:number){
  touches.current.delete(id)
  if(pinch.current?.ids.includes(id))pinch.current=null
 }
 function endTouch(e:PointerEvent<SVGSVGElement>){
  if(e.pointerType!=='touch')return
  const wasPinching=!!pinch.current
  releaseTouch(e.pointerId)
  const pending=pendingTouchSelection.current
  if(pending?.pointerId===e.pointerId){
   pendingTouchSelection.current=null
   if(!wasPinching&&!disabled&&e.type==='pointerup')setSelected(pending.objectId)
  }
  const candidate=touchTextCandidate.current
  if(candidate?.pointerId===e.pointerId){
   touchTextCandidate.current=null
   if(!disabled&&!wasPinching&&e.type==='pointerup'&&Math.hypot(e.clientX-candidate.x,e.clientY-candidate.y)<=8){
    const now=performance.now(),previous=lastTextTap.current
    if(previous?.objectId===candidate.objectId&&now-previous.at<=450){
     lastTextTap.current=null
     setSelected(candidate.objectId);setTextEditing(candidate.objectId);setCategory('text');setContextOpen(true)
    }else lastTextTap.current={objectId:candidate.objectId,at:now}
   }else lastTextTap.current=null
  }
  if(wasPinching)e.stopPropagation()
 }
 function stop(e:PointerEvent<SVGSVGElement>){
  const g=gesture.current;if(g?.id!==e.pointerId)return
  if(disabled||g.sourceValue!==value)setMessage('The board changed during this edit. Stroke not saved. Try again.')
  else if(g.freehand){
   captureStroke(e,g.freehand)
   const next=completedStroke(g.freehand,g.source)
   if(!next||!commit(next))setMessage('Stroke not saved. The page is full or the stroke is too detailed. Use a new page or shorter strokes.')
  }else if(latest.current)commit(latest.current)
  gesture.current=null;latest.current=null;setPreview(null);clearStrokePreview()
 }
 function cancel(e:PointerEvent<SVGSVGElement>){
  // A nested instrument losing capture during transfer is not a lost canvas contact.
  if(e.type==='lostpointercapture'&&e.target!==e.currentTarget)return
  if(pendingTouchSelection.current?.pointerId===e.pointerId)pendingTouchSelection.current=null
  if(touchTextCandidate.current?.pointerId===e.pointerId){touchTextCandidate.current=null;lastTextTap.current=null}
  releaseTouch(e.pointerId)
  if(gesture.current?.id!==e.pointerId)return
  if(gesture.current.freehand&&gesture.current.freehand.points.length>1)setMessage('Drawing interrupted. Stroke not saved; try again.')
  gesture.current=null;latest.current=null;setPreview(null);clearStrokePreview()
 }
 function exportCurrent(format:'svg'|'png'){
  if(!svg.current||gesture.current||inlineTextObject||doc.objects.some(object=>object.kind==='image'))return
  const clone=svg.current.cloneNode(true) as SVGSVGElement;clone.querySelectorAll('[data-selection-outline], [data-resize-handle], [data-rotation-control], foreignObject').forEach(handle=>handle.remove());clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('viewBox','0 0 320 220');clone.setAttribute('width','960');clone.setAttribute('height','660')
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml'}))
  const save=(u:string,ext:string)=>{const link=document.createElement('a');link.href=u;link.download='vibeschool-board-'+page+'.'+ext;link.click()}
  if(format==='svg'){save(url,'svg');setTimeout(()=>URL.revokeObjectURL(url),1000);return}
  const image=new Image();image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=960;canvas.height=660;canvas.getContext('2d')?.drawImage(image,0,0);URL.revokeObjectURL(url);canvas.toBlob(blob=>{if(!blob)return;const u=URL.createObjectURL(blob);save(u,'png');setTimeout(()=>URL.revokeObjectURL(u),1000)})};image.onerror=()=>{URL.revokeObjectURL(url);setMessage('Could not export this page.')};image.src=url
 }
 const toolbar=<div className={styles.boardTools+' '+styles.boardIconToolbar} role="group" aria-label="Canvas tools">
  {primaryTools.map(([value,label,Icon])=><button type="button" key={value} title={label} aria-label={label} disabled={disabled} aria-pressed={tool===value} onClick={()=>{setTool(value);if(value!=='select'){setSelected(null);setExtendSelection(false)}}}><Icon aria-hidden="true"/></button>)}
  {tool==='select'&&<button type="button" aria-label="Multi-select" title="Multi-select" aria-pressed={extendSelection} disabled={disabled} onClick={()=>setExtendSelection(value=>!value)}><Combine aria-hidden="true"/></button>}
  {!disabled&&<details ref={shapesMenu} className={styles.boardShapesMenu} onKeyDown={event=>{
   if(event.key==='Escape'&&shapesMenu.current?.open){
    event.preventDefault();event.stopPropagation()
    shapesMenu.current.open=false
    shapesMenu.current.querySelector('summary')?.focus()
   }
  }}>
   <summary title="Shapes" aria-label="Shapes" data-active={shapeTools.some(([value])=>value===tool)}><Shapes aria-hidden="true"/></summary>
   <div className={styles.boardTools} role="group" aria-label="Drawing shapes">
    {shapeTools.map(([value,label,Icon])=><button type="button" key={value} title={label} aria-label={label} aria-pressed={tool===value} onClick={()=>{
     setTool(value);setSelected(null);setExtendSelection(false)
     if(shapesMenu.current){shapesMenu.current.open=false;shapesMenu.current.querySelector('summary')?.focus()}
    }}><Icon aria-hidden="true"/></button>)}
   </div>
  </details>}
  <button type="button" title="Text" aria-label="Text" disabled={disabled} onClick={()=>{if(toolOptions.current)toolOptions.current.open=true;textInput.current?.focus()}}><Type aria-hidden="true"/></button>
  <button type="button" title="Undo" aria-label="Undo" disabled={disabled||!canUndo} onClick={onUndo}><Undo2 aria-hidden="true"/></button>
  <button type="button" title="Redo" aria-label="Redo" disabled={disabled||!canRedo} onClick={onRedo}><Redo2 aria-hidden="true"/></button>
 </div>
 const settings=<div className={styles.boardTools}><label>Colour<select aria-label="Colour" disabled={disabled} value={color} onChange={e=>{const c=e.target.value as BoardColor;setColor(c)}}>{BOARD_COLORS.map((c,i)=><option key={c} value={c}>{['Ink','Blue','Red','Green','Gold','Violet'][i]}</option>)}</select></label><label>Width<select aria-label="Width" disabled={disabled} value={width} onChange={e=>{setWidth(+e.target.value)}}>{[1,3,5,8,12].map(n=><option key={n}>{n}</option>)}</select></label><label>Background<select aria-label="Background" value={doc.background} disabled={disabled} onChange={e=>commit({...doc,background:e.target.value as BoardDocument['background']})}><option value="plain">Plain</option><option value="grid">Grid</option><option value="ruled">Ruled</option></select></label></div>
 const preparedPhotoControl=allowAdjustable&&!roomId&&<label className={styles.boardTextEditor}>Upload photo to canvas
   <input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled||uploading} onChange={event=>{
    const file=event.currentTarget.files?.[0]
    event.currentTarget.value=''
    if(file)void addPreparedPhoto(file)
   }}/>
   {uploading&&<small role="status">Uploading private photo…</small>}
  </label>
 const controls=<>
  {preparedPhotoControl}
  {allowRoomPhotos&&roomId&&roomStatus==='active'&&<div className={styles.boardTools}><button type="button" disabled={disabled} aria-expanded={photoPicker} onClick={()=>setPhotoPicker(open=>!open)}>Insert photo</button></div>}
  {photoPicker&&roomId&&roomStatus==='active'&&<LiveClassFiles roomId={roomId} status={roomStatus} teacher onInsertPhoto={disabled?undefined:addImage}/>}
  {settings}
  <div className={styles.boardTools}><button aria-label="Zoom out" onClick={()=>setZoom(v=>Math.max(1,v-.5))}>−</button><button aria-label="Fit canvas" onClick={()=>{setZoom(1);setPan({x:0,y:0})}}>{Math.round(zoom*100)}%</button><button aria-label="Zoom in" onClick={()=>setZoom(v=>Math.min(4,v+.5))}>+</button><button disabled={disabled||!doc.objects.length} onClick={()=>{if(window.confirm('Clear this draft page? Published history remains.'))commit({...doc,objects:[]})}}>Clear</button></div>
  <div className={styles.boardTools}><input ref={textInput} aria-label="Board text" onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();add('text')}}} placeholder="Text or equation" maxLength={180} value={text} disabled={disabled} onChange={e=>setText(e.target.value)}/><button disabled={disabled||!text.trim()} onClick={()=>add('text')}>Insert text</button></div>
  <div className={styles.boardTools}><select aria-label="Teaching diagram" value={diagram} disabled={disabled} onChange={e=>setDiagram(e.target.value as typeof diagram)}>{BOARD_DIAGRAMS.map(d=><option key={d} value={d}>{diagramLabel(d)}</option>)}</select><button disabled={disabled} onClick={()=>add('diagram')}>Insert diagram</button></div>
  {allowInstruments&&<div className={styles.boardTools}><label>Adjustable teaching tool<select aria-label="Adjustable teaching tool" value={demoKind} disabled={disabled} onChange={e=>{const k=e.target.value as DemoKind;if(Object.prototype.hasOwnProperty.call(DEMO_RANGES,k))setDemoKind(k)}}><TeachingModelOptions/></select></label><button type="button" disabled={disabled} onClick={addDemo}>Insert tool</button></div>}
  <div className={styles.boardTools}>{doc.objects.some(object=>object.kind==='image')?<small>Board export is unavailable for classroom photos.</small>:<><button disabled={!!inlineTextObject} onClick={()=>exportCurrent('svg')}>Export SVG</button><button disabled={!!inlineTextObject} onClick={()=>exportCurrent('png')}>Export PNG</button></>}<small>{`${Math.round(value.length/BOARD_LIMIT*100)}% page used`}</small></div>
 </>
 const fitTextControl=selectedObject?.kind==='text'&&(selectedObject.textStyle||selectedObject.textRuns)&&styledBoardTextNeedsRoom(selectedObject)?<>
  <small role="status">Some text may be clipped. Fit text, or move or widen this object to see every line.</small>
  <button type="button" disabled={disabled||!!selectedObject.locked} onClick={()=>{
   // Only an explicit action may reposition old text, and only unrotated on-page text.
   const onPage=selectedObject.angle===0&&selectedObject.x>=0&&selectedObject.x+selectedObject.w<=320&&selectedObject.y>=0&&selectedObject.y+selectedObject.h<=220
   const next=fitStyledBoardText(selectedObject,onPage)
   patchObject({h:next.h,y:next.y,textStyle:next.textStyle})
  }}>Fit text</button>
 </>:null
 const context=selectedObject&&<div className={styles.boardSelectionControls} role="group" aria-label="Selected object controls">
  {allowInstruments&&selectedObject?.demo&&<DemoControls demo={selectedObject.demo} disabled={disabled||!!selectedObject.locked} onChange={demo=>patchObject({demo})}/>}
  {floatingTools&&selectedObject.kind==='text'&&<button type="button" disabled={disabled||selectedObject.locked} onClick={()=>setTextEditing(selectedObject.id)}>Edit text on canvas</button>}
  {!floatingTools&&selectedObject?.kind==='text'&&<BoardTextEditor key={selectedObject.id} value={selectedObject.text??''} disabled={disabled||!!selectedObject.locked} multiline={allowAdjustable} onChange={text=>{
   const originalText=selectedObject.text??''
   const base=boardTextEmphasis(selectedObject.textStyle)
   const textRuns=selectedObject.textRuns?boardTextRuns(marksAfterTextChange(originalText,text,boardTextMarks(originalText,selectedObject.textStyle,selectedObject.textRuns),base),base):undefined
   if(!allowAdjustable||!text.includes('\n')&&!selectedObject.textStyle){patchObject({text,textRuns});return}
   const textStyle={size:Math.max(11,Math.min(32,selectedObject.h)),...selectedObject.textStyle}
    const next=fitStyledBoardText({...selectedObject,text,textStyle,textRuns})
    patchObject({text,textStyle,textRuns,h:next.h})
  }}/>}
  {(allowAdjustable||floatingTools)&&selectedObject.kind==='text'&&<TextFormatting object={selectedObject} disabled={disabled||!!selectedObject.locked} onChange={patchObject} onRangeEmphasis={inlineTextObject?.id===selectedObject.id?bit=>inlineEmphasis.current?.(bit):undefined}/>}
   {!inlineTextObject&&fitTextControl}
  <div className={styles.boardTools}>
   {selectedObject.preparedImage&&<label>Image fit<select value={selectedObject.preparedImage.fit} disabled={disabled||selectedObject.locked} onChange={e=>patchObject({preparedImage:{...selectedObject.preparedImage!,fit:e.target.value==='cover'?'cover':'contain'}})}><option value="contain">Fit entire image</option><option value="cover">Fill and crop</option></select></label>}
   {selectedObject.image&&<label>Image fit<select value={selectedObject.image.fit} disabled={disabled||selectedObject.locked} onChange={e=>patchObject({image:{...selectedObject.image!,fit:e.target.value==='cover'?'cover':'contain'}})}><option value="contain">Fit entire image</option><option value="cover">Fill and crop</option></select></label>}
   {selectedObject.kind!=='image'&&selectedObject.kind!=='diagram'&&<label>Object colour<select value={selectedObject.color} disabled={disabled||selectedObject.locked} onChange={e=>patchObject({color:e.target.value as BoardColor})}>{BOARD_COLORS.map((c,i)=><option key={c} value={c}>{['Ink','Blue','Red','Green','Gold','Violet'][i]}</option>)}</select></label>}
   {selectedObject.kind!=='image'&&selectedObject.kind!=='diagram'&&selectedObject.kind!=='text'&&<label>Object stroke width<select value={selectedObject.stroke} disabled={disabled||selectedObject.locked} onChange={e=>patchObject({stroke:Number(e.target.value)})}>{Array.from({length:12},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></label>}
   <button disabled={disabled} aria-pressed={!!selectedObject.locked} onClick={()=>patchObject({locked:!selectedObject.locked},true)}>{selectedObject.locked?'Unlock':'Lock'}</button><button disabled={disabled||selectedObject.locked} onClick={()=>patchObject({angle:(selectedObject.angle+15)%360})}>Rotate</button><button disabled={disabled||selectedObject.locked} onClick={()=>patchObject({w:Math.max(1,Math.round(selectedObject.w*.85)),h:Math.max(1,Math.round(selectedObject.h*.85))})}>Smaller</button><button disabled={disabled||selectedObject.locked} onClick={()=>patchObject({w:Math.min(640,Math.round(selectedObject.w*1.15)),h:Math.min(440,Math.round(selectedObject.h*1.15))})}>Larger</button><button disabled={disabled||selectedObject.locked} onClick={()=>layer(-1)}>Back</button><button disabled={disabled||selectedObject.locked} onClick={()=>layer(1)}>Front</button><button disabled={disabled||selectedObject.locked} onClick={()=>{const o={...selectedObject,id:crypto.randomUUID().replaceAll('-',''),x:Math.min(640,selectedObject.x+8),y:Math.min(440,selectedObject.y+8)};commit({...doc,objects:[...doc.objects,o]});setSelected(o.id)}}>Duplicate</button><button disabled={disabled||selectedObject.locked} onClick={()=>{commit({...doc,objects:doc.objects.filter(o=>o.id!==selected)});setSelected(null)}}>Delete</button></div>
 </div>
 const multiple=(selectedObjects.length>1||!!selectedObject?.groupId)&&<div className={styles.boardSelectionControls} role="group" aria-label="Selected objects">
  <small>{selectedObjects.length} selected</small>
  <div className={styles.boardTools}>
   <button type="button" onClick={()=>{setSelected(null);setExtendSelection(false)}}>Clear selection</button>
   {selectedObjects.length>1&&!selectedObjects.every(object=>object.groupId&&object.groupId===selectedObjects[0].groupId)&&<button type="button" disabled={disabled||selectedObjects.some(object=>object.locked)} onClick={()=>setGroup(true)}>Group selected</button>}
   {selectedObjects.some(object=>object.groupId)&&<button type="button" disabled={disabled||selectedObjects.some(object=>object.locked)} onClick={()=>setGroup(false)}>Ungroup selected</button>}
   <button type="button" disabled={disabled||selectedObjects.some(object=>object.locked)} onClick={()=>alignSelection('x')}>Align left</button>
   <button type="button" disabled={disabled||selectedObjects.some(object=>object.locked)} onClick={()=>alignSelection('y')}>Align top</button>
   <button type="button" disabled={disabled||selectedObjects.some(object=>object.locked)} onClick={()=>{
    commit({...doc,objects:doc.objects.filter(object=>!selection.has(object.id))})
    setSelected(null)
   }}>Delete selected</button>
  </div>
 </div>
 const options=<details ref={toolOptions} className={styles.boardToolOptions}>
   <summary>Insert and canvas settings</summary>
   {controls}
  </details>
 const popupContents=<>{toolbar}{options}{context}{multiple}</>

 function chooseCategory(next:CanvasCategory){
  setCategory(next);setContextOpen(next!=='select'||!!selectedObjects.length)
  if(next==='select'){setTool('select');setPhotoPicker(false);return}
  if(next==='text'){setTool('text');if(selectedObject?.kind==='text'&&!selectedObject.locked)setTextEditing(selectedObject.id);else setSelected(null);return}
  setSelected(null);setExtendSelection(false)
  if(next==='draw')setTool('pen')
  if(next==='shapes')setTool('rectangle')
  if(next==='instruments')setTool('diagram')
  if(next==='media'){setTool('select');setPhotoPicker(true)}
 }
 const chooseCategoryRef=useRef(chooseCategory)
 chooseCategoryRef.current=chooseCategory
 useEffect(()=>{if(studioToolRequest&&!disabled)chooseCategoryRef.current(studioToolRequest.category)},[studioToolRequest,disabled])
 useEffect(()=>{if(studioZoomRequest){const z=Math.max(1,Math.min(4,studioZoomRequest.zoom));setZoom(z);if(z===1)setPan({x:0,y:0})}},[studioZoomRequest])
 useEffect(()=>{onStudioZoomChange?.(zoom)},[zoom,onStudioZoomChange])
 const textTarget=inlineTextObject??selectedObject
 const actualCategory=inlineTextObject||selectedObject?.kind==='text'&&category==='select'?'text':category
 const labContext=contextOpen||inlineTextObject?actualCategory==='text'?<>
  {textTarget?.kind==='text'?<TextFormatting object={textTarget} disabled={disabled||!!textTarget.locked} onRangeEmphasis={inlineTextObject?bit=>inlineEmphasis.current?.(bit):undefined} onChange={patch=>{
   if(newText)setNewText(o=>o?{...o,...patch}:o);else patchObject(patch)
  }}/>:<small>Click anywhere on the canvas and type.</small>}
  {selectedObject?.kind==='text'&&!inlineTextObject&&<button type="button" disabled={disabled||selectedObject.locked} onClick={()=>setTextEditing(selectedObject.id)}>Edit text on canvas</button>}
   {!inlineTextObject&&fitTextControl}
  {selectedObject?.kind==='text'&&!inlineTextObject&&<><label>Text colour<select aria-label="Text colour" value={selectedObject.color} disabled={disabled||selectedObject.locked} onChange={e=>patchObject({color:e.target.value as BoardColor})}>{BOARD_COLORS.map((c,i)=><option value={c} key={c}>{['Ink','Blue','Red','Green','Gold','Violet'][i]}</option>)}</select></label><details><summary>Text object actions</summary><div className={styles.boardTools}>
   <button type="button" disabled={disabled} aria-pressed={!!selectedObject.locked} onClick={()=>patchObject({locked:!selectedObject.locked},true)}>{selectedObject.locked?'Unlock':'Lock'}</button>
   <button type="button" disabled={disabled||selectedObject.locked} onClick={()=>patchObject({angle:(selectedObject.angle+15)%360})}>Rotate</button>
   <button type="button" disabled={disabled||selectedObject.locked} onClick={()=>layer(-1)}>Back</button><button type="button" disabled={disabled||selectedObject.locked} onClick={()=>layer(1)}>Front</button>
   <button type="button" disabled={disabled||selectedObject.locked} onClick={()=>{const o={...selectedObject,id:crypto.randomUUID().replaceAll('-',''),x:Math.min(640,selectedObject.x+8),y:Math.min(440,selectedObject.y+8)};if(commit({...doc,objects:[...doc.objects,o]}))setSelected(o.id)}}>Duplicate</button>
   <button type="button" disabled={disabled||selectedObject.locked} onClick={()=>{if(commit({...doc,objects:doc.objects.filter(o=>o.id!==selected)}))setSelected(null)}}>Delete</button>
  </div></details></>}
 </>:actualCategory==='draw'?<>
  {(['pen','highlighter','erase'] as const).map(k=><button key={k} type="button" aria-pressed={tool===k} disabled={disabled} onClick={()=>setTool(k)}>{k==='pen'?'Pen':k==='highlighter'?'Highlighter':'Eraser'}</button>)}
  <label>Colour<select aria-label="Pen colour" value={color} onChange={e=>setColor(e.target.value as BoardColor)}>{BOARD_COLORS.map((c,i)=><option value={c} key={c}>{['Ink','Blue','Red','Green','Gold','Violet'][i]}</option>)}</select></label>
  <label>Width<select aria-label="Pen width" value={width} onChange={e=>setWidth(+e.target.value)}>{[1,3,5,8,12].map(n=><option key={n}>{n}</option>)}</select></label>
 </>:actualCategory==='shapes'?<>{shapeTools.map(([k,label,Icon])=><button type="button" key={k} aria-label={label} aria-pressed={tool===k} disabled={disabled} onClick={()=>setTool(k)}><Icon size={18}/></button>)}</>:actualCategory==='instruments'?<>
  <select aria-label="Adjustable teaching tool" value={demoKind} disabled={disabled} onChange={e=>setDemoKind(e.target.value as DemoKind)}><TeachingModelOptions/></select><button type="button" disabled={disabled} onClick={()=>{addDemo();setCategory('select')}}>Insert tool</button>
  <select aria-label="Teaching diagram" value={diagram} disabled={disabled} onChange={e=>setDiagram(e.target.value as typeof diagram)}>{BOARD_DIAGRAMS.map(d=><option key={d} value={d}>{diagramLabel(d)}</option>)}</select><button type="button" disabled={disabled} onClick={()=>{add('diagram');setCategory('select')}}>Insert diagram</button>
 </>:actualCategory==='media'?<>{preparedPhotoControl}{photoPicker&&roomId&&roomStatus==='active'&&<LiveClassFiles roomId={roomId} status={roomStatus} teacher onInsertPhoto={disabled?undefined:id=>{addImage(id);setCategory('select')}}/>}</>:<>
  {context}{multiple}
  <details><summary>Canvas settings</summary>{settings}<div className={styles.boardTools}><button type="button" aria-label="Zoom out" onClick={()=>setZoom(v=>Math.max(1,v-.5))}>−</button><button type="button" aria-label="Fit canvas" onClick={()=>{setZoom(1);setPan({x:0,y:0})}}>{Math.round(zoom*100)}%</button><button type="button" aria-label="Zoom in" onClick={()=>setZoom(v=>Math.min(4,v+.5))}>+</button><button type="button" disabled={disabled||!doc.objects.length} onClick={()=>{if(window.confirm('Clear this draft page?'))commit({...doc,objects:[]})}}>Clear</button></div>{!doc.objects.some(o=>o.kind==='image')&&<><button type="button" onClick={()=>exportCurrent('svg')}>Export SVG</button><button type="button" onClick={()=>exportCurrent('png')}>Export PNG</button></>}</details>
  <button type="button" aria-label="Multi-select" aria-pressed={extendSelection} disabled={disabled} onClick={()=>setExtendSelection(v=>!v)}>Multi-select</button>
 </>:null

 return <div className={styles.objectBoard+(labTools?' '+labStyles.board:'')} data-lab-canvas={labTools||undefined} data-floating-tools={floatingTools||undefined}>
  {labTools?<VibeCanvasDock category={actualCategory} onCategory={next=>{if(next==='select'&&category==='select'){setContextOpen(v=>!v);return}chooseCategory(next)}} disabled={disabled} onUndo={onUndo} onRedo={onRedo} canUndo={canUndo} canRedo={canRedo} context={labContext} onClose={()=>{setContextOpen(false);setPhotoPicker(false)}} mediaAvailable={allowAdjustable&&!roomId||allowRoomPhotos&&!!roomId&&roomStatus==='active'} instrumentsAvailable={allowInstruments}/>:toolsHost?createPortal(floatingTools?popupContents:toolbar,toolsHost):floatingTools?<CanvasToolPopup label="Whiteboard tools">{popupContents}</CanvasToolPopup>:toolbar}
  <svg ref={svg} className={styles.board} role="img" aria-label="Editable drawing board" viewBox={`${160-160/zoom+pan.x} ${110-110/zoom+pan.y} ${320/zoom} ${220/zoom}`} tabIndex={disabled?undefined:0} onKeyDown={event=>{
   if(event.target!==event.currentTarget||tool!=='select'||gesture.current||disabled||!selectedObjects.length||selectedObjects.some(object=>object.locked)||event.altKey||event.ctrlKey||event.metaKey)return
   const direction=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]} as Record<string,number[]>)[event.key]
   if(!direction||!event.key.startsWith('Arrow'))return
   event.preventDefault()
   event.stopPropagation()
   const step=event.shiftKey?10:1
   commit(moveObjects(doc,selectedObjects,direction[0]*step,direction[1]*step))
  }} onCopy={copyObjects} onPaste={pasteObjects} onPointerDownCapture={startTouch} onPointerMoveCapture={moveTouch} onPointerUpCapture={endTouch} onPointerCancelCapture={endTouch} onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={cancel} onLostPointerCapture={cancel} onDoubleClick={floatingTools&&!disabled?event=>{
   const id=(event.target as Element).closest('[data-object]')?.getAttribute('data-object')
   const object=doc.objects.find(item=>item.id===id)
   if(object?.kind==='text'&&!object.locked){setTool('select');setSelected(object.id);setTextEditing(object.id);if(labTools){setCategory('text');setContextOpen(true)}}
  }:undefined}><DrawObjects doc={newText?{...doc,objects:[...doc.objects,newText]}:preview??doc} selected={selected} selection={selection} resizable={!disabled&&!extendSelection&&tool==='select'} roomId={roomId} ownerPreview={allowAdjustable||allowRoomPhotos} textEditor={inlineTextObject?{id:inlineTextObject.id,content:<InlineBoardText object={inlineTextObject} onFinish={finishInlineText} emphasisControl={inlineEmphasis}/>} :undefined} onDemoCommit={allowInstruments&&!disabled&&!extendSelection&&tool==='select'?demo=>patchObject({demo}):undefined}/><path ref={strokePreview} data-stroke-preview="" d="" fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" aria-hidden="true"/></svg>
  {!floatingTools&&!labTools&&<>{context}{multiple}</>}
  {message&&<small role="status" className={floatingTools?styles.canvasOverlayStatus:undefined}>{message}</small>}
  {!floatingTools&&!labTools&&options}
 </div>
}
