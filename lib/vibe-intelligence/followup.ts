import type { Profile } from './engine'
import { learningPlan } from './closedLoop'
export type FollowupCandidate = { id:string; title:string; skill:string; level:1|2|3 }
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SKILL=/^[a-zA-Z0-9_-]{1,100}$/
export function parseFollowup(value:unknown):FollowupCandidate|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null
 const v=value as Record<string,unknown>
 if(typeof v.id!=='string'||!UUID.test(v.id)||typeof v.title!=='string'||!v.title.trim()||v.title.length>240||typeof v.skill!=='string'||!SKILL.test(v.skill)||(v.level!==1&&v.level!==2&&v.level!==3))return null
 return {id:v.id,title:v.title,skill:v.skill,level:v.level}
}
// Only rank already authorized, exact-version, editorially mapped candidates.
// No recommendations from interest, attendance, raw search or insufficient evidence.
export function followupResources(profile:Profile,raw:unknown,now=Date.now()):FollowupCandidate[]{
 if(!profile.enabled||!Array.isArray(raw)||raw.length>120)return []
 const plans=new Map<string,ReturnType<typeof learningPlan>>()
 const seen=new Set<string>()
 const ranked=raw.flatMap((item,index)=>{
  const c=parseFollowup(item);if(!c||seen.has(c.id))return [];seen.add(c.id)
  let plan=plans.get(c.skill);if(!plan){plan=learningPlan(c.skill,profile.evidence??[],profile.decisions??[],now);plans.set(c.skill,plan)}
  if(plan.next==='check')return []
  const desired=plan.next==='review'?1:plan.next==='practice'?2:3
  // Do not substitute more difficult material for a missing remedial resource.
  if(c.level!==desired)return []
  return [{c,index,priority:plan.next==='review'?3:plan.next==='practice'?2:1,confidence:plan.confidence}]
 }).sort((a,b)=>b.priority-a.priority||b.confidence-a.confidence||a.index-b.index)
 const picked:FollowupCandidate[]=[];const skills=new Set<string>()
 for(const x of ranked){if(skills.has(x.c.skill))continue;skills.add(x.c.skill);picked.push(x.c);if(picked.length===4)break}
 return picked
}
