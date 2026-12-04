'use client'
import Link from 'next/link'
import styles from './ProPublishingPanel.module.css'
import {useCallback,useEffect,useRef,useState} from 'react'
import {type ProKind} from './contract.mjs'
type Item={id:string;kind:ProKind|'mini';title:string;description:string;status:string;readHref:string|null;editHref?:string|null;coverHref?:string|null}
type Tab='discover'|'mine'|'saved'|'performance'
type Metrics={published_count:number;views:number;saves:number;followers:number;save_rate:number|null;recent_activity:Array<{id:string;title:string;format:string;status:string;updated_at:string;views:number;saves:number}>}
const labels:Record<Item['kind'],string>={mini:'Mini',ebook:'eBook',guide:'Guide',article:'Article',video:'Video'}
function PublicationIcon({kind}:{kind:Item['kind']}){
 const paths:Record<Item['kind'],string>={mini:'M4 5h16v14H4zM10 9l5 3-5 3z',ebook:'M4 5h7v14H4zM13 5h7v14h-7z',guide:'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',article:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',video:'M3 6h18v12H3zM10 9l5 3-5 3z'}
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]}/></svg>
}
async function request<T>(path:string,init?:RequestInit):Promise<T>{
 const response=await fetch('/api/pro-publishing'+path,{...init,credentials:'same-origin',cache:'no-store'})
 const body=await response.json()
 if(!response.ok||body.ok!==true)throw Error(body.message||'Publishing unavailable.')
 return body as T
}
/** Independent feature surface for the approved V3 Create/Discovery/Saved controls.
 * The full editor and Mini composer remain the canonical existing components. */
