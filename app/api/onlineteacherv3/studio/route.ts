import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { runStudioCommand, StudioCommandError } from '@/lib/onlineteacherv3/studio-commands'

export const dynamic = 'force-dynamic'
function reply(body:object,status=200){
  return NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
}
function fail(message:string,status:number){return reply({ok:false,message},status)}
export async function POST(req:NextRequest){
  if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true')return fail('Live classroom is not enabled.',503)
  if(req.headers.get('origin')!==req.nextUrl.origin||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return fail('Invalid request origin.',403)
  try{
    if(Number(req.headers.get('content-length'))>260000)return fail('Studio request too large.',413)
    const raw=await req.text()
    if(new TextEncoder().encode(raw).length>260000)return fail('Studio request too large.',413)
    let body:unknown
    try{body=JSON.parse(raw)}catch{return fail('Invalid studio request.',400)}
    if(!body||typeof body!=='object'||Array.isArray(body))return fail('Invalid studio request.',400)
    const client=await identityClient(),account=await readV3Account(client)
    if(!account)return fail('Sign in again to continue.',401)
    if((body as {expectedId?:unknown}).expectedId!==account.id)return fail('Your account changed. Refresh before continuing.',409)
    const result=await runStudioCommand(body,async(action,room,version,payload)=>{
      const {data,error}=await client.rpc('vibe_live_command',{p_action:action,p_class_id:null,p_session_id:room,p_version:version,p_payload:payload})
      if(error){
        if(error.code==='42501')throw new StudioCommandError('Classroom access denied.',403)
        if(/conflict|stale|paused|already|expired|ended/i.test(error.message))throw new StudioCommandError('Classroom or draft changed. Refresh before retrying.',409)
        if(/invalid|limit|required/i.test(error.message)||error.code==='22023')throw new StudioCommandError('The studio request was rejected.',400)
        throw new StudioCommandError('Could not sync the classroom.',503)
      }
      if(data===null||typeof data!=='object')throw new StudioCommandError('Invalid classroom response.',503)
      return data
    },async(action,assignment,payload)=>{
      const {data,error}=await client.rpc('vibe_live_study_command',{p_action:action,p_class:null,p_id:assignment,p_payload:payload})
      if(error){
        if(error.code==='42501')throw new StudioCommandError('Follow-up access denied.',403)
        if(/conflict|stale|already|revision/i.test(error.message))throw new StudioCommandError('Lesson or assignment changed. Refresh before retrying.',409)
        if(/invalid|limit|required|no_eligible/i.test(error.message)||error.code==='22023')throw new StudioCommandError('The follow-up request was rejected or no eligible Vibers remain.',400)
        throw new StudioCommandError('Could not save the follow-up.',503)
      }
      if(data===null||typeof data!=='object')throw new StudioCommandError('Invalid follow-up response.',503)
      return data
    })
    return reply({ok:true,data:result})
  }catch(error){
    if(error instanceof StudioCommandError)return fail(error.message,error.status)
    return fail('Studio temporarily unavailable. Refresh and try again.',503)
  }
}
