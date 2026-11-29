'use client'

import { useEffect, useRef, useState } from 'react'
import { X, MessageSquareLock } from 'lucide-react'
import styles from './LiveClassroom.module.css'
import VibeChatComposer from '../vibechat/VibeChatComposer'
import VibeChatMessageBubble from '../vibechat/VibeChatMessageBubble'
import chatStyles from '../vibechat/VibeChat.module.css'
import {useVibeChatTyping} from '../vibechat/useVibeChatTyping'
import {useLiveChatOutbox} from '../vibechat/useVibeChatOutbox'

type Message = {
  id:string
  sender:'learner'|'teacher'
  body:string
  createdAt:string
  deliveredAt:string|null
  readAt:string|null
}
type PrivateResponse={messages?:unknown;peerTyping?:boolean;conversationId?:string;conversationKind?:string;typingAllowed?:boolean}
type TypingRoute={scope:string;key:string|null;local:boolean}
function typingRoute(result:PrivateResponse,scope:string):TypingRoute {
  const id=result.conversationId,kind=result.conversationKind
  if(id!==undefined)return {scope,key:typeof id==='string'&&VALID_ID.test(id)&&(kind==='vc'||kind==='tuition')&&result.typingAllowed===true?kind+':'+id:null,local:false}
  return {scope,key:null,local:true}
}
type Command=(action:string,id?:string|null,version?:number|null,payload?:Record<string,unknown>)=>Promise<unknown>
const VALID_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function validMessage(input:unknown):input is Message {
  if(!input||typeof input!=='object')return false
  const m=input as Partial<Message>
  return typeof m.id==='string'&&VALID_ID.test(m.id)
    && (m.sender==='teacher'||m.sender==='learner')
    && typeof m.body==='string'&&m.body.length>0&&m.body.length<=1500
    && typeof m.createdAt==='string'
    && (m.readAt==null||typeof m.readAt==='string')
    && (m.deliveredAt==null||typeof m.deliveredAt==='string')
}

