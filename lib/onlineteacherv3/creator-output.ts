import {decodeBoard,encodeBoard} from '../../components/live-classroom/LiveBoardProtocol.ts'
import {decodeSlide,encodeSlide,visualSlidePayload,visualSlideBody,hasRoomPhotoReferences,validStudioFile,type StudioFileRef,type PublishedSlide,type LiveSlide} from '../../components/live-classroom/LiveSlideProtocol.ts'

export type CreatorScene='Canvas'|'Presenter'|'Picture in picture'|'Audio'|'Product'
export type CreatorRatio='16:9'|'9:16'
export type CreatorContent=
  | {kind:'slide';slide:PublishedSlide}
  | {kind:'board';body:string}
  | {kind:'youtube';id:string}
  | {kind:'asset';reference:StudioFileRef;title:string}
  | {kind:'local';blob:Blob;title:string}
export type CreatorFrame={enabled:boolean;ratio:CreatorRatio;scene:CreatorScene;branding:boolean;headline:string;ticker:string;content:CreatorContent|null}
const scenes:CreatorScene[]=['Canvas','Presenter','Picture in picture','Audio','Product']
const videoId=/^[A-Za-z0-9_-]{11}$/
const localMime=/^(?:image\/(?:png|jpeg|webp|gif)|application\/pdf|video\/(?:webm|mp4)|audio\/(?:webm|mp4|mpeg|ogg|wav|x-wav|aac))(?:;[a-z0-9=., -]+)?$/i
const object=(value:unknown):Record<string,unknown>|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null
const text=(value:unknown,max:number)=>typeof value==='string'?value.slice(0,max):''
export function emptyCreatorFrame(ratio:CreatorRatio='16:9'):CreatorFrame{return {enabled:false,ratio,scene:'Canvas',branding:false,headline:'',ticker:'',content:null}}
function safeBoard(value:unknown):string|null{
  if(typeof value!=='string')return null
  const doc=decodeBoard(value)
  // A standalone output must not fetch classroom-specific assets. The explicit
  // prepared-file or local-media selection uses the original owner authorization.
  if(!doc||doc.objects.some(o=>o.image))return null
  return encodeBoard(doc)||null
}
function contentOf(value:unknown):CreatorContent|null {
  const c=object(value)
  if(!c)return null
  if(c.kind==='slide'&&typeof c.body==='string'){
    const slide=decodeSlide(c.body)
    if(!slide||hasRoomPhotoReferences(slide.body))return null
    // Classroom publication intentionally removes owner-prepared images.
    // The paired creator output may render an explicitly selected owner board,
    // only when its canonical public projection exactly matches the slide.
    if(c.ownerBoard!==undefined){
      const board=safeBoard(c.ownerBoard)
      if(!board||visualSlidePayload(slide.body)===null||encodeSlide({...slide,body:visualSlideBody(board)},slide.number,slide.total)!==c.body)return null
      return {kind:'slide',slide:{...slide,body:visualSlideBody(board)}}
    }
    const visual=visualSlidePayload(slide.body)
    if(visual!==null){const board=safeBoard(visual);if(!board)return null;slide.body=visualSlideBody(board)}
    const projected=decodeSlide(encodeSlide(slide,slide.number,slide.total))
    return projected?{kind:'slide',slide:projected}:null
  }
  // Lossless plain-text fallback while the canonical Canvas shell adapter lands.
  // This is not a second editor or object renderer.
  if(c.kind==='plain-slide'){
    if(typeof c.title!=='string'||typeof c.body!=='string'||c.title.length>120||c.body.length>3878||/^(VBOARD1:|VSLIDE|VDEMO|VFILE)/.test(c.body))return null
    const slide:LiveSlide={title:c.title,body:c.body,theme:c.theme==='night'||c.theme==='ocean'||c.theme==='forest'?c.theme:'paper',layout:c.layout==='portrait'?'portrait':'wide',font:c.font==='large'?'large':'normal'}
    if(typeof c.number!=='number'||typeof c.total!=='number')return null
    const projected=decodeSlide(encodeSlide(slide,c.number,c.total))
    return projected?{kind:'slide',slide:projected}:null
  }
  if(c.kind==='board'){
    const body=safeBoard(c.body)
    return body?{kind:'board',body}:null
  }
  if(c.kind==='youtube'&&typeof c.id==='string'&&videoId.test(c.id))return {kind:'youtube',id:c.id}
  if(c.kind==='asset'&&validStudioFile(c.reference))return {kind:'asset',reference:{hash:c.reference.hash,mime:c.reference.mime},title:text(c.title,120)}
  if(c.kind==='local'&&c.blob instanceof Blob&&c.blob.size>0&&c.blob.size<=100*1024*1024&&localMime.test(c.blob.type))return {kind:'local',blob:c.blob,title:text(c.title,120)}
  return null
}
export function normalizeCreatorFrame(value:unknown):CreatorFrame|null{
  const f=object(value)
  if(!f||typeof f.enabled!=='boolean'||(f.ratio!=='16:9'&&f.ratio!=='9:16')||typeof f.scene!=='string'||!scenes.includes(f.scene as CreatorScene)||typeof f.branding!=='boolean')return null
  if(!f.enabled)return emptyCreatorFrame(f.ratio)
  const content=f.content===null?null:contentOf(f.content)
  if(f.content!==null&&!content)return null
  return {enabled:true,ratio:f.ratio,scene:f.scene as CreatorScene,branding:f.branding,headline:text(f.headline,120),ticker:text(f.ticker,160),content}
}
