import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessRelease, releaseRisk, validateBookkeeping, selectProviderRuns, sequenceReleases } from './cyborg-release.mjs';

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

const missionId = 'CYBORG-20261202120000-abcdef';
const missionPath = `.cyborg/missions/${missionId}.json`;
const journalPath = `.cyborg/journal/${missionId}.ndjson`;
const registryPath = '.cyborg/leases.json';
const timestamp = '2026-12-02T17:55:00.000Z';
const digest = value => createHash('sha256').update(value).digest('hex');
const row = (state, prevHash, fields) => {
  const event = { timestamp, missionId, runId: 'run', state, headSha: candidate, prevHash, ...fields };
  return { ...event, eventHash: digest(JSON.stringify(event)) };
};

function fixtures(state, firstFields, nextFields, update) {
  const first = row(state, 'GENESIS', firstFields);
  const event = row(state, first.eventHash, nextFields);
  const requirement = { id: 'R10-exact_head_ci', state: 'PASS', minimumEvidenceGrade: 'E5', evidenceIds: ['existing'] };
  const before = { missionId, runId: 'run', headSha: candidate, journalPath, state, capabilities: ['READ_REPO'],
    attempts: {}, evidence: [], requirements: [requirement], scope: { activeMutationPaths: ['docs/usage.md'] },
    completedAt: state === 'COMPLETE' ? timestamp : undefined, updatedAt: timestamp, lastJournalHash: first.eventHash };
  const after = { ...structuredClone(before), lastJournalHash: event.eventHash };
  update(after);
  const trees = {
    base: { [missionPath]: JSON.stringify(before), [journalPath]: JSON.stringify(first) + '\n' },
    head: { [missionPath]: JSON.stringify(after), [journalPath]: [first, event].map(item => JSON.stringify(item)).join('\n') + '\n' },
  };
  return { trees, read: (ref, path) => trees[ref][path] };
}

test('append-only non-escalating journal is routine, including when paired with documentation', () => {
  const { read, trees } = fixtures('VERIFY', { action: 'MISSION_COMPILED' },
    { action: 'REPAIR_ATTEMPT', result: 'RETRY', failureFingerprint: 'first', attempt: 1, strategy: 'narrow' },
    after => { after.attempts.first = { count: 1, strategy: 'narrow', strategies: ['narrow'] }; });
  const paths = [journalPath, missionPath];
  const stagnation = { escalation: ['narrow'], sameFailureFingerprintThreshold: 3 };
  const bookkeeping = validateBookkeeping(paths, read, () => false, stagnation);
  assert.deepEqual(bookkeeping, paths);
  assert.equal(evaluate({ paths: [...paths, 'docs/usage.md'], bookkeeping, runs: passed }).risk, 'STANDARD');
  trees.head[missionPath] = trees.head[missionPath].replace('READ_REPO', 'MERGE_PR');
  assert.deepEqual(validateBookkeeping(paths, read, () => false, stagnation), []);
});

test('provider-backed evidence can be appended but an uncorroborated PASS cannot be promoted', () => {
  const source = 'provider-run';
  const event = { action: 'EVIDENCE_RECORDED', result: 'PASS', grade: 'E5', source,
    evidenceId: 'verified', requirementId: 'R10-exact_head_ci' };
  const { read, trees } = fixtures('VERIFY', { action: 'MISSION_COMPILED' }, event, after => {
    after.evidence.push({ id: 'verified', headSha: candidate, createdAt: timestamp, fresh: true,
      producer: 'GitHub Actions', independent: false, provenance: {}, requirementId: event.requirementId,
      kind: 'exact-head-ci', result: 'PASS', grade: 'E5', source });
    after.requirements[0].evidenceIds.push('verified');
  });
  const paths = [journalPath, missionPath];
  assert.deepEqual(validateBookkeeping(paths, read, evidence => evidence.source === source), paths);
  assert.deepEqual(validateBookkeeping(paths, read, () => false), []);
  trees.head[journalPath] = trees.head[journalPath].replace('MISSION_COMPILED', 'CAPABILITY_GRANTED');
  assert.deepEqual(validateBookkeeping(paths, read, () => true), []);
});

test('an existing verified completion authorizes its exact lease release, never a sibling or new grant', () => {
  const lease = { missionId, runId: 'run', paths: ['docs/usage.md'], acquiredAt: timestamp, releasedAt: null };
  const released = JSON.stringify([{ ...lease, releasedAt: timestamp, releaseReason: 'verified-completion' }], null, 2) + '\n';
  const event = { action: 'SCOPE_LEASE_RELEASED', result: 'PASS', reason: 'verified-completion',
    paths: lease.paths, registryRevision: digest(released) };
  const paths = [journalPath, missionPath, registryPath];
  const withRegistry = (state, action) => {
    const fixture = fixtures(state, { action, result: 'PASS' }, event, after => { after.scope.activeMutationPaths = []; });
    fixture.trees.base[registryPath] = JSON.stringify([lease], null, 2) + '\n';
    fixture.trees.head[registryPath] = released;
    return fixture;
  };
  const authorized = withRegistry('COMPLETE', 'COMPLETION_GATE');
  assert.deepEqual(validateBookkeeping(paths, authorized.read, () => false), paths);
  assert.deepEqual(validateBookkeeping(paths, withRegistry('VERIFY', 'COMPLETION_GATE').read, () => false), []);
  assert.deepEqual(validateBookkeeping(paths, withRegistry('COMPLETE', 'MISSION_COMPILED').read, () => false), []);
  authorized.trees.head[registryPath] = released.replace('docs/usage.md', 'docs/sibling.md');
  assert.deepEqual(validateBookkeeping(paths, authorized.read, () => false), []);
});