/** One admitted classroom's private thread; the authenticated RPC decides who can read. */
export function LivePrivateChat({roomId,teacher,recipient,status,command,onClose}:{
  roomId:string
  teacher:boolean
  recipient:{studentId:string;name:string}|null
  status:'active'|'paused'|'ended'
  command:Command
  onClose:()=>void
}) {
  const [messages,setMessages]=useState<Message[]>([])
  const [draft,setDraft]=useState('')
  const [error,setError]=useState('')
  const [accessDenied,setAccessDenied]=useState(false)
  const [online,setOnline]=useState(true)
  const [peerTyping,setPeerTyping]=useState(false)
  const [route,setRoute]=useState<TypingRoute|null>(null)
  const lastTyping=useRef(0)
  const typingIntent=useRef(false)
  const refreshing=useRef(false)
  const refreshRef=useRef<()=>void>(()=>{})
  const studentId=teacher?recipient?.studentId:null
  const scope=roomId+':'+(studentId??'self')
  const activeRoute=route?.scope===scope?route:null
  const {otherTyping,sendTyping}=useVibeChatTyping(status==='active'&&online?activeRoute?.key??null:null)

  useEffect(()=>{
    const check=()=>setOnline(navigator.onLine)
    check();window.addEventListener('online',check);window.addEventListener('offline',check)
    return ()=>{window.removeEventListener('online',check);window.removeEventListener('offline',check)}
  },[])

  useEffect(()=>{
    let cancelled=false
    refreshing.current=false
    setMessages([]);setDraft('');setError('');setAccessDenied(false);setPeerTyping(false);setRoute(null);lastTyping.current=0;typingIntent.current=false
    const payload:Record<string,unknown>=teacher?{studentId}:{}
    const refresh=async()=>{
      if(cancelled||refreshing.current||document.visibilityState==='hidden'||!navigator.onLine)return
      refreshing.current=true
      try{
        const result=await command('dm_list',roomId,null,payload) as PrivateResponse
        if(!Array.isArray(result.messages))throw new Error('Private messages are unavailable.')
        let items=result.messages.filter(validMessage)
        if(cancelled)return
        setAccessDenied(false)
        setMessages(items)
        const nextRoute=typingRoute(result,scope)
        setRoute(nextRoute)
        setPeerTyping(nextRoute.local&&result.peerTyping===true)
        const me=teacher?'teacher':'learner'
        if(document.hasFocus()&&items.some(item=>item.sender!==me&&!item.readAt)){
          const read=await command('dm_read',roomId,null,payload) as {messages?:unknown}
          if(!cancelled&&Array.isArray(read.messages))items=read.messages.filter(validMessage)
          if(!cancelled)setMessages(items)
        }
        if(!cancelled)setError('')
      }catch(e){
        if(!cancelled){setRoute(null);setPeerTyping(false);if(e instanceof Error&&e.message==='LIVE_ACCESS_REVOKED'){setAccessDenied(true);setMessages([]);setDraft('');typingIntent.current=false;}setError(e instanceof Error&&e.message==='LIVE_ACCESS_REVOKED'?'Classroom access is no longer available.':'Private conversation could not sync. Retry when connected.')}
      }finally{refreshing.current=false}
    }
    refreshRef.current=()=>void refresh()
    void refresh()
    const interval=window.setInterval(()=>void refresh(),2000)
    const onWake=()=>void refresh()
    document.addEventListener('visibilitychange',onWake)
    window.addEventListener('online',onWake);window.addEventListener('focus',onWake)
    return()=>{
      cancelled=true;refreshRef.current=()=>{};window.clearInterval(interval)
      document.removeEventListener('visibilitychange',onWake)
      window.removeEventListener('online',onWake);window.removeEventListener('focus',onWake)
    }
  },[roomId,teacher,studentId,command,scope])

  const outbox=useLiveChatOutbox(roomId,'vc',studentId,command,()=>refreshRef.current())
  function send(){
    const body=draft.trim()
    if(!body||accessDenied||status!=='active')return
    if(outbox.enqueue(body)){setDraft('');setError('');announceTyping('')}
    else setError('Could not queue message. Your draft is preserved.')
  }

  function announceTyping(value:string){
    typingIntent.current=Boolean(value.trim())
    if(status!=='active'||!online||!activeRoute)return
    if(activeRoute.key){sendTyping(Boolean(value.trim()));return}
    if(!activeRoute.local)return
    const now=Date.now()
    if(value.trim()&&now-lastTyping.current>=2600){
      lastTyping.current=now
      void command('dm_typing',roomId,null,teacher?{studentId,typing:true}:{typing:true}).catch(()=>{})
    }else if(!value.trim()&&lastTyping.current>0){
      lastTyping.current=0
      void command('dm_typing',roomId,null,teacher?{studentId,typing:false}:{typing:false}).catch(()=>{})
    }
  }

  // Replay input entered while the initial server-authorized route was loading.
  useEffect(()=>{
    if(typingIntent.current&&activeRoute&&status==='active'&&online)announceTyping(draft)
  },[activeRoute?.key,activeRoute?.local,status,online])

  const myRole=teacher?'teacher':'learner'
  return <section className={styles.sheet+" "+styles.chatSheet+" "+chatStyles.embedded} role="dialog" aria-label="Private conversation" aria-modal="false">
    <div className={styles.sheetTitle}>
      <strong><MessageSquareLock size={17} aria-hidden="true"/> {teacher?recipient?.name??'Learner':'Teacher'} · Private</strong>
      <button type="button" aria-label="Close private conversation" onClick={onClose}><X size={18}/></button>
    </div>
    <small>Only you and the {teacher?'selected learner':'teacher'} can see these saved messages. Other learners cannot access them.</small>
    <div className={chatStyles.messages} role="log" aria-live="polite" aria-relevant="additions text">
      {!messages.length&&<p>No messages yet. {teacher?'Send the learner a private message.':'You can ask your teacher directly.'}</p>}
      {messages.map(m=><VibeChatMessageBubble key={m.id} mine={m.sender===myRole}>
        <small>{m.sender===myRole?'You':teacher?recipient?.name??'Learner':'Teacher'}</small>
        <span>{m.body}</span>
        {m.sender===myRole&&<small>{m.readAt?'Read':m.deliveredAt?'Delivered':'Sent'}</small>}
      </VibeChatMessageBubble>)}
      {outbox.items.map(item=><VibeChatMessageBubble key={item.id} mine>
        <span>{item.body}</span><small>{item.failed?'Needs attention':!outbox.online?'Queued offline':item.attempts?'Retrying…':'Sending…'}</small>
        {item.failed&&<div className={styles.classChatActions}><button type="button" disabled={accessDenied||status!=='active'} onClick={()=>outbox.retry(item.id)}>Retry</button><button type="button" onClick={()=>outbox.discard(item.id)}>Remove</button></div>}
      </VibeChatMessageBubble>)}
    </div>
    {!outbox.online&&<small role="status">Offline · messages will send when you reconnect.</small>}
    {!outbox.storageAvailable&&outbox.items.length>0&&<p role="alert">Messages are queued in memory only. Keep this tab open until they send.</p>}
    {status==='active'&&online&&(activeRoute?.key?otherTyping:activeRoute?.local&&peerTyping)&&<small role="status">{teacher?recipient?.name??'Learner':'Teacher'} is typing…</small>}
    {error&&<p role="alert">{error}</p>}
    {accessDenied?null:status==='ended'?<small>This class has ended. Messages are available for review only.</small>:
      <>
        <VibeChatComposer label="Private message" sendLabel="Send privately" maxLength={1000} body={draft}
          disabled={status!=='active'} sending={!outbox.ready}
          onChange={value=>{setDraft(value);announceTyping(value)}} onBlur={()=>announceTyping('')} placeholder="Write a private message…"
          onSubmit={e=>{e.preventDefault();void send()}}/>
        {status==='paused'&&<small>Messages can be sent when the class resumes.</small>}
      </>}
  </section>
}
