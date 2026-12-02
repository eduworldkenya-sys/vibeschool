import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessRelease, releaseRisk } from './cyborg-release.mjs';

const policy = JSON.parse(readFileSync('.github/control-plane/policy.json'));
const candidate = 'a'.repeat(40);
const base = 'b'.repeat(40);
const now = Date.parse('2026-12-02T18:00:00Z');
const workflows = ['engineering-integration-gate.yml', 'engineering-control-plane.yml',
  'typescript-build-gate.yml', 'agent-governance.yml'];
const passed = workflows.map(workflow => ({
  path: `.github/workflows/${workflow}`,
  head_sha: candidate, event: 'pull_request', status: 'completed', conclusion: 'success',
  updated_at: new Date(now).toISOString(),
}));
const evaluate = overrides => assessRelease({
  candidate, base, now, policy, paths: ['docs/usage.md'], runs: passed.slice(0, 3),
  mergeable: true, ...overrides,
});

test('routine documentation and standard changes use provider evidence without an adapter', () => {
  assert.equal(evaluate().decision, 'CERTIFIED');
  assert.equal(evaluate({ paths: ['components/Button.tsx'], runs: passed }).decision, 'CERTIFIED');
  assert.equal(evaluate({ paths: ['components/Button.tsx'] }).decision, 'BLOCKED');
});

test('missing, stale, foreign-head, non-PR and failed evidence all deny release', () => {
  assert.equal(evaluate({ runs: [] }).decision, 'BLOCKED');
  for (const override of [
    { updated_at: '2026-11-30T00:00:00Z' }, { head_sha: base },
    { event: 'workflow_dispatch' }, { conclusion: 'failure' }, { status: 'in_progress' },
  ]) {
    const runs = [{ ...passed[0], ...override }, ...passed.slice(1, 3)];
    assert.equal(evaluate({ runs }).decision, 'BLOCKED');
  }
  assert.equal(evaluate({ mergeable: false }).decision, 'BLOCKED');
  assert.equal(evaluate({ paths: [] }).decision, 'BLOCKED');
});

test('strongest affected risk wins and passing routine CI cannot certify protected scope', () => {
  for (const path of [
    'AGENTS.md', 'docs/ai-governance/CYBORG_EXECUTOR.md', '.github/workflows/test.yml',
    '.cyborg/leases.json', 'scripts/cyborg-release.mjs', 'app/api/hello/route.ts',
    'app/auth/callback/page.tsx', 'supabase/migrations/001.sql', 'lib/payments.ts', 'package.json',
  ]) {
    const paths = ['docs/usage.md', path];
    assert.equal(releaseRisk(paths, policy), 'PROTECTED', path);
    assert.equal(evaluate({ paths, runs: passed }).decision, 'BLOCKED', path);
  }
  assert.equal(evaluate({ sensitiveContent: true, runs: passed }).decision, 'BLOCKED');
});

test('an additional applicable failure is retained even when baseline workflows pass', () => {
  const domain = { ...passed[0], path: '.github/workflows/domain.yml', conclusion: 'failure' };
  assert.equal(evaluate({ runs: [...passed, domain] }).decision, 'BLOCKED');
  assert.equal(evaluate({ runs: [...passed, { ...domain, conclusion: 'skipped' }] }).decision, 'CERTIFIED');
});
