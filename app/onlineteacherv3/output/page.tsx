import CreatorOutput from '@/components/onlineteacherv3/CreatorOutput'
import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '../account'

export const dynamic='force-dynamic'
export const metadata={title:'VibeSchool audience output',robots:{index:false,follow:false,noarchive:true},referrer:'strict-origin-when-cross-origin' as const}
export default async function V3OutputPage({searchParams}:{searchParams:Promise<{mode?:string}>}){
  const {mode}=await searchParams
  let ownerId:string|null=null
  try{ownerId=(await readV3Account(await identityClient()))?.id??null}catch{}
  // No account information, draft, resource listing or room subscription is rendered here.
  // A matching authenticated opener must explicitly select the content.
  return <CreatorOutput ownerId={ownerId} mode={mode==='companion'?'companion':'audience'}/>
}
