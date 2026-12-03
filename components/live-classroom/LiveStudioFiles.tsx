'use client'
import {useEffect,useState} from 'react'
import {supabase} from '@/lib/supabase'
import {mutatePrivateResource,privateResourceQuota} from '@/lib/live/private-resource-library.mjs'
import {encodeLiveFileRef} from '@/lib/live/filePresentation'
import {PRIVATE_FILE_BUCKET,privateFilePath,privateFileDigest as digest,privateFileSignature as signature,readPrivateFile} from '@/lib/live/private-file.mjs'
import {studioFile,validStudioFile,STUDIO_FILE_TYPES,type StudioFileRef,type LiveSlide} from './LiveSlideProtocol'
import {boardPreparedImages,slidePreparedImages} from './LiveBoardProtocol'
import styles from './LiveClassFiles.module.css'

const sourceBucket=PRIVATE_FILE_BUCKET,roomBucket='vibe-live-private'
async function owner(){const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw Error('Sign in to access prepared files.');return data.user.id}
function path(ownerId:string,ref:StudioFileRef){if(!validStudioFile(ref))throw Error('Invalid prepared file.');return privateFilePath(ownerId,ref)}
async function read(ref:StudioFileRef,ownerId:string){return readPrivateFile(supabase.storage,ownerId,ref)}
export async function uploadStudioFile(file:File,expectedOwner?:string):Promise<StudioFileRef>{
 if(!STUDIO_FILE_TYPES.some(type=>type===file.type))throw Error('Choose a PDF, JPEG, PNG or WebP.')
 const mime=file.type as StudioFileRef['mime']
 if(!(await signature(file,mime)))throw Error('Choose a valid file smaller than 8 MB.')
 const ownerId=await owner(),ref={hash:await digest(file),mime}
 if(expectedOwner&&ownerId!==expectedOwner)throw Error('Account changed. File not uploaded.')
 const quota=await privateResourceQuota((action,payload)=>supabase.rpc.call(supabase,'viberesource_quota_command',{p_action:action,p_payload:payload}),'reserve',{...ref,byteSize:file.size,expectedOwner:ownerId})
 const saved=quota.alreadyStored?null:await supabase.storage.from(sourceBucket).upload(path(ownerId,ref),file,{contentType:mime,upsert:false,cacheControl:'0'})
 // A lost acknowledgement may still have committed immutable bytes. A successful
 // response is also not sufficient: verify the actual stored digest and format.
 try{await read(ref,ownerId)}catch{
  if(saved?.error)throw Error('Upload interrupted. Retry the same file to recover its reservation.')
  throw Error('Stored file could not be verified. Retry the same file.')
 }
 if(await owner()!==ownerId)throw Error('Account changed. Reopen the original account to recover the upload.')
 const entry=await mutatePrivateResource((action,payload)=>supabase.rpc.call(supabase,'viberesource_library_command',{p_action:action,p_payload:payload}),'register',{...ref,name:file.name,expectedOwner:ownerId})
 if(entry.hash!==ref.hash||entry.mime!==ref.mime||entry.archivedAt!==null)throw Error('File metadata could not be confirmed. Retry the same file.')
 return ref
}
export async function validateStudioFiles(slides:readonly LiveSlide[]){
 const refs=slides.flatMap(s=>{const f=studioFile(s);return [...(f?[f]:[]),...slidePreparedImages(s.body)]})
 await validatePreparedReferences(refs)
}
export async function validateStudioBoardFiles(pages:readonly string[]){
 await validatePreparedReferences(boardPreparedImages(pages))
}
async function validatePreparedReferences(refs:readonly StudioFileRef[]){
 if(!refs.length)return
 const ownerId=await owner()
 for(const ref of new Map(refs.map(f=>[f.hash+':'+f.mime,f])).values()){
  const q=await supabase.storage.from(sourceBucket).createSignedUrl(path(ownerId,ref),15)
  if(q.error||!q.data?.signedUrl)throw Error('A prepared file is unavailable. Add it again before teaching.')
 }
}
type RoomAsset={id:string;object_path:string;mime_type:string;byte_size:number;shared_at:string|null}
async function destinationId(roomId:string,ref:StudioFileRef){
 const hash=await digest(new Blob([roomId+':'+ref.hash+':'+ref.mime]))
 const s=hash.slice(0,12)+'4'+hash.slice(13,16)+'8'+hash.slice(17,32)
 return s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20)
}
/** Only copies to the existing room asset authority; retries reuse the same
 * destination and verify actual bytes. The original remains private. */
