import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cycle,declaredScope,readOpenPulls} from './cyborg-routine-release.mjs'
const base='a'.repeat(40),head='b'.repeat(40),id='CYBORG-20261205071400-1133d2',repo={full_name:'eduworldkenya-sys/vibeschool'}
const pull=(patch={})=>({number:7,state:'open',draft:false,user:{id:42},head:{sha:head,repo},base:{ref:'main',repo},body:'Cyborg-Mission: '+id+'\nCyborg-Depends-On: none',...patch})
const lease={missionId:id,runId:'run',releasedAt:null,paths:['docs/example.md']}
const mission={missionId:id,runId:'run',state:'MISSION',capabilities:['EDIT_CODE'],scope:{activeMutationPaths:lease.paths},lastJournalHash:'hash'}
const actual={dependenciesMet:true,paths:['docs/example.md'],mission,journal:{valid:true,lastHash:'hash'}}
function fixture(overrides={}){
 const attempts=[]
 const options={base,ownerId:42,rows:[lease],pulls:[pull()],resolve:async()=>actual,
  observe:async()=>({decision:'CERTIFIED',risk:'DOCUMENTATION',candidate:head,base}),
  integrate:async(n,expected)=>{attempts.push({n,expected});return {decision:'POST_MERGE_VERIFIED'}},
  enabled:true,...overrides}
 return {attempts,run:()=>cycle(options)}
}
test('eligible routine candidate invokes existing canonical integration exactly once with pinned SHAs',async()=>{
 const f=fixture();const result=await f.run()
 assert.deepEqual(f.attempts,[{n:7,expected:{candidate:head,base}}])
 assert.equal(result.results[0].decision,'POST_MERGE_VERIFIED')
})
test('protected, stale, failed and missing CI never invoke integration',async()=>{
 for(const observed of [{decision:'BLOCKED',risk:'PROTECTED'},{decision:'CERTIFIED',risk:'PROTECTED'},{decision:'BLOCKED',risk:'DOCUMENTATION'},{decision:'CERTIFIED',risk:'DOCUMENTATION',base:'c'.repeat(40)},{decision:'CERTIFIED',risk:'DOCUMENTATION',candidate:'c'.repeat(40)}]){
  const f=fixture({observe:async()=>({candidate:head,base,...observed})});await f.run();assert.equal(f.attempts.length,0)
 }
})
test('default-off and standard safety gate are independent of owner PR text',async()=>{
 for(const patch of [{enabled:false},{observe:async()=>({decision:'CERTIFIED',risk:'STANDARD',candidate:head,base})}]){
  const f=fixture(patch);assert.equal((await f.run()).results[0].decision,'CERTIFIED_SHADOW_ONLY');assert.equal(f.attempts.length,0)
 }
 const f=fixture({allowStandard:true,observe:async()=>({decision:'CERTIFIED',risk:'STANDARD',candidate:head,base})});await f.run();assert.equal(f.attempts.length,1)
})
test('scope and dependency declarations are routing hints, not authority',async()=>{
 for(const body of ['', 'Cyborg-Mission: '+id+'\nCyborg-Depends-On: #7','Cyborg-Mission: '+id+'\nCyborg-Depends-On: #2, #2','Cyborg-Mission: '+id+'\nCyborg-Mission: '+id+'\nCyborg-Depends-On: none']){
  assert.equal(declaredScope(pull({body})),null)
  const f=fixture({pulls:[pull({body})]});await f.run();assert.equal(f.attempts.length,0)
 }
 assert.deepEqual(declaredScope(pull({body:'Cyborg-Mission: '+id+'\nCyborg-Depends-On: #2, #3'})),{id,depends:[2,3]})
})
test('unleased, expired, wrong run, wrong path, broken journal or unresolved prerequisite are blocked',async()=>{
 for(const patch of [{rows:[]},{rows:[{...lease,releasedAt:'now'}]},{resolve:async()=>({...actual,mission:{...mission,runId:'different'}})},{resolve:async()=>({...actual,paths:['docs/example.md/../else.md']})},{resolve:async()=>({...actual,paths:['app/api/other.ts']})},{resolve:async()=>({...actual,journal:{valid:true,lastHash:'other'}})},{resolve:async()=>({...actual,dependenciesMet:false})},{rows:[lease,{missionId:'other',runId:'other',releasedAt:null,paths:['docs']}]}]){
  const f=fixture(patch);await f.run();assert.equal(f.attempts.length,0)
 }
})
test('reject fork, nonowner, draft, or other base without invoking engine',async()=>{
 const f=fixture({pulls:[pull({head:{sha:head,repo:{full_name:'other/fork'}}}),pull({user:{id:43}}),pull({draft:true}),pull({base:{ref:'other',repo}})],observe:async()=>assert.fail('must not observe')})
 await f.run();assert.equal(f.attempts.length,0)
})
test('one mutation attempt per run even if outcome is ambiguous or later candidates exist',async()=>{
 const f=fixture({pulls:[pull(),pull({number:8})]});await f.run();assert.equal(f.attempts.length,1)
 let calls=0;const failed=fixture({pulls:[pull(),pull({number:8})],integrate:async()=>{calls++;throw Error('ambiguous')}})
 await assert.rejects(failed.run(),/ambiguous/);assert.equal(calls,1)
})
test('workflow is trusted-main only, read-only default token, serialized, separate credential and kill switch',()=>{
 const w=readFileSync('.github/workflows/cyborg-routine-release.yml','utf8')
 assert.match(w,/schedule:/);assert.match(w,/workflow_dispatch:/);assert.doesNotMatch(w,/pull_request(?:_target)?:|workflow_run:/)
 assert.match(w,/contents: read/);assert.match(w,/cancel-in-progress: false/);assert.match(w,/refs\/heads\/main/)
 assert.match(w,/persist-credentials: false/);assert.match(w,/secrets\.CYBORG_ROUTINE_RELEASE_TOKEN/);assert.match(w,/vars\.CYBORG_ROUTINE_MERGE_ENABLED/)
})

test('bounded pagination includes candidates beyond first 100 and fails closed on duplicate pages',()=>{
 const first=Array.from({length:100},(_,i)=>pull({number:i+1}))
 const next=[pull({number:101})]
 const found=readOpenPulls(path=>path.endsWith('page=1')?first:next)
 assert.equal(found.length,101);assert.equal(found[100].number,101)
 assert.throws(()=>readOpenPulls(()=>first),/inventory changed/)
})
