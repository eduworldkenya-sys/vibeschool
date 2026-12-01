'use client'
import {useEffect,useRef,useState} from 'react'
import {UUID} from '@/lib/vibe-intelligence/followup'
import styles from './VibeClassDiscovery.module.css'
const endpoint='/api/onlineteacherv1/intelligence/followup'
type Item={id:string;title:string}
type Reading={title:string;pages:string[]}
export default function ContinueLearning({accountId}:{accountId:string}){
 const [items,setItems]=useState<Item[]>([]),[reading,setReading]=useState<Reading|null>(null),[page,setPage]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const request=useRef<AbortController|null>(null)
 const headers={'X-Vibe-Account':accountId}
 useEffect(()=>{const controller=new AbortController();setItems([]);setReading(null)
  void fetch(endpoint,{headers:{'X-Vibe-Account':accountId},cache:'no-store',signal:controller.signal}).then(async r=>{if(!r.ok)return;const v=await r.json();if(!controller.signal.aborted&&v.accountId===accountId&&Array.isArray(v.items))setItems(v.items.filter((x:Item)=>x&&typeof x.id==='string'&&UUID.test(x.id)&&typeof x.title==='string').slice(0,4))}).catch(()=>{})
  return()=>{controller.abort();request.current?.abort()}
 },[accountId])
 async function open(id:string){
  request.current?.abort();const controller=new AbortController();request.current=controller;setBusy(true);setError('')
  try{const res=await fetch(endpoint,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({id}),cache:'no-store',signal:controller.signal});const v=await res.json();if(controller.signal.aborted)return;if(!res.ok||v.accountId!==accountId||typeof v.title!=='string'||!Array.isArray(v.pages)||v.pages.length<1||v.pages.length>30||!v.pages.every((p:unknown)=>typeof p==='string'&&p.length<=3800))throw Error();setReading({title:v.title,pages:v.pages});setPage(0)}catch{if(!controller.signal.aborted)setError('This resource is unavailable. Try another.')}finally{if(!controller.signal.aborted)setBusy(false)}
 }
 if(!items.length)return null
 return <section aria-label="Continue learning"><h3>Continue learning</h3>{reading?<article className={styles.room}><h4>{reading.title}</h4><div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{reading.pages[page]}</div><div><button disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><span> {page+1}/{reading.pages.length} </span><button disabled={page===reading.pages.length-1} onClick={()=>setPage(p=>p+1)}>Next</button><button onClick={()=>setReading(null)}>Back</button></div></article>:<div className={styles.grid}>{items.map(item=><article key={item.id} className={styles.room}><h4>{item.title}</h4><button type="button" disabled={busy} onClick={()=>void open(item.id)}>Open resource</button></article>)}</div>}{error&&<p role="status">{error}</p>}</section>
}
