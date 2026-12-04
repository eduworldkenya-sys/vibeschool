import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
export const dynamic='force-dynamic'
export const runtime='nodejs'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Authorization'}})
function service(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!key)throw new Error('Verification unavailable')
 return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}})
}
async function reviewer(req:NextRequest){
 const value=req.headers.get('authorization')||''
 if(!value.startsWith('Bearer ')||value.length>8192)return null
 const token=value.slice(7).trim(),admin=service()
 const {data:{user},error}=await admin.auth.getUser(token)
 if(error||!user)return null
 return {admin,actor:user.id}
}
function denied(error:{code?:string}|null){
 return reply({error:error?.code==='42501'?'Independent HQ reviewer authority required.':error?.code==='22023'?'Decision invalid or request changed. Refresh and check the evidence.':'Verification service unavailable.'},error?.code==='42501'?403:error?.code==='22023'?400:503)
}
export async function GET(req:NextRequest){
 try{
  const session=await reviewer(req);if(!session)return reply({error:'Sign in to HQ.'},401)
  const status=req.nextUrl.searchParams.get('status')||'pending',offset=Number(req.nextUrl.searchParams.get('offset')||0)
  if(!['pending','verified','rejected','revoked','withdrawn'].includes(status)||!Number.isInteger(offset)||offset<0||offset>100000)return reply({error:'Invalid queue filter.'},400)
  const {data,error}=await session.admin.rpc('adult_verification_queue',{p_actor:session.actor,p_status:status,p_offset:offset})
  return error?denied(error):reply({data})
 }catch{return reply({error:'Verification service unavailable.'},503)}
}
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return reply({error:'Invalid request origin.'},403)
 try{
  const session=await reviewer(req);if(!session)return reply({error:'Sign in to HQ.'},401)
  const raw=await req.text();if(raw.length>2048)return reply({error:'Request too large.'},413)
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Invalid request.'},400)}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['target','action','birthdate','reference','reason','confirm'].includes(k))||typeof body.target!=='string'||!uuid.test(body.target)||!['approve','reject','revoke'].includes(body.action)||body.confirm!==true)return reply({error:'Invalid decision.'},400)
  if(body.target.toLowerCase()===session.actor.toLowerCase())return reply({error:'Self-verification prohibited.'},403)
  if(body.action==='approve'){
   if(typeof body.birthdate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.birthdate)||typeof body.reference!=='string'||!/^HQ-[A-Za-z0-9_-]{12,80}$/.test(body.reference)||body.reason!=null)return reply({error:'Verified birthdate and opaque HQ case reference required.'},400)
  }else if(body.birthdate!=null||body.reference!=null||typeof body.reason!=='string'||!['insufficient_evidence','identity_mismatch','underage','verification_invalid','safety_concern','other'].includes(body.reason))return reply({error:'Valid decision reason required.'},400)
  const {data,error}=await session.admin.rpc('adult_verification_decide',{p_actor:session.actor,p_target:body.target,p_action:body.action,p_birthdate:body.birthdate??null,p_reference:body.reference??null,p_reason:body.reason??null,p_confirm:true})
  return error?denied(error):reply({data})
 }catch{return reply({error:'Verification service unavailable.'},503)}
}
