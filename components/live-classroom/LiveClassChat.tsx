'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Flag, GripVertical, MessageCircle, MoreHorizontal, Search, Settings2, Users, UserRound, X } from 'lucide-react'
import {getSupabaseClient} from '@/lib/supabase'
import styles from './LiveClassroom.module.css'
import VibeChatComposer from '../vibechat/VibeChatComposer'
import VibeChatMessageBubble from '../vibechat/VibeChatMessageBubble'
import chatStyles from '../vibechat/VibeChat.module.css'
import {LiveBreakoutDiscussion} from './LiveBreakoutDiscussion'
import {LivePrivateChat} from './LivePrivateChat'
import ui from './VibeClassChatPanel.module.css'
import {useLiveChatOutbox} from '../vibechat/useVibeChatOutbox'

type Message={id:string;body:string;author:string;own:boolean;hidden:boolean;sentAt:string;reports:number;canonical?:boolean}
type Command=(action:string,id?:string|null,version?:number|null,payload?:Record<string,unknown>)=>Promise<unknown>
type ChatResponse={enabled?:boolean;messages?:unknown;conversationId?:string;scopeDenied?:boolean}

function isMessage(m:unknown):m is Message {
 const v=m as Partial<Message>|null
 return !!v&&typeof v.id==='string'&&typeof v.body==='string'&&typeof v.author==='string'
   &&typeof v.own==='boolean'&&typeof v.hidden==='boolean'&&typeof v.sentAt==='string'
}

