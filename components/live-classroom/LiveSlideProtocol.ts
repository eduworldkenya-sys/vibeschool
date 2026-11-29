import {TEACHING_TOOL_MODELS,teachingToolModel} from './TeachingToolModels.mjs'

export const SLIDE_DIAGRAMS = ['none','fraction-circle','fraction-bars','number-line','ruler','protractor','coordinate-grid','counters','base-ten','clock','money','solids','handwriting','music'] as const
export const SLIDE_THEMES = ['paper','ocean','forest','night'] as const
export type SlideDiagram = typeof SLIDE_DIAGRAMS[number]
export type SlideTheme = typeof SLIDE_THEMES[number]
export type LiveSlide = {title:string;body:string;diagram?:SlideDiagram;theme?:SlideTheme;layout?:'wide'|'portrait';font?:'normal'|'large';notes?:string}
export type PublishedSlide = Omit<LiveSlide,'notes'> & {number:number;total:number}
const prefix='VSLIDE1:'
export function validSlide(s:unknown):s is LiveSlide {
 if(!s||typeof s!=='object')return false
 const x=s as LiveSlide
 return typeof x.title==='string'&&x.title.length<=120&&typeof x.body==='string'&&x.body.length<=3878&&(!isDemoBody(x.body)||decodeDemo(x.body)!==null)&&(!isAssessmentBody(x.body)||decodeAssessment(x.body)!==null)&&(!isPhotoBody(x.body)||decodePhotoSlide(x.body)!==null)&&(!isMultiDemoBody(x.body)||decodeMultiDemo(x.body)!==null)
 &&(x.diagram===undefined||SLIDE_DIAGRAMS.includes(x.diagram))&&(x.theme===undefined||SLIDE_THEMES.includes(x.theme))
 &&(x.layout===undefined||x.layout==='wide'||x.layout==='portrait')&&(x.font===undefined||x.font==='normal'||x.font==='large')
 &&(x.notes===undefined||(typeof x.notes==='string'&&x.notes.length<=2000))
}
export function encodeSlide(s:LiveSlide,number:number,total:number):string {
 if(!validSlide(s)||!Number.isInteger(number)||!Number.isInteger(total)||number<1||number>total||total>30||(!s.title.trim()&&!s.body.trim()&&(!s.diagram||s.diagram==='none')))return ''
 // Construct an explicit public projection. Private presenter notes never enter the RPC.
 const body=prefix+JSON.stringify({title:s.title.trim(),body:publicSlideBody(s.body.trim()),diagram:s.diagram??'none',theme:s.theme??'paper',layout:s.layout??'wide',font:s.font??'normal',number,total})
 return body.length<=4000?body:''
}
export function decodeSlide(body:string):PublishedSlide|null {
 if(!body.startsWith(prefix)||body.length>4000)return null
 try{
  const raw:unknown=JSON.parse(body.slice(prefix.length))
  if(!validSlide(raw)||raw.notes!==undefined||publicSlideBody(raw.body)!==raw.body)return null
  const x=raw as PublishedSlide
  if(!Number.isInteger(x.number)||!Number.isInteger(x.total)||x.number<1||x.total>30||x.number>x.total)return null
  return {title:x.title,body:x.body,diagram:x.diagram,theme:x.theme,layout:x.layout,font:x.font,number:x.number,total:x.total}
 }catch{return null}
}
export function diagramLabel(d:SlideDiagram|DemoKind){return teachingToolModel(d)?.label??(d==='none'?'Text only':d.replaceAll('-',' ').replace(/^./,s=>s.toUpperCase()))}

/** Find a publishable neighbour without exposing unsaved or invalid content.
 * Empty draft placeholders are skipped, but the published numbering is retained.
 * A changed deck must be explicitly presented again before navigation resumes.
 */
export function adjacentSlide(deck: readonly LiveSlide[], current: PublishedSlide, direction: -1 | 1): number | null {
 if(deck.length!==current.total || current.number<1 || current.number>deck.length)return null
 const active=deck[current.number-1]
 if(!active)return null
 const encoded=encodeSlide(active,current.number,deck.length)
 if(!encoded)return null
 const canonical=decodeSlide(encoded)
 if(!canonical || JSON.stringify(canonical)!==JSON.stringify(current))return null
 for(let i=current.number-1+direction;i>=0&&i<deck.length;i+=direction){
  if(encodeSlide(deck[i],i+1,deck.length))return i
 }
 return null
}


