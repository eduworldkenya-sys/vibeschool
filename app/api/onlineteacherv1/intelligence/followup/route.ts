import {NextRequest,NextResponse} from 'next/server'
import {identityClient} from '@/lib/identity/server'
import {parseProfile} from '@/lib/vibe-intelligence/profile'
import {followupResources,parseFollowup,UUID} from '@/lib/vibe-intelligence/followup'
import {liveResourcePages,readableLiveResourceText} from '@/lib/live/resourcePresentation'
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
async function context(req:NextRequest){
 const db=await identityClient();const {data:{user},error}=await db.auth.getUser()
 if(error||!user||req.headers.get('X-Vibe-Account')!==user.id)return null
 return {db,user}
}
const enabled=()=>process.env.VIBE_ONLINE_INTELLIGENCE_ENABLED==='true'
export async function GET(req:NextRequest){
 if(!enabled())return reply({items:[]},503)
 try{
  const ctx=await context(req);if(!ctx)return reply({items:[]},401)
  const {db,user}=ctx
  const {data:profile,error}=await db.rpc('vibe_online_intelligence_apply',{p_action:'get'})
  if(error)return reply({items:[]},503)
  const parsed=parseProfile(profile);if(!parsed?.enabled)return reply({items:[],accountId:user.id})
  const {data,error:catalogueError}=await db.rpc('vibe_online_followup_catalogue')
  if(catalogueError)return reply({items:[]},503)
  const items=followupResources(parsed,data).map(({id,title})=>({id,title}))
  return reply({items,accountId:user.id})
 }catch{return reply({items:[]},503)}
}
export async function POST(req:NextRequest){
 if(!enabled())return reply({error:'Unavailable'},503)
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid origin'},403)
 try{
  const ctx=await context(req);if(!ctx)return reply({error:'Sign in first'},401)
  const {db,user}=ctx;const raw=await req.text();if(raw.length>128)return reply({error:'Invalid request'},400)
  let input;try{input=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)};if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==1||typeof input.id!=='string'||!UUID.test(input.id))return reply({error:'Invalid resource'},400)
  const {data:profile,error}=await db.rpc('vibe_online_intelligence_apply',{p_action:'get'})
  const parsed=parseProfile(profile);if(error||!parsed?.enabled)return reply({error:'Unavailable'},403)
  const catalogue=await db.rpc('vibe_online_followup_catalogue')
  if(catalogue.error||!followupResources(parsed,catalogue.data).some(x=>x.id===input.id))return reply({error:'Resource no longer available'},404)
  const result=await db.rpc('vibe_online_followup_catalogue',{p_version:input.id})
  const row=Array.isArray(result.data)&&result.data.length===1?result.data[0]:null
  const item=parseFollowup(row)
  if(result.error||!item||item.id!==input.id)return reply({error:'Resource unavailable'},404)
  const pages=liveResourcePages(item.title,readableLiveResourceText(row.payload))
  if(!pages.length)return reply({error:'Resource unavailable'},404)
  // A request is a decision signal only. Never treat opening a page as mastery.
  await db.rpc('vibe_online_record_followup',{p_version:item.id})
  const latest=await db.rpc('vibe_online_intelligence_apply',{p_action:'get'})
  if(latest.error||!parseProfile(latest.data)?.enabled)return reply({error:'Unavailable'},403)
  return reply({accountId:user.id,title:item.title,pages})
 }catch{return reply({error:'Resource unavailable'},503)}
}
