'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Flag, ShieldCheck, X } from 'lucide-react'
import {getSupabaseClient} from '@/lib/supabase'
import styles from './LiveClassroom.module.css'
import VibeChatComposer from '../vibechat/VibeChatComposer'
import VibeChatMessageBubble from '../vibechat/VibeChatMessageBubble'
import chatStyles from '../vibechat/VibeChat.module.css'
import {LiveBreakoutDiscussion} from './LiveBreakoutDiscussion'
import {useLiveChatOutbox} from '../vibechat/useVibeChatOutbox'

type Message={id:string;body:string;author:string;own:boolean;hidden:boolean;sentAt:string;reports:number;canonical?:boolean}
type Command=(action:string,id?:string|null,version?:number|null,payload?:Record<string,unknown>)=>Promise<unknown>
type ChatResponse={enabled?:boolean;messages?:unknown;conversationId?:string;scopeDenied?:boolean}

function isMessage(m:unknown):m is Message {
 const v=m as Partial<Message>|null
 return !!v&&typeof v.id==='string'&&typeof v.body==='string'&&typeof v.author==='string'
   &&typeof v.own==='boolean'&&typeof v.hidden==='boolean'&&typeof v.sentAt==='string'
}

export function LiveClassChat({roomId,version,teacher,status,command,onClose}:{
 roomId:string
 version:number
 teacher:boolean
 status:'active'|'paused'|'ended'
 command:Command
 onClose:()=>void
}) {
 const [messages,setMessages]=useState<Message[]>([])
 const [conversation,setConversation]=useState<{room:string;id:string}|null>(null)
 const acknowledged=useRef('')
 const [enabled,setEnabled]=useState(false)
 const [scopeDenied,setScopeDenied]=useState(false)
 const [draft,setDraft]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [reported,setReported]=useState<string[]>([])
 const inFlight=useRef(false)
 const alive=useRef(true)

 const refresh=useCallback(async()=>{
   if(inFlight.current||document.visibilityState==='hidden'||!navigator.onLine)return
   inFlight.current=true
   try {
     const result=await command('chat_list',roomId) as ChatResponse
     if(!Array.isArray(result.messages)||typeof result.enabled!=='boolean')throw Error('Chat is not available')
     if(!alive.current)return
     const denied=result.scopeDenied===true
     setScopeDenied(denied)
     setEnabled(result.enabled&&!denied)
     if(denied){
       setMessages([]);setConversation(null);setDraft('');setReported([]);acknowledged.current='';setError('')
       return
     }
     setMessages(result.messages.filter(isMessage))
     setConversation(typeof result.conversationId==='string'?{room:roomId,id:result.conversationId}:null)
     setError('')
   }catch(e){
     if(alive.current){
       if(e instanceof Error&&e.message==='LIVE_ACCESS_REVOKED'){
         setScopeDenied(true);setEnabled(false);setMessages([]);setConversation(null);setDraft('');setReported([]);acknowledged.current=''
         setError('Your class access has changed.')
       }else setError('Class chat could not sync. Check your connection.')
     }
   }finally {inFlight.current=false}
 },[command,roomId])

 useEffect(()=>{
   alive.current=true
   void refresh()
   const timer=window.setInterval(()=>void refresh(),1800)
   const wake=()=>void refresh()
   window.addEventListener('online',wake)
   document.addEventListener('visibilitychange',wake)
   return()=>{alive.current=false;window.clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake)}
 },[refresh])
 useEffect(()=>{void refresh()},[version,refresh])

 // Only acknowledge canonical messages actually rendered in a visible, focused
 // classroom chat. Legacy message IDs never enter the VibeChat acknowledgement RPC.
 useEffect(()=>{
   if(conversation?.room!==roomId)return
   const latest=messages.filter(m=>m.canonical===true&&!m.hidden).at(-1)
   if(!latest)return
   const key=conversation.id+':'+latest.id
   let cancelled=false, busy=false
   const ack=async()=>{
     if(cancelled||busy||acknowledged.current===key||document.visibilityState!=='visible'||!document.hasFocus()||!navigator.onLine)return
     busy=true
     try{
       const {data,error}=await getSupabaseClient().rpc('vibechat_group_ack',{p_room:conversation.id,p_message:latest.id})
       if(!cancelled&&!error&&data===true)acknowledged.current=key
     }catch{/* A later refresh/focus event retries the existing watermark. */}
     finally{busy=false}
   }
   void ack()
   window.addEventListener('focus',ack)
   window.addEventListener('online',ack)
   document.addEventListener('visibilitychange',ack)
   return()=>{cancelled=true;window.removeEventListener('focus',ack);window.removeEventListener('online',ack);document.removeEventListener('visibilitychange',ack)}
 },[conversation,messages,roomId])

 const outbox=useLiveChatOutbox(roomId,'group',null,command,()=>void refresh())
 function send(){
   const body=draft.trim()
   if(!body||!enabled||scopeDenied||busy||status!=='active')return
   if(outbox.enqueue(body)){setDraft('');setError('')}
   else setError('Could not queue message. Your draft is preserved.')
 }
 async function toggle(){
   if(!teacher||scopeDenied||status==='ended'||busy)return
   setBusy(true)
   try{
     const result=await command('chat_toggle',roomId,null,{enabled:!enabled}) as {enabled?:boolean}
     if(typeof result.enabled!=='boolean')throw Error('Chat setting not saved')
     setEnabled(result.enabled);setError('')
   }catch{setError('Could not change class chat. Retry.')}finally{setBusy(false)}
 }
 async function hide(id:string){
   if(!teacher||busy||!window.confirm('Hide this message from learners? It will remain in the moderation record.'))return
   setBusy(true)
   try{await command('chat_hide',roomId,null,{messageId:id});await refresh()}
   catch{setError('Could not moderate this message. Retry.')}
   finally{setBusy(false)}
 }
 async function report(id:string){
   if(teacher||busy||reported.includes(id))return
   setBusy(true)
   try{
     await command('chat_report',roomId,null,{messageId:id,reason:'Inappropriate or unsafe class message'})
     setReported(v=>v.includes(id)?v:[...v,id]);setError('')
   }catch{setError('Could not report this message. Retry.')}
   finally{setBusy(false)}
 }

 return <section className={styles.sheet+" "+styles.chatSheet+" "+chatStyles.embedded} role="dialog" aria-label="Class chat" aria-modal="false">
   <div className={styles.sheetTitle}><strong><ShieldCheck size={17} aria-hidden="true"/> Class chat</strong>
     <button type="button" aria-label="Close class chat" onClick={onClose}><X size={18}/></button></div>
   <small>Only learners admitted to this Live class can participate. The teacher can close chat or hide messages.</small>
   {teacher&&<button type="button" disabled={busy||scopeDenied||status==='ended'} onClick={()=>void toggle()}>{enabled?'Close learner chat':'Enable class chat'}</button>}
   <LiveBreakoutDiscussion roomId={roomId} teacher={teacher} status={status} command={command}/>
   {scopeDenied?<p role="status">Class chat is unavailable for this account.</p>:!enabled&&<p role="status">Class chat is closed by the teacher.</p>}
   <div className={chatStyles.messages} role="log" aria-live="polite" aria-relevant="additions text">
     {enabled&&!messages.length&&<p>There are no class messages yet.</p>}
     {messages.map(m=><VibeChatMessageBubble key={m.id} mine={m.own}>
       <div className={styles.classChatHeader}><strong>{m.author}{m.own?' · You':''}</strong>
         <small>{Number.isFinite(Date.parse(m.sentAt))?new Date(m.sentAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):''}</small></div>
       <p>{m.hidden?<em>Hidden by teacher</em>:m.body}</p>
       {teacher?<div className={styles.classChatActions}>{m.reports>0&&<small>{m.reports} reported</small>}{!m.hidden&&<button type="button" disabled={busy} onClick={()=>void hide(m.id)}>Hide message</button>}</div>
         :!m.own&&!reported.includes(m.id)&&<button type="button" disabled={busy} onClick={()=>void report(m.id)}><Flag size={13}/> Report</button>}
       {!teacher&&reported.includes(m.id)&&<small role="status">Reported to teacher</small>}
     </VibeChatMessageBubble>)}
     {outbox.items.map(item=><VibeChatMessageBubble key={item.id} mine>
       <p>{item.body}</p><small>{item.failed?'Needs attention':!outbox.online?'Queued offline':item.attempts?'Retrying…':'Sending…'}</small>
       {item.failed&&<div className={styles.classChatActions}><button type="button" disabled={scopeDenied||!enabled||status!=='active'} onClick={()=>outbox.retry(item.id)}>Retry</button><button type="button" onClick={()=>outbox.discard(item.id)}>Remove</button></div>}
     </VibeChatMessageBubble>)}
   </div>
   {!outbox.online&&<small role="status">Offline · messages will send when you reconnect.</small>}
   {!outbox.storageAvailable&&outbox.items.length>0&&<p role="alert">Messages are queued in memory only. Keep this tab open until they send.</p>}
   {error&&<p role="alert">{error}</p>}
   {enabled&&!scopeDenied&&status==='active'&&<VibeChatComposer label="Message the class" sendLabel="Send to class" maxLength={500} body={draft}
     disabled={busy} sending={busy||!outbox.ready} onChange={setDraft} placeholder="Message the class…"
     onSubmit={e=>{e.preventDefault();void send()}}/>}
   {status==='paused'&&<small>Sending is paused until the teacher resumes the session.</small>}
   {status==='ended'&&<small>The class has ended. Chat is read-only.</small>}
 </section>
}
