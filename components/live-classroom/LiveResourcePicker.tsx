'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { LIVE_LEARNER_ASSET_KINDS, LIVE_SCHOOL_GRADE_LABELS, liveResourcePages, readableLiveResourceText } from '@/lib/live/resourcePresentation'
import styles from './LiveResourcePicker.module.css'
import design from './VibeResourcePanel.module.css'
import {FileText,ChevronLeft,ChevronRight,Lock,Eye} from 'lucide-react'
import ClassroomIconButton from './ClassroomIconButton'
import {resourcePageRange,resourceSearchFilter,splitResourcePage,certifiedVersionId,resourceRequestIsCurrent} from '@/lib/live/resourceSearch'
import { TeachingDiagram, SLIDE_DIAGRAMS, diagramLabel, encodeSlide, type LiveSlide, type SlideDiagram } from './LiveSlideCanvas'
import {setStudioResource} from './LiveSlideProtocol'

export type RecentLibraryRef={id:string;version:string}
type ResourceChoice = {
  id: string
  title: string
  subject: string | null
  grade: string | null
  source: 'certified' | 'class'
  schemeLessonId?: string
  schemeTopic?: string
  lessonPlanId?: string
  planTopic?: string
  pinnedVersionId?: string
  linkedVersionId?: string | null
}
function matchesLinkedResource(item: ResourceChoice, query: string) {
  const needle = query.trim().toLocaleLowerCase()
  return [item.title, item.subject, item.grade, item.schemeTopic, item.planTopic]
    .some(value => value?.toLocaleLowerCase().includes(needle))
}

type Selected = { item: ResourceChoice; pages: string[]; version: string | null }
type SchemeRow = { id: string; topic: string | null }
type SchemeLink = { scheme_lesson_id: string | null; resource_id: string | null; resource_version_id: string | null }
type ReleasedRoot = { id: string; title: string; subject: string | null; grade: string | null; learning_resource_versions: unknown }

