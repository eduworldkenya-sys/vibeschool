import { redirect } from 'next/navigation'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '../account'
import { PrivateResourceWorkspace } from '@/components/live-classroom/PrivateResourceWorkspace'
import { UniversalWorkspace } from '@/components/onlineteacherv3/UniversalWorkspace'

export const dynamic='force-dynamic'
export const metadata={title:'My private resources',robots:{index:false,follow:false}}

export default async function ResourceWorkspacePage(){
 const account=await readV3Account(await identityClient())
 if(!account)redirect('/onlineteacherv3')
 return <UniversalWorkspace current="Resources"><PrivateResourceWorkspace key={account.id} ownerId={account.id}/></UniversalWorkspace>
}
