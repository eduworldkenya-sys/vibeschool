import {decodeBoard, encodeBoard} from '../../components/live-classroom/LiveBoardProtocol.ts'
import {decodeSlide, encodeSlide, decodeDemo, decodeMultiDemo, validSlide, visualSlidePayload, visualSlideBody, hasRoomPhotoReferences, studioFile, studioResource, type LiveSlide} from '../../components/live-classroom/LiveSlideProtocol.ts'
import {liveAnswerChoices} from '../live/learnerActivity.ts'
import {preparePortableDeck,exportPortableDeck} from './studio-portable.ts'

type RecordValue = Record<string, unknown>
export type StudioInvoke = (action:string, room:string|null, version:number|null, payload:RecordValue)=>Promise<unknown>
export type StudioStudyInvoke = (action:'create_from_room'|'revoke', assignment:string, payload:RecordValue)=>Promise<unknown>
export class StudioCommandError extends Error {
  readonly status:number
  constructor(message:string,status=400) {super(message);this.name='StudioCommandError';this.status=status}
}
function record(value:unknown):RecordValue {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw new StudioCommandError('Invalid studio request.')
  return value as RecordValue
}
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function uuid(value:unknown):string {
  if(typeof value!=='string'||!uuidPattern.test(value))throw new StudioCommandError('Invalid identifier.')
  return value
}
function integer(value:unknown,min:number,max:number):number {
  if(typeof value!=='number'||!Number.isInteger(value)||value<min||value>max)throw new StudioCommandError('Invalid version or position.')
  return value
}
function title(value:unknown):string {
  if(typeof value!=='string'||!value.trim()||value.trim().length>120)throw new StudioCommandError('Enter a valid session title.')
  return value.trim()
}
function canonicalBoard(value:unknown, publicOnly:boolean):string {
  if(typeof value!=='string')throw new StudioCommandError('Invalid board.')
  const doc=decodeBoard(value)
  if(!doc)throw new StudioCommandError('Invalid board.')
  if(doc.objects.some(o=>o.image))throw new StudioCommandError('Room-only images cannot be saved in a private lesson.',409)
  // Use the canonical asset sharing path before any image is published.
  if(publicOnly&&doc.objects.some(o=>o.kind==='image'))throw new StudioCommandError('Share images through the canonical classroom asset flow first.',409)
  const encoded=encodeBoard(doc)
  if(!encoded)throw new StudioCommandError('Board is too large.')
  return encoded
}
function publicSlide(value:unknown,number:unknown,total:unknown):string {
  let candidate=value
  if(candidate&&typeof candidate==='object'&&!Array.isArray(candidate)){
    const x=candidate as RecordValue
    if(typeof x.body==='string'&&x.body.startsWith('VSLIDE1:')){
      const decoded=decodeSlide(x.body)
      if(!decoded)throw new StudioCommandError('Invalid published slide snapshot.')
      candidate={...decoded,notes:typeof x.notes==='string'?x.notes:undefined}
    }
  }
  if(!validSlide(candidate))throw new StudioCommandError('Invalid slide.')
  const s:LiveSlide=candidate
  if(studioFile(s)||studioResource(s)||hasRoomPhotoReferences(s.body))throw new StudioCommandError('Share prepared assets through the canonical classroom asset flow first.',409)
  const visual=visualSlidePayload(s.body)
  const clean:LiveSlide={title:s.title,body:visual===null?s.body:visualSlideBody(canonicalBoard(visual,true)),diagram:s.diagram,theme:s.theme,layout:s.layout,font:s.font}
  const encoded=encodeSlide(clean,integer(number,1,30),integer(total,1,30))
  if(!encoded)throw new StudioCommandError('Slide is empty or too large to share.')
  return encoded
}
// This V3 live-edit lane is deliberately limited to existing teaching models.
function hasLiveModel(body:string):boolean {
  const visual=visualSlidePayload(body)
  return visual!==null?!!decodeBoard(visual)?.objects.some(o=>!!o.demo):!!(decodeDemo(body)||decodeMultiDemo(body))
}
const roomActions=new Set(['archive_get','archive_reflection_save','archive_followup_create','archive_followup_revoke','get','workspace_get','workspace_save','publish_slide','publish_board','board_update','slide_update','activity_start','activity_get','activity_end','presentation_cue','presentation_blank','pause','resume','end','chat_list','chat_send','chat_toggle','chat_hide','chat_report','wait_list','wait_decide'])
export async function runStudioCommand(raw:unknown,invoke:StudioInvoke,study?:StudioStudyInvoke):Promise<unknown>{
  const b=record(raw), action=b.action
  if(typeof action!=='string')throw new StudioCommandError('Unknown studio action.')
  const call=(name:string,room:string|null=null,version:number|null=null,payload:RecordValue={})=>invoke(name,room,version,{...payload,host:true})
  if(action==='start'){
    const visibility=b.discoveryVisibility===undefined?'unlisted':b.discoveryVisibility
    if(visibility!=='public'&&visibility!=='unlisted')throw new StudioCommandError('Choose Public or Unlisted.')
    return call('start',null,null,{mode:'open',groupId:null,title:title(b.title),discoveryVisibility:visibility})
  }
  if(action==='list'){
    const rows=await call('list')
    if(!Array.isArray(rows))throw new StudioCommandError('Invalid classroom response.',503)
    return rows.filter(row=>row&&typeof row==='object'&&row.mode==='open'&&row.own===true)
  }
  if(action==='continuity'){
    const owned=await call('list')
    if(!Array.isArray(owned))throw new StudioCommandError('Invalid classroom response.',503)
    let joined:unknown=[]
    try{joined=await invoke('list',null,null,{host:false,continuityOnly:true})}
    catch(error){if(!(error instanceof StudioCommandError)||error.status!==403)throw error}
    if(!Array.isArray(joined))throw new StudioCommandError('Invalid classroom response.',503)
    const active=(row:RecordValue)=>row&&typeof row==='object'&&typeof row.id==='string'&&uuidPattern.test(row.id)&&row.mode==='open'&&['active','paused'].includes(String(row.status))
    return {rooms:[...owned.filter(row=>active(row)&&row.own===true),...joined.filter(row=>active(row)&&row.own!==true&&['admitted','pending'].includes(row.waitingStatus))]}
  }
  if(action==='archive_list'){
    const payload:RecordValue={archiveMode:'open'}
    if(b.query!==undefined){
      if(typeof b.query!=='string'||b.query.length>120)throw new StudioCommandError('Invalid archive search.')
      payload.archiveQuery=b.query.trim()
    }
    for(const [field,key] of [['from','archiveFrom'],['to','archiveTo']] as const){
      const value=b[field]
      if(value!==undefined){
        if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new StudioCommandError('Invalid archive date.')
        payload[key]=value
      }
    }
    if(typeof payload.archiveFrom==='string'&&typeof payload.archiveTo==='string'&&payload.archiveFrom>payload.archiveTo)throw new StudioCommandError('Invalid archive date range.')
    if(b.offset!==undefined)payload.archiveOffset=integer(b.offset,0,9999)
    const rows=await call('past_list',null,null,payload)
    if(!Array.isArray(rows))throw new StudioCommandError('Invalid classroom history response.',503)
    return rows.filter(row=>row&&typeof row==='object'&&row.mode==='open'&&row.status==='ended')
  }
  if(action==='portable_import'||action==='portable_export'){
    try{return action==='portable_import'?preparePortableDeck(b.source):{json:exportPortableDeck(b.title,b.slides,b.includeNotes)}}
    catch(error){throw new StudioCommandError(error instanceof Error?error.message:'Invalid portable presentation.')}
  }
  if(action==='materials_list')return call('materials_list')
  if(action==='materials_get')return call('materials_get',null,null,{id:uuid(b.materialId)})
  if(action==='materials_save'){
    if(!Array.isArray(b.slides)||b.slides.length<1||b.slides.length>30||!b.slides.every(validSlide))throw new StudioCommandError('Invalid slide deck.')
    const boardPages=b.boardPages===undefined?[]:b.boardPages
    if(!Array.isArray(boardPages)||boardPages.length>30)throw new StudioCommandError('Invalid whiteboard pages.')
    const canonicalBoards=boardPages.map(value=>{
      if(typeof value!=='string')throw new StudioCommandError('Invalid whiteboard page.')
      return value===''?'':canonicalBoard(value,false)
    })
    // Existing owner-scoped SQL validates the private deck and revision again.
    return call('materials_save',null,null,{id:uuid(b.materialId),title:title(b.title),revision:integer(b.revision,0,999999999),slides:b.slides,boardPages:canonicalBoards})
  }
  if(!roomActions.has(action))throw new StudioCommandError('Unknown studio action.')
  const room=uuid(b.roomId)
  const current=record(await call('get',room))
  // Refuse school, tuition, and non-host room mutations even if the caller has other roles.
  if(current.id!==room||current.mode!=='open'||current.teacher!==true)throw new StudioCommandError('Open classroom access required.',403)
  if(action==='archive_get'||action==='archive_reflection_save'||action==='archive_followup_create'||action==='archive_followup_revoke'){
    if(current.status!=='ended')throw new StudioCommandError('Classroom has not ended.',409)
    if(!current.archive||typeof current.archive!=='object'||Array.isArray(current.archive))throw new StudioCommandError('Classroom archive is not available yet.',503)
    if(action==='archive_get')return current.archive
    if(action==='archive_followup_create'||action==='archive_followup_revoke'){
      if(!study)throw new StudioCommandError('Follow-up service is temporarily unavailable.',503)
      const assignment=uuid(b.assignmentId)
      if(action==='archive_followup_create')return study('create_from_room',assignment,{roomId:room,materialId:uuid(b.materialId),revision:integer(b.revision,1,999999999)})
      const entries=record(current.archive).followupAssignments
      if(!Array.isArray(entries)||!entries.some(row=>row&&typeof row==='object'&&row.id===assignment))throw new StudioCommandError('Follow-up does not belong to this class.',403)
      return study('revoke',assignment,{})
    }
    if(typeof b.reflection!=='string'||b.reflection.length>8000)throw new StudioCommandError('Invalid teacher reflection.')
    return call('archive_reflection_save',room,null,{reflection:b.reflection,revision:integer(b.revision,0,999999999)})
  }
  if(action==='get')return current
  if(action==='activity_get')return current
  if(action==='activity_start'){
    const prompt=current.prompt&&typeof current.prompt==='object'&&!Array.isArray(current.prompt)?current.prompt as RecordValue:null
    const kind=b.kind,body=typeof b.body==='string'?b.body.trim():''
    const answerKey=b.answerKey===null?null:typeof b.answerKey==='string'?b.answerKey.trim():undefined
    if(current.status!=='active')throw new StudioCommandError('Resume the classroom before launching an activity.',409)
    if(kind!=='quiz'&&kind!=='poll')throw new StudioCommandError('Choose a supported activity type.')
    const choices=liveAnswerChoices(body)
    if(body.length>4000||choices.length<2)throw new StudioCommandError('Add a question and at least two options.')
    if(kind==='quiz'&&(typeof answerKey!=='string'||!choices.some(choice=>choice.value===answerKey)))throw new StudioCommandError('Choose a correct quiz option.')
    if(kind==='poll'&&answerKey!==null)throw new StudioCommandError('Polls do not have a correct answer.')
    if(answerKey!==null&&answerKey!==undefined&&answerKey.length>2000)throw new StudioCommandError('Invalid answer key.')
    const requestId=uuid(b.requestId)
    const samePrompt=prompt&&prompt.kind===kind&&prompt.body===body&&prompt.answerKey===(answerKey??null)&&!prompt.revealed
    if(samePrompt)return current
    return call('publish',room,integer(b.version,0,2147483647),{kind,body,answerKey:answerKey??null,requestId})
  }
  if(action==='activity_end'){
    const version=integer(b.version,0,2147483647)
    if(version!==current.version)throw new StudioCommandError('Classroom or activity changed. Refresh before retrying.',409)
    const prompt=current.prompt&&typeof current.prompt==='object'&&!Array.isArray(current.prompt)?current.prompt as RecordValue:null
    if(!prompt||!['quiz','poll','exercise'].includes(String(prompt.kind)))throw new StudioCommandError('There is no live activity to end.',409)
    if(prompt.revealed)return current
    return call('reveal',room,version)
  }
  if(action==='chat_list'||action==='wait_list')return call(action,room)
  if(action==='chat_toggle'){
    if(typeof b.enabled!=='boolean')throw new StudioCommandError('Invalid chat setting.')
    return call(action,room,null,{enabled:b.enabled})
  }
  if(action==='chat_send'){
    if(typeof b.body!=='string'||!b.body.trim()||b.body.trim().length>500)throw new StudioCommandError('Message must be 1–500 characters.')
    return call(action,room,null,{body:b.body.trim(),requestId:uuid(b.requestId)})
  }
  if(action==='chat_hide'||action==='chat_report')return call(action,room,null,{messageId:uuid(b.messageId),...(action==='chat_report'?{reason:'Inappropriate or unsafe class message'}:{})})
  if(action==='wait_decide'){
    if(typeof b.admit!=='boolean')throw new StudioCommandError('Invalid waiting room decision.')
    return call(action,room,null,{studentId:uuid(b.studentId),admit:b.admit})
  }
  if(action==='workspace_get')return call('workspace_get',room)
  if(action==='workspace_save')return call('workspace_save',room,null,{revision:integer(b.revision,0,999999999),draft:record(b.draft)})
  if(action==='presentation_cue'){
    if(typeof b.mode!=='string'||!['pointer','spotlight','none'].includes(b.mode))throw new StudioCommandError('Invalid presentation cue.')
    return call('presentation_cue',room,null,{promptId:uuid(b.promptId),mode:b.mode,x:integer(b.x,0,1000),y:integer(b.y,0,1000)})
  }
  const version=integer(b.version,0,2147483647)
  if(action==='slide_update'){
    const promptId=uuid(b.promptId)
    const prompt=current.prompt&&typeof current.prompt==='object'&&!Array.isArray(current.prompt)?current.prompt as RecordValue:null
    if(current.status!=='active'||current.presentationBlank===true||current.presentedPromptId!==promptId||!prompt||prompt.id!==promptId||prompt.kind!=='teach')
      throw new StudioCommandError('Shared model changed or classroom is not active.',409)
    const before=typeof b.expectedBody==='string'?decodeSlide(b.expectedBody):null
    const after=typeof b.slide==='string'?decodeSlide(b.slide):null
    if(!before||!after||!hasLiveModel(before.body)||!hasLiveModel(after.body))throw new StudioCommandError('A valid shared teaching model is required.')
    if(before.number!==after.number||before.total!==after.total)throw new StudioCommandError('Slide position changed. Present the selected slide first.',409)
    const body=publicSlide(after,after.number,after.total)
    // Re-encoding applies the existing public asset/notes projection.
    if(body!==b.slide)throw new StudioCommandError('Invalid public model snapshot.')
    if(prompt.body===body)return current
    if(version!==current.version||prompt.body!==b.expectedBody)throw new StudioCommandError('Shared model changed. Refresh before retrying.',409)
    return call('slide_update',room,version,{promptId,expectedBody:b.expectedBody,body})
  }
  if(action==='board_update'){
    const promptId=uuid(b.promptId)
    const prompt=current.prompt&&typeof current.prompt==='object'&&!Array.isArray(current.prompt)?current.prompt as RecordValue:null
    const body=canonicalBoard(b.board,true)
    if(typeof b.expectedBody!=='string')throw new StudioCommandError('Invalid previous board.')
    canonicalBoard(b.expectedBody,true)
    if(current.status!=='active'||current.presentationBlank===true||current.presentedPromptId!==promptId||!prompt||prompt.id!==promptId||prompt.kind!=='board')
      throw new StudioCommandError('Shared board changed or classroom is not active.',409)
    if(prompt.body===body)return current
    if(version!==current.version||prompt.body!==b.expectedBody)throw new StudioCommandError('Shared board changed. Refresh before retrying.',409)
    const before=decodeBoard(b.expectedBody),after=decodeBoard(body)
    if(!before||!after||before.page!==after.page||before.total!==after.total)throw new StudioCommandError('Board page changed. Share the selected page first.',409)
    return call('board_update',room,version,{promptId,expectedBody:b.expectedBody,body})
  }
  if(action==='publish_slide'||action==='publish_board'){
    const body=action==='publish_slide'?publicSlide(b.slide,b.number,b.total):canonicalBoard(b.board,true)
    return call('publish',room,version,{kind:action==='publish_slide'?'teach':'board',body,answerKey:null,requestId:uuid(b.requestId)})
  }
  if(action==='presentation_blank'){
    if(typeof b.blank!=='boolean')throw new StudioCommandError('Invalid presentation visibility.')
    return call('presentation_blank',room,version,{promptId:uuid(b.promptId),blank:b.blank})
  }
  return call(action,room,version)
}
