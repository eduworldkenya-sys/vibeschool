'use client'
import {useEffect,useState,useRef,type FormEvent} from 'react'
import {supabase} from '@/lib/supabase'
import {listPrivateResourceEntries,renamePrivateResource,type PrivateResourceEntry,type PrivateResourceRpc} from '@/lib/live/private-resource-library.mjs'
import styles from './VibeResourcePanel.module.css'

const resourceCommand:PrivateResourceRpc=(action,payload)=>supabase.rpc.call(supabase,'viberesource_library_command',{p_action:action,p_payload:payload})

/** Show private files and manage their display names without changing file references. */
export function PrivateResourceFiles({onOpen,disabled}:{onOpen:(file:PrivateResourceEntry)=>void;disabled:boolean}){
 const [query,setQuery]=useState(''),[items,setItems]=useState<PrivateResourceEntry[]>([]),[offset,setOffset]=useState<number|null>(null)
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0)
 const [editing,setEditing]=useState<{file:PrivateResourceEntry;name:string;owner:string}|null>(null)
 const [saving,setSaving]=useState(false),[renameError,setRenameError]=useState(''),[notice,setNotice]=useState('')
 const identity=useRef<string|null>(null),generation=useRef(0),mounted=useRef(false)
 const pendingRename=useRef<symbol|null>(null)
 useEffect(()=>{
  mounted.current=true
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   const id=session?.user.id??null
   if(identity.current!==id){
    identity.current=id;generation.current++;pendingRename.current=null
    setItems([]);setOffset(null);setEditing(null);setSaving(false);setRenameError('');setNotice('');setRefresh(n=>n+1)
   }
  })
  return()=>{mounted.current=false;generation.current++;pendingRename.current=null;subscription.unsubscribe()}
 },[])
 async function load(start:number,token:number){
  const current=()=>mounted.current&&generation.current===token
  setLoading(true);setError('')
  try{
   const {data,error:authError}=await supabase.auth.getUser()
   if(authError||!data.user)throw Error('Sign in to access saved files.')
   const owner=data.user.id
   const result=await listPrivateResourceEntries(resourceCommand,{offset:start,search:query.trim()})
   if(!current()||identity.current!==owner)return
   setItems(previous=>start?[...previous,...result.items]:result.items);setOffset(result.nextOffset)
  }catch(e){if(current())setError(e instanceof Error?e.message:'Saved files are unavailable.')}
  finally{if(current())setLoading(false)}
 }
 useEffect(()=>{
  const token=++generation.current
  setItems([]);setOffset(null);setEditing(null);setRenameError('');setError('');setLoading(true)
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
 function editName(file:PrivateResourceEntry){
  const owner=identity.current
  if(!owner)return
  setRenameError('');setNotice('');setEditing({file,name:file.filename,owner})
 }
 async function submitName(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!editing||disabled||pendingRename.current)return
  const {file,name,owner}=editing
  const token=Symbol(),version=generation.current
  const current=()=>mounted.current&&generation.current===version&&pendingRename.current===token&&identity.current===owner
  pendingRename.current=token
  setSaving(true);setRenameError('');setNotice('')
  try{
   const {data,error:authError}=await supabase.auth.getUser()
   if(!current())return
   if(authError||data.user?.id!==owner)throw Error('Sign in again before renaming this file.')
   await renamePrivateResource(resourceCommand,file,name)
   if(!current())return
   setEditing(null);setItems([]);setOffset(null);setLoading(true)
   setNotice('File renamed.')
   setRefresh(n=>n+1)
  }catch(e){
   if(current())setRenameError(e instanceof Error?e.message:'The file could not be renamed.')
  }finally{
   if(pendingRename.current===token){
    pendingRename.current=null
    if(mounted.current)setSaving(false)
   }
  }
 }
 return <section aria-label="Saved private files">
  <strong>My saved files</strong>
  <label className={styles.search}><input type="search" aria-label="Search saved file names or types" placeholder="Search filename or type" value={query} disabled={saving} onChange={e=>{setNotice('');setQuery(e.target.value)}}/></label>
  {error&&<p role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>Retry</button></p>}
  {notice&&<p role="status">{notice}</p>}
  {loading&&<p role="status">Loading saved files…</p>}
  {!loading&&!error&&!items.length&&<p>No matching saved files.</p>}
  <div className={styles.list}>{items.map(file=><div key={file.id}>
   <div className={styles.item}>
    <button type="button" className={styles.row} disabled={disabled||loading||saving} onClick={()=>void open(file)}><span className={styles.itemText}><strong>{file.filename}</strong><small>{file.folder?file.folder+' · ':''}{file.mime.split('/')[1].toUpperCase()} · {Math.ceil(file.byteSize/1024)} KB</small></span></button>
    <button type="button" aria-label={'Rename '+file.filename} disabled={disabled||loading||saving} onClick={()=>editName(file)}>Rename</button>
   </div>
   {editing?.file.id===file.id&&<form onSubmit={submitName}>
    <label className={styles.search}>File name<input autoFocus required type="text" maxLength={255} value={editing.name} disabled={disabled||saving} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>
    {renameError&&<p role="alert">{renameError}</p>}
    <button type="submit" disabled={disabled||saving}>{saving?'Saving…':'Save name'}</button>
    <button type="button" disabled={saving} onClick={()=>{setEditing(null);setRenameError('')}}>Cancel</button>
   </form>}
  </div>)}</div>
  {offset!==null&&<button type="button" disabled={loading||saving||Boolean(editing)} onClick={()=>void load(offset,++generation.current)}>Load more</button>}
 </section>
}
