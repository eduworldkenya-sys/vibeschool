import {NextRequest,NextResponse} from 'next/server'
import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '@/app/onlineteacherv3/account'

export const dynamic='force-dynamic'
export const runtime='nodejs'

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie'}})
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const sections=new Set(['saved','reading','activity','resources','notifications','preferences'])
type Preferences={theme:'light'|'dark';language:'en'|'sw';notificationsEnabled:boolean}
function isRecord(value:unknown):value is Record<string,unknown>{return Boolean(value&&typeof value==='object'&&!Array.isArray(value))}
function normalizePreferences(value:unknown):Preferences{
 const x=isRecord(value)?value:{}
 return {theme:x.theme==='dark'?'dark':'light',language:x.language==='sw'?'sw':'en',notificationsEnabled:x.notificationsEnabled!==false}
}
async function accountId(db:Awaited<ReturnType<typeof identityClient>>){
 const account=await readV3Account(db)
 if(!account)throw Object.assign(new Error('Sign in with your active VibeSchool account.'),{status:401})
 return account.id
}
function failure(error:unknown){
 const status=isRecord(error)&&typeof error.status==='number'?error.status:503
 const message=status===401?'Sign in with your active VibeSchool account.':'Personal Workspace is temporarily unavailable.'
 return reply({ok:false,message},status)
}

export async function GET(req:NextRequest){
 const section=req.nextUrl.searchParams.get('section')||''
 if(!sections.has(section))return reply({ok:false,message:'Unknown Personal Workspace section.'},400)
 try{
  const db=await identityClient(),owner=await accountId(db)
  if(section==='saved'){
   const {data,error}=await db.rpc('get_my_library')
   if(error)throw error
   const rows=Array.isArray(data)?data:[]
   const ids=[...new Set(rows.map((x:{publication_id?:string})=>x.publication_id).filter((x):x is string=>Boolean(x&&idPattern.test(x))))]
   const {data:metadata,error:metadataError}=ids.length?await db.from('vibe_publications').select('id,format').in('id',ids).eq('status','published'):{data:[],error:null}
   if(metadataError)throw metadataError
   const formats=new Map<string,string>((metadata||[]).map((x:{id:string;format:string}):[string,string]=>[x.id,x.format]))
   return reply({ok:true,section,items:rows.map((x:{publication_id:string})=>({...x,format:formats.get(x.publication_id)||''}))})
  }
  if(section==='reading'){
   const {data,error}=await db.rpc('get_continue_reading',{limit_input:50})
   if(error)throw error
   const result=isRecord(data)&&data.ok===true&&Array.isArray(data.items)?data.items:[]
   return reply({ok:true,section,items:result})
  }
  if(section==='activity'){
   const {data:sessions,error}=await db.from('vibe_reading_sessions')
    .select('id,publication_id,chapter_id,started_at,last_active_at,ended_at,active_seconds,max_progress_percent,completed_at,end_reason')
    .eq('viewer_id',owner).order('last_active_at',{ascending:false}).limit(50)
   if(error)throw error
   const rows=Array.isArray(sessions)?sessions:[]
   const publicationIds=[...new Set(rows.map((x:{publication_id?:string|null})=>x.publication_id).filter((x):x is string=>Boolean(x&&idPattern.test(x))))]
   const chapterIds=[...new Set(rows.map((x:{chapter_id?:string|null})=>x.chapter_id).filter((x):x is string=>Boolean(x&&idPattern.test(x))))]
   const [publicationsResult,chaptersResult]=await Promise.all([
    publicationIds.length?db.from('vibe_publications').select('id,title,cover_url,format,status').in('id',publicationIds):Promise.resolve({data:[],error:null}),
    chapterIds.length?db.from('vibe_chapters').select('id,title,number,publication_id,status').in('id',chapterIds):Promise.resolve({data:[],error:null}),
   ])
   if(publicationsResult.error||chaptersResult.error)throw publicationsResult.error||chaptersResult.error
   const publications=new Map((publicationsResult.data||[]).filter((x:{status?:string})=>x.status==='published').map((x:{id:string;title:string;cover_url:string|null;format:string})=>[x.id,x]))
   const chapters=new Map((chaptersResult.data||[]).filter((x:{status?:string})=>x.status==='published'||x.status==='locked').map((x:{id:string;title:string|null;number:number})=>[x.id,x]))
   const items=rows.filter((x:{publication_id:string;chapter_id:string})=>publications.has(x.publication_id)&&chapters.has(x.chapter_id)).map((x:{publication_id:string;chapter_id:string})=>({...x,publication:publications.get(x.publication_id),chapter:chapters.get(x.chapter_id)}))
   return reply({ok:true,section,items})
  }
  if(section==='resources'){
   const {data,error}=await db.from('learning_resources')
    .select('id,title,description,source_type,publication_id,chapter_id,grade,subject,status,visibility,updated_at')
    .eq('created_by',owner).order('updated_at',{ascending:false}).limit(50)
   if(error)throw error
   const rows=data||[]
   const ids=[...new Set(rows.map((x:{publication_id?:string|null})=>x.publication_id).filter((x):x is string=>Boolean(x&&idPattern.test(x))))]
   const {data:metadata,error:metadataError}=ids.length?await db.from('vibe_publications').select('id,format').in('id',ids).eq('status','published'):{data:[],error:null}
   if(metadataError)throw metadataError
   const formats=new Map<string,string>((metadata||[]).map((x:{id:string;format:string}):[string,string]=>[x.id,x.format]))
   return reply({ok:true,section,items:rows.map((x:{publication_id?:string|null})=>({...x,format:x.publication_id?formats.get(x.publication_id)||'':''}))})
  }
  if(section==='notifications'){
   const {data,error}=await db.from('notifications')
    .select('id,title,body,type,related_id,is_read,created_at')
    .eq('user_id',owner).is('deleted_at',null).order('created_at',{ascending:false}).limit(50)
   if(error)throw error
   return reply({ok:true,section,items:data||[]})
  }
  const {data,error}=await db.from('profiles').select('preferences').eq('id',owner).maybeSingle()
  if(error||!data)throw error||new Error('profile_unavailable')
  return reply({ok:true,section,preferences:normalizePreferences(data.preferences)})
 }catch(error){return failure(error)}
}

