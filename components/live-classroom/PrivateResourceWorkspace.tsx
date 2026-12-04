'use client'
import {useEffect,useState,useRef} from 'react'
import {supabase} from '@/lib/supabase'
import {PrivateResourceFiles} from './PrivateResourceFiles'
import {PrivateResourceUpload} from './PrivateResourceUpload'
import type {PrivateResourceEntry,PrivateResourceQuota} from '@/lib/live/private-resource-library.mjs'
import {readPrivateResource,type PrivateResourceRef} from '@/lib/live/private-file.mjs'

export function PrivateResourceWorkspace({ownerId}:{ownerId:string}){
 const [version,setVersion]=useState(0),[quota,setQuota]=useState<PrivateResourceQuota|null>(null),[error,setError]=useState(''),[active,setActive]=useState(false)
 const current=useRef<string|null>(null),mounted=useRef(false)
 const previewEpoch=useRef(0),previewUrl=useRef('')
 const [preview,setPreview]=useState<{url:string;file:PrivateResourceEntry<PrivateResourceRef>}|null>(null)
 function closePreview(){
  previewEpoch.current++
  if(previewUrl.current)URL.revokeObjectURL(previewUrl.current)
  previewUrl.current='';setPreview(null)
 }
 useEffect(()=>{
  mounted.current=true;let observed=false
  const sync=(id:string|null)=>{if(!mounted.current)return;current.current=id;setActive(id===ownerId);if(id!==ownerId){closePreview();setQuota(null);setError('Account changed. Reopen your private files.')}}
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{observed=true;sync(session?.user.id??null)})
  void supabase.auth.getUser().then(({data,error})=>{if(!observed)sync(error?null:data.user?.id??null)}).catch(()=>{if(!observed)sync(null)})
  return()=>{mounted.current=false;current.current=null;previewEpoch.current++;if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current='';subscription.unsubscribe()}
 },[ownerId])
 useEffect(()=>{
  if(!active)return
  let valid=true;setQuota(null);setError('')
  void (async()=>{
   const response=await fetch('/api/onlineteacherv3/resources?'+new URLSearchParams({quota:'true',expectedOwner:ownerId}),{cache:'no-store'})
   const value=await response.json()
   if(!response.ok||!value.ok)throw Error(value.message||'Storage unavailable.')
   if(valid&&current.current===ownerId)setQuota(value)
  })().catch(e=>{if(valid&&current.current===ownerId)setError(e.message)})
  return()=>{valid=false}
 },[version,active,ownerId])
 async function download(file:PrivateResourceEntry<PrivateResourceRef>){
  if(current.current!==ownerId)return
  closePreview()
  const token=previewEpoch.current
  const valid=()=>mounted.current&&current.current===ownerId&&previewEpoch.current===token
  try{
   if(file.mime.startsWith('audio/')||file.mime.startsWith('video/')){
    // Fetch directly from the existing private bucket under the current user's
    // RLS, verify the immutable digest, then check identity again before playback.
    const bytes=await readPrivateResource(supabase.storage,ownerId,file)
    const {data,error}=await supabase.auth.getUser()
    if(!valid()||error||data.user?.id!==ownerId)return
    const url=URL.createObjectURL(bytes);previewUrl.current=url;setPreview({url,file})
    return
   }
   const response=await fetch('/api/onlineteacherv3/resources?'+new URLSearchParams({hash:file.hash,mime:file.mime,expectedOwner:ownerId}),{cache:'no-store'})
   if(!response.ok)throw Error('Private file is unavailable.')
   const bytes=await response.blob()
   const {data,error}=await supabase.auth.getUser()
   if(!valid()||error||data.user?.id!==ownerId)return
   const url=URL.createObjectURL(bytes),link=document.createElement('a')
   link.href=url;link.download=file.filename;link.click()
   setTimeout(()=>URL.revokeObjectURL(url),1000)
  }catch(e){if(valid())setError(e instanceof Error?e.message:'Download failed.')}
 }
 return <main style={{maxWidth:800,margin:'0 auto',padding:16}}>
  <a href="/onlineteacherv3">Back to VibeSchool</a><h1>My private resources</h1>
  <p>Permanent files for Studio and publishing. Only your account can access them until you explicitly share.</p>
  {error&&<p role="alert">{error} {active&&<button type="button" onClick={()=>setVersion(v=>v+1)}>Retry</button>}</p>}
  {active&&<><p role="status">{quota?[(quota.usedBytes/1048576).toFixed(1)+' MiB used',(quota.reservedBytes/1048576).toFixed(1)+' MiB reserved',(quota.availableBytes/1048576).toFixed(1)+' MiB available'].join(' · '):'Loading account storage…'}</p>
  <PrivateResourceUpload ownerId={ownerId} onSaved={()=>setVersion(v=>v+1)}/>
  <PrivateResourceFiles key={version} expectedOwner={ownerId} disabled={false} includeRecordings onOpen={file=>void download(file)}/>
  {preview&&<section aria-label="Private recording playback"><h2>{preview.file.filename}</h2>
   {preview.file.mime.startsWith('audio/')?<audio src={preview.url} controls preload="metadata"/>:<video src={preview.url} controls preload="metadata" style={{maxWidth:'100%'}}/>}
   <p><a href={preview.url} download={preview.file.filename}>Download recording</a> <button type="button" onClick={closePreview}>Close preview</button></p>
  </section>}</>}
 </main>
}
