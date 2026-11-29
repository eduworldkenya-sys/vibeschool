import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicHeader } from '@/components/public/PublicHeader'
import styles from './home.module.css'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  title: 'VibeClass',
  description: 'Start a live class with VibeClass by VibeSchool.',
}

export default function VibeClassLanding() {
  return <div className={styles.page}>
    <PublicHeader />
    <main id="main-content" tabIndex={-1}>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <p className={styles.eyebrow}>VIBECLASS</p>
          <h1>Teach live, without limits</h1>
          <p className={styles.lead}>Go live and teach your learners in VibeClass.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/onlineteacherv1">Go Live</Link>
          </div>
        </div>
      </section>
    </main>
  </div>
}
