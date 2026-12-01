import 'server-only'
import { encodeSlide, decodeSlide } from '@/components/live-classroom/LiveSlideProtocol'
import type { onlineIdentity } from './connection'
import { compatibleSlide, readCompatibleSlide, encodeV2Ink, decodeV2Ink } from './compatibility'

const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {}
const string = (v: unknown) => typeof v === 'string' ? v : ''
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
type Client = Awaited<ReturnType<typeof onlineIdentity>>['client']
export class V2LiveError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

function projectRoom(value: unknown) {
  const room = obj(value)
  if (!uuid(room.id) || room.teacher !== true || room.mode !== 'open' || !integer(room.version) ||
      !['active','paused','ended'].includes(string(room.status))) throw new V2LiveError('This is not your public classroom.',403)
  const p = obj(room.prompt)
  const decoded = p.kind === 'teach' && typeof p.body === 'string' ? decodeSlide(p.body) : null
  const slide = decoded && readCompatibleSlide(decoded) ? decoded : null
  const board = p.kind === 'board' && typeof p.body === 'string' ? decodeV2Ink(p.body) : null
  return {
    id: room.id, title: string(room.title), status: string(room.status), version: room.version,
    prompt: uuid(p.id) ? { id: p.id, kind: string(p.kind), slide, board } : null,
    participants: (Array.isArray(room.participants) ? room.participants : []).flatMap(value => {
      const p = obj(value)
      return uuid(p.studentId) ? [{ id:p.studentId, name:string(p.name).slice(0,120), hand:p.needsHelp===true }] : []
    }),
    waitingCount: integer(room.waitingCount) ? room.waitingCount : 0,
    presentationBlank: room.presentationBlank === true,
  }
}

