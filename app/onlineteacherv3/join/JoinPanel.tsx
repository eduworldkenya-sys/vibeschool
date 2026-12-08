'use client'

import Link from 'next/link'
import {useEffect,useState,type FormEvent,type ReactNode} from 'react'
import {classroomJoinHref,parseClassroomInvitation,isRoomId} from '@/lib/live/v3-join-route.mjs'
import {feedUrl,liveRows,LIVE_REFRESH_MS} from './live-feed.mjs'
import styles from './join.module.css'
import panelStyles from '../classroom-panel/panel.module.css'

type Room={id:string;title:string;teacherName:string|null;waitingStatus:string|null}
type Upcoming={id:string;title:string;teacherName:string|null;startsAt:string}
type Feed={items:Room[];status:'loading'|'ready'|'error';more:boolean}

function useLiveFeed(query:string,enabled=true){
 const [feed,setFeed]=useState<Feed>({items:[],status:'loading',more:false})
 const [revision,refresh]=useState(0)
 useEffect(()=>{
  if(!enabled)return
  let disposed=false,running=false
  let controller:AbortController|undefined
  setFeed({items:[],status:'loading',more:false})
  const load=async()=>{
   if(disposed||running||document.visibilityState==='hidden')return
   running=true;controller=new AbortController()
   const timeout=window.setTimeout(()=>controller?.abort(),10000)
   try{
    const response=await fetch(feedUrl('live',query),{cache:'no-store',signal:controller.signal})
    if(!response.ok)throw Error('Live discovery unavailable')
    const data=await response.json()
    const items=liveRows(data) as Room[]
    if(!disposed)setFeed({items,status:'ready',more:data.nextOffset!==null&&data.nextOffset!==undefined})
   }catch{if(!disposed)setFeed({items:[],status:'error',more:false})}
   finally{window.clearTimeout(timeout);running=false}
  }
  const first=window.setTimeout(()=>void load(),query?250:0)
  const timer=window.setInterval(()=>void load(),LIVE_REFRESH_MS)
  const visible=()=>{if(document.visibilityState==='visible')void load()}
  document.addEventListener('visibilitychange',visible)
  return()=>{disposed=true;controller?.abort();window.clearTimeout(first);window.clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
 },[query,enabled,revision])
 return {feed,retry:()=>refresh(n=>n+1)}
}
export default function JoinPanel({room:initialRoom,signedIn,invalid=false,initialError,embedded=false}:{room?:string;signedIn:boolean;invalid?:boolean;initialError?:string;embedded?:boolean}){
 const [mode,setMode]=useState<'search'|'invite'|null>(initialRoom||invalid?'invite':null)
 const [query,setQuery]=useState('')
 const [input,setInput]=useState(initialRoom??'')
 const [error,setError]=useState(initialError??(invalid?'This classroom invitation is not valid.':''))
 const [busy,setBusy]=useState(false)
 const [upcoming,setUpcoming]=useState<Upcoming[]>([])
 const [upcomingError,setUpcomingError]=useState(false)
 const live=useLiveFeed('')
 const search=useLiveFeed(query.trim(),mode==='search'&&!!query.trim())
 useEffect(()=>{
  const controller=new AbortController()
  void fetch(feedUrl('upcoming'),{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(!response.ok)throw Error('Unavailable')
   const data=await response.json()
   if(data.ok!==true||!Array.isArray(data.items))throw Error('Unavailable')
   if(!controller.signal.aborted)setUpcoming(data.items)
  }).catch(()=>{if(!controller.signal.aborted)setUpcomingError(true)})
  return()=>controller.abort()
 },[])
 async function join(room:string){
  if(busy)return
  setBusy(true);setError('')
  try{
   if(!signedIn){
    const response=await fetch('/api/onlineteacherv3/account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'login',next:classroomJoinHref(room)})})
    const result=await response.json()
    if(!response.ok||!result.ok||typeof result.url!=='string')throw Error('Google sign-in could not be started. Try again.')
    if(embedded&&window.top&&window.top!==window)window.top.location.assign(result.url)
    else window.location.assign(result.url)
    return
   }
   // The destination provisions the account identity before checking waiting-room eligibility.
   window.location.assign(classroomJoinHref(room))
  }catch(e){setError(e instanceof Error?e.message:'Could not join. Try again.');setBusy(false)}
 }
 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const id=parseClassroomInvitation(input,window.location.origin)
  if(!id){setError('Enter a valid VibeSchool classroom link or room ID.');return}
  void join(id)
 }
 function toggle(next:'search'|'invite'){setMode(mode===next?null:next);setError('')}
 function rows(feed:Feed,searching=false){
  if(feed.status==='loading')return <p role="status">Loading classes…</p>
  if(feed.status==='error')return <p role="alert">Live classes could not be loaded. <button type="button" className={styles.link} onClick={searching?search.retry:live.retry}>Retry</button></p>
  if(!feed.items.length)return <p role="status" className={styles.empty}>{searching?'No matching live classes.':'No classes are live right now. Check back soon.'}</p>
  return <><div className={styles.rooms}>{feed.items.map(item=><article className={styles.room} key={item.id}>
   <div>{!embedded&&<span className={styles.liveLabel}>● LIVE</span>}<h3>{item.title}</h3>{item.teacherName&&<p>{item.teacherName}</p>}</div>
   <button className={styles.primary} type="button" disabled={busy} onClick={()=>void join(item.id)}
    aria-label={item.waitingStatus==='pending'?'Check admission':item.waitingStatus==='denied'?'View admission':undefined}>
    {item.waitingStatus==='pending'?(embedded?'Waiting':'Check admission'):item.waitingStatus==='denied'?(embedded?'View':'View admission'):embedded?'Join':'Join Class'}
   </button>
  </article>)}</div>{feed.more&&<p className={styles.hint}>Showing the most recent classes. Search for a specific teacher or class.</p>}</>
 }
 return <main className={embedded?`${styles.page} ${panelStyles.panel}`:styles.page}>
  {!embedded&&<header className={styles.header}><Link href="/onlineteacherv3">VibeSchool</Link><span>VibeClass</span></header>}
  <section className={styles.card} aria-labelledby="join-title">
   <div className={styles.toolbar}><h1 id="join-title">{embedded?'Join Class':'Join a class'}</h1><div className={styles.actions}>
    <button type="button" className={styles.icon} aria-label="Search classes" aria-expanded={mode==='search'} onClick={()=>toggle('search')}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button>
    <button type="button" className={styles.icon} aria-label="Enter invitation link" aria-expanded={mode==='invite'} onClick={()=>toggle('invite')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 13 4-4M9 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 8a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2" transform="translate(1 0) scale(.92)"/></svg></button>
   </div></div>
   {mode&&<section className={styles.secondary} aria-label={mode==='search'?'Search classes':'Enter invitation'}>
    <div className={styles.toolbar}><h2>{mode==='search'?'Search classes':'Enter invitation'}</h2><button type="button" className={styles.icon} aria-label="Close secondary panel" onClick={()=>setMode(null)}>×</button></div>
    {mode==='search'?<><input aria-label="Search teacher or class" placeholder="Teacher or classroom title" value={query} maxLength={120} onChange={e=>setQuery(e.target.value)}/>{query.trim()&&rows(search.feed,true)}</>:<form onSubmit={submit}><label htmlFor="classroom-invitation">Class link or room ID</label><input id="classroom-invitation" value={input} onChange={e=>setInput(e.target.value)} autoComplete="off" required placeholder="Paste an invitation"/><button className={styles.primary} disabled={busy} type="submit">{busy?'Connecting…':signedIn?'Join Class':'Continue with Google'}</button></form>}
   </section>}
   {error&&<p role="alert" className={styles.error}>{error}</p>}
   <section aria-labelledby="live-now" className={styles.live}><div className={styles.toolbar}><h2 id="live-now"><span aria-hidden="true" className={styles.dot}/>Live Now</h2><button type="button" className={styles.link} onClick={live.retry}>Refresh</button></div>{rows(live.feed)}</section>
   <section aria-labelledby="upcoming"><h2 id="upcoming">Upcoming classes</h2>{upcomingError?<p>Upcoming classes are temporarily unavailable.</p>:upcoming.length?<div className={styles.rooms}>{upcoming.map(item=><article key={item.id} className={styles.room}><div><h3>{item.title}</h3>{item.teacherName&&<p>{item.teacherName}</p>}<time dateTime={item.startsAt}>{new Date(item.startsAt).toLocaleString()}</time></div></article>)}</div>:<p className={styles.hint}>No upcoming classes listed.</p>}</section>
   {!embedded&&<p className={styles.hint}>Google sign-in · One VibeSchool account · Teacher-controlled admission</p>}
  </section>
 </main>
}

/** Native entry is composed by the authorized shared workspace owner, not by
 * the old discovery route. No route switches to this path until its actual
 * workspace renderer and server-verified account binding are available. */
type NativeIdentity={personId:string;username:string|null}
type NativeReply={data:Record<string,unknown>;identity:NativeIdentity}
type NativeCommand=(action:'wait_status'|'wait_request'|'join'|'get',fields:Record<string,unknown>)=>Promise<NativeReply>
export type NativeRegistration={expectedId:string;roomId:string;presenceDeviceId:string;identity:NativeIdentity;session:Record<string,unknown>}
type NativeAdmissionInput={roomId:string;expectedId:string;presenceDeviceId:string;command:NativeCommand;signal:AbortSignal;requestAllowed:boolean;personId?:string;recover?:'registered'|'continuity'}

// Exported for the isolation gate; no client-selected role or identity sent.
export async function advanceNativeAdmission(input:NativeAdmissionInput){
 const {roomId,expectedId,presenceDeviceId,command,signal,requestAllowed,recover}=input
 if(!isRoomId(roomId)||!isRoomId(expectedId)||!isRoomId(presenceDeviceId))throw Error('INVALID_IDENTIFIER')
 let personId=input.personId
 const read=async(action:'wait_status'|'wait_request'|'join'|'get')=>{
  signal.throwIfAborted()
  const reply=await command(action,action==='join'||action==='get'?{roomId,presenceDeviceId}:{roomId})
  signal.throwIfAborted()
  const {data,identity}=reply
  if(!data||data.roomId!==roomId||!identity||!isRoomId(identity.personId)||
     (identity.username!==null&&(typeof identity.username!=='string'||!/^[a-z][a-z0-9_]{2,23}$/.test(identity.username))))throw Error('INVALID_RESPONSE')
  if(personId&&personId!==identity.personId)throw Error('IDENTITY_CHANGED')
  personId=identity.personId
  return reply
 }
 let waiting=await read('wait_status')
 if(waiting.data.phase==='not_requested'&&requestAllowed)waiting=await read('wait_request')
 const phase=waiting.data.phase
 if(phase==='pending'||phase==='denied'||phase==='not_requested')return {phase,identity:waiting.identity} as const
 if(phase!=='admitted')throw Error('INVALID_RESPONSE')
 // A registered Viber resumes by the canonical membership read, never a
 // duplicate registration. A continuity link may also represent a just-admitted
 // Viber not yet registered; the original join RPC rechecks admission and ACL.
 let joined:NativeReply
 if(recover){
  try{joined=await read('get')}
  catch(error){if(recover!=='continuity'||!(error instanceof Error)||error.message!=='ACCESS_DENIED')throw error;joined=await read('join')}
 }else joined=await read('join')
 const s=joined.data
 if(s.status==='ended'&&recover)throw Error('ROOM_ENDED')
 if(s.phase!=='registered'||s.role!=='viber'||!['active','paused'].includes(String(s.status))||
    typeof s.version!=='number'||!Number.isSafeInteger(s.version)||s.version<0)throw Error('INVALID_JOIN_RESPONSE')
 return {phase:'registered',registration:{expectedId,roomId,presenceDeviceId,identity:joined.identity,session:selectNativeWorkspaceSnapshot(null,s,roomId,'viber')}} as const
}


/** Renderer input only. The server remains the sole source of authorization.
 * Keep a single accepted snapshot in the incumbent shared workspace; use this
 * reducer for initial admission, refresh, command acknowledgement and recovery.
 * A stale response must not overwrite newer presentation or reopen an ended room.
 */
function selectNativeWorkspaceSnapshot(current:Record<string,unknown>|null,next:Record<string,unknown>,roomId:string,role:'teacher'|'viber'){
 const version=next.version,seq=next.presentedSeq
 if(next.roomId!==roomId||next.role!==role||next.mode!=='open'||
    !['active','paused','ended'].includes(String(next.status))||
    next.phase!==(next.status==='ended'?'ended':role==='teacher'?'hosting':'registered')||
    typeof version!=='number'||!Number.isSafeInteger(version)||version<0||
    typeof seq!=='number'||!Number.isSafeInteger(seq)||seq<0||
    !Array.isArray(next.history)||!(next.prompt===null||typeof next.prompt==='object'&&next.prompt!==null&&!Array.isArray(next.prompt))||
    typeof next.presentedScrollRatio!=='number'||!Number.isFinite(next.presentedScrollRatio)||next.presentedScrollRatio<0||next.presentedScrollRatio>1||
    typeof next.presentationBlank!=='boolean')throw Error('INVALID_WORKSPACE_SNAPSHOT')
 const prompt=next.prompt as Record<string,unknown>|null
 const publicPrompt=(p:unknown)=>{
  if(!p||typeof p!=='object'||Array.isArray(p))throw Error('INVALID_WORKSPACE_SNAPSHOT')
  const item=p as Record<string,unknown>
  if(!isRoomId(item.id)||typeof item.body!=='string'||!['teach','quiz','exercise','poll','clock','board'].includes(String(item.kind))||
     typeof item.revealed!=='boolean'||(item.answerKey!==null&&typeof item.answerKey!=='string')||
     (role==='viber'&&!item.revealed&&item.answerKey!==null))throw Error('INVALID_WORKSPACE_SNAPSHOT')
  return item
 }
 if(prompt)publicPrompt(prompt)
 const history=next.history.map(publicPrompt)
 if(next.presentedPromptId!==null&&(!isRoomId(next.presentedPromptId)||
   (next.presentedPromptId!==prompt?.id&&!history.some(p=>p.id===next.presentedPromptId))))throw Error('INVALID_WORKSPACE_SNAPSHOT')
 const cue=next.presentationCue as Record<string,unknown>|null
 if(cue!==null&&(!cue||typeof cue!=='object'||Array.isArray(cue)||next.status!=='active'||next.presentationBlank||
    cue.promptId!==prompt?.id||!prompt||!['pointer','spotlight'].includes(String(cue.mode))||
    typeof cue.x!=='number'||!Number.isInteger(cue.x)||cue.x<0||cue.x>1000||
    typeof cue.y!=='number'||!Number.isInteger(cue.y)||cue.y<0||cue.y>1000||
    typeof cue.remainingMs!=='number'||!Number.isFinite(cue.remainingMs)||cue.remainingMs<=0||cue.remainingMs>3000))throw Error('INVALID_WORKSPACE_SNAPSHOT')
 if(next.presentationBlank&&(next.status!=='active'||!prompt))throw Error('INVALID_WORKSPACE_SNAPSHOT')
 if(current){
  if(current.roomId!==roomId||current.role!==role)throw Error('INVALID_WORKSPACE_SNAPSHOT')
  if(current.status==='ended'||version<Number(current.version)||seq<Number(current.presentedSeq))return current
 }
 return next
}


/** Shared transport, not another room store or connection engine.
 * The renderer supplies its already-registered identity and device in fields;
 * it owns serial commands, refresh order, media lifecycle and snapshot state.
 */
async function requestNativeClassroom(input:{
 expectedId:string;action:'start'|'wait_status'|'wait_request'|'join'|'get'|'wait_list'|'wait_decide'|'help'|'lower'|'ack'|'leave'|'end';
 fields:Record<string,unknown>;signal:AbortSignal;personId?:string;
 transport?:typeof fetch
}):Promise<NativeReply>{
 const {expectedId,action,fields,signal,personId,transport=fetch}=input
 if(!isRoomId(expectedId)||(personId!==undefined&&!isRoomId(personId)))throw Error('INVALID_IDENTIFIER')
 signal.throwIfAborted()
 const controller=new AbortController()
 const abort=()=>controller.abort()
 signal.addEventListener('abort',abort,{once:true})
 const timer=setTimeout(abort,10000)
 try{
  const response=await transport('/api/onlineteacherv3/classroom',{
   method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,
   headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,action,expectedId})
  })
  const result=await response.json()
  signal.throwIfAborted()
  controller.signal.throwIfAborted()
  if(!response.ok||result?.ok!==true)throw Error(typeof result?.code==='string'?result.code:'TEMPORARILY_UNAVAILABLE')
  const identity=result.identity
  if(!result.data||typeof result.data!=='object'||Array.isArray(result.data)||!identity||!isRoomId(identity.personId)||
     (identity.username!==null&&(typeof identity.username!=='string'||!/^[a-z][a-z0-9_]{2,23}$/.test(identity.username))))throw Error('INVALID_RESPONSE')
  if(personId&&personId!==identity.personId)throw Error('IDENTITY_CHANGED')
  return {data:result.data,identity:{personId:identity.personId,username:identity.username}}
 }finally{
  clearTimeout(timer)
  signal.removeEventListener('abort',abort)
 }
}

