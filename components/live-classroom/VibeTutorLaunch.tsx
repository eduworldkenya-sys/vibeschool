import { Video } from 'lucide-react'
import styles from './VibeTutorLaunch.module.css'

export default function VibeTutorLaunch({busy,online,error,onGoLive}:{busy:boolean;online:boolean;error:string;onGoLive:()=>void}){
  return <main className={styles.launch} aria-label="VibeTutor">
    <header className={styles.header}><span className={styles.brand}>VibeSchool</span><span className={styles.product}>VibeTutor</span></header>
    <section className={styles.hero} aria-label="Start a live class">
      <button type="button" className={styles.go} disabled={busy||!online} onClick={onGoLive} aria-busy={busy}><Video aria-hidden="true" size={34}/><span>Go Live</span></button>
      {busy&&<p role="status">Connecting…</p>}
      {!online&&<p role="status">You are offline. Reconnect to go live.</p>}
      {error&&<p role="alert">{error} Select Go Live to retry.</p>}
    </section>
  </main>
}
