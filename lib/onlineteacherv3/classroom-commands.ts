type Fields = Record<string, unknown>
export type ClassroomInvoke = (action:string,room:string|null,version:number|null,payload:Fields)=>Promise<unknown>
export class ClassroomError extends Error {
  readonly code:string
  readonly status:number
  constructor(code:string,status=400) { super(code);this.name='ClassroomError';this.code=code;this.status=status }
}
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function uuid(value:unknown):string {
  if(typeof value!=='string'||!uuidPattern.test(value))throw new ClassroomError('INVALID_IDENTIFIER')
  return value.toLowerCase()
}
function object(value:unknown, response=false):Fields {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new ClassroomError(response?'INVALID_RESPONSE':'INVALID_REQUEST',response?503:400)
  return value as Fields
}
function version(value:unknown):number {
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>2147483647)throw new ClassroomError('INVALID_VERSION')
  return value
}
const inputFields:Readonly<Record<string,readonly string[]>>=Object.freeze({
  start:['title','discoveryVisibility'],wait_request:['roomId'],wait_status:['roomId'],
  join:['roomId','presenceDeviceId'],get:['roomId','presenceDeviceId','observePresence'],
  wait_list:['roomId'],wait_decide:['roomId','studentId','admit'],
  help:['roomId','presenceDeviceId'],lower:['roomId','presenceDeviceId'],
  ack:['roomId','studentId'],leave:['roomId','presenceDeviceId'],end:['roomId','version'],
})
function checkedRoom(value:unknown,roomId:string|null,teacher?:boolean) {
  const row=object(value,true)
  if(typeof row.id!=='string'||!uuidPattern.test(row.id)||typeof row.teacher!=='boolean'||
      typeof row.title!=='string'||typeof row.version!=='number'||!Number.isSafeInteger(row.version)||row.version<0||
      !['active','paused','ended'].includes(String(row.status)))throw new ClassroomError('INVALID_RESPONSE',503)
  if(row.mode!=='open'||(roomId!==null&&row.id.toLowerCase()!==roomId))throw new ClassroomError('ROOM_MISMATCH',403)
  if(teacher!==undefined&&row.teacher!==teacher)throw new ClassroomError('ACCESS_DENIED',403)
  return row
}
function active(row:Fields) {
  if(row.status==='ended')throw new ClassroomError('ROOM_ENDED',409)
}
// Allowlist only the already-authorized public snapshot from the canonical RPC.
// A Viber never receives an unrevealed answer key, even if a provider regresses.
function publicPrompt(value:unknown,teacher:boolean) {
  const p=object(value,true)
  if(typeof p.id!=='string'||!uuidPattern.test(p.id)||typeof p.kind!=='string'||
    !['teach','quiz','exercise','poll','clock','board'].includes(p.kind)||
    typeof p.body!=='string'||typeof p.revealed!=='boolean'||
    (p.answerKey!==null&&typeof p.answerKey!=='string'))throw new ClassroomError('INVALID_RESPONSE',503)
  return {id:p.id,kind:p.kind,body:p.body,revealed:p.revealed,answerKey:teacher||p.revealed?p.answerKey:null}
}
function presentation(row:Fields,teacher:boolean) {
  const prompt=row.prompt==null?null:publicPrompt(row.prompt,teacher)
  const rawHistory=row.history??[]
  if(!Array.isArray(rawHistory))throw new ClassroomError('INVALID_RESPONSE',503)
  const history=rawHistory.map(value=>{
    const item=object(value,true)
    if(typeof item.position!=='number'||!Number.isSafeInteger(item.position)||item.position<1||
      typeof item.createdAt!=='string')throw new ClassroomError('INVALID_RESPONSE',503)
    return {...publicPrompt(item,teacher),position:item.position,createdAt:item.createdAt}
  })
  const presentedPromptId=row.presentedPromptId??prompt?.id??null
  const presentedSeq=row.presentedSeq??0, presentedScrollRatio=row.presentedScrollRatio??0
  if((presentedPromptId!==null&&(typeof presentedPromptId!=='string'||!uuidPattern.test(presentedPromptId)||
      (presentedPromptId!==prompt?.id&&!history.some(p=>p.id===presentedPromptId))))||
    typeof presentedSeq!=='number'||!Number.isSafeInteger(presentedSeq)||presentedSeq<0||
    typeof presentedScrollRatio!=='number'||!Number.isFinite(presentedScrollRatio)||presentedScrollRatio<0||presentedScrollRatio>1||
    (row.presentationBlank!==undefined&&typeof row.presentationBlank!=='boolean'))throw new ClassroomError('INVALID_RESPONSE',503)
  const presentationBlank=row.status==='active'&&prompt!==null&&row.presentationBlank===true
  let presentationCue:{promptId:string;mode:'pointer'|'spotlight';x:number;y:number;remainingMs:number}|null=null
  if(row.status==='active'&&!presentationBlank&&prompt&&row.presentationCue!=null){
    const c=object(row.presentationCue,true)
    if(c.promptId===prompt.id&&(c.mode==='pointer'||c.mode==='spotlight')&&
      typeof c.x==='number'&&Number.isInteger(c.x)&&c.x>=0&&c.x<=1000&&
      typeof c.y==='number'&&Number.isInteger(c.y)&&c.y>=0&&c.y<=1000&&
      typeof c.remainingMs==='number'&&Number.isFinite(c.remainingMs)&&c.remainingMs>0&&c.remainingMs<=3000){
      presentationCue={promptId:c.promptId,mode:c.mode,x:c.x,y:c.y,remainingMs:c.remainingMs}
    }
  }
  return {mode:'open',prompt,history,presentedPromptId,presentedSeq,presentedScrollRatio,presentationBlank,presentationCue}
}
// The database owns these metrics; absent pre-migration values stay unknown.
function sessionMetrics(row:Fields) {
  if(row.sessionMetrics==null)return null
  const m=object(row.sessionMetrics,true)
  const timestamp=(v:unknown):string|null=>{
    if(v===null)return null
    if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))throw new ClassroomError('INVALID_RESPONSE',503)
    return v
  }
  const teachingStartedAt=timestamp(m.teachingStartedAt),endedAt=timestamp(m.endedAt),sampledAt=timestamp(m.sampledAt)
  const elapsedSeconds=m.elapsedSeconds,registeredParticipantCount=m.registeredParticipantCount
  if(!sampledAt||(elapsedSeconds!==null&&(typeof elapsedSeconds!=='number'||!Number.isSafeInteger(elapsedSeconds)||elapsedSeconds<0))||
    typeof registeredParticipantCount!=='number'||!Number.isSafeInteger(registeredParticipantCount)||registeredParticipantCount<0||
    (teachingStartedAt===null&&elapsedSeconds!==null)||(row.status==='ended'&&(registeredParticipantCount!==0||(endedAt===null&&elapsedSeconds!==null))))throw new ClassroomError('INVALID_RESPONSE',503)
  return {teachingStartedAt,endedAt,sampledAt,elapsedSeconds,registeredParticipantCount}
}
function session(row:Fields) {
  const ended=row.status==='ended',teacher=row.teacher===true
  const result={roomId:row.id,title:row.title,version:row.version,status:row.status,role:teacher?'teacher':'viber',
    ...presentation(row,teacher),sessionMetrics:sessionMetrics(row),
    phase:ended?'ended':teacher?'hosting':'registered',
    capabilities:{admit:!ended&&teacher,end:!ended&&teacher,ack:!ended&&teacher,raiseHand:!ended&&!teacher,leave:!ended&&!teacher}}
  if(!teacher)return {...result,needsHelp:!ended&&row.needsHelp===true,handAckAt:typeof row.handAckAt==='string'?row.handAckAt:null}
  // Preserve canonical participant keys; do not expose answers, notes or messages.
  if(!Array.isArray(row.participants))throw new ClassroomError('INVALID_RESPONSE',503)
  const participants=row.participants.map(value=>{
    const item=object(value,true)
    if(typeof item.studentId!=='string'||!uuidPattern.test(item.studentId)||typeof item.name!=='string')throw new ClassroomError('INVALID_RESPONSE',503)
    const connection=ended?'ended':['recent','interrupted','unknown','departed','ended'].includes(String(item.connection))?item.connection:'unknown'
    return {studentId:item.studentId,name:item.name,needsHelp:!ended&&item.needsHelp===true,connection,
      joinedAt:typeof item.joinedAt==='string'?item.joinedAt:null,lastSeenAt:typeof item.lastSeenAt==='string'?item.lastSeenAt:null}
  })
  return {...result,participants}
}
function wait(value:unknown) {
  const status=object(value,true).status
  if(status!==null&&status!=='pending'&&status!=='admitted'&&status!=='denied')throw new ClassroomError('INVALID_RESPONSE',503)
  return status
}
export function classroomRpcError(error:{code?:string;message?:string}):ClassroomError {
  const message=error.message??''
  if(error.code==='42501')return new ClassroomError('ACCESS_DENIED',403)
  if(/live_waiting_denied/.test(message))return new ClassroomError('ADMISSION_DENIED',403)
  if(/live_waiting_approval_required/.test(message))return new ClassroomError('ADMISSION_REQUIRED',409)
  if(/live_session_closed/.test(message))return new ClassroomError('ROOM_ENDED',409)
  if(/live_waiting_closed|live_waiting_missing|conflict|stale|expired|live_end_previous_session|live_try_again/i.test(message))return new ClassroomError('STATE_CHANGED',409)
  if(error.code==='22023'||/live_invalid/.test(message))return new ClassroomError('INVALID_REQUEST',400)
  return new ClassroomError('TEMPORARILY_UNAVAILABLE',503)
}
// Only the authenticated account-bound RPC determines room role or membership.
// No client role, arbitrary payload, class ID, or person identity is accepted.
export async function runClassroomCommand(raw:unknown,accountId:string,invoke:ClassroomInvoke):Promise<unknown> {
  const b=object(raw)
  if(b.expectedId!==accountId)throw new ClassroomError('ACCOUNT_CHANGED',409)
  const action=b.action
  if(typeof action!=='string'||!Object.hasOwn(inputFields,action))throw new ClassroomError('UNKNOWN_ACTION')
  const fields=inputFields[action]
  if(Object.keys(b).some(key=>key!=='expectedId'&&key!=='action'&&!fields.includes(key)))throw new ClassroomError('INVALID_REQUEST')
  if(action==='start'){
    const title=typeof b.title==='string'?b.title.trim():''
    if(!title||title.length>120)throw new ClassroomError('INVALID_TITLE')
    const visibility=b.discoveryVisibility??'unlisted'
    if(visibility!=='public'&&visibility!=='unlisted')throw new ClassroomError('INVALID_VISIBILITY')
    const row=checkedRoom(await invoke('start',null,null,{host:true,mode:'open',groupId:null,title,discoveryVisibility:visibility}),null,true)
    active(row);return session(row)
  }
  const room=uuid(b.roomId)
  if(action==='wait_request'||action==='wait_status'){
    return {roomId:room,phase:wait(await invoke(action,room,null,{host:false}))??'not_requested'}
  }
  if(action==='join'){
    const device=uuid(b.presenceDeviceId)
    const admission=wait(await invoke('wait_status',room,null,{host:false}))
    if(admission==='denied')throw new ClassroomError('ADMISSION_DENIED',403)
    if(admission!=='admitted')throw new ClassroomError('ADMISSION_REQUIRED',409)
    const row=checkedRoom(await invoke('join',room,null,{host:false,presenceDeviceId:device}),room,false)
    active(row);return session(row)
  }
  // get derives the role from the persisted room, not a browser choice.
  // For mutations, the pre-read also excludes non-open classrooms. SQL rechecks
  // authorization and room state on every mutation; it is the final authority.
  const device=fields.includes('presenceDeviceId')?uuid(b.presenceDeviceId):null
  const teacherAction=['wait_list','wait_decide','ack','end'].includes(action)
  const payload:Fields={host:teacherAction}
  if(device!==null)payload.presenceDeviceId=device
  // Validate all client fields before touching the RPC.
  const target=fields.includes('studentId')?uuid(b.studentId):null
  if(action==='wait_decide'&&typeof b.admit!=='boolean')throw new ClassroomError('INVALID_REQUEST')
  if(action==='get'&&b.observePresence!==undefined&&typeof b.observePresence!=='boolean')throw new ClassroomError('INVALID_REQUEST')
  const requestedVersion=action==='end'?version(b.version):null
  const row=checkedRoom(await invoke('get',room,null,payload),room,action==='get'?undefined:teacherAction)
  if(action==='get'){
    // Read-only by default. Only explicit observation in an authorized open Viber
    // session reaches the existing attendance RPC; never manufacture a join.
    if(b.observePresence===true&&row.teacher===false&&row.status!=='ended'){
      return session(checkedRoom(await invoke('get',room,null,{...payload,observePresence:true}),room,false))
    }
    return session(row)
  }
  if(action==='end'&&row.status==='ended')return session(row)
  active(row)
  if(action==='wait_list'){
    const result=object(await invoke(action,room,null,payload),true)
    if(!Array.isArray(result.requests))throw new ClassroomError('INVALID_RESPONSE',503)
    const requests=result.requests.map(value=>{
      const item=object(value,true)
      if(typeof item.studentId!=='string'||!uuidPattern.test(item.studentId)||typeof item.name!=='string'||typeof item.requestedAt!=='string')throw new ClassroomError('INVALID_RESPONSE',503)
      return {studentId:item.studentId,name:item.name,requestedAt:item.requestedAt}
    })
    return {roomId:room,requests}
  }
  if(action==='wait_decide'){
    const result=object(await invoke(action,room,null,{...payload,studentId:target,admit:b.admit}),true)
    if(result.decided!==true)throw new ClassroomError('INVALID_RESPONSE',503)
    return {roomId:room,decided:true}
  }
  if(action==='leave'){
    const result=object(await invoke(action,room,null,payload),true)
    if(result.left!==true)throw new ClassroomError('INVALID_RESPONSE',503)
    return {roomId:room,phase:'left'}
  }
  if(action==='end'&&row.version!==requestedVersion)throw new ClassroomError('STATE_CHANGED',409)
  if(action==='ack')payload.studentId=target
  const updated=checkedRoom(await invoke(action,room,requestedVersion,payload),room,teacherAction)
  if(action==='end'&&updated.status!=='ended')throw new ClassroomError('INVALID_RESPONSE',503)
  return session(updated)
}


