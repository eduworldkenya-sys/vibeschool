import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
const enabled=()=>process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED==='true'
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function GET(){
 if(!enabled())return reply({error:'Scheduling is not enabled.'},503)
 try{
  const db=await identityClient()
  const {data:events,error}=await db.from('vibetutor_online_upcoming_classes').select('id,host_id,host_name,title,description,starts_at,ends_at').order('starts_at',{ascending:true}).limit(100)
  if(error)return reply({error:'Upcoming classes could not be loaded.'},503)
  const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({events:events??[],mine:[],signedIn:false})
  const own=await db.rpc('vibetutor_online_schedule',{p_action:'mine'})
  return reply({events:events??[],mine:!own.error&&Array.isArray(own.data)?own.data:[],signedIn:true,canManage:!own.error})
 }catch{return reply({error:'Upcoming classes could not be loaded.'},503)}
}
export async function POST(req:NextRequest){
 if(!enabled())return reply({error:'Scheduling is not enabled.'},503)
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid request origin.'},403)
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError||!user)return reply({error:'Sign in first.'},401)
  const raw=await req.text()
  if(raw.length>10000)return reply({error:'Request is too long.'},400)
  let body:Record<string,unknown>
  try{body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return reply({error:'Invalid request.'},400)}
  if(body.action!=='create'&&body.action!=='cancel')return reply({error:'Invalid action.'},400)
  if(body.action==='cancel'&&(typeof body.id!=='string'||!uuid.test(body.id)))return reply({error:'Invalid class.'},400)
  const title=typeof body.title==='string'?body.title.trim():''
  const description=typeof body.description==='string'?body.description.trim():''
  const start=typeof body.starts_at==='string'?Date.parse(body.starts_at):NaN
  const end=typeof body.ends_at==='string'?Date.parse(body.ends_at):NaN
  if(body.action==='create'&&(!title||title.length>120||description.length>1200||!Number.isFinite(start)||!Number.isFinite(end)||start<=Date.now()||end<=start||end-start>7200000))return reply({error:'Check the class title, date and duration (up to two hours).'},400)
  const {data,error}=await db.rpc('vibetutor_online_schedule',body.action==='cancel'?{p_action:'cancel',p_event:body.id}:{p_action:'create',p_payload:{title,description,starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString()}})
  if(error)return reply({error:error.code==='42501'?'A published VibeTutor profile and eligible account are required.':error.code==='23505'?'You already have a class scheduled for that time.':'The schedule could not be saved. Check the details and retry.'},error.code==='42501'?403:409)
  return reply({ok:true,result:data})
 }catch{return reply({error:'The schedule could not be saved.'},503)}
}