export const MAX_DECK_FILE_BYTES=512_000
export type PortableDeck={format:'vibeschool-slides';version:1;title:string;slides:LiveSlide[]}
const allowed=new Set(['title','body','diagram','theme','layout','font','notes'])

function projectSlide(s:LiveSlide,includeNotes:boolean):LiveSlide {
 return {title:s.title,body:s.body,...(s.diagram!==undefined?{diagram:s.diagram}:{}),...(s.theme!==undefined?{theme:s.theme}:{}),...(s.layout!==undefined?{layout:s.layout}:{}),...(s.font!==undefined?{font:s.font}:{}),...(includeNotes&&s.notes!==undefined?{notes:s.notes}:{})}
}
function checkedDeck(title:unknown,slides:unknown,includeNotes:boolean):PortableDeck {
 if(typeof title!=='string'||!title.trim()||title.length>120)throw Error('Presentation name must contain 1–120 characters.')
 if(!Array.isArray(slides)||slides.length<1||slides.length>30)throw Error('A presentation must contain 1–30 slides.')
 const cleaned=slides.map((slide:unknown,i:number)=>{
  if(!validSlide(slide)||Object.keys(slide).some(k=>!allowed.has(k)))throw Error('Invalid slide '+(i+1)+'.')
  if(hasRoomPhotoReferences(slide.body))throw Error('Room-specific photos cannot be transferred to another presentation. Remove photo slides first.')
  return projectSlide(slide,includeNotes)
 })
 // Match the server deck budget conservatively and reject content that
 // cannot be broadcast within the existing public slide protocol.
 if(new TextEncoder().encode(JSON.stringify(cleaned)).length>170_000)throw Error('Presentation is too large.')
 for(const [i,s] of cleaned.entries()){
  const blank=!s.title.trim()&&!s.body.trim()&&(!s.diagram||s.diagram==='none')
  if(!blank&&!encodeSlide(s,i+1,cleaned.length))throw Error('Slide '+(i+1)+' is too large to present.')
 }
 return {format:'vibeschool-slides',version:1,title:title.trim(),slides:cleaned}
}
export function exportDeck(title:string,slides:LiveSlide[],includeNotes=false):string{
 return JSON.stringify(checkedDeck(title,slides,includeNotes),null,2)
}
export function importDeck(source:string):PortableDeck{
 if(new TextEncoder().encode(source).length>MAX_DECK_FILE_BYTES)throw Error('Presentation file is too large.')
 let data:unknown
 try{data=JSON.parse(source)}catch{throw Error('Invalid VibeSchool presentation file.')}
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid presentation.')
 const record=data as Record<string,unknown>
 if(record.format!=='vibeschool-slides'||record.version!==1||Object.keys(record).some(k=>!['format','version','title','slides'].includes(k)))throw Error('Unsupported presentation format.')
 return checkedDeck(record.title,record.slides,true)
}

/** A visual slide is a versioned body variant, not a new database column.
 * The embedded board uses the existing public drawing protocol. Existing
 * text-only slides and private notes remain unchanged.
 */
const VISUAL_SLIDE_PREFIX='VSLIDEVIS1:'
export function visualSlidePayload(body:string):string|null{
 return body.startsWith(VISUAL_SLIDE_PREFIX)?body.slice(VISUAL_SLIDE_PREFIX.length):null
}
export function visualSlideBody(board:string):string{
 return VISUAL_SLIDE_PREFIX+board
}
// Private Studio references are materialized before sharing. Defense in depth
// keeps them out of public payloads even when callers encode a draft directly.
function publicSlideBody(body:string):string{
 const payload=visualSlidePayload(body)
 if(!payload?.startsWith('VBOARD1:'))return body
 try{
  const board=JSON.parse(payload.slice('VBOARD1:'.length))
  if(!Array.isArray(board?.objects))return ''
  const publicObjects=board.objects.filter((object:unknown)=>!object||typeof object!=='object'||!Object.prototype.hasOwnProperty.call(object,'preparedImage'))
  if(publicObjects.length===board.objects.length)return body
  board.objects=publicObjects
  return visualSlideBody('VBOARD1:'+JSON.stringify(board))
 }catch{return ''}
}
export function hasRoomPhotoReferences(body:string):boolean{
 if(isPhotoBody(body))return true
 const board=visualSlidePayload(body)
 if(!board?.startsWith('VBOARD1:')||board.length>3500)return false
 try{
  const objects=JSON.parse(board.slice('VBOARD1:'.length))?.objects
  return Array.isArray(objects)&&objects.some(object=>object?.kind==='image')
 }catch{return false}
}


