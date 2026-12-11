import fs from 'node:fs'
import crypto from 'node:crypto'
import {normalizeLeasePaths,acquireLease,narrowLease,releaseLease,releaseCompletedLease,leaseSnapshot,inspectLeaseCandidates} from './cyborg-lease-registry.mjs'
import { protectedSkillIds } from './cyborg-release.mjs'

const root=process.env.CYBORG_ROOT||'.cyborg'
const missionsDir=`${root}/missions`, journalDir=`${root}/journal`
const memoryPath=`${root}/institutional-memory.ndjson`, leasesPath=`${root}/leases.json`
const schema=JSON.parse(fs.readFileSync('docs/ai-governance/CYBORG_MISSION_SCHEMA.json','utf8'))
const kernel=JSON.parse(fs.readFileSync('docs/ai-governance/CYBORG_AGENT_KERNEL.json','utf8'))
const registry=JSON.parse(fs.readFileSync('docs/ai-governance/SKILL_REGISTRY.json','utf8'))
const typedBlockers=['BLOCKED_OWNER','BLOCKED_ACCESS','BLOCKED_EXTERNAL','BLOCKED_SAFETY','BLOCKED_AUTHORITY']
const cmd=process.argv[2]||'help', args=process.argv.slice(3)
const now=()=>new Date().toISOString()
const sha=v=>crypto.createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v)).digest('hex')
const mkdir=()=>{fs.mkdirSync(missionsDir,{recursive:true});fs.mkdirSync(journalDir,{recursive:true})}
const missionPath=id=>`${missionsDir}/${id}.json`, journalPath=id=>`${journalDir}/${id}.ndjson`
const readJson=(p,fallback=null)=>fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):fallback
const writeJson=(p,v)=>{fs.mkdirSync(p.slice(0,p.lastIndexOf('/'))||'.',{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n')}
function restoreFile(p,raw){const temp=`${p}.${crypto.randomUUID()}.rollback`;try{const fd=fs.openSync(temp,'wx',0o600);try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}fs.renameSync(temp,p)}finally{if(fs.existsSync(temp))fs.rmSync(temp,{force:true})}}
function persistLeaseTransition(m,event){const mp=missionPath(m.missionId),jp=journalPath(m.missionId),oldMission=fs.readFileSync(mp),oldJournal=fs.readFileSync(jp),before=structuredClone(m);if(JSON.parse(oldMission).lastJournalHash!==m.lastJournalHash)throw new Error('STALE_MISSION_REVISION');try{appendJournal(m,event);save(m)}catch(error){try{restoreFile(mp,oldMission);restoreFile(jp,oldJournal);Object.assign(m,before)}catch(rollbackError){throw new Error('LEASE_JOURNAL_ROLLBACK_FAILED',{cause:rollbackError})}throw error}}
const gradeRank=g=>Number(String(g||'E0').slice(1))||0
function id(){return `CYBORG-${new Date().toISOString().replace(/[-:TZ.]/g,'').slice(0,14)}-${crypto.randomBytes(3).toString('hex')}`}
function load(id){const m=readJson(missionPath(id));if(!m)throw new Error(`Unknown mission ${id}`);return m}
function save(m){writeJson(missionPath(m.missionId),m);return m}
function inferType(intent){const t=intent.toLowerCase();if(/ready|readiness|production.ready/.test(t))return'READINESS';if(/audit|review/.test(t))return'AUDIT';if(/incident|outage|broken in production/.test(t))return'INCIDENT';if(/security|rls|auth|permission|tenant/.test(t))return'SECURITY';if(/database|migration|sql|schema/.test(t))return'DATABASE';if(/worker|cyborg|agent/.test(t))return'WORKER_ENGINE';if(/implement|build|add|create|fix|repair|solve/.test(t))return'IMPLEMENTATION';if(/investigate|diagnose|why/.test(t))return'INVESTIGATION';return'QUESTION'}
function defaults(type){const ids=(['IMPLEMENTATION','REPAIR','RELEASE','DATABASE','WORKER_ENGINE'].includes(type))?schema.implementationDefaultRequirements:schema.readinessDefaultRequirements;return ids.map((x,i)=>({id:`R${String(i+1).padStart(2,'0')}-${x}`,description:x.replaceAll('_',' '),mandatory:true,state:'UNKNOWN',minimumEvidenceGrade:(x.includes('exact_head_ci')?'E5':x.includes('independent')?'E6':x.includes('production')?'E7':x.includes('negative')||x.includes('security')?'E4':'E1'),evidenceIds:[],dependencies:[],negativePaths:[]}))}
function capabilities(type){const base=['READ_REPO','READ_CI','READ_DB','READ_RUNTIME'];if(['IMPLEMENTATION','REPAIR','INCIDENT','SECURITY','DATABASE','WORKER_ENGINE','UX','CONTENT'].includes(type))base.push('RUN_TESTS','EDIT_CODE','CREATE_BRANCH','CREATE_PR');if(process.env.CYBORG_ALLOW_MERGE==='true')base.push('MERGE_PR');return base}
function domainMatch(s,intent,type){const t=`${intent} ${type}`.toLowerCase(),id=s.id;if(id==='worker-engine-governance')return /worker|cyborg|agent|runtime|authority/.test(t);if(id==='supabase-rls-security')return /supabase|rls|auth|security|database|migration|sql|tenant/.test(t);if(id==='content-factory-quality')return /content|curriculum|publish|lesson|chapter/.test(t);if(id==='hq-ux-operational-truth')return /hq|control room|ux|ui/.test(t);if(id==='journey-integrity')return /signup|teacher|student|parent|admin|journey|onboarding|identity/.test(t);if(id==='production-readiness')return /ready|readiness|production|release|deploy/.test(t);if(id==='observability-watchdog-reliability')return /incident|telemetry|watchdog|heartbeat|reliability|observability/.test(t);return false}
function selectSkills(intent,type){const out=[];for(const s of [...registry.core,...(registry.agentCore||[])]){const triggered=s.activation==='triggered';out.push({id:s.id,activation:s.activation,required:!triggered,result:triggered?'NOT_APPLICABLE':'PENDING',reason:triggered?'trigger not observed at mission compile':null})}for(const s of registry.vibeschoolDomains||[])if(domainMatch(s,intent,type))out.push({id:s.id,activation:s.activation,required:true,result:'PENDING',reason:'domain match'});return out}
function appendJournal(m,event){mkdir();const p=journalPath(m.missionId);let prevHash='GENESIS';if(fs.existsSync(p)){const lines=fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean);if(lines.length)prevHash=JSON.parse(lines.at(-1)).eventHash}const core={timestamp:now(),missionId:m.missionId,runId:m.runId,state:m.state,actor:event.actor||process.env.CYBORG_ACTOR||'cyborg-supervisor',action:event.action||'record',result:event.result||'INFO',headSha:m.headSha,prevHash,...event};delete core.eventHash;const row={...core,eventHash:sha(core)};fs.appendFileSync(p,JSON.stringify(row)+'\n');m.lastJournalHash=row.eventHash;m.updatedAt=row.timestamp;return row}
function applyTemplate(m){
 const templates=readJson('docs/ai-governance/CYBORG_MISSION_TEMPLATES.json')
 const ids=templates.templates?.[m.missionType]
 if(!Array.isArray(ids)||!ids.length)throw new Error(`No executable mission template for ${m.missionType}`)
 const grade=x=>x.includes('production')||x.includes('runtime')||x.includes('deployment')?'E7':x.includes('independent')?'E6':x.includes('exact_head_ci')||x.includes('required_checks')?'E5':x.includes('security')||x.includes('authorization')||x.includes('tenant')||x.includes('negative')||x.includes('threat')||x==='privilege_safety'||x==='escape_hatch_audit'?'E4':x.includes('integration')||x.includes('journey')||x==='test_integrity'||x==='preflight'?'E3':'E1'
 const idFor=x=>ids.includes(x)?`R${String(ids.indexOf(x)+1).padStart(2,'0')}-${x}`:x
 m.requirements=ids.map(x=>({id:idFor(x),description:x.replaceAll('_',' '),mandatory:true,state:'UNKNOWN',minimumEvidenceGrade:grade(x),evidenceIds:[],dependencies:(templates.dependencyRules?.[x]||[]).filter(dep=>ids.includes(dep)).map(idFor),negativePaths:[]}))
 m.templateVersion=templates.version
 m.templateId=m.missionType
 if(m.missionType==='RELEASE'&&process.env.CYBORG_PROTECTED_PATHS_JSON){
  const paths=JSON.parse(process.env.CYBORG_PROTECTED_PATHS_JSON)
  if(!Array.isArray(paths)||!paths.length||paths.some(p=>typeof p!=='string'||!p))throw new Error('Invalid protected release paths')
  const routing=readJson('docs/ai-governance/SKILL_ROUTING.json')
  for(const id of protectedSkillIds(paths,registry,routing)){
   const prior=m.selectedSkills.find(s=>s.id===id)
   if(prior){prior.required=true;prior.result='PENDING';prior.reason='protected release scope'}
   else m.selectedSkills.push({id,activation:'protected-release',required:true,result:'PENDING',reason:'protected release scope'})
  }
  m.releaseCandidatePaths=[...paths].sort()
 }
}
function compile(){mkdir();const intent=args[0]||process.env.CYBORG_MISSION;if(!intent)throw new Error('Mission intent required');const missionType=(args[1]||inferType(intent)).toUpperCase();if(!kernel.missionTypes.includes(missionType))throw new Error(`Unsupported mission type ${missionType}`);const baseSha=process.env.CYBORG_BASE_SHA||'UNRESOLVED',headSha=process.env.CYBORG_HEAD_SHA||process.env.GITHUB_SHA||'UNRESOLVED',missionId=id();const m={schemaVersion:schema.version,kernelVersion:kernel.version,registryVersion:registry.version,missionId,runId:crypto.randomUUID(),missionType,intent,baseSha,headSha,riskLevel:['SECURITY','DATABASE','RELEASE'].includes(missionType)?'R5':['IMPLEMENTATION','REPAIR','WORKER_ENGINE'].includes(missionType)?'R2':'R0',capabilities:capabilities(missionType),scope:{mission:[],affectedDependencies:[],excluded:[]},requirements:defaults(missionType),selectedSkills:selectSkills(intent,missionType),evidence:[],contradictions:[],findings:[],decisions:[],technicalDebt:[],attempts:{},state:'MISSION',learningClosure:false,createdAt:now(),updatedAt:now(),journalPath:journalPath(missionId),activation:{runtime:false,schedulers:false,publishing:false,payments:false,consequentialAuthority:false}};if(cmd!=='compile')applyTemplate(m);if(cmd==='discover-shadow'){m.shadow=true;m.capabilities=m.capabilities.filter(c=>['READ_REPO','READ_CI','READ_RUNTIME'].includes(c))};appendJournal(m,{action:'MISSION_COMPILED',result:'PASS',missionType,intent,selectedSkills:m.selectedSkills.map(s=>s.id)});if(cmd!=='compile')appendJournal(m,{action:'MISSION_TEMPLATE_APPLIED',result:'PASS',templateId:m.templateId,templateVersion:m.templateVersion,requirementCount:m.requirements.length});save(m);return m}
function discoverShadow(){
 const intent=args[0]
 if(!intent)throw new Error('Mission intent required')
 mkdir()
 const lock=`${root}/mission-discovery.lock`
 const descriptor=fs.openSync(lock,'wx',0o600)
 try{
   const matches=fs.readdirSync(missionsDir).filter(file=>/^CYBORG-\d{14}-[a-f0-9]{6}\.json$/.test(file))
     .map(file=>readJson(`${missionsDir}/${file}`))
     .filter(m=>m.shadow===true&&m.intent===intent&&m.state!=='COMPLETE'&&!String(m.state).startsWith('BLOCKED_'))
   if(matches.length>1)throw new Error('Multiple active shadow missions match this prompt')
   const mission=matches.length?reconcileShadow(matches[0]):compile()
   return {mission,resumed:matches.length===1,next:next(mission).next}
 }finally{
   fs.closeSync(descriptor)
   fs.unlinkSync(lock)
 }
}
function reconcileShadow(m=load(args[0])){
 const headSha=process.env.CYBORG_HEAD_SHA,baseSha=process.env.CYBORG_BASE_SHA
 if(m.shadow!==true||m.state==='COMPLETE'||String(m.state).startsWith('BLOCKED_')||m.scope.activeMutationPaths?.length||
    m.capabilities.some(c=>!['READ_REPO','READ_CI','READ_RUNTIME'].includes(c))||
    ![headSha,baseSha].every(x=>/^[0-9a-f]{40}$/.test(x||'')))throw new Error('Shadow reconciliation refused')
 if(verifyJournal(m.missionId).lastHash!==m.lastJournalHash)throw new Error('Shadow mission and journal are out of sync')
 if(m.headSha===headSha&&m.baseSha===baseSha)return m
 const previous={headSha:m.headSha,baseSha:m.baseSha}
 const invalidated=[]
 for(const evidence of m.evidence.filter(e=>e.fresh)){
   evidence.fresh=false
   evidence.invalidatedAt=now()
   evidence.invalidationReason='Shadow candidate or base changed'
   invalidated.push(evidence.id)
 }
 for(const requirement of m.requirements)requirement.state='UNKNOWN'
 for(const skill of m.selectedSkills)if(skill.required)skill.result='PENDING'
 m.state='INVESTIGATE'
 m.baseSha=baseSha
 m.headSha=headSha
 m.learningClosure=false
 m.attempts={}
 appendJournal(m,{action:'SHADOW_RECONCILED',result:'PASS',previous,baseSha,invalidated})
 return save(m)
}
function assertHead(m){const current=process.env.CYBORG_HEAD_SHA||process.env.GITHUB_SHA;if(current&&m.headSha!=='UNRESOLVED'&&current!==m.headSha)throw new Error(`STALE_EVIDENCE: mission head ${m.headSha} != current ${current}`)}
function recordEvidence(){const m=load(args[0]);assertHead(m);const e=JSON.parse(args[1]||'{}');for(const f of ['requirementId','kind','result','grade','source'])if(!e[f])throw new Error(`Evidence missing ${f}`);if(!['PASS','FAIL','BLOCKED','NOT_APPLICABLE'].includes(e.result))throw new Error('Invalid evidence result');if(!kernel.evidenceGrades[e.grade])throw new Error('Invalid evidence grade');const r=m.requirements.find(x=>x.id===e.requirementId);if(!r)throw new Error(`Unknown requirement ${e.requirementId}`);if(e.result==='PASS'&&gradeRank(e.grade)<gradeRank(r.minimumEvidenceGrade))throw new Error(`Evidence grade ${e.grade} below ${r.minimumEvidenceGrade}`);if(e.result==='NOT_APPLICABLE'&&!e.reason)throw new Error('NOT_APPLICABLE requires reason');const item={id:e.id||crypto.randomUUID(),headSha:m.headSha,createdAt:now(),fresh:true,producer:e.producer||process.env.CYBORG_ACTOR||'cyborg',independent:Boolean(e.independent),provenance:e.provenance||{},...e};m.evidence.push(item);r.evidenceIds.push(item.id);r.state=e.result;if(['FAIL','BLOCKED'].includes(e.result))m.state='REPAIR';appendJournal(m,{action:'EVIDENCE_RECORDED',result:e.result,requirementId:r.id,evidenceId:item.id,grade:item.grade,source:item.source});save(m);return item}
function invalidateEvidence(){const m=load(args[0]),eid=args[1],reason=args.slice(2).join(' ');const e=m.evidence.find(x=>x.id===eid);if(!e)throw new Error('Unknown evidence');e.fresh=false;e.invalidatedAt=now();e.invalidationReason=reason||'current truth changed';const r=m.requirements.find(x=>x.evidenceIds.includes(eid));if(r&&r.state==='PASS')r.state='UNKNOWN';m.state='INVESTIGATE';appendJournal(m,{action:'EVIDENCE_INVALIDATED',result:'PASS',evidenceId:eid,reason:e.invalidationReason});save(m);return e}
function skill(){const m=load(args[0]),sid=args[1],result=args[2],reason=args.slice(3).join(' ');const s=m.selectedSkills.find(x=>x.id===sid);if(!s)throw new Error(`Skill not selected: ${sid}`);if(!['PASS','FAIL','BLOCKED','NOT_APPLICABLE'].includes(result))throw new Error('Invalid skill result');if(result==='NOT_APPLICABLE'&&s.required)throw new Error(`Required skill cannot be NOT_APPLICABLE: ${sid}`);s.result=result;s.reason=reason||s.reason;s.updatedAt=now();if(['FAIL','BLOCKED'].includes(result))m.state='REPAIR';appendJournal(m,{action:'SKILL_RESULT',result,skill:sid,reason:s.reason});save(m);return s}
function next(m=load(args[0])){const contradiction=m.contradictions.find(c=>!c.resolvedAt);const failedSkill=m.selectedSkills.find(s=>s.required&&['FAIL','BLOCKED'].includes(s.result));const pendingSkill=m.selectedSkills.find(s=>s.required&&s.result==='PENDING');const unresolved=m.requirements.filter(r=>r.mandatory&&!['PASS','NOT_APPLICABLE'].includes(r.state));return {missionId:m.missionId,state:m.state,next:contradiction?{type:'RESOLVE_CONTRADICTION',id:contradiction.id}:failedSkill?{type:'REPAIR_SKILL',skill:failedSkill}:unresolved[0]?{type:unresolved[0].state==='FAIL'?'REPAIR':'INVESTIGATE_REQUIREMENT',requirement:unresolved[0]}:pendingSkill?{type:'RUN_REQUIRED_SKILL',skill:pendingSkill}:!m.learningClosure?{type:'LEARNING_CLOSURE'}:{type:'COMPLETION_GATE'},remainingRequirements:unresolved.length}}
function attempt(){const m=load(args[0]),fingerprint=args[1];if(!fingerprint)throw new Error('Failure fingerprint required');const a=m.attempts[fingerprint]||{count:0,strategies:[]};a.count++;const stages=kernel.stagnation.escalation;a.strategy=stages[Math.min(a.count-1,stages.length-1)];a.strategies.push(a.strategy);m.attempts[fingerprint]=a;if(a.count>=kernel.stagnation.sameFailureFingerprintThreshold)m.state='REPAIR';appendJournal(m,{action:'REPAIR_ATTEMPT',result:a.count>=3?'STAGNATION_DETECTED':'RETRY',failureFingerprint:fingerprint,attempt:a.count,strategy:a.strategy});save(m);return a}
function contradiction(){const m=load(args[0]),c=JSON.parse(args[1]||'{}');if(!c.claimA||!c.claimB)throw new Error('Contradiction requires claimA and claimB');const item={id:crypto.randomUUID(),createdAt:now(),resolvedAt:null,...c};m.contradictions.push(item);m.state='INVESTIGATE';appendJournal(m,{action:'CONTRADICTION_OPENED',result:'PENDING',contradictionId:item.id});save(m);return item}
function resolveContradiction(){const m=load(args[0]),c=m.contradictions.find(x=>x.id===args[1]);if(!c)throw new Error('Unknown contradiction');const resolution=JSON.parse(args[2]||'{}');if(!resolution.authoritativeSource||!resolution.reason)throw new Error('Resolution requires authoritativeSource and reason');Object.assign(c,resolution,{resolvedAt:now()});appendJournal(m,{action:'CONTRADICTION_RESOLVED',result:'PASS',contradictionId:c.id,authoritativeSource:c.authoritativeSource});save(m);return c}
function learn(){const m=load(args[0]),item=JSON.parse(args[1]||'{}');if(!item.type||!item.claim||!item.source||!item.freshnessRule)throw new Error('Learning requires type, claim, source, freshnessRule');if(!['KNOWLEDGE','DECISION','INCIDENT','REGRESSION','TECH_DEBT','CONTRADICTION'].includes(item.type))throw new Error('Unsupported memory type');const row={id:item.id||crypto.randomUUID(),missionId:m.missionId,headSha:m.headSha,createdAt:now(),confidenceBasis:item.confidenceBasis||'derived-from-mission-evidence',invalidatedAt:null,...item};fs.mkdirSync(root,{recursive:true});fs.appendFileSync(memoryPath,JSON.stringify(row)+'\n');appendJournal(m,{action:'MEMORY_UPDATED',result:'PASS',memoryId:row.id,memoryType:row.type});save(m);return row}
function closeLearning(){const m=load(args[0]);m.learningClosure=true;appendJournal(m,{action:'LEARNING_CLOSURE',result:'PASS'});save(m);return m}
function grantLease(m,paths,revision,resume=false){
 return acquireLease(leasesPath,m,paths,revision,result=>{
   m.scope.mission=[...new Set([...m.scope.mission,...result.paths])]
   m.scope.activeMutationPaths=result.paths
   if(resume){m.state=m.blocker.previousState;delete m.blocker}
   persistLeaseTransition(m,{action:'SCOPE_LEASE_ACQUIRED',result:'PASS',paths:result.paths,
     registryRevision:result.revision,...(resume?{recoveredFrom:'LEASE_CONFLICT'}:{})})
 })
}
const leaseConflict=error=>error.message.startsWith('SCOPE_COLLISION:')
function lease(){
 const m=load(args[0])
 try{return grantLease(m,JSON.parse(args[1]||'[]'),args[2]).paths}
 catch(error){
   if(leaseConflict(error))throw new Error(error.message+'; narrow or release the conflicting scope before retrying',{cause:error})
   throw error
 }
}
function waitForLease(){
 const m=load(args[0])
 assertHead(m)
 if(m.shadow||!m.capabilities.includes('EDIT_CODE')||m.state==='COMPLETE'||String(m.state).startsWith('BLOCKED_')||
    verifyJournal(m.missionId).lastHash!==m.lastJournalHash)throw new Error('LEASE_WAIT_AUTHORITY_DENIED')
 const paths=normalizeLeasePaths(JSON.parse(args[1]||'[]'))
 try{
   grantLease(m,paths,args[2])
   return {missionId:m.missionId,state:m.state,paths}
 }catch(error){
   if(!leaseConflict(error))throw error
   m.blocker={type:'BLOCKED_ACCESS',kind:'LEASE_CONFLICT',reason:error.message,paths,
     previousState:m.state,createdAt:now()}
   m.state='BLOCKED_ACCESS'
   persistLeaseTransition(m,{action:'MISSION_BLOCKED',result:'BLOCKED_ACCESS',reason:error.message,
     kind:'LEASE_CONFLICT',paths})
   return {missionId:m.missionId,state:m.state,paths}
 }
}
function recoverLeases(){
 const results=[]
 const initial=inspectLeaseCandidates(leasesPath,id=>readJson(missionPath(id)))
 for(const row of initial.filter(row=>row.status==='COMPLETION_REQUIRES_JOURNAL_VERIFICATION')){
   try{
     const release=releaseCompleted(load(row.missionId))
     if(release.changed)results.push({missionId:row.missionId,state:'LEASE_RELEASED'})
   }catch(error){results.push({missionId:row.missionId,state:'LEASE_HELD',reason:error.message})}
 }
 const head=process.env.CYBORG_HEAD_SHA||process.env.GITHUB_SHA
 if(!head)return results
 for(const file of fs.readdirSync(missionsDir).filter(file=>/^CYBORG-\d{14}-[0-9a-f]{6}\.json$/.test(file))){
   const m=readJson(`${missionsDir}/${file}`)
   if(m.headSha!==head||m.shadow||!m.capabilities.includes('EDIT_CODE')||
      m.state!=='BLOCKED_ACCESS'||m.blocker?.kind!=='LEASE_CONFLICT')continue
   try{
     if(verifyJournal(m.missionId).lastHash!==m.lastJournalHash)throw new Error('Mission journal mismatch')
     grantLease(m,m.blocker.paths,undefined,true)
     results.push({missionId:m.missionId,state:m.state})
   }catch(error){results.push({missionId:m.missionId,state:'BLOCKED_ACCESS',reason:error.message})}
 }
 return results
}
function narrow(){
 const m=load(args[0]);return narrowLease(leasesPath,m,JSON.parse(args[1]||'[]'),args[2],r=>{m.scope.activeMutationPaths=r.paths;persistLeaseTransition(m,{action:'SCOPE_LEASE_NARROWED',result:'PASS',previousPaths:r.previousPaths,paths:r.paths,registryRevision:r.revision})})
}
function release(){
 const m=load(args[0]);releaseLease(leasesPath,m,'explicit-release',args[1],r=>{m.scope.activeMutationPaths=[];persistLeaseTransition(m,{action:'SCOPE_LEASE_RELEASED',result:'PASS',paths:r.paths,registryRevision:r.revision})});recoverLeases();return true
}
function verifyCompletedMission(m){
 if(m.state!=='COMPLETE'||!m.completedAt)return false;
 const journal=verifyJournal(m.missionId);if(journal.lastHash!==m.lastJournalHash)return false;
 const rows=fs.readFileSync(journalPath(m.missionId),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
 return rows.some(r=>r.action==='COMPLETION_GATE'&&r.result==='PASS'&&r.state==='COMPLETE'&&r.runId===m.runId&&r.headSha===m.headSha)
}
function releaseCompleted(m){
 return releaseCompletedLease(leasesPath,m,verifyCompletedMission,undefined,r=>{if(r.changed){m.scope.activeMutationPaths=[];persistLeaseTransition(m,{action:'SCOPE_LEASE_RELEASED',result:'PASS',reason:'verified-completion',paths:r.paths,registryRevision:r.revision})}})
}
function leaseStatus(){return {revision:leaseSnapshot(leasesPath).revision,candidates:inspectLeaseCandidates(leasesPath,id=>readJson(missionPath(id)))}}
function capability(){const m=load(args[0]),cap=args[1],op=args[2]||'check';if(!kernel.capabilities.includes(cap))throw new Error(`Unknown capability ${cap}`);if(op==='check')return {capability:cap,granted:m.capabilities.includes(cap)};if(op!=='grant')throw new Error('Capability operation must be check or grant');if(kernel.defaultDeniedCapabilities.includes(cap)&&!(process.env.CYBORG_OWNER_AUTHORIZED==='true'&&process.env.CYBORG_SECURITY_GATE_PASS==='true'))throw new Error(`BLOCKED_AUTHORITY: ${cap} requires explicit owner authorization and security gate`);if(!m.capabilities.includes(cap))m.capabilities.push(cap);appendJournal(m,{action:'CAPABILITY_GRANTED',result:'PASS',capability:cap});save(m);return {capability:cap,granted:true}}
function block(){const m=load(args[0]),type=args[1],reason=args.slice(2).join(' ');if(!typedBlockers.includes(type)||!kernel.terminalStates.includes(type))throw new Error('Use a typed blocker terminal state');if(!reason)throw new Error('Blocker reason required');m.state=type;m.blocker={type,reason,createdAt:now()};appendJournal(m,{action:'MISSION_BLOCKED',result:type,reason});save(m);return m}
function verifyJournal(id){const p=journalPath(id);if(!fs.existsSync(p))throw new Error('Journal missing');let prev='GENESIS',count=0;for(const line of fs.readFileSync(p,'utf8').trim().split('\n').filter(Boolean)){const row=JSON.parse(line);if(row.prevHash!==prev)throw new Error(`JOURNAL_CHAIN_BROKEN at ${count}`);const {eventHash,...core}=row;if(sha(core)!==eventHash)throw new Error(`JOURNAL_HASH_INVALID at ${count}`);prev=eventHash;count++}return {valid:true,events:count,lastHash:prev}}
function complete(){const m=load(args[0]);assertHead(m);const unresolved=m.requirements.filter(r=>r.mandatory&&!['PASS','NOT_APPLICABLE'].includes(r.state)),stale=m.evidence.filter(e=>e.result==='PASS'&&!e.fresh),contradictions=m.contradictions.filter(c=>!c.resolvedAt),failedSkills=m.selectedSkills.filter(s=>s.required&&s.result!=='PASS');if(unresolved.length)throw new Error(`COMPLETION_DENIED: unresolved requirements ${unresolved.map(x=>x.id).join(',')}`);if(stale.length)throw new Error('COMPLETION_DENIED: stale required evidence');if(contradictions.length)throw new Error('COMPLETION_DENIED: unresolved contradictions');if(failedSkills.length)throw new Error(`COMPLETION_DENIED: required skills not passing ${failedSkills.map(x=>x.id).join(',')}`);if(!m.learningClosure)throw new Error('COMPLETION_DENIED: learning closure missing');const journal=verifyJournal(m.missionId);m.state='COMPLETE';m.completedAt=now();appendJournal(m,{action:'COMPLETION_GATE',result:'PASS',coverage:1,journalEvents:journal.events});save(m);releaseCompleted(m);recoverLeases();return m}
function replay(){const old=load(args[0]);const fresh=compileFrom(old.intent,old.missionType);fresh.replayOf=old.missionId;fresh.requirements=old.requirements.map(r=>({...r,state:'UNKNOWN',evidenceIds:[]}));fresh.selectedSkills=old.selectedSkills.map(s=>({...s,result:s.required?'PENDING':s.result,updatedAt:null}));save(fresh);return fresh}
function compileFrom(intent,type){const saved=[...args];args[0]=intent;args[1]=type;const m=compile();args.length=0;args.push(...saved);return m}
function status(){return load(args[0])}
function help(){return {commands:['compile <intent> [type]','status <missionId>','next <missionId>','evidence <missionId> <json>','invalidate-evidence <missionId> <evidenceId> <reason>','skill <missionId> <skillId> <PASS|FAIL|BLOCKED|NOT_APPLICABLE> [reason]','attempt <missionId> <failureFingerprint>','contradiction <missionId> <json>','resolve-contradiction <missionId> <id> <json>','learn <missionId> <json>','learning-close <missionId>','lease <missionId> <jsonPaths> [expectedRevision]','wait-lease <missionId> <jsonPaths> [expectedRevision]','recover-leases','lease-status','lease-narrow <missionId> <jsonPaths> <expectedRevision>','release <missionId> [expectedRevision]','release-completed <missionId>','capability <missionId> <capability> <check|grant>','block <missionId> <typedState> <reason>','complete <missionId>','replay <missionId>','journal-verify <missionId>']}}
let out
if(['compile','compile-template'].includes(cmd))out=compile();else if(cmd==='discover-shadow')out=discoverShadow();else if(cmd==='reconcile-shadow')out=reconcileShadow();else if(cmd==='status')out=status();else if(cmd==='next')out=next();else if(cmd==='evidence')out=recordEvidence();else if(cmd==='invalidate-evidence')out=invalidateEvidence();else if(cmd==='skill')out=skill();else if(cmd==='attempt')out=attempt();else if(cmd==='contradiction')out=contradiction();else if(cmd==='resolve-contradiction')out=resolveContradiction();else if(cmd==='learn')out=learn();else if(cmd==='learning-close')out=closeLearning();else if(cmd==='lease')out=lease();else if(cmd==='wait-lease')out=waitForLease();else if(cmd==='recover-leases')out=recoverLeases();else if(cmd==='lease-status')out=leaseStatus();else if(cmd==='lease-narrow')out=narrow();else if(cmd==='release-completed')out=releaseCompleted(load(args[0]));else if(cmd==='release')out=release();else if(cmd==='capability')out=capability();else if(cmd==='block')out=block();else if(cmd==='complete')out=complete();else if(cmd==='replay')out=replay();else if(cmd==='journal-verify')out=verifyJournal(args[0]);else out=help()
console.log(JSON.stringify(out,null,2))
