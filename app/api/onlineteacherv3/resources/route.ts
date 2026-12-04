import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { listPrivateResourceEntries, mutatePrivateResource, privateResourceQuota, type PrivateResourceAction } from '@/lib/live/private-resource-library.mjs'
import { validPrivateResource, readPrivateResource, privateResourcePath } from '@/lib/live/private-file.mjs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' }
const fail = (message: string, status: number) => NextResponse.json({ ok: false, message }, { status, headers })
const allowedActions = new Set<PrivateResourceAction>(['register','rename','duplicate','organize','archive','restore'])
// Existing session and storage RLS are authoritative. Never trust a caller owner.
export async function GET(request: NextRequest) {
  try {
    const client = await identityClient()
    const account = await readV3Account(client)
    if (!account) return fail('Sign in again to continue.',401)
    const query = request.nextUrl.searchParams
    // A stale panel must never receive the new account's private resources.
    if(query.get('expectedOwner')!==account.id)return fail('Account changed. Reopen your resources.',409)
    if (query.has('hash')) {
      const ref = {hash:query.get('hash'),mime:query.get('mime')}
      if (!validPrivateResource(ref)) return fail('Invalid resource reference.',400)
      try {
        const blob = await readPrivateResource(client.storage,account.id,ref)
        const filename=privateResourcePath(account.id,ref).split('/')[1]
        // Stream already-verified bytes; larger recordings must not use a buffered function response.
        return new Response(blob.stream(),{headers:{...headers,'Content-Type':ref.mime,'Content-Disposition':'attachment; filename="'+filename+'"'}})
      } catch {return fail('Resource is unavailable.',404)}
    }
    if(query.get('quota')==='true'){
      const quota=await privateResourceQuota((action,payload)=>client.rpc('viberesource_quota_command',{p_action:action,p_payload:payload}))
      return NextResponse.json(quota,{headers})
    }
    const rawOffset=query.get('offset')??'0',search=query.get('search')??''
    if(!/^\d{1,7}$/.test(rawOffset)||Number(rawOffset)>1000000||search.length>128||/[\u0000-\u001f\u007f]/.test(search))return fail('Invalid resource query.',400)
    const folder=query.get('folder'),mime=query.get('mime')
    if(folder!==null&&folder.length>120)return fail('Invalid resource folder.',400)
    const page=await listPrivateResourceEntries((action,payload)=>client.rpc('viberesource_library_command',{p_action:action,p_payload:payload}),{
      offset:Number(rawOffset),search,...(folder===null?{}:{folder}),...(mime===null?{}:{mime}),archived:query.get('archived')==='true',includeRecordings:query.get('includeRecordings')==='true'
    })
    return NextResponse.json({ok:true,...page},{headers})
  } catch {return fail('Private resource library is unavailable. Retry shortly.',503)}
}
export async function POST(request:NextRequest){
  try{
    const origin=request.headers.get('origin')
    if(request.headers.get('sec-fetch-site')==='cross-site'||(origin&&origin!==request.nextUrl.origin))return fail('Invalid request origin.',403)
    if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return fail('Expected JSON.',415)
    const client=await identityClient(),account=await readV3Account(client)
    if(!account)return fail('Sign in again to continue.',401)
    const raw=await request.text()
    if(raw.length>8192)return fail('Resource request is too large.',413)
    let input:Record<string,unknown>
    try{const value=JSON.parse(raw);if(!value||typeof value!=='object'||Array.isArray(value))return fail('Invalid resource request.',400);input=value}catch{return fail('Invalid JSON.',400)}
    if(input.expectedOwner!==account.id)return fail('Account changed. Reopen your resources.',409)
    const action=input.action as PrivateResourceAction
    if(!allowedActions.has(action))return fail('Unsupported resource action.',400)
    const payload={id:input.id,hash:input.hash,mime:input.mime,name:input.name,folder:input.folder,operationId:input.operationId,expectedOwner:account.id}
    try{
      const value=await mutatePrivateResource((name,data)=>client.rpc('viberesource_library_command',{p_action:name,p_payload:data}),action,payload,true)
      return NextResponse.json(value,{headers})
    }catch{return fail('Resource operation failed. Check the file and retry.',400)}
  }catch{return fail('Resource library unavailable. Retry shortly.',503)}
}
