import { NextRequest, NextResponse } from 'next/server'
import { identityClient } from '@/lib/identity/server'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { parseMiniHashtags } from '@/lib/minis/tags'
import { POST as screenMini } from '@/app/api/minis/safety/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: {'Cache-Control':'private, no-store',Vary:'Cookie'} })
const fail = (message: string, status = 400) => reply({ok:false,message},status)
const isId = (v: unknown): v is string => typeof v === 'string' && uuid.test(v)

export async function GET(req: NextRequest) {
  try {
    const client = await identityClient()
    const account = await readV3Account(client)
    const id = req.nextUrl.searchParams.get('id')
    if (id) {
      if (!isId(id)) return fail('Invalid request.')
      const result = await client.rpc('pro_list_viberequest_responses',{p_request:id,p_limit:100,p_offset:0})
      if (result.error) return fail('Responses temporarily unavailable.',503)
      return reply({ok:true,responses:result.data ?? []})
    }
    const feed = await client.rpc('pro_list_viberequests',{p_limit:100})
    if(feed.error) return fail('Requests temporarily unavailable.',503)
    if(!account) return reply({ok:true,requests:feed.data??[],mine:[],interested:[],signedIn:false})
    const [mine,supports] = await Promise.all([
      client.rpc('pro_my_viberequests',{p_limit:100}),
      client.from('mini_request_supports').select('request_id').eq('user_id',account.id).limit(1000),
    ])
    if(mine.error || supports.error) return fail('Your requests temporarily unavailable.',503)
    return reply({ok:true,requests:feed.data??[],mine:mine.data??[],interested:(supports.data??[]).map(row=>row.request_id),signedIn:true})
  } catch { return fail('Requests temporarily unavailable.',503) }
}

export async function POST(req: NextRequest) {
  try {
    const origin=req.headers.get('origin')
    if(origin && origin!==req.nextUrl.origin) return fail('Forbidden origin.',403)
    if(!(req.headers.get('content-type')||'').startsWith('application/json')) return fail('JSON required.',415)
    const raw=await req.text()
    if(new TextEncoder().encode(raw).byteLength>4096) return fail('Request too large.',413)
    let body: Record<string,unknown>
    try { body=JSON.parse(raw); if(!body || typeof body!=='object' || Array.isArray(body)) return fail('Invalid request.') } catch {return fail('Invalid JSON.')}
    const client=await identityClient()
    const account=await readV3Account(client)
    if(!account) return fail('Sign in to continue.',401)
    if(body.expectedId!==account.id) return fail('Account changed. Refresh.',409)
    const action=body.action
    if(action==='create' || action==='retry') {
      let id=body.id
      if(action==='create'){
        const question=typeof body.question==='string'?body.question.trim():''
        if(question.length<12||question.length>240||/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+?254|0)[17]\d{8}/i.test(question)) return fail('Ask a clear question of 12–240 characters without contact details.')
        let tags:string[]
        try{tags=parseMiniHashtags(typeof body.tags==='string'?body.tags:'')}catch{return fail('Enter one to five valid hashtags.')}
        const inserted=await client.from('mini_requests').insert({requester_id:account.id,question,tags}).select('id').single()
        if(inserted.error || !inserted.data?.id) return fail('Request not saved. Check your account and daily limit.',409)
        id=inserted.data.id
      }
      if(!isId(id))return fail('Invalid request.')
      const owned=await client.from('mini_requests').select('id').eq('id',id).eq('requester_id',account.id).maybeSingle()
      if(owned.error||!owned.data)return fail('Request owner required.',403)
      const {data:{session}}=await client.auth.getSession()
      if(!session?.access_token)return reply({ok:true,id,published:false,message:'Saved privately. Sign in to retry screening.'})
      // Reuse the existing fail-closed moderation route with the verified caller token.
      const screened=await screenMini(new NextRequest(new URL('/api/minis/safety',req.url),{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({target:'request',id}),
      })).catch(()=>null)
      const verdict=await screened?.json().catch(()=>null)
      return reply({ok:true,id,published:screened?.ok===true&&verdict?.published===true,message:verdict?.message||verdict?.error||'Saved privately. Check request status.'})
    }
    if(!isId(body.id))return fail('Invalid request.')
    if(action==='interest'&&typeof body.on==='boolean'){
      const result=body.on
        ?await client.from('mini_request_supports').insert({request_id:body.id,user_id:account.id})
        :await client.from('mini_request_supports').delete().eq('request_id',body.id).eq('user_id',account.id)
      if(result.error && !(body.on && result.error.code==='23505'))return fail('Interest could not be updated.',409)
      return reply({ok:true})
    }
    if(action==='report'){
      if(!['unsafe','spam','harassment','personal_information','other'].includes(String(body.reason)))return fail('Invalid report reason.')
      const result=await client.from('mini_request_reports').insert({request_id:body.id,reporter_id:account.id,reason:body.reason})
      if(result.error&&result.error.code!=='23505')return fail('Report could not be submitted.',409)
      return reply({ok:true,message:'Report submitted.'})
    }
    if(action==='resolve'){
      if(!['open','closed','fulfilled'].includes(String(body.state))||(body.state==='fulfilled'?!isId(body.miniId):body.miniId!=null))return fail('Invalid resolution.')
      const result=await client.rpc('pro_set_request_resolution',{p_request:body.id,p_state:body.state,p_mini:body.miniId??null})
      if(result.error)return fail('Request could not be updated.',403)
      return reply({ok:true})
    }
    if(action==='remove'){
      const result=await client.from('mini_requests').delete().eq('id',body.id).eq('requester_id',account.id).eq('status','pending').select('id')
      if(result.error||result.data?.length!==1)return fail('Only your pending requests can be removed.',403)
      return reply({ok:true})
    }
    return fail('Unsupported action.')
  } catch {return fail('Requests temporarily unavailable.',503)}
}