export function LiveClassChat({roomId,version,teacher,status,command,onClose,participants=[]}:{
 roomId:string
 version:number
 teacher:boolean
 status:'active'|'paused'|'ended'
 command:Command
 onClose:()=>void
 participants?:readonly {studentId:string;name:string;unreadDm?:number}[]
}) {
 const [tab,setTab]=useState<'everyone'|'private'|'groups'>('everyone')
 const [settingsOpen,setSettingsOpen]=useState(false)
 const [privateId,setPrivateId]=useState<string|null>(null)
 const [search,setSearch]=useState('')
 const [messageMenu,setMessageMenu]=useState<string|null>(null)
 const privateRecipient=participants.find(p=>p.studentId===privateId)
 const everyoneVisible=tab==='everyone'&&!settingsOpen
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
   if(!everyoneVisible||conversation?.room!==roomId)return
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
 },[conversation,messages,roomId,everyoneVisible])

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

 return <section className={styles.sheet+" "+styles.chatSheet+" "+chatStyles.embedded+" "+ui.panel} role="dialog" aria-label="Class chat" aria-modal="false">
   <header className={ui.header}>
     <button type="button" className={ui.dragHandle} data-chat-drag-handle aria-label="Move chat popup with arrow keys" title="Move chat popup"><GripVertical size={17}/></button>
     {settingsOpen||privateRecipient?<button type="button" className={ui.icon} aria-label="Back" title="Back" onClick={()=>{if(settingsOpen)setSettingsOpen(false);else setPrivateId(null)}}><ArrowLeft size={19}/></button>:<MessageCircle size={21} className={ui.blue} aria-hidden="true"/>}
     <div className={ui.heading}><strong>{settingsOpen?'Chat settings':privateRecipient?.name??(tab==='private'&&!teacher?'Teacher':'Class chat')}</strong><small>{settingsOpen?'Permissions':privateRecipient||tab==='private'&&!teacher?'Private conversation':'Live classroom'}</small></div>
     {teacher&&!settingsOpen&&<button type="button" className={ui.icon} aria-label="Chat settings" title="Chat settings" onClick={()=>setSettingsOpen(true)}><Settings2 size={19}/></button>}
     <button type="button" className={ui.icon} aria-label="Close class chat" title="Close popup" onClick={onClose}><X size={19}/></button>
   </header>
   {!settingsOpen&&!privateRecipient&&<nav className={ui.tabs} aria-label="Chat channels">
     <button type="button" aria-pressed={tab==='everyone'} onClick={()=>{setTab('everyone');setMessageMenu(null)}}><MessageCircle size={15}/>Everyone</button>
     <button type="button" aria-pressed={tab==='private'} onClick={()=>{setTab('private');setMessageMenu(null)}}><UserRound size={15}/>Private</button>
     <button type="button" aria-pressed={tab==='groups'} onClick={()=>{setTab('groups');setMessageMenu(null)}}><Users size={15}/>Groups</button>
   </nav>}
   {settingsOpen?<div className={ui.view}>
     <div className={ui.section}>Permissions</div>
     <div className={ui.setting}><div><strong>Class messaging</strong><small>Allow Vibers to message everyone</small></div><button type="button" className={ui.switch} role="switch" aria-label="Class messaging" aria-checked={enabled} disabled={busy||scopeDenied||status==='ended'} onClick={()=>void toggle()}/></div>
     {error&&<p className={ui.notice} role="alert">{error}</p>}
     <div className={ui.footer}><button type="button" className={ui.primary} onClick={()=>setSettingsOpen(false)}>Done</button></div>
   </div>:tab==='private'?<div className={ui.view}>
     {teacher&&!privateRecipient?<><div className={ui.search}><Search size={16}/><input aria-label="Search Vibers" placeholder="Search Vibers" value={search} onChange={e=>setSearch(e.target.value)}/></div>
       <div className={ui.list}>{participants.filter(p=>p.name.toLowerCase().includes(search.toLowerCase())).map(p=><button key={p.studentId} type="button" className={ui.listRow} onClick={()=>setPrivateId(p.studentId)}><span className={ui.avatar}>{p.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()}</span><span className={ui.detail}><strong>{p.name}</strong><small>In class</small></span>{!!p.unreadDm&&<span className={ui.badge}>{p.unreadDm}</span>}</button>)}
       {!participants.filter(p=>p.name.toLowerCase().includes(search.toLowerCase())).length&&<div className={ui.empty}><UserRound size={25}/><strong>{search?'No matching Vibers':'No Vibers yet'}</strong><small>{search?'Try another name.':'Joined Vibers appear here.'}</small></div>}</div></>:<div className={ui.privateThread}><LivePrivateChat key={roomId+':'+(privateRecipient?.studentId??'self')} roomId={roomId} teacher={teacher} recipient={privateRecipient??null} status={status} command={command} onClose={()=>{setPrivateId(null);if(!teacher)setTab('everyone')}}/></div>}
   </div>:tab==='groups'?<LiveBreakoutDiscussion roomId={roomId} teacher={teacher} status={status} command={command}/>:<>
   {scopeDenied?<p className={ui.notice} role="status">Class chat is unavailable for this account.</p>:!enabled&&<p className={ui.notice} role="status">Class messaging is paused.</p>}
   <div className={chatStyles.messages} role="log" aria-live="polite" aria-relevant="additions text">
     {enabled&&!messages.length&&!outbox.items.length&&<div className={ui.empty}><MessageCircle size={27}/><strong>No messages yet</strong><small>Start the conversation.</small></div>}
     {messages.map(m=><VibeChatMessageBubble key={m.id} mine={m.own}>
       <div className={styles.classChatHeader}><strong>{m.own?'You':m.author}</strong>
         <small>{Number.isFinite(Date.parse(m.sentAt))?new Date(m.sentAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):''}</small></div>
       <p>{m.hidden?<em>Hidden by teacher</em>:m.body}</p>
       {((teacher&&!m.hidden)||(!teacher&&!m.own&&!reported.includes(m.id)))&&<div className={ui.actions}>
         <button type="button" className={ui.icon} aria-label="Message actions" title="Message actions" aria-expanded={messageMenu===m.id} onClick={()=>setMessageMenu(v=>v===m.id?null:m.id)}><MoreHorizontal size={16}/></button>
         {messageMenu===m.id&&<div className={ui.actionMenu}>
           {!m.hidden&&<button type="button" onClick={()=>{void navigator.clipboard.writeText(m.body).catch(()=>setError('Could not copy message.'));setMessageMenu(null)}}>Copy</button>}
           {teacher?<button type="button" disabled={busy} onClick={()=>{setMessageMenu(null);void hide(m.id)}}>Hide message</button>:<button type="button" disabled={busy} onClick={()=>{setMessageMenu(null);void report(m.id)}}><Flag size={13}/> Report</button>}
         </div>}
       </div>}
       {teacher&&m.reports>0&&<small>{m.reports} reported</small>}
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
   </>}
 </section>
}