function nativeError(code:string){
 switch(code){
  case 'SIGN_IN_REQUIRED':return 'Sign in again to continue.'
  case 'ACCOUNT_CHANGED':case 'IDENTITY_CHANGED':return 'Your account changed. Refresh before entering.'
  case 'ADMISSION_DENIED':case 'ACCESS_DENIED':return 'Admission was declined or is unavailable for this account.'
  case 'ROOM_ENDED':return 'This classroom has ended.'
  case 'FEATURE_DISABLED':return 'Live classroom is unavailable.'
  default:return 'Classroom connection could not be confirmed. Retry to check your admission.'
 }
}
export { selectNativeWorkspaceSnapshot, requestNativeClassroom }

function nativeDevice(expectedId:string,roomId:string){
 const key='v3:native-device:'+expectedId+':'+roomId
 const old=sessionStorage.getItem(key)
 if(isRoomId(old))return old
 const id=crypto.randomUUID()
 sessionStorage.setItem(key,id)
 return id
}
function nativeResumeKey(expectedId:string,roomId:string){return 'v3:native-resume:'+expectedId+':'+roomId}
export function clearNativeClassroomResume(expectedId:string,roomId:string){
 try{sessionStorage.removeItem(nativeResumeKey(expectedId,roomId))}catch{/* storage unavailable */}
}
// A confirmed explicit leave differs from browsing. This marker is only a
// device-local recovery hint; the next join still rechecks server admission.
function nativeDepartureKey(expectedId:string,roomId:string){return 'v3:native-departed:'+expectedId+':'+roomId}
export function markNativeClassroomDeparted(expectedId:string,roomId:string){
 clearNativeClassroomResume(expectedId,roomId)
 try{sessionStorage.setItem(nativeDepartureKey(expectedId,roomId),'left')}catch{/* storage unavailable */}
}
type NativeAdmissionProps={room:string;expectedId:string;renderWorkspace:(registered:NativeRegistration)=>ReactNode}
export function NativeClassroomAdmission(props:NativeAdmissionProps){
 return <NativeAdmissionInner key={props.expectedId+':'+props.room.toLowerCase()} {...props}/>
}
function NativeAdmissionInner({room,expectedId,renderWorkspace}:NativeAdmissionProps){
 const roomId=room.toLowerCase()
 const [intent,setIntent]=useState(0)
 const [phase,setPhase]=useState<'idle'|'checking'|'pending'|'denied'|'error'|'ended'|'account'>('idle')
 const [message,setMessage]=useState('')
 const [registration,setRegistration]=useState<NativeRegistration|null>(null)
 // Resume only a previously registered room in this tab and account. An
 // invitation on a fresh device still requires an explicit request gesture.
 useEffect(()=>{
  try{if(sessionStorage.getItem(nativeResumeKey(expectedId,roomId))==='registered'){setIntent(value=>value||-1);return}}catch{/* the URL is only a hint */}
  const hints=new URLSearchParams(location.search).getAll('resumeRoom')
  if(hints.length===1&&hints[0].toLowerCase()===roomId){
   let departed=false
   try{departed=sessionStorage.getItem(nativeDepartureKey(expectedId,roomId))==='left'}catch{/* storage unavailable */}
   setIntent(value=>value||(departed?-3:-2))
  }
 },[expectedId,roomId])
 useEffect(()=>{
  if(!intent)return
  const controller=new AbortController()
  let timer:ReturnType<typeof setTimeout>|undefined
  let requestAllowed=intent>0,personId:string|undefined
  const signal=controller.signal
  const command:NativeCommand=(action,fields)=>requestNativeClassroom({expectedId,action,fields,signal,personId})
  const tick=async()=>{
   if(signal.aborted)return
   setPhase('checking')
   try{
    const next=await advanceNativeAdmission({roomId,expectedId,presenceDeviceId:nativeDevice(expectedId,roomId),command,signal,requestAllowed,personId,recover:intent===-1?'registered':intent===-2?'continuity':undefined})
    if(signal.aborted)return
    requestAllowed=false
    if(next.phase==='registered'){
     try{sessionStorage.setItem(nativeResumeKey(expectedId,roomId),'registered');sessionStorage.removeItem(nativeDepartureKey(expectedId,roomId))}catch{/* do not block confirmed entry */}
     setRegistration(next.registration);return
    }
    personId=next.identity.personId
    if(next.phase==='pending'){
     setPhase('pending')
     timer=setTimeout(()=>void tick(),2000)
    }else if(next.phase==='denied'){clearNativeClassroomResume(expectedId,roomId);setPhase('denied')}
    else{setMessage('Admission is no longer pending. Request again if you want to join.');setPhase('error')}
   }catch(error){
    if(signal.aborted)return
    const code=error instanceof Error?error.message:'TEMPORARILY_UNAVAILABLE'
    if(['ROOM_ENDED','ADMISSION_DENIED','ACCESS_DENIED','ACCOUNT_CHANGED','IDENTITY_CHANGED','SIGN_IN_REQUIRED'].includes(code))clearNativeClassroomResume(expectedId,roomId)
    setMessage(nativeError(code))
    setPhase(code==='ROOM_ENDED'?'ended':code==='ADMISSION_DENIED'||code==='ACCESS_DENIED'?'denied':code==='ACCOUNT_CHANGED'||code==='IDENTITY_CHANGED'||code==='SIGN_IN_REQUIRED'?'account':'error')
   }
  }
  void tick()
  return()=>{controller.abort();if(timer!==undefined)clearTimeout(timer)}
 },[intent,roomId,expectedId])
 if(registration)return <>{renderWorkspace(registration)}</>
 const terminal=phase==='denied'||phase==='ended'||phase==='account'
 return <section className={styles.card} aria-labelledby="native-admission-title">
  <h1 id="native-admission-title">Join VibeClass</h1>
  <p role={phase==='error'||terminal?'alert':'status'}>{phase==='idle'?'Request admission to enter this classroom.':phase==='checking'?'Checking admission…':phase==='pending'?'Waiting for teacher approval. You will enter automatically when admitted.':phase==='denied'?(message||'Admission was declined.'):message}</p>
  {(phase==='idle'||phase==='error')&&<button type="button" className={styles.primary} data-v3-action="request-admission" onClick={()=>{setMessage('');setPhase('checking');setIntent(n=>Math.max(n,0)+1)}}>{phase==='error'?'Retry admission':'Request admission'}</button>}
  {phase==='pending'&&<button type="button" className={styles.link} onClick={()=>{setIntent(0);setPhase('idle')}}>Cancel waiting</button>}
  {terminal&&<Link href="/onlineteacherv3">Back to VibeSchool</Link>}
 </section>
}
