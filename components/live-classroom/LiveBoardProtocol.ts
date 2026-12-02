import {validDemo,validStudioFile,type StudioFileRef,decodeDemo,decodeMultiDemo,visualSlidePayload,visualSlideBody,type SlideDiagram,type SlideDemo,type LiveSlide,studioFile,studioResource,isAssessmentBody,isPhotoBody} from './LiveSlideProtocol.ts'
export const BOARD_DIAGRAMS:readonly SlideDiagram[]=['fraction-circle','fraction-bars','number-line','ruler','protractor','coordinate-grid','counters','base-ten','clock','money','solids','handwriting','music']
export const BOARD_LIMIT=3500
export const BOARD_COLORS=['#182b3a','#1865c0','#bf3038','#167d58','#a06a05','#7e41b6'] as const
export const BOARD_KINDS=['pen','highlighter','line','rectangle','triangle','ellipse','arrow','text','diagram','image'] as const
export type BoardKind=typeof BOARD_KINDS[number]
export type BoardColor=typeof BOARD_COLORS[number]
export type PreparedBoardImage=StudioFileRef & {fit:'contain'|'cover'}
export type BoardImage={roomId:string;fileId:string;fit:'contain'|'cover'}
const assetUuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export const BOARD_TEXT_FONTS=['sans-serif','serif','monospace'] as const
export const BOARD_TEXT_ALIGNMENTS=['left','center','right'] as const
export const BOARD_TEXT_LISTS=['none','bullet','number'] as const
export type BoardTextStyle={
 bold?:boolean;italic?:boolean;underline?:boolean;size?:number
 font?:typeof BOARD_TEXT_FONTS[number]
 align?:typeof BOARD_TEXT_ALIGNMENTS[number]
 list?:typeof BOARD_TEXT_LISTS[number]
}
export type BoardTextRun=[start:number,end:number,emphasis:number]
export function boardTextEmphasis(style?:BoardTextStyle):number{
 return Number(!!style?.bold)|Number(!!style?.italic)<<1|Number(!!style?.underline)<<2
}
export function boardTextMarks(text:string,style?:BoardTextStyle,runs?:BoardTextRun[]):number[]{
 const marks=Array.from(text,()=>boardTextEmphasis(style))
 for(const [start,end,emphasis] of runs??[])marks.fill(emphasis,start,end)
 return marks
}
export function boardTextRuns(marks:number[],base:number):BoardTextRun[]|undefined{
 const runs:BoardTextRun[]=[]
 for(let start=0;start<marks.length;){
  let end=start+1
  while(end<marks.length&&marks[end]===marks[start])end++
  if(marks[start]!==base)runs.push([start,end,marks[start]])
  start=end
 }
 return runs.length?runs:undefined
}
export type BoardObject={id:string;kind:BoardKind;x:number;y:number;w:number;h:number;angle:number;color:BoardColor;stroke:number;locked?:boolean;groupId?:string;points?:number[];text?:string;diagram?:SlideDiagram;demo?:SlideDemo;image?:BoardImage;preparedImage?:PreparedBoardImage;textStyle?:BoardTextStyle;textRuns?:BoardTextRun[]}
export type BoardDocument={background:'plain'|'grid'|'ruled';objects:BoardObject[];page:number;total:number}
const PREFIX='VBOARD1:'
const integer=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=min&&n<=max
export function emptyBoard(page=1,total=1):BoardDocument{return {background:'plain',objects:[],page,total}}
export function validBoardObject(o:unknown):o is BoardObject {
 if(!o||typeof o!=='object')return false
 const x=o as BoardObject
 if(typeof x.id!=='string'||!/^[-a-zA-Z0-9]{1,40}$/.test(x.id)||!BOARD_KINDS.includes(x.kind)||!integer(x.x,-320,640)||!integer(x.y,-220,440)||!integer(x.w,1,640)||!integer(x.h,1,440)||!integer(x.angle,0,359)||!BOARD_COLORS.includes(x.color)||!integer(x.stroke,1,12)||(x.locked!==undefined&&typeof x.locked!=='boolean'))return false
 if(x.groupId!==undefined&&(typeof x.groupId!=='string'||!/^[-a-zA-Z0-9]{1,40}$/.test(x.groupId)))return false
 const path=['pen','highlighter','line','arrow'].includes(x.kind)
 if(path){if(!Array.isArray(x.points)||x.points.length<2||x.points.length>480||x.points.length%2!==0||!x.points.every(n=>integer(n,0,1000)))return false}
 else if(x.points!==undefined)return false
 if(x.kind==='text'){if(typeof x.text!=='string'||!x.text.trim()||x.text.length>180)return false}else if(x.text!==undefined)return false
 if(x.textRuns!==undefined){
  if(x.kind!=='text'||!x.text||!Array.isArray(x.textRuns)||!x.textRuns.length||x.textRuns.length>180)return false
  const size=Array.from(x.text).length
  let previous=0
  for(const run of x.textRuns){
   if(!Array.isArray(run)||run.length!==3||!integer(run[0],previous,size-1)||!integer(run[1],run[0]+1,size)||!integer(run[2],0,7))return false
   previous=run[1]
  }
 }
 if(x.textStyle!==undefined){
  const style=x.textStyle
  if(x.kind!=='text'||!style||typeof style!=='object'||Array.isArray(style))return false
  if(!Object.keys(style).every(key=>['bold','italic','underline','size','font','align','list'].includes(key)))return false
  if([style.bold,style.italic,style.underline].some(flag=>flag!==undefined&&typeof flag!=='boolean'))return false
  if(style.size!==undefined&&!integer(style.size,10,40))return false
  if(style.font!==undefined&&!BOARD_TEXT_FONTS.includes(style.font))return false
  if(style.align!==undefined&&!BOARD_TEXT_ALIGNMENTS.includes(style.align))return false
  if(style.list!==undefined&&!BOARD_TEXT_LISTS.includes(style.list))return false
 }
 if(x.kind==='diagram'){
  if(x.demo!==undefined){if(!validDemo(x.demo)||x.diagram!==undefined)return false}
  else if(!x.diagram||x.diagram==='none'||!BOARD_DIAGRAMS.includes(x.diagram))return false
 }else if(x.diagram!==undefined||x.demo!==undefined)return false
 if(x.kind==='image'){
  const image=x.image,prepared=x.preparedImage
  if(prepared!==undefined)return image===undefined&&validStudioFile(prepared)&&prepared.mime!=='application/pdf'&&(prepared.fit==='contain'||prepared.fit==='cover')
  if(!image||typeof image.roomId!=='string'||!assetUuid.test(image.roomId)||typeof image.fileId!=='string'||!assetUuid.test(image.fileId)||(image.fit!=='contain'&&image.fit!=='cover'))return false
 }else if(x.image!==undefined||x.preparedImage!==undefined)return false
 return true
}
export function validBoard(d:unknown):d is BoardDocument{
 if(!d||typeof d!=='object')return false
 const x=d as BoardDocument
 return ['plain','grid','ruled'].includes(x.background)&&integer(x.page,1,30)&&integer(x.total,x.page,30)&&Array.isArray(x.objects)&&x.objects.length<=40&&x.objects.every(validBoardObject)&&new Set(x.objects.map(o=>o.id)).size===x.objects.length
}
export function encodeBoard(d:BoardDocument):string{
 if(!validBoard(d))return ''
 const objects=d.objects.map(o=>({id:o.id,kind:o.kind,x:o.x,y:o.y,w:o.w,h:o.h,angle:o.angle,color:o.color,stroke:o.stroke,locked:o.locked===true||undefined,groupId:o.groupId,points:o.points,text:o.text,textStyle:o.textStyle,textRuns:o.textRuns,diagram:o.diagram,preparedImage:o.preparedImage?{hash:o.preparedImage.hash,mime:o.preparedImage.mime,fit:o.preparedImage.fit}:undefined,image:o.image?{roomId:o.image.roomId,fileId:o.image.fileId,fit:o.image.fit}:undefined,demo:o.demo?{kind:o.demo.kind,a:o.demo.a,b:o.demo.b}:undefined}))
 const body=PREFIX+JSON.stringify({background:d.background,objects,page:d.page,total:d.total})
 return body.length<=BOARD_LIMIT?body:''
}
export function decodeBoard(value:string):BoardDocument|null{
 if(!value.startsWith(PREFIX)||value.length>BOARD_LIMIT)return null
 try{const d:unknown=JSON.parse(value.slice(PREFIX.length));if(!validBoard(d))return null;return {background:d.background,objects:d.objects,page:d.page,total:d.total}}catch{return null}
}
export function boardFromLegacy(value:string,page=1,total=1):BoardDocument|null{
 const d=decodeBoard(value);if(d)return {...d,page,total}
 if(!value.trim())return emptyBoard(page,total)
 const objects:BoardObject[]=[]
 for(const [i,line] of value.split('|').entries()){
  const samples=line.split(';').map(sample=>sample.trim()).filter(Boolean)
  if(!samples.length)continue
  if(objects.length>=40||samples.length>240||samples.some(sample=>!/^\d{1,3},\d{1,3}$/.test(sample)))return null
  const points=samples.map(sample=>sample.split(',').map(Number))
  if(points.some(([x,y])=>x>320||y>220))return null
  const x=Math.min(...points.map(p=>p[0])),y=Math.min(...points.map(p=>p[1])),w=Math.max(1,...points.map(p=>p[0]-x)),h=Math.max(1,...points.map(p=>p[1]-y))
  objects.push({id:'legacy-'+i,kind:'pen',x,y,w,h,angle:0,color:BOARD_COLORS[0],stroke:3,points:points.flatMap(p=>[Math.round((p[0]-x)*1000/w),Math.round((p[1]-y)*1000/h)])})
 }
 return objects.length?{background:'plain',objects,page,total}:null
}

