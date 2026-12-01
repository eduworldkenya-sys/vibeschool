import 'server-only'
import { encodeSlide, decodeSlide, type LiveSlide } from '@/components/live-classroom/LiveSlideProtocol'
import type { onlineIdentity } from './connection'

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
  const slide = p.kind === 'teach' && typeof p.body === 'string' ? decodeSlide(p.body) : null
  return {
    id: room.id, title: string(room.title), status: string(room.status), version: room.version,
    prompt: uuid(p.id) ? { id: p.id, kind: string(p.kind), slide } : null,
    participants: (Array.isArray(room.participants) ? room.participants : []).flatMap(value => {
      const p = obj(value)
      return uuid(p.studentId) ? [{ id:p.studentId, name:string(p.name).slice(0,120), hand:p.needsHelp===true }] : []
    }),
    waitingCount: integer(room.waitingCount) ? room.waitingCount : 0,
    presentationBlank: room.presentationBlank === true,
  }
}

// Fixed action adapter; no browser-supplied class, host, raw RPC name, or raw prompt.
export async function v2LiveCommand(client: Client, input: Obj) {
  if (process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED !== 'true') throw new V2LiveError('Live classroom is unavailable.',503)
  async function call(action: string, id: string|null, version: number|null, payload: Obj) {
    const { data, error } = await client.rpc('vibe_live_command', {
      p_action: action, p_class_id: null, p_session_id: id, p_version: version, p_payload: {...payload,host:true},
    })
    if (error) {
      if (error.code === '42501') throw new V2LiveError('Your account is not authorized for this classroom.',403)
      if (error.message === 'live_stale_version') throw new V2LiveError('The room changed. Refresh and retry.',409)
      throw new V2LiveError('The classroom rejected this action. Refresh and retry.',409)
    }
    return data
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
  if (!integer(input.version) || room.version!==input.version) throw new V2LiveError('The room changed. Refresh and retry.',409)
  if (input.action === 'live-present') {
    if (room.status!=='active' || !uuid(input.requestId)) throw new V2LiveError('The classroom is not ready to present.',409)
    const s=obj(input.slide)
    if (!integer(input.number)||!integer(input.total)||typeof s.title!=='string'||typeof s.body!=='string'||
        !['paper','night'].includes(string(s.theme))||!['wide','portrait'].includes(string(s.layout))||
        !['normal','large'].includes(string(s.font))) throw new V2LiveError('Unsupported slide format.')
    const slide:LiveSlide={title:s.title,body:s.body,theme:s.theme as LiveSlide['theme'],layout:s.layout as LiveSlide['layout'],font:s.font as LiveSlide['font'],diagram:'none'}
    // Never accept a browser-authored protocol payload or private notes/answer keys.
    if (/^V[A-Z]+[0-9]*:/.test(slide.body.trim())) throw new V2LiveError('Unsupported encoded slide content.')
    const body=encodeSlide(slide,input.number,input.total)
    if (!body) throw new V2LiveError('Slide is empty or exceeds the canonical presentation limit.')
    const next=projectRoom(await call('publish',id,room.version,{kind:'teach',body,answerKey:null,requestId:input.requestId}))
    if(next.prompt?.kind!=='teach'||!next.prompt.slide||encodeSlide(next.prompt.slide,next.prompt.slide.number,next.prompt.slide.total)!==body)
      throw new V2LiveError('Presentation acknowledgement did not match. Refresh the room.',409)
    return next
  }
  const actions:Record<string,string>={'live-pause':'pause','live-resume':'resume','live-end':'end'}
  const action=actions[string(input.action)]
  if(!action || !Object.prototype.hasOwnProperty.call(actions,string(input.action)))throw new V2LiveError('Unsupported classroom action.')
  return projectRoom(await call(action,id,room.version,{}))
}
