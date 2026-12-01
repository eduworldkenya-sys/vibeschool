// V3 transport boundary: canonical RPCs retain authority for every operation.
import {validPrivateFile,readPrivateFile} from '../live/private-file.mjs'
export class ProChatError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const bad = () => { throw new ProChatError(400, 'Invalid communication request.') }
const denied = () => { throw new ProChatError(403, 'Conversation unavailable.') }
const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
const rows = v => Array.isArray(v) ? v : []
const handle = v => typeof v === 'string' && /^@?[a-z0-9][a-z0-9._]{2,30}$/i.test(v)
const normalize = v => typeof v === 'string' ? v.toLowerCase().replace(/^@/,'') : ''
function failure(error) {
  if (error?.details === 'VIBECHAT_RATE_LIMIT') throw new ProChatError(429, 'Message rate limit reached.')
  if (['42501','28000'].includes(error?.code)) denied()
  if (error?.code === '22023') bad()
  throw new ProChatError(503, 'Communication temporarily unavailable.')
}
async function rpc(db, name, args = {}) {
  const {data,error} = await db.rpc(name,args)
  if (error) failure(error)
  return data
}
async function globalRooms(db, ids) {
  const valid = [...new Set(ids.filter(uuid))]
  const result = new Map()
  for (let i=0; i<valid.length; i+=100) {
    const {data,error} = await db.from('vc_threads').select('id,type')
      .is('school_id',null).is('student_id',null).eq('context_tag','general').in('id',valid.slice(i,i+100))
    if (error) failure(error)
    for (const room of rows(data)) if (['direct','group'].includes(room.type)) result.set(room.id,room.type)
  }
  return result
}
async function roomKind(db,id) {
  if (!uuid(id)) bad()
  const kind=(await globalRooms(db,[id])).get(id)
  if (!kind) denied()
  return kind
}
function recipients(value) {
  if (!Array.isArray(value)||value.length<1||value.length>19||!value.every(uuid)||new Set(value).size!==value.length) bad()
  return value
}
function attachmentRef(value) {
  if (!validPrivateFile(value)||typeof value.title!=='string'||!value.title.trim()||value.title.length>120||/[\u0000-\u001f\u007f]/.test(value.title)) bad()
  return {hash:value.hash,mime:value.mime,title:value.title.trim()}
}
async function messageAttachments(db,room,ids) {
  if(!ids.length)return []
  const {data,error}=await db.rpc('vibechat_pro_attachments',{p_room:room,p_messages:ids})
  if(error?.code==='PGRST202'||error?.code==='42883')return []
  if(error)failure(error)
  return rows(data).filter(a=>uuid(a.message_id)&&uuid(a.owner)&&validPrivateFile(a)&&typeof a.title==='string')
}
async function inbox(db) {
  const [peers,state,groups]=await Promise.all([
    rpc(db,'vibechat_my_chat_peers'),rpc(db,'vibechat_my_inbox_state'),rpc(db,'vibechat_group_list')
  ])
  const rooms=await globalRooms(db,[...rows(peers).map(p=>p.thread_id),...rows(groups).map(g=>g.id)])
  const states=new Map(rows(state).filter(s=>rooms.get(s.room_id)===(s.kind==='vc'?'direct':s.kind==='group'?'group':null)).map(s=>[s.room_id,s]))
  return [
    ...rows(peers).filter(p=>rooms.get(p.thread_id)==='direct').map(p=>({...states.get(p.thread_id),...p,id:p.thread_id,kind:'vc'})),
    ...rows(groups).filter(g=>rooms.get(g.id)==='group').map(g=>({...g,...states.get(g.id),id:g.id,kind:'group'}))
  ]
}
export async function runProChatCommand(db,owner,command) {
  if (!uuid(owner)||!command||typeof command!=='object'||Array.isArray(command)) bad()
  const c=command
  if (c.expectedId!==owner) denied()
  switch(c.action) {
    case 'inbox': return inbox(db)
    case 'discovery': return rpc(db,'vibechat_my_discovery')
    case 'set-discovery':
      if (typeof c.enabled!=='boolean') bad()
      return rpc(db,'vibechat_set_discovery',{p_enabled:c.enabled})
    case 'search':
      if (!handle(c.query)) bad()
      return rpc(db,'vibechat_search_handles',{p_query:c.query})
    case 'open': {
      if (!handle(c.handle)) bad()
      const existing=(await inbox(db)).find(p=>p.kind==='vc'&&normalize(p.handle)===normalize(c.handle))
      if (existing) return {id:existing.id,kind:'vc'}
      // Only the explicitly global entry point may create a conversation.
      const {data,error}=await db.rpc('vibechat_open_global_contact',{p_handle:c.handle})
      if (error?.code==='PGRST202'||error?.code==='42883') throw new ProChatError(409,'New global conversation authority is not available yet.')
      if (error) failure(error)
      if (!uuid(data)||await roomKind(db,data)!=='direct') denied()
      return {id:data,kind:'vc'}
    }
    case 'messages': {
      const kind=await roomKind(db,c.room)
      const before=c.before??null, beforeId=c.beforeId??null, query=c.query??null
      if ((before===null)!==(beforeId===null)|| (before!==null&&(typeof before!=='string'||!Number.isFinite(Date.parse(before))||!uuid(beforeId)))||
        (query!==null&&(typeof query!=='string'||query.length>100))) bad()
      const args={p_room:c.room,p_before:before,p_before_id:beforeId,p_query:query}
      const history=rows(kind==='group'?await rpc(db,'vibechat_group_messages',args):await rpc(db,'vibechat_message_page',{...args,p_kind:'vc'}))
      const attachments=await messageAttachments(db,c.room,history.map(m=>m.id).filter(uuid))
      const byMessage=new Map(attachments.map(a=>[a.message_id,a]))
      return history.map(m=>byMessage.has(m.id)?{...m,attachment:byMessage.get(m.id)}:m)
    }
    case 'send': {
      const kind=await roomKind(db,c.room)
      if (!uuid(c.operation)||typeof c.body!=='string'||!c.body.trim()||c.body.length>1500) bad()
      const args={p_room:c.room,p_owner:owner,p_operation:c.operation,p_body:c.body.trim()}
      let id
      if(c.attachment!==undefined&&c.attachment!==null){
        const ref=attachmentRef(c.attachment)
        // Verify actual canonical bytes, not only browser-provided MIME/hash.
        try{await readPrivateFile(db.storage,owner,ref)}catch{throw new ProChatError(503,'Private attachment unavailable. Retry the upload.')}
        id=await rpc(db,'vibechat_pro_send_attachment',{...args,p_hash:ref.hash,p_mime:ref.mime,p_title:ref.title})
      }else id=kind==='group'?await rpc(db,'vibechat_group_send',args):await rpc(db,'vibechat_send_rich',{...args,p_kind:'vc',p_reply:null})
      if (!uuid(id)) throw new ProChatError(503,'Message acknowledgement unavailable.')
      return id
    }
    case 'attachment': {
      await roomKind(db,c.room)
      if(!uuid(c.message))bad()
      const item=(await messageAttachments(db,c.room,[c.message])).find(a=>a.message_id===c.message)
      if(!item)denied()
      return item
    }
    case 'safety': {
      if (await roomKind(db,c.room)!=='direct') denied()
      return rpc(db,'vibechat_thread_safety',{p_kind:'vc',p_room:c.room})
    }
    case 'ack': {
      const kind=await roomKind(db,c.room)
      if (!uuid(c.message)||typeof c.read!=='boolean') bad()
      return kind==='group'?(c.read?rpc(db,'vibechat_group_ack',{p_room:c.room,p_message:c.message}):false):
        rpc(db,'vibechat_ack_message',{p_kind:'vc',p_room:c.room,p_message:c.message,p_read:c.read})
    }
    case 'group-create': {
      if (!uuid(c.room)||typeof c.name!=='string'||!c.name.trim()||c.name.length>80) bad()
      const id=await rpc(db,'vibechat_group_create',{p_room:c.room,p_name:c.name.trim(),p_recipients:recipients(c.recipients)})
      if (await roomKind(db,id)!=='group') denied()
      return id
    }
    case 'group-invite':
      if (await roomKind(db,c.room)!=='group') denied()
      return rpc(db,'vibechat_group_invite',{p_room:c.room,p_recipients:recipients(c.recipients)})
    default: bad()
  }
}
