import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import {rankV3Discovery,type DiscoveryCandidate,type DiscoveryContext} from '@/lib/vibe-intelligence/v3Discovery'
import { parseAction } from '@/lib/vibe-intelligence/validation'
export const dynamic='force-dynamic'
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
export async function GET(req:NextRequest){
 try{
  const db=await identityClient();const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const [context,candidates]=await Promise.all([db.rpc('v3_discovery_context'),db.rpc('v3_discovery_candidates')])
  if(context.error||candidates.error)return reply({error:'Discovery unavailable'},503)
  const c=context.data as DiscoveryContext
  return reply({enabled:c.enabled,searchHistory:c.enabled?c.searchHistory:[],recommendations:rankV3Discovery(candidates.data as DiscoveryCandidate[],c)})
 }catch{return reply({error:'Discovery unavailable'},503)}
}
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid origin'},403)
 try{
  const db=await identityClient();const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const raw=await req.text();if(raw.length>4096)return reply({error:'Request too large'},413)
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)}
  if(body?.action==='view'){
   const {data,error}=await db.rpc('v3_discovery_record_view')
   return error?reply({error:'Analytics unavailable'},503):reply({recorded:data===true})
  }
  if(body?.action==='search'&&typeof body.topic==='string'){
   const {data,error}=await db.rpc('v3_discovery_search',{p_topic:body.topic})
   return error?reply({error:'Invalid or unavailable search signal'},400):reply({recorded:data===true})
  }
  const parsed=parseAction(body)
  if(!parsed||!['preferences','reset'].includes(parsed.action))return reply({error:'Invalid action'},400)
  const {data,error}=await db.rpc('v3_discovery_preferences',{p_action:parsed.action,p_payload:parsed})
  return error?reply({error:'Preferences unavailable'},error.code==='42501'?403:400):reply({profile:data})
 }catch{return reply({error:'Unavailable'},503)}
}
