'use client'
import {useEffect,useRef,useState} from 'react'
import {useProCommunication} from '@/components/vibechat/ProCommunicationBridge'
const channel='vibeschool-pro-chat-v1'
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
type Binding={owner:string;nonce:string}
type Request={channel?:string;type?:string;owner?:string;nonce?:string;id?:string;action?:string;fields?:Record<string,unknown>}
function post(value:object){if(window.parent!==window)window.parent.postMessage({channel,...value},window.location.origin)}
// Mount the existing React hooks without porting or duplicating any chat engine.
export default function ProBridgePage(){
 const [binding,setBinding]=useState<Binding|null>(null)
 const bound=useRef<Binding|null>(null)
 const [selected,setSelected]=useState<string|null>(null)
 const [active,setActive]=useState(false)
 const chat=useProCommunication(binding?.owner??'',selected,active)
 const latest=useRef(chat);latest.current=chat
 const selection=useRef({selected,active});selection.current={selected,active}
 const lastState=useRef('')
 const receipts=useRef(new Map<string,boolean>())
 useEffect(()=>{
  let alive=true
  const receive=async(event:MessageEvent<Request>)=>{
   if(event.origin!==window.location.origin||event.source!==window.parent||window.parent===window)return
   const data=event.data
   if(!data||data.channel!==channel)return
   if(data.type==='bind'){
    if(!uuid(data.owner)||!uuid(data.nonce))return
    if(bound.current&&(bound.current.owner!==data.owner||bound.current.nonce!==data.nonce))return
    if(!bound.current){bound.current={owner:data.owner,nonce:data.nonce};setBinding(bound.current)}
    post({type:'bound',...bound.current})
    return
   }
   const identity=bound.current
   if(data.type!=='request'||!identity||data.owner!==identity.owner||data.nonce!==identity.nonce||!uuid(data.id)||typeof data.action!=='string')return
   const id=data.id,fields=data.fields??{},current=latest.current
   try{
    let result:unknown
    switch(data.action){
     case 'select':
      if((fields.room!==null&&!uuid(fields.room))||typeof fields.active!=='boolean')throw Error('Invalid conversation.')
      setSelected(fields.room as string|null);setActive(fields.active);result=true;break
     case 'search':
      if(typeof fields.query!=='string'||fields.query.length>32)throw Error('Invalid username.')
      result=await current.search(fields.query);break
     case 'open':
      if(typeof fields.handle!=='string')throw Error('Invalid username.')
      result=await current.open(fields.handle);break
     case 'send':
      if(typeof fields.body!=='string'||fields.room!==selection.current.selected||!selection.current.active)throw Error('Conversation changed.')
      result=current.enqueue(fields.body);break
     case 'typing':
      if(fields.room===selection.current.selected&&selection.current.active)current.sendTyping(fields.active===true)
      result=true;break
     case 'retry':
     case 'discard':
      if(!uuid(fields.id)||!current.pending.some(item=>item.id===fields.id))throw Error('Pending message unavailable.')
      if(data.action==='retry')current.retry(fields.id);else current.discard(fields.id);result=true;break
     case 'discovery':result=await current.discovery();break
     case 'set-discovery':
      if(typeof fields.enabled!=='boolean')throw Error('Invalid preference.')
      result=await current.setDiscovery(fields.enabled);break
     case 'notifications':await current.notifications.toggleNotifications();result=true;break
     case 'push':await current.push.toggle();result=true;break
     case 'upload':
      if(fields.room!==selection.current.selected||!selection.current.active||!(fields.file instanceof File))throw Error('Conversation changed or file unavailable.')
      result=await current.uploadFile(fields.file,typeof fields.body==='string'?fields.body:'');break
     case 'download':
      if(fields.room!==selection.current.selected||!uuid(fields.message))throw Error('Attachment unavailable.')
      result=await current.downloadFile(fields.message);break
     default:throw Error('Unknown communication action.')
    }
    if(alive&&bound.current===identity)post({type:'result',...identity,id,ok:true,result})
   }catch(error){
    if(alive&&bound.current===identity)post({type:'result',...identity,id,ok:false,error:error instanceof Error?error.message:'Communication unavailable.'})
   }
  }
  window.addEventListener('message',receive)
  post({type:'boot'})
  return()=>{alive=false;window.removeEventListener('message',receive)}
 },[])
 useEffect(()=>{
  if(!binding)return
  const state={selected,active,ready:chat.ready,blocked:chat.blocked,rooms:chat.rooms,messages:chat.messages,pending:chat.pending,
   online:chat.online,storageAvailable:chat.storageAvailable,otherTyping:chat.otherTyping,error:chat.error,
   notificationsEnabled:chat.notifications.enabled,notificationsReady:chat.notifications.ready,notificationError:chat.notifications.error,
   pushConfigured:chat.push.configured,pushRegistered:chat.push.registered,pushBusy:chat.push.busy,pushError:chat.push.error}
  const serialized=JSON.stringify(state)
  if(lastState.current===serialized)return
  lastState.current=serialized;post({type:'state',...binding,state})
 })
 useEffect(()=>{
  if(!binding||!selected||!active||!chat.ready||chat.blocked)return
  const incoming=[...chat.messages].reverse().find(m=>!m.mine&&!m.deleted_at)
  if(!incoming)return
  let alive=true
  const acknowledge=()=>{
   if(!alive)return
   const key=binding.owner+':'+selected+':'+incoming.id,visible=document.visibilityState==='visible'
   if(receipts.current.has(key)&&(receipts.current.get(key)||!visible))return
   receipts.current.set(key,visible)
   void chat.acknowledge(incoming.id,visible).then(ok=>{if(!ok&&alive)receipts.current.delete(key)},()=>{if(alive)receipts.current.delete(key)})
   if(receipts.current.size>500)receipts.current.delete(receipts.current.keys().next().value!)
  }
  acknowledge();document.addEventListener('visibilitychange',acknowledge)
  return()=>{alive=false;document.removeEventListener('visibilitychange',acknowledge)}
 },[binding,selected,active,chat.ready,chat.blocked,chat.messages,chat.acknowledge])
 return null
}
