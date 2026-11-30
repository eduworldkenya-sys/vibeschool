'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Lock, LogOut, Shield, UserRound, Video, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import styles from './VibeClassAccountMenu.module.css'

type Account = { name: string; email: string }

export default function VibeClassAccountMenu() {
  const [account, setAccount] = useState<Account | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user || !active) return
        const { data } = await supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
        if (!active) return
        setAccount({ name: data?.full_name?.trim() || user.email?.split('@')[0] || 'Your account', email: user.email || '' })
      } catch { /* The existing classroom remains usable if profile display is unavailable. */ }
    }
    void load()
    return () => { active = false }
  }, [])

  async function logout() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok || !(await response.json()).ok) throw new Error('logout_failed')
      window.location.replace('/')
    } catch {
      setError('Could not log out. Check your connection and try again.')
      setBusy(false)
    }
  }

  if (!account) return null
  return <>
    <button ref={trigger} className={styles.avatar} type="button" aria-label="Your account" onClick={() => { setError(''); dialog.current?.showModal() }}>
      {account.name.charAt(0).toUpperCase()}
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="vibeclass-account-title" onClose={() => trigger.current?.focus()} onCancel={event => { if (busy) event.preventDefault() }} onClick={event => { if (event.target === event.currentTarget && !busy) dialog.current?.close() }}>
      <div className={styles.content}>
        <button className={styles.close} type="button" aria-label="Close account" disabled={busy} onClick={() => dialog.current?.close()}><X size={20}/></button>
        <div className={styles.lockup}><Video size={24}/> VibeSchool · VibeClass</div>
        <h1 id="vibeclass-account-title">Your account</h1>
        <div className={styles.profile}><span className={styles.initial} aria-hidden="true">{account.name.charAt(0).toUpperCase()}</span><div><strong>{account.name}</strong><small>{account.email}</small></div></div>
        <div className={styles.info}><UserRound size={20}/><span>One account to teach and learn.</span></div>
        <a className={styles.setting} href="/auth/forgot-password"><Lock size={20}/> Password recovery <ChevronRight size={17}/></a>
        <a className={styles.setting} href="/legal/privacy"><Shield size={20}/> Privacy and safety <ChevronRight size={17}/></a>
        <button className={styles.logout} type="button" disabled={busy} onClick={() => void logout()}><LogOut size={20}/> {busy ? 'Logging out…' : 'Log out'} <ChevronRight size={17}/></button>
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    </dialog>
  </>
}
