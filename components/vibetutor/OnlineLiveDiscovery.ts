// A marketplace projection of the canonical VibeClass list response.
export type OnlineLiveRoom={id:string;title:string;teacherName:string|null;waitingStatus:'pending'|'admitted'|'denied'|null}
const roomId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function onlineLiveRooms(value:unknown):OnlineLiveRoom[]{
 if(!Array.isArray(value))throw new Error('Invalid VibeClass listing response')
 const rooms:OnlineLiveRoom[]=[]
 const seen=new Set<string>()
 for(const row of value){
  if(!row||typeof row!=='object'||row.mode!=='open'||row.status!=='active'||row.canJoin!==true||row.own!==false)continue
  if(typeof row.id!=='string'||!roomId.test(row.id)||seen.has(row.id)||typeof row.title!=='string'||!row.title.trim())continue
  seen.add(row.id)
  const waitingStatus=row.waitingStatus==='pending'||row.waitingStatus==='admitted'||row.waitingStatus==='denied'?row.waitingStatus:null
  rooms.push({id:row.id,title:row.title,teacherName:typeof row.teacherName==='string'&&row.teacherName.trim()?row.teacherName:null,waitingStatus})
 }
 return rooms
}
export function onlineLiveRoomHref(id:string):string{
 if(!roomId.test(id))throw new Error('Invalid VibeClass room ID')
 return '/onlineteacherv3/join?room='+encodeURIComponent(id)
}

export function matchesOnlineLiveRoom(room:OnlineLiveRoom,query:string):boolean{
 const searchable=[room.title,room.teacherName??''].join(' ').toLowerCase()
 return query.trim().toLowerCase().split(/\s+/).every(word=>searchable.includes(word))
}
