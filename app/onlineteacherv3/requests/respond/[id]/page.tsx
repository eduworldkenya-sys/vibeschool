import {redirect,notFound} from 'next/navigation'
import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '@/app/onlineteacherv3/account'
import {MiniLiveExplore} from '@/components/public/MiniLiveExplore'
import {MINI_ID} from '@/lib/minis/public-url'

export const dynamic='force-dynamic'
export default async function RequestResponse({params}:{params:Promise<{id:string}>}){
  const {id}=await params
  if(!MINI_ID.test(id))notFound()
  const client=await identityClient()
  const account=await readV3Account(client)
  if(!account)redirect('/onlineteacherv3')
  const result=await client.rpc('pro_list_viberequests',{p_limit:100})
  if(result.error)throw Error('Requests temporarily unavailable.')
  const request=result.data?.find((row:{id:string;resolution:string})=>row.id===id&&row.resolution==='open')
  if(!request)notFound()
  return <MiniLiveExplore enabled={process.env.NEXT_PUBLIC_MINI_LESSONS_BACKEND_ENABLED==='true'} proOwner={account.id} initialRequest={request}/>
}
