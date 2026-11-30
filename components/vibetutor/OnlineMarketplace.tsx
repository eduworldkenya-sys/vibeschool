'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Search, SlidersHorizontal, Video, UserRound, Bookmark, Home, MessageCircle, X, Shield, ArrowRight, Globe, HeartPulse, Wallet, Laptop, Briefcase, Palette, Sprout, Scale, GraduationCap } from 'lucide-react'
import { fetchLiveListings, type LiveListings } from '@/components/vibetutor/listings'
import type { DemoTutor, DemoRequest } from '@/components/vibetutor/data'
import { LEVELS } from '@/components/vibetutor/data'
import VibeClassAccountMenu from '@/components/live-classroom/VibeClassAccountMenu'
import styles from './OnlineMarketplace.module.css'

const route = '/onlineteacherv1?marketplace=1'
const categories = [
 ['All topics',Globe], ['Health',HeartPulse], ['Money',Wallet], ['Technology',Laptop], ['Business',Briefcase], ['Creative',Palette], ['Agriculture',Sprout], ['Law',Scale], ['Languages',Globe], ['Lifestyle',HeartPulse], ['School',GraduationCap],
] as const
type Category = typeof categories[number][0]
type View = 'Discover' | 'Experts' | 'Requests' | 'Classes' | 'Saved'
const tabs = [['Discover',Home],['Classes',Video],['Experts',UserRound],['Requests',MessageCircle],['Saved',Bookmark]] as const
const topicTerms: Record<Exclude<Category,'All topics'|'School'>, RegExp> = {
 Health:/health|medicine|medical|diabetes|nutrition|nursing/i, Money:/finance|budget|saving|accounting|investing/i,
 Technology:/software|programming|computer|digital|technology|web development|\bAI\b/i, Business:/business|marketing|entrepreneur/i,
 Creative:/art|design|photography|music|video editing/i, Agriculture:/agriculture|farming|poultry/i,
 Law:/law|legal|contract/i, Languages:/english|kiswahili|language|french|spanish/i, Lifestyle:/fitness|wellbeing|cooking|time management/i,
}
function categoryMatch(c:Category, topics:string[], levels:string[]) {
 if(c==='All topics') return true
 if(c==='School') return levels.some(l=>LEVELS.includes(l))
 return topics.some(t=>topicTerms[c].test(t))
}
const price = (n:number) => n>0 ? 'KSh '+n.toLocaleString('en-KE') : 'Rate on request'
const online = (mode:string) => mode==='online'||mode==='either'

