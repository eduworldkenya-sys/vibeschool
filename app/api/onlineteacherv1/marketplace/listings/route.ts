import { NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'

export async function GET(){
 if(process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED!=='true')
  return NextResponse.json({error:'Online publishing is not enabled.'},{status:503})
 try{
  const db=await identityClient()
  const {data,error}=await db.from('vibetutor_online_public_tutors')
   .select('profile_id,display_name,subjects,teaching_mode,rate_kes,available_days,bio,avatar_url,created_at')
   .order('created_at',{ascending:false})
  if(error)return NextResponse.json({error:'Online listings could not be loaded.'},{status:503})
  return NextResponse.json({tutors:data??[]},{headers:{'Cache-Control':'no-store'}})
 }catch{return NextResponse.json({error:'Online listings could not be loaded.'},{status:503})}
}
