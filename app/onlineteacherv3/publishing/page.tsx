import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '@/app/onlineteacherv3/account'
import {ProPublishingPanel} from '@/lib/pro-publishing/ProPublishingPanel'
import {KINDS,type ProKind} from '@/lib/pro-publishing/contract.mjs'
export const dynamic='force-dynamic'
export default async function ProPublishingPage({searchParams}:{searchParams:Promise<{view?:string;create?:string}>}){
 const account=await readV3Account(await identityClient())
 const {view,create}=await searchParams
 return <ProPublishingPanel owner={account?.id??null} initialTab={view==='mine'?'mine':view==='saved'?'saved':'discover'} initialKind={create&&Object.hasOwn(KINDS,create)?create as ProKind:undefined}/>
}