export default function OnlineMarketplace() {
 const [view,setView]=useState<View>('Discover')
 const [category,setCategory]=useState<Category>('All topics')
 const [query,setQuery]=useState('')
 const [sort,setSort]=useState('recommended')
 const [maxRate,setMaxRate]=useState('')
 const [filters,setFilters]=useState(false)
 const [data,setData]=useState<LiveListings|null>(null)
 const [error,setError]=useState(false)
 const [attempt,setAttempt]=useState(0)
 const [selected,setSelected]=useState<DemoTutor|null>(null)
 const [saved,setSaved]=useState<string[]>([])
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  let active=true
  setError(false);setData(null)
  fetchLiveListings().then(d=>{if(active)setData(d)}).catch(()=>{if(active)setError(true)})
  return()=>{active=false}
 },[attempt])
 useEffect(()=>{try {const s=JSON.parse(sessionStorage.getItem('online-vibetutor-saved')||'[]');if(Array.isArray(s))setSaved(s.filter(x=>typeof x==='string'))}catch{}},[])
 useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal()},[selected])
 const toggleSave=(id:string)=>{const next=saved.includes(id)?saved.filter(x=>x!==id):[...saved,id];setSaved(next);try{sessionStorage.setItem('online-vibetutor-saved',JSON.stringify(next))}catch{}}
 const matches=(values:string[])=>query.trim().toLowerCase().split(/\s+/).every(w=>values.join(' ').toLowerCase().includes(w))
 const rateMatches=(n:number)=>!maxRate||(n>0&&n<=Number(maxRate))
 const tutors=(data?.tutors??[]).filter(t=>t.real&&online(t.mode)&&categoryMatch(category,t.subjects,t.levels)&&matches([t.name,...t.subjects,...t.levels,t.bio])&&rateMatches(t.rateKes)).sort((a,b)=>sort==='price'?(a.rateKes||Infinity)-(b.rateKes||Infinity):sort==='name'?a.name.localeCompare(b.name):0)
 const requests=(data?.requests??[]).filter(r=>r.real&&online(r.mode)&&categoryMatch(category,r.subjects,[r.level])&&matches(r.subjects)&&rateMatches(r.budgetKes))
 const signIn='/login?redirect='+encodeURIComponent(route)
 const close=()=>{dialog.current?.close();setSelected(null)}
 function changeView(next:View){setView(next);setCategory('All topics');setQuery('');setMaxRate('');setSort('recommended')}
 function expert(t:DemoTutor){return <article className={styles.card} key={t.id}>
  <button className={styles.save} type="button" aria-label={saved.includes(t.id)?'Remove saved expert':'Save expert'} aria-pressed={saved.includes(t.id)} onClick={()=>toggleSave(t.id)}><Bookmark size={18} fill={saved.includes(t.id)?'currentColor':'none'}/></button>
  <div className={styles.portrait}>{t.avatarUrl?<img src={t.avatarUrl} alt="" />:t.initials}</div><h3>{t.name}</h3>
  <p className={styles.muted}>Online tutor</p><p className={styles.credential}><Shield size={14}/> Credentials not verified here</p>
  <div className={styles.tags}>{t.subjects.slice(0,5).map((s,i)=><span key={i}>{s}</span>)}</div>
  <p className={styles.bio}>{t.bio}</p><div className={styles.foot}><strong>{price(t.rateKes)}{t.rateKes>0&&<small> / hr</small>}</strong><button className={styles.button} type="button" onClick={()=>setSelected(t)}>View profile <ArrowRight size={15}/></button></div>
 </article>}
 function request(r:DemoRequest){return <article className={styles.card} key={r.id}><p className={styles.muted}>Learning request · Online</p><h3>{r.subjects.join(' · ')||'Learning request'}</h3><p className={styles.muted}>{r.level}</p><div className={styles.foot}><strong>{r.budgetKes>0?'Budget '+price(r.budgetKes):'Budget on request'}</strong></div></article>}
 const empty=(label:string)=><div className={styles.empty}>{label}</div>
 const expertList=view==='Saved'?tutors.filter(t=>saved.includes(t.id)):tutors
 return <div className={styles.shell}>
  <header className={styles.header}><div className={styles.top}><Link href={route} className={styles.brand}><span>V</span><div>VibeTutor<small>VIBESCHOOL ONLINE</small></div></Link>
   <nav className={styles.nav} aria-label="Marketplace navigation">{tabs.map(([t])=><button key={t} type="button" aria-current={view===t?'page':undefined} onClick={()=>changeView(t)}>{t}</button>)}</nav>
   <Link className={styles.primary} href="/onlineteacherv1"><Video size={17}/> Go Live</Link><VibeClassAccountMenu/>{data&&!data.signedIn&&<Link className={styles.button} href={signIn}>Sign in</Link>}
  </div></header>
  <main className={styles.wrap}>
   <div className={styles.heading}><div><p className={styles.kicker}>THE KNOWLEDGE MARKETPLACE</p><h1>{view==='Discover'?'What do you want to learn?':view==='Experts'?'Find an expert':view==='Requests'?'Ask to learn':view==='Classes'?'Find your next class':'Saved experts'}</h1><p className={styles.muted}>Discover people, skills and online learning experiences.</p></div></div>
   {view!=='Classes'&&view!=='Saved'&&<><div className={styles.searchRow}><label className={styles.search}><Search size={20}/><input aria-label="Search marketplace" placeholder="Search a topic, skill, question or expert" value={query} onChange={e=>setQuery(e.target.value)} type="search"/></label><button type="button" className={styles.button} aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={18}/> Filters</button></div>
    <div className={styles.categories} aria-label="Topics">{categories.map(([c,Icon])=><button type="button" key={c} aria-pressed={c===category} onClick={()=>setCategory(c)}><Icon size={17}/>{c}</button>)}</div>
    {filters&&<div className={styles.filters}><label>Maximum hourly rate (KSh)<input type="number" min="0" value={maxRate} onChange={e=>setMaxRate(e.target.value)}/></label><label>Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="recommended">Default</option><option value="price">Price: low to high</option><option value="name">Name A–Z</option></select></label><button type="button" className={styles.button} onClick={()=>{setQuery('');setCategory('All topics');setMaxRate('');setSort('recommended')}}>Reset</button></div>}</>}
   {(view==='Discover'||view==='Classes')&&<section className={styles.section}><div className={styles.sectionHead}><div><h2>Live & coming up</h2><p className={styles.muted}>Join a class using its invitation.</p></div><Link href="/onlineteacherv1/join" className={styles.button}>Join with a link <ArrowRight size={16}/></Link></div>{empty('Public class discovery is not available yet.')}</section>}
   {view!=='Classes'&&(error?<div className={styles.empty} role="alert">Listings could not be loaded. <button className={styles.button} onClick={()=>setAttempt(x=>x+1)}>Retry</button></div>:!data?<p role="status">Loading marketplace…</p>:<>
    {(view==='Discover'||view==='Experts'||view==='Saved')&&<section className={styles.section}><div className={styles.sectionHead}><div><h2>{view==='Saved'?'Saved experts':'Explore experts'}</h2><p className={styles.muted}>{view==='Saved'?'Saved for this browser session.':'Learn from published VibeTutor profiles.'}</p></div>{view==='Discover'&&<button className={styles.link} onClick={()=>changeView('Experts')}>View all <ArrowRight size={16}/></button>}</div>{expertList.length?<div className={styles.grid}>{(view==='Discover'?expertList.slice(0,8):expertList).map(expert)}</div>:empty('No published experts match this view.')}</section>}
    {view==='Requests'&&<section className={styles.section}><div className={styles.sectionHead}><h2>Learning requests</h2></div>{requests.length?<div className={styles.grid}>{requests.map(request)}</div>:empty('No public requests match your search.')}</section>}
   </>)}
   <footer className={styles.footer}>VibeTutor · Knowledge has no limits. <span>Health, finance and legal topics are for general education, not professional advice.</span></footer>
  </main>
  <nav className={styles.mobile} aria-label="Mobile marketplace navigation">{tabs.map(([t,Icon])=><button key={t} type="button" aria-current={view===t?'page':undefined} onClick={()=>changeView(t)}><Icon size={21}/>{t}</button>)}</nav>
  <dialog className={styles.dialog} ref={dialog} onClose={()=>setSelected(null)} onClick={e=>{if(e.target===e.currentTarget)close()}} aria-labelledby="online-expert-title">{selected&&<><div className={styles.dialogTop}><h2 id="online-expert-title">{selected.name}</h2><button className={styles.button} aria-label="Close profile" onClick={close}><X size={20}/></button></div><div className={styles.dialogBody}><p className={styles.credential}><Shield size={15}/> Credentials not verified here</p><h3>About</h3><p>{selected.bio||'No biography provided.'}</p><h3>Topics</h3><div className={styles.tags}>{selected.subjects.map((s,i)=><span key={i}>{s}</span>)}</div><h3>Availability</h3><p>{selected.days.join(', ')||'Contact for availability'}</p><p><strong>{price(selected.rateKes)}</strong></p><div className={styles.foot}>{!data?.signedIn?<Link className={styles.primary} href={signIn}>Sign in</Link>:null}<button className={styles.button} onClick={()=>toggleSave(selected.id)}>{saved.includes(selected.id)?'Remove saved expert':'Save expert'}</button></div></div></>}</dialog>
 </div>
}
