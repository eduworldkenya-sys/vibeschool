import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
export const dynamic = 'force-dynamic'
const reply = (body: object, status = 200) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export async function GET(req: NextRequest) {
 try {
  const db=await identityClient(); const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const id=req.nextUrl.searchParams.get('id'); const action=req.nextUrl.searchParams.get('analytics')==='1'?'analytics':id?'get':'list'
  if((action!=='list')&&(!id||!uuid.test(id)))return reply({error:'Invalid campaign'},400)
  const {data,error}=await db.rpc('vibeads_manage',{p_action:action,p_id:id})
  return error?reply({error:'Campaign unavailable'},error.code==='42501'?403:503):reply({data})
 } catch {return reply({error:'Unavailable'},503)}
}
export async function POST(req: NextRequest) {
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid origin'},403)
 try {
  const db=await identityClient(); const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const raw=await req.text(); if(raw.length>12000)return reply({error:'Request too large'},413)
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)}
  if(!body||!['create','edit','submit','pause','resume','cancel'].includes(body.action))return reply({error:'Invalid action'},400)
  if(body.action!=='create'&&(typeof body.id!=='string'||!uuid.test(body.id)))return reply({error:'Invalid campaign'},400)
  const {data,error}=await db.rpc('vibeads_manage',{p_action:body.action,p_id:body.action==='create'?null:body.id,p_payload:body.payload??{}})
  return error?reply({error:'Campaign operation denied'},error.code==='42501'?403:400):reply({data})
 }catch{return reply({error:'Unavailable'},503)}
}
