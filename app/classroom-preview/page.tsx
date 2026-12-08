import {notFound} from 'next/navigation'
import {identityClient} from '@/lib/identity/server'
import PreviewFixture from './PreviewFixture'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const metadata = {title:'Classroom design review',robots:{index:false,follow:false,noarchive:true}}

// This is a founder-only review route, not a classroom join or session authority.
export default async function ClassroomPreviewPage(){
  let allowed=false
  try{
    const client=await identityClient()
    const {data:{user},error}=await client.auth.getUser()
    if(user&&!error&&user.email_confirmed_at){
      const [owner,access]=await Promise.all([client.rpc('is_platform_owner'),client.rpc('get_my_auth_access_state')])
      const state=access.data
      allowed=!owner.error&&owner.data===true&&!access.error&&state?.authenticated===true&&state.account_status==='active'&&state.is_anonymized===false
    }
  }catch{allowed=false}
  if(!allowed)notFound()
  return <PreviewFixture/>
}
