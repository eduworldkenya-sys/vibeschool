'use client'

import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {getSupabaseClient} from '@/lib/supabase'
import {proChatRequest,ProTransportError} from '@/lib/vibechat/pro-client.mjs'
import {useVibeChatInboxUpdates} from './useVibeChatInboxUpdates'
import {useVibeChatTyping} from './useVibeChatTyping'
import {useVibeChatOutbox,type QueuedMessage,type QueuedAttachment} from './useVibeChatOutbox'
import {uploadStudioFile} from '@/components/live-classroom/LiveStudioFiles'
import {originalImportFile} from '@/lib/live/resourceImport'
import {readPrivateFile} from '@/lib/live/private-file.mjs'
import {useVibeChatPreferences,useVibeChatOpenAppNotifications} from './useVibeChatPreferences'
import {useVibeChatWebPush} from './useVibeChatWebPush'

type Room={id:string;kind:'vc'|'group';name:string;handle?:string|null;unread?:number;muted?:boolean;latest_incoming_id?:string|null;latest_incoming_at?:string|null}
type Attachment=QueuedAttachment&{message_id:string;owner:string;byte_size:number}
type Message={id:string;body:string;mine:boolean;created_at:string;sender?:string;deleted_at?:string|null;attachment?:Attachment}
type SearchResult={handle:string;display_name:string;username:string|null;avatar_url:string|null}
type Snapshot={owner:string;rooms:Room[];room:string;messages:Message[];ready:boolean;error:string}
const empty=(owner:string,room=''):Snapshot=>({owner,rooms:[],room,messages:[],ready:false,error:''})

