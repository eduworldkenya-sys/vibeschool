import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const read = file => JSON.parse(readFileSync(file, 'utf8'))
const registry = read('docs/engineering/v3-control-connections.json')
const parent = read(registry.parentRegistry)
assert.equal(registry.schemaVersion, 1)
assert.equal(registry.ownerIssue, parent.ownerIssue)
assert.match(registry.sourceRevision, /^[0-9a-f]{40}$/)
assert.ok(['PARTIAL', 'COMPLETE'].includes(registry.coverage))
assert.equal(registry.productionAcceptance, 'UNTESTED')
assert.ok(registry.adapterSources.every(existsSync))

const statuses = new Set([
  'CONNECTED_AND_VERIFIED', 'CONNECTED_UNVERIFIED', 'PARTIALLY_CONNECTED',
  'LOCAL_ONLY', 'SIMULATED', 'DISABLED', 'BROKEN', 'NOT_CONNECTED',
])
const controls = new Map()
for (const row of registry.controls) {
  assert.ok(row.action && row.handler && row.renderedResult)
  assert.ok(!controls.has(row.action), 'Duplicate control ' + row.action)
  assert.ok(statuses.has(row.status), 'Invalid status for ' + row.action)
  assert.ok(row.ownerPr === null || registry.coordinatedPullRequests[row.ownerPr], row.action)
  if (row.status === 'CONNECTED_UNVERIFIED') {
    assert.ok(row.endpoint?.startsWith('/api/') && row.authority, row.action + ' requires an adapter-to-authority trace')
  }
  if (row.status === 'CONNECTED_AND_VERIFIED') {
    assert.ok(row.endpoint?.startsWith('/api/') && row.authority && row.persistence, row.action)
    assert.ok(row.verification?.browser && row.verification?.database && row.verification?.refreshed &&
      row.verification?.separateContext, row.action + ' lacks end-to-end evidence')
    for (const key of ['browser', 'database', 'refreshed', 'separateContext']) {
      assert.equal(typeof row.verification[key], 'string', row.action)
      assert.ok(existsSync(row.verification[key]), row.action + ' missing evidence artifact')
    }
  }
  controls.set(row.action, row)
}

const report = read(registry.productionEvidence)
assert.equal(report.scope, 'PRODUCTION_GUEST_READ_ONLY')
assert.match(report.expectedShellDigest, /^[0-9a-f]{64}$/)
assert.ok(report.contexts.length >= 2)
for (const context of report.contexts) {
  assert.equal(context.document.digest, report.expectedShellDigest)
  assert.equal(context.pageErrors.length + context.blockedRequests.length, 0)
  const recorded = new Map(context.snapshots.map(snapshot => [snapshot.id, snapshot.controls.map(i => {
    assert.ok(Number.isInteger(i) && report.controls[i], 'Invalid control index')
    return report.controls[i]
  })]))
  for (const tab of registry.zoneTabs) {
    const action = 'hub-zone:' + tab
    assert.ok(controls.has(action))
    assert.ok(recorded.get('zone.' + tab)?.some(control => control.action === action), action)
  }
  for (const { action, disabled } of registry.createMenu) {
    assert.ok(controls.has(action), action)
    assert.ok(recorded.get('create')?.some(control => control.action === action && control.disabled === disabled), action)
    assert.equal(controls.get(action).status === 'DISABLED', disabled, action)
  }
}
const unmapped = report.controls.filter(control => {
  const key = control.action || (control.tool && 'data-u:' + control.tool) ||
    (control.command && 'data-cmd:' + control.command) || (control.id && 'id:' + control.id)
  return !key || ![...controls.keys()].some(pattern =>
    pattern === key || (pattern.endsWith('*') && key.startsWith(pattern.slice(0, -1))))
})
console.log(JSON.stringify({
  coverage: registry.coverage,
  classifiedControls: controls.size,
  observedControlVariants: report.controls.length,
  unmappedObservedVariants: unmapped.length,
  productionAcceptance: registry.productionAcceptance,
}, null, 2))
if (process.argv.includes('--strict')) {
  assert.equal(unmapped.length + registry.gaps.length, 0, 'V3 control connection coverage is incomplete')
  assert.equal(registry.coverage, 'COMPLETE')
}