export type DemoKind=keyof typeof TEACHING_TOOL_MODELS|'clock'|'fraction-circle'|'fraction-bars'|'number-line'|'ruler'|'coordinate-grid'|'protractor'|'electric-circuit'|'lever-balance'|'map-scale'
export type SlideDemo={kind:DemoKind;a:number;b:number}
const DEMO_PREFIX='VSLIDEDEMO1:'
export const DEMO_RANGES:Record<DemoKind,{a:[number,number];b:[number,number];labels:[string,string];initial:[number,number]}>={
 ...TEACHING_TOOL_MODELS,
 clock:{a:[1,12],b:[0,59],labels:['Hour','Minute'],initial:[3,30]},
 'fraction-circle':{a:[0,12],b:[1,12],labels:['Shaded parts','Total parts'],initial:[2,4]},
 'fraction-bars':{a:[0,12],b:[1,12],labels:['Shaded parts','Total parts'],initial:[2,4]},
 'number-line':{a:[-10,10],b:[-10,10],labels:['Start','End'],initial:[-3,4]},
 ruler:{a:[0,10],b:[0,10],labels:['Start (cm)','End (cm)'],initial:[2,7]},
 'coordinate-grid':{a:[-4,4],b:[-4,4],labels:['x','y'],initial:[2,3]},
 protractor:{a:[0,180],b:[0,0],labels:['Angle (degrees)','Unused'],initial:[60,0]},
 'electric-circuit':{a:[0,1],b:[1,3],labels:['Switch (0 open, 1 closed)','Cells'],initial:[0,1]},
 'lever-balance':{a:[1,10],b:[1,10],labels:['Left force (N)','Right force (N)'],initial:[6,4]},
 'map-scale':{a:[1,12],b:[1,10],labels:['Map distance (cm)','Scale (km per cm)'],initial:[5,2]}
}
function isShadedFraction(kind:DemoKind){return kind==='fraction-circle'||kind==='fraction-bars'}
export function validDemo(value:unknown):value is SlideDemo {
 if(!value||typeof value!=='object'||Array.isArray(value))return false
 const d=value as SlideDemo
 if(!Object.prototype.hasOwnProperty.call(DEMO_RANGES,d.kind)||Object.keys(d).some(k=>!['kind','a','b'].includes(k)))return false
 const r=DEMO_RANGES[d.kind]
 return Number.isInteger(d.a)&&d.a>=r.a[0]&&d.a<=r.a[1]&&Number.isInteger(d.b)&&d.b>=r.b[0]&&d.b<=r.b[1]&&(!isShadedFraction(d.kind)||d.a<=d.b)
}
export function isDemoBody(body:string):boolean{return body.startsWith(DEMO_PREFIX)}
export function decodeDemo(body:string):SlideDemo|null{
 if(!isDemoBody(body)||body.length>200)return null
 try{const d:unknown=JSON.parse(body.slice(DEMO_PREFIX.length));return validDemo(d)?{kind:d.kind,a:d.a,b:d.b}:null}catch{return null}
}
export function encodeDemo(d:SlideDemo):string{return validDemo(d)?DEMO_PREFIX+JSON.stringify({kind:d.kind,a:d.a,b:d.b}):''}
export function defaultDemo(kind:DemoKind):SlideDemo{
 const [a,b]=DEMO_RANGES[kind].initial;return {kind,a,b}
}
export function changeDemo(d:SlideDemo,field:'a'|'b',value:number):SlideDemo{
 const range=DEMO_RANGES[d.kind][field]
 if(!Number.isFinite(value))return d
 const next={...d,[field]:Math.min(range[1],Math.max(range[0],Math.round(value)))}
 if(isShadedFraction(next.kind))next.a=Math.min(next.a,next.b)
 return next
}
export function buildTextRevealSlides(slide:LiveSlide,available:number):LiveSlide[]{
 if(isDemoBody(slide.body)||isMultiDemoBody(slide.body)||isAssessmentBody(slide.body)||isPhotoBody(slide.body)||visualSlidePayload(slide.body)!==null)return []
 const lines=slide.body.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
 if(lines.length<2||lines.length>available||lines.length>30)return []
 const steps=lines.map((_,i)=>({...slide,body:lines.slice(0,i+1).join('\n')}))
 return steps.every((s,i)=>Boolean(encodeSlide(s,i+1,steps.length)))?steps:[]
}

