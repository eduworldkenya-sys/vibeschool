'use client'
import Link from 'next/link'
import {useCallback,useEffect,useRef,useState} from 'react'
import {type ProKind} from './contract.mjs'
type Item={id:string;kind:ProKind|'mini';title:string;description:string;status:string;readHref:string|null;editHref?:string|null;coverHref?:string|null}
type Tab='discover'|'mine'|'saved'|'performance'
type Metrics={published_count:number;views:number;saves:number;followers:number;save_rate:number|null;recent_activity:Array<{id:string;title:string;format:string;status:string;updated_at:string;views:number;saves:number}>}
const labels:Record<Item['kind'],string>={mini:'Mini',ebook:'eBook',guide:'Guide',article:'Article',video:'Video'}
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
 return <main style={{maxWidth:1100,margin:'0 auto',padding:'20px 16px',color:'#14233c',background:'#f6f8fc',minHeight:'100dvh'}}>
  <Link href="/onlineteacherv3">Back to VibeSchool Pro</Link>
  <h1>Publishing</h1>
  <nav aria-label="Publishing" style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   {(['discover','mine','saved','performance'] as Tab[]).filter(t=>t==='discover'||owner).map(t=><button key={t} type="button" aria-pressed={tab===t} onClick={()=>{setTab(t);setOffset(0);setCreating(null)}}>{t==='discover'?'Discover':t==='mine'?'My publications':t==='saved'?'Saved':'Performance'}</button>)}
  </nav>
  {owner?<div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'16px 0'}}>
   <Link href="/onlineteacherv3/publishing/minis?view=create">Create Mini</Link>
   {(['ebook','guide','article','video'] as ProKind[]).map(k=><button key={k} type="button" disabled={busy} onClick={()=>{operation.current=null;setTitle('');setDescription('');setVideo('');setCreating(k)}}>Create {labels[k]}</button>)}
  </div>:<p><Link href="/onlineteacherv3">Sign in with Google</Link> to create or save.</p>}
  {creating&&<form onSubmit={e=>{e.preventDefault();void create()}} style={{display:'grid',gap:10,maxWidth:560,background:'white',padding:16,border:'1px solid #d8e2f1'}}>
    <h2>New {labels[creating]}</h2>
    <label>Title <input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} disabled={busy}/></label>
    <label>Description <textarea maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)} disabled={busy}/></label>
    {creating==='video'&&<label>YouTube URL <input type="url" required value={video} onChange={e=>setVideo(e.target.value)} disabled={busy}/></label>}
    <button type="submit" disabled={busy}>Create private draft</button><button type="button" disabled={busy} onClick={()=>setCreating(null)}>Cancel</button>
  </form>}
  {tab==='discover'&&<div style={{display:'flex',gap:10,margin:'16px 0',flexWrap:'wrap'}}>
   <input aria-label="Search publications" placeholder="Search publications" value={query} onChange={e=>{setQuery(e.target.value);setOffset(0)}} maxLength={120}/>
   <select aria-label="Publication type" value={kind} onChange={e=>{setKind(e.target.value);setOffset(0)}}><option value="all">All types</option>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
  </div>}
  {error&&<p role="alert">{error} <button type="button" disabled={loading} onClick={()=>void refresh()}>Retry</button></p>}{notice&&<p role="status">{notice}</p>}
  {tab==='performance'&&!loading&&metrics&&<section aria-label="Creator performance" style={{marginTop:16}}>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,180px),1fr))',gap:12}}>
    {([['Published',metrics.published_count],['Signed-in views',metrics.views],['Saves',metrics.saves],['Followers',metrics.followers],['Save engagement',metrics.save_rate===null?'—':metrics.save_rate+'%']] as const).map(([label,value])=><article key={label} style={{background:'white',border:'1px solid #d8e2f1',padding:16}}><small>{label}</small><p><strong>{value}</strong></p></article>)}
   </div>
   <p>Metrics use authenticated VibePress publication views, saves and profile follows. Anonymous reads are excluded. Minis are not included.</p>
   <h2>Recent publication activity</h2>
   {metrics.recent_activity.length?<div style={{display:'grid',gap:8}}>{metrics.recent_activity.map(item=><article key={item.id} style={{background:'white',border:'1px solid #d8e2f1',padding:12}}><strong>{item.title||'Untitled publication'}</strong><p>{item.format} · {item.status} · {item.views} signed-in views · {item.saves} saves</p><small>Updated {new Date(item.updated_at).toLocaleString()}</small></article>)}</div>:<p>No publication activity yet.</p>}
  </section>}
  {loading?<p role="status">Loading…</p>:tab!=='performance'&&!items.length?<p>No available publications.</p>:tab!=='performance'&&<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:12}}>
   {items.map(item=><article key={item.kind+':'+item.id} style={{background:'white',border:'1px solid #d8e2f1',padding:16,minWidth:0}}>
    <small>{labels[item.kind]}{tab==='mine'?' · '+item.status:''}</small>
    <h2 style={{overflowWrap:'anywhere'}}>{item.title}</h2><p style={{overflowWrap:'anywhere'}}>{item.description.slice(0,220)}</p>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
     {item.readHref&&<><Link href={item.readHref}>Read</Link><button type="button" onClick={()=>void share(item)}>Share</button>{owner&&<button disabled={busy} type="button" onClick={()=>void save(item)}>{saved.has(item.kind+':'+item.id)?'Unsave':'Save'}</button>}</>}
     {tab==='mine'&&item.editHref&&<Link href={item.editHref}>Edit draft</Link>}
     {tab==='mine'&&item.kind==='mini'&&<Link href="/onlineteacherv3/publishing/minis?view=mine">Manage Mini</Link>}
     {tab==='mine'&&item.status==='published'&&['guide','article','video'].includes(item.kind)&&<button disabled={busy} type="button" onClick={()=>void revision(item)}>Create revision</button>}
     {tab==='mine'&&item.kind!=='mini'&&item.status==='published'&&<button disabled={busy} type="button" onClick={()=>void unpublish(item)}>Unpublish</button>}
    </div>
   </article>)}
  </div>}
  {tab==='discover'&&<div style={{display:'flex',gap:12,marginTop:16}}>{offset>0&&<button onClick={()=>setOffset(Math.max(0,offset-24))}>Previous</button>}{next!==null&&<button onClick={()=>setOffset(next)}>Next</button>}</div>}
 </main>
}
