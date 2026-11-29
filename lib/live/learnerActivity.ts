/**
 * Client-only presentation helpers for learner activity. The authenticated
 * classroom RPC remains the sole authority for questions, responses and notes.
 */
export type LiveAnswerChoice = {letter:string; text:string; value:string}

/** Only turn explicit A. / B) / C: options into accessible radio answers.
 * Numbered explanations and ordinary lesson paragraphs remain free text.
 */
export function liveAnswerChoices(body:string):LiveAnswerChoice[]{
  if(typeof body!=='string'||body.length>4000)return []
  const matches=body.split(/\r?\n/).map(line=>line.match(/^\s*([A-Za-z])[.):]\s*(\S.{0,139})\s*$/)).filter((match):match is RegExpMatchArray=>match!==null)
  if(matches.length<2||matches.length>6)return []
  const letters=matches.map(match=>match[1].toUpperCase())
  if(letters.some((letter,index)=>letter!==String.fromCharCode(65+index)))return []
  return matches.map((match,index)=>({letter:letters[index],text:match[2].trim(),value:letters[index]+'. '+match[2].trim()}))
}

/** Move private working into the existing 8,000-character notes field.
 * No browser storage, classroom broadcast or separate resource authority.
 */
export function addWorkToPrivateNotes(notes:string,work:string):string|null{
  const working=work.trim()
  if(!working||working.length>2000)return null
  const original=notes.trim()
  const combined=(original?original+'\n\n':'')+'Working:\n'+working
  return combined.length<=8000?combined:null
}

export type LiveActivityPrompt={id:string;kind:string;body:string;answerKey:string|null;revealed:boolean}
export type LiveResponseOutcome='no-activity'|'no-response'|'submitted'|'correct'|'incorrect'
/** Passive teacher-only evidence projection. Only an exact, explicitly keyed
 * choice is mechanically comparable. Polls and free text are never guessed. */
export function liveResponseOutcome(prompt:LiveActivityPrompt|null,answer:string|null):LiveResponseOutcome{
  if(!prompt||!['quiz','exercise','poll'].includes(prompt.kind))return 'no-activity'
  if(answer===null)return 'no-response'
  if(prompt.kind==='poll'||!prompt.answerKey)return 'submitted'
  const choices=liveAnswerChoices(prompt.body).map(o=>o.value)
  const key=prompt.answerKey.split('\n\nExplanation: ')[0].trim()
  if(!choices.includes(key)||!choices.includes(answer.trim()))return 'submitted'
  return key===answer.trim()?'correct':'incorrect'
}
export const liveResponseLabel:Record<LiveResponseOutcome,string>={
  'no-activity':'No current activity','no-response':'No recorded response',
  submitted:'Submitted · unscored',correct:'Correct',incorrect:'Incorrect',
}
export type ViberActivityEvidence={promptId:string;answer:string|null;submittedAt:string|null;workbookStatus:'submitted'|'returned'|'accepted'|null}
export type ViberEvidence={studentId:string;activities:ViberActivityEvidence[];presenceIntervals?:{from:string;to:string}[]}
export function readViberEvidence(input:unknown,expectedId:string):ViberEvidence{
  if(!input||typeof input!=='object')throw Error('Viber history unavailable')
  const value=input as Partial<ViberEvidence>
  if(value.studentId!==expectedId||!Array.isArray(value.activities)||value.activities.length>100)throw Error('Invalid Viber history')
  const ids=new Set<string>()
  for(const item of value.activities){
    if(!item||typeof item.promptId!=='string'||ids.has(item.promptId)||
      !(item.answer===null||(typeof item.answer==='string'&&item.answer.length<=2000))||
      !(item.submittedAt===null||(typeof item.submittedAt==='string'&&Number.isFinite(Date.parse(item.submittedAt))))||
      !(item.workbookStatus===null||['submitted','returned','accepted'].includes(item.workbookStatus))||
      (item.answer===null&&item.workbookStatus===null)||
      (item.answer===null)!==(item.submittedAt===null))throw Error('Invalid Viber activity evidence')
    ids.add(item.promptId)
  }
  const intervals=value.presenceIntervals
  if(intervals!==undefined&&(!Array.isArray(intervals)||intervals.some((i,index)=>!i||typeof i.from!=='string'||typeof i.to!=='string'||!Number.isFinite(Date.parse(i.from))||!Number.isFinite(Date.parse(i.to))||Date.parse(i.from)>Date.parse(i.to)||(index>0&&Date.parse(intervals[index-1].to)>=Date.parse(i.from)))))throw Error('Invalid Viber presence evidence')
  return {studentId:expectedId,activities:value.activities,...(intervals===undefined?{}:{presenceIntervals:intervals})}
}
