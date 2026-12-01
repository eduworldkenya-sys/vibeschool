'use client'

import Link from 'next/link'
import { useState } from 'react'
import { PanelTop, Users, Video } from 'lucide-react'
import styles from './VibeClassLaunch.module.css'
import pro from './VibeStudioPro.module.css'
import {ExecutiveDialog} from './ExecutiveDialog'
import VibeClassDiscovery from './VibeClassDiscovery'
import VibeClassAccountMenu, { type AccountRequest } from './VibeClassAccountMenu'

type Props = {
  busy?: boolean
  online?: boolean
  error?: string
  onGoLive?: (title: string) => void
  onPrepare?: () => void
  onRehearse?: () => void
  preparedTitle?: string
  resuming?: boolean
  initialJoinDestination?: string
}

export default function VibeClassLaunch({busy=false,online=true,error,onGoLive,onPrepare,onRehearse,preparedTitle,resuming,initialJoinDestination}:Props){
  const [ready,setReady]=useState(false)
  const [sessionTitle,setSessionTitle]=useState('')
  const [request,setRequest]=useState<AccountRequest | undefined>(initialJoinDestination ? {mode:'login',destination:initialJoinDestination} : undefined)
  return <main className={`${styles.launch} ${!initialJoinDestination?styles.withDiscovery:''}`} aria-label="VibeClass">
    <header className={styles.header}><span className={styles.brand}>VibeSchool</span><span className={styles.product}>VibeClass</span><VibeClassAccountMenu request={request} signedIn={!!onGoLive}/></header>
    <section className={styles.hero} aria-label="Teach and learn live">
      <button className={styles.go} type="button" disabled={busy||!online} aria-busy={busy} title={resuming?'Resume your live class':undefined} onClick={()=>{if(!onGoLive){setRequest({mode:'login',destination:'/onlineteacherv1'});return}if(resuming||!preparedTitle){onGoLive(preparedTitle||'');return}setSessionTitle(preparedTitle);setReady(true)}}><Video aria-hidden="true"/>Go Live</button>
      <button className={styles.join} type="button" onClick={()=>setRequest({mode:'join'})}><Users size={20} aria-hidden="true"/>Join a class</button>
      {(onPrepare||onRehearse)&&<div className={styles.actions}>
        {onPrepare&&<button type="button" onClick={onPrepare} disabled={busy}><PanelTop aria-hidden="true" size={18}/>Open private studio</button>}
        {onRehearse&&<button type="button" onClick={onRehearse} disabled={busy}>Rehearse privately</button>}
      </div>}
      <Link href="/onlineteacherv1?marketplace=1">VibeTutor Marketplace</Link>
      {preparedTitle&&<p>Ready to present · {preparedTitle}</p>}
      {busy&&<p role="status">Connecting…</p>}
      {!online&&<p role="status">Reconnect to go live.</p>}
      {error&&<p role="alert">{error}</p>}
    </section>
    {ready&&onGoLive&&<ExecutiveDialog title="Prepare for Live" onClose={()=>{if(!busy)setReady(false)}}><form className={pro.readyForm} onSubmit={e=>{e.preventDefault();if(busy||!online||!sessionTitle.trim())return;setReady(false);onGoLive(sessionTitle.trim())}}><div className={pro.liveNow}><strong>Prepared presentation</strong><span>{preparedTitle}</span><small>Vibers will only see what you explicitly present.</small></div><label>Session title<input aria-label="Session title" value={sessionTitle} maxLength={120} disabled={busy} onChange={e=>setSessionTitle(e.target.value)}/></label><div className={pro.liveNow}><strong>Waiting room</strong><span>Public session · Vibers request admission before joining.</span></div><p>Microphone access and speaking permission are controlled inside the live room.</p><div className={pro.readyActions}><button type="button" disabled={busy} onClick={()=>setReady(false)}>Keep preparing</button><button type="submit" disabled={busy||!online||!sessionTitle.trim()}><Video size={19}/>Start live class</button></div></form></ExecutiveDialog>}
    {!initialJoinDestination&&<div className={styles.discoveryWrap}><VibeClassDiscovery onSignIn={()=>setRequest({mode:'login',destination:'/onlineteacherv1'})}/></div>}
  </main>
}
