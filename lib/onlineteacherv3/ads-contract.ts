export const AD_BUCKET='vibeads-creatives'
export const AD_MAX_IMAGE=3*1024*1024
export const AD_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export type AdCreative={version:1;permissionConfirmed:true;advertiser:string;body:string;phone:string;cta:string;imagePath:string}
export type AdCampaign={id:string;owner_id:string;title:string;creative:unknown;status?:string;pilot_request_id?:string|null;starts_at:string;ends_at:string;objective?:string;review_note?:string}
export function adRecord(value:unknown):Record<string,unknown>|null {
 return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null
}
function bounded(v:unknown,min:number,max:number){return typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max?v.trim():null}
export function adCreative(value:unknown,owner:string):AdCreative|null{
 let v=adRecord(value)
 if(typeof value==='string'){try{v=adRecord(JSON.parse(value))}catch{return null}}
 if(!v||v.version!==1||v.permissionConfirmed!==true||!AD_UUID.test(owner)||Object.keys(v).some(k=>!['version','permissionConfirmed','advertiser','body','phone','cta','imagePath'].includes(k)))return null
 const advertiser=bounded(v.advertiser,2,70),body=bounded(v.body,1,500),cta=bounded(v.cta,2,28),phone=bounded(v.phone,8,15),imagePath=bounded(v.imagePath,1,120)
 if(!advertiser||!body||!cta||!phone||!/^[1-9][0-9]{7,14}$/.test(phone)||!imagePath||!imagePath.startsWith(owner+'/')||!imagePath.endsWith('.jpg')||!AD_UUID.test(imagePath.slice(owner.length+1,-4)))return null
 return {version:1,permissionConfirmed:true,advertiser,body,phone,cta,imagePath}
}
export function adInput(value:unknown,owner:string,imagePath:string){
 const v=adRecord(value);if(!v||v.permission!==true)return null
 const title=bounded(v.title,3,120)
 const startsAt=typeof v.startsAt==='string'?Date.parse(v.startsAt):NaN,endsAt=typeof v.endsAt==='string'?Date.parse(v.endsAt):NaN
 if(!title||!Number.isFinite(startsAt)||!Number.isFinite(endsAt)||endsAt<=startsAt||endsAt<=Date.now()||endsAt-startsAt>90*86400000)return null
 const creative=adCreative({version:1,permissionConfirmed:true,advertiser:v.advertiser,body:v.body,phone:typeof v.phone==='string'?v.phone.replace(/[\s+()-]/g,''):v.phone,cta:v.cta,imagePath},owner)
 if(!creative)return null
 return {title,objective:'conversion',audience:{},creative:JSON.stringify(creative),startsAt:new Date(startsAt).toISOString(),endsAt:new Date(endsAt).toISOString()}
}
export function adPublic(row:AdCampaign){
 const c=adCreative(row.creative,row.owner_id)
 if(!c||!AD_UUID.test(row.id))return null
 return {id:row.id,title:row.title,advertiser:c.advertiser,body:c.body,cta:c.cta,phone:c.phone,endsAt:row.ends_at}
}
export function adRows(value:unknown):AdCampaign[]{return Array.isArray(value)?value.filter(x=>{const r=adRecord(x);return r&&typeof r.id==='string'&&typeof r.owner_id==='string'&&typeof r.title==='string'} ) as AdCampaign[]:[]}
