'use client'
import {useEffect,useState,useRef,type FormEvent} from 'react'
import {supabase} from '@/lib/supabase'
import {listPrivateResourceEntries,renamePrivateResource,managePrivateResource,type PrivateResourceEntry,type PrivateResourceRpc} from '@/lib/live/private-resource-library.mjs'
import {validPrivateFile,type PrivateResourceRef} from '@/lib/live/private-file.mjs'
import styles from './VibeResourcePanel.module.css'

const resourceCommand:PrivateResourceRpc=(action,payload)=>supabase.rpc.call(supabase,'viberesource_library_command',{p_action:action,p_payload:payload})

type EditAction='rename'|'duplicate'|'organize'|'archive'|'restore'
/** Manage private metadata aliases without changing immutable file references. */
type LibraryEntry=PrivateResourceEntry<PrivateResourceRef>
type CommonProps={disabled:boolean;expectedOwner?:string;imagesOnly?:boolean;selectionOnly?:boolean}
type Props=CommonProps & ({includeRecordings?:false;onOpen:(file:PrivateResourceEntry)=>void}|{includeRecordings:true;onOpen:(file:LibraryEntry)=>void})
export function PrivateResourceFiles(props:Props){
 const {disabled,expectedOwner,imagesOnly=false,selectionOnly=false}=props
 const includeRecordings=props.includeRecordings===true&&!imagesOnly&&!selectionOnly
 // A V3 page may stay mounted after a cross-tab account change. Pin requests
 // to the server-rendered owner instead of showing that account's successor.
 const call:PrivateResourceRpc=expectedOwner?async(action,payload)=>{
  const params=new URLSearchParams({expectedOwner})
  if(action==='list')for(const [key,value] of Object.entries(payload))if(value!==undefined&&value!==null)params.set(key,String(value))
  const response=await fetch('/api/onlineteacherv3/resources?'+params,action==='list'?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,action,expectedOwner}),cache:'no-store'})
  const data=await response.json()
  return response.ok&&data.ok?{data,error:null}:{data:null,error:new Error(data.message||'Resource request failed.')}
 }:resourceCommand
 const [archived,setArchived]=useState(false),[folder,setFolder]=useState(''),[mime,setMime]=useState('')
 const [query,setQuery]=useState(''),[items,setItems]=useState<LibraryEntry[]>([]),[offset,setOffset]=useState<number|null>(null)
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0)
 const [editing,setEditing]=useState<{file:LibraryEntry;name:string;owner:string;action:EditAction;operationId?:string}|null>(null)
 const [saving,setSaving]=useState(false),[renameError,setRenameError]=useState(''),[notice,setNotice]=useState('')
 const identity=useRef<string|null>(null),generation=useRef(0),mounted=useRef(false)
 const pendingRename=useRef<symbol|null>(null)
 useEffect(()=>{
  mounted.current=true
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
   const id=session?.user.id??null
   if(identity.current!==id){
    identity.current=id;generation.current++;pendingRename.current=null
    setItems([]);setOffset(null);setEditing(null);setSaving(false);setRenameError('');setNotice('');setQuery('');setArchived(false);setFolder('');setMime('');setRefresh(n=>n+1)
   }
  })
  return()=>{mounted.current=false;generation.current++;pendingRename.current=null;subscription.unsubscribe()}
 },[])
 async function load(start:number,token:number){
  const current=()=>mounted.current&&generation.current===token
  setLoading(true);setError('')
  try{
   const {data,error:authError}=await supabase.auth.getUser()
   if(authError||!data.user||expectedOwner&&data.user.id!==expectedOwner)throw Error('Sign in to the original account to access saved files.')
   const owner=data.user.id
   const result=await listPrivateResourceEntries(call,{offset:start,search:query.trim(),archived,...(includeRecordings?{includeRecordings:true as const}:{}),...(folder.trim()?{folder:folder.trim()}:{}),...(mime?{mime}:{})})
   if(!current()||identity.current!==owner)return
   const visible=imagesOnly?result.items.filter(item=>item.mime.startsWith('image/')):result.items
   setItems(previous=>start?[...previous,...visible]:visible);setOffset(result.nextOffset)
  }catch(e){if(current())setError(e instanceof Error?e.message:'Saved files are unavailable.')}
  finally{if(current())setLoading(false)}
 }
 useEffect(()=>{
  const token=++generation.current
  setItems([]);setOffset(null);setEditing(null);setRenameError('');setError('');setLoading(true)
  const timer=setTimeout(()=>void load(0,token),200)
  return()=>{clearTimeout(timer);generation.current++}
 },[query,refresh,archived,folder,mime,expectedOwner,imagesOnly,includeRecordings])
 async function open(file:LibraryEntry){
  const token=generation.current,owner=identity.current
  const {data,error:authError}=await supabase.auth.getUser()
  if(!mounted.current||generation.current!==token)return
  if(authError||!owner||data.user?.id!==owner||expectedOwner&&owner!==expectedOwner){setError('Account changed. Reload saved files.');return}
  if(props.includeRecordings)props.onOpen(file)
  else if(validPrivateFile(file))props.onOpen(file)
  else setError('Unsupported file for this selection.')
 }
 function editFile(file:LibraryEntry,action:EditAction){
  const owner=identity.current
  if(!owner||expectedOwner&&owner!==expectedOwner)return
  setRenameError('');setNotice('');setEditing({file,name:action==='organize'?file.folder:file.filename,owner,action,...(action==='duplicate'?{operationId:crypto.randomUUID()}:{})})
 }
 async function submitName(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!editing||disabled||pendingRename.current)return
  const {file,name,owner,action,operationId}=editing
  const token=Symbol(),version=generation.current
  const current=()=>mounted.current&&generation.current===version&&pendingRename.current===token&&identity.current===owner
  pendingRename.current=token
  setSaving(true);setRenameError('');setNotice('')
  try{
   const {data,error:authError}=await supabase.auth.getUser()
   if(!current())return
   if(authError||data.user?.id!==owner||expectedOwner&&owner!==expectedOwner)throw Error('Sign in again before changing this file.')
   if(action==='rename')await renamePrivateResource(call,file,name)
   else await managePrivateResource(call,file,action,{name,folder:name,operationId})
   if(!current())return
   setEditing(null);setItems([]);setOffset(null);setLoading(true)
   setNotice({rename:'File renamed.',duplicate:'Private copy saved.',organize:'Folder updated.',archive:'File archived. Existing attachments are preserved.',restore:'File restored.'}[action])
   setRefresh(n=>n+1)
  }catch(e){
   if(current())setRenameError(e instanceof Error?e.message:'The file could not be changed.')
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
  <label className={styles.search}>Folder<input aria-label="Filter saved files by folder" maxLength={120} value={folder} disabled={saving} onChange={e=>setFolder(e.target.value)}/></label>
  <label>File type<select aria-label="Filter saved file types" value={mime} disabled={saving} onChange={e=>setMime(e.target.value)}><option value="">{imagesOnly?'All images':'All types'}</option>{!imagesOnly&&<option value="application/pdf">PDF</option>}<option value="image/jpeg">JPEG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option>{includeRecordings&&<><option value="audio/webm">Audio WebM</option><option value="audio/mp4">Audio MP4</option><option value="audio/ogg">Audio Ogg</option><option value="video/webm">Video WebM</option><option value="video/mp4">Video MP4</option></>}</select></label>
  {!selectionOnly&&<label><input type="checkbox" checked={archived} disabled={saving} onChange={e=>{setNotice('');setArchived(e.target.checked)}}/> Archived files</label>}
  {error&&<p role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>Retry</button></p>}
  {notice&&<p role="status">{notice}</p>}
  {loading&&<p role="status">Loading saved files…</p>}
  {!loading&&!error&&!items.length&&<p>{offset!==null?'No matching files on this page. Load more to continue.':'No matching saved files.'}</p>}
  <div className={styles.list}>{items.map(file=><div key={file.id}>
   <div className={styles.item}>
    <button type="button" className={styles.row} disabled={disabled||loading||saving||Boolean(file.archivedAt)} onClick={()=>void open(file)}><span className={styles.itemText}><strong>{file.filename}</strong><small>{file.folder?file.folder+' · ':''}{file.mime.split('/')[1].toUpperCase()} · {Math.ceil(file.byteSize/1024)} KB</small></span></button>
    {!selectionOnly&&(file.archivedAt?<button type="button" aria-label={'Restore '+file.filename} disabled={disabled||loading||saving} onClick={()=>editFile(file,'restore')}>Restore</button>:<>
     <button type="button" aria-label={'Rename '+file.filename} disabled={disabled||loading||saving} onClick={()=>editFile(file,'rename')}>Rename</button>
     <button type="button" aria-label={'Duplicate '+file.filename} disabled={disabled||loading||saving} onClick={()=>editFile(file,'duplicate')}>Duplicate</button>
     <button type="button" aria-label={'Move '+file.filename+' to folder'} disabled={disabled||loading||saving} onClick={()=>editFile(file,'organize')}>Move</button>
     <button type="button" aria-label={'Archive '+file.filename} disabled={disabled||loading||saving} onClick={()=>editFile(file,'archive')}>Archive</button>
    </>)}
   </div>
   {editing?.file.id===file.id&&<form onSubmit={submitName}>
    {(editing.action==='archive'||editing.action==='restore')?<p>{editing.action==='archive'?'Archive this file? Existing lesson attachments will remain available.':'Restore this file to your saved library?'}</p>:<label className={styles.search}>{editing.action==='organize'?'Folder (blank for Unfiled)':'File name'}<input autoFocus required={editing.action!=='organize'} type="text" maxLength={editing.action==='organize'?120:255} value={editing.name} disabled={disabled||saving} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>}
    {renameError&&<p role="alert">{renameError}</p>}
    <button type="submit" disabled={disabled||saving}>{saving?'Saving…':{rename:'Save name',duplicate:'Save copy',organize:'Save folder',archive:'Confirm archive',restore:'Confirm restore'}[editing.action]}</button>
    <button type="button" disabled={saving} onClick={()=>{setEditing(null);setRenameError('')}}>Cancel</button>
   </form>}
  </div>)}</div>
  {offset!==null&&<button type="button" disabled={loading||saving||Boolean(editing)} onClick={()=>void load(offset,++generation.current)}>Load more</button>}
 </section>
}
