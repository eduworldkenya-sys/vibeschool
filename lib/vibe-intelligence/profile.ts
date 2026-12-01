import { defaults, normalizeTopics, type Profile, type Interest } from './engine'
import type { Evidence } from './adaptive'
import type { Decision, ToolObservation } from './closedLoop'
const formats=['slides','whiteboard','discussion','mixed']
const levels=['any','beginner','intermediate','advanced']
const identifier=/^[a-zA-Z0-9_-]{1,100}$/
function object(x:unknown):x is Record<string,unknown>{return !!x&&typeof x==='object'&&!Array.isArray(x)}
function numeric(x:unknown):x is number{return typeof x==='number'&&Number.isFinite(x)}
function time(x:unknown):x is number{return numeric(x)&&Number.isSafeInteger(x)&&x>=0}
function id(x:unknown):x is string{return typeof x==='string'&&identifier.test(x)}
function interest(x:unknown):x is Interest{return object(x)&&typeof x.topic==='string'&&normalizeTopics([x.topic])[0]===x.topic&&numeric(x.weight)&&Math.abs(x.weight)<=20&&typeof x.updatedAt==='string'&&Number.isFinite(Date.parse(x.updatedAt))}
function evidence(x:unknown):x is Evidence{return object(x)&&id(x.id)&&id(x.skill)&&typeof x.correct==='boolean'&&(x.difficulty===1||x.difficulty===2||x.difficulty===3)&&time(x.observedAt)}
function decision(x:unknown):x is Decision{return object(x)&&id(x.id)&&id(x.skill)&&(x.action==='review'||x.action==='practice'||x.action==='extend')&&time(x.at)}
function tool(x:unknown):x is ToolObservation{return object(x)&&(x.tool==='slides'||x.tool==='whiteboard'||x.tool==='discussion')&&numeric(x.count)&&Number.isInteger(x.count)&&x.count>=1&&x.count<=100&&time(x.at)}
function rows<T>(x:unknown,max:number,check:(item:unknown)=>item is T):T[]|null{
 if(!Array.isArray(x)||x.length>max||!x.every(check))return null
 return x
}
/** Validate the RPC projection before it can change discovery or teach/learn decisions.
 * A disabled profile is never permitted to carry behavioural or mastery records. */
export function parseProfile(x:unknown):Profile|null{
 if(!object(x)||typeof x.enabled!=='boolean'||typeof x.teachingFormat!=='string'||!formats.includes(x.teachingFormat)||typeof x.learningLevel!=='string'||!levels.includes(x.learningLevel)||typeof x.language!=='string'||x.language.length>35)return null
 const interests=rows(x.interests,12,interest),ev=rows(x.evidence,200,evidence),decisions=rows(x.decisions,40,decision),toolUsage=rows(x.toolUsage,3,tool)
 if(!interests||!ev||!decisions||!toolUsage)return null
 const profile:Profile={...defaults,enabled:x.enabled,teachingFormat:x.teachingFormat as Profile['teachingFormat'],learningLevel:x.learningLevel as Profile['learningLevel'],language:x.language,interests:[],evidence:[],decisions:[],toolUsage:[]}
 if(x.enabled){profile.interests=interests.map(({topic,weight,updatedAt})=>({topic,weight,updatedAt}));profile.evidence=ev.map(({id,skill,correct,difficulty,observedAt})=>({id,skill,correct,difficulty,observedAt}));profile.decisions=decisions.map(({id,skill,action,at})=>({id,skill,action,at}));profile.toolUsage=toolUsage.map(({tool,count,at})=>({tool,count,at}))}
 return profile
}
