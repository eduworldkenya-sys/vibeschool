'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { classroomJoinHref, parseClassroomInvitation } from '@/lib/live/v3-join-route.mjs'
import styles from './join.module.css'

export default function JoinPanel({ room, signedIn, invalid = false }: {room?:string; signedIn:boolean; invalid?:boolean}) {
  const [input,setInput]=useState('')
  const [error,setError]=useState(invalid?'This classroom invitation is not valid.':'')
  const [busy,setBusy]=useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id=parseClassroomInvitation(input,window.location.origin)
    if(!id){setError('Enter a valid VibeSchool classroom link or room ID.');return}
    window.location.assign(classroomJoinHref(id))
  }
  async function signIn() {
    setBusy(true);setError('')
    try {
      const response=await fetch('/api/onlineteacherv3/account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'login',next:classroomJoinHref(room)})})
      const result=await response.json()
      if(!response.ok||!result.ok||typeof result.url!=='string')throw new Error(result.message||'Google sign-in could not be started.')
      window.location.assign(result.url)
    } catch {
      setError('Google sign-in could not be started. Try again.');setBusy(false)
    }
  }
  return <main className={styles.page}>
    <header className={styles.header}><Link href="/onlineteacherv3">VibeSchool</Link><span>VibeClass</span></header>
    <section className={styles.card} aria-labelledby="join-title">
      <small>VIBECLASS</small><h1 id="join-title">Join a class</h1>
      {room&&!signedIn?<><p>Sign in to request admission. Your host decides who can enter.</p>
        <button className={styles.primary} type="button" disabled={busy} onClick={()=>void signIn()}>{busy?'Connecting…':'Continue with Google'}</button>
        <Link href={classroomJoinHref()}>Use another invitation</Link></>:<form onSubmit={submit}>
          <label htmlFor="classroom-invitation">Class link or room ID</label>
          <input id="classroom-invitation" value={input} onChange={e=>setInput(e.target.value)} autoComplete="off" required placeholder="Paste an invitation"/>
          <button className={styles.primary} type="submit">Continue</button>
        </form>}
      {error&&<p role="alert" className={styles.error}>{error}</p>}
      <Link href="/onlineteacherv3">Back to VibeSchool</Link>
    </section>
  </main>
}
