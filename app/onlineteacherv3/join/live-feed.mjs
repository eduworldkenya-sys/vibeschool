// Independent request keys: a search can never replace the primary live feed.
export const LIVE_REFRESH_MS=15000
export function feedUrl(view='live',query='',offset=0){
 const params=new URLSearchParams({view,q:query,offset:String(offset)})
 return '/api/onlineteacherv3/discovery?'+params.toString()
}
export function liveRows(value){
 if(!value||value.ok!==true||!Array.isArray(value.items))throw Error('Invalid live response')
 const seen=new Set()
 return value.items.filter(row=>row&&typeof row.id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id)&&typeof row.title==='string'&&row.title.trim()&&!seen.has(row.id)&&seen.add(row.id)).map(row=>({id:row.id,title:row.title,teacherName:typeof row.teacherName==='string'?row.teacherName:null,waitingStatus:['pending','admitted','denied'].includes(row.waitingStatus)?row.waitingStatus:null}))
}
