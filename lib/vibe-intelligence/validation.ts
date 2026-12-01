import { normalizeTopics, type Format, type Signal, type Profile } from './engine'
export type Action = { action:'preferences'; enabled:boolean; topics:string[]; teachingFormat:Format; learningLevel:Profile['learningLevel']; language:string } | {action:'signal'; kind:Signal; topics:string[]} | {action:'tool'; tool:'slides'|'whiteboard'|'discussion'} | {action:'reset'}
export function parseAction(value: unknown): Action | null {
 if (!value||typeof value!=='object'||Array.isArray(value))return null
 const v=value as Record<string,unknown>
 if(v.action==='tool'&&(v.tool==='slides'||v.tool==='whiteboard'||v.tool==='discussion'))return {action:'tool',tool:v.tool}
 if(v.action==='reset')return {action:'reset'}
 if(v.action==='preferences'&&typeof v.enabled==='boolean'&&Array.isArray(v.topics)&&v.topics.length<=12&&v.topics.every(x=>typeof x==='string'&&x.length<=80)&&['slides','whiteboard','discussion','mixed'].includes(String(v.teachingFormat))&&['any','beginner','intermediate','advanced'].includes(String(v.learningLevel))&&typeof v.language==='string'&&new RegExp('^[\\p{L}\\p{N} -]{0,35}$', 'u').test(v.language))return {action:'preferences',enabled:v.enabled,topics:normalizeTopics(v.topics),teachingFormat:v.teachingFormat as Format,learningLevel:v.learningLevel as Profile['learningLevel'],language:v.language.trim()}
 if(v.action==='signal'&&['search','join_intent','useful','not_interested'].includes(String(v.kind))&&Array.isArray(v.topics)&&v.topics.length<=12&&v.topics.every(x=>typeof x==='string'&&x.length<=80))return {action:'signal',kind:v.kind as Signal,topics:normalizeTopics(v.topics)}
 return null
}