export type SlideAssessment={kind:'quiz'|'poll';question:string;options:string[]}
const ASSESSMENT_PREFIX='VSLIDEASK1:'
export function isAssessmentBody(body:string):boolean{return body.startsWith(ASSESSMENT_PREFIX)}
export function validAssessment(value:unknown):value is SlideAssessment{
 if(!value||typeof value!=='object'||Array.isArray(value))return false
 const a=value as SlideAssessment
 return Object.keys(a).every(k=>['kind','question','options'].includes(k))&&(a.kind==='quiz'||a.kind==='poll')&&typeof a.question==='string'&&!!a.question.trim()&&a.question.length<=500&&!/[\r\n]/.test(a.question)&&Array.isArray(a.options)&&a.options.length>=2&&a.options.length<=6&&a.options.every(o=>typeof o==='string'&&!!o.trim()&&o.length<=140&&!/[\r\n]/.test(o))&&new Set(a.options.map(o=>o.trim().toLowerCase())).size===a.options.length
}
export function decodeAssessment(body:string):SlideAssessment|null{
 if(!isAssessmentBody(body)||body.length>2000)return null
 try{const v:unknown=JSON.parse(body.slice(ASSESSMENT_PREFIX.length));return validAssessment(v)?{kind:v.kind,question:v.question,options:v.options}:null}catch{return null}
}
export function encodeAssessment(a:SlideAssessment):string{return validAssessment(a)?ASSESSMENT_PREFIX+JSON.stringify({kind:a.kind,question:a.question.trim(),options:a.options.map(o=>o.trim())}):''}
export function assessmentPrompt(a:SlideAssessment):string{return a.question.trim()+'\n'+a.options.map((o,i)=>String.fromCharCode(65+i)+'. '+o.trim()).join('\n')}

export type SlidePhoto={id:string;x:number;y:number;w:number;h:number;fit:'contain'|'cover'}
export type PhotoSlide={roomId:string;photos:SlidePhoto[]}
const PHOTO_PREFIX='VSLIDEPHOTO1:'
const photoUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function isPhotoBody(body:string):boolean{return body.startsWith(PHOTO_PREFIX)}
function validPhoto(v:unknown):v is SlidePhoto{
 if(!v||typeof v!=='object'||Array.isArray(v))return false
 const o=v as SlidePhoto
 return Object.keys(o).every(k=>['id','x','y','w','h','fit'].includes(k))&&typeof o.id==='string'&&photoUuid.test(o.id)&&[o.x,o.y,o.w,o.h].every(Number.isInteger)&&o.x>=0&&o.y>=0&&o.w>=20&&o.h>=20&&o.x+o.w<=100&&o.y+o.h<=100&&(o.fit==='contain'||o.fit==='cover')
}
function validPhotoSlide(v:unknown):v is PhotoSlide{
 if(!v||typeof v!=='object'||Array.isArray(v))return false
 const d=v as PhotoSlide
 return Object.keys(d).every(k=>['roomId','photos'].includes(k))&&typeof d.roomId==='string'&&photoUuid.test(d.roomId)&&Array.isArray(d.photos)&&d.photos.length>=1&&d.photos.length<=4&&d.photos.every(validPhoto)&&new Set(d.photos.map(p=>p.id)).size===d.photos.length
}
export function decodePhotoSlide(body:string):PhotoSlide|null{
 if(!isPhotoBody(body)||body.length>1500)return null
 try{const d:unknown=JSON.parse(body.slice(PHOTO_PREFIX.length));return validPhotoSlide(d)?{roomId:d.roomId,photos:d.photos.map(p=>({id:p.id,x:p.x,y:p.y,w:p.w,h:p.h,fit:p.fit}))}:null}catch{return null}
}
export function encodePhotoSlide(d:PhotoSlide):string{
 if(!validPhotoSlide(d))return ''
 return PHOTO_PREFIX+JSON.stringify({roomId:d.roomId,photos:d.photos.map(p=>({id:p.id,x:p.x,y:p.y,w:p.w,h:p.h,fit:p.fit}))})
}
export function updatePhoto(p:SlidePhoto,patch:Partial<Pick<SlidePhoto,'x'|'y'|'w'|'h'|'fit'>>):SlidePhoto{
 const n={...p,...patch}
 const bound=(v:number,min:number,max:number,fallback:number)=>Number.isFinite(v)?Math.min(max,Math.max(min,Math.round(v))):fallback
 n.w=bound(n.w,20,100,p.w);n.h=bound(n.h,20,100,p.h)
 n.x=bound(n.x,0,100-n.w,p.x);n.y=bound(n.y,0,100-n.h,p.y)
 return validPhoto(n)?n:p
}

