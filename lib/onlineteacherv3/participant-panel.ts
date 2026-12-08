import type {LiveActivityPrompt} from '../live/learnerActivity.ts'

type Fields=Record<string,unknown>
const id=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId=(v:unknown):v is string=>typeof v==='string'&&id.test(v)
const object=(v:unknown):Fields=>{
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('INVALID_RESPONSE')
  return v as Fields
}
const timestamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null
const seconds=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null
const nonnegative=(v:unknown)=>seconds(v)??undefined
const prompt=(v:unknown):LiveActivityPrompt=>{
  const p=object(v)
  if(!isId(p.id)||typeof p.kind!=='string'||typeof p.body!=='string'||!(p.answerKey===null||typeof p.answerKey==='string')||typeof p.revealed!=='boolean')throw Error('INVALID_RESPONSE')
  return {id:p.id,kind:p.kind,body:p.body,answerKey:p.answerKey,revealed:p.revealed}
}
// Use the authorized teacher snapshot, not the deliberately redacted native Viber projection.
export function hostParticipantSnapshot(value:unknown,roomId:string){
  const r=object(value)
  if(!isId(roomId)||r.id!==roomId||r.mode!=='open'||r.teacher!==true)throw Error('LIVE_ACCESS_REVOKED')
  if(r.status==='ended')throw Error('ROOM_ENDED')
  if(r.status!=='active'&&r.status!=='paused')throw Error('INVALID_RESPONSE')
  if(!Array.isArray(r.participants)||typeof r.version!=='number'||!Number.isSafeInteger(r.version)||r.version<0)throw Error('INVALID_RESPONSE')
  const seen=new Set<string>()
  const participants=r.participants.map(value=>{
    const p=object(value)
    if(!isId(p.studentId)||seen.has(p.studentId)||typeof p.name!=='string'||typeof p.needsHelp!=='boolean'||!(p.answer===null||typeof p.answer==='string'))throw Error('INVALID_RESPONSE')
    seen.add(p.studentId)
    // ClassroomManager already supports these connection states; a departure is not attention evidence.
    const connection=p.connection==='recent'?'recent' as const:p.connection==='interrupted'?'interrupted' as const:p.connection==='ended'?'ended' as const:'unknown' as const
    return {studentId:p.studentId,name:p.name,needsHelp:p.needsHelp,answer:p.answer,connection,
      joinedAt:timestamp(p.joinedAt)??undefined,lastSeenAt:timestamp(p.lastSeenAt),observedAttendanceSeconds:seconds(p.observedAttendanceSeconds),unreadDm:nonnegative(p.unreadDm)}
  })
  const currentPrompt=r.prompt===null?null:prompt(r.prompt)
  const history=Array.isArray(r.history)?r.history.map(prompt):currentPrompt?[currentPrompt]:[]
  const pendingQuestions=Array.isArray(r.questions)?r.questions.filter(q=>object(q).reply===null).length:0
  return {status:r.status as 'active'|'paused',version:r.version,participants,currentPrompt,history,activityActive:!!currentPrompt&&['quiz','exercise','poll'].includes(currentPrompt.kind),pendingQuestions}
}
export function hostWaitingSnapshot(value:unknown,roomId:string){
  const r=object(value)
  if(r.roomId!==roomId||!Array.isArray(r.requests))throw Error('INVALID_RESPONSE')
  return r.requests.map(value=>{const p=object(value);if(!isId(p.studentId)||typeof p.name!=='string')throw Error('INVALID_RESPONSE');return {studentId:p.studentId,name:p.name}})
}
