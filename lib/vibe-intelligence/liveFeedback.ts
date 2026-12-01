import type { ActivitySignal, ParticipantSignal, TeachingCue } from './adaptive'
import { timelyTeachingCue } from './closedLoop'
export type ChoiceOutcome = 'no-activity'|'no-response'|'submitted'|'correct'|'incorrect'
export type ScoredActivity = ActivitySignal & {id:string;body:string}
export type ScoreChoice = (activity:ScoredActivity, answer:string|null)=>ChoiceOutcome
/** Uses the existing classroom scorer, never guesses meaning of free-text answers.
 * Operates only on the host's authorized, fresh room projection. No transmission. */
export function liveFeedback(participants:readonly ParticipantSignal[],activity:ScoredActivity|null,online:boolean,visibleForMs:number,score:ScoreChoice):TeachingCue|null {
 const cue=timelyTeachingCue(participants,activity,online,visibleForMs)
 if(cue?.kind==='check-in')return cue
 if(!online||!activity||activity.kind!=='quiz'||!activity.revealed)return cue
 const recent=[...new Map(participants.filter(p=>p.connection==='recent').map(p=>[p.studentId,p])).values()]
 if(recent.length<5)return null
 const outcomes=recent.map(p=>score(activity,p.answer)).filter(x=>x==='correct'||x==='incorrect')
 if(outcomes.length<5||outcomes.length/recent.length<0.6)return null
 const correct=outcomes.filter(x=>x==='correct').length/outcomes.length
 if(correct<0.5)return {kind:'revisit',text:'Consider another worked example before moving on.'}
 if(correct<0.8)return {kind:'check-in',text:'Consider a short follow-up question or guided practice.'}
 return {kind:'continue',text:'Most scored responses were correct. Continue when you are ready.'}
}
