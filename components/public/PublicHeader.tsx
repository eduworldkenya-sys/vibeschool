import Image from 'next/image'
import Link from 'next/link'
import { TrackedLink } from './TrackedLink'
import { PublicJourneyTracker } from './PublicJourneyTracker'
import { PublicSkipLink } from './PublicSkipLink'
import styles from './PublicShell.module.css'

type PublicHeaderProps = { product?: string; compact?: boolean; navigation?: ReadonlyArray<readonly [string, string]> }

const primaryNav = [['/onlineteacherv3', 'VibeClass']] as const

export function PublicHeader({ product, compact = false, navigation }: PublicHeaderProps) {
  const displayedNav: ReadonlyArray<readonly [string, string]> = navigation ?? (compact ? [['/', 'Home'], ['/pathways', 'Pathways']] : primaryNav)
  const showProductLabel = product && !compact && !primaryNav.some(([, label]) => label === product)
  return <>
    <PublicJourneyTracker />
    <PublicSkipLink className={styles.skip}>Skip to content</PublicSkipLink>
    <header className={`${styles.header} ${compact ? styles.compactHeader : ''}`}>
      <div className={styles.headerInner}>
        <Link href="/" aria-label="VibeSchool home" className={styles.brand}>
          <span className={styles.productLockup}>
            <Image src="/brand/vibeschool-wordmark.svg" alt="VibeSchool" width={620} height={160} priority className={styles.logo}/>
            <Image src="/brand/vibeschool-wordmark-dark.svg" alt="" aria-hidden="true" width={620} height={160} className={styles.logoDark}/>
            {showProductLabel ? <><span className={styles.divider} aria-hidden="true"/><span className={styles.productName}>{product}</span></> : null}
          </span>
        </Link>
        <nav className={styles.nav} aria-label="Public navigation">
          {displayedNav.map(([href,label]) => <Link key={href} href={href} aria-current={(compact && href === '/pathways') || product === label ? 'page' : undefined}>{label}</Link>)}
          {!compact && <TrackedLink href="/onlineteacherv3" event="public_auth_signin" className={styles.signin}>Sign in</TrackedLink>}
        </nav>
        <details className={styles.mobileMenu}>
          <summary aria-label="Open public navigation">Menu</summary>
          <nav className={styles.mobilePanel} aria-label="Mobile public navigation">
            {displayedNav.map(([href,label]) => <Link key={href} href={href} aria-current={product === label ? 'page' : undefined}>{label}</Link>)}
            <TrackedLink href="/onlineteacherv3" event="public_auth_signin" className={styles.mobileSignin}>Sign in</TrackedLink>
          </nav>
        </details>
      </div>
    </header>
  </>
}
