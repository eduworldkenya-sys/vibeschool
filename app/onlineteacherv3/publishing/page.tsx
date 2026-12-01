import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '@/app/onlineteacherv3/account'
import {ProPublishingPanel} from '@/lib/pro-publishing/ProPublishingPanel'
export const dynamic='force-dynamic'
export default async function ProPublishingPage(){
 const account=await readV3Account(await identityClient())
 return <ProPublishingPanel owner={account?.id??null}/>
}
