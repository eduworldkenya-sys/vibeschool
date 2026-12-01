import { assessSkill, type Evidence, type LearningState, type Resource, type Tool, type TeachingCue, type ParticipantSignal, type ActivitySignal, teachingCue } from './adaptive'
const DAY=86400000
export type LearningAction='review'|'practice'|'extend'
export type Decision={id:string;skill:string;action:LearningAction;at:number}
export type Evaluation={state:'insufficient'|'improved'|'stable'|'declined';delta:number|null;before:number;after:number}
export type ToolObservation={tool:Exclude<Tool,'mixed'>;count:number;at:number}
// Compare independent, recent, same-difficulty evidence. A measured change is not causal proof.
export function evaluateAdaptation(decision:Decision,evidence:readonly Evidence[],now=Date.now()):Evaluation{
 const empty={state:'insufficient' as const,delta:null,before:0,after:0}
 if(!decision.id||!decision.skill||!Number.isFinite(decision.at)||decision.at>now||decision.at<now-90*DAY)return empty
 const unique=new Map<string,Evidence>()
 for(const e of evidence)if(e.skill===decision.skill&&e.id&&typeof e.correct==='boolean'&&[1,2,3].includes(e.difficulty)&&Number.isFinite(e.observedAt)&&e.observedAt>=decision.at-14*DAY&&e.observedAt<=Math.min(now,decision.at+14*DAY)&&!unique.has(e.id))unique.set(e.id,e)
 let before=0,after=0,weightedDelta=0,pairs=0
 for(const level of [1,2,3]){
  const same=[...unique.values()].filter(e=>e.difficulty===level)
  const pre=same.filter(e=>e.observedAt<decision.at),post=same.filter(e=>e.observedAt>decision.at)
  if(pre.length<3||post.length<3)continue
  const n=Math.min(pre.length,post.length)
  const rate=(rows:Evidence[])=>rows.filter(e=>e.correct).length/rows.length
  before+=pre.length;after+=post.length;pairs+=n;weightedDelta+=n*(rate(post)-rate(pre))
 }
 if(pairs<3)return {...empty,before,after}
 const delta=weightedDelta/pairs
 return {state:delta>=.15?'improved':delta<=-.15?'declined':'stable',delta,before,after}
}
// Negative follow-up evidence never accelerates progression. No action without confidence.
export function learningPlan(skill:string,evidence:readonly Evidence[],decisions:readonly Decision[],now=Date.now()):LearningState & {evaluation:Evaluation|null}{
 const state=assessSkill(skill,evidence,now)
 const latest=decisions.filter(d=>d.skill===skill&&d.at<=now&&d.at>=now-90*DAY).sort((a,b)=>b.at-a.at)[0]
 const evaluation=latest?evaluateAdaptation(latest,evidence,now):null
 const next=state.next==='extend'&&evaluation?.state==='declined'?'practice':state.next
 return {...state,next,evaluation}
}
export function rankLearningResources<T extends Resource>(resources:readonly T[],plan:LearningState):T[]{
 if(plan.next==='check')return [...resources]
 const desired=plan.next==='review'?1:plan.next==='practice'?2:3
 return resources.map((r,i)=>({r,i,score:r.skills.includes(plan.skill)?5-Math.abs(r.level-desired):0})).sort((a,b)=>b.score-a.score||a.i-b.i).map(x=>x.r)
}
// Explicit preference wins. Otherwise use repeated, recent deliberate tool choices.
export function learnedTool(explicit:Tool,usage:readonly ToolObservation[],now=Date.now()):Tool{
 if(explicit!=='mixed')return explicit
 const scores=new Map<Tool,number>()
 for(const row of usage){if(!['slides','whiteboard','discussion'].includes(row.tool)||!Number.isInteger(row.count)||row.count<3||row.count>100||!Number.isFinite(row.at)||row.at>now||row.at<now-30*DAY)continue
  scores.set(row.tool,Math.min(100,row.count)*2**(-(now-row.at)/(14*DAY)))
 }
 const best=[...scores].sort((a,b)=>b[1]-a[1])
 return best[0]&&best[0][1]>=2&&(!best[1]||best[0][1]>=1.25*best[1][1])?best[0][0]:'mixed'
}
// Quiet host advice; do not infer mastery from attendance or ungraded free text.
export function timelyTeachingCue(participants:readonly ParticipantSignal[],activity:ActivitySignal|null,online:boolean,visibleForMs:number):TeachingCue|null{
 const cue=teachingCue(participants,activity,online)
 if(cue?.kind==='wait'&&(!Number.isFinite(visibleForMs)||visibleForMs<20000))return null
 return cue
}
