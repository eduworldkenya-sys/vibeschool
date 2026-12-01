import 'server-only'
import {identityClient} from '@/lib/identity/server'
import {publicClient,minisPublicEnabled,readPublicMini} from '@/lib/minis/public-server'
import {readV3Account} from '@/app/onlineteacherv3/account'
import {emptyPublication,emptyChapter,calcReadingTime,calcWordCount} from '@/lib/publishTypes'
import {publicationDraftToInsert,chapterDraftToInsert} from '@/lib/publicationDraftCodec'
import {KINDS,isId,publicationKind,publicationMarker,publicPublication,readerPath,searchText,draftInput,type ProKind} from './contract.mjs'

type DB=Awaited<ReturnType<typeof identityClient>>
const columns='id,author_id,format,title,description,tags,status,pricing,cbc_aligned,cbc_grade,cbc_subject,published_at,updated_at,chapter_count'
const miniColumns='id,creator_id,creator_label,title,body,tags,status,cover_path,published_at,updated_at'
const markers=Object.keys(KINDS).map(k=>publicationMarker(k as ProKind))
export class PublishingError extends Error{constructor(public status:number,message:string){super(message)}}
const unavailable=()=>new PublishingError(404,'Publication unavailable.')
const failed=()=>new PublishingError(503,'Publishing temporarily unavailable. Please retry.')
function id(value:unknown){if(!isId(value))throw new PublishingError(400,'Invalid publication ID.');return value}
function textSearch(value:unknown){try{return searchText(value)}catch{throw new PublishingError(400,'Invalid search.')}}
function queryScope(db:DB){return db.from('vibe_publications').select(columns).in('format',['ebook','vibepress']).overlaps('tags',markers).eq('cbc_aligned',false).eq('pricing->>type','free')}
export async function ownedProPublication(db:DB,owner:string,publicationId:string){
 const {data,error}=await queryScope(db).eq('id',id(publicationId)).eq('author_id',owner).maybeSingle()
 if(error)throw failed()
 const kind=publicationKind(data)
 if(!data||!kind)throw unavailable()
 return {...data,kind}
}
function projectPublication(row:any){
 const kind=publicationKind(row)
 if(!kind)return null
 return {id:row.id,kind,title:row.title||'Untitled draft',description:row.description||'',status:row.status,publishedAt:row.published_at,updatedAt:row.updated_at,chapters:row.chapter_count,
  readHref:row.status==='published'?readerPath(kind,row.id):null,editHref:['draft','unpublished'].includes(row.status)?'/onlineteacherv3/publishing/edit/'+row.id:null}
}
function projectMini(row:any,own=false){
 if(!row||!isId(row.id)||(!own&&row.status!=='approved'))return null
 return {id:row.id,kind:'mini',title:row.title,description:row.body,creator:row.creator_label,status:row.status,publishedAt:row.published_at,updatedAt:row.updated_at,coverHref:row.status==='approved'&&row.cover_path?readerPath('mini',row.id)+'/cover':null,readHref:row.status==='approved'?readerPath('mini',row.id):null}
}
async function ownerFor(db:DB,expected?:unknown){
 const account=await readV3Account(db)
 if(!account)throw new PublishingError(401,'Sign in with Google to continue.')
 if(expected!==undefined&&account.id!==expected)throw new PublishingError(403,'Account changed.')
 return account
}
export async function readPublishing(db:DB,params:URLSearchParams){
 const action=params.get('action')??'discover'
 const limit=24
 const offset=Number(params.get('offset')??'0')
 if(!Number.isInteger(offset)||offset<0||offset>2400)throw new PublishingError(400,'Invalid page.')
 const q=textSearch(params.get('q')??'')
 const raw=params.get('kind')??'all'
 if(raw!=='all'&&raw!=='mini'&&!Object.hasOwn(KINDS,raw))throw new PublishingError(400,'Unknown publication type.')
 if(action==='discover'){
  const result:unknown[]=[]
  const publicDb=publicClient()
  if(!publicDb)throw failed()
  // RLS is the authority; even an authenticated author sees only published rows here.
  if(raw!=='mini'){
   let query=queryScope(publicDb as DB).eq('status','published')
   if(raw!=='all')query=query.contains('tags',[publicationMarker(raw as ProKind)])
   if(q)query=query.ilike('title','%'+q+'%')
   const {data,error}=await query.order('published_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+limit-1)
   if(error)throw failed()
   result.push(...(data??[]).filter(publicPublication).map(projectPublication).filter(Boolean))
  }
  if((raw==='all'||raw==='mini')&&minisPublicEnabled()){
   let query=publicDb.from('mini_lessons').select(miniColumns).eq('status','approved')
   if(q)query=query.ilike('title','%'+q+'%')
   const {data,error}=await query.order('published_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+limit-1)
   if(error)throw failed()
   result.push(...(data??[]).map(row=>projectMini(row)).filter(Boolean))
  }
  return {items:result,nextOffset:result.length>=limit?offset+limit:null}
 }
 const account=await ownerFor(db)
 if(action==='mine'){
  const [publications,minis]=await Promise.all([
   queryScope(db).eq('author_id',account.id).order('updated_at',{ascending:false}).range(offset,offset+limit-1),
   db.from('mini_lessons').select(miniColumns).eq('creator_id',account.id).order('updated_at',{ascending:false}).range(offset,offset+limit-1)
  ])
  if(publications.error||minis.error)throw failed()
  return {items:[...(publications.data??[]).map(projectPublication).filter(Boolean),...(minis.data??[]).map(row=>projectMini(row,true)).filter(Boolean)]}
 }
 if(action==='saved'){
  const [p,m]=await Promise.all([
   db.from('vibe_workspace_items').select('publication_id').eq('viewer_id',account.id).eq('item_type','publication_save').order('updated_at',{ascending:false}).range(offset,offset+limit-1),
   db.from('mini_interactions').select('mini_id').eq('user_id',account.id).eq('kind','save').order('created_at',{ascending:false}).range(offset,offset+limit-1)
  ])
  if(p.error||m.error)throw failed()
  const pi=(p.data??[]).map(x=>x.publication_id).filter(isId),mi=(m.data??[]).map(x=>x.mini_id).filter(isId)
  const publicDb=publicClient()
  if(!publicDb)throw failed()
  const [publications,minis]=await Promise.all([
   pi.length?queryScope(publicDb as DB).in('id',pi).eq('status','published'):Promise.resolve({data:[],error:null}),
   mi.length&&minisPublicEnabled()?publicDb.from('mini_lessons').select(miniColumns).in('id',mi).eq('status','approved'):Promise.resolve({data:[],error:null})
  ])
  if(publications.error||minis.error)throw failed()
  return {items:[...(publications.data??[]).filter(publicPublication).map(projectPublication).filter(Boolean),...(minis.data??[]).map(row=>projectMini(row)).filter(Boolean)]}
 }
 throw new PublishingError(400,'Unsupported publishing action.')
}
export async function writePublishing(db:DB,value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new PublishingError(400,'Invalid request.')
 const body=value as Record<string,unknown>
 if(!isId(body.expectedId))throw new PublishingError(403,'Account changed.')
 const owner=await ownerFor(db,body.expectedId)
 if(body.action==='create'){
  let draft:ReturnType<typeof draftInput>
  try{draft=draftInput(body)}catch(e){throw new PublishingError(400,e instanceof Error?e.message:'Invalid draft.')}
  const {data:existing,error:lookupError}=await queryScope(db).eq('id',draft.id).eq('author_id',owner.id).maybeSingle()
  if(lookupError)throw failed()
  if(existing){
   if(publicationKind(existing)!==draft.kind||existing.status!=='draft')throw new PublishingError(409,'Draft ID already in use.')
  }else{
   const publication={...emptyPublication(owner.id,KINDS[draft.kind]),id:draft.id,title:draft.title,description:draft.description,tags:[publicationMarker(draft.kind)],genre:'non_fiction' as const,chapter_count:0}
   const {error}=await db.from('vibe_publications').insert(publicationDraftToInsert(publication))
   if(error)throw failed()
  }
  // The canonical editor creates the first chapter. A video needs its initial
  // validated provider URL before opening the same editor; retry does not add another.
  if(draft.video){
   const {data,error}=await db.from('vibe_chapters').select('id').eq('publication_id',draft.id).eq('number',1).maybeSingle()
   if(error)throw failed()
   if(!data){
    const chapter=emptyChapter(draft.id,1)
    chapter.title=draft.title
    chapter.blocks=[{id:crypto.randomUUID(),type:'video',content:draft.video}]
    chapter.word_count=calcWordCount(chapter.blocks);chapter.reading_time_min=calcReadingTime(chapter.blocks)
    const {error:insertError}=await db.from('vibe_chapters').insert(chapterDraftToInsert(chapter))
    if(insertError)throw failed()
   }
  }
  return {id:draft.id,editHref:'/onlineteacherv3/publishing/edit/'+draft.id}
 }
 if(body.action==='revision'){
  const row=await ownedProPublication(db,owner.id,id(body.id))
  if(row.format!=='vibepress'||row.status!=='published')throw new PublishingError(409,'Only published VibePress items support governed revisions.')
  const {data,error}=await db.rpc('vibepress_create_revision',{p_publication_id:row.id})
  if(error||!isId(data))throw failed()
  await ownedProPublication(db,owner.id,data)
  return {id:data,editHref:'/onlineteacherv3/publishing/edit/'+data}
 }
 if(body.action==='unpublish'){
  const row=await ownedProPublication(db,owner.id,id(body.id))
  if(row.status!=='published')throw new PublishingError(409,'Publication is not live.')
  const {data,error}=await db.rpc('unpublish_publication',{p_publication_id:row.id})
  if(error||!Array.isArray(data)||data.length!==1)throw failed()
  return {id:row.id,status:'draft'}
 }
 if(body.action==='save'){
  const publicationId=id(body.id)
  if(typeof body.saved!=='boolean')throw new PublishingError(400,'Invalid saved state.')
  if(body.kind==='mini'){
   if(!await readPublicMini(publicationId))throw unavailable()
   const result=body.saved?await db.from('mini_interactions').insert({user_id:owner.id,mini_id:publicationId,kind:'save'}):await db.from('mini_interactions').delete().eq('user_id',owner.id).eq('mini_id',publicationId).eq('kind','save')
   if(result.error&&!(body.saved&&result.error.code==='23505'))throw failed()
   return {saved:body.saved}
  }
  const {data:row,error}=await queryScope(db).eq('id',publicationId).eq('status','published').maybeSingle()
  if(error)throw failed();if(!publicPublication(row)||publicationKind(row)!==body.kind)throw unavailable()
  // Desired-state overload of the canonical save lifecycle; retries cannot toggle twice.
  const result=await db.rpc('toggle_publication_save',{p_publication_id:publicationId,p_saved:body.saved})
  if(result.error||result.data?.ok!==true||typeof result.data.saved!=='boolean')throw failed()
  return {saved:result.data.saved}
 }
 throw new PublishingError(400,'Unsupported publishing action.')
}
