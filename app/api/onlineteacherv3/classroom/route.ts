import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { ClassroomError, classroomRpcError, runClassroomCommand } from '@/lib/onlineteacherv3/classroom-commands'

export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store','Vary':'Cookie'}
const fail=(code:string,status:number)=>NextResponse.json({ok:false,code},{status,headers})
export async function POST(req:NextRequest) {
  if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true')return fail('FEATURE_DISABLED',503)
  if(req.headers.get('origin')!==req.nextUrl.origin||
     req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return fail('INVALID_ORIGIN',403)
  try {
    if(Number(req.headers.get('content-length'))>8192)return fail('REQUEST_TOO_LARGE',413)
    const raw=await req.text()
    if(new TextEncoder().encode(raw).length>8192)return fail('REQUEST_TOO_LARGE',413)
    let body:unknown
    try{body=JSON.parse(raw)}catch{return fail('INVALID_REQUEST',400)}
    if(!body||typeof body!=='object'||Array.isArray(body))return fail('INVALID_REQUEST',400)
    const client=await identityClient()
    const account=await readV3Account(client)
    if(!account)return fail('SIGN_IN_REQUIRED',401)
    const result=await runClassroomCommand(body,account.id,async(action,room,version,payload)=>{
      const {data,error}=await client.rpc('vibe_live_command',{p_action:action,p_class_id:null,p_session_id:room,p_version:version,p_payload:payload})
      if(error)throw classroomRpcError(error)
      return data
    })
    return NextResponse.json({ok:true,data:result},{headers})
  }catch(error){
    if(error instanceof ClassroomError)return fail(error.code,error.status)
    return fail('TEMPORARILY_UNAVAILABLE',503)
  }
}
