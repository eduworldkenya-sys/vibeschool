import { Video } from 'lucide-react'
import styles from './VibeClassLaunch.module.css'
import VibeClassAccountMenu from './VibeClassAccountMenu'

export default function VibeClassLaunch({busy,online,error,onGoLive}:{busy:boolean;online:boolean;error:string;onGoLive:()=>void}){
  return <main className={styles.launch} aria-label="VibeClass">
    <header className={styles.header}><span className={styles.brand}>VibeSchool</span><span className={styles.product}>VibeClass</span><VibeClassAccountMenu/></header>
    <section className={styles.hero} aria-label="Start a live class">
      <button type="button" className={styles.go} disabled={busy||!online} onClick={onGoLive} aria-busy={busy}><Video aria-hidden="true" size={34}/><span>Go Live</span></button>
      {busy&&<p role="status">Connecting…</p>}
      {!online&&<p role="status">You are offline. Reconnect to go live.</p>}
      {error&&<p role="alert">{error} Select Go Live to retry.</p>}
    </section>
  </main>
}
