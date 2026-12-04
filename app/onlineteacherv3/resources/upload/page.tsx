import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '../../account'
import { PrivateResourceUpload } from '@/components/live-classroom/PrivateResourceUpload'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Upload private Studio resource', robots: { index: false, follow: false } }

// This same-origin embedded surface uses the existing session and uploader.
// The expected owner is a stale-session guard, never an authorization grant.
export default async function PrivateResourceUploadPage({searchParams}:{searchParams:Promise<{expectedOwner?:string;recording?:string}>}){
 const {expectedOwner,recording}=await searchParams
 const account=await readV3Account(await identityClient())
 if(!account||expectedOwner!==account.id)return <main><p role="alert">Account changed. Reopen your resources.</p></main>
 return <PrivateResourceUpload key={account.id} ownerId={account.id} recording={recording==='1'}/>
}