export function ProPublishingPanel({owner,initialTab='discover',initialKind}:{owner:string|null;initialTab?:Tab;initialKind?:ProKind}){
 const [tab,setTab]=useState<Tab>(owner?initialTab:'discover'),[kind,setKind]=useState('all'),[query,setQuery]=useState(''),[items,setItems]=useState<Item[]>([]),[saved,setSaved]=useState<Set<string>>(new Set()),[metrics,setMetrics]=useState<Metrics|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[creating,setCreating]=useState<ProKind|null>(owner?initialKind??null:null),[title,setTitle]=useState(''),[description,setDescription]=useState(''),[video,setVideo]=useState('')
 const [offset,setOffset]=useState(0),[next,setNext]=useState<number|null>(null)
 const operation=useRef<string|null>(null),sequence=useRef(0),lock=useRef(false)
 const refresh=useCallback(async()=>{
  const epoch=++sequence.current;setLoading(true);setError('')
  try{
   if(tab==='performance'){
    const response=await fetch('/api/onlineteacherv3/creator-metrics',{credentials:'same-origin',cache:'no-store'})
    const body=await response.json()
    if(!response.ok||body.ok!==true)throw Error(body.message||'Creator performance unavailable.')
    if(epoch===sequence.current){setMetrics(body.metrics as Metrics);setItems([]);setNext(null)}
    return
   }
   const params=new URLSearchParams({action:tab,kind,q:query,offset:String(offset)})
   const result=await request<{items:Item[];nextOffset?:number|null}>('?'+params)
   if(epoch!==sequence.current)return
   setItems(result.items);setNext(result.nextOffset??null)
   if(owner){
    const list=await request<{items:Item[]}>('?action=saved')
    if(epoch===sequence.current)setSaved(new Set(list.items.map(i=>i.kind+':'+i.id)))
   }
  }catch(e){if(epoch===sequence.current){setItems([]);setError(e instanceof Error?e.message:'Unable to load publications.')}}
  finally{if(epoch===sequence.current)setLoading(false)}
 },[tab,kind,query,offset,owner])
 useEffect(()=>{void refresh();return()=>{sequence.current++}},[refresh])
 const mutate=async<T,>(fields:object)=>request<T>('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,expectedId:owner})})
 async function create(){
  if(!owner||!creating||lock.current)return
  lock.current=true;setBusy(true);setError('')
  try{
   operation.current??=crypto.randomUUID()
   const result=await mutate<{editHref:string}>({action:'create',id:operation.current,kind:creating,title,description,video})
   if(!/^\/onlineteacherv3\/publishing\/edit\/[a-f0-9-]{36}$/i.test(result.editHref))throw Error('Draft unavailable.')
   window.location.assign(result.editHref)
  }catch(e){setError(e instanceof Error?e.message:'Could not create draft.')}
  finally{lock.current=false;setBusy(false)}
 }
 async function save(item:Item){
  if(!owner||lock.current)return
  lock.current=true;setBusy(true);setError('')
  const key=item.kind+':'+item.id
  try{
   const result=await mutate<{saved:boolean}>({action:'save',id:item.id,kind:item.kind,saved:!saved.has(key)})
   setSaved(old=>{const next=new Set(old);result.saved?next.add(key):next.delete(key);return next})
   if(tab==='saved')await refresh()
  }catch(e){setError(e instanceof Error?e.message:'Could not update saved item.')}
  finally{lock.current=false;setBusy(false)}
 }
 async function revision(item:Item){
  if(!owner||lock.current)return
  lock.current=true;setBusy(true);setError('')
  try{const result=await mutate<{editHref:string}>({action:'revision',id:item.id});if(!/^\/onlineteacherv3\/publishing\/edit\/[a-f0-9-]{36}$/i.test(result.editHref))throw Error('Revision unavailable.');window.location.assign(result.editHref)}
  catch(e){setError(e instanceof Error?e.message:'Could not create revision.')}
  finally{lock.current=false;setBusy(false)}
 }
 async function unpublish(item:Item){
  if(!owner||lock.current||!window.confirm('Unpublish this item and return it to a private draft?'))return
  lock.current=true;setBusy(true);setError('')
  try{await mutate({action:'unpublish',id:item.id});setNotice('Unpublished. You can edit the private draft.');await refresh()}
  catch(e){setError(e instanceof Error?e.message:'Unable to unpublish.')}
  finally{lock.current=false;setBusy(false)}
 }
 async function share(item:Item){
  if(!item.readHref)return
  try{const url=new URL(item.readHref,location.origin).href;if(navigator.share)await navigator.share({title:item.title,url});else{await navigator.clipboard.writeText(url);setNotice('Link copied.')}}
  catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError('Unable to share the link. Open the publication to copy its URL.')}
 }
 return <main className={styles.workspace}>
  <header className={styles.header}><div className={styles.headerInner}>
   <Link className={styles.back} href="/onlineteacherv3"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 5-7 7 7 7M5 12h14"/></svg>Back to VibeSchool</Link>
   <span className={styles.brand} aria-hidden="true"><em>Vibe</em>School</span>
  </div></header>
  <div className={styles.content}>
  <div className={styles.title}><h1>Publishing</h1><p>Create, manage and discover educational content.</p></div>
  <nav aria-label="Publishing" className={styles.tabs}>
   {(['discover','mine','saved','performance'] as Tab[]).filter(t=>t==='discover'||owner).map(t=><button key={t} type="button" aria-pressed={tab===t} onClick={()=>{setTab(t);setOffset(0);setCreating(null)}}>{t==='discover'?'Discover':t==='mine'?'My publications':t==='saved'?'Saved':'Performance'}</button>)}
  </nav>
  {owner?<section className={styles.panel} aria-label="Create content">
   <h2>Create content</h2>
   <div className={styles.createGrid}>
   <Link className={styles.createTile} href="/onlineteacherv3/publishing/minis?view=create"><PublicationIcon kind="mini"/>Create Mini</Link>
   {(['ebook','guide','article','video'] as ProKind[]).map(k=><button className={styles.createTile} key={k} type="button" disabled={busy} onClick={()=>{operation.current=null;setTitle('');setDescription('');setVideo('');setCreating(k)}}><PublicationIcon kind={k}/>Create {labels[k]}</button>)}
   </div>
  </section>:<section className={styles.panel}><p className={styles.hint}>Sign in with Google to create or save publications.</p><div className={styles.actions}><Link href="/onlineteacherv3" className={styles.primary}>Sign in with Google</Link></div></section>}
  {creating&&<form className={styles.form} onSubmit={e=>{e.preventDefault();void create()}}>
    <h2>New {labels[creating]}</h2>
    <label>Title <input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} disabled={busy}/></label>
    <label>Description <textarea maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)} disabled={busy}/></label>
    {creating==='video'&&<label>YouTube URL <input type="url" required value={video} onChange={e=>setVideo(e.target.value)} disabled={busy}/></label>}
    <div className={styles.actions}><button className={styles.primary} type="submit" disabled={busy}>Create private draft</button><button type="button" disabled={busy} onClick={()=>setCreating(null)}>Cancel</button></div>
  </form>}
  {tab==='discover'&&<div className={styles.filters}>
   <input aria-label="Search publications" placeholder="Search publications" value={query} onChange={e=>{setQuery(e.target.value);setOffset(0)}} maxLength={120}/>
   <select aria-label="Publication type" value={kind} onChange={e=>{setKind(e.target.value);setOffset(0)}}><option value="all">All types</option>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
  </div>}
  {error&&<div className={styles.alert} role="alert">{error} <button className={styles.button} type="button" disabled={loading} onClick={()=>void refresh()}>Retry</button></div>}{notice&&<p className={styles.notice} role="status">{notice}</p>}
  {tab==='performance'&&!loading&&metrics&&<section className={styles.metricsPanel} aria-label="Creator performance">
   <div className={styles.metrics}>
    {([['Published',metrics.published_count],['Signed-in views',metrics.views],['Saves',metrics.saves],['Followers',metrics.followers],['Save engagement',metrics.save_rate===null?'—':metrics.save_rate+'%']] as const).map(([label,value])=><article key={label} className={styles.card}><small>{label}</small><strong className={styles.metricValue}>{value}</strong></article>)}
   </div>
   <p className={styles.hint}>Metrics use authenticated VibePress publication views, saves and profile follows. Anonymous reads are excluded. Minis are not included.</p>
   <h2>Recent publication activity</h2>
   {metrics.recent_activity.length?<div className={styles.activity}>{metrics.recent_activity.map(item=><article key={item.id} className={styles.card}><strong>{item.title||'Untitled publication'}</strong><p>{item.format} · {item.status} · {item.views} signed-in views · {item.saves} saves</p><small>Updated {new Date(item.updated_at).toLocaleString()}</small></article>)}</div>:<p className={styles.hint}>No publication activity yet.</p>}
  </section>}
  {loading?<div className={styles.loading} role="status">Loading publications…</div>:tab!=='performance'&&!items.length&&!error?<section className={styles.empty}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7V5h6l2 2h10v12H3z"/></svg><strong>{tab==='mine'?'No publications yet':tab==='saved'?'No saved publications':'No available publications'}</strong><p>{tab==='mine'?'Create content to start your publication collection.':tab==='saved'?'Publications you save will appear here.':query||kind!=='all'?'Try a different search or publication type.':'Published content will appear here.'}</p></section>:tab!=='performance'&&items.length>0&&<div className={styles.items}>
   {items.map(item=><article key={item.kind+':'+item.id} className={styles.card}>
    <small>{labels[item.kind]}{tab==='mine'?' · '+item.status:''}</small>
    <h2>{item.title}</h2><p>{item.description.slice(0,220)}</p>
    <div className={styles.actions}>
     {item.readHref&&<><Link href={item.readHref} className={styles.primary}>Read</Link><button type="button" onClick={()=>void share(item)}>Share</button>{owner&&<button disabled={busy} type="button" onClick={()=>void save(item)}>{saved.has(item.kind+':'+item.id)?'Unsave':'Save'}</button>}</>}
     {tab==='mine'&&item.editHref&&<Link href={item.editHref}>Edit draft</Link>}
     {tab==='mine'&&item.kind==='mini'&&<Link href="/onlineteacherv3/publishing/minis?view=mine">Manage Mini</Link>}
     {tab==='mine'&&item.status==='published'&&['guide','article','video'].includes(item.kind)&&<button disabled={busy} type="button" onClick={()=>void revision(item)}>Create revision</button>}
     {tab==='mine'&&item.kind!=='mini'&&item.status==='published'&&<button className={styles.danger} disabled={busy} type="button" onClick={()=>void unpublish(item)}>Unpublish</button>}
    </div>
   </article>)}
  </div>}
  {tab==='discover'&&(offset>0||next!==null)&&<div className={styles.pagination}>{offset>0&&<button onClick={()=>setOffset(Math.max(0,offset-24))}>Previous</button>}{next!==null&&<button onClick={()=>setOffset(next)}>Next</button>}</div>}
  </div>
 </main>
}
