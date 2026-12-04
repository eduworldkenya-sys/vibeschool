"use client";

import React, { useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'
import { VibePublication, VibeChapter, FORMAT_META } from '@/lib/publishTypes'
import { ContentBlockEditor } from '@/components/global/publish/ContentBlockEditor'
import { LearningTransformPanel } from '@/components/read/LearningTransformPanel'
import { isStoryPublication, storyLandingHref } from '@/lib/learn/storyPublications'
import { publicationReturnAction } from '@/lib/read/publication-navigation.mjs'

import styles from './PublicationReader.module.css'

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('en-KE', { year: 'numeric', month: 'long', day: 'numeric' })
  } catch { return '' }
}

export default function ReadPublicationPage() {
  const params = useParams()
  const router = useRouter()
  const id = typeof params.id === 'string' ? params.id : ''
  const [publication, setPublication] = useState<VibePublication | null>(null)
  const [chapters, setChapters] = useState<VibeChapter[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [authorName, setAuthorName] = useState('')
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const contentsRef = useRef<HTMLDetailsElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusChapter = useRef(false)

  useEffect(() => {
    if (focusChapter.current) {
      focusChapter.current = false
      headingRef.current?.focus()
      headingRef.current?.scrollIntoView({ block: 'start' })
    }
  }, [activeIndex])

  useEffect(() => {
    let cancelled = false
    focusChapter.current = false
    setLoading(true)
    setNotFound(false)
    setLoadError(false)
    setPublication(null)
    setChapters([])
    setActiveIndex(0)
    setAuthorName('')
    if (!id) { setNotFound(true); setLoading(false); return }
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
    async function load() {
      const { data: { user } } = await sb.auth.getUser()
      if (cancelled) return
      setIsLoggedIn(!!user)
      const { data: pub, error: pe } = await sb.from('vibe_publications').select('*').eq('id', id).eq('status', 'published').maybeSingle()
      if (cancelled) return
      if (pe) throw pe
      if (!pub) { setNotFound(true); setLoading(false); return }
      // Old publication links for textbooks resolve to the one canonical Learn
      // textbook reader; no duplicate or dark legacy textbook UI.
      if (pub.format === 'vibetextbook') { router.replace('/read/textbook/' + encodeURIComponent(id)); return }
      // Existing public story links remain valid and now open the dedicated Originals book view.
      if (isStoryPublication(pub as VibePublication) && !new URLSearchParams(window.location.search).has('classic')) { router.replace(storyLandingHref(id)); return }
      const { data: chaps, error: chapterError } = await sb.from('vibe_chapters').select('*').eq('publication_id', id).in('status', ['published', 'locked']).order('number', { ascending: true })
      if (cancelled) return
      if (chapterError) throw chapterError
      setPublication(pub as VibePublication)
      setChapters((chaps || []) as VibeChapter[])
      // Read counting is best effort; storage or telemetry must not block the reader.
      try {
        const key = 'read_' + id
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1')
          void Promise.resolve(sb.rpc('increment_publication_reads', { pub_id: id, viewer_id: user?.id ?? null })).catch(() => undefined)
        }
      } catch { /* Storage can be disabled in a private browser. */ }
      // Public readers may not have permission to read author profiles.
      // Use an explicitly supplied eBook imprint before falling back to the author profile.
      const imprint = pub.format === 'ebook' && typeof pub.publication_name === 'string'
        ? pub.publication_name.trim()
        : ''
      if (imprint) {
        setAuthorName(imprint)
      } else {
        const { data: prof } = await sb.from('profiles').select('full_name').eq('id', pub.author_id).single()
        if (cancelled) return
        setAuthorName(prof?.full_name || 'Anonymous')
      }
      setLoading(false)
    }
    void load().catch(() => {
      if (!cancelled) { setLoadError(true); setLoading(false) }
    })
    return () => { cancelled = true }
  }, [id, router, retry])

  function returnToSource() {
    if (publicationReturnAction(document.referrer, window.location.origin, window.history.length) === 'back') router.back()
    else window.location.assign('/')
  }

  function selectChapter(index: number) {
    if (index < 0 || index >= chapters.length) return
    if (contentsRef.current) contentsRef.current.open = false
    if (index === activeIndex) {
      headingRef.current?.focus()
      headingRef.current?.scrollIntoView({ block: 'start' })
    } else {
      focusChapter.current = true
      setActiveIndex(index)
    }
  }

  if (loading) return <main className={styles.reader}><div className={styles.state} role="status"><span className={styles.spinner} aria-hidden="true" />Loading publication…</div></main>
  if (loadError) return <main className={styles.reader}><div className={styles.state} role="alert"><h1>Reader temporarily unavailable</h1><p>Check your connection and try again.</p><button className={styles.primary} onClick={() => setRetry(value => value + 1)}>Retry</button><button onClick={returnToSource}>Back to VibeSchool</button></div></main>
  if (notFound || !publication) return <main className={styles.reader}><div className={styles.state}><h1>Publication not found</h1><p>This publication may no longer be available.</p><button className={styles.primary} onClick={returnToSource}>Back to VibeSchool</button></div></main>

  const meta = FORMAT_META[publication.format]
  const activeChapter = chapters[activeIndex] ?? null
  const canReadChapter = (chapter: VibeChapter): boolean => {
    if (publication.pricing.type === 'free') return true
    if (chapter.status === 'published') return true
    if (publication.pricing.type === 'freemium') return chapter.number <= publication.pricing.freeChapters
    return false
  }

  return <main className={styles.reader}>
    <header className={styles.toolbar}>
      <nav aria-label="Publication navigation" className={styles.toolbarInner}>
        <button onClick={returnToSource} className={styles.back}>← Back</button>
        <span className={styles.brand}>VibeSchool <span>Reader</span></span>
        <span className={styles.position}>{chapters.length ? activeIndex + 1 : 0} / {chapters.length}</span>
      </nav>
    </header>
    <div className={styles.layout}>
      <section aria-label="Publication information" className={styles.summary}>
        {publication.cover_url && <img className={styles.cover} src={publication.cover_url} alt="" />}
        <div className={styles.summaryText}>
          <span className={styles.eyebrow}>{meta.label}</span>
          <h1>{publication.title}</h1>
          {publication.subtitle && <p>{publication.subtitle}</p>}
          <div className={styles.metadata}><strong>{authorName}</strong><span>{fmtDate(publication.published_at || publication.created_at)}</span><span>{chapters.length} {meta.chapterPlural.toLowerCase()}</span></div>
          {publication.description && <details className={styles.description}><summary>About this publication</summary><p>{publication.description}</p></details>}
        </div>
      </section>
      <details className={styles.contents} ref={contentsRef}>
        <summary>{meta.chapterPlural} <span className={styles.position}>{chapters.length}</span></summary>
        <nav aria-label={meta.chapterPlural} className={styles.chapterList}>
          {chapters.map((chap, idx) => <button type="button" key={chap.id} aria-current={idx === activeIndex ? 'step' : undefined} onClick={() => selectChapter(idx)} className={styles.chapter}>
            <span><span className={styles.eyebrow}>{meta.chapterLabel} {chap.number}</span><strong>{chap.title || (meta.chapterLabel + ' ' + chap.number)}</strong><small>{chap.word_count.toLocaleString()} words · {chap.reading_time_min} min</small></span>
            {!canReadChapter(chap) && <span className={styles.locked}>Locked</span>}
          </button>)}
          {!chapters.length && <p className={styles.empty}>No published chapters yet.</p>}
        </nav>
      </details>
      {activeChapter ? <article className={styles.article} aria-labelledby="publication-active-chapter">
        <div className={styles.eyebrow}>{meta.chapterLabel} {activeChapter.number}</div>
        <h2 id="publication-active-chapter" ref={headingRef} tabIndex={-1}>{activeChapter.title || (meta.chapterLabel + ' ' + activeChapter.number)}</h2>
        {canReadChapter(activeChapter) ? <>
          <div className={styles.blocks}>{activeChapter.blocks.map(block => <ContentBlockEditor key={block.id} block={block} format={publication.format} readOnly={true} isFocused={false} onFocus={() => {}} onUpdate={() => {}} onDelete={() => {}} onMoveUp={() => {}} onMoveDown={() => {}} />)}</div>
          <details className={styles.learning} key={activeChapter.id}><summary>Learning tools</summary><div className={styles.learningPanel}><LearningTransformPanel key={activeChapter.id} chapterId={activeChapter.id} chapterTitle={activeChapter.title || (meta.chapterLabel + ' ' + activeChapter.number)} /></div></details>
        </> : <section className={styles.lock} aria-label="Locked chapter">
          <h3>Paid {meta.chapterLabel}</h3>
          <p>{publication.pricing.type === 'freemium' ? 'First ' + publication.pricing.freeChapters + ' ' + meta.chapterPlural.toLowerCase() + ' are free.' : publication.pricing.type === 'paid' ? 'Price: KSh ' + publication.pricing.priceKsh + '.' : publication.pricing.type === 'school_license' ? 'Available via school license.' : 'This content requires purchase.'}</p>
          <p>Purchasing is not available in this reader.</p>
          {!isLoggedIn && <button className={styles.primary} onClick={() => window.location.assign('/')}>Sign in to VibeSchool</button>}
        </section>}
        <nav aria-label="Chapter navigation" className={styles.chapterNav}>
          <button type="button" disabled={activeIndex === 0} onClick={() => selectChapter(activeIndex - 1)}>← Previous</button>
          <span aria-live="polite" className={styles.position}>{activeIndex + 1} of {chapters.length}</span>
          <button type="button" disabled={activeIndex >= chapters.length - 1} onClick={() => selectChapter(activeIndex + 1)}>Next →</button>
        </nav>
      </article> : <section className={styles.article}><p className={styles.empty}>This publication has no readable chapters yet.</p></section>}
    </div>
  </main>
}