// Pure feature binding: no markup, no local message database, no independent
// realtime/push/outbox implementation. V3 may mount it only with a verified owner.
export function useProCommunication(owner:string,selectedId:string|null,active:boolean) {
  const [verified,setVerified]=useState('')
  const [snapshot,setSnapshot]=useState<Snapshot>(()=>empty(''))
  const [version,setVersion]=useState(0)
  const [safety,setSafety]=useState<{room:string;blocked:boolean}|null>(null)
  const refresh=useCallback(()=>setVersion(v=>v+1),[])
  const ownerRef=useRef(owner);ownerRef.current=owner
  useEffect(()=>{
    let alive=true,sequence=0
    setVerified('')
    if(!owner)return
    const db=getSupabaseClient()
    const verify=async()=>{
      const epoch=++sequence
      try {
        const {data,error}=await db.auth.getUser()
        if(alive&&epoch===sequence)setVerified(!error&&data.user?.id===owner?owner:'')
      } catch {if(alive&&epoch===sequence)setVerified('')}
    }
    void verify()
    const {data:{subscription}}=db.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||session?.user.id!==owner){sequence++;setVerified('')}
      else queueMicrotask(()=>void verify())
    })
    window.addEventListener('online',verify)
    return()=>{alive=false;sequence++;subscription.unsubscribe();window.removeEventListener('online',verify)}
  },[owner])
  const actor=verified===owner?verified:''
  const requested=active?selectedId??'':''
  const selectionRef=useRef({actor,requested});selectionRef.current={actor,requested}
  const current=snapshot.owner===actor?snapshot:empty(actor)
  const room=current.rooms.find(r=>r.id===requested)
  const messages=current.room===requested?current.messages:[]
  const safeRoom=room?.id??''
  useVibeChatInboxUpdates(actor,refresh)
  useEffect(()=>{
    if(!actor){setSnapshot(empty(''));return}
    const abort=new AbortController()
    const options={signal:abort.signal}
    const load=async()=>{
      try{
        const rooms=await proChatRequest<Room[]>(actor,'inbox',{},options)
        if(!Array.isArray(rooms))throw Error('Invalid inbox response')
        if(abort.signal.aborted||ownerRef.current!==actor)return
        const eligible=rooms.some(r=>r.id===requested)
        const selected=rooms.find(r=>r.id===requested)
        const [history,roomSafety]=eligible?await Promise.all([
          proChatRequest<Message[]>(actor,'messages',{room:requested},options),
          selected?.kind==='vc'?proChatRequest<{blocked:boolean}>(actor,'safety',{room:requested},options):Promise.resolve(null)
        ]):[[],null]
        if(!Array.isArray(history))throw Error('Invalid history response')
        if(!abort.signal.aborted&&ownerRef.current===actor){
          setSafety(roomSafety?{room:requested,blocked:roomSafety.blocked}:null)
          setSnapshot({owner:actor,rooms,room:requested,messages:history,ready:true,error:''})
        }
      }catch(e){
        if(!abort.signal.aborted&&ownerRef.current===actor){
          const denied=e instanceof ProTransportError&&(e.status===401||e.status===403)
          if(denied)setSafety(null)
          setSnapshot(previous=>({...(!denied&&previous.owner===actor?previous:empty(actor,requested)),error:e instanceof Error?e.message:'VibeChat unavailable.'}))
        }
      }
    }
    void load()
    return()=>abort.abort()
  },[actor,requested,version])
  const queueOwner=actor
  const kind=room?.kind??'vc'
  const scope={key:'pro-global' as const,global:true as const,send:(item:QueuedMessage)=>
    proChatRequest<string>(item.owner,'send',{room:item.room,operation:item.id,body:item.body,attachment:item.attachment})}
  const outbox=useVibeChatOutbox(queueOwner,refresh,scope)
  const blocked=kind==='vc'&&(safety?.room!==safeRoom||safety.blocked)
  const typing=useVibeChatTyping(actor&&safeRoom&&kind==='vc'&&current.ready&&!blocked?'vc:'+safeRoom:null)
  const preferences=useVibeChatPreferences(actor,version)
  const incoming=useMemo(()=>current.rooms.map(r=>({key:r.kind+':'+r.id,unread:r.unread??0,
    latestIncomingId:r.latest_incoming_id,latestIncomingAt:r.latest_incoming_at,muted:r.muted})),[current.rooms])
  useVibeChatOpenAppNotifications(actor,preferences.enabled,incoming,current.ready&&preferences.ready)
  const push=useVibeChatWebPush(actor,refresh)
  const acknowledge=useCallback((message:string,read=true)=>{
    if(!actor||!safeRoom)return Promise.resolve(false)
    return proChatRequest<boolean>(actor,'ack',{room:safeRoom,message,read})
  },[actor,safeRoom])
  const search=useCallback((query:string)=>proChatRequest<SearchResult[]>(actor,'search',{query}),[actor])
  const open=useCallback(async(handle:string)=>{
    const opened=await proChatRequest<{id:string;kind:'vc'}>(actor,'open',{handle})
    if(ownerRef.current!==actor)throw Error('Account changed')
    refresh()
    return opened
  },[actor,refresh])
  const discovery=useCallback(()=>proChatRequest<{eligible:boolean;enabled:boolean;username:string|null}>(actor,'discovery'),[actor])
  const setDiscovery=useCallback((enabled:boolean)=>proChatRequest<boolean>(actor,'set-discovery',{enabled}),[actor])
  const enqueue=useCallback((body:string)=>{
    if(!actor||!safeRoom||!current.ready||blocked)return false
    typing.sendTyping(false)
    return outbox.enqueue(kind,safeRoom,body)
  },[actor,safeRoom,current.ready,typing,outbox,kind,blocked])
  const uploadFile=useCallback(async(file:File,caption='')=>{
    if(!actor||!safeRoom||!current.ready||blocked||!outbox.online)throw Error('Reconnect and select an available conversation.')
    if(!(file instanceof File))throw Error('Choose a file.')
    const title=file.name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,120)||'Attachment'
    const ref=await uploadStudioFile(originalImportFile(file),actor)
    if(selectionRef.current.actor!==actor||selectionRef.current.requested!==safeRoom)throw Error('Conversation changed. File remains private.')
    const body=caption.trim()||'Attachment: '+title
    if(!outbox.enqueue(kind,safeRoom,body,null,{...ref,title}))throw Error('Message queue unavailable. Retry.')
    return true
  },[actor,safeRoom,current.ready,blocked,outbox,kind])
  const downloadFile=useCallback(async(message:string)=>{
    if(!actor||!safeRoom)throw Error('Conversation unavailable.')
    const ref=await proChatRequest<Attachment>(actor,'attachment',{room:safeRoom,message})
    const blob=await readPrivateFile(getSupabaseClient().storage,ref.owner,ref)
    if(selectionRef.current.actor!==actor||selectionRef.current.requested!==safeRoom)throw Error('Conversation changed.')
    return {blob,title:ref.title}
  },[actor,safeRoom])
  return {ready:!!actor&&current.ready,blocked,uploadFile,downloadFile,rooms:current.rooms,messages,error:current.error,refresh,search,open,discovery,setDiscovery,
    acknowledge,enqueue,pending:outbox.items.filter(i=>i.room===safeRoom),retry:outbox.retry,discard:outbox.discard,
    online:outbox.online,storageAvailable:outbox.storageAvailable,otherTyping:typing.otherTyping,sendTyping:typing.sendTyping,
    notifications:preferences,push}
}