/** A live reveal publishes only the visible object prefix. Hidden objects are
 * omitted, never sent to learner clients. Order is the teacher's layer order. */
export function revealBoard(value:string,count:number):string{
 const doc=decodeBoard(value)
 if(!doc||!Number.isInteger(count)||count<0||count>doc.objects.length)return ''
 return encodeBoard({...doc,objects:doc.objects.slice(0,count)})
}
export function boardRevealCount(full:string,shared:string):number|null{
 const d=decodeBoard(full),s=decodeBoard(shared)
 if(!d||!s||s.objects.length>d.objects.length)return null
 return revealBoard(full,s.objects.length)===encodeBoard(s)?s.objects.length:null
}

export function nextBoardDemoPosition(objects:readonly BoardObject[]):{x:number;y:number}{
 const index=objects.filter(object=>object.demo).length
 return {x:5+(index%2)*155,y:35+(Math.floor(index/2)%2)*90}
}

/** Convert a selected slide without replacing existing content. Unsupported
 * resources and oversized slides remain unchanged. Adjustable objects are
 * used in visual slides, not the legacy board RPC. */
export function composeVisualSlide(body:string,extra:SlideDemo|undefined,makeId:()=>string):string|null{
 const visual=visualSlidePayload(body),single=decodeDemo(body),multi=decodeMultiDemo(body)
 const doc=visual!==null?decodeBoard(visual):emptyBoard()
 if(!doc)return null
 const objects=[...doc.objects]
 const add=(demo:SlideDemo)=>{
  objects.push({id:makeId(),kind:'diagram',...nextBoardDemoPosition(objects),w:150,h:85,angle:0,color:BOARD_COLORS[0],stroke:3,demo})
 }
 if(visual===null){
  if(single)add(single)
  else if(multi)multi.forEach(v=>add(v.demo))
  else if(body.trim()){
   if(/^VSLIDE[A-Z0-9]*:/.test(body))return null
   const lines=body.split('\n').filter(line=>line.trim())
   if(lines.length>4||lines.some(line=>line.length>180))return null
   lines.forEach((line,i)=>objects.push({id:makeId(),kind:'text',x:12,y:8+i*20,w:296,h:18,angle:0,color:BOARD_COLORS[0],stroke:3,text:line}))
  }
 }
 if(extra){if(!validDemo(extra))return null;add(extra)}
 const encoded=encodeBoard({...doc,page:1,total:1,objects})
 return encoded?visualSlideBody(encoded):null
}

