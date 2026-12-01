import { encodeBoard, decodeBoard, type BoardObject } from '@/components/live-classroom/LiveBoardProtocol'
import { validSlide, presenterNotes, studioMinutes, setStudioMinutes, type LiveSlide } from '@/components/live-classroom/LiveSlideProtocol'

type Row = Record<string, unknown>
export const record = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {}
const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v>=min && v<=max
const plain = (v: unknown): v is string => typeof v==='string' && !/^V[A-Z]+[0-9]*:/.test(v.trim())

// No implicit flattening: these are the exact supported text-only fields.
export function compatibleSlide(value: unknown, privateFields=false): LiveSlide|null {
  const x=record(value)
  if(!plain(x.title)||!plain(x.body)||!['paper','night'].includes(String(x.theme))||
     !['wide','portrait'].includes(String(x.layout))||!['normal','large'].includes(String(x.font)))return null
  const slide:LiveSlide={title:x.title,body:x.body,theme:x.theme as LiveSlide['theme'],layout:x.layout as LiveSlide['layout'],font:x.font as LiveSlide['font'],diagram:'none'}
  if(privateFields){
    if(typeof x.notes!=='string'||!plain(x.notes)||!int(x.minutes,0,120))return null
    slide.notes=x.notes
    const notes=setStudioMinutes(slide,x.minutes)
    if(notes===null)return null
    slide.notes=notes
  }
  return validSlide(slide)?slide:null
}

export function readCompatibleSlide(value: unknown){
  if(!validSlide(value))return null
  const s=value
  if(s.diagram&&s.diagram!=='none')return null
  const plainSlide={title:s.title,body:s.body,theme:s.theme??'paper',layout:s.layout??'wide',font:s.font??'normal',notes:presenterNotes(s.notes),minutes:studioMinutes(s)}
  const restored=compatibleSlide(plainSlide,true)
  // Do not open a deck as editable if resource, assessment, or other private
  // protocol metadata would be lost on save.
  return restored && (restored.notes??'')===(s.notes??'')?plainSlide:null
}

// Convert the existing V2 SVG ink coordinates into canonical pen objects.
// Preserve order and every point; reject oversize/out-of-bounds drawings.
export function encodeV2Ink(value: unknown, page: unknown, total: unknown): string {
  if(!int(page,1,30)||!int(total,page,30)||!Array.isArray(value)||value.length>40)return ''
  const objects:BoardObject[]=[]
  for(const [index,stroke] of value.entries()){
    if(!Array.isArray(stroke)||!stroke.length||stroke.length>240)return ''
    const points:number[][]=[]
    for(const pt of stroke){
      if(!Array.isArray(pt)||pt.length!==2||!int(pt[0],0,1000)||!int(pt[1],0,562))return ''
      points.push([pt[0]*320/1000,pt[1]*220/562])
    }
    const x=Math.floor(Math.min(...points.map(p=>p[0]))),y=Math.floor(Math.min(...points.map(p=>p[1])))
    const w=Math.max(1,Math.ceil(Math.max(...points.map(p=>p[0])))-x),h=Math.max(1,Math.ceil(Math.max(...points.map(p=>p[1])))-y)
    objects.push({id:'v2-ink-'+index,kind:'pen',x,y,w,h,angle:0,color:'#1865c0',stroke:2,points:points.flatMap(p=>[Math.round((p[0]-x)*1000/w),Math.round((p[1]-y)*1000/h)])})
  }
  return encodeBoard({background:'plain',objects,page,total})
}

export function decodeV2Ink(body: string){
  const board=decodeBoard(body)
  if(!board||board.background!=='plain'||board.objects.some(o=>o.kind!=='pen'||o.angle!==0||o.color!=='#1865c0'||o.stroke!==2||!o.id.startsWith('v2-ink-')))return null
  return {page:board.page,total:board.total,ink:board.objects.map(o=>{
    const points=o.points??[]
    const stroke:number[][]=[]
    for(let i=0;i<points.length;i+=2)stroke.push([Math.round((o.x+o.w*points[i]/1000)*1000/320),Math.round((o.y+o.h*points[i+1]/1000)*562/220)])
    return stroke
  })}
}
