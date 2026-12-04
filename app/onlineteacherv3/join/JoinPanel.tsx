'use client'

import Link from 'next/link'
import {useEffect,useState,type FormEvent} from 'react'
import {classroomJoinHref,parseClassroomInvitation} from '@/lib/live/v3-join-route.mjs'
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
