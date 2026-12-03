'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Search, SlidersHorizontal, Video, UserRound, Bookmark, Home, MessageCircle, X, Shield, ArrowRight, Globe, Tag, Plus } from 'lucide-react'
import { onlineLiveRoomHref, matchesOnlineLiveRoom } from './OnlineLiveDiscovery'
import { useOnlineLiveDiscovery } from './useOnlineLiveDiscovery'
import { fetchLiveListings, type LiveListings } from '@/components/vibetutor/listings'
import type { DemoTutor, DemoRequest } from '@/components/vibetutor/data'
import VibeClassAccountMenu, { type AccountRequest } from '@/components/live-classroom/VibeClassAccountMenu'
import styles from './OnlineMarketplace.module.css'
import product from '../live-classroom/VibeClassProduct.module.css'
import {OnlineProductNavigation} from '../live-classroom/OnlineProductNavigation'
import pro from '../live-classroom/VibeStudioPro.module.css'
import {supabase} from '@/lib/supabase'
import OnlineUpcomingClasses from './OnlineUpcomingClasses'
import {useOnlineSocial} from './useOnlineSocial'
import {useIntelligence} from '@/lib/vibe-intelligence/useIntelligence'
import {rank} from '@/lib/vibe-intelligence/engine'
import OnlinePrivateBookings from './OnlinePrivateBookings'

const route = '/onlineteacherv1?marketplace=1'
type View = 'Discover' | 'Experts' | 'Requests' | 'Classes' | 'Saved' | 'Following'
const tabs = [['Discover',Home],['Classes',Video],['Experts',UserRound],['Following',UserRound],['Requests',MessageCircle],['Saved',Bookmark]] as const
const normalizeTopic = (topic:string) => topic.trim().toLocaleLowerCase('en-KE')
function categoryMatch(topic:string, topics:string[]) {
 return !topic || topics.some(t=>normalizeTopic(t)===topic)
}
const price = (n:number) => n>0 ? 'KSh '+n.toLocaleString('en-KE') : 'Rate on request'
const online = (mode:string) => mode==='online'||mode==='either'

