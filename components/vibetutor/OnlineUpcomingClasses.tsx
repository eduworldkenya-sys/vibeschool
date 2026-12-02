'use client'
import {useEffect,useState} from 'react'
import {CalendarDays,Plus,X} from 'lucide-react'
import styles from './OnlineMarketplace.module.css'
type Event={id:string;host_name?:string;title:string;description:string;starts_at:string;ends_at:string;cancelled_at?:string|null;room_id?:string|null;is_live?:boolean}
type Schedule={events:Event[];mine:Event[];rsvps:string[];signedIn:boolean;canManage?:boolean}
const endpoint='/api/onlineteacherv1/marketplace/schedule'
function dateLabel(value:string){return new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}
export default function OnlineUpcomingClasses({openLogin}:{openLogin:()=>void}){
 const [data,setData]=useState<Schedule|null>(null)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [retry,setRetry]=useState(0)
 const [edit,setEdit]=useState(false)
 const [busy,setBusy]=useState(false)
 const [form,setForm]=useState({title:'',description:'',start:'',minutes:'60'})
 useEffect(()=>{
  let alive=true
  setError('')
  fetch(endpoint,{cache:'no-store'}).then(async res=>{
   const result=await res.json()
   if(!res.ok||!Array.isArray(result.events)||!Array.isArray(result.mine)||!Array.isArray(result.rsvps))throw Error(result.error||'Could not load classes.')
   if(alive)setData(result)
  }).catch(e=>{if(alive)setError(e instanceof Error?e.message:'Could not load classes.')})
  return()=>{alive=false}
 },[retry])
 async function mutate(body:object){
  if(busy)return
  setBusy(true);setError('');setNotice('')
  try{
   const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
   const result=await res.json()
   if(!res.ok)throw Error(result.error||'Could not save.')
   if('action' in body&&body.action==='start'){window.location.assign('/onlineteacherv1');return}
   if('action' in body&&body.action==='join_link'){
    const id=result.result?.room_id
    if(typeof id!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(id))throw Error('Class is not available.')
    window.location.assign('/onlineteacherv3/join?room='+encodeURIComponent(id));return
   }
   setNotice('Class schedule updated.');if('action' in body&&(body.action==='rsvp'||body.action==='unrsvp')){setRetry(n=>n+1);return}setEdit(false);setForm({title:'',description:'',start:'',minutes:'60'});setRetry(n=>n+1)
  }catch(e){setError(e instanceof Error?e.message:'Could not save.')}
  finally{setBusy(false)}
 }
 function create(){
  const starts=new Date(form.start).getTime(),duration=Number(form.minutes)
  if(!Number.isFinite(starts)||starts<=Date.now()||!Number.isInteger(duration)||duration<1||duration>120){setError('Choose a future date and a duration of 1–120 minutes.');return}
  void mutate({action:'create',title:form.title,description:form.description,starts_at:new Date(starts).toISOString(),ends_at:new Date(starts+duration*60000).toISOString()})
 }
 return <section className={styles.section}>
  <div className={styles.sectionHead}><div><h2>Upcoming classes</h2><p className={styles.muted}>Public class announcements · times shown in your local time zone.</p></div><button type="button" className={styles.button} disabled={busy||!data} onClick={()=>{if(!data?.signedIn){openLogin();return}if(!data.canManage){setError('Scheduling is unavailable for this account.');return}setEdit(!edit)}}><Plus size={16}/> Schedule a class</button></div>
  {error&&<div role="alert">{error} <button type="button" className={styles.link} onClick={()=>setRetry(n=>n+1)}>Retry</button></div>}{notice&&<p role="status">{notice}</p>}
  {edit&&<form className={styles.editor} onSubmit={e=>{e.preventDefault();create()}}><fieldset disabled={busy}>
   <label>Class title<input value={form.title} required maxLength={120} onChange={e=>setForm({...form,title:e.target.value})}/></label>
   <label>Description<textarea value={form.description} maxLength={1200} rows={3} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   <label>Starts (your local time)<input type="datetime-local" required value={form.start} onChange={e=>setForm({...form,start:e.target.value})}/></label>
   <label>Duration (minutes)<input type="number" min={1} max={120} required value={form.minutes} onChange={e=>setForm({...form,minutes:e.target.value})}/></label>
   <button type="submit" className={styles.primary}>Publish schedule</button><button type="button" className={styles.button} onClick={()=>setEdit(false)}><X size={15}/> Close</button>
  </fieldset></form>}
  {!data&&!error?<p role="status">Loading upcoming classes…</p>:data&&data.events.length===0?<div className={styles.empty}>No upcoming public classes.</div>:null}
  {data&&data.events.length>0&&<div className={styles.grid}>{data.events.map(event=><article key={event.id} className={styles.card}><p className={styles.credential}><CalendarDays size={15}/> Scheduled</p><h3>{event.title}</h3><p className={styles.muted}>{event.host_name}</p><p>{dateLabel(event.starts_at)} – {dateLabel(event.ends_at)}</p><p className={styles.bio}>{event.description}</p>{event.is_live?<button type="button" disabled={busy} className={styles.primary} onClick={()=>{if(!data.signedIn){openLogin();return}void mutate({action:'join_link',id:event.id})}}>Join live class</button>:<><small className={styles.muted}>Waiting for the host to go live.</small>{!data.mine.some(own=>own.id===event.id)&&new Date(event.starts_at).getTime()>Date.now()&&<button type="button" className={styles.button} disabled={busy} aria-pressed={data.rsvps.includes(event.id)} onClick={()=>{if(!data.signedIn){openLogin();return}void mutate({action:data.rsvps.includes(event.id)?'unrsvp':'rsvp',id:event.id})}}>{data.rsvps.includes(event.id)?'Remove from my classes':'Save to my classes'}</button>}</>}</article>)}</div>}
  {data?.rsvps.length? <><h3>My saved classes</h3><div className={styles.grid}>{data.events.filter(event=>data.rsvps.includes(event.id)).map(event=><article className={styles.card} key={event.id}><h3>{event.title}</h3><p>{dateLabel(event.starts_at)}</p><button type="button" className={styles.button} disabled={busy} onClick={()=>void mutate({action:'unrsvp',id:event.id})}>Remove</button><small className={styles.muted}>Saved for reference. Admission is still controlled by the host.</small></article>)}</div></>:null}
  {data?.mine.length? <><h3>My scheduled classes</h3><div className={styles.grid}>{data.mine.map(event=><article className={styles.card} key={event.id}><h3>{event.title}</h3><p>{dateLabel(event.starts_at)}</p><div className={styles.foot}>{!event.cancelled_at&&new Date(event.starts_at).getTime()<=Date.now()+900000&&new Date(event.ends_at).getTime()>Date.now()&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void mutate({action:'start',id:event.id})}>{event.room_id?'Open live studio':'Start class'}</button>}{event.cancelled_at?<span>Cancelled</span>:event.room_id?<span>Manage live room in VibeClass</span>:<button type="button" className={styles.button} disabled={busy||new Date(event.ends_at).getTime()<=Date.now()} onClick={()=>void mutate({action:'cancel',id:event.id})}>Cancel announcement</button>}</div></article>)}</div></>:null}
 </section>
}
