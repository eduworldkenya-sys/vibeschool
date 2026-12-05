// Trusted-main discovery/scheduling wrapper. The existing Cyborg release
// engine alone classifies, certifies, checks provider protections and merges.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createGitHubApi, runPullRequestRelease } from './cyborg-release.mjs'
const repository='eduworldkenya-sys/vibeschool'
const endpoint='repos/'+repository
const sha=/^[a-f0-9]{40}$/
const missionId=/^CYBORG-\d{14}-[a-f0-9]{6}$/
const safePath=p=>typeof p==='string'&&p.length>0&&!p.includes('\\')&&!p.includes('\0')&&p.split('/').every(part=>part&&part!=='.'&&part!=='..')
const contains=(parent,child)=>child===parent||child.startsWith(parent+'/')
const validNumber=n=>Number.isSafeInteger(n)&&n>0
const sameRepo=p=>p?.head?.repo?.full_name===repository&&p?.base?.repo?.full_name===repository&&p?.base?.ref==='main'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}).trimEnd()
export function declaredScope(pull){
 const lines=(pull.body||'').split(/\r?\n/)
 const missions=lines.filter(l=>l.startsWith('Cyborg-Mission: '))
 const dependencies=lines.filter(l=>l.startsWith('Cyborg-Depends-On: '))
 if(missions.length!==1||dependencies.length!==1)return null
 const id=missions[0].slice('Cyborg-Mission: '.length)
 const raw=dependencies[0].slice('Cyborg-Depends-On: '.length)
 if(!missionId.test(id)||!(raw==='none'||/^#[1-9]\d*(?:, #[1-9]\d*)*$/.test(raw)))return null
 const depends=raw==='none'?[]:raw.split(', ').map(x=>Number(x.slice(1)))
 if(depends.some(n=>!validNumber(n)||n===pull.number)||new Set(depends).size!==depends.length)return null
 return {id,depends}
}
export function leaseMatches({lease,mission,paths,rows,journal}){
 if(!lease||lease.releasedAt!==null||!mission||mission.shadow||mission.missionId!==lease.missionId||
    mission.runId!==lease.runId||mission.state==='COMPLETE'||String(mission.state).startsWith('BLOCKED_')||
    !mission.capabilities?.includes('EDIT_CODE')||!journal?.valid||journal.lastHash!==mission.lastJournalHash)return false
 if(!Array.isArray(lease.paths)||!Array.isArray(mission.scope?.activeMutationPaths)||!paths.length)return false
 if(JSON.stringify([...lease.paths].sort())!==JSON.stringify([...mission.scope.activeMutationPaths].sort()))return false
 if(!paths.every(path=>safePath(path)&&lease.paths.some(root=>safePath(root)&&contains(root,path))))return false
 return !rows.some(other=>other!==lease&&other.releasedAt===null&&
    other.paths.some(path=>lease.paths.some(root=>contains(path,root)||contains(root,path))))
}
export async function cycle({base,ownerId,rows,pulls,resolve,observe,integrate,enabled,allowStandard=false}){
 const results=[]
 for(const pull of pulls){
  if(!validNumber(pull.number)||pull.state!=='open'||pull.draft!==false||!sameRepo(pull)||
     pull.user?.id!==ownerId||!sha.test(pull.head.sha))continue
  const declaration=declaredScope(pull)
  if(!declaration){results.push({pullRequest:pull.number,decision:'WAITING_FOR_SCOPE_DECLARATION'});continue}
  const lease=rows.find(row=>row.missionId===declaration.id&&row.releasedAt===null)
  const actual=await resolve(pull,declaration)
  if(!actual?.dependenciesMet||!leaseMatches({lease,rows,...actual})){
    results.push({pullRequest:pull.number,decision:'WAITING_FOR_SCOPE_OR_DEPENDENCY'});continue
  }
  const observed=await observe(pull.number)
  if(observed.candidate!==pull.head.sha||observed.base!==base){
    results.push({pullRequest:pull.number,decision:'WAITING_FOR_RECONCILIATION'});continue
  }
  if(observed.decision!=='CERTIFIED'||!['DOCUMENTATION','STANDARD'].includes(observed.risk)){
    results.push({pullRequest:pull.number,decision:observed.decision,risk:observed.risk,reasons:observed.reasons});continue
  }
  if(!enabled||(observed.risk==='STANDARD'&&!allowStandard)){
    results.push({pullRequest:pull.number,decision:'CERTIFIED_SHADOW_ONLY',risk:observed.risk});continue
  }
  // Exactly one attempted mutation per run; do not retry an ambiguous result.
  // The canonical engine independently rechecks exact head, base, all CI and
  // strict non-bypassable provider protection before making the merge call.
  const integrated=await integrate(pull.number,{candidate:pull.head.sha,base})
  results.push({pullRequest:pull.number,...integrated})
  return {base,results,attemptedMutation:true}
 }
 return {base,results,attemptedMutation:false}
}
export function readOpenPulls(api){
 const result=[],seen=new Set()
 for(let page=1;page<=10;page++){
  const batch=api(endpoint+'/pulls?state=open&base=main&per_page=100&page='+page)
  if(!Array.isArray(batch)||batch.length>100)throw Error('Invalid provider PR inventory')
  for(const pull of batch){
   if(!validNumber(pull.number)||seen.has(pull.number))throw Error('PR inventory changed during pagination; retry next cycle')
   seen.add(pull.number);result.push(pull)
  }
  if(batch.length<100)return result
 }
 throw Error('Open PR inventory exceeds bounded scan; no mutation')
}
export async function run(){
 const api=createGitHubApi()
 const enabled=process.env.CYBORG_ROUTINE_MERGE_ENABLED==='true'
 const allowStandard=process.env.CYBORG_ROUTINE_STANDARD_ENABLED==='true'
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!==repository||
    process.env.GITHUB_REF!=='refs/heads/main')throw Error('Require trusted default-branch Actions execution')
 if(enabled&&(!process.env.GH_TOKEN||process.env.GH_TOKEN===process.env.GITHUB_TOKEN))
    throw Error('Dedicated merge credential required; default Actions token cannot preserve downstream triggers')
 const base=api(endpoint+'/git/ref/heads/main').object.sha
 if(!sha.test(base)||git('rev-parse','HEAD')!==base||git('status','--porcelain'))
    throw Error('Require clean exact current protected main')
 const repo=readOpenPulls(api)
 const owner=repo.find(p=>sameRepo(p))?.base.repo.owner
 if(!owner||owner.type!=='User'||!validNumber(owner.id))return {base,results:[],attemptedMutation:false}
 const rows=JSON.parse(readFileSync('.cyborg/leases.json','utf8'))
 const resolve=async(pull,declaration)=>{
  const lease=rows.find(row=>row.missionId===declaration.id&&row.releasedAt===null)
  if(!lease)return null
  git('fetch','--no-tags','--no-write-fetch-head','https://github.com/'+repository+'.git',base,pull.head.sha)
  try{git('merge-base','--is-ancestor',base,pull.head.sha)}catch{return null}
  for(const number of declaration.depends){
    const dependency=api(endpoint+'/pulls/'+number)
    if(!dependency.merged||!sameRepo(dependency)||!sha.test(dependency.merge_commit_sha))return null
    try{git('merge-base','--is-ancestor',dependency.merge_commit_sha,base)}catch{return null}
  }
  const paths=git('diff','--name-only','--no-renames','-z',base,pull.head.sha).split('\0').filter(Boolean)
  let mission,journal
  try{
   mission=JSON.parse(readFileSync('.cyborg/missions/'+declaration.id+'.json','utf8'))
   journal=JSON.parse(execFileSync(process.execPath,['scripts/cyborg-supervisor.mjs','journal-verify',declaration.id],{encoding:'utf8'}))
   const events=readFileSync('.cyborg/journal/'+declaration.id+'.ndjson','utf8').trim().split('\n').map(JSON.parse)
   if(!events.length||events.some(e=>e.missionId!==mission.missionId||e.runId!==mission.runId))return null
  }catch{return null}
  return {dependenciesMet:true,paths,mission,journal}
 }
 return cycle({base,ownerId:owner.id,rows,pulls:repo,resolve,enabled,allowStandard,
  observe:number=>runPullRequestRelease([String(number)],{shadow:true}),
  integrate:(number,expected)=>runPullRequestRelease([String(number),'--merge-authorized'],{expected,trustedHead:base,routineBatch:true})})
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await run(),null,2))}
 catch(error){console.error(JSON.stringify({state:'BLOCKED',reason:error.message}));process.exitCode=1}
}
