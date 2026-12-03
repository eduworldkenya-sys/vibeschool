import {readPrivateFile,validPrivateFile,PRIVATE_FILE_EXTENSIONS} from './private-file.mjs'

// Reuse a verified private image without ever exposing its source URL.
// Publication draft storage and promotion remain the existing VibePress authority.
export async function reusePrivatePublicationImage(storage,owner,entry,getOwner,saveDraft,stillCurrent){
 const check=async()=>{if(!stillCurrent()||await getOwner()!==owner||!stillCurrent())throw Error('Account or draft changed. Reopen the original draft.')}
 if(!validPrivateFile(entry)||!entry.mime.startsWith('image/')||entry.archivedAt!==null||!Number.isSafeInteger(entry.byteSize)||entry.byteSize<1||entry.byteSize>5*1024*1024)throw Error('Choose a private JPEG, PNG or WebP image of 5 MB or smaller.')
 await check()
 const bytes=await readPrivateFile(storage,owner,entry)
 if(bytes.size!==entry.byteSize)throw Error('Private resource size changed. Reload the library.')
 await check()
 const file=new File([bytes],'resource.'+PRIVATE_FILE_EXTENSIONS[entry.mime],{type:entry.mime})
 const ref=await saveDraft(file)
 if(typeof ref!=='string'||!ref.startsWith('vibepress-draft://'+owner+'/images/'))throw Error('Draft image could not be confirmed.')
 await check()
 return ref
}
