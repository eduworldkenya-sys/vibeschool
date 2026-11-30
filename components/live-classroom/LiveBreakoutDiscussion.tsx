'use client'
import {useEffect,useRef,useState} from 'react'
import {ArrowLeft, MessageCircle, Plus, Search, Users, ChevronRight, Lock, MoreHorizontal} from 'lucide-react'
import ui from './VibeClassChatPanel.module.css'
import VibeChatComposer from '../vibechat/VibeChatComposer'
import VibeChatMessageBubble from '../vibechat/VibeChatMessageBubble'

type Command=(action:string,id?:string|null,version?:number|null,payload?:Record<string,unknown>)=>Promise<unknown>
type Group={id:string;title:string;closed:boolean;size:number;members:string[]}
type Member={id:string;name:string}
type Message={id:string;body:string;author:string;own:boolean;hidden:boolean;reported:boolean;sentAt:string}
export function LiveBreakoutDiscussion({roomId,teacher,status,command}:{roomId:string;teacher:boolean;status:'active'|'paused'|'ended';command:Command}){
 const [open]=useState(true)
 const [creating,setCreating]=useState(false)
 const [search,setSearch]=useState('')
 const [menu,setMenu]=useState(false)
 const [groups,setGroups]=useState<Group[]>([])
 const [roster,setRoster]=useState<Member[]>([])
 const [selected,setSelected]=useState('')
 const [members,setMembers]=useState<string[]>([])
 const [title,setTitle]=useState('')
 const [draft,setDraft]=useState('')
 const [messages,setMessages]=useState<Message[]>([])
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [reported,setReported]=useState<string[]>([])
 const refreshRef=useRef<()=>Promise<void>>(async()=>{})
 const pending=useRef<{action:string;key:string;id:string}|null>(null)
 const mutation=useRef(false)
 const generation=useRef(0)
 const selectedGroup=groups.find(g=>g.id===selected)
 useEffect(()=>{
  setGroups([]);setRoster([]);setSelected('');setMembers([]);setMessages([]);setReported([]);setDraft('');setTitle('');setError('');setBusy(false);pending.current=null
 },[roomId,teacher])
 useEffect(()=>{
  if(!open||status==='ended'){setMessages([]);setGroups([]);setRoster([]);return}
  let active=true,reading=false
  const refresh=async()=>{
   if(!active||reading||document.visibilityState==='hidden'||!navigator.onLine)return
   reading=true
   try{
    const result=await command('breakout_list',roomId) as {groups:Group[];roster:Member[]}
    if(!active)return
    if(!Array.isArray(result.groups)||!Array.isArray(result.roster))throw Error('Invalid discussion list')
    setGroups(result.groups);setRoster(result.roster)
    const next=result.groups.find(g=>g.id===selected)
    if(!next){setSelected('');setMessages([]);setError('');return}
    if(next.id!==selected){setSelected(next.id);setMessages([]);return}
    const thread=await command('breakout_read',roomId,null,{groupId:next.id}) as {messages:Message[]}
    if(!active)return
    if(!Array.isArray(thread.messages))throw Error('Invalid discussion messages')
    setMessages(thread.messages);setError('')
   }catch{if(active){setGroups([]);setRoster([]);setMessages([]);setError('Group discussions could not sync. Check your access or connection.')}}
   finally{reading=false}
  }
  refreshRef.current=refresh
  void refresh()
  const timer=window.setInterval(()=>void refresh(),3000)
  const wake=()=>void refresh()
  window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake)
  return()=>{active=false;window.clearInterval(timer);window.removeEventListener('online',wake);document.removeEventListener('visibilitychange',wake);refreshRef.current=async()=>{}}
 },[open,roomId,selected,status,command])
 useEffect(()=>{const epoch=++generation.current;return()=>{if(generation.current===epoch)generation.current++}},[roomId,teacher,open,status])
 async function mutate(action:string,payload:Record<string,unknown>,onSuccess?:()=>void){
  if(mutation.current||status==='ended'||!navigator.onLine)return
  mutation.current=true;setBusy(true);setError('')
  const epoch=generation.current
  try{
   const key=JSON.stringify(payload)
   if(action==='breakout_send'||action==='breakout_create'){
    if(pending.current?.action!==action||pending.current.key!==key)pending.current={action,key,id:crypto.randomUUID()}
    payload={...payload,requestId:pending.current.id}
   }
   await command(action,roomId,null,payload)
   if(generation.current!==epoch)return
   pending.current=null;onSuccess?.();await refreshRef.current()
  }catch(e){
   if(generation.current===epoch){
    const msg=e instanceof Error?e.message:''
    setError(msg.includes('member_busy')?'A selected learner is already in an active group.':msg.includes('rate_limit')?'Send less often.':msg.includes('limit')?'Discussion limit reached.':'Could not save. Retry when connected.')
   }
  }finally{mutation.current=false;setBusy(false)}
 }
 const assigned=new Set(groups.filter(g=>!g.closed).flatMap(g=>g.members))
 return <div className={ui.view}>
  {error&&<p className={ui.notice} role="alert">{error} <button type="button" onClick={()=>void refreshRef.current()}>Retry</button></p>}
  {creating&&teacher&&status==='active'?<>
   <div className={ui.subheader}><button type="button" className={ui.icon} aria-label="Back to groups" title="Back" onClick={()=>setCreating(false)}><ArrowLeft size={18}/></button><strong>New group</strong></div>
   <form className={ui.groupForm} onSubmit={e=>{e.preventDefault();void mutate('breakout_create',{title:title.trim(),members:[...members].sort()},()=>{setTitle('');setMembers([]);setCreating(false)})}}>
    <div className={ui.list}><label className={ui.field}>Group name<input required maxLength={60} value={title} placeholder="e.g. Group 3" onChange={e=>setTitle(e.target.value)}/></label>
    <fieldset className={ui.members}><legend>Choose 2–12 Vibers · {members.length} selected</legend>
     {roster.map(m=><label className={ui.member} key={m.id}><span className={ui.avatar}>{m.name.slice(0,2).toUpperCase()}</span><span>{m.name}{assigned.has(m.id)?' (assigned)':''}</span><input type="checkbox" disabled={busy||assigned.has(m.id)||(!members.includes(m.id)&&members.length>=12)} checked={members.includes(m.id)&&!assigned.has(m.id)} onChange={e=>setMembers(v=>e.target.checked?[...v,m.id]:v.filter(x=>x!==m.id))}/></label>)}
    </fieldset></div>
    <div className={ui.footer}><button className={ui.primary} type="submit" disabled={busy||!title.trim()||members.length<2||members.some(id=>assigned.has(id))}>Create group</button></div>
   </form>
  </>:selectedGroup?<>
   <div className={ui.subheader}><button type="button" className={ui.icon} aria-label="Back to groups" title="Back" onClick={()=>{setSelected('');setMessages([]);setDraft('');setReported([]);setMenu(false)}}><ArrowLeft size={18}/></button><div className={ui.detail}><strong>{selectedGroup.title}</strong><small>{selectedGroup.size} Vibers{selectedGroup.closed?' · Closed':''}</small></div>{teacher&&!selectedGroup.closed&&<button type="button" className={ui.icon} aria-label="Group options" title="Group options" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}><MoreHorizontal size={18}/></button>}</div>
   {menu&&teacher&&!selectedGroup.closed&&<div className={ui.notice}><button type="button" disabled={busy} onClick={()=>{setMenu(false);if(window.confirm('Close this discussion for all learners?'))void mutate('breakout_close',{groupId:selected})}}><Lock size={14}/> Close discussion</button></div>}
   <div className={ui.groupMessages} role="log" aria-live="polite">
     {!messages.length&&<div className={ui.empty}><MessageCircle size={27}/><strong>No messages yet</strong><small>Start the conversation.</small></div>}
     {messages.map(m=><VibeChatMessageBubble mine={m.own} key={m.id}><div className={ui.meta}><strong>{m.own?'You':m.author}</strong><small>{Number.isFinite(Date.parse(m.sentAt))?new Date(m.sentAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}):''}</small></div><p>{m.hidden?'Hidden by teacher':m.body}</p>
      {teacher&&m.reported&&<small>Reported for review</small>}
      {teacher&&!m.hidden&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Hide this message?'))void mutate('breakout_hide',{groupId:selected,messageId:m.id})}}>Hide</button>}
      {!teacher&&!m.own&&!reported.includes(m.id)&&<button type="button" disabled={busy} onClick={()=>void mutate('breakout_report',{groupId:selected,messageId:m.id},()=>setReported(v=>[...v,m.id]))}>Report</button>}
      {!teacher&&reported.includes(m.id)&&<small>Reported</small>}
     </VibeChatMessageBubble>)}
   </div>
   {!selectedGroup.closed&&status==='active'&&<VibeChatComposer label="Message your group" body={draft} maxLength={500} disabled={busy} onChange={setDraft} placeholder="Message…" onSubmit={e=>{e.preventDefault();if(draft.trim())void mutate('breakout_send',{groupId:selected,body:draft.trim()},()=>setDraft(''))}}/>}
  </>:<>
   <div className={ui.listTop}><div className={ui.search}><Search size={16}/><input aria-label="Search groups" placeholder="Search groups" value={search} onChange={e=>setSearch(e.target.value)}/></div>{teacher&&status==='active'&&<button type="button" className={ui.newGroup} onClick={()=>{setTitle('');setMembers([]);setCreating(true)}}><Plus size={16}/> New</button>}</div>
   <div className={ui.list}>
    {groups.filter(g=>g.title.toLowerCase().includes(search.toLowerCase())).map(g=><button type="button" key={g.id} className={ui.listRow} onClick={()=>{setSelected(g.id);setMessages([]);setDraft('');setReported([])}}><span className={ui.avatar}><Users size={19}/></span><span className={ui.detail}><strong>{g.title}</strong><small>{g.size} Vibers{g.closed?' · Closed':''}</small></span><ChevronRight size={17}/></button>)}
    {!groups.filter(g=>g.title.toLowerCase().includes(search.toLowerCase())).length&&<div className={ui.empty}><Users size={27}/><strong>{search?'No matching groups':'No discussion groups yet'}</strong><small>{teacher?'Create a discussion group.':'Waiting for your teacher to assign a group.'}</small></div>}
   </div>
  </>}
 </div>
}