// Shared HTTP boundary, executed by the production route and SQL-backed tests.
// The resolver must bind both identity and RPC invocation to the same verified account.
export type ClassroomPrincipal = {accountId:string;personId:string;username:string|null;invoke:ClassroomInvoke}
export async function handleClassroomRequest(req:Request,origin:string,enabled:boolean,resolve:()=>Promise<ClassroomPrincipal|null>):Promise<Response> {
  const headers={'Cache-Control':'private, no-store','Vary':'Cookie'}
  const fail=(code:string,status:number)=>Response.json({ok:false,code},{status,headers})
  if(!enabled)return fail('FEATURE_DISABLED',503)
  if(req.headers.get('origin')!==origin||req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return fail('INVALID_ORIGIN',403)
  try{
    if(Number(req.headers.get('content-length'))>8192)return fail('REQUEST_TOO_LARGE',413)
    const raw=await req.text()
    if(new TextEncoder().encode(raw).length>8192)return fail('REQUEST_TOO_LARGE',413)
    let body:unknown
    try{body=JSON.parse(raw)}catch{return fail('INVALID_REQUEST',400)}
    if(!body||typeof body!=='object'||Array.isArray(body))return fail('INVALID_REQUEST',400)
    const principal=await resolve()
    if(!principal)return fail('SIGN_IN_REQUIRED',401)
    if(!uuidPattern.test(principal.accountId)||!uuidPattern.test(principal.personId)||
       (principal.username!==null&&!/^[a-z][a-z0-9_]{2,23}$/.test(principal.username)))return fail('IDENTITY_UNAVAILABLE',503)
    const data=await runClassroomCommand(body,principal.accountId,principal.invoke)
    return Response.json({ok:true,data,identity:{personId:principal.personId,username:principal.username}},{headers})
  }catch(error){
    if(error instanceof ClassroomError)return fail(error.code,error.status)
    return fail('TEMPORARILY_UNAVAILABLE',503)
  }
}