/** Private preparation stays in the existing owner-only notes field. The public
 * projection never includes this field. Bind answers to the exact question body
 * so editing a question cannot silently reuse a stale answer key. */
const PRIVATE_ASSESSMENT_PREFIX='VSLIDENOTES1:'
export type StudioResourceRef={id:string;version:string;page:number}
export const STUDIO_FILE_TYPES=['application/pdf','image/jpeg','image/png','image/webp'] as const
export type StudioFileRef={hash:string;mime:typeof STUDIO_FILE_TYPES[number]}
export function validStudioFile(value:unknown):value is StudioFileRef{if(!value||typeof value!=='object')return false;const f=value as StudioFileRef;return typeof f.hash==='string'&&/^[0-9a-f]{64}$/.test(f.hash)&&STUDIO_FILE_TYPES.includes(f.mime)}
type PrivateSlideNotes={text:string;activity?:string;assessment?:{body:string;option:number;explanation:string};minutes?:number;resource?:StudioResourceRef;file?:StudioFileRef}
const validMinutes=(n:unknown):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=120
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
function validStudioResource(r:unknown):r is StudioResourceRef{if(!r||typeof r!=='object')return false;const v=r as StudioResourceRef;return uuid(v.id)&&uuid(v.version)&&Number.isInteger(v.page)&&v.page>=0&&v.page<30}
function unpackNotes(notes:string|undefined):PrivateSlideNotes{
 const value=notes??''
 if(!value.startsWith(PRIVATE_ASSESSMENT_PREFIX))return {text:value}
 try{
  const n:unknown=JSON.parse(value.slice(PRIVATE_ASSESSMENT_PREFIX.length))
  if(!n||typeof n!=='object')return {text:value}
  const obj=n as PrivateSlideNotes
  if(typeof obj.text!=='string')return {text:value}
  const base:PrivateSlideNotes={text:obj.text,...(validStudioFile(obj.file)?{file:{hash:obj.file.hash,mime:obj.file.mime}}:{}),...(validMinutes(obj.minutes)?{minutes:obj.minutes}:{}),...(validStudioResource(obj.resource)?{resource:{id:obj.resource.id,version:obj.resource.version,page:obj.resource.page}}:{})}
  if(typeof obj.activity==='string'&&decodeAssessment(obj.activity))base.activity=obj.activity
  const a=obj.assessment
  const question=a&&typeof a.body==='string'?decodeAssessment(a.body):null
  if(!a||!question||question.kind!=='quiz'||!Number.isInteger(a.option)||a.option<0||a.option>=question.options.length||typeof a.explanation!=='string')return base
  return {...base,assessment:{body:a.body,option:a.option,explanation:a.explanation}}
 }catch{return {text:value}}
}
function packNotes(value:PrivateSlideNotes):string|null{
 const n=value.activity||value.assessment||value.minutes||value.resource||value.file?PRIVATE_ASSESSMENT_PREFIX+JSON.stringify(value):value.text
 return n.length<=2000?n:null
}
export function presenterNotes(notes:string|undefined):string{return unpackNotes(notes).text}
export function studioFile(slide:LiveSlide):StudioFileRef|undefined{return unpackNotes(slide.notes).file}
export function setStudioFile(slide:LiveSlide,file:StudioFileRef):string|null{return validStudioFile(file)?packNotes({...unpackNotes(slide.notes),file}):null}
export function studioMinutes(slide:LiveSlide):number{return unpackNotes(slide.notes).minutes??0}
export function setStudioMinutes(slide:LiveSlide,minutes:number):string|null{if(minutes!==0&&!validMinutes(minutes))return null;return packNotes({...unpackNotes(slide.notes),minutes:minutes||undefined})}
export function studioResource(slide:LiveSlide):StudioResourceRef|undefined{return unpackNotes(slide.notes).resource}
export function setStudioResource(slide:LiveSlide,resource:StudioResourceRef):string|null{return validStudioResource(resource)?packNotes({...unpackNotes(slide.notes),resource}):null}
export function setPresenterNotes(notes:string|undefined,text:string):string|null{return packNotes({...unpackNotes(notes),text})}
export function slideAssessment(slide:LiveSlide):SlideAssessment|null{
 const activity=unpackNotes(slide.notes).activity
 return decodeAssessment(slide.body)??(activity?decodeAssessment(activity):null)
}
export function setSlideActivity(slide:LiveSlide,body:string|null):string|null{
 if(isAssessmentBody(slide.body)||(body!==null&&!decodeAssessment(body)))return null
 const notes=unpackNotes(slide.notes)
 return packNotes({...notes,activity:body??undefined,assessment:notes.activity===body?notes.assessment:undefined})
}
export function preparedAssessment(slide:LiveSlide):{option:number;explanation:string;answer:string}|null{
 const notes=unpackNotes(slide.notes),a=notes.assessment
 const body=isAssessmentBody(slide.body)?slide.body:notes.activity
 const q=body?decodeAssessment(body):null
 if(!a||!q||q.kind!=='quiz'||a.body!==body)return null
 const answer=String.fromCharCode(65+a.option)+'. '+q.options[a.option]
 return {option:a.option,explanation:a.explanation,answer:a.explanation.trim()?answer+'\n\nExplanation: '+a.explanation.trim():answer}
}
export function prepareAssessment(slide:LiveSlide,option:number|null,explanation:string):string|null{
 const notes=unpackNotes(slide.notes)
 if(option===null)return packNotes({...notes,assessment:undefined})
 const body=isAssessmentBody(slide.body)?slide.body:notes.activity
 if(!body)return null
 const q=decodeAssessment(body)
 if(!q||q.kind!=='quiz'||!Number.isInteger(option)||option<0||option>=q.options.length||explanation.length>800)return null
 return packNotes({...notes,assessment:{body,option,explanation}})
}
const MULTI_DEMO_PREFIX='VSLIDEMULTIDEMO1:'
export type PositionedDemo={id:string;demo:SlideDemo}
export function isMultiDemoBody(body:string):boolean{return body.startsWith(MULTI_DEMO_PREFIX)}
function validMultiDemo(value:unknown):value is PositionedDemo[]{
 return Array.isArray(value)&&value.length>=1&&value.length<=4&&value.every(v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>k==='id'||k==='demo')&&typeof v.id==='string'&&/^[A-Za-z0-9-]{1,40}$/.test(v.id)&&validDemo(v.demo))&&new Set(value.map(v=>v.id)).size===value.length
}
export function encodeMultiDemo(value:PositionedDemo[]):string{
 return validMultiDemo(value)?MULTI_DEMO_PREFIX+JSON.stringify(value.map(v=>({id:v.id,demo:{kind:v.demo.kind,a:v.demo.a,b:v.demo.b}}))):''
}
export function decodeMultiDemo(body:string):PositionedDemo[]|null{
 if(!isMultiDemoBody(body)||body.length>2000)return null
 try{const v:unknown=JSON.parse(body.slice(MULTI_DEMO_PREFIX.length));return validMultiDemo(v)?v.map(o=>({id:o.id,demo:{kind:o.demo.kind,a:o.demo.a,b:o.demo.b}})):null}catch{return null}
}
