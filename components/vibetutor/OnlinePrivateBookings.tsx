'use client'
import {useEffect,useState} from 'react'
import styles from './OnlineMarketplace.module.css'
type Booking={id:string;title:string;starts_at:string;ends_at:string;status:'requested'|'accepted'|'declined'|'cancelled';role:'host'|'requester';expert_name:string}
const endpoint='/api/onlineteacherv1/marketplace/bookings'
export default function OnlinePrivateBookings({expert,openLogin}:{expert:{id:string;name:string}|null;openLogin:()=>void}){
 const [bookings,setBookings]=useState<Booking[]>([])
 const [signedIn,setSignedIn]=useState(false)
 const [ready,setReady]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [revision,setRevision]=useState(0)
 const [title,setTitle]=useState('')
 const [start,setStart]=useState('')
 const [duration,setDuration]=useState('60')
 useEffect(()=>{
  let active=true
  fetch(endpoint,{cache:'no-store'}).then(async res=>{
   const result=await res.json()
   if(!res.ok||!Array.isArray(result.bookings))throw Error(result.error||'Could not load bookings.')
   if(active){setBookings(result.bookings);setSignedIn(result.signedIn===true);setReady(true)}
  }).catch(e=>{if(active){setReady(false);setError(e.message)}})
  return()=>{active=false}
 },[revision])
 async function send(body:object){
  if(!signedIn){openLogin();return}
  if(busy)return
  setBusy(true);setError('');setNotice('')
  try{
   const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
   const result=await res.json()
   if(!res.ok)throw Error(result.error||'Could not save booking.')
   setNotice('Booking updated.');setTitle('');setStart('');setRevision(x=>x+1)
  }catch(e){setError(e instanceof Error?e.message:'Could not save booking.')}
  finally{setBusy(false)}
 }
 return <section className={styles.section}>
 <h2>{expert?'Request a private appointment':'Private appointments'}</h2>
 <p className={styles.muted}>Requests are agreements about time, not paid bookings or private live-room access.</p>
 {error&&<p role="alert">{error} <button className={styles.button} onClick={()=>setRevision(x=>x+1)}>Retry</button></p>}
 {notice&&<p role="status">{notice}</p>}
 {expert&&<form className={styles.editor} onSubmit={e=>{e.preventDefault();const ms=new Date(start).getTime(),minutes=Number(duration);if(!Number.isFinite(ms)||ms<=Date.now()||!Number.isInteger(minutes)||minutes<1||minutes>120){setError('Choose a future time and valid duration.');return}void send({action:'request',id:expert.id,title,starts_at:new Date(ms).toISOString(),ends_at:new Date(ms+minutes*60000).toISOString()})}}>
 <fieldset disabled={busy||!ready}><label>Session topic<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Starts (local time)<input type="datetime-local" required value={start} onChange={e=>setStart(e.target.value)}/></label><label>Minutes<input type="number" min={1} max={120} required value={duration} onChange={e=>setDuration(e.target.value)}/></label><button type="submit" className={styles.primary}>Send request to {expert.name}</button></fieldset></form>}
 {!expert&&ready&&bookings.length===0&&<p className={styles.muted}>No private appointments.</p>}
 {!expert&&<><button className={styles.button} type="button" onClick={()=>{if(!signedIn){openLogin();return}setRevision(x=>x+1)}}>Refresh appointments</button><div className={styles.grid}>{bookings.map(b=><article key={b.id} className={styles.card}><h3>{b.title}</h3><p>{b.role==='host'?'Incoming request':b.expert_name} · {b.status}</p><p>{new Date(b.starts_at).toLocaleString()}</p><div className={styles.foot}>{b.status==='requested'&&b.role==='host'&&<><button className={styles.primary} disabled={busy} onClick={()=>void send({action:'accept',id:b.id})}>Accept</button><button className={styles.button} disabled={busy} onClick={()=>void send({action:'decline',id:b.id})}>Decline</button></>}{['requested','accepted'].includes(b.status)&&<button className={styles.button} disabled={busy} onClick={()=>void send({action:'cancel',id:b.id})}>Cancel</button>}</div></article>)}</div></>}
 </section>
}
