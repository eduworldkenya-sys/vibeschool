'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { validateUsername } from '../../lib/identity/username'
import { INTEREST_OPTIONS, usernameSuggestions, buildSubmission, type FormValues, type MissingFields, type OnboardingSubmission, type PolicyDocuments } from './form-model'
import styles from './signup.module.css'

type Availability = 'idle' | 'checking' | 'available' | 'unavailable' | 'error'
type Props = {
  newAccount: boolean
  missing: MissingFields
  initialDisplayName: string
  policies: PolicyDocuments
  currentYear: number
  checkUsername: (username: string, signal: AbortSignal) => Promise<boolean>
  submitOnboarding: (submission: OnboardingSubmission) => Promise<{ ok: true } | { ok: false; message: string }>
}

export default function SignupForm({ newAccount, missing, initialDisplayName, policies, currentYear, checkUsername, submitOnboarding }: Props) {
  const [values, setValues] = useState<FormValues>({ displayName: initialDisplayName, username: missing.username ? usernameSuggestions(initialDisplayName)[0] ?? '' : '', day: '', month: '', year: '', accepted: false, interests: [] })
  const [availability, setAvailability] = useState<Availability>('idle')
  const [checkedUsername, setCheckedUsername] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const pending = useRef(false)
  const suggestions = usernameSuggestions(values.displayName)
  const normalized = validateUsername(values.username)
  const effectiveAvailability = normalized === checkedUsername ? availability : normalized ? 'checking' : 'idle'
  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setValues(previous => ({ ...previous, [key]: value }))

  useEffect(() => {
    if (!missing.username || !normalized) { setAvailability('idle'); setCheckedUsername(''); return }
    const controller = new AbortController()
    setCheckedUsername(normalized)
    setAvailability('checking')
    const timer = window.setTimeout(() => {
      checkUsername(normalized, controller.signal).then(available => {
        if (!controller.signal.aborted) setAvailability(available ? 'available' : 'unavailable')
      }).catch(() => { if (!controller.signal.aborted) setAvailability('error') })
    }, 300)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [missing.username, normalized, checkUsername, retry])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const result = buildSubmission(missing, values, policies)
    if (!result.ok) { setMessage(result.message); return }
    if (missing.username && effectiveAvailability !== 'available') { setMessage('Choose an available username before continuing.'); return }
    pending.current = true
    setBusy(true); setMessage('')
    try {
      const response = await submitOnboarding(result.submission)
      if (!response.ok) setMessage(response.message)
    } catch { setMessage('Could not save your information. Please try again.') }
    finally { pending.current = false; setBusy(false) }
  }

  return <main className={styles.page}>
    <section className={styles.card} aria-labelledby="onboarding-title">
      <header className={styles.brand}><strong>VibeSchool</strong><p>Teach. Learn. Connect.</p></header>
      <h1 id="onboarding-title">{newAccount ? 'Create your profile' : 'Complete your account'}</h1>
      {!newAccount && <p className={styles.hint}>Your existing account and content will be retained.</p>}
      <form onSubmit={submit}>
        <fieldset className={styles.fields} disabled={busy}>
          {missing.displayName && <label>Display name<input autoComplete="name" maxLength={100} required value={values.displayName} onChange={e => update('displayName', e.target.value)} /></label>}
          {missing.username && <div><label>Choose your username<input autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={25} required placeholder="@username" value={values.username} onChange={e => update('username', e.target.value)} aria-describedby="username-status" /></label>
            <div className={styles.suggestions} aria-label="Suggested usernames">{suggestions.filter(candidate => candidate !== normalized).map(candidate => <button key={candidate} type="button" className={styles.suggestion} onClick={() => update('username', candidate)}> @{candidate}</button>)}</div>
            <p id="username-status" role="status" className={effectiveAvailability === 'available' ? styles.available : styles.hint}>{effectiveAvailability === 'available' ? 'Username available' : effectiveAvailability === 'unavailable' ? 'Username unavailable' : effectiveAvailability === 'checking' ? 'Checking availability…' : effectiveAvailability === 'error' ? 'Unable to check availability.' : '3–24 letters, digits or underscores.'}</p>
            {effectiveAvailability === 'error' && <button type="button" className={styles.retry} onClick={() => setRetry(n => n + 1)}>Retry availability check</button>}
          </div>}
          {missing.birthDate && <fieldset className={styles.date}><legend>Date of birth</legend><div className={styles.dateGrid}>
            <select aria-label="Day" autoComplete="bday-day" required value={values.day} onChange={e => update('day', e.target.value)}><option value="">Day</option>{Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}</select>
            <select aria-label="Month" autoComplete="bday-month" required value={values.month} onChange={e => update('month', e.target.value)}><option value="">Month</option>{['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((month, i) => <option key={month} value={i + 1}>{month}</option>)}</select>
            <select aria-label="Year" autoComplete="bday-year" required value={values.year} onChange={e => update('year', e.target.value)}><option value="">Year</option>{Array.from({ length: 121 }, (_, i) => currentYear - i).map(year => <option key={year} value={year}>{year}</option>)}</select>
          </div><p className={styles.hint}>Your date of birth is private.</p></fieldset>}
          {newAccount && <fieldset className={styles.date}><legend>What interests you? (Optional)</legend>
            <p className={styles.hint}>Choose topics you enjoy, or skip. Your choices do not affect account eligibility.</p>
            <div className={styles.suggestions}>{INTEREST_OPTIONS.map(([id, label]) => {
              const selected = values.interests?.includes(id) ?? false
              return <button key={id} type="button" aria-pressed={selected} className={styles.suggestion} onClick={() => setValues(previous => {
                const interests = previous.interests ?? []
                return { ...previous, interests: interests.includes(id) ? interests.filter(topic => topic !== id) : [...interests, id] }
              })}>{label}</button>
            })}</div>
          </fieldset>}
          {missing.policies && <div className={styles.consent}><input type="checkbox" id="v3-policy-consent" required checked={values.accepted} onChange={e => update('accepted', e.target.checked)} /><label htmlFor="v3-policy-consent">I agree to the <a href={policies.terms.href} target="_blank" rel="noopener noreferrer">{policies.terms.label}</a> and <a href={policies.community.href} target="_blank" rel="noopener noreferrer">{policies.community.label}</a> and acknowledge the <a href={policies.privacy.href} target="_blank" rel="noopener noreferrer">{policies.privacy.label}</a>.</label></div>}
        </fieldset>
        {message && <p role="alert" className={styles.error}>{message}</p>}
        <button type="submit" className={styles.primary} disabled={busy || (missing.username && effectiveAvailability !== 'available')}>{busy ? 'Saving…' : newAccount ? 'Create account' : 'Continue'}</button>
      </form>
      <p className={styles.footer}>One account. Unlimited possibilities.</p>
    </section>
  </main>
}
