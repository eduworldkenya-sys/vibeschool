'use client'

import {useCallback,useEffect,useRef,useState} from 'react'
import {getSupabaseClient} from '@/lib/supabase'
import {validPrivateFile,type PrivateFileRef} from '@/lib/live/private-file.mjs'
export type QueuedAttachment=PrivateFileRef&{title:string}

export type QueuedMessage={
  id:string; owner:string; kind:'vc'|'tuition'|'group'; room:string; body:string;
  replyTo?:string|null; attachment?:QueuedAttachment; createdAt:number; attempts:number; nextAt:number; failed:boolean;
}
const storageKey='vibechat:outbox:v1'
type LiveScope={key:string;room:string;kind:'group'|'vc';send:(item:QueuedMessage)=>Promise<unknown>}
// Global Pro transport has a distinct partition, and still rechecks every room
// through its authenticated server command. Classroom scope remains fixed.
type ProScope={key:'pro-global';global:true;send:(item:QueuedMessage)=>Promise<unknown>}
type QueueScope=LiveScope|ProScope
function scopeAllows(scope:QueueScope|undefined,kind:QueuedMessage['kind'],room:string,attachment?:QueuedAttachment){
  if(attachment&&(!scope||!('global' in scope)))return false
  return !scope||('global' in scope?kind==='vc'||kind==='group':scope.room===room&&scope.kind===kind)
}
function validAttachment(value:unknown):value is QueuedAttachment{
  return validPrivateFile(value)&&typeof (value as QueuedAttachment).title==='string'&&(value as QueuedAttachment).title.trim().length>0&&(value as QueuedAttachment).title.length<=120
}
// Scoped partitions use the same queue engine; never replay a classroom operation
// through the standalone endpoint or a different classroom/recipient.
function clearOtherOutboxes(owner:string|null){
  try{
    for(let i=sessionStorage.length-1;i>=0;i--){
      const key=sessionStorage.key(i)
      if(!key||(key!==storageKey&&key!==storageKey+':pro'&&!key.startsWith(storageKey+':live:')))continue
      try{if(!owner||JSON.parse(sessionStorage.getItem(key)??'null')?.owner!==owner)sessionStorage.removeItem(key)}catch{sessionStorage.removeItem(key)}
    }
  }catch{}
}
const maxAge=24*60*60*1000
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8a-f0-9][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const retryDelay=(attempt:number)=>Math.min(60000,1000*2**Math.min(attempt,6))
function valid(x:unknown,owner:string):x is QueuedMessage{
  if(!x||typeof x!=='object')return false
  const m=x as QueuedMessage
  return m.owner===owner && uuid.test(m.id)&&uuid.test(m.room)&&
    (m.kind==='vc'||m.kind==='tuition'||m.kind==='group')&&typeof m.body==='string'&&m.body.trim().length>0&&m.body.length<=1500&&
    (m.replyTo==null||uuid.test(m.replyTo))&&(m.attachment===undefined||validAttachment(m.attachment))&&Number.isFinite(m.createdAt)&&Date.now()-m.createdAt<maxAge&&m.createdAt<=Date.now()+60000&&
    Number.isInteger(m.attempts)&&m.attempts>=0&&Number.isFinite(m.nextAt)&&typeof m.failed==='boolean'
}
function read(owner:string,key:string,scope?:QueueScope):QueuedMessage[]{
  try{
    const raw=sessionStorage.getItem(key)
    const value=raw?JSON.parse(raw):null
    if(value?.owner!==owner){sessionStorage.removeItem(key);return []}
    return Array.isArray(value.items)?value.items.filter((m:unknown)=>valid(m,owner)&&scopeAllows(scope,m.kind,m.room,m.attachment)).slice(0,100):[]
  }catch{return []}
}
function persist(owner:string,items:QueuedMessage[],key:string){
  try{
    if(items.length)sessionStorage.setItem(key,JSON.stringify({owner,items}))
    else sessionStorage.removeItem(key)
    return true
  }catch{return false}
}

export function useVibeChatOutbox(owner:string,onCommitted:(item:QueuedMessage)=>void,scope?:QueueScope){
  const partition=scope?('global' in scope?storageKey+':pro':storageKey+':live:'+scope.key):storageKey
  const scopeRef=useRef(scope)
  scopeRef.current=scope
  const [items,setItems]=useState<QueuedMessage[]>([])
  const [online,setOnline]=useState(true)
  const [storageAvailable,setStorageAvailable]=useState(true)
  const queue=useRef<QueuedMessage[]>([])
  const currentOwner=useRef('')
  const commitRef=useRef(onCommitted)
  commitRef.current=onCommitted
  const inFlight=useRef<string|null>(null)
  const publish=useCallback((next:QueuedMessage[])=>{
    queue.current=next
    setItems(next)
    setStorageAvailable(persist(currentOwner.current,next,partition))
  },[partition])
  useEffect(()=>{
    currentOwner.current=owner
    inFlight.current=null
    if(!owner){queue.current=[];setItems([]);return}
    clearOtherOutboxes(owner)
    const restored=read(owner,partition,scopeRef.current)
    publish(restored)
    const db=getSupabaseClient()
    const {data:{subscription}}=db.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||(session?.user&&session.user.id!==owner)){
        currentOwner.current=''
        queue.current=[]
        setItems([])
        try{sessionStorage.removeItem(storageKey)}catch{}
        clearOtherOutboxes(null)
      }
    })
    return ()=>{subscription.unsubscribe();currentOwner.current='';inFlight.current=null}
  },[owner,publish,partition])
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine)
    update()
    window.addEventListener('online',update);window.addEventListener('offline',update)
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}
  },[])
  const flush=useCallback(async()=>{
    const actor=currentOwner.current
    if(!actor||!navigator.onLine||inFlight.current)return
    // A failed entry does not prevent other conversations from progressing.
    // Preserve FIFO order within each conversation.
    const now=Date.now()
    const fresh=queue.current.filter(m=>now-m.createdAt<maxAge)
    if(fresh.length!==queue.current.length)publish(fresh)
    const firstByRoom=new Map<string,QueuedMessage>()
    for(const item of fresh){const key=item.kind+':'+item.room;if(!firstByRoom.has(key))firstByRoom.set(key,item)}
    const item=[...firstByRoom.values()].find(m=>!m.failed&&m.nextAt<=now)
    if(!item)return
    inFlight.current=item.id
    const abort=new AbortController()
    const deadline=window.setTimeout(()=>abort.abort(),15000)
    try{
      const db=getSupabaseClient()
      const transport=scopeRef.current
      let data:unknown,error:{message:string;code?:string;details?:string}|null=null
      if(transport){
        if(!scopeAllows(transport,item.kind,item.room,item.attachment))throw Error('Queue scope changed')
        // The classroom RPC verifies the original actor, admission, session and moderation.
        // A timed-out request may still commit: retry with the same operation ID.
        const timedOut=new Promise<never>((_,reject)=>abort.signal.addEventListener('abort',()=>reject(Error('Connection interrupted')),{once:true}))
        try{data=await Promise.race([transport.send(item),timedOut])}catch(e){
          const failure=e as {message?:string;code?:string;details?:string}
          const message=failure.message??'Connection interrupted'
          error={message,code:failure.code??(/LIVE_ACCESS_REVOKED|live_(?:not_authorized|join_required|message_closed|chat_closed|message_limit|request_id_reused|invalid)/i.test(message)?'42501':undefined),details:failure.details}
        }
      }else{
        const request=item.kind==='group'?db.rpc('vibechat_group_send',{p_owner:actor,p_room:item.room,p_operation:item.id,p_body:item.body}):db.rpc('vibechat_send_rich',{p_owner:actor,p_kind:item.kind,p_room:item.room,p_operation:item.id,p_body:item.body,p_reply:item.replyTo??null})
        const response=await request.abortSignal(abort.signal)
        data=response.data;error=response.error
      }
      if(currentOwner.current!==actor||inFlight.current!==item.id)return
      if(error){
        const rate=error.details==='VIBECHAT_RATE_LIMIT'||/message (?:rate )?limit reached|live_(?:chat|message)_rate_limit/i.test(error.message)
        const transient=(!transport&&abort.signal.aborted)||rate||!error.code||['PGRST000','PGRST001','PGRST002','PGRST003','PGRST202','57014','40001','40P01','08006','08000'].includes(error.code)
        const attempts=item.attempts+1
        publish(queue.current.map(m=>m.id===item.id?{...m,attempts,failed:!transient||attempts>=12,nextAt:Date.now()+(rate?65000:retryDelay(attempts))}:m))
      }else if(data){
        publish(queue.current.filter(m=>m.id!==item.id))
        commitRef.current(item)
      }else{
        const attempts=item.attempts+1
        publish(queue.current.map(m=>m.id===item.id?{...m,attempts,failed:attempts>=12,nextAt:Date.now()+retryDelay(attempts)}:m))
      }
    }catch{
      if(currentOwner.current===actor&&inFlight.current===item.id){
        const attempts=item.attempts+1
        publish(queue.current.map(m=>m.id===item.id?{...m,attempts,failed:attempts>=12,nextAt:Date.now()+retryDelay(attempts)}:m))
      }
    }finally{window.clearTimeout(deadline);if(inFlight.current===item.id)inFlight.current=null}
  },[publish])
  useEffect(()=>{
    if(!owner||!online)return
    void flush()
    const timer=window.setInterval(()=>void flush(),1000)
    return ()=>window.clearInterval(timer)
  },[owner,online,flush])
  const enqueue=useCallback((kind:'vc'|'tuition'|'group',room:string,body:string,replyTo:string|null=null,attachment?:QueuedAttachment)=>{
    const actor=currentOwner.current
    const text=body.trim()
    if(!actor||!scopeAllows(scopeRef.current,kind,room,attachment)||(attachment!==undefined&&!validAttachment(attachment))||!uuid.test(room)||(replyTo!==null&&!uuid.test(replyTo))||!text||text.length>1500||queue.current.length>=100)return false
    const item:QueuedMessage={id:crypto.randomUUID(),owner:actor,kind,room,body:text,replyTo,...(attachment?{attachment}:{}),createdAt:Date.now(),attempts:0,nextAt:0,failed:false}
    publish([...queue.current,item])
    void flush()
    return true
  },[publish,flush])
  const retry=useCallback((id:string)=>{
    if(inFlight.current===id)return
    publish(queue.current.map(m=>m.id===id?{...m,failed:false,attempts:0,nextAt:0}:m))
    void flush()
  },[publish,flush])
  const discard=useCallback((id:string)=>{
    // Do not cancel an operation whose server commit may already have occurred.
    if(inFlight.current===id)return
    publish(queue.current.filter(m=>m.id!==id))
  },[publish])
  return {items:items.filter(m=>m.owner===owner),online,storageAvailable,enqueue,retry,discard}
}

