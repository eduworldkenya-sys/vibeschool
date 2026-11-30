import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
const enabled=()=>process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED==='true'
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function GET(){
 if(!enabled())return reply({error:'Following is not enabled.'},503)
 try{
  const db=await identityClient()
  const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({following:[],notices:[],signedIn:false})
  const [f,n]=await Promise.all([db.rpc('vibetutor_online_social',{p_action:'mine'}),db.rpc('vibetutor_online_social',{p_action:'notices'})])
  if(f.error)return reply({error:'Following is unavailable.'},503)
  return reply({following:Array.isArray(f.data)?f.data:[],notices:!n.error&&Array.isArray(n.data)?n.data:[],signedIn:true})
 }catch{return reply({error:'Following is unavailable.'},503)}
}
export async function POST(req:NextRequest){
 if(!enabled())return reply({error:'Following is not enabled.'},503)
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid request origin.'},403)
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError||!user)return reply({error:'Sign in first.'},401)
  const raw=await req.text()
  if(raw.length>1000)return reply({error:'Invalid request.'},400)
  let body:Record<string,unknown>
  try{body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return reply({error:'Invalid request.'},400)}
  if((body.action!=='follow'&&body.action!=='unfollow')||typeof body.id!=='string'||!uuid.test(body.id))return reply({error:'Invalid follow request.'},400)
  const {data,error}=await db.rpc('vibetutor_online_social',{p_action:body.action,p_expert:body.id})
  if(error)return reply({error:'This profile is not available to follow.'},error.code==='42501'?403:503)
  return reply({ok:true,following:data?.following===true})
 }catch{return reply({error:'Following is unavailable.'},503)}
}
