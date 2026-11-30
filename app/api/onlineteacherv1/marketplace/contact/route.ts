import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function GET(req:NextRequest){
 if(process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED!=='true')
  return reply({error:'Expert contact is not enabled yet.'},503)
 const expert=req.nextUrl.searchParams.get('expert')??''
 if(!uuid.test(expert))return reply({error:'Invalid expert.'},400)
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError||!user)return reply({error:'Sign in first.'},401)
  const {data,error}=await db.rpc('vibetutor_online_contact_handle',{p_expert:expert})
  if(error)return reply({error:'Contact lookup is unavailable. Try again.'},503)
  if(typeof data!=='string'||!/^@[a-z0-9][a-z0-9._]{2,30}$/.test(data))
   return reply({error:'This expert is not available for a new chat.'},404)
  return reply({handle:data})
 }catch{return reply({error:'Contact lookup is unavailable. Try again.'},503)}
}
