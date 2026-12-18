import fs from 'node:fs'
import crypto from 'node:crypto'
import {runPullRequestRelease, runReleaseShadow, runReleaseQueue} from './cyborg-release.mjs'
if(process.argv[2]==='--pull-request') {
  process.exitCode=runPullRequestRelease(process.argv.slice(3))?0:2
} else if (['--shadow-queue','--authorized-queue'].includes(process.argv[2])) {
  const args=process.argv.slice(3)
  const authorizeMerge=process.argv[2]==='--authorized-queue'
  const routineBatch=authorizeMerge&&args[0]==='--routine-batch'
  if(routineBatch)args.shift()
  let assurance
  if(!authorizeMerge&&args[0]==='--assurance-file'){
    args.shift()
    const file=args.shift()
    if(!file)throw new Error('Supply an assessor envelope file')
    assurance=JSON.parse(fs.readFileSync(file,'utf8'))
  }
  const result=await runReleaseQueue(args.map(chain=>chain.split(':')),{authorizeMerge,routineBatch,assurance})
  console.log(JSON.stringify(result,null,2))
  process.exitCode=result.state==='CONFIRMED'?0:2
} else if (process.argv[2]==='--shadow-sequence') {
  const result=await runReleaseShadow(process.argv.slice(3))
  console.log(JSON.stringify(result,null,2))
  process.exitCode=result.state==='CONFIRMED'?0:2
} else {
  const statePath=process.env.CYBORG_STATE_PATH||'.cyborg/engine-state.json'
  const outPath=process.env.CYBORG_CERT_PATH||'.cyborg/certification.json'
  const state=JSON.parse(fs.readFileSync(statePath,'utf8'))
  const registry=JSON.parse(fs.readFileSync('docs/ai-governance/SKILL_REGISTRY.json','utf8'))
  const routing=JSON.parse(fs.readFileSync('docs/ai-governance/SKILL_ROUTING.json','utf8'))
  const engine=JSON.parse(fs.readFileSync('docs/ai-governance/CYBORG_ENGINE.json','utf8'))
  const schema=JSON.parse(fs.readFileSync('docs/ai-governance/CYBORG_EVIDENCE_SCHEMA.json','utf8'))
  const current=process.env.CYBORG_HEAD_SHA||process.env.GITHUB_SHA
  if(!current||current!==state.headSha)throw new Error('Certification refused: exact head mismatch')
  const blocking=state.selectedSkills.filter(s=>!['PASS','NOT_APPLICABLE'].includes(s.result))
  if(blocking.length)throw new Error(`Certification refused: unresolved skills ${blocking.map(s=>s.id).join(', ')}`)
  const fresh=e=>!e.invalidatedAt&&e.fresh!==false
  const ci=state.evidence.filter(e=>e.kind==='exact-head-ci'&&e.headSha===state.headSha&&e.result==='PASS'&&fresh(e))
  if(!ci.length)throw new Error('Certification refused: exact-head CI PASS missing')
  const independent=state.evidence.filter(e=>e.independent===true&&e.headSha===state.headSha&&e.result==='PASS'&&fresh(e))
  // Local state is diagnostic; provider-backed PR evaluation owns protected release authority.
  const badIndependent=independent.filter(e=>!e.producer||!e.source||e.producer===e.implementedBy)
  if(badIndependent.length)throw new Error('Certification refused: independent assurance provenance/separation invalid')
  const unresolved=(state.contradictions||[]).filter(c=>!c.resolvedAt)
  if(unresolved.length)throw new Error('Certification refused: unresolved contradictions')
  const digest=crypto.createHash('sha256').update(JSON.stringify(state.evidence.filter(fresh))).digest('hex')
  const cert={releaseAuthority:false,localEvidenceVerified:true,independentAssuranceDisposition:independent.length?'PASS':'NOT_OBTAINED',schemaVersion:schema.version,headSha:state.headSha,baseSha:state.baseSha,cyborgVersion:'repo-native-v2',registryVersion:registry.version,routingVersion:routing.version,engineVersion:engine.version,evidenceDigest:digest,independentAssurance:independent.map(e=>({id:e.id||e.kind,producer:e.producer,source:e.source})),createdAt:new Date().toISOString(),valid:independent.length>0}
  fs.mkdirSync('.cyborg',{recursive:true});fs.writeFileSync(outPath,JSON.stringify(cert,null,2)+'\n');console.log(JSON.stringify(cert,null,2))
}
