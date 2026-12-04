import { rankMiniLessons, type RankedMini } from '../minis/recommendation.ts'
export type DiscoveryCandidate = RankedMini & {title:string;creator_label:string}
export type DiscoveryContext={enabled:boolean;interests:string[];searchHistory:string[];dismissed:string[]}
export function rankV3Discovery(items:readonly DiscoveryCandidate[],context:DiscoveryContext,now=new Date()){
 const interests=new Set(context.enabled?context.interests.map(t=>t.toLowerCase()):[])
 const dismissed=new Set(context.enabled?context.dismissed:[])
 const ranked=rankMiniLessons(items.filter(i=>!dismissed.has(i.id)).map(i=>({...i,subject:i.subject.toLowerCase(),originalSubject:i.subject})),{interests},now)
 const diverse:typeof ranked=[],deferred:typeof ranked=[]
 const subjects=new Map<string,number>(),creators=new Map<string,number>()
 for(const item of ranked){
  if((subjects.get(item.subject)??0)<3&&(creators.get(item.creator_id)??0)<2){
   diverse.push(item)
   subjects.set(item.subject,(subjects.get(item.subject)??0)+1)
   creators.set(item.creator_id,(creators.get(item.creator_id)??0)+1)
  }else deferred.push(item)
 }
 return [...diverse,...deferred].slice(0,30).map(({originalSubject,...item})=>({
  ...item,subject:originalSubject,
  reason:interests.has(item.subject)?'Matches your learning interests':'Educational quality and creator diversity'
 }))
}
