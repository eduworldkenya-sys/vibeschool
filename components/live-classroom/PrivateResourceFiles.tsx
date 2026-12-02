'use client'
import {useEffect,useState,useRef} from 'react'
import {supabase} from '@/lib/supabase'
import {listPrivateResourceEntries,type PrivateResourceEntry} from '@/lib/live/private-resource-library.mjs'
import styles from './VibeResourcePanel.module.css'

/** Read the canonical owner-scoped, immutable file library. */
export function PrivateResourceFiles({onOpen,disabled}:{onOpen:(file:PrivateResourceEntry)=>void;disabled:boolean}){
 const [query,setQuery]=useState(''),[items,setItems]=useState<PrivateResourceEntry[]>([]),[offset,setOffset]=useState<number|null>(null)
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0)
 const identity=useRef<string|null>(null),generation=useRef(0),mounted=useRef(false)
 useEffect(()=>{
  mounted.current=true
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   const id=session?.user.id??null
   if(identity.current!==id){identity.current=id;generation.current++;setItems([]);setOffset(null);setRefresh(n=>n+1)}
  })
  return()=>{mounted.current=false;generation.current++;subscription.unsubscribe()}
 },[])
 async function load(start:number,token:number){
  const current=()=>mounted.current&&generation.current===token
  setLoading(true);setError('')
  try{
   const {data,error:authError}=await supabase.auth.getUser()
   if(authError||!data.user)throw Error('Sign in to access saved files.')
   const owner=data.user.id
   const result=await listPrivateResourceEntries((action,payload)=>supabase.rpc.call(supabase,'viberesource_library_command',{p_action:action,p_payload:payload}),{offset:start,search:query.trim()})
   if(!current()||identity.current!==owner)return
   setItems(previous=>start?[...previous,...result.items]:result.items);setOffset(result.nextOffset)
  }catch(e){if(current())setError(e instanceof Error?e.message:'Saved files are unavailable.')}
  finally{if(current())setLoading(false)}
 }
 useEffect(()=>{
  const token=++generation.current
  setItems([]);setOffset(null);setError('');setLoading(true)
  const timer=setTimeout(()=>void load(0,token),200)
  return()=>{clearTimeout(timer);generation.current++}
 },[query,refresh])
 async function open(file:PrivateResourceEntry){
  const token=generation.current,owner=identity.current
  const {data,error:authError}=await supabase.auth.getUser()
  if(!mounted.current||generation.current!==token)return
  if(authError||!owner||data.user?.id!==owner){setError('Account changed. Reload saved files.');return}
  onOpen(file)
 }
 return <section aria-label="Saved private files">
  <strong>My saved files</strong>
  <label className={styles.search}><input type="search" aria-label="Search saved file names or types" placeholder="Search filename or type" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  {error&&<p role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>Retry</button></p>}
  {loading&&<p role="status">Loading saved files…</p>}
  {!loading&&!error&&!items.length&&<p>No matching saved files.</p>}
  <div className={styles.list}>{items.map(file=><button key={file.id} type="button" className={styles.row} disabled={disabled||loading} onClick={()=>void open(file)}><span><strong>{file.filename}</strong><small>{file.folder?file.folder+' · ':''}{file.mime.split('/')[1].toUpperCase()} · {Math.ceil(file.byteSize/1024)} KB</small></span></button>)}</div>
  {offset!==null&&<button type="button" disabled={loading} onClick={()=>void load(offset,++generation.current)}>Load more</button>}
 </section>
}
