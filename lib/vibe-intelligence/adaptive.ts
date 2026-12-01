/** Pure decision layer. No network calls, identity inference or classroom mutations. */
export type Evidence = { id: string; skill: string; correct: boolean; difficulty: 1|2|3; observedAt: number }
export type LearningState = { skill: string; estimate: number; confidence: number; count: number; next: 'check'|'review'|'practice'|'extend' }
const DAY=86400000
export function assessSkill(skill:string, evidence:readonly Evidence[], now=Date.now()): LearningState {
 const unique=new Map<string,Evidence>()
 for(const e of evidence) if(e.skill===skill&&e.id&&typeof e.correct==='boolean'&&[1,2,3].includes(e.difficulty)&&Number.isFinite(e.observedAt)&&e.observedAt<=now&&now-e.observedAt<=90*DAY&&!unique.has(e.id))unique.set(e.id,e)
 let positive=1,negative=1,weight=0
 for(const e of unique.values()){
  const recency=2**(-(now-e.observedAt)/(30*DAY)); const w=recency*(e.correct?[0,0.75,1,1.25][e.difficulty]:[0,1.25,1,0.75][e.difficulty]);
  if(e.correct)positive+=w;else negative+=w;weight+=w
 }
 const estimate=positive/(positive+negative),confidence=weight/(weight+5),count=unique.size
 return {skill,estimate,confidence,count,next:count<3||confidence<0.35?'check':estimate<0.5?'review':estimate<0.8?'practice':'extend'}
}
export type ParticipantSignal={studentId:string;needsHelp:boolean;answer:string|null;connection?:'recent'|'interrupted'|'unknown'|'ended'}
export type ActivitySignal={kind:string;revealed:boolean;answerKey:string|null}
export type TeachingCue={kind:'check-in'|'wait'|'revisit'|'continue';text:string}
/** Only a private, advisory cue. No grading of open-text answers. */
export function teachingCue(participants:readonly ParticipantSignal[],activity:ActivitySignal|null,online:boolean):TeachingCue|null{
 if(!online)return null
 const recent=[...new Map(participants.filter(p=>p.connection==='recent').map(p=>[p.studentId,p])).values()]
 if(recent.length<3)return null
 const help=recent.filter(p=>p.needsHelp).length
 if(help>=2&&help/recent.length>=0.25)return {kind:'check-in',text:'Pause for questions or offer another example.'}
 if(!activity||!['quiz','exercise','poll'].includes(activity.kind))return null
 const responses=recent.filter(p=>typeof p.answer==='string'&&p.answer.trim().length>0).length
 if(activity.revealed)return null
 if(responses/recent.length<0.5)return {kind:'wait',text:'Give participants a little more time to respond.'}
 return null // Participation is not mastery; do not guess correctness.
}
export type Resource={id:string;skills:readonly string[];level:1|2|3}
export function orderResources<T extends Resource>(resources:readonly T[],state:LearningState):T[]{
 if(state.next==='check')return [...resources]
 const level=state.next==='review'?1:state.next==='practice'?2:3
 return resources.map((r,i)=>({r,i,score:r.skills.includes(state.skill)?10-Math.abs(r.level-level):0})).sort((a,b)=>b.score-a.score||a.i-b.i).map(x=>x.r)
}
export type Tool='slides'|'whiteboard'|'discussion'|'mixed'
export function preferredTool<T extends Tool>(tools:readonly T[],preference:Tool,mode:'structured'|'open'):T[]{
 if(mode==='open'||preference==='mixed')return [...tools]
 return [...tools].sort((a,b)=>Number(b===preference)-Number(a===preference))
}
