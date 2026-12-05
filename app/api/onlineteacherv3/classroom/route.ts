import { NextRequest } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { ClassroomError, classroomRpcError, handleClassroomRequest } from '@/lib/onlineteacherv3/classroom-commands'

export const dynamic='force-dynamic'
export async function POST(req:NextRequest) {
  return handleClassroomRequest(req,req.nextUrl.origin,process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED==='true',async()=>{
    const client=await identityClient()
    const account=await readV3Account(client)
    if(!account)return null
    // Self-only RLS; do not query unrelated identities or trust a browser username.
    const {data:person,error:identityError}=await client.from('vs_identities').select('id,kind,username').eq('auth_user_id',account.id).maybeSingle()
    if(identityError||!person||person.kind!=='person')throw new ClassroomError('IDENTITY_UNAVAILABLE',503)
    return {accountId:account.id,personId:person.id,username:person.username,invoke:async(action,room,version,payload)=>{
      const {data,error}=await client.rpc('vibe_live_command',{p_action:action,p_class_id:null,p_session_id:room,p_version:version,p_payload:payload})
      if(error)throw classroomRpcError(error)
      return data
    }}
  })
}
