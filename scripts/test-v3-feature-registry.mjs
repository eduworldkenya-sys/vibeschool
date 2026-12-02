import assert from 'node:assert/strict'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
const registry = JSON.parse(readFileSync('docs/engineering/v3-feature-registry.json','utf8'))
assert.equal(registry.schemaVersion,1)
assert.equal(registry.ownerIssue,2322)
const requiredIds = ["v3.guest.entry","v3.identity.universal","v3.discovery","v3.publishing","v3.requests","v3.profile.portfolio","v3.community.pods","v3.personal.resources","v3.studio.persistence","v3.classroom.lifecycle","v3.classroom.evidence","v3.mesh.audio","v3.chat.notifications","v3.recording","v3.scheduling","v3.settings.safety.ads","v3.resilience"]
const ids = new Set()
const defectIds=new Set()
const gaps = []
const unmappedCI = []
for (const f of registry.features) {
  assert.match(f.id,/^v3\.[a-z.]+$/)
  assert.ok(!ids.has(f.id),'Duplicate feature ID '+f.id)
  ids.add(f.id)
  assert.ok(['P0','P1','P2'].includes(f.priority),f.id)
  assert.ok(typeof f.authority==='string' && f.authority.length>0,f.id)
  assert.ok(Array.isArray(f.required) && f.required.length>0,f.id)
  assert.equal(new Set(f.required).size,f.required.length,f.id)
  assert.ok(Array.isArray(f.unmapped),f.id)
  for(const scenario of f.unmapped) {
    assert.ok(f.required.includes(scenario),f.id+' unknown scenario '+scenario)
    gaps.push({feature:f.id,priority:f.priority,scenario,status:'UNTESTED'})
  }
  assert.equal(f.productionAcceptance,'UNTESTED','Registry is not a production evidence ledger')
  assert.ok(Array.isArray(f.tests) && f.tests.length>0,f.id+' has no mapped tests')
  for(const t of f.tests) {
    assert.match(t.path,/^scripts\/[a-z0-9.-]+\.mjs$/)
    assert.ok(existsSync(t.path),'Missing mapped test '+t.path)
    assert.ok(['contract','browser-fixture','database-fixture'].includes(t.kind),t.path)
    if(t.workflow===null){unmappedCI.push({feature:f.id,test:t.path,status:'UNTESTED_CI_MAPPING'});continue}
    assert.match(t.workflow,/^\.github\/workflows\/[a-z0-9.-]+\.yml$/)
    assert.ok(existsSync(t.workflow),'Missing workflow '+t.workflow)
    assert.ok(readFileSync(t.workflow,'utf8').includes(t.path),'Workflow no longer references '+t.path)
  }
}
for(const id of requiredIds) assert.ok(ids.has(id),'Missing required feature '+id)
for(const defect of registry.knownDefects || []) {
  assert.ok(!defectIds.has(defect.id),'Duplicate defect '+defect.id)
  defectIds.add(defect.id)
  assert.ok(ids.has(defect.feature),'Defect must map to registered feature')
  assert.ok(['P0','P1','P2'].includes(defect.priority))
  assert.ok(Number.isInteger(defect.issue)&&defect.issue>0)
  assert.equal(defect.status,'FAIL')
  assert.ok(existsSync(defect.test))
}
const report={knownDefects:registry.knownDefects||[],scope:'REGISTRY_STRUCTURE_AND_DECLARED_COVERAGE_ONLY',featureCount:ids.size,declaredScenarioGaps:gaps,unmappedCI,productionAcceptance:'UNTESTED'}
const file=process.env.V3_REGISTRY_REPORT||'artifacts/v3-feature-coverage.json'
mkdirSync(dirname(file),{recursive:true});writeFileSync(file,JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({scope:report.scope,features:ids.size,declaredScenarioGaps:gaps.length,unmappedCI:unmappedCI.length,report:file}))
if(process.argv.includes('--strict')) assert.equal(gaps.length+unmappedCI.length+defectIds.size,0,'Declared verification gaps remain; see report')
