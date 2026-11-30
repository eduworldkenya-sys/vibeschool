import Link from 'next/link'
import { Users, Video } from 'lucide-react'
import styles from './VibeClassLaunch.module.css'
import VibeClassAccountMenu from './VibeClassAccountMenu'

type Props = {
  busy?: boolean
  online?: boolean
  error?: string
  onGoLive?: () => void
}

export default function VibeClassLaunch({ busy = false, online = true, error, onGoLive }: Props) {
  return <main className={styles.launch} aria-label="VibeClass">
    <header className={styles.header}>
      <span className={styles.brand}>VibeSchool</span>
      <span className={styles.product}>VibeClass</span>
      <VibeClassAccountMenu/>
    </header>
    <section className={styles.hero} aria-label="Live sessions">
      {onGoLive
        ? <button type="button" className={styles.go} disabled={busy || !online} onClick={onGoLive} aria-busy={busy}>
          <Video aria-hidden="true"/>Go Live
        </button>
        : <Link className={styles.go} href="/login?redirect=%2Fonlineteacherv1"><Video aria-hidden="true"/>Go Live</Link>}
      <Link className={styles.join} href="/onlineteacherv1/join"><Users aria-hidden="true" size={18}/>Join a class</Link>
      {busy && <p role="status">Connecting…</p>}
      {!online && <p role="status">Reconnect to go live.</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  </main>
}
