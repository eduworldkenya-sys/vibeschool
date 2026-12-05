'use client'

import { useRef, useState } from 'react'
import styles from './signup.module.css'

export default function AccountRecovery({ expectedId, retryPath, destination, reviewEnabled }: {
  expectedId: string; retryPath: string; destination: string; reviewEnabled: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [caseId, setCaseId] = useState('')
  const [message, setMessage] = useState('')
  const pending = useRef(false)
  async function requestReview() {
    if (pending.current || caseId) return
    pending.current = true; setBusy(true); setMessage('')
    try {
      const response = await fetch('/api/onlineteacherv3/onboarding', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request-review', expectedId }),
      })
      const result = await response.json()
      if (!response.ok || result.ok !== true || typeof result.caseId !== 'string') {
        setMessage(typeof result.message === 'string' ? result.message : 'Could not request review. Try again or contact support.')
        return
      }
      setCaseId(result.caseId)
    } catch { setMessage('Could not request review. Try again or contact support.') }
    finally { pending.current = false; setBusy(false) }
  }
  async function switchAccount() {
    if (pending.current) return
    pending.current = true; setBusy(true); setMessage('')
    try {
      const response = await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) throw new Error('Sign out failed')
      window.location.replace(destination)
    } catch { setMessage('Could not sign out. Please try again.') }
    finally { pending.current = false; setBusy(false) }
  }
  return <main className={styles.page}><section className={styles.card}>
    <div className={styles.brand}><strong>VibeSchool</strong><p>One VibeSchool account</p></div>
    <h1>Account eligibility review</h1>
    <p>Your current account is not eligible for this adult-only service. An existing age or account classification may need review. If you believe it is incorrect, request a correction.</p>
    <p className={styles.hint}>A review does not automatically grant access. Do not send your date of birth or identity documents in an ordinary support message.</p>
    {reviewEnabled && !caseId && <button type="button" className={styles.primary} disabled={busy} onClick={requestReview}>Request account review</button>}
    {caseId && <p role="status" className={styles.available}>Review requested. Keep your support reference: {caseId}. Return to this page to retry after support has resolved the classification.</p>}
    {message && <p role="alert" className={styles.error}>{message}</p>}
    <p><a href={retryPath}>Retry eligibility check</a></p>
    <p><a href="/contact">Contact VibeSchool support</a></p>
    <button className={styles.retry} type="button" disabled={busy} onClick={switchAccount}>Use another Google account</button>
  </section></main>
}
