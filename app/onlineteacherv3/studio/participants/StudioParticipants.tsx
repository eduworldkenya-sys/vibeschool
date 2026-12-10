'use client'

import {useCallback,useEffect,useRef,useState} from 'react'
import ClassroomManager,{type ClassroomViber} from '@/components/live-classroom/ClassroomManager'
import {LivePrivateChat} from '@/components/live-classroom/LivePrivateChat'
import {supabase} from '@/lib/supabase'
import {readViberEvidence} from '@/lib/live/learnerActivity'
import {classroomJoinHref} from '@/lib/live/v3-join-route.mjs'
import {hostParticipantSnapshot,hostWaitingSnapshot} from '@/lib/onlineteacherv3/participant-panel'
import {requestNativeClassroom} from '../../join/JoinPanel'

type Snapshot=ReturnType<typeof hostParticipantSnapshot>
type Waiting=ReturnType<typeof hostWaitingSnapshot>
const revoked=(error:unknown)=>error instanceof Error&&['LIVE_ACCESS_REVOKED','ACCESS_DENIED','ACCOUNT_CHANGED','IDENTITY_CHANGED','SIGN_IN_REQUIRED','ROOM_ENDED'].includes(error.message)

export default function StudioParticipants({accountId,roomId,initialView='heatmap'}:{accountId:string;roomId:string;initialView?:'roster'|'heatmap'}){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[waiting,setWaiting]=useState<Waiting>([])
  const [view,setView]=useState<'roster'|'waiting'|'heatmap'>(initialView)
  const [stale,setStale]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [recipient,setRecipient]=useState<ClassroomViber|null>(null),[invite,setInvite]=useState(false)
  const [rosterKnown,setRosterKnown]=useState(false),[waitingKnown,setWaitingKnown]=useState(false)
  const freshAuthority=useRef(false)
  const lifetime=useRef<AbortController|null>(null),refreshing=useRef(false),acting=useRef(false),terminal=useRef(false),epoch=useRef(0),person=useRef<string|undefined>(undefined)
  const clear=useCallback(()=>{terminal.current=true;freshAuthority.current=false;epoch.current++;lifetime.current?.abort();setSnapshot(null);setWaiting([]);setRosterKnown(false);setWaitingKnown(false);setRecipient(null);setInvite(false);setStale(true);setNotice('');setError('Classroom access is no longer available.')},[])
  const signal=useCallback(()=>{const s=lifetime.current?.signal;if(!s||s.aborted||terminal.current)throw Error('LIVE_ACCESS_REVOKED');return s},[])
  const ensureAccount=useCallback(async()=>{const s=signal();const {data,error}=await supabase.auth.getSession();s.throwIfAborted();if(error||data.session?.user.id!==accountId||terminal.current)throw Error('LIVE_ACCESS_REVOKED')},[accountId,signal])
  const native=useCallback(async(action:'wait_list'|'wait_decide'|'ack',fields:Record<string,unknown>={})=>{
    await ensureAccount()
    const response=await requestNativeClassroom({expectedId:accountId,action,fields:{...fields,roomId},signal:signal(),personId:person.current})
    await ensureAccount();person.current=response.identity.personId
    if(response.data.roomId!==roomId)throw Error('LIVE_ACCESS_REVOKED')
    return response.data
  },[accountId,roomId,signal,ensureAccount])
  const read=useCallback(async()=>{
    await ensureAccount()
    const s=signal(),controller=new AbortController(),abort=()=>controller.abort()
    s.addEventListener('abort',abort,{once:true});const timeout=setTimeout(abort,8000)
    try{
      s.throwIfAborted()
      const response=await fetch('/api/onlineteacherv3/studio',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedId:accountId,roomId,action:'get'}),signal:controller.signal})
      await ensureAccount()
      if([401,403].includes(response.status)||response.status===409)throw Error('LIVE_ACCESS_REVOKED')
      const body=await response.json();await ensureAccount()
      if(!response.ok||body?.ok!==true)throw Error('INVALID_RESPONSE')
      return hostParticipantSnapshot(body.data,roomId)
    }finally{clearTimeout(timeout);s.removeEventListener('abort',abort)}
  },[accountId,roomId,signal,ensureAccount])
  const refresh=useCallback(async()=>{
    if(refreshing.current||acting.current||terminal.current||!lifetime.current||document.visibilityState==='hidden')return
    refreshing.current=true;const stamp=epoch.current,s=lifetime.current.signal
    try{
      // Both reads retain their original authority checks. Terminal denial
      // revokes immediately, even if the other read is still outstanding.
      const current=()=>!s.aborted&&stamp===epoch.current&&!terminal.current
      const observe=async<T,>(work:()=>Promise<T>)=>{
        try{return await work()}catch(e){if(current()&&revoked(e))clear();throw e}
      }
      const [roster,requests]=await Promise.allSettled([
        observe(read),observe(async()=>hostWaitingSnapshot(await native('wait_list'),roomId)),
      ])
      if(!current())return
      const rosterOk=roster.status==='fulfilled',waitingOk=requests.status==='fulfilled'
      freshAuthority.current=rosterOk&&waitingOk
      setRosterKnown(rosterOk);setWaitingKnown(waitingOk)
      if(roster.status==='fulfilled')setSnapshot(roster.value)
      if(requests.status==='fulfilled')setWaiting(requests.value)
      // An independently confirmed roster is useful for reading, but
      // neither admission nor evidence/DM/hand actions become available
      // until BOTH authorities are fresh. Never report an unknown queue as empty.
      setStale(!freshAuthority.current)
      setError(rosterOk&&waitingOk?'':!rosterOk&&!waitingOk?'Classroom evidence and waiting requests unavailable. Retry when connected.':rosterOk?'Waiting requests unavailable. Roster shown read-only.':'Roster unavailable. Classroom actions paused until both reads recover.')
    }catch(e){if(!s.aborted&&stamp===epoch.current){if(revoked(e))clear();else{freshAuthority.current=false;setRosterKnown(false);setWaitingKnown(false);setStale(true);setError('Classroom evidence could not sync. Retry when connected.')}}}
    finally{refreshing.current=false}
  },[read,native,roomId,clear])
  useEffect(()=>{
    const controller=new AbortController();lifetime.current=controller;terminal.current=false;freshAuthority.current=false;person.current=undefined
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(session&&session.user.id!==accountId))clear()})
    const wake=()=>void refresh()
    void refresh();const timer=setInterval(wake,4000)
    document.addEventListener('visibilitychange',wake);window.addEventListener('online',wake)
    return()=>{controller.abort();epoch.current++;subscription.unsubscribe();clearInterval(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake);if(lifetime.current===controller)lifetime.current=null}
  },[accountId,refresh,clear])
  const mutate=async(action:'wait_decide'|'ack',studentId:string,admit?:boolean)=>{
    if(acting.current||stale||!freshAuthority.current||terminal.current||!snapshot)return
    if(action==='ack'&&!snapshot.participants.some(p=>p.studentId===studentId&&p.needsHelp))return
    if(action==='wait_decide'&&!waiting.some(p=>p.studentId===studentId))return
    acting.current=true;freshAuthority.current=false;epoch.current++;setBusy(true);setStale(true);setNotice(action==='ack'?'Acknowledging hand…':'Sending admission decision…')
    try{
      const result=await native(action,action==='ack'?{studentId}:{studentId,admit})
      if(action==='wait_decide'&&result.decided!==true)throw Error('INVALID_RESPONSE')
      if(action==='ack'&&(result.role!=='teacher'||result.phase!=='hosting'))throw Error('INVALID_RESPONSE')
      setNotice(action==='ack'?'Hand acknowledgment sent.':admit?'Admission approved. Waiting for Viber to join.':'Admission declined.')
    }catch(e){if(revoked(e))clear();else setNotice('Decision could not be confirmed. Retry after refresh.')}
    finally{acting.current=false;setBusy(false);void refresh()}
  }
  // Reuse the same owner-scoped evidence and private chat RPC as LiveClassroom.
  const command=useCallback(async(action:string,id:string|null=null,version:number|null=null,payload:Record<string,unknown>={})=>{
    if(id!==roomId||!['get','dm_list','dm_read','dm_send','dm_typing'].includes(action))throw Error('LIVE_ACCESS_REVOKED')
    await ensureAccount()
    if(!freshAuthority.current)throw Error('Classroom evidence unavailable. Refresh before continuing.')
    const {data,error}=await supabase.rpc('vibe_live_command',{p_action:action,p_class_id:null,p_session_id:roomId,p_version:version,p_payload:{...payload,host:true}})
    await ensureAccount()
    if(error){if(error.code==='42501'){clear();throw Error('LIVE_ACCESS_REVOKED')}throw Error('Classroom evidence unavailable.')}
    return data
  },[ensureAccount,roomId,clear])
  const loadEvidence=useCallback(async(studentId:string)=>{
    const result=await command('get',roomId,null,{viberEvidenceStudentId:studentId}) as Record<string,unknown>|null
    if(!result||result.id!==roomId||result.teacher!==true||result.mode!=='open'){clear();throw Error('LIVE_ACCESS_REVOKED')}
    return readViberEvidence(result.viberEvidence,studentId)
  },[command,roomId,clear])
  if(!snapshot||(!rosterKnown&&!snapshot.participants.length))return <p role="status">{error||'Checking classroom authorization…'}{!terminal.current&&error&&<button type="button" onClick={()=>void refresh()}>Retry</button>}</p>
  const selected=recipient&&snapshot.participants.find(p=>p.studentId===recipient.studentId)
  return <main style={{padding:8,maxWidth:600,margin:'auto'}} aria-label="Classroom participants">
    {error&&<p role="alert">{error} <button type="button" onClick={()=>void refresh()}>Retry</button></p>}
    {notice&&<p role="status">{notice}</p>}
    {invite&&!stale&&<label>Invitation link <input readOnly value={new URL(classroomJoinHref(roomId),window.location.origin).href} onFocus={e=>e.currentTarget.select()}/><button type="button" onClick={()=>setInvite(false)}>Close</button></label>}
    {view==='waiting'&&!waitingKnown?<section aria-label="Waiting requests"><p role="status">Waiting requests are unavailable, not confirmed empty.</p><button type="button" onClick={()=>setView('roster')}>Vibers</button> <button type="button" onClick={()=>void refresh()}>Retry</button></section>:selected&&!stale?<LivePrivateChat roomId={roomId} teacher recipient={selected} status={snapshot.status} command={command} onClose={()=>setRecipient(null)}/>:<ClassroomManager compact={{view,onView:setView,waiting:waitingKnown?waiting:[],waitingError:stale?error:'',onAdmission:(id,admit)=>void mutate('wait_decide',id,admit),onInvite:()=>{if(freshAuthority.current)setInvite(true)},voice:null}} participants={snapshot.participants} activityActive={snapshot.activityActive} currentPrompt={snapshot.currentPrompt} history={snapshot.history} loadEvidence={loadEvidence} waitingCount={waitingKnown?waiting.length:0} pendingQuestions={snapshot.pendingQuestions} busy={busy} stale={stale} onMessage={p=>{if(freshAuthority.current)setRecipient(p)}} onAcknowledge={id=>void mutate('ack',id)}/>}
  </main>
}
