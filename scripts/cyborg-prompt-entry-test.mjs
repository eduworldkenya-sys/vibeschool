import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'cyborg-prompt-entry-'))
const baseEnv={...process.env,CYBORG_ROOT:root,CYBORG_BASE_SHA:'base-prompt',CYBORG_HEAD_SHA:'head-prompt',CYBORG_RUN_LOOP:'false'}
function run(prompt,extra={},ok=true){
  const r=spawnSync(process.execPath,['scripts/cyborg-prompt-entry.mjs',prompt],{encoding:'utf8',env:{...baseEnv,...extra}})
  if(ok&&r.status!==0)throw new Error(r.stderr||r.stdout)
  if(!ok&&r.status===0)throw new Error(`Expected failure for ${prompt}`)
  return r
}
function json(r){return JSON.parse(r.stdout)}

let out=json(run('Is signup ready?'))
if(out.action!=='CYBORG_MISSION_STARTED')throw new Error('Signup readiness prompt was not promoted into Cyborg')
if(out.missionType!=='READINESS')throw new Error(`Expected READINESS, got ${out.missionType}`)
if(!out.missionId)throw new Error('Mission id missing')

out=json(run('Fix the worker engine CI failure'))
if(out.action!=='CYBORG_MISSION_STARTED')throw new Error('Engineering repair prompt was not promoted')
if(!['WORKER_ENGINE','IMPLEMENTATION'].includes(out.missionType))throw new Error(`Unexpected mission type ${out.missionType}`)

out=json(run('What is the weather in Nairobi?'))
if(out.action!=='PASS_THROUGH')throw new Error('Clearly unrelated prompt should pass through')

out=json(run('Explain this architecture to me',{CYBORG_PROMPT_MODE:'repo'}))
if(out.action!=='CYBORG_MISSION_STARTED')throw new Error('Repo mode must fail toward mission compilation')

out=json(run('Is signup ready?',{CYBORG_PROMPT_MODE:'passthrough'}))
if(out.action!=='PASS_THROUGH')throw new Error('Explicit passthrough mode ignored')

// Without a locally configured adapter, a connector host continues the same
// durable mission through the existing supervisor. It cannot self-certify.
out=json(run('Build a VibeSchool classroom',{CYBORG_RUN_LOOP:'true',CYBORG_AGENT_ADAPTER:''}))
if(out.action!=='CYBORG_MISSION_READY'||out.executionMode!=='host-supervisor'||!out.requiresHostContinuation||out.loopStarted)throw new Error('Missing adapter must select host-supervisor continuation')
if(out.supervisor.missionId!==out.missionId||out.supervisor.nextArgs.join(' ')!=='next '+out.missionId||!out.next)throw new Error('Host continuation must retain canonical mission and next directive')
const host=(args)=>spawnSync(process.execPath,['scripts/cyborg-supervisor.mjs',...args],{encoding:'utf8',env:baseEnv})
const next=host(out.supervisor.nextArgs)
if(next.status!==0||JSON.parse(next.stdout).next.type!==out.next.type)throw new Error('Host cannot resume the same mission')
const premature=host(['complete',out.missionId])
if(premature.status===0)throw new Error('Host-supervisor mode must not bypass completion gates')
const shadowPrompt='Implement VibeSchool shadow release sequence'
const shadowEnv={CYBORG_SWIFT_SHADOW:'1',CYBORG_RUN_LOOP:'true',CYBORG_AGENT_ADAPTER:'/must-not-start'}
const shadowFirst=json(run(shadowPrompt,shadowEnv))
const shadowSecond=json(run(shadowPrompt,shadowEnv))
if(shadowFirst.action!=='CYBORG_SHADOW_MISSION'||shadowFirst.resumed||shadowSecond.resumed!==true||
   shadowFirst.missionId!==shadowSecond.missionId||shadowSecond.loopStarted)
  throw new Error('Repeated shadow prompt must reuse the supervisor mission without activating the loop')
const shadowEvidence=host(['evidence',shadowFirst.missionId,JSON.stringify({
  requirementId:shadowFirst.next.requirement.id,kind:'source',result:'PASS',grade:'E1',source:'shadow fixture',
})])
if(shadowEvidence.status===0)throw new Error('A foreign head may not record shadow evidence')
const shadowHost=(args,head,base)=>spawnSync(process.execPath,['scripts/cyborg-supervisor.mjs',...args],{
  encoding:'utf8',env:{...baseEnv,CYBORG_HEAD_SHA:head,CYBORG_BASE_SHA:base},
})
const state=json(host(['status',shadowFirst.missionId]))
const actualEvidence=shadowHost(['evidence',state.missionId,JSON.stringify({
  requirementId:state.requirements[0].id,kind:'source',result:'PASS',grade:'E1',source:'shadow fixture',
})],state.headSha,state.baseSha)
if(actualEvidence.status!==0)throw new Error(actualEvidence.stderr)
const moved='b'.repeat(40)
const reconciled=shadowHost(['reconcile-shadow',state.missionId],moved,state.baseSha)
if(reconciled.status!==0)throw new Error(reconciled.stderr)
const updated=json(reconciled)
if(updated.headSha!==moved||updated.evidence[0].fresh||updated.requirements[0].state!=='UNKNOWN')
  throw new Error('Reconciliation must preserve old evidence while removing its authority for the replacement')
if(json(shadowHost(['journal-verify',state.missionId],moved,state.baseSha)).lastHash!==updated.lastJournalHash)
  throw new Error('Reconciliation must preserve journal continuity')
const missions=fs.readdirSync(path.join(root,'missions')).filter(x=>x.endsWith('.json'))
if(missions.length<3)throw new Error('Expected durable missions to be written')
fs.rmSync(root,{recursive:true,force:true})
console.log('Cyborg prompt-entry tests PASSED')

if(process.env.CYBORG_BENCHMARK_BASE){
  const samples=7
  for(const [mode,cwd] of [['previous',process.env.CYBORG_BENCHMARK_BASE],['shadow',process.cwd()]]){
    const benchmarkRoot=fs.mkdtempSync(path.join(os.tmpdir(),'cyborg-resume-benchmark-'))
    const durations=[]
    const missionCounts=[]
    try{
      for(let sample=0;sample<samples;sample++){
        const missions=new Set()
        const start=performance.now()
        for(let restart=0;restart<3;restart++){
          const result=spawnSync(process.execPath,['scripts/cyborg-prompt-entry.mjs',
            'Implement VibeSchool release recovery fixture '+sample],{
            cwd,encoding:'utf8',
            env:{...process.env,CYBORG_ROOT:benchmarkRoot,CYBORG_SWIFT_SHADOW:mode==='shadow'?'1':'0',
              CYBORG_PROMPT_MODE:'repo',CYBORG_RUN_LOOP:'false'},
          })
          if(result.status!==0)throw new Error(result.stderr||result.stdout)
          missions.add(json(result).missionId)
        }
        durations.push(performance.now()-start)
        missionCounts.push(missions.size)
      }
      const expected=mode==='shadow'?1:3
      if(missionCounts.some(count=>count!==expected))throw new Error('Unexpected benchmark mission count')
      console.log(JSON.stringify({mode,samples,invocationsPerSample:3,missionsPerSample:expected,
        medianMilliseconds:Math.round(durations.sort((a,b)=>a-b)[Math.floor(samples/2)])}))
    }finally{fs.rmSync(benchmarkRoot,{recursive:true,force:true})}
  }
}