// Fixed action adapter; no browser-supplied class, host, raw RPC name, or raw prompt.
export async function v2LiveCommand(client: Client, input: Obj, ownerId: string) {
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') throw new V2LiveError('Live classroom is unavailable.',503)
  async function call(action: string, id: string|null, version: number|null, payload: Obj) {
    const { data, error } = await client.rpc('vibe_live_command', {
      p_action: action, p_class_id: null, p_session_id: id, p_version: version, p_payload: {...payload,host:true},
    })
    if (error) {
      if (error.code === '42501') throw new V2LiveError('Your account is not authorized for this classroom.',403)
      if (error.message === 'live_material_conflict') throw new V2LiveError('Cloud presentation changed. Open the latest version or save a separate copy.',409)
      if (error.message === 'live_stale_version') throw new V2LiveError('The room changed. Refresh and retry.',409)
      throw new V2LiveError('The classroom rejected this action. Refresh and retry.',409)
    }
    return data
  }
  if (input.action === 'live-materials-list') {
    const result=obj(await call('materials_list',null,null,{}))
    if(!Array.isArray(result.materials))throw new V2LiveError('Cloud library unavailable.',503)
    return {materials:result.materials.flatMap(value=>{
      const x=obj(value)
      return uuid(x.id)&&integer(x.revision)&&integer(x.slideCount)?[{id:x.id,title:string(x.title),revision:x.revision,slideCount:x.slideCount}]:[]
    })}
  }
  if (input.action === 'live-materials-get' || input.action === 'live-materials-save') {
    if(!uuid(input.id))throw new V2LiveError('Invalid presentation ID.')
    let result:Obj
    if(input.action==='live-materials-save'){
      if(!integer(input.revision)||input.revision>999999999||typeof input.title!=='string'||!input.title.trim()||input.title.length>120||
         !Array.isArray(input.slides)||input.slides.length<1||input.slides.length>30)throw new V2LiveError('Invalid presentation.')
      const slides=input.slides.map(s=>compatibleSlide(s,true))
      if(slides.some(s=>!s))throw new V2LiveError('This presentation has unsupported content. Local draft preserved.')
      result=obj(await call('materials_save',null,null,{id:input.id,revision:input.revision,title:input.title,slides}))
      if(result.revision!==input.revision+1)throw new V2LiveError('Unexpected cloud save acknowledgement.',409)
    }else result=obj(await call('materials_get',null,null,{id:input.id}))
    if(result.id!==input.id||!integer(result.revision)||!Array.isArray(result.slides)||!result.slides.length||result.slides.length>30)
      throw new V2LiveError('Invalid cloud presentation.',503)
    const slides=result.slides.map(readCompatibleSlide)
    if(slides.some(s=>!s))throw new V2LiveError('This cloud deck contains tools or resources that V2 cannot safely edit yet. Open it in the existing studio.')
    return {material:{id:result.id,revision:result.revision,title:string(result.title),slides}}
  }
  if (input.action === 'live-start') {
    const title = string(input.title).trim()
    if (!title || title.length>120) throw new V2LiveError('Enter a session title (1–120 characters).')
    return projectRoom(await call('start',null,null,{title,mode:'open',groupId:null}))
  }
  const id = input.roomId
  if (!uuid(id)) throw new V2LiveError('Invalid classroom ID.')
  const room = projectRoom(await call('get',id,null,{}))
  if (input.action === 'live-get') return room
  if (room.status === 'ended') throw new V2LiveError('The classroom has ended.',409)
  if (input.action === 'live-wait-list') {
    const value = obj(await call('wait_list',id,null,{}))
    if (!Array.isArray(value.requests)) throw new V2LiveError('Waiting room unavailable.',503)
    return { requests:value.requests.flatMap(value => {
      const p=obj(value)
      return uuid(p.studentId)?[{id:p.studentId,name:string(p.name).slice(0,120)}]:[]
    }) }
  }
  if (input.action === 'live-wait-decide') {
    if (!uuid(input.studentId) || typeof input.admit !== 'boolean') throw new V2LiveError('Invalid admission decision.')
    await call('wait_decide',id,null,{studentId:input.studentId,admit:input.admit})
    return projectRoom(await call('get',id,null,{}))
  }
  if (input.action === 'live-chat-list') {
    const data=obj(await call('chat_list',id,null,{}))
    if(data.scopeDenied===true)return {chat:{enabled:false,scopeDenied:true,messages:[]}}
    if(typeof data.enabled!=='boolean'||!Array.isArray(data.messages))throw new V2LiveError('Class chat unavailable.',503)
    return {chat:{enabled:data.enabled,scopeDenied:false,messages:data.messages.flatMap(value=>{
      const m=obj(value)
      return uuid(m.id)&&typeof m.body==='string'&&typeof m.author==='string'&&typeof m.own==='boolean'&&typeof m.hidden==='boolean'&&typeof m.sentAt==='string'
        ?[{id:m.id,body:m.hidden?'':m.body,author:m.author,own:m.own,hidden:m.hidden,sentAt:m.sentAt}]:[]
    })}}
  }
  if(input.action==='live-chat-send'){
    const body=string(input.body).trim()
    if(!body||body.length>500||!uuid(input.requestId)||room.status!=='active')throw new V2LiveError('Class chat is not ready to send.')
    const result=obj(await call('chat_send',id,null,{body,requestId:input.requestId,queueOwner:ownerId}))
    if(result.sent!==true)throw new V2LiveError('Message acknowledgement unavailable.',409)
    return {sent:true}
  }
  if(input.action==='live-chat-toggle'){
    if(typeof input.enabled!=='boolean')throw new V2LiveError('Invalid chat setting.')
    const result=obj(await call('chat_toggle',id,null,{enabled:input.enabled}))
    if(result.enabled!==input.enabled)throw new V2LiveError('Chat setting was not acknowledged.',409)
    return {enabled:result.enabled}
  }
  if(input.action==='live-chat-hide'){
    if(!uuid(input.messageId))throw new V2LiveError('Invalid message.')
    const result=obj(await call('chat_hide',id,null,{messageId:input.messageId}))
    if(result.hidden!==true)throw new V2LiveError('Message moderation was not acknowledged.',409)
    return {hidden:true}
  }
  if (!integer(input.version) || room.version!==input.version) throw new V2LiveError('The room changed. Refresh and retry.',409)
  if (input.action === 'live-present') {
    if (room.status!=='active' || !uuid(input.requestId)) throw new V2LiveError('The classroom is not ready to present.',409)
    const slide=compatibleSlide(input.slide)
    if(!slide||!integer(input.number)||!integer(input.total))throw new V2LiveError('Unsupported slide format.')
    const body=encodeSlide(slide,input.number,input.total)
    if (!body) throw new V2LiveError('Slide is empty or exceeds the canonical presentation limit.')
    const next=projectRoom(await call('publish',id,room.version,{kind:'teach',body,answerKey:null,requestId:input.requestId}))
    if(next.prompt?.kind!=='teach'||!next.prompt.slide||encodeSlide(next.prompt.slide,next.prompt.slide.number,next.prompt.slide.total)!==body)
      throw new V2LiveError('Presentation acknowledgement did not match. Refresh the room.',409)
    return next
  }
  if(input.action==='live-board'){
    if(room.status!=='active'||!uuid(input.requestId))throw new V2LiveError('The classroom is not ready to share a board.',409)
    const body=encodeV2Ink(input.ink,input.number,input.total)
    if(!body)throw new V2LiveError('Board is too large or uses an unsupported drawing. Local draft preserved.')
    const next=projectRoom(await call('publish',id,room.version,{kind:'board',body,answerKey:null,requestId:input.requestId}))
    const expected=decodeV2Ink(body)
    if(next.prompt?.kind!=='board'||!next.prompt.board||JSON.stringify(next.prompt.board)!==JSON.stringify(expected))
      throw new V2LiveError('Board acknowledgement did not match.',409)
    return next
  }
  const actions:Record<string,string>={'live-pause':'pause','live-resume':'resume','live-end':'end'}
  const action=actions[string(input.action)]
  if(!action || !Object.prototype.hasOwnProperty.call(actions,string(input.action)))throw new V2LiveError('Unsupported classroom action.')
  return projectRoom(await call(action,id,room.version,{}))
}