export default function OnlineMarketplace({publishingEnabled=false,privateBookingEnabled=false,initialView='Discover'}:{publishingEnabled?:boolean;privateBookingEnabled?:boolean;initialView?:View}) {
 const [view,setView]=useState<View>(initialView==='Following'&&!publishingEnabled?'Discover':initialView)
 const [category,setCategory]=useState('')
 const [query,setQuery]=useState('')
 const intelligence=useIntelligence()
 const [sort,setSort]=useState('recommended')
 const [maxRate,setMaxRate]=useState('')
 const [filters,setFilters]=useState(false)
 const [data,setData]=useState<LiveListings|null>(null)
 const [error,setError]=useState(false)
 const social=useOnlineSocial(publishingEnabled,data?.signedIn===true)
 const [attempt,setAttempt]=useState(0)
 const {rooms:liveRooms,status:roomStatus,retry:retryRooms}=useOnlineLiveDiscovery(view==='Discover'||view==='Classes')
 const [selected,setSelected]=useState<DemoTutor|null>(null)
 const [contactBusy,setContactBusy]=useState(false)
 const [contactMessage,setContactMessage]=useState('')
 async function contactExpert(expertId:string){
  if(contactBusy)return
  if(!data?.signedIn){dialog.current?.close();setSelected(null);openLogin();return}
  setContactBusy(true);setContactMessage('')
  try{
   const res=await fetch('/api/onlineteacherv1/marketplace/contact?expert='+encodeURIComponent(expertId),{cache:'no-store'})
   const result=await res.json()
   if(!res.ok)throw Error(result.error||'Contact is not available.')
   if(typeof result.handle!=='string'||!/^@[a-z0-9][a-z0-9._]{2,30}$/.test(result.handle))throw Error('Contact is not available.')
   window.location.assign('/vibechat?from=online-marketplace&tab=contacts&find='+encodeURIComponent(result.handle))
  }catch(e){setContactMessage(e instanceof Error?e.message:'Contact is not available.')}
  finally{setContactBusy(false)}
 }
 const [saved,setSaved]=useState<string[]>([])
 const [savedOwner,setSavedOwner]=useState<string|null>(null)
 const dialog=useRef<HTMLDialogElement>(null)
 const editor=useRef<HTMLDialogElement>(null)
 const [profile,setProfile]=useState({name:'',topics:'',bio:'',rate:''})
 const [accountRequest,setAccountRequest]=useState<AccountRequest>()
 const openLogin=()=>setAccountRequest({mode:'login',destination:route})
 const [profilePublished,setProfilePublished]=useState(false)
 const [profileBusy,setProfileBusy]=useState(false)
 const [profileEditable,setProfileEditable]=useState(false)
 const [profileMessage,setProfileMessage]=useState('')
 const endpoint='/api/onlineteacherv1/marketplace/profile'
 async function editProfile(){
  if(!data?.signedIn){openLogin();return}
  if(profileBusy)return
  setProfileBusy(true);setProfileEditable(false);setProfileMessage('Loading your profile…');editor.current?.showModal()
  try{
   const response=await fetch(endpoint,{cache:'no-store'})
   const result=await response.json()
   if(!response.ok)throw Error(result.error||'Could not load profile.')
   const p=result.profile
   setProfile(p?{name:p.name,topics:p.topics.join(', '),bio:p.bio,rate:p.rate===null?'':String(p.rate)}:{name:'',topics:'',bio:'',rate:''})
   setProfileEditable(!p||p.editable===true)
   setProfilePublished(p?.onlinePublished===true)
   setProfileMessage(p&&!p.editable?'Your existing shared listing is preserved. You can continue teaching with your existing profile.':publishingEnabled?'Describe your own expertise. Choose whether your listing is public.':'Describe your own expertise. Your draft is private until public publishing is enabled.')
  }catch(e){setProfileMessage(e instanceof Error?e.message:'Could not load profile.')}
  finally{setProfileBusy(false)}
 }
 async function saveProfile(publish=profilePublished){
  if(profileBusy||!profileEditable)return
  setProfileBusy(true);setProfileMessage('')
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:profile.name,topics:profile.topics.split(',').map(t=>t.trim()).filter(Boolean),bio:profile.bio,rate:profile.rate===''?null:Number(profile.rate),publish})})
   const result=await response.json()
   if(!response.ok)throw Error(result.error||'Could not save your profile.')
   setProfilePublished(result.published===true)
   setProfileMessage(result.published?'Your VibeTutor profile is published in Online.':'Your private VibeTutor profile draft was saved.')
   if(publishingEnabled)setAttempt(x=>x+1)
  }catch(e){setProfileMessage(e instanceof Error?e.message:'Could not save profile.')}
  finally{setProfileBusy(false)}
 }
 useEffect(()=>{
  let active=true
  setError(false);setData(null)
  fetchLiveListings(publishingEnabled).then(d=>{if(active)setData(d)}).catch(()=>{if(active)setError(true)})
  return()=>{active=false}
 },[attempt,publishingEnabled])
 useEffect(()=>{let active=true;setSaved([]);setSavedOwner(null);if(!data?.signedIn)return;void supabase.auth.getUser().then(({data:{user}})=>{if(!active||!user)return;setSavedOwner(user.id);try{const s=JSON.parse(sessionStorage.getItem('online-vibetutor-saved:'+user.id)||'[]');if(Array.isArray(s))setSaved(s.filter(x=>typeof x==='string'))}catch{}}).catch(()=>{});return()=>{active=false}},[data?.signedIn])
 useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal()},[selected])
 const toggleSave=(id:string)=>{if(!data?.signedIn){close();openLogin();return}if(!savedOwner)return;const next=saved.includes(id)?saved.filter(x=>x!==id):[...saved,id];setSaved(next);try{sessionStorage.setItem('online-vibetutor-saved:'+savedOwner,JSON.stringify(next))}catch{}}
 const matches=(values:string[])=>query.trim().toLowerCase().split(/\s+/).every(w=>values.join(' ').toLowerCase().includes(w))
 const rateMatches=(n:number)=>!maxRate||(n>0&&n<=Number(maxRate))
 const eligibleTutors=(data?.tutors??[]).filter(t=>t.real&&online(t.mode)&&categoryMatch(category,t.subjects)&&matches([t.name,...t.subjects,t.bio])&&rateMatches(t.rateKes)).sort((a,b)=>sort==='price'?(a.rateKes||Infinity)-(b.rateKes||Infinity):sort==='name'?a.name.localeCompare(b.name):0)
 const tutors=sort==='recommended'&&data?.signedIn&&intelligence.profile.enabled?rank(eligibleTutors.map(t=>({id:t.id,title:t.name,topics:t.subjects,expert:t})), '',intelligence.profile).map(x=>x.expert):eligibleTutors
 const eligibleLiveRooms=liveRooms.filter(room=>matchesOnlineLiveRoom(room,query))
 const rankedLiveRooms=data?.signedIn&&intelligence.profile.enabled?rank(eligibleLiveRooms,'',intelligence.profile):eligibleLiveRooms
 const requests=(data?.requests??[]).filter(r=>r.real&&online(r.mode)&&categoryMatch(category,r.subjects)&&matches(r.subjects)&&rateMatches(r.budgetKes))
 const topicCounts=new Map<string,{label:string;count:number}>()
 for(const row of [...(data?.tutors??[]),...(view==='Requests'?(data?.requests??[]):[])]) {
  if(!row.real||!online(row.mode))continue
  const seen=new Set<string>()
  for(const topic of row.subjects) {
   const key=normalizeTopic(topic)
   if(!key||seen.has(key))continue
   seen.add(key)
   const current=topicCounts.get(key)
   topicCounts.set(key,{label:current?.label??topic.trim(),count:(current?.count??0)+1})
  }
 }
 const topics=[...topicCounts].sort((a,b)=>b[1].count-a[1].count||a[1].label.localeCompare(b[1].label))
 const close=()=>{dialog.current?.close();setSelected(null)}
 function changeView(next:View){setView(next);setCategory('');setQuery('');setMaxRate('');setSort('recommended')}
 function expert(t:DemoTutor){return <article className={styles.card} key={t.id}>
  <button className={styles.save} type="button" aria-label={saved.includes(t.id)?'Remove saved expert':'Save expert'} aria-pressed={saved.includes(t.id)} onClick={()=>toggleSave(t.id)}><Bookmark size={18} fill={saved.includes(t.id)?'currentColor':'none'}/></button>
  <div className={styles.portrait}>{t.avatarUrl?<img src={t.avatarUrl} alt="" />:t.initials}</div><h3>{t.name}</h3>
  <p className={styles.muted}>VibeTutor · Online</p>
  <div className={styles.tags}>{t.subjects.slice(0,5).map((s,i)=><span key={i}>{s}</span>)}</div>
  <p className={styles.bio}>{t.bio}</p><div className={styles.foot}><strong>{price(t.rateKes)}{t.rateKes>0&&<small> / hr</small>}</strong><button className={styles.button} type="button" onClick={()=>{setContactMessage('');setSelected(t)}}>View profile <ArrowRight size={15}/></button></div>
 </article>}
 function request(r:DemoRequest){return <article className={styles.card} key={r.id}><p className={styles.muted}>Learning request · Online</p><h3>{r.subjects.join(' · ')||'Learning request'}</h3><div className={styles.foot}><strong>{r.budgetKes>0?'Budget '+price(r.budgetKes):'Budget on request'}</strong></div></article>}
 const empty=(label:string)=><div className={styles.empty}>{label}</div>
 const expertList=view==='Saved'?tutors.filter(t=>saved.includes(t.id)):view==='Following'?tutors.filter(t=>social.following.includes(t.id)):tutors
 return <div className={styles.shell+' '+product.marketShell} data-online-product="true">
  <header className={styles.header}><div className={styles.top}><Link href="/onlineteacherv1" className={product.brand}><span className={pro.logo} aria-hidden="true"/>VibeClass</Link>
   <nav className={styles.nav} aria-label="Marketplace navigation">{tabs.filter(([t])=>publishingEnabled||t!=='Following').map(([t])=><button key={t} type="button" aria-current={view===t?'page':undefined} onClick={()=>changeView(t)}>{t}</button>)}</nav>
   <button type="button" className={styles.button} aria-label="Open VibeChat" title="VibeChat" onClick={()=>{if(!data?.signedIn){openLogin();return}window.location.assign('/vibechat?from=online-marketplace')}}><MessageCircle size={18}/></button><Link className={styles.primary} href="/onlineteacherv1"><Video size={17}/> Go Live</Link><VibeClassAccountMenu request={accountRequest} signedIn={data?.signedIn===true} defaultDestination={route}/>
  </div></header>
  <OnlineProductNavigation active={view==='Classes'?'Schedule':view==='Saved'?'Saved':view==='Following'?'Notifications':'Marketplace'}/>
  <main className={styles.wrap+' '+product.marketMain}><nav className={product.marketFilters} aria-label="Marketplace sections">{tabs.filter(([t])=>publishingEnabled||t!=='Following').map(([t,Icon])=><button key={t} type="button" aria-current={view===t?'page':undefined} onClick={()=>changeView(t)}><Icon size={16}/>{t}</button>)}</nav>
   <div className={styles.heading}><div><p className={styles.kicker}>THE KNOWLEDGE MARKETPLACE</p><h1>{view==='Discover'?'What do you want to learn?':view==='Experts'?'Find an expert':view==='Requests'?'Ask to learn':view==='Classes'?'Find your next class':view==='Following'?'Following':'Saved experts'}</h1><p className={styles.muted}>Discover people, skills and online learning experiences.</p></div><button type="button" className={styles.button} onClick={()=>void editProfile()}><Plus size={17}/> My VibeTutor profile</button></div>
   {publishingEnabled&&social.notices.length>0&&<section className={styles.section} role="status" aria-live="polite" aria-label="Live alerts"><h2>Live alerts</h2>{social.notices.map(n=><div className={styles.foot} key={n.id}><span>{n.hostName} is live · {n.title}</span><Link className={styles.primary} href={onlineLiveRoomHref(n.id)}>Join</Link><button type="button" className={styles.button} onClick={()=>social.dismiss(n.id)}>Dismiss</button></div>)}</section>}
   {publishingEnabled&&social.error&&<p role="status">{social.error}</p>}
   {view!=='Saved'&&<><div className={styles.searchRow}><label className={styles.search}><Search size={20}/><input aria-label="Search marketplace" placeholder="Search a topic, skill, question or expert" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&query.trim())intelligence.signal('search',query)}} type="search"/></label><button type="button" className={styles.button} aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={18}/> Filters</button></div>
    <div className={styles.categories} aria-label="Topics"><button type="button" aria-pressed={!category} onClick={()=>setCategory('')}><Globe size={17}/>All topics</button>{topics.map(([key,topic])=><button type="button" key={key} aria-pressed={key===category} onClick={()=>setCategory(category===key?'':key)}><Tag size={17}/>{topic.label}</button>)}</div>
    {filters&&<div className={styles.filters}><label>Maximum hourly rate (KSh)<input type="number" min="0" value={maxRate} onChange={e=>setMaxRate(e.target.value)}/></label><label>Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="recommended">Default</option><option value="price">Price: low to high</option><option value="name">Name A–Z</option></select></label><button type="button" className={styles.button} onClick={()=>{setQuery('');setCategory('');setMaxRate('');setSort('recommended')}}>Reset</button></div>}</>}
   {(view==='Discover'||view==='Classes')&&<section className={styles.section}><div className={styles.sectionHead}><div><h2>Live classes</h2><p className={styles.muted}>Public sessions available to your account. Hosts control admission.</p></div><Link href="/onlineteacherv3/join" className={styles.button}>Join with a link <ArrowRight size={16}/></Link></div>
    {roomStatus==='loading'?<p role="status">Checking live sessions…</p>:roomStatus==='signed-out'?<div className={styles.empty}>Sign in to discover live classes. <button type="button" className={styles.button} onClick={openLogin}>Sign in</button></div>:roomStatus==='unavailable'?<div className={styles.empty} role="status">Live discovery is unavailable for your account. <button type="button" className={styles.button} onClick={retryRooms}>Retry</button></div>:<>
    <button type="button" className={styles.link} onClick={retryRooms}>Refresh live classes</button>
    {rankedLiveRooms.length===0?empty('No available live classes match this view.'): <div className={styles.grid}>{rankedLiveRooms.map(room=><article key={room.id} className={styles.card}><p className={styles.credential}><Video size={16}/> Live now</p><h3>{room.title}</h3><p className={styles.muted}>{room.teacherName||'VibeClass host'}</p><div className={styles.foot}>{room.waitingStatus==='denied'?<span>Admission declined</span>:<Link className={styles.primary} href={onlineLiveRoomHref(room.id)} onClick={()=>intelligence.signal('join_intent',room.title)}>{room.waitingStatus==='pending'?'Check admission':room.waitingStatus==='admitted'?'Join live':'Request to join'} <ArrowRight size={15}/></Link>}</div></article>)}</div>}
    </>}</section>}
   {publishingEnabled&&(view==='Discover'||view==='Classes')&&<OnlineUpcomingClasses openLogin={openLogin}/>}
   {privateBookingEnabled&&view==='Classes'&&<OnlinePrivateBookings expert={null} openLogin={openLogin}/>}
   {view!=='Classes'&&(error?<div className={styles.empty} role="alert">Listings could not be loaded. <button className={styles.button} onClick={()=>setAttempt(x=>x+1)}>Retry</button></div>:!data?<p role="status">Loading marketplace…</p>:<>
    {(view==='Discover'||view==='Experts'||view==='Saved'||view==='Following')&&<section className={styles.section}><div className={styles.sectionHead}><div><h2>{view==='Saved'?'Saved experts':view==='Following'?'Following':'Explore experts'}</h2><p className={styles.muted}>{view==='Saved'?'Saved for this signed-in account in this browser session.':'Learn from published VibeTutor profiles.'}</p></div>{view==='Discover'&&<button className={styles.link} onClick={()=>changeView('Experts')}>View all <ArrowRight size={16}/></button>}</div>{expertList.length?<div className={styles.grid}>{(view==='Discover'?expertList.slice(0,8):expertList).map(expert)}</div>:empty('No published experts match this view.')}</section>}
    {view==='Requests'&&<section className={styles.section}><div className={styles.sectionHead}><h2>Learning requests</h2></div>{requests.length?<div className={styles.grid}>{requests.map(request)}</div>:empty('No public requests match your search.')}</section>}
   </>)}
   <footer className={styles.footer}>VibeTutor · Knowledge has no limits. <span>Users describe their own expertise. Do not share sensitive personal information.</span></footer>
  </main>
  <nav className={styles.mobile} aria-label="Mobile marketplace navigation">{tabs.filter(([t])=>publishingEnabled||t!=='Following').map(([t,Icon])=><button key={t} type="button" aria-current={view===t?'page':undefined} onClick={()=>changeView(t)}><Icon size={21}/>{t}</button>)}</nav>
  <dialog className={styles.dialog} ref={dialog} onClose={()=>setSelected(null)} onClick={e=>{if(e.target===e.currentTarget)close()}} aria-labelledby="online-expert-title">{selected&&<><div className={styles.dialogTop}><h2 id="online-expert-title">{selected.name}</h2><button className={styles.button} aria-label="Close profile" onClick={close}><X size={20}/></button></div><div className={styles.dialogBody}><p className={styles.credential}><Shield size={15}/> Profile information is self-described.</p><h3>About</h3><p>{selected.bio||'No biography provided.'}</p><h3>Topics</h3><div className={styles.tags}>{selected.subjects.map((s,i)=><span key={i}>{s}</span>)}</div><h3>Availability</h3><p>{selected.days.join(', ')||'Contact for availability'}</p><p><strong>{price(selected.rateKes)}</strong></p><div className={styles.foot}>{publishingEnabled?<button type="button" className={styles.primary} disabled={contactBusy} onClick={()=>void contactExpert(selected.id)}><MessageCircle size={16}/>{contactBusy?'Checking contact…':'Contact expert'}</button>:!data?.signedIn?<button className={styles.primary} onClick={()=>{close();openLogin()}}>Sign in</button>:null}{publishingEnabled&&<button type="button" className={styles.button} aria-pressed={social.following.includes(selected.id)} disabled={social.busy||(data?.signedIn===true&&!social.ready)} onClick={()=>{if(!data?.signedIn){close();openLogin();return}void social.toggle(selected.id)}}>{social.following.includes(selected.id)?'Unfollow':'Follow'}</button>}<button className={styles.button} onClick={()=>toggleSave(selected.id)}>{saved.includes(selected.id)?'Remove saved expert':'Save expert'}</button></div>{contactMessage&&<p role="status">{contactMessage}</p>}{privateBookingEnabled&&<OnlinePrivateBookings key={selected.id} expert={{id:selected.id,name:selected.name}} openLogin={()=>{close();openLogin()}}/>}</div></>}</dialog>
  <dialog className={styles.dialog} ref={editor} aria-labelledby="online-profile-title" onCancel={e=>{if(profileBusy)e.preventDefault()}}>
   <div className={styles.dialogTop}><h2 id="online-profile-title">My VibeTutor profile</h2><button type="button" className={styles.button} disabled={profileBusy} aria-label="Close profile editor" onClick={()=>editor.current?.close()}><X size={20}/></button></div>
   <div className={styles.dialogBody}><p role="status">{profileMessage}</p>
    <form className={styles.editor} onSubmit={e=>{e.preventDefault();void saveProfile()}}>
     <fieldset disabled={profileBusy||!profileEditable}>
      <label>Display name<input required maxLength={70} value={profile.name} onChange={e=>setProfile({...profile,name:e.target.value})}/></label>
      <label>Topics you teach<input required maxLength={1620} placeholder="Your own topics, separated by commas" value={profile.topics} onChange={e=>setProfile({...profile,topics:e.target.value})}/></label>
      <label>About you<textarea maxLength={1200} rows={5} placeholder="Introduce yourself, your title, experience and expertise in your own words" value={profile.bio} onChange={e=>setProfile({...profile,bio:e.target.value})}/></label>
      <label>Hourly rate (KSh, optional)<input type="number" min={1} max={1000000} value={profile.rate} onChange={e=>setProfile({...profile,rate:e.target.value})}/></label>
      <button className={styles.primary} type="submit">{profilePublished?'Save public profile':'Save profile draft'}</button>
      {publishingEnabled&&<button className={styles.button} type="button" onClick={()=>void saveProfile(!profilePublished)}>{profilePublished?'Unpublish':'Publish to Online'}</button>}
     </fieldset>
    </form>
   </div>
  </dialog>
 </div>
}
