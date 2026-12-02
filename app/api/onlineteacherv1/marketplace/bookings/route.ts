import {NextRequest,NextResponse} from 'next/server'
import {identityClient} from '@/lib/identity/server'
const enabled=()=>process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED==='true'&&process.env.VIBE_ONLINE_PRIVATE_BOOKING_ENABLED==='true'
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function GET(){
 if(!enabled())return reply({error:'Private bookings are not enabled.'},503)
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError||!user)return reply({bookings:[],signedIn:false})
  const {data,error}=await db.rpc('vibetutor_online_booking',{p_action:'mine'})
  if(error)return reply({error:'Bookings could not be loaded.'},503)
  return reply({bookings:Array.isArray(data)?data:[],signedIn:true})
 }catch{return reply({error:'Bookings could not be loaded.'},503)}
}
export async function POST(req:NextRequest){
 if(!enabled())return reply({error:'Private bookings are not enabled.'},503)
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid request origin.'},403)
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError||!user)return reply({error:'Sign in first.'},401)
  const raw=await req.text()
  if(raw.length>4000)return reply({error:'Invalid request.'},400)
  let body:Record<string,unknown>
  try{body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return reply({error:'Invalid request.'},400)}
  if(typeof body.action!=='string'||!['request','accept','decline','cancel','reschedule'].includes(body.action)||typeof body.id!=='string'||!uuid.test(body.id))return reply({error:'Invalid booking.'},400)
  const title=typeof body.title==='string'?body.title.trim():''
  const explicitTime=(value:unknown)=>typeof value==='string'&&/T[0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}:[0-9]{2})$/.test(value)?Date.parse(value):NaN
  const start=explicitTime(body.starts_at)
  const end=explicitTime(body.ends_at)
  if((body.action==='request'||body.action==='reschedule')&&((body.action==='request'&&(!title||title.length>120))||!Number.isFinite(start)||!Number.isFinite(end)||start<=Date.now()||end<=start||end-start>7200000))return reply({error:'Choose a future time and duration up to two hours.'},400)
  if((body.action==='reschedule'||body.proposal_version!==undefined)&&(!Number.isSafeInteger(body.proposal_version)||Number(body.proposal_version)<1))return reply({error:'Refresh the appointment before responding.'},400)
  const payload={...(body.action==='request'?{title}:{}),...(body.action==='request'||body.action==='reschedule'?{starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString()}:{}),...(body.proposal_version!==undefined?{proposal_version:body.proposal_version}:{})}
  const {data,error}=await db.rpc('vibetutor_online_booking',{p_action:body.action,p_id:body.id,p_payload:payload})
  if(error)return reply({error:error.code==='42501'?'This booking is unavailable to your account.':error.code==='23505'?'There is a conflicting appointment.':'Booking could not be saved.'},error.code==='42501'?403:409)
  return reply({ok:true,result:data})
 }catch{return reply({error:'Booking could not be saved.'},503)}
}
