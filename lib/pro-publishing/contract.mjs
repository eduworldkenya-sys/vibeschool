// V3 projection over the existing publication engine; never a new content store.
/** @typedef {'ebook'|'guide'|'article'|'video'} ProKind */
/** @type {Readonly<Record<ProKind,'ebook'|'vibepress'>>} */
export const KINDS=Object.freeze({ebook:'ebook',guide:'vibepress',article:'vibepress',video:'vibepress'})
/** @param {unknown} value @returns {value is string} */
export const isId=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
/** @param {ProKind} kind @returns {string} */
export function publicationMarker(kind){if(!Object.hasOwn(KINDS,kind))throw Error('Unsupported publication type.');return 'vibepro_'+kind}
/** @param {any} row @returns {ProKind|null} */
export function publicationKind(row){
 if(!row||row.cbc_aligned===true||String(row.cbc_grade??'').trim()||String(row.cbc_subject??'').trim()||row.pricing?.type!=='free'||!Array.isArray(row.tags))return null
 const kinds=Object.keys(KINDS).filter(k=>row.tags.includes(publicationMarker(k)))
 return kinds.length===1&&row.format===KINDS[kinds[0]]?kinds[0]:null
}
/** @param {any} row @returns {boolean} */
export function publicPublication(row){return !!publicationKind(row)&&row.status==='published'}
/** @param {ProKind|'mini'} kind @param {string} id @returns {string} */
export function readerPath(kind,id){if(!isId(id)||!(kind==='mini'||Object.hasOwn(KINDS,kind)))throw Error('Publication unavailable.');return (kind==='mini'?'/mini/':'/global/read/publication/')+id}
/** @param {unknown} value @returns {string} */
export function searchText(value){if(typeof value!=='string'||value.length>120)throw Error('Invalid search.');return value.normalize('NFKC').replace(/[^\p{L}\p{N}\s-]/gu,' ').trim().replace(/\s+/g,' ').slice(0,80)}
/** @param {unknown} value @returns {string|null} */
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
/** @param {unknown} value @returns {string|null} */
export function youtubeWatchUrl(value){const id=youtubeVideoId(value);return id?'https://www.youtube.com/watch?v='+id:null}
/** @param {unknown} value @returns {string|null} */
export function youtubeEmbedUrl(value){const id=youtubeVideoId(value);return id?'https://www.youtube-nocookie.com/embed/'+id:null}
/** @param {any} body @returns {{id:string,kind:ProKind,title:string,description:string,video:string|null}} */
export function draftInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||!isId(body.id)||!Object.hasOwn(KINDS,body.kind))throw Error('Invalid draft request.')
 if(typeof body.title!=='string'||body.title.trim().length<1||body.title.trim().length>120)throw Error('Enter a title of up to 120 characters.')
 const description=body.description??''
 if(typeof description!=='string'||description.length>1000)throw Error('Description is too long.')
 const video=body.kind==='video'?youtubeWatchUrl(body.video):null
 if(body.kind==='video'&&!video)throw Error('Enter a valid public YouTube video URL.')
 return {id:body.id,kind:body.kind,title:body.title.trim(),description:description.trim(),video}
}
