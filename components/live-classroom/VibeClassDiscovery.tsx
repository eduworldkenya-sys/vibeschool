'use client'
import {useRef,useState} from 'react'
import Link from 'next/link'
import {Search,Video} from 'lucide-react'
import {useOnlineLiveDiscovery} from '@/components/vibetutor/useOnlineLiveDiscovery'
import {onlineLiveRoomHref,matchesOnlineLiveRoom} from '@/components/vibetutor/OnlineLiveDiscovery'
import {rank} from '@/lib/vibe-intelligence/engine'
import {useIntelligence} from '@/lib/vibe-intelligence/useIntelligence'
import VibeIntelligenceSettings from './VibeIntelligenceSettings'
import ContinueLearning from './ContinueLearning'
import styles from './VibeClassDiscovery.module.css'

export default function VibeClassDiscovery({onSignIn,searchQuery,onSearchChange}:{onSignIn:()=>void;searchQuery?:string;onSearchChange?:(value:string)=>void}){
 const [localQuery,setLocalQuery]=useState('')
 const query=searchQuery??localQuery
 const setQuery=onSearchChange??setLocalQuery
 const lastSearch=useRef({accountId:null as string|null,query:''})
 const {rooms,status,retry}=useOnlineLiveDiscovery()
 const intelligence=useIntelligence()
 const results=intelligence.profile.enabled?rank(rooms,query,intelligence.profile):rooms.filter(room=>matchesOnlineLiveRoom(room,query))
 return <section className={styles.discovery} aria-labelledby="vibe-discovery-heading">
  <div className={styles.heading}><div><h2 id="vibe-discovery-heading">Discover live sessions</h2><p>Explore what people are sharing right now.</p></div><Link href="/onlineteacherv1?marketplace=1">Explore experts and upcoming classes</Link></div>
  <form onSubmit={e=>{e.preventDefault();const q=query.trim().toLowerCase();if(q&&(lastSearch.current.accountId!==intelligence.accountId||q!==lastSearch.current.query)){lastSearch.current={accountId:intelligence.accountId,query:q};intelligence.signal('search',q)}}}><label className={styles.search}><Search size={18} aria-hidden="true"/><input type="search" aria-label="Search live sessions" placeholder="Search sessions or hosts" value={query} onChange={e=>setQuery(e.target.value)}/><button type="submit">Search</button></label></form>
  {intelligence.available&&status==='ready'&&<details><summary>Discovery preferences</summary><VibeIntelligenceSettings key={intelligence.accountId} profile={intelligence.profile} busy={intelligence.busy} error={intelligence.error} update={intelligence.update}/></details>}
  {status==='ready'&&intelligence.available&&intelligence.profile.enabled&&intelligence.accountId&&!query.trim()&&<ContinueLearning key={intelligence.accountId} accountId={intelligence.accountId}/>}
  <div aria-live="polite" role="status" className={styles.status}>
   {status==='loading'?'Checking live sessions…':status==='signed-out'?<>Sign in to see available live sessions. <button type="button" onClick={onSignIn}>Sign in</button></>:status==='unavailable'?<>Live discovery is unavailable. <button type="button" onClick={retry}>Retry</button></>:results.length===0?query.trim()?'No matching live sessions.':'No public sessions available right now.':null}
  </div>
  {status==='ready'&&results.length>0&&<div className={styles.grid}>{results.map(room=><article key={room.id} className={styles.room}><span className={styles.live}><Video size={15} aria-hidden="true"/> Live now</span><h3>{room.title}</h3><p>{room.teacherName||'VibeClass host'}</p>{room.waitingStatus==='denied'?<span>Admission declined</span>:<><Link href={onlineLiveRoomHref(room.id)} onClick={()=>intelligence.signal('join_intent',room.title)}>{room.waitingStatus==='pending'?'Check admission':room.waitingStatus==='admitted'?'Join live':'Request to join'}</Link>{intelligence.profile.enabled&&<div><button type="button" disabled={intelligence.busy} onClick={()=>intelligence.signal('useful',room.title)}>More like this</button><button type="button" disabled={intelligence.busy} onClick={()=>intelligence.signal('not_interested',room.title)}>Less like this</button></div>}</>}</article>)}</div>}
 </section>
}
