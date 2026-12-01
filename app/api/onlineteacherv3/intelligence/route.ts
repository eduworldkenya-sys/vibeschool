import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { defaults, normalizeTopics, rank, type Candidate } from '@/lib/vibe-intelligence/engine'
import { parseProfile } from '@/lib/vibe-intelligence/profile'
import { parseAction } from '@/lib/vibe-intelligence/validation'

const reply = (body: object, status = 200) => NextResponse.json(body, {status, headers:{'Cache-Control':'private, no-store'}})
const enabled = () => process.env.VIBE_ONLINE_INTELLIGENCE_ENABLED === 'true'
type DiscoveryItem = Candidate & { kind:'request'|'person'; targetId:string }
function record(value:unknown): value is Record<string,unknown> {
 return typeof value==='object' && value!==null && !Array.isArray(value)
}
function requests(value:unknown): DiscoveryItem[] {
 if(!Array.isArray(value))return []
 return value.slice(0,100).flatMap(v=>{
  if(!record(v)||typeof v.id!=='string'||typeof v.question!=='string')return []
  return [{id:'request:'+v.id,targetId:v.id,kind:'request',title:v.question,topics:normalizeTopics(v.tags)}]
 })
}
function people(value:unknown): DiscoveryItem[] {
 if(!Array.isArray(value))return []
 return value.slice(0,100).flatMap(v=>{
  if(!record(v)||typeof v.username!=='string'||typeof v.display_name!=='string')return []
  const skills=typeof v.skills==='string'?v.skills.split(/[,;]+/):[]
  return [{id:'person:'+v.username,targetId:v.username,kind:'person',title:typeof v.headline==='string'&&v.headline?v.headline:v.display_name,teacherName:v.display_name,topics:normalizeTopics(skills)}]
 })
}
function decode(value:unknown) {
 if(!record(value)||typeof value.eligible!=='boolean')return null
 const profile=parseProfile(value.profile)
 if(!profile||(!value.eligible&&profile.enabled))return null
 return {eligible:value.eligible,profile}
}

export async function GET(req:NextRequest) {
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError||!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const q=req.nextUrl.searchParams.get('q')??''
  if(q.length>120)return reply({error:'Query too long'},400)
  let profile=defaults,eligible=false,available=false
  if(enabled()){
   const {data,error}=await db.rpc('pro_intelligence_apply',{p_action:'get'})
   const decoded=error?null:decode(data)
   if(decoded){profile=decoded.profile;eligible=decoded.eligible;available=true}
  }
  const [requestFeed,peopleFeed]=await Promise.all([
   db.rpc('mini_public_requests',{p_limit:100}),
   db.rpc('global_discover_professional_profiles',{p_query:q,p_limit:100}),
  ])
  if(requestFeed.error||peopleFeed.error)return reply({error:'Discovery unavailable'},503)
  const candidates=[...requests(requestFeed.data),...people(peopleFeed.data)]
  return reply({accountId:user.id,available,eligible,profile,items:rank(candidates,q,profile).slice(0,100)})
 }catch{return reply({error:'Discovery unavailable'},503)}
}

export async function POST(req:NextRequest) {
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid origin'},403)
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError||!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const raw=await req.text()
  if(raw.length>4096)return reply({error:'Request too large'},413)
  let input:unknown
  try{input=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)}
  const action=parseAction(input)
  if(!action)return reply({error:'Invalid request'},400)
  const optOut=action.action==='reset'||(action.action==='preferences'&&!action.enabled)
  if(!enabled()&&!optOut)return reply({error:'Personalization unavailable'},503)
  const {data,error}=await db.rpc('pro_intelligence_apply',{p_action:action.action,p_payload:action})
  if(error)return reply({error:'Personalization update unavailable'},error.code==='42501'?403:error.code==='22023'?400:503)
  const result=decode(data)
  if(!result)return reply({error:'Invalid profile response'},503)
  return reply({accountId:user.id,...result})
 }catch{return reply({error:'Personalization unavailable'},503)}
}
