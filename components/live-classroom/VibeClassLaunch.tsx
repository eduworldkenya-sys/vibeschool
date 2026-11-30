import Link from 'next/link'
import { PanelTop, Video } from 'lucide-react'
import styles from './VibeClassLaunch.module.css'
import VibeClassAccountMenu from './VibeClassAccountMenu'

type Props = {
  busy?: boolean
  online?: boolean
  error?: string
  onGoLive?: (title: string) => void
  onPrepare?: () => void
  onRehearse?: () => void
  preparedTitle?: string
  resuming?: boolean
}

export default function VibeClassLaunch({busy=false,online=true,error,onGoLive,onPrepare,onRehearse,preparedTitle,resuming}:Props){
  return <main className={styles.launch} aria-label="VibeClass">
    <header className={styles.header}><span className={styles.brand}>VibeSchool</span><span className={styles.product}>VibeClass</span><VibeClassAccountMenu/></header>
    <section className={styles.hero} aria-labelledby="vibeclass-title">
      <h1 id="vibeclass-title">Teach and learn live</h1>
      <p>Host a session or join one. No school needed.</p>
      {onGoLive?<form className={styles.lesson} onSubmit={event=>{
        event.preventDefault()
        const title=new FormData(event.currentTarget).get('title')
        onGoLive(typeof title==='string'?title.trim():'')
      }}>
        {!resuming&&!preparedTitle&&<label>Session title<input name="title" maxLength={120} placeholder="Untitled session"/></label>}
        {preparedTitle&&<p>Ready to present · {preparedTitle}</p>}
        <button className={styles.go} disabled={busy||!online} aria-busy={busy}><Video aria-hidden="true" size={22}/>Go Live</button>
      </form>:<Link className={styles.go} href="/login?redirect=%2Fonlineteacherv1">Sign in to go live</Link>}
      <div className={styles.actions}>
        {onPrepare&&<button type="button" onClick={onPrepare} disabled={busy}><PanelTop aria-hidden="true" size={18}/>Prepare a session</button>}
        {onRehearse&&<button type="button" onClick={onRehearse} disabled={busy}>Rehearse privately</button>}
        <Link href="/onlineteacherv1/join">Join Live</Link>
        <Link href="/onlineteacherv1?marketplace=1">VibeTutor Marketplace</Link>
      </div>
      {busy&&<p role="status">Connecting…</p>}
      {!online&&<p role="status">Reconnect to go live.</p>}
      {error&&<p role="alert">{error}</p>}
    </section>
  </main>
}
