import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicHeader } from '@/components/public/PublicHeader'
import styles from './home.module.css'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  title: 'VibeSchool Online Teacher',
  description: 'Prepare lessons, invite learners and teach live with VibeSchool Online Teacher.',
}

export default function OnlineTeacherLanding() {
  return <div className={styles.page}>
    <PublicHeader />
    <main id="main-content" tabIndex={-1}>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <p className={styles.eyebrow}>VIBESCHOOL ONLINE TEACHER</p>
          <h1>Teach online with VibeSchool</h1>
          <p className={styles.lead}>Prepare your lesson, send your learners a classroom link, and go live from one workspace.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/onlineteacherv1">Start teaching</Link>
          </div>
        </div>
      </section>
    </main>
  </div>
}
