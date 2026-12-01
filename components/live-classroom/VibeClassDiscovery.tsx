'use client'

import {useState} from 'react'
import Link from 'next/link'
import {Search,Video} from 'lucide-react'
import {useOnlineLiveDiscovery} from '@/components/vibetutor/useOnlineLiveDiscovery'
import {onlineLiveRoomHref,matchesOnlineLiveRoom} from '@/components/vibetutor/OnlineLiveDiscovery'
import styles from './VibeClassDiscovery.module.css'

export default function VibeClassDiscovery({onSignIn,searchQuery,onSearchChange}:{onSignIn:()=>void;searchQuery?:string;onSearchChange?:(value:string)=>void}){
 const [localQuery,setLocalQuery]=useState('')
 const query=searchQuery??localQuery
 const setQuery=onSearchChange??setLocalQuery
 const {rooms,status,retry}=useOnlineLiveDiscovery()
 const results=rooms.filter(room=>matchesOnlineLiveRoom(room,query))
 return <section className={styles.discovery} aria-labelledby="vibe-discovery-heading">
  <div className={styles.heading}><div><h2 id="vibe-discovery-heading">Discover live sessions</h2><p>Explore what people are sharing right now.</p></div><Link href="/onlineteacherv1?marketplace=1">Explore experts and upcoming classes</Link></div>
  <label className={styles.search}><Search size={18} aria-hidden="true"/><input type="search" aria-label="Search live sessions" placeholder="Search sessions or hosts" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <div aria-live="polite" role="status" className={styles.status}>
   {status==='loading'?'Checking live sessions…':status==='signed-out'?<>Sign in to see available live sessions. <button type="button" onClick={onSignIn}>Sign in</button></>:status==='unavailable'?<>Live discovery is unavailable. <button type="button" onClick={retry}>Retry</button></>:results.length===0?query.trim()?'No matching live sessions.':'No public sessions available right now.':null}
  </div>
  {status==='ready'&&results.length>0&&<div className={styles.grid}>{results.map(room=><article key={room.id} className={styles.room}><span className={styles.live}><Video size={15} aria-hidden="true"/> Live now</span><h3>{room.title}</h3><p>{room.teacherName||'VibeClass host'}</p>{room.waitingStatus==='denied'?<span>Admission declined</span>:<Link href={onlineLiveRoomHref(room.id)}>{room.waitingStatus==='pending'?'Check admission':room.waitingStatus==='admitted'?'Join live':'Request to join'}</Link>}</article>)}</div>}
 </section>
}