// Adapter only: classroom messages use the same outbox implementation, with
// a fixed room/recipient partition and the original classroom command transport.
type ClassroomCommand=(action:string,id?:string|null,version?:number|null,payload?:Record<string,unknown>)=>Promise<unknown>
export function useLiveChatOutbox(room:string,kind:'group'|'vc',studentId:string|null|undefined,command:ClassroomCommand,onCommitted:()=>void){
  const [owner,setOwner]=useState('')
  useEffect(()=>{
    let alive=true
    const db=getSupabaseClient()
    let generation=0
    const verify=async()=>{
      const epoch=++generation
      try{
        const {data,error}=await db.auth.getUser()
        if(alive&&epoch===generation&&!error&&data.user)setOwner(data.user.id)
      }catch{}
    }
    void verify()
    const {data:{subscription}}=db.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'){generation++;setOwner('');clearOtherOutboxes(null)}
      else if(session?.user){setOwner(previous=>previous===session.user.id?previous:'');queueMicrotask(()=>void verify())}
    })
    window.addEventListener('online',verify)
    return()=>{alive=false;generation++;subscription.unsubscribe();window.removeEventListener('online',verify)}
  },[])
  const scope:LiveScope={key:kind+':'+room+':'+(studentId??'self'),kind,room,send:item=>command(kind==='group'?'chat_send':'dm_send',room,null,{body:item.body,requestId:item.id,queueOwner:item.owner,...(studentId?{studentId}:{})})}
  const outbox=useVibeChatOutbox(owner,onCommitted,scope)
  return {...outbox,ready:!!owner,enqueue:(body:string)=>outbox.enqueue(kind,room,body)}
}