export function LiveResourcePicker({
  classId, lessonPlanId, schemeLessonId, canPresent, onPresent, onClose, onPrepare, dualActions=false, canPrepare=true, linkedOnly=false, compact=false,onPresentSlide,initialQuery='',recentRefs,onRemember,onPreviewChange,
}: {
  classId: string | null
  lessonPlanId: string | null
  schemeLessonId: string | null
  canPresent: boolean
  onPresent: (body: string) => void
  onClose: () => void
  onPrepare?: (slide: LiveSlide) => void
  dualActions?: boolean
  canPrepare?: boolean
  linkedOnly?: boolean
  compact?: boolean
  initialQuery?: string
  recentRefs?:readonly RecentLibraryRef[]
  onRemember?:(ref:RecentLibraryRef)=>void
  onPreviewChange?:(open:boolean)=>void
  onPresentSlide?: (slide:LiveSlide)=>Promise<void>
}) {
  const [items, setItems] = useState<ResourceChoice[]>([])
  const [query, setQuery] = useState(initialQuery)
  const [cataloguePage, setCataloguePage] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [loading, setLoading] = useState(true)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [schemeWarning, setSchemeWarning] = useState('')
  const [selected, setSelected] = useState<Selected | null>(null)
  const [page, setPage] = useState(0)
  const [diagram,setDiagram] = useState<SlideDiagram>('none')
  const request = useRef(0)
  const listRequest = useRef(0)
  const recentKey=recentRefs?.map(ref=>ref.id+':'+ref.version).sort().join('|')
  const previewChange=useRef(onPreviewChange);previewChange.current=onPreviewChange
  useEffect(()=>{previewChange.current?.(!!selected||opening);return()=>previewChange.current?.(false)},[selected,opening])

  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    const generation = ++listRequest.current
    const current = () => resourceRequestIsCurrent(generation,listRequest.current,alive)
    setLoading(true)
    setOpening(false)
    setHasNext(false)
    setItems([])
    setSelected(null)
    setDiagram('none')
    setError('')
    setSchemeWarning('')
    setListError('')
    async function fetchLibrary() {
      try {
        const auth = await supabase.auth.getUser()
        if (!current()) return
        if (auth.error || !auth.data.user) throw new Error('Sign in to select teaching resources.')
        const [from,to] = resourcePageRange(cataloguePage)
        let catalogue = supabase.from('learning_resources')
          .select('id,title,subject,grade,asset_kind,learning_resource_versions!learning_resource_versions_resource_id_fkey!inner(id)')
          .eq('status', 'active').eq('visibility', 'public')
          .in('asset_kind', [...LIVE_LEARNER_ASSET_KINDS])
          .in('grade', LIVE_SCHOOL_GRADE_LABELS)
          .eq('learning_resource_versions.lifecycle_status','certified')
          .in('learning_resource_versions.rights_status',['cleared','not_applicable'])
          .not('learning_resource_versions.certified_at','is',null)
        if(recentRefs){if(!recentRefs.length)return;catalogue=catalogue.in('id',recentRefs.map(ref=>ref.id))}
        const libraryFilter = resourceSearchFilter(query,'library')
        if (libraryFilter) catalogue = catalogue.or(libraryFilter)
        const canonical = await catalogue.order('updated_at',{ascending:false}).order('id').range(from,to).abortSignal(controller.signal)
        if (canonical.error) throw canonical.error
        const libraryPage = splitResourcePage(canonical.data ?? [])
        let more = libraryPage.hasNext
        const safe: ResourceChoice[] = libraryPage.items.flatMap(r => {
          const recent=recentRefs?.find(ref=>ref.id===r.id)
          const pinnedVersionId = certifiedVersionId(r.learning_resource_versions,recent?.version)
          return pinnedVersionId ? [{id:r.id,title:r.title,subject:r.subject,grade:r.grade,source:'certified' as const,pinnedVersionId}] : []
        })
        // Teacher-owned supplementary material is school/class scoped. An
        // accepted tuition invitation is NOT permission to copy school files.
        if (classId) {
          let classQuery = supabase.from('resources')
            .select('id,title,subject')
            .eq('teacher_id', auth.data.user.id)
            .eq('class_id', classId)
            .eq('publication_status', 'shared')
            .not('content', 'is', null)
          const classFilter = resourceSearchFilter(query,'class')
          if (classFilter) classQuery = classQuery.or(classFilter)
          const classMaterials = await classQuery.order('id').range(from,to).abortSignal(controller.signal)
          if (classMaterials.error) throw classMaterials.error
          const classPage = splitResourcePage(classMaterials.data ?? [])
          more = more || classPage.hasNext
          safe.push(...classPage.items.map(r => ({
            id: r.id, title: r.title, subject: r.subject, grade: null, source: 'class' as const,
          })))
        }
        // Prepared for this exact school class: discover only the teacher's
        // existing Scheme links. Neither titles nor subjects grant linkage.
        const prepared: ResourceChoice[] = []
        if (classId) {
          try {
            const schemeResult = await supabase.from('scheme_of_work')
              .select('id,topic').eq('teacher_id', auth.data.user.id)
              .eq('class_id', classId).limit(150)
            if (schemeResult.error) throw schemeResult.error
            const schemes = (schemeResult.data ?? []) as SchemeRow[]
            if (schemes.length) {
              const linksResult = await supabase.from('teaching_resource_links')
                .select('scheme_lesson_id,resource_id,resource_version_id')
                .eq('target_type', 'scheme_lesson')
                .in('scheme_lesson_id', schemes.map(s => s.id)).limit(300)
              if (linksResult.error) throw linksResult.error
              const links = (linksResult.data ?? []) as SchemeLink[]
              const ids = [...new Set(links.flatMap(l => l.resource_id ? [l.resource_id] : []))]
              const roots = ids.length
                ? await supabase.from('learning_resources')
                    .select('id,title,subject,grade,asset_kind,learning_resource_versions!learning_resource_versions_resource_id_fkey!inner(id)')
                    .eq('learning_resource_versions.lifecycle_status','certified')
                    .in('learning_resource_versions.rights_status',['cleared','not_applicable'])
                    .not('learning_resource_versions.certified_at','is',null)
                    .in('id', ids).eq('status', 'active').eq('visibility', 'public')
                    .in('asset_kind', [...LIVE_LEARNER_ASSET_KINDS])
                    .in('grade', LIVE_SCHOOL_GRADE_LABELS)
                : { data: [], error: null }
              if (roots.error) throw roots.error
              const released = (roots.data ?? []) as ReleasedRoot[]
              const byId = new Map<string, ReleasedRoot>(released.map(r => [r.id, r] as const))
              const byScheme = new Map<string, SchemeRow>(schemes.map(s => [s.id, s] as const))
              const seen = new Set<string>()
              for (const link of links) {
                if (!link.resource_id || !link.scheme_lesson_id) continue
                const root = byId.get(link.resource_id), scheme = byScheme.get(link.scheme_lesson_id)
                if (!root || !scheme) continue
                const pinnedVersionId = certifiedVersionId(root.learning_resource_versions, link.resource_version_id)
                if (!pinnedVersionId) continue
                const key = link.scheme_lesson_id + ':' + link.resource_id + ':' + (link.resource_version_id ?? '')
                if (seen.has(key)) continue
                seen.add(key)
                prepared.push({
                  id: root.id, title: root.title, subject: root.subject,
                  grade: root.grade, source: 'certified',
                  schemeLessonId: scheme.id, schemeTopic: scheme.topic?.trim() || 'Linked Scheme lesson',
                  pinnedVersionId, linkedVersionId: link.resource_version_id,
                })
              }
            }
          } catch {
            // No unsafe fallback to a guessed lesson association. Unlinked
            // certified resources remain usable through the existing picker.
            if (current()) setSchemeWarning('Linked Scheme resources are unavailable. You can still browse released materials.')
          }
        }
        const planPrepared: ResourceChoice[] = []
        if (classId && lessonPlanId) {
          try {
            // Only a verified owner/class plan can supply learning materials.
            const planResult = await supabase.from('lesson_plans')
              .select('id,topic,scheme_id')
              .eq('id', lessonPlanId).eq('teacher_id', auth.data.user.id)
              .eq('class_id', classId).maybeSingle()
            if (planResult.error || !planResult.data) throw new Error('Lesson Plan access has changed.')
            if (schemeLessonId && planResult.data.scheme_id !== schemeLessonId) throw new Error('Lesson Plan Scheme was changed.')
            const linksResult = await supabase.from('teaching_resource_links')
              .select('lesson_plan_id,resource_id,resource_version_id')
              .eq('target_type', 'lesson_plan').eq('lesson_plan_id', lessonPlanId)
              .limit(120)
            if (linksResult.error) throw linksResult.error
            const links = (linksResult.data ?? []) as Array<{lesson_plan_id:string|null;resource_id:string|null;resource_version_id:string|null}>
            const ids = [...new Set(links.flatMap(link => link.resource_id ? [link.resource_id] : []))]
            if (ids.length) {
              const released = await supabase.from('learning_resources')
                .select('id,title,subject,grade,asset_kind,learning_resource_versions!learning_resource_versions_resource_id_fkey!inner(id)')
                    .eq('learning_resource_versions.lifecycle_status','certified')
                    .in('learning_resource_versions.rights_status',['cleared','not_applicable'])
                    .not('learning_resource_versions.certified_at','is',null)
                .in('id', ids).eq('status', 'active').eq('visibility', 'public')
                .in('asset_kind', [...LIVE_LEARNER_ASSET_KINDS]).in('grade', LIVE_SCHOOL_GRADE_LABELS)
              if (released.error) throw released.error
              const roots = new Map<string, ReleasedRoot>(((released.data??[]) as ReleasedRoot[]).map(row=>[row.id,row] as const))
              const seen = new Set<string>()
              for (const link of links) {
                if (link.lesson_plan_id !== planResult.data.id || !link.resource_id) continue
                const root = roots.get(link.resource_id)
                if (!root) continue
                const pinnedVersionId = certifiedVersionId(root.learning_resource_versions, link.resource_version_id)
                if (!pinnedVersionId) continue
                const key = root.id+':'+(link.resource_version_id??'')
                if (seen.has(key)) continue
                seen.add(key)
                planPrepared.push({id:root.id,title:root.title,subject:root.subject,grade:root.grade,
                  source:'certified',lessonPlanId:lessonPlanId,planTopic:planResult.data.topic?.trim()||'Linked Lesson Plan',
                  pinnedVersionId, linkedVersionId: link.resource_version_id})
              }
            }
          } catch {
            if (current()) setSchemeWarning('This Lesson Plan\'s released resources are unavailable. Other approved resources remain available.')
          }
        }
        if (current()) setHasNext(more)
        const matchingLinkedIds = new Set([...planPrepared, ...prepared]
          .filter(item => matchesLinkedResource(item, query)).map(item => item.id))
        if (current()) setItems([...planPrepared, ...prepared.filter(item => !planPrepared.some(plan=>plan.id===item.id)),
          ...safe.filter(item => item.source !== 'certified' || !matchingLinkedIds.has(item.id))])
      } catch (reason) {
        if (current()) setListError(reason instanceof Error ? reason.message : 'Could not load teaching resources.')
      } finally {
        if (current()) setLoading(false)
      }
    }
    const timer = window.setTimeout(() => void fetchLibrary(), query.trim() ? 250 : 0)
    return () => { alive = false; controller.abort(); window.clearTimeout(timer); request.current++ }
  }, [classId,lessonPlanId,schemeLessonId,query,cataloguePage,retryCount,recentKey])

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    const available=linkedOnly?items.filter(item=>item.lessonPlanId||schemeLessonId&&item.schemeLessonId===schemeLessonId):items
    return needle ? available.filter(item => (!item.lessonPlanId && !item.schemeLessonId) || matchesLinkedResource(item, needle)) : available
  }, [items, query, linkedOnly, schemeLessonId])

  async function open(item: ResourceChoice) {
    const id = ++request.current
    setOpening(true)
    setSelected(null)
    setPage(0)
    setDiagram('none')
    setError('')
    try {
      const auth = await supabase.auth.getUser()
      if (auth.error || !auth.data.user) throw new Error('Sign in to use teaching resources.')
      let body = ''
      let version: string | null = null
      if (item.source === 'class') {
        if (!classId) throw new Error('School material requires its original class.')
        const result = await supabase.from('resources')
          .select('id,content')
          .eq('id', item.id)
          .eq('teacher_id', auth.data.user.id)
          .eq('class_id', classId)
          .eq('publication_status', 'shared')
          .maybeSingle()
        if (result.error) throw result.error
        if (!result.data) throw new Error('This class resource is no longer shared.')
        body = result.data.content ?? ''
      } else {
        if (item.lessonPlanId) {
          if (!classId || !lessonPlanId || item.lessonPlanId !== lessonPlanId) throw new Error('Resource is no longer linked to this Live lesson.')
          const planResult = await supabase.from('lesson_plans')
            .select('id,scheme_id').eq('id', item.lessonPlanId)
            .eq('teacher_id', auth.data.user.id).eq('class_id', classId).maybeSingle()
          if (planResult.error || !planResult.data) throw new Error('Lesson Plan access has changed.')
          if (schemeLessonId && planResult.data.scheme_id !== schemeLessonId) throw new Error('Lesson Plan Scheme was changed.')
          let linkQuery = supabase.from('teaching_resource_links')
            .select('id').eq('target_type','lesson_plan')
            .eq('lesson_plan_id',item.lessonPlanId).eq('resource_id',item.id)
          linkQuery = item.linkedVersionId ? linkQuery.eq('resource_version_id',item.linkedVersionId)
            : linkQuery.is('resource_version_id',null)
          const link = await linkQuery.limit(1).maybeSingle()
          if (link.error || !link.data) throw new Error('Lesson Plan resource link was removed.')
        }
        if (item.schemeLessonId) {
          if (!classId) throw new Error('This Scheme resource requires its original school class.')
          // Fresh authority check: a previous picker snapshot cannot authorize
          // a stale or replaced Scheme link.
          const scheme = await supabase.from('scheme_of_work')
            .select('id').eq('id', item.schemeLessonId)
            .eq('teacher_id', auth.data.user.id).eq('class_id', classId).maybeSingle()
          if (scheme.error) throw scheme.error
          if (!scheme.data) throw new Error('The Scheme lesson no longer belongs to this class.')
          let linkQuery = supabase.from('teaching_resource_links')
            .select('resource_id').eq('target_type', 'scheme_lesson')
            .eq('scheme_lesson_id', item.schemeLessonId).eq('resource_id', item.id)
          linkQuery = item.linkedVersionId
            ? linkQuery.eq('resource_version_id', item.linkedVersionId)
            : linkQuery.is('resource_version_id', null)
          const link = await linkQuery.limit(1).maybeSingle()
          if (link.error) throw link.error
          if (!link.data) throw new Error('This Scheme resource link is no longer available.')
        }
        // Resolve the active public root again; never trust a stale list item.
        const root = await supabase.from('learning_resources')
          .select('id,asset_kind')
          .eq('id', item.id).eq('status', 'active').eq('visibility', 'public')
          .in('asset_kind', [...LIVE_LEARNER_ASSET_KINDS])
          .in('grade', LIVE_SCHOOL_GRADE_LABELS).maybeSingle()
        if (root.error) throw root.error
        if (!root.data) throw new Error('The resource is not released for learner presentation.')
        if (!item.pinnedVersionId) throw new Error('Select a certified resource version.')
        const versionQuery = supabase.from('learning_resource_versions')
          .select('id,resource_id,version,payload')
          .eq('resource_id', root.data.id)
          .eq('lifecycle_status', 'certified')
          .in('rights_status', ['cleared', 'not_applicable'])
          .not('certified_at', 'is', null)
          .eq('id', item.pinnedVersionId)
        const result = await versionQuery.maybeSingle()
        if (result.error) throw result.error
        if (!result.data) throw new Error('No authorized certified version is available.')
        body = readableLiveResourceText(result.data.payload)
        version = result.data.id
      }
      const pages = liveResourcePages(item.title, body)
      if (!pages.length) throw new Error('This material has no presentable text or exceeds 30 pages. Open it in Resources instead.')
      if (request.current === id){setSelected({ item, pages, version });if(item.source==='certified'&&version&&!recentRefs)onRemember?.({id:item.id,version})}
    } catch (reason) {
      if (request.current === id) setError(reason instanceof Error ? reason.message : 'Could not open this resource.')
    } finally {
      if (request.current === id) setOpening(false)
    }
  }

  function presentCurrent(prepare=!!onPrepare) {
    if (!selected || (prepare ? (!canPrepare||(!dualActions&&!canPresent)) : !canPresent)) return
    const raw = selected.pages[page]
    if (!raw) return
    if ((prepare && onPrepare)||(!prepare&&onPresentSlide&&selected.item.source==='certified'&&selected.version)) {
      // Reusable preparations may only include released public learner content.
      // Class-scoped sources remain in their original authorized classroom.
      if (selected.item.source !== 'certified' || !selected.version) return
      const slide: LiveSlide = {title: selected.item.title.slice(0,120), body: 'Resource page\n\n'+raw, diagram, notes: ''}
      if (!encodeSlide(slide,30,30)) {setError('This resource page is too large for a slide. Choose a shorter resource.');return}
      const notes=setStudioResource(slide,{id:selected.item.id,version:selected.version,page})
      if(notes===null){setError('Could not preserve the certified source reference.');return}
      if(prepare)onPrepare?.({...slide,notes});else if(onPresentSlide)void onPresentSlide({...slide,notes})
      return
    }
    if (diagram==='none') {onPresent(raw);return}
    // Use the canonical diagram slide codec; the same viewer and lesson history
    // work before, during and after Live. No arbitrary SVG or markup is accepted.
    const idx = raw.indexOf('\n\n')
    const body = idx >= 0 ? raw.slice(idx+2) : raw
    const shared = encodeSlide({title:selected.item.title,body,diagram},1,1)
    if (shared) onPresent(shared)
  }

  return <section className={styles.picker+(compact?' '+design.picker:'')} aria-label="Classroom resources">
    {!compact&&<div className={styles.toolbar}>
      <strong>Resources</strong>
      <span>Certified learning materials{classId ? ' and shared class resources' : ''}</span>
      {!dualActions&&<button type="button" onClick={onClose}>{onPrepare?'Back to preparation':'Return to lesson'}</button>}
    </div>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {schemeWarning && <p role="status" className={styles.warning}>{schemeWarning}</p>}
    <div className={styles.layout+(compact?' '+design.layout:'')}>
      {(!compact||!selected)&&<div className={styles.library+(compact?' '+design.library:'')}>
        {!compact&&<label>Search resources
          <input aria-label="Search resources" value={query} onChange={e => {listRequest.current++;request.current++;setSelected(null);setOpening(false);setLoading(true);setItems([]);setCataloguePage(0);setQuery(e.target.value)}} placeholder="Topic, subject or grade" />
        </label>}
        {compact&&!loading&&!listError&&<div className={design.listhead}><span>{filtered.length} {filtered.length===1?'resource':'resources'} on this page</span><span>Text / notes</span></div>}
        {loading ? <p role="status">Loading available resources…</p> :
          listError ? <div><p role="alert" className={styles.error}>{listError}</p><button type="button" onClick={() => setRetryCount(count => count + 1)}>Retry search</button></div> :
          filtered.length === 0 ? <p>No released text resources found for this search.</p> :
          <ul>{filtered.map(item => <li key={item.source + ':' + item.id + ':' + (item.schemeLessonId ?? '') + ':' + (item.lessonPlanId??'')}>
            <button type="button" disabled={opening} aria-pressed={selected?.item.id === item.id && selected?.item.schemeLessonId === item.schemeLessonId && selected?.item.lessonPlanId===item.lessonPlanId} onClick={() => void open(item)}>
              {compact&&<span className={design.typeIcon+' '+design.textType}><FileText size={23}/></span>}<span className={design.itemText}><strong>{item.title}</strong>
              <small>{item.lessonPlanId ? 'Lesson Plan · ' + item.planTopic : item.schemeLessonId ? 'Prepared · ' + item.schemeTopic : item.source === 'class' ? 'Shared class resource' : 'Certified resource'} · {[item.grade, item.subject].filter(Boolean).join(' · ')}</small></span>{compact&&<Eye size={16}/>}
            </button>
          </li>)}</ul>}
        {!linkedOnly && <nav aria-label="Resource result pages" className={styles.actions}>
          <button type="button" disabled={loading || cataloguePage === 0} onClick={() => {listRequest.current++;request.current++;setSelected(null);setOpening(false);setItems([]);setLoading(true);setCataloguePage(p => p - 1)}}>Previous results</button>
          <span>Page {cataloguePage + 1}</span>
          <button type="button" disabled={loading || !hasNext} onClick={() => {listRequest.current++;request.current++;setSelected(null);setOpening(false);setItems([]);setLoading(true);setCataloguePage(p => p + 1)}}>Next results</button>
        </nav>}
      </div>}
      {(!compact||selected||opening)&&<div className={styles.preview+(compact?' '+design.preview:'')}>
        {opening ? <p role="status">Opening certified material…</p> : selected ?
          <>
            {compact?<div className={design.previewHead}><ClassroomIconButton type="button" label="Back to resources" onClick={()=>{request.current++;setSelected(null);setError('')}}><ChevronLeft size={18}/></ClassroomIconButton><div><strong>{selected.item.title}</strong><small><Lock size={12}/> Private preview · {selected.version?'Certified version':'Class text'} · {page+1} / {selected.pages.length}</small></div></div>:<><strong>{selected.item.title}</strong><small>{selected.version ? 'Pinned certified version · ' : 'Shared class text · '}{page + 1} / {selected.pages.length}</small></>}
            <div className={compact?design.previewBody:undefined}><article aria-label="Selected resource page">{selected.pages[page]}{diagram!=='none'&&<TeachingDiagram diagram={diagram} embedded/>}</article></div>
            <label className={styles.diagramChoice}>Illustration
              <select aria-label="Resource diagram" value={diagram} onChange={event=>setDiagram(event.target.value as SlideDiagram)}>
                {SLIDE_DIAGRAMS.map(value=><option key={value} value={value}>{diagramLabel(value)}</option>)}
              </select>
            </label>
            {compact&&<div className={design.pageNav}><ClassroomIconButton type="button" label="Previous page" disabled={page===0} onClick={()=>setPage(n=>n-1)}><ChevronLeft size={17}/></ClassroomIconButton><span>{page+1} / {selected.pages.length}</span><ClassroomIconButton type="button" label="Next page" disabled={page===selected.pages.length-1} onClick={()=>setPage(n=>n+1)}><ChevronRight size={17}/></ClassroomIconButton></div>}
            <div className={styles.actions}>
              {!compact&&<><button type="button" disabled={page === 0} onClick={() => setPage(n => n - 1)}>Previous</button>
              <button type="button" disabled={page === selected.pages.length - 1} onClick={() => setPage(n => n + 1)}>Next</button></>}
              {dualActions?<><button type="button" disabled={!canPrepare||selected.item.source!=='certified'||!selected.version} onClick={()=>presentCurrent(true)}>Add to lesson</button><button type="button" className={styles.primary} disabled={!canPresent} onClick={()=>presentCurrent(false)}>Show to class</button></>:<button type="button" className={styles.primary} disabled={!canPresent} onClick={()=>presentCurrent()}>{onPrepare?'Add to lesson':'Present this page'}</button>}
            </div>
            <small>{dualActions?(selected.item.source==='class'?'Class-scoped material can be shown here but cannot be added to a reusable deck.':'Add privately to your lesson, or show this page to the class now.'):onPrepare?'Adds a private, reusable copy of this certified page, with its source version in teacher notes. Nothing is shared until you teach.':'Presentation creates a learner-visible snapshot in Live history. Private drafts and teacher notes are not available here.'}</small>
          </> :
          <p>{onPrepare?'Select a certified resource to add a page to your preparation.':'Select a resource to preview its readable pages. Only an explicit Present action shares a page.'}</p>}
      </div>}
    </div>
  </section>
}
