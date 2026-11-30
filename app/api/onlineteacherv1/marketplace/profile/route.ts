import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'

const source = 'online_vibetutor'
const response = (body:object,status=200) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const publishingEnabled=()=>process.env.VIBE_ONLINE_MARKETPLACE_PUBLISH_ENABLED==='true'
async function account(){
 const db=await identityClient()
 const {data:{user},error}=await db.auth.getUser()
 if(error||!user)return null
 const {data:profile,error:profileError}=await db.from('profiles').select('account_status,is_anonymized').eq('id',user.id).maybeSingle()
 if(profileError||profile?.account_status!=='active'||profile.is_anonymized!==false)return null
 return {db,id:user.id}
}
export async function GET(){
 try{
  const a=await account()
  if(!a)return response({error:'Sign in with an active account.'},401)
  const enabled=publishingEnabled()
  const {data,error}=await a.db.from('vibetutor_tutors').select('display_name,subjects,bio,rate_kes,status,source').eq('profile_id',a.id).maybeSingle()
  let onlinePublished=false
  if(enabled&&data){
   const publication=await a.db.from('vibetutor_tutors').select('online_published').eq('profile_id',a.id).maybeSingle()
   if(publication.error)return response({error:'Could not load your publication status.'},503)
   onlinePublished=publication.data?.online_published===true
  }
  if(error)return response({error:'Could not load your profile.'},503)
  return response({publishingEnabled:enabled,profile:data?{name:data.display_name,topics:data.subjects,bio:data.bio??'',rate:data.rate_kes,status:data.status,onlinePublished,editable:data.source===source&&data.status==='paused'}:null})
 }catch{return response({error:'Could not load your profile.'},503)}
}
export async function POST(req:NextRequest){
 try{
  // Same-origin mutation; identity and row ownership come from the verified cookie, never the payload.
  if(req.headers.get('origin')!==req.nextUrl.origin)return response({error:'Invalid request origin.'},403)
  const a=await account()
  if(!a)return response({error:'Sign in with an active account.'},401)
  const raw=await req.text()
  if(raw.length>12000)return response({error:'Profile is too long.'},400)
  let body:Record<string,unknown>
  try{body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return response({error:'Invalid profile.'},400)}
  const name=typeof body.name==='string'?body.name.trim():''
  const bio=typeof body.bio==='string'?body.bio.trim():''
  if(!Array.isArray(body.topics)||body.topics.some(t=>typeof t!=='string'))return response({error:'Enter your own learning topics.'},400)
  const topics=[...new Set((body.topics as string[]).map(t=>t.trim()).filter(Boolean))]
  const rate=body.rate
  const publish=body.publish===true
  if(publish&&!publishingEnabled())return response({error:'Public publishing is not enabled yet.'},403)
  if(!name||name.length>70||bio.length>1200||topics.length<1||topics.length>20||topics.some(t=>t.length>80)||!(rate===null||(typeof rate==='number'&&Number.isInteger(rate)&&rate>0&&rate<=1000000)))return response({error:'Check your name, topics, biography and optional hourly rate.'},400)
  const {data:prior,error:readError}=await a.db.from('vibetutor_tutors').select('source,status').eq('profile_id',a.id).maybeSingle()
  if(readError)return response({error:'Could not check your existing profile.'},503)
  if(prior&&(prior.source!==source||prior.status!=='paused'))return response({error:'Your existing shared listing is preserved. Online editing needs marketplace isolation first.'},409)
  const values={display_name:name,subjects:topics,bio,rate_kes:rate,updated_at:new Date().toISOString(),...(publishingEnabled()?{online_published:publish}:{})}
  if(prior){
   const {data,error}=await a.db.from('vibetutor_tutors').update(values).eq('profile_id',a.id).eq('source',source).eq('status','paused').select('profile_id').maybeSingle()
   if(error||!data)return response({error:error?.code==='42501'?'Your account is not eligible for public publishing. You can save a private draft.':'Your profile could not be saved.'},409)
  }else{
   const {error}=await a.db.from('vibetutor_tutors').insert({...values,profile_id:a.id,source,status:'paused',teaching_mode:'online'})
   if(error)return response({error:error.code==='42501'?'Your account is not eligible for public publishing. You can save a private draft.':'Your profile could not be created. Try loading your account again.'},409)
  }
  return response({ok:true,published:publishingEnabled()&&publish})
 }catch{return response({error:'Could not save your profile.'},503)}
}
