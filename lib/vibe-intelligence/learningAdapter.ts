import type { Profile } from './engine'
import type { Resource } from './adaptive'
import {learningPlan,rankLearningResources} from './closedLoop'
/** Call only with already authorized, skill-tagged resource candidates. No filtering or automatic progression. */
export function adaptAvailableResources<T extends Resource>(profile:Profile,skill:string,available:readonly T[],now=Date.now()){
 if(!profile.enabled)return {resources:[...available],plan:null}
 const plan=learningPlan(skill,profile.evidence??[],profile.decisions??[],now)
 return {resources:rankLearningResources(available,plan),plan}
}
