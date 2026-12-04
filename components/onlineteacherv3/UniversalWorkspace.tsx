'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import styles from './UniversalWorkspace.module.css'

// Presentation only: one account and the existing engines retain authority.
// These are public product destinations, not institutional roles.
const destinations = [
  { label: 'Home', href: '/' },
  { label: 'Studio', href: '/vibestudio' },
  { label: 'Resources', href: '/vibeschool/resources' },
  { label: 'Publishing', href: '/vibeschool/publishing' },
] as const

export function UniversalWorkspace({ children, current }: {
  children: ReactNode
  current: typeof destinations[number]['label']
}) {
  return <div className={styles.workspace}>
    <header className={styles.header}>
      <div className={styles.headerInner}>
        {/* The public root is a middleware-rewritten HTML document, not a Next page. Full document navigation is required. */}
        <Link href="/" prefetch={false} onNavigate={event => { event.preventDefault(); window.location.assign("/") }} className={styles.brand} aria-label="VibeSchool home">
          <span className={styles.mark} aria-hidden="true" />
          VibeSchool
        </Link>
        <nav aria-label="VibeSchool workspace" className={styles.nav}>
          {destinations.map(item => <a key={item.href} href={item.href} aria-current={current === item.label ? 'page' : undefined}>{item.label}</a>)}
        </nav>
      </div>
    </header>
    <div className={styles.content} data-workspace={current.toLowerCase()}>{children}</div>
  </div>
}
