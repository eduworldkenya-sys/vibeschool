import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'

export const dynamic='force-dynamic'
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
async function invoke(action:string,expectedId?:unknown,attested=false){
 try{
  const client=await identityClient(),account=await readV3Account(client)
  if(!account)return reply({error:'Sign in with your VibeSchool Google account.'},401)
  if(action!=='status'&&expectedId!==account.id)return reply({error:'Account changed. Refresh first.'},409)
  const {data,error}=await client.rpc('adult_verification_self',{p_action:action,p_attested:attested})
  if(error)return reply({error:error.code==='42501'?'Active canonical account required. Contact support if your account is not ready.':error.code==='22023'?'Request not available. Confirm eligibility or wait 24 hours before requesting again.':'Verification service unavailable.'},error.code==='42501'?403:error.code==='22023'?400:503)
  return reply({accountId:account.id,data})
 }catch{return reply({error:'Verification service unavailable.'},503)}
}
export async function GET(){return invoke('status')}
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return reply({error:'Invalid request origin.'},403)
 try{
  const raw=await req.text();if(raw.length>1024)return reply({error:'Request too large.'},413)
  const body=JSON.parse(raw)
  if(!body||!['request','withdraw'].includes(body.action)||Object.keys(body).some(k=>!['action','expectedId','attested'].includes(k)))return reply({error:'Invalid request.'},400)
  return invoke(body.action,body.expectedId,body.attested===true)
 }catch{return reply({error:'Invalid request.'},400)}
}
