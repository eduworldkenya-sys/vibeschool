'use client'

import Link from 'next/link'
import { useEffect,useRef,useState,type ReactNode } from 'react'
import { PanelTop, Users, Video, Search, Bell, CalendarDays, ArrowRight, MessageCircle, UserRound, Shield } from 'lucide-react'
import product from './VibeClassProduct.module.css'
import brand from './VibeClassLaunch.module.css'
import {OnlineProductNavigation,type ProductView} from './OnlineProductNavigation'
import pro from './VibeStudioPro.module.css'
import {ExecutiveDialog} from './ExecutiveDialog'
import VibeClassDiscovery from './VibeClassDiscovery'
import VibeClassAccountMenu, { type AccountRequest } from './VibeClassAccountMenu'

type Props = {
  busy?: boolean
  online?: boolean
  error?: string
  onGoLive?: (title: string) => void
  onPrepare?: () => void
  onRehearse?: () => void
  preparedTitle?: string
  resuming?: boolean
  initialJoinDestination?: string
  historyPanel?: ReactNode
}

export default function VibeClassLaunch({busy=false,online=true,error,onGoLive,onPrepare,onRehearse,preparedTitle,resuming,initialJoinDestination,historyPanel}:Props){
  const [ready,setReady]=useState(false)
  const [sessionTitle,setSessionTitle]=useState('')
  const [request,setRequest]=useState<AccountRequest | undefined>(initialJoinDestination ? {mode:'login',destination:initialJoinDestination} : undefined)
  const [view,setView]=useState<ProductView>('Home')
  const [query,setQuery]=useState('')
  const signedIn=!!onGoLive
  const signIn=(destination='/onlineteacherv1')=>setRequest({mode:'login',destination})
  const openAccount=()=>setRequest({mode:signedIn?'account':'login'})
  const studio=()=>onPrepare?onPrepare():signIn('/onlineteacherv1?view=studio')
  const entryHandled=useRef(false)
  useEffect(()=>{
    if(busy||entryHandled.current)return
    entryHandled.current=true
    const url=new URL(window.location.href)
    const requested=url.searchParams.get('view')
    if(requested==='discover')setView('Discover')
    else if(requested==='history')setView('History')
    else if(requested==='settings')setView('Settings')
    else if(requested==='account'){url.searchParams.delete('view');window.history.replaceState(window.history.state,'',url);setRequest({mode:signedIn?'account':'login'})}
    else if(requested==='studio'){
      if(onPrepare){url.searchParams.delete('view');window.history.replaceState(window.history.state,'',url);onPrepare()}
      else setRequest({mode:'login',destination:'/onlineteacherv1?view=studio'})
    }
  },[busy,onPrepare,signedIn])
  const goLive=()=>{if(!onGoLive){signIn();return}if(resuming||!preparedTitle){onGoLive(preparedTitle||'');return}setSessionTitle(preparedTitle);setReady(true)}
  if(!signedIn&&(view==='Home'||initialJoinDestination))return <main className={brand.launch} aria-label="VibeClass" data-brand-launch="true">
    <header className={brand.header}><span className={brand.brand}>VibeSchool</span><span className={brand.product}>VibeClass</span><VibeClassAccountMenu request={request} signedIn={false}/></header>
    <section className={brand.hero} aria-label="Teach and learn live">
      <button className={brand.go} type="button" disabled={busy||!online} onClick={goLive}><Video aria-hidden="true"/>Go Live</button>
      <button className={brand.join} type="button" onClick={()=>setRequest({mode:'join'})}><Users size={20} aria-hidden="true"/>Join a class</button>
      {!initialJoinDestination&&<button className={brand.discoverLink} type="button" onClick={()=>setView('Discover')}>Discover sessions</button>}
      {!online&&<p role="status">Reconnect to go live.</p>}{error&&<p role="alert">{error}</p>}
    </section>
  </main>
  return <main className={product.shell} aria-label="VibeClass" data-online-product="true">
    <header className={product.header}><button type="button" className={product.brand} onClick={()=>setView('Home')} aria-label="VibeClass home"><span className={pro.logo} aria-hidden="true"/>VibeClass</button><span className={product.tagline}>Teaching &amp; learning, together</span><form className={product.search} onSubmit={e=>{e.preventDefault();setView('Discover')}}><Search size={19}/><input aria-label="Search sessions" placeholder="Search sessions or hosts" value={query} onChange={e=>setQuery(e.target.value)}/></form><Link className={product.iconLink} href="/onlineteacherv1?marketplace=1&view=following" aria-label="Notifications"><Bell size={20}/></Link><VibeClassAccountMenu request={request} signedIn={signedIn}/></header>
    {!initialJoinDestination&&<OnlineProductNavigation active={view} onHome={()=>setView('Home')} onDiscover={()=>setView('Discover')} onStudio={studio} onHistory={()=>setView('History')} onAccount={openAccount} onSettings={()=>setView('Settings')}/>}
    <div className={product.main} data-view={view}>
     <div className={product.wrap}>
     {(view==='Home'||initialJoinDestination)&&<><div className={product.title}><div><h1>Welcome to VibeClass</h1><p>Discover a live session or create your own.</p></div></div><section className={product.hero} aria-label="Teach and learn live"><div><small className={product.kicker}>One account. Unlimited ways to share.</small><h2>Teach what you know.<br/>Learn what you love.</h2><p>Your studio, classroom and learning community in one place. Prepare a session or go straight into a live explanation.</p><div className={product.actions}><button className={product.primary} type="button" disabled={busy||!online} aria-busy={busy} title={resuming?'Resume your live class':undefined} onClick={goLive}><Video size={20}/>Go Live</button><button type="button" className={product.secondary} disabled={busy} onClick={studio}><PanelTop size={19}/>Open private studio</button><button type="button" className={product.secondary} onClick={()=>setRequest({mode:'join'})}><Users size={19}/>Join a class</button>{onRehearse&&<button type="button" className={product.secondary} disabled={busy} onClick={onRehearse}>Rehearse privately</button>}</div>{preparedTitle&&<p className={product.ready}>Ready to present · {preparedTitle}</p>}{busy&&<p role="status">Connecting…</p>}{!online&&<p role="status">Reconnect to go live.</p>}{error&&<p role="alert">{error}</p>}</div><div className={product.art} aria-hidden="true"><div className={product.artWindow}><span><i/><i/><i/></span><svg viewBox="0 0 160 90" fill="none"><rect x="8" y="8" width="144" height="74" rx="7" fill="#fff" stroke="#cbdcf8"/><circle cx="45" cy="45" r="22" stroke="#0755ef" strokeWidth="4"/><path d="M45 23v44M23 45h44" stroke="#0755ef" strokeWidth="3"/><path d="M85 31h45M85 45h30M85 59h40" stroke="#75a3f9" strokeWidth="5" strokeLinecap="round"/></svg><small>VibeStudio · Your shared canvas</small></div></div></section></>}
     {!initialJoinDestination&&(view==='Home'||view==='Discover')&&<>{view==='Discover'&&<div className={product.title}><div><h1>Discover</h1><p>Search sessions, hosts and topics.</p></div><button type="button" className={product.secondary} onClick={()=>setRequest({mode:'join'})}>Join by link</button></div>}<VibeClassDiscovery onSignIn={()=>signIn()} searchQuery={query} onSearchChange={setQuery}/><section className={product.section}><div className={product.title}><div><h2>Upcoming sessions</h2><p>Find a scheduled class or plan your next session.</p></div><Link className={product.secondary} href="/onlineteacherv1?marketplace=1&view=classes"><CalendarDays size={18}/>Upcoming classes<ArrowRight size={17}/></Link></div></section></>}
     {view==='History'&&<section className={product.section}><div className={product.title}><div><h1>Session history</h1><p>Review completed sessions and their shared materials.</p></div></div>{signedIn?<>{historyPanel??<p>Session history is not available for this account.</p>}<Link className={product.secondary} href="/onlineteacherv1/join">Review attended sessions</Link></>:<button className={product.primary} onClick={()=>signIn('/onlineteacherv1?view=history')}>Sign in</button>}</section>}
     {view==='Settings'&&<section className={product.section}><div className={product.title}><div><h1>Settings</h1><p>Manage your account, communication and privacy.</p></div></div><div className={product.settings}><button className={product.secondary} type="button" onClick={openAccount}><UserRound size={18}/>Account and profile</button><Link className={product.secondary} href="/vibechat?from=online-teacher"><MessageCircle size={18}/>VibeChat preferences</Link><Link className={product.secondary} href="/onlineteacherv1?marketplace=1&view=following"><Bell size={18}/>Following and live alerts</Link><a className={product.secondary} href="https://myaccount.google.com/security" target="_blank" rel="noopener noreferrer"><Shield size={18}/>Google account security</a><Link className={product.secondary} href="/legal/privacy"><Shield size={18}/>Privacy and safety</Link></div></section>}
     </div>
    </div>
    {ready&&onGoLive&&<ExecutiveDialog title="Prepare for Live" onClose={()=>{if(!busy)setReady(false)}}><form className={pro.readyForm} onSubmit={e=>{e.preventDefault();if(busy||!online||!sessionTitle.trim())return;setReady(false);onGoLive(sessionTitle.trim())}}><div className={pro.liveNow}><strong>Prepared presentation</strong><span>{preparedTitle}</span><small>Vibers will only see what you explicitly present.</small></div><label>Session title<input aria-label="Session title" value={sessionTitle} maxLength={120} disabled={busy} onChange={e=>setSessionTitle(e.target.value)}/></label><div className={pro.liveNow}><strong>Waiting room</strong><span>Public session · Vibers request admission before joining.</span></div><p>Microphone access and speaking permission are controlled inside the live room.</p><div className={pro.readyActions}><button type="button" disabled={busy} onClick={()=>setReady(false)}>Keep preparing</button><button type="submit" disabled={busy||!online||!sessionTitle.trim()}><Video size={19}/>Start live class</button></div></form></ExecutiveDialog>}
  </main>
}