export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return reply({ok:false,message:'Invalid request origin.'},403)
 const raw=await req.text()
 if(raw.length>8192)return reply({ok:false,message:'Request too large.'},400)
 let body:unknown
 try{body=JSON.parse(raw)}catch{return reply({ok:false,message:'Invalid request.'},400)}
 if(!isRecord(body)||typeof body.action!=='string')return reply({ok:false,message:'Invalid request.'},400)
 try{
  const db=await identityClient(),owner=await accountId(db)
  if(body.expectedId!==owner)return reply({ok:false,message:'Account changed. Refresh to continue.'},409)
  if(body.action==='preferences'){
   const next=body.preferences
   if(!isRecord(next)||Object.keys(next).some(x=>!['theme','language','notificationsEnabled'].includes(x))||
    (next.theme!=='light'&&next.theme!=='dark')||(next.language!=='en'&&next.language!=='sw')||typeof next.notificationsEnabled!=='boolean')return reply({ok:false,message:'Invalid preferences.'},400)
   const {data:current,error:readError}=await db.from('profiles').select('preferences').eq('id',owner).maybeSingle()
   if(readError||!current)throw readError||new Error('profile_unavailable')
   const preferences={...normalizePreferences(current.preferences),...next}
   const {error}=await db.from('profiles').update({preferences,updated_at:new Date().toISOString()}).eq('id',owner)
   if(error)throw error
   return reply({ok:true,preferences})
  }
  if(body.action==='save_publication'){
   if(typeof body.publicationId!=='string'||!idPattern.test(body.publicationId)||typeof body.saved!=='boolean')return reply({ok:false,message:'Invalid publication save.'},400)
   const {data,error}=await db.rpc('toggle_publication_save',{p_publication_id:body.publicationId,p_saved:body.saved})
   if(error)throw error
   if(isRecord(data)&&data.ok===false)return reply({ok:false,message:'This publication is no longer available.'},404)
   return reply({ok:true,saved:body.saved})
  }
  if(body.action==='mark_notification_read'||body.action==='mark_notifications_read'){
   if(body.action==='mark_notification_read'&&(typeof body.notificationId!=='string'||!idPattern.test(body.notificationId)))return reply({ok:false,message:'Invalid notification.'},400)
   let query=db.from('notifications').update({is_read:true})
    .eq('user_id',owner).eq('is_read',false).is('deleted_at',null)
   if(body.action==='mark_notification_read')query=query.eq('id',body.notificationId)
   const {error}=await query
   if(error)throw error
   return reply({ok:true})
  }
  return reply({ok:false,message:'Unknown Personal Workspace action.'},400)
 }catch(error){return failure(error)}
}
