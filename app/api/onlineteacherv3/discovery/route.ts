import {NextRequest,NextResponse} from 'next/server'
import {identityClient} from '@/lib/identity/server'
import {publicClient,minisPublicEnabled} from '@/lib/minis/public-server'
import {KINDS,isId,publicationKind,publicationMarker,publicPublication,readerPath,searchText,type ProKind} from '@/lib/pro-publishing/contract.mjs'
import {matchesOnlineLiveRoom,onlineLiveRoomHref,onlineLiveRooms} from '@/components/vibetutor/OnlineLiveDiscovery'

export const dynamic='force-dynamic'
const limit=24
const maxOffset=2400
const publicationColumns='id,author_id,format,title,description,tags,status,pricing,cbc_aligned,cbc_grade,cbc_subject,published_at,updated_at,chapter_count'
const miniColumns='id,creator_id,creator_label,title,body,tags,status,cover_path,published_at,updated_at'
const markers=Object.keys(KINDS).map(k=>publicationMarker(k as ProKind))
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type DiscoveryItem={id:string;kind:ProKind|'mini';title:string;description:string;publishedAt:string|null;readHref:string;creator?:string}

function reply(body:object,status=200){
 return NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie'}})
}
function fail(status:number,message:string){return reply({ok:false,message},status)}
function offsetValue(value:string|null){
 if(value===null)return 0
 const offset=Number(value)
 if(!Number.isInteger(offset)||offset<0||offset>maxOffset)throw new Error('invalid_offset')
 return offset
}
function queryValue(value:string|null){
 try{return searchText(value??'')}catch{throw new Error('invalid_query')}
}
function publicationItem(row:any):DiscoveryItem|null{
 if(!publicPublication(row)||!isId(row.id)||typeof row.title!=='string'||!row.title.trim())return null
 const kind=publicationKind(row)
 if(!kind)return null
 return {id:row.id,kind,title:row.title,description:typeof row.description==='string'?row.description:'',publishedAt:typeof row.published_at==='string'?row.published_at:null,readHref:readerPath(kind,row.id)}
}
function miniItem(row:any):DiscoveryItem|null{
 if(!row||row.status!=='approved'||!isId(row.id)||typeof row.title!=='string'||!row.title.trim())return null
 return {id:row.id,kind:'mini',title:row.title,description:typeof row.body==='string'?row.body:'',creator:typeof row.creator_label==='string'?row.creator_label:'',publishedAt:typeof row.published_at==='string'?row.published_at:null,readHref:readerPath('mini',row.id)}
}
function publishedOrder(a:DiscoveryItem,b:DiscoveryItem){
 const at=Date.parse(a.publishedAt||'')||0,bt=Date.parse(b.publishedAt||'')||0
 return bt-at||String(b.id).localeCompare(String(a.id))
}
async function readFollowedIds(db:any,profileId:string){
 const ids:string[]=[]
 for(let start=0;start<=5000;start+=1000){
  const {data,error}=await db.from('global_profile_follows').select('followed_id')
   .eq('follower_id',profileId).order('created_at',{ascending:false}).range(start,start+999)
  if(error)throw new Error('following_unavailable')
  const rows=Array.isArray(data)?data:[]
  for(const row of rows)if(typeof row?.followed_id==='string'&&uuid.test(row.followed_id))ids.push(row.followed_id)
  if(rows.length<1000)return [...new Set(ids)]
 }
 throw new Error('following_limit')
}
async function liveItems(db:any,q:string){
 const {data,error}=await db.rpc('vibe_live_command',{
  p_action:'list',p_class_id:null,p_session_id:null,p_version:null,p_payload:{host:false}
 })
 if(error)throw new Error('live_unavailable')
 return onlineLiveRooms(data).filter(room=>matchesOnlineLiveRoom(room,q)).map(room=>({...room,href:onlineLiveRoomHref(room.id)}))
}
async function followingItems(db:any,profileId:string,offset:number,q:string){
 const followed=await readFollowedIds(db,profileId)
 if(!followed.length)return {items:[],nextOffset:null}
 const publicDb=publicClient()
 if(!publicDb)throw new Error('publication_unavailable')
 const take=offset+limit+1
 let publicationQuery=publicDb.from('vibe_publications').select(publicationColumns)
  .in('author_id',followed).in('format',['ebook','vibepress']).overlaps('tags',markers)
  .eq('status','published').eq('cbc_aligned',false).eq('pricing->>type','free')
 if(q)publicationQuery=publicationQuery.ilike('title','%'+q+'%')
 const {data:publicationRows,error:publicationError}=await publicationQuery
  .order('published_at',{ascending:false}).order('id',{ascending:false}).range(0,take-1)
 if(publicationError)throw new Error('publication_unavailable')
 const items:DiscoveryItem[]=(publicationRows??[]).map(publicationItem).filter((item):item is DiscoveryItem=>item!==null)
 if(minisPublicEnabled()){
  let miniQuery=publicDb.from('mini_lessons').select(miniColumns)
   .in('creator_id',followed).eq('status','approved')
  if(q)miniQuery=miniQuery.ilike('title','%'+q+'%')
  const {data:miniRows,error:miniError}=await miniQuery
   .order('published_at',{ascending:false}).order('id',{ascending:false}).range(0,take-1)
  if(miniError)throw new Error('publication_unavailable')
  items.push(...(miniRows??[]).map(miniItem).filter((item):item is DiscoveryItem=>item!==null))
 }
 items.sort(publishedOrder)
 const page=items.slice(offset,offset+limit)
 return {items:page,nextOffset:items.length>offset+limit?offset+limit:null}
}

export async function GET(req:NextRequest){
 const view=req.nextUrl.searchParams.get('view')
 if(view!=='live'&&view!=='following')return fail(400,'Unsupported discovery view.')
 try{
  const db=await identityClient()
  const {data:{user},error:authError}=await db.auth.getUser()
  if(authError&&authError.name!=='AuthSessionMissingError')throw new Error('identity_unavailable')
  if(!user)return fail(401,'Sign in to view this discovery feed.')
  const q=queryValue(req.nextUrl.searchParams.get('q'))
  if(view==='live')return reply({ok:true,items:await liveItems(db,q)})
  const offset=offsetValue(req.nextUrl.searchParams.get('offset'))
  return reply({ok:true,...await followingItems(db,user.id,offset,q)})
 }catch(error){
  if(error instanceof Error&&error.message==='invalid_offset')return fail(400,'Invalid page.')
  if(error instanceof Error&&error.message==='invalid_query')return fail(400,'Invalid search.')
  return fail(503,view==='live'?'Live sessions are temporarily unavailable.':'Following is temporarily unavailable.')
 }
}
