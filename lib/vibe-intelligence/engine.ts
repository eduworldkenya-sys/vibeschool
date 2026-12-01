import type { Evidence } from './adaptive'
import type { Decision, ToolObservation } from './closedLoop'
export type Format = 'slides' | 'whiteboard' | 'discussion' | 'mixed'
export type Signal = 'search' | 'join_intent' | 'useful' | 'not_interested'
export type Interest = { topic: string; weight: number; updatedAt: string }
export type Profile = { enabled: boolean; interests: Interest[]; teachingFormat: Format; learningLevel: 'any' | 'beginner' | 'intermediate' | 'advanced'; language: string; evidence?: Evidence[]; decisions?: Decision[]; toolUsage?: ToolObservation[] }
export type Candidate = { id: string; title: string; teacherName?: string | null; topics?: readonly string[]; waitingStatus?: string | null }
export const defaults: Profile = { enabled: false, interests: [], teachingFormat: 'mixed', learningLevel: 'any', language: '' }
export const signalWeights: Record<Signal, number> = { search: 1, join_intent: 2, useful: 4, not_interested: -4 }
export function normalize(value: string): string { return value.normalize('NFKC').toLowerCase().replace(new RegExp('[^\\p{L}\\p{N}]+', 'gu'), ' ').trim().replace(/\s+/g, ' ') }
export function normalizeTopics(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  return [...new Set(values.filter((x): x is string => typeof x === 'string').map(x => normalize(x.slice(0, 80))).filter(x => x.length >= 2 && x.length <= 48))].slice(0, 12)
}
function containsPhrase(text: string, phrase: string) { return !!phrase && (' '+normalize(text)+' ').includes(' '+normalize(phrase)+' ') }
export function matchedTopics(text: string, profile: Profile): string[] {
  return profile.enabled ? profile.interests.filter(x => containsPhrase(text, x.topic)).map(x => x.topic) : []
}
export function decayedWeight(interest: Interest, now = Date.now()): number {
  const stamp = Date.parse(interest.updatedAt)
  const age = Number.isFinite(stamp) ? Math.max(0, now - stamp) : 0
  return Math.max(-20, Math.min(20, interest.weight)) * 2 ** (-age / (30 * 86400000))
}
export function searchScore(item: Candidate, query: string): number {
  const words = normalize(query).split(' ').filter(Boolean)
  if (!words.length) return 0
  const title = normalize(item.title), host = normalize(item.teacherName ?? ''), topics = normalize((item.topics ?? []).join(' '))
  if (!words.every(w => title.includes(w) || host.includes(w) || topics.includes(w))) return -1
  return words.reduce((n,w)=> n + (containsPhrase(title,w) ? 3 : title.includes(w) ? 1 : 0) + (containsPhrase(topics,w) ? 2 : 0) + (containsPhrase(host,w) ? 1 : 0),0) + (containsPhrase(title,query) ? 4 : 0)
}
export function affinity(item: Candidate, profile: Profile, now = Date.now()): number {
  if (!profile.enabled) return 0
  const text = [item.title, ...(item.topics ?? [])].join(' ')
  const scores = profile.interests.filter(x => containsPhrase(text,x.topic)).map(x=>decayedWeight(x,now))
  return scores.length ? Math.max(-20, Math.min(20,scores.reduce((a,b)=>a+b,0)/scores.length)) : 0
}
// Only rerank already-authorized candidates. Search relevance takes precedence.
export function rank<T extends Candidate>(items: readonly T[], query: string, profile: Profile, now = Date.now()): T[] {
  const searching = normalize(query).length > 0
  const rows = items.map((item,index)=>({item,index,relevance:searchScore(item,query),affinity:affinity(item,profile,now)})).filter(x=>x.relevance>=0)
  rows.sort((a,b)=> Number(a.item.waitingStatus==='denied')-Number(b.item.waitingStatus==='denied') || (searching ? b.relevance-a.relevance : 0) || b.affinity-a.affinity || a.index-b.index)
  if (searching || !profile.enabled || rows.length < 4) return rows.map(x=>x.item)
  // Preserve exploration: inject one unfamiliar eligible candidate every fourth slot.
  const familiar=rows.filter(x=>x.affinity!==0 && x.item.waitingStatus!=='denied')
  const unfamiliar=rows.filter(x=>x.affinity===0 && x.item.waitingStatus!=='denied')
  const denied=rows.filter(x=>x.item.waitingStatus==='denied')
  const output: T[]=[]
  while(familiar.length||unfamiliar.length) {
    const explore=(output.length+1)%4===0
    const pool=explore||!familiar.length ? unfamiliar : familiar[0].affinity>0||!unfamiliar.length ? familiar : unfamiliar
    output.push((pool.shift() ?? familiar.shift() ?? unfamiliar.shift())!.item)
  }
  return [...output,...denied.map(x=>x.item)]
}
export function teachingSuggestion(format: Format): string {
  return ({slides:'Prepare slides and add a check for understanding.',whiteboard:'Open a whiteboard and prepare a worked example.',discussion:'Prepare an opening question and a closing reflection.',mixed:'Choose the format that best fits your next session.'})[format]
}
// Adapt only from explicit self-check results, never from browsing or watch time.
export function learningNextStep(correct: number, attempted: number): 'check-understanding'|'review'|'practice'|'extend' {
  if (!Number.isInteger(correct)||!Number.isInteger(attempted)||attempted<3||correct<0||correct>attempted) return 'check-understanding'
  const ratio=correct/attempted
  return ratio<0.5?'review':ratio<0.8?'practice':'extend'
}