export async function presentStudioFile(slide:LiveSlide,roomId:string,stillActive:()=>boolean):Promise<string>{
 const ref=studioFile(slide);if(!ref)throw Error('No prepared file.')
 const id=await copyStudioFileToRoom(ref,slide.title,roomId,stillActive,true)
 return encodeLiveFileRef(id)
}
export async function copyStudioFileToRoom(ref:StudioFileRef,title:string,roomId:string,stillActive:()=>boolean,share=false):Promise<string>{
 const ownerId=await owner(),blob=await read(ref,ownerId),id=await destinationId(roomId,ref)
 const check=()=>{if(!stillActive())throw Error('Classroom changed. File preparation stopped.')}
 const query=()=>supabase.from('live_classroom_assets').select('id,object_path,mime_type,byte_size,shared_at').eq('id',id).eq('session_id',roomId).eq('uploader_id',ownerId).maybeSingle()
 check()
 let q=await query()
 if(q.error)throw Error('Could not check classroom file.')
 if(!q.data){
  const count=await supabase.from('live_classroom_assets').select('id',{count:'exact',head:true}).eq('session_id',roomId)
  if(count.error||count.count===null||count.count>=20)throw Error('This classroom has reached its file limit.')
  check()
  const created=await supabase.from('live_classroom_assets').insert({id,session_id:roomId,title:title.trim().slice(0,120)||'Prepared file',mime_type:ref.mime,byte_size:blob.size}).select('id,object_path,mime_type,byte_size,shared_at').single()
  q=created.error?await query():created
 }
 const asset=q.data as RoomAsset|null
 if(q.error||!asset||asset.mime_type!==ref.mime||Number(asset.byte_size)!==blob.size)throw Error('Classroom file reservation could not be verified.')
 check()
 const stored=await supabase.storage.from(roomBucket).download(asset.object_path)
 if(stored.error||!stored.data){
  if(asset.shared_at)throw Error('Shared file is unavailable.')
  const upload=await supabase.storage.from(roomBucket).upload(asset.object_path,blob,{contentType:ref.mime,cacheControl:'0',upsert:false})
  if(upload.error){
   const retry=await supabase.storage.from(roomBucket).download(asset.object_path)
   if(retry.error||!retry.data||await digest(retry.data)!==ref.hash)throw Error('File copy failed. Retry the same stage.')
  }
 }else if(await digest(stored.data)!==ref.hash)throw Error('Classroom file differs from the original. It will not be shared.')
 check()
 if(share&&!asset.shared_at){
  const shared=await supabase.from('live_classroom_assets').update({shared_at:new Date().toISOString()}).eq('id',id).eq('session_id',roomId).select('id').single()
  if(shared.error||!shared.data)throw Error('Could not share the prepared file.')
 }
 check()
 return id
}
export function StudioFilePreview({reference,title,fit}:{reference:StudioFileRef;title:string;fit?:'contain'|'cover'}){
 const [url,setUrl]=useState(''),[error,setError]=useState('')
 useEffect(()=>{let alive=true,local='';setUrl('');setError('')
  void owner().then(id=>read(reference,id)).then(blob=>{if(alive){local=URL.createObjectURL(blob);setUrl(local)}}).catch(e=>{if(alive)setError(e instanceof Error?e.message:'File unavailable.')})
  return()=>{alive=false;if(local)URL.revokeObjectURL(local)}
 },[reference.hash,reference.mime])
 if(fit)return error?<small role="alert">{error}</small>:url?<img src={url} alt={title||'Prepared photo'} referrerPolicy="no-referrer" draggable={false} style={{width:'100%',height:'100%',objectFit:fit}}/>:<small role="status">Opening private photo…</small>
 return <section className={styles.preview} aria-label="Private prepared file preview">{error?<p role="alert">{error}</p>:!url?<p role="status">Opening private file…</p>:reference.mime==='application/pdf'?<iframe title={'Preview: '+title} src={url} sandbox="allow-same-origin" referrerPolicy="no-referrer"/>:<img src={url} alt={title||'Prepared photo'} referrerPolicy="no-referrer"/>}<small>Private preview. Learners receive only an explicitly shared classroom copy.</small></section>
}
