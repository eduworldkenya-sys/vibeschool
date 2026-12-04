'use client'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {supabase} from '@/lib/supabase'
import {uploadStudioFile} from './LiveStudioFiles'
import {recordingResourceFile} from '@/lib/live/private-file.mjs'
import {savePrivateResource} from '@/lib/live/private-resource-library.mjs'

function isTrustedUploadFrame(frame:Window){
 try{return frame.parent.location.origin===frame.location.origin&&frame.top?.location.origin===frame.location.origin}
 catch{return false}
}

/** A small same-origin surface for the approved Studio panel. It deliberately
 * reuses the existing canonical upload, digest, quota and metadata authority. */
export function PrivateResourceUpload({ownerId,onSaved,recording=false}:{ownerId:string;onSaved?:()=>void;recording?:boolean}){
 const [file,setFile]=useState<File|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const input=useRef<HTMLInputElement>(null),alive=useRef(false),currentOwner=useRef<string|null>(null),lock=useRef(false)
 useEffect(()=>{
  alive.current=true
  if(!isTrustedUploadFrame(window)){setReady(false);setError('Open this uploader from VibeSchool.');return()=>{alive.current=false}}
  let changed=false
  function setAccount(id:string|null){
   if(!alive.current)return
   currentOwner.current=id
   setReady(id===ownerId)
   if(id!==ownerId){setFile(null);if(input.current)input.current.value='';setNotice('');setError('Account changed. Reopen your resources.')}
   else setError('')
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{changed=true;setAccount(session?.user.id??null)})
  void supabase.auth.getUser().then(({data,error})=>{if(!changed)setAccount(error?null:data.user?.id??null)}).catch(()=>{if(!changed)setAccount(null)})
  return()=>{alive.current=false;currentOwner.current=null;subscription.unsubscribe()}
 },[ownerId])
 useEffect(()=>{
  if(!recording||!ready||window.parent===window||!isTrustedUploadFrame(window))return
  const receive=(event:MessageEvent)=>{
   if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='v3-recording-resource-input'||event.data.ownerId!==ownerId||currentOwner.current!==ownerId||lock.current)return
   try{setFile(recordingResourceFile(event.data.preview));setError('')}catch(e){setError(e instanceof Error?e.message:'Invalid recording.')}
  }
  window.addEventListener('message',receive)
  window.parent.postMessage({type:'v3-recording-resource-ready',ownerId},location.origin)
  return()=>window.removeEventListener('message',receive)
 },[recording,ready,ownerId])
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!file||lock.current||currentOwner.current!==ownerId||!isTrustedUploadFrame(window))return
  lock.current=true;setBusy(true);setError('');setNotice('')
  try{
   if(recording){
    await savePrivateResource({
     storage:supabase.storage,
     getOwner:async()=>{const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw Error('Sign in again.');return data.user.id},
     quotaCall:(action,payload)=>supabase.rpc.call(supabase,'viberesource_quota_command',{p_action:action,p_payload:payload}),
     libraryCall:(action,payload)=>supabase.rpc.call(supabase,'viberesource_library_command',{p_action:action,p_payload:payload})
    },file,ownerId,{allowRecording:true})
   }else await uploadStudioFile(file,ownerId)
   if(!alive.current||currentOwner.current!==ownerId)return
   setFile(null);if(input.current)input.current.value=''
   setNotice('File saved to your private library.')
   onSaved?.()
   if(window.parent!==window)window.parent.postMessage({type:'v3-private-resource-uploaded',ownerId},window.location.origin)
  }catch(e){
   if(alive.current&&currentOwner.current===ownerId)setError(e instanceof Error?e.message:'Upload failed. Retry the same file.')
  }finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 return <main aria-label="Upload private resource" style={{padding:8,maxWidth:600,margin:'0 auto'}}>
  <form onSubmit={submit}>
   {recording?<p role="status">{file?file.name+' · '+(file.size/1048576).toFixed(1)+' MiB':'Waiting for completed recording…'}</p>:<>
   <label htmlFor="private-resource-file">PDF or image</label>
   <input id="private-resource-file" ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={!ready||busy} onChange={e=>{setFile(e.target.files?.[0]??null);setError('');setNotice('')}} style={{display:'block',maxWidth:'100%',margin:'8px 0'}}/></>}
   <small>{recording?'32 MiB recording limit.':'8 MB maximum.'} Files remain private until explicitly shared.</small>
   <div style={{marginTop:8}}><button type="submit" disabled={!ready||busy||!file}>{busy?'Saving file…':'Save to library'}</button></div>
  </form>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
 </main>
}
