import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { identityClient } from '@/lib/identity/server'
import { AD_BUCKET, AD_MAX_IMAGE, AD_UUID, adCreative, adInput, adPublic, adRecord, adRows } from '@/lib/onlineteacherv3/ads-contract'
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
const reply = (body: object, status = 200) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}})
const enabled=()=>process.env.VIBE_ADS_DELIVERY_ENABLED==='true'
function service(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!key)throw new Error('VibeAds unavailable')
 return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}})
}
type Service=ReturnType<typeof service>
async function founder(db:Service,id:string){
 const {data,error}=await db.from('hq_human_members').select('role,status,access_expires_at').eq('profile_id',id).maybeSingle()
 return !error&&data?.role==='founder'&&data.status==='active'&&(!data.access_expires_at||Date.parse(data.access_expires_at)>Date.now())
}
async function reviewedRows(db:Service){
 const {data,error}=await db.rpc('vibeads_review_queue')
 if(error)throw new Error('Review unavailable')
 return adRows(data)
}
async function delivery(db:Service,id:string,campaign:string|null=null){
 if(!enabled())return []
 const {data,error}=await db.rpc('vibeads_pilot_delivery',{p_viewer:id,p_id:campaign})
 if(error)throw new Error('Delivery unavailable')
 return adRows(data)
}
async function readImage(db:Service,path:string){
 const {data,error}=await db.storage.from(AD_BUCKET).download(path)
 if(error||!data||data.size<1||data.size>AD_MAX_IMAGE)return reply({error:'Image unavailable'},404)
 return new Response(data,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}})
}
export async function GET(req: NextRequest) {
 try {
  const db=await identityClient(); const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const id=req.nextUrl.searchParams.get('id'),view=req.nextUrl.searchParams.get('view')
  if(id&&!AD_UUID.test(id))return reply({error:'Invalid campaign'},400)
  if(view==='feed'){
   if(!enabled())return reply({data:[]})
   return reply({data:(await delivery(service(),user.id)).map(adPublic).filter(Boolean)})
  }
  if(view==='review'){
   const admin=service()
   if(!await founder(admin,user.id))return reply({error:'Founder authority required'},403)
   return reply({data:await reviewedRows(admin)})
  }
  if(view==='image'){
   if(!id)return reply({error:'Invalid campaign'},400)
   const scope=req.nextUrl.searchParams.get('scope')||'own',admin=service()
   let rows
   if(scope==='feed')rows=await delivery(admin,user.id,id)
   else if(scope==='review'){
    if(!await founder(admin,user.id))return reply({error:'Founder authority required'},403)
    rows=(await reviewedRows(admin)).filter(x=>x.id===id)
   }else if(scope==='own'){
    const {data,error}=await db.rpc('vibeads_manage',{p_action:'get',p_id:id})
    if(error)return reply({error:'Campaign unavailable'},403)
    rows=adRows([data])
   }else return reply({error:'Invalid image scope'},400)
   const row=rows[0],creative=row&&adCreative(row.creative,row.owner_id)
   return creative?readImage(admin,creative.imagePath):reply({error:'Image unavailable'},404)
  }
  if(view!==null)return reply({error:'Invalid view'},400)
  const action=req.nextUrl.searchParams.get('analytics')==='1'?'analytics':id?'get':'list'
  if(action!=='list'&&!id)return reply({error:'Invalid campaign'},400)
  const {data,error}=await db.rpc('vibeads_manage',{p_action:action,p_id:id})
  return error?reply({error:'Campaign unavailable'},error.code==='42501'?403:503):reply({data})
 } catch {return reply({error:'Unavailable'},503)}
}
async function saveImageCampaign(req:NextRequest,db:Awaited<ReturnType<typeof identityClient>>,owner:string){
 const bytes=Number(req.headers.get('content-length')||0)
 if(bytes>AD_MAX_IMAGE+65536)return reply({error:'Image too large'},413)
 const form=await req.formData(),raw=form.get('campaign'),image=form.get('image')
 if(typeof raw!=='string'||raw.length>8192)return reply({error:'Invalid campaign'},400)
 let value:unknown;try{value=JSON.parse(raw)}catch{return reply({error:'Invalid campaign'},400)}
 const input=adRecord(value)
 if(!input||!['create','edit'].includes(String(input.action)))return reply({error:'Invalid campaign action'},400)
 const editing=input.action==='edit',id=editing&&typeof input.id==='string'&&AD_UUID.test(input.id)?input.id:null
 if(editing&&!id)return reply({error:'Invalid campaign'},400)
 const requestId=!editing&&typeof input.requestId==='string'&&AD_UUID.test(input.requestId)?input.requestId.toLowerCase():null
 if(!editing&&!requestId)return reply({error:'Invalid campaign request'},400)
 const adult=await db.rpc('mini_verified_adult',{p_user:owner})
 if(adult.error||adult.data!==true)return reply({error:'Verified adult advertiser account required'},403)
 let oldPath:string|null=null
 if(editing){
  const current=await db.rpc('vibeads_manage',{p_action:'get',p_id:id})
  const row=adRows([current.data])[0]
  if(current.error||!row||row.owner_id!==owner)return reply({error:'Campaign unavailable'},403)
  if(!row.pilot_request_id)return reply({error:'Create a new image-backed campaign for this legacy promotion'},400)
  if(!['draft','rejected','approved','paused'].includes(row.status||''))return reply({error:'Campaign cannot be edited'},400)
  oldPath=adCreative(row.creative,owner)?.imagePath||null
 }
 const hasImage=image instanceof File&&image.size>0
 if(!hasImage&&!oldPath)return reply({error:'Select an image'},400)
 if(hasImage&&(!['image/jpeg','image/png','image/webp'].includes(image.type)||image.size>AD_MAX_IMAGE))return reply({error:'Choose JPEG, PNG or WebP up to 3 MB'},400)
 const path=hasImage?owner+'/'+(editing?randomUUID():requestId)+'.jpg':oldPath!
 const payload=adInput(input,owner,path)
 if(!payload)return reply({error:'Complete campaign details, dates and permission confirmation'},400)
 const admin=service()
 if(hasImage){
  let clean:Buffer
  try{
   const decoder=sharp(Buffer.from(await image.arrayBuffer()),{limitInputPixels:20000000,failOn:'error'})
   const meta=await decoder.metadata()
   if(!meta.format||!['jpeg','png','webp'].includes(meta.format)||(meta.pages||1)!==1)return reply({error:'Invalid image'},400)
   clean=await decoder.rotate().resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality:88}).toBuffer()
   if(!clean.length||clean.length>AD_MAX_IMAGE)return reply({error:'Image too large'},413)
  }catch{return reply({error:'Invalid image'},400)}
  const {error}=await admin.storage.from(AD_BUCKET).upload(path,clean,{contentType:'image/jpeg',upsert:false})
  if(error){
   if(editing)return reply({error:'Image upload failed'},503)
   // An earlier attempt may have uploaded the same immutable request asset.
   const previous=await admin.storage.from(AD_BUCKET).download(path)
   if(previous.error||!previous.data||previous.data.size>AD_MAX_IMAGE)return reply({error:'Image upload failed'},503)
   if(!Buffer.from(await previous.data.arrayBuffer()).equals(clean))return reply({error:'This request already has a different image. Open a new campaign.'},409)
  }
 }
 const {data,error}=editing?await db.rpc('vibeads_manage',{p_action:'edit',p_id:id,p_payload:payload}):await db.rpc('vibeads_pilot_create',{p_request_id:requestId,p_payload:payload})
 // Never delete an uploaded object on an ambiguous response: the write may
 // have committed. Unreferenced private files are not deliverable.
 if(error)return reply({error:'Campaign operation denied'},error.code==='42501'?403:400)
 return reply({data})
}
export async function POST(req: NextRequest) {
 if(req.headers.get('origin')!==req.nextUrl.origin)return reply({error:'Invalid origin'},403)
 try {
  const db=await identityClient(); const {data:{user}}=await db.auth.getUser()
  if(!user)return reply({error:'Sign in first'},401)
  if(req.headers.get('X-Vibe-Account')!==user.id)return reply({error:'Account changed'},409)
  const contentType=req.headers.get('content-type')||''
  if(contentType.startsWith('multipart/form-data;'))return await saveImageCampaign(req,db,user.id)
  if(!contentType.toLowerCase().startsWith('application/json'))return reply({error:'Invalid content type'},400)
  const raw=await req.text(); if(raw.length>12000)return reply({error:'Request too large'},413)
  let value:unknown;try{value=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)}
  const body=adRecord(value)
  if(!body||typeof body.action!=='string')return reply({error:'Invalid action'},400)
  const id=typeof body.id==='string'&&AD_UUID.test(body.id)?body.id:null
  if(body.action==='review'){
   if(!id||body.confirm!==true||!['approved','rejected'].includes(String(body.decision))||typeof body.note!=='string'||body.note.trim().length<3||body.note.length>1000)return reply({error:'Review confirmation required'},400)
   const admin=service()
   if(!await founder(admin,user.id))return reply({error:'Founder authority required'},403)
   const {data,error}=await admin.rpc('vibeads_pilot_review',{p_actor:user.id,p_id:id,p_decision:body.decision,p_note:body.note})
   return error||data!==true?reply({error:'Review denied or campaign changed'},error?.code==='42501'?403:400):reply({data:true})
  }
  if(body.action==='hide'||body.action==='report'){
   if(!enabled()||!id)return reply({error:'Advertisement unavailable'},404)
   const reason=body.action==='report'?body.reason:null
   if(body.action==='report'&&(typeof reason!=='string'||!['misleading','inappropriate','unsafe','other'].includes(reason)))return reply({error:'Invalid reason'},400)
   const {data,error}=await service().rpc('vibeads_pilot_hide',{p_viewer:user.id,p_id:id,p_reason:reason})
   return error?reply({error:'Advertisement unavailable'},error.code==='42501'?403:400):reply({data})
  }
  if(!['create','edit','submit','pause','resume','cancel'].includes(body.action))return reply({error:'Invalid action'},400)
  if(body.action!=='create'&&!id)return reply({error:'Invalid campaign'},400)
  // Retain the canonical text management contract for existing clients.
  // Only a reviewed, valid, stored image-backed creative can be delivered.
  const {data,error}=await db.rpc('vibeads_manage',{p_action:body.action,p_id:body.action==='create'?null:id,p_payload:body.payload??{}})
  return error?reply({error:'Campaign operation denied'},error.code==='42501'?403:400):reply({data})
 }catch{return reply({error:'Unavailable'},503)}
}
