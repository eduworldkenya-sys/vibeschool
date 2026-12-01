// V3 projection over the existing publication engine; never a new content store.
export const KINDS=Object.freeze({ebook:'ebook',guide:'vibepress',article:'vibepress',video:'vibepress'})
export const isId=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
export function publicationMarker(kind){if(!Object.hasOwn(KINDS,kind))throw Error('Unsupported publication type.');return 'vibepro_'+kind}
export function publicationKind(row){
 if(!row||row.cbc_aligned===true||String(row.cbc_grade??'').trim()||String(row.cbc_subject??'').trim()||row.pricing?.type!=='free'||!Array.isArray(row.tags))return null
 const kinds=Object.keys(KINDS).filter(k=>row.tags.includes(publicationMarker(k)))
 return kinds.length===1&&row.format===KINDS[kinds[0]]?kinds[0]:null
}
export function publicPublication(row){return !!publicationKind(row)&&row.status==='published'}
export function readerPath(kind,id){if(!isId(id)||!(kind==='mini'||Object.hasOwn(KINDS,kind)))throw Error('Publication unavailable.');return (kind==='mini'?'/mini/':'/global/read/publication/')+id}
export function searchText(value){if(typeof value!=='string'||value.length>120)throw Error('Invalid search.');return value.normalize('NFKC').replace(/[^\p{L}\p{N}\s-]/gu,' ').trim().replace(/\s+/g,' ').slice(0,80)}
export function youtubeVideoId(value){
 if(typeof value!=='string'||value.length>2048)return null
 try{
  const u=new URL(value.trim()),host=u.hostname.toLowerCase()
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null
  const parts=u.pathname.split('/').filter(Boolean)
  let id=null
  if(host==='youtu.be'&&parts.length===1)id=parts[0]
  else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(host)){
   if(u.pathname==='/watch'&&u.searchParams.getAll('v').length===1)id=u.searchParams.get('v')
   else if(parts.length===2&&['shorts','live','embed'].includes(parts[0]))id=parts[1]
  }else if(host==='www.youtube-nocookie.com'&&parts.length===2&&parts[0]==='embed')id=parts[1]
  return typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id)?id:null
 }catch{return null}
}
export function youtubeWatchUrl(value){const id=youtubeVideoId(value);return id?'https://www.youtube.com/watch?v='+id:null}
export function youtubeEmbedUrl(value){const id=youtubeVideoId(value);return id?'https://www.youtube-nocookie.com/embed/'+id:null}
export function draftInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||!isId(body.id)||!Object.hasOwn(KINDS,body.kind))throw Error('Invalid draft request.')
 if(typeof body.title!=='string'||body.title.trim().length<1||body.title.trim().length>120)throw Error('Enter a title of up to 120 characters.')
 const description=body.description??''
 if(typeof description!=='string'||description.length>1000)throw Error('Description is too long.')
 const video=body.kind==='video'?youtubeWatchUrl(body.video):null
 if(body.kind==='video'&&!video)throw Error('Enter a valid public YouTube video URL.')
 return {id:body.id,kind:body.kind,title:body.title.trim(),description:description.trim(),video}
}