export function slideBoardImages(body:string):BoardImage[]{
 const payload=visualSlidePayload(body)
 return payload===null?[]:decodeBoard(payload)?.objects.flatMap(object=>object.image?[object.image]:[])??[]
}

export function slidePreparedImages(body:string):PreparedBoardImage[]{
 const payload=visualSlidePayload(body)
 return payload===null?[]:decodeBoard(payload)?.objects.flatMap(object=>object.preparedImage?[object.preparedImage]:[])??[]
}

export function boardPreparedImages(pages:readonly string[]):PreparedBoardImage[]{
 return pages.flatMap(value=>decodeBoard(value)?.objects.flatMap(object=>object.preparedImage?[object.preparedImage]:[])??[])
}

/** Copy editable teaching objects without losing protected source or asset references. */
export function resourceInsertObjects(source:LiveSlide,makeId:()=>string):BoardObject[]|null{
 if(studioFile(source)||studioResource(source)||isAssessmentBody(source.body)||isPhotoBody(source.body)||source.diagram&&source.diagram!=='none')return null
 const raw=visualSlidePayload(source.body)
 const converted=raw??visualSlidePayload(composeVisualSlide(source.body,undefined,makeId)??'')
 const scene=converted===null?null:decodeBoard(converted)
 if(!scene||scene.objects.some(o=>o.kind==='image'))return null
 const objects=scene.objects.map(o=>({...o}))
 if(source.title.trim()){
  if(objects.some(o=>o.y<0||o.y+o.h+24>220))return null
  objects.forEach(o=>{o.y+=24})
  objects.unshift({id:makeId(),kind:'text',x:12,y:4,w:296,h:18,angle:0,color:BOARD_COLORS[0],stroke:3,text:source.title.trim(),textStyle:{bold:true}})
 }
 return objects.length&&objects.every(validBoardObject)?objects:null
}
export function appendResourceObjects(destination:BoardDocument,source:LiveSlide,makeId:()=>string):string|null{
 const copied=resourceInsertObjects(source,makeId)
 if(!copied||destination.objects.length+copied.length>40)return null
 const bounds=(o:BoardObject)=>{const rad=o.angle*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));const w=o.w*c+o.h*s,h=o.w*s+o.h*c;return {left:o.x+o.w/2-w/2,right:o.x+o.w/2+w/2,top:o.y+o.h/2-h/2,bottom:o.y+o.h/2+h/2}}
 const boxes=copied.map(bounds),left=Math.min(...boxes.map(b=>b.left)),top=Math.min(...boxes.map(b=>b.top)),right=Math.max(...boxes.map(b=>b.right)),bottom=Math.max(...boxes.map(b=>b.bottom))
 const existing=destination.objects.map(bounds),groupIds=new Map<string,string>()
 const clones=copied.map(o=>{if(o.groupId&&!groupIds.has(o.groupId))groupIds.set(o.groupId,makeId());return {...o,id:makeId(),groupId:o.groupId?groupIds.get(o.groupId):undefined}})
 for(let y=4;y+bottom-top<=216;y+=8)for(let x=4;x+right-left<=316;x+=8){
  const dx=Math.round(x-left),dy=Math.round(y-top),box={left:left+dx,right:right+dx,top:top+dy,bottom:bottom+dy}
  if(existing.some(b=>b.left<box.right+3&&b.right>box.left-3&&b.top<box.bottom+3&&b.bottom>box.top-3))continue
  const encoded=encodeBoard({...destination,objects:[...destination.objects,...clones.map(o=>({...o,x:o.x+dx,y:o.y+dy}))]})
  if(encoded)return encoded
 }
 return null
}
