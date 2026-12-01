import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { parseAction } from '@/lib/vibe-intelligence/validation'
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const enabled=()=>process.env.VIBE_ONLINE_INTELLIGENCE_ENABLED==='true'
export async function GET(req:NextRequest){
 if(!enabled())return reply({error:'Unavailable'},503)
 try{const db=await identityClient();const {data:{user},error:authError}=await db.auth.getUser();if(authError||!user)return reply({error:'Sign in first'},401);if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
 const {data,error}=await db.rpc('vibe_online_intelligence_apply',{p_action:'get'});return error?reply({error:'Unavailable'},503):reply({profile:data,accountId:user.id})}catch{return reply({error:'Unavailable'},503)}
}
export async function POST(req:NextRequest){
 if(!enabled())return reply({error:'Unavailable'},503)
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid origin'},403)
 try{const db=await identityClient();const {data:{user},error:authError}=await db.auth.getUser();if(authError||!user)return reply({error:'Sign in first'},401);if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
 const raw=await req.text();if(raw.length>4096)return reply({error:'Request too large'},413)
 let parsed:unknown;try{parsed=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)}
 if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&Object.keys(parsed).length===1&&('action' in parsed)&&parsed.action==='sync'){
 const sync=await db.rpc('vibe_online_sync_assessments');if(sync.error)return reply({error:'Learning history unavailable'},503)
 const {data,error}=await db.rpc('vibe_online_intelligence_apply',{p_action:'get'});return error?reply({error:'Unavailable'},503):reply({profile:data,accountId:user.id})
 }
 const action=parseAction(parsed);if(!action)return reply({error:'Invalid request'},400)
 const {data,error}=await db.rpc('vibe_online_intelligence_apply',{p_action:action.action,p_payload:action});return error?reply({error:'Could not update personalization'},error.code==='22023'?400:503):reply({profile:data,accountId:user.id})}catch{return reply({error:'Unavailable'},503)}
}