test('shadow Actions evidence is scoped to the PR, provider repository, attempt, head and base', () => {
  const repo = { id: 41, full_name: 'eduworldkenya-sys/vibeschool' };
  const pull = { number: 2328, head: { sha: candidate, ref: 'v3-candidate', repo }, base: { ref: 'main', repo } };
  const original = {
    ...passed[0], id: 1, run_attempt: 1, head_branch: pull.head.ref, head_repository: repo,
    pull_requests: [{ number: pull.number, base: { sha: base, ref: 'main', repo } }],
  };
  const retry = { ...original, run_attempt: 2, conclusion: 'failure' };
  for (const run of [
    { ...original, head_sha: base },
    { ...original, head_repository: { full_name: 'fork/vibeschool' } },
    { ...original, pull_requests: [] },
    { ...original, pull_requests: [{ ...original.pull_requests[0], number: 2329 }] },
    { ...original, pull_requests: [{ number: pull.number, base: { sha: candidate, ref: 'main', repo } }] },
  ]) assert.deepEqual(selectProviderRuns([run], pull, base), []);
  assert.deepEqual(selectProviderRuns([original, retry], pull, base), [retry]);
});

test('V3 release shadow waits on CI, rejects stale grants, and resumes after an interrupted integration', async () => {
  const first = 2311, followup = 2313;
  const replacement = 'c'.repeat(40);
  const secondHead = 'd'.repeat(40);
  const integratedFirst = 'e'.repeat(40);
  const merged = new Map();
  const attempts = [];
  let current = base;
  let head = candidate;
  let failed = true;
  let interrupt = true;
  const grant = (pullRequest, candidate, base) => ({ pullRequest, candidate, base });
  const observe = number => {
    if (merged.has(number)) return merged.get(number);
    if (number === followup && current !== integratedFirst) return { decision: 'WAITING_FOR_CURRENT_BASE', phase: 'Execute' };
    const exactHead = number === first ? head : secondHead;
    const runs = passed.slice(0, 3).map(run => ({ ...run, head_sha: exactHead }));
    if (failed) runs[0].conclusion = 'failure';
    return { ...evaluate({ candidate: exactHead, base: current, runs }), phase: failed ? 'Repair' : 'Release' };
  };
  const integrate = async (number, request) => {
    const observed = observe(number);
    assert.equal(observed.decision, 'CERTIFIED');
    assert.equal(request.candidate, observed.candidate);
    assert.equal(request.base, current);
    attempts.push(number);
    const record = { decision: 'POST_MERGE_VERIFIED', candidate: request.candidate };
    merged.set(number, record);
    if (number === first) current = integratedFirst;
    if (interrupt) {
      interrupt = false;
      throw new Error('Interrupted after provider accepted merge');
    }
    return record;
  };
  const sequence = approvals => sequenceReleases([first, followup], { observe, integrate, approvals });
  const oldApproval = grant(first, candidate, base);
  const failedCI = await sequence([oldApproval]);
  assert.equal(failedCI.results[0].phase, 'Repair');
  assert.deepEqual(failedCI.pending, [followup]);

  failed = false;
  head = replacement;
  const stale = await sequence([oldApproval]);
  assert.ok(stale.results[0].requiresAuthorization);
  assert.deepEqual(attempts, []);
  const approvals = [grant(first, replacement, base), grant(followup, secondHead, integratedFirst)];
  await assert.rejects(sequence(approvals), /Interrupted after provider/);
  const resumed = await sequence(approvals);
  assert.equal(resumed.state, 'CONFIRMED');
  assert.deepEqual(resumed.results.map(result => result.phase), ['Confirm', 'Confirm']);
  assert.deepEqual(attempts, [first, followup]);
});

test('protected scope, missing grants and receipt failures cannot advance a dependency', async () => {
  for (const risk of ['DOCUMENTATION', 'PROTECTED']) {
    let calls = 0;
    const result = await sequenceReleases([2311, 2313], {
      observe: async () => ({ decision: 'CERTIFIED', candidate, base, risk }),
      approvals: risk === 'PROTECTED' ? [{ candidate, base, pullRequest: 2311 }] : [],
      integrate: () => { calls++; },
    });
    assert.equal(result.state, 'WAITING');
    assert.deepEqual(result.pending, [2313]);
    assert.equal(calls, 0);
  }
  const result = await sequenceReleases([2311, 2313], {
    observe: async () => ({ decision: 'POST_MERGE_BLOCKED', candidate, base, phase: 'Confirm' }),
  });
  assert.equal(result.state, 'WAITING');
  assert.deepEqual(result.pending, [2313]);
});
