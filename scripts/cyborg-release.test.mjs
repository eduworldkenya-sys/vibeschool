import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessRelease, releaseRisk, validateBookkeeping, selectProviderRuns, sequenceReleases, createGitHubApi, reviewDecisions, processReleaseQueue, verifyAutomatedAssurance } from './cyborg-release.mjs';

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
  candidate, base, now, policy, paths: ['docs/usage.md'], runs: passed,
  mergeable: true, ...overrides,
});

test('routine documentation and standard changes use provider evidence without an adapter', () => {
  assert.equal(evaluate().decision, 'CERTIFIED');
  assert.equal(evaluate({ paths: ['components/Button.tsx'], runs: passed }).decision, 'CERTIFIED');
  assert.equal(evaluate({ paths: ['components/Button.tsx'], runs: passed.slice(0, 3) }).decision, 'BLOCKED');
});

test('missing, stale, foreign-head, non-PR and failed evidence all deny release', () => {
  assert.equal(evaluate({ runs: [] }).decision, 'BLOCKED');
  for (const override of [
    { updated_at: '2026-11-30T00:00:00Z' }, { head_sha: base },
    { event: 'workflow_dispatch' }, { conclusion: 'failure' }, { status: 'in_progress' },
  ]) {
    const runs = [{ ...passed[0], ...override }, ...passed.slice(1)];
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
    const runs = passed.map(run => ({ ...run, head_sha: exactHead }));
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

test('authenticated fallback stays on GitHub, caches the read route, and never retries writes or policy denials', () => {
  const calls = [];
  const token = 'fixture_token';
  const request = createGitHubApi({ env: { GH_TOKEN: token }, run: (file, args, options) => {
    calls.push(file);
    if (file === 'gh') return { status: null, error: { code: 'ENOENT' } };
    assert.ok(args.at(-1).startsWith('https://api.github.com/repos/eduworldkenya-sys/vibeschool/'));
    assert.ok(!args.some(arg => arg.includes(token)));
    assert.match(options.input, /Bearer fixture_token/);
    return { status: 0, stdout: '{"value":true}' };
  } });
  const resource = 'repos/eduworldkenya-sys/vibeschool/pulls/2328';
  assert.deepEqual(request(resource), { value: true });
  assert.deepEqual(request(resource), { value: true });
  assert.throws(() => request(resource + '/merge', '--method', 'PUT'), /CLI request failed/);
  assert.deepEqual(calls, ['gh', 'curl', 'curl', 'gh']);
  assert.throws(() => request('https://untrusted.test/resource'), /Unexpected GitHub resource/);
  let deniedCalls = 0;
  const denied = createGitHubApi({ env: { GH_TOKEN: token }, run: () => {
    deniedCalls++;
    return { status: 1, stderr: 'HTTP 403: not logged in' };
  } });
  assert.throws(() => denied(resource), /CLI request failed/);
  assert.equal(deniedCalls, 1);
});

test('owner and independent assurance receipts reject alternate actors, stale candidates, changed bases and dismissals', () => {
  const pull = { user: { id: 9 }, head: { sha: candidate }, base: { repo: { owner: { id: 1, type: 'User' } } } };
  const approval = {
    id: 10, user: { id: 1 }, state: 'COMMENTED', commit_id: candidate, submitted_at: new Date(now).toISOString(),
    body: 'CYBORG RELEASE APPROVE ' + candidate + ' ' + base,
  };
  const assurance = { ...approval, id: 11, user: { id: 2 }, state: 'APPROVED',
    body: 'CYBORG INDEPENDENT ASSURANCE PASS ' + candidate + ' ' + base };
  const check = (reviews, overrides = {}) => reviewDecisions({ pull, base, reviews, now,
    contributorIds: new Set([3]), reviewerCanAssure: () => true, ...overrides });
  assert.equal(check([approval, assurance]).owner.reviewId, 10);
  assert.equal(check([approval, assurance]).assurance.reviewId, 11);
  assert.equal(check([{ ...assurance, user: { id: 3 } }]).assurance, null);
  assert.equal(check([{ ...assurance, user: { id: 9 } }]).assurance, null);
  assert.equal(check([assurance], { reviewerCanAssure: () => false }).assurance, null);
  assert.equal(check([{ ...approval, user: { id: 3 } }]).owner, null);
  assert.equal(check([{ ...approval, commit_id: base }]).owner, null);
  assert.equal(check([approval], { base: 'c'.repeat(40) }).owner, null);
  assert.equal(check([approval], { now: now + 25 * 60 * 60 * 1000 }).owner, null);
  assert.equal(check([approval, { ...approval, id: 12, state: 'DISMISSED' }]).owner, null);
  assert.equal(check([assurance, { ...assurance, id: 13, state: 'CHANGES_REQUESTED' }]).assurance, null);
});

test('dependent releases complete after CI and reauthorization while eligible chains proceed', async () => {
  const start = performance.now();
  let providerCalls = 0;
  let ownerDecisions = 0;
  let primaryReady = false;
  let primaryHead = candidate;
  const replacement = 'f'.repeat(40);
  const allowed = new Map();
  const confirmed = new Set();
  const contacts = [];
  const approve = (number, head) => {
    ownerDecisions++;
    allowed.set(number, head);
  };
  const options = {
    allowProviderDecision: true,
    observe(number) {
      providerCalls++;
      if (confirmed.has(number)) return { decision: 'POST_MERGE_VERIFIED' };
      if (number === 2311 && !primaryReady) return { decision: 'BLOCKED', phase: 'Repair' };
      const head = number === 2311 ? primaryHead : candidate;
      return { decision: 'CERTIFIED', candidate: head, base, risk: 'STANDARD',
        reviews: { owner: allowed.get(number) ? { candidate: allowed.get(number), base } : null } };
    },
    integrate(number, receipt) {
      providerCalls++;
      assert.equal(receipt.candidate, allowed.get(number));
      assert.ok(number !== 2313 || confirmed.has(2311));
      assert.ok(!confirmed.has(number));
      confirmed.add(number);
      contacts.push(number);
      return { decision: 'POST_MERGE_VERIFIED' };
    },
  };
  approve(2311, candidate);
  approve(2313, candidate);
  approve(2317, candidate);
  const chains = [[2311, 2313], [2317]];
  const first = await processReleaseQueue(chains, options);
  assert.deepEqual(first.chains[0].pending, [2313]);
  assert.deepEqual(contacts, [2317]);
  primaryReady = true;
  primaryHead = replacement;
  const stale = await processReleaseQueue(chains, options);
  assert.equal(stale.chains[0].results[0].requiresAuthorization, true);
  approve(2311, replacement);
  assert.equal((await processReleaseQueue(chains, options)).state, 'CONFIRMED');
  assert.deepEqual(contacts, [2317, 2311, 2313]);
  assert.equal(providerCalls, 10);
  assert.equal(ownerDecisions, 4);
  console.log(JSON.stringify({ scope: 'isolated-release-fixture', elapsedMilliseconds: +(
    performance.now() - start).toFixed(2), providerCalls, ownerDecisions, completedReleases: confirmed.size,
  duplicateMerges: contacts.length - confirmed.size }));
});

test('automated assurance binds the external evaluator, protected policy, test suite, candidate and evidence', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const outsideKey = generateKeyPairSync('ed25519').privateKey;
  const policyDigest = '1'.repeat(64), suiteDigest = '2'.repeat(64);
  const trustedPolicy = { cyborg_release: { automatedAssuranceAssessors: {
    evaluator: { publicKey: publicKey.export({ format: 'pem', type: 'spki' }), suiteDigest },
  } } };
  const receipt = { version: 1, assessor: 'evaluator', repository: 'eduworldkenya-sys/vibeschool',
    pullRequest: 2332, candidate, base, policyDigest, suiteDigest, runId: 'adversarial-1',
    evidenceDigest: '3'.repeat(64), result: 'PASS', issuedAt: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 1000).toISOString() };
  const envelope = (statement, key = privateKey) => {
    const bytes = JSON.stringify(statement);
    return { statement: bytes, signature: sign(null, Buffer.from(bytes), key).toString('base64') };
  };
  const scope = { policy: trustedPolicy, policyDigest, pullRequest: 2332, candidate, base, now };
  assert.deepEqual(verifyAutomatedAssurance(envelope(receipt), scope), receipt);
  assert.equal(verifyAutomatedAssurance(envelope(receipt, outsideKey), scope), null);
  assert.equal(verifyAutomatedAssurance(envelope(receipt), { ...scope, policy }), null);
  assert.equal(verifyAutomatedAssurance(envelope(receipt), { ...scope, now: now + 1000 }), null);
  for (const change of [
    { candidate: base }, { base: candidate }, { pullRequest: 2331 }, { policyDigest: '4'.repeat(64) },
    { suiteDigest: '5'.repeat(64) }, { evidenceDigest: 'garbage' }, { result: 'FAIL' },
    { expiresAt: new Date(now + 25 * 60 * 60 * 1000).toISOString() },
  ]) assert.equal(verifyAutomatedAssurance(envelope({ ...receipt, ...change }), scope), null);
});

test('a waiver must be explicit and stays separate from independent assurance', () => {
  const pull = { user: { id: 1 }, head: { sha: candidate }, base: { repo: { owner: { id: 1, type: 'User' } } } };
  const review = { id: 22, user: { id: 1 }, commit_id: candidate, state: 'COMMENTED',
    submitted_at: new Date(now).toISOString() };
  const scope = { pull, base, contributorIds: new Set(), reviewerCanAssure: () => false, now };
  const approve = `CYBORG RELEASE APPROVE ${candidate} ${base}`;
  const waiver = `CYBORG WAIVE INDEPENDENT ASSURANCE ${candidate} ${base}`;
  const assess = body => reviewDecisions({ ...scope, reviews: [{ ...review, body }] });
  assert.equal(assess(approve).waiver, null);
  assert.equal(assess(approve + '\n' + waiver).waiver, null);
  const result = assess([approve, waiver, 'Exact scope accepted by the owner.'].join('\n'));
  assert.equal(result.waiver.reviewId, 22);
  assert.equal(result.assurance, null);
  assert.equal(assess([approve, waiver.replace(base, candidate), 'wrong base'].join('\n')).waiver, null);
});

test('an explicitly authorized routine batch advances exact routine heads without per-PR reviews', async () => {
  const released = [];
  const result = await processReleaseQueue([[2311, 2313], [2332]], {
    routineBatch: true,
    observe: number => ({ decision: 'CERTIFIED', candidate, base, risk: number === 2332 ? 'PROTECTED' : 'STANDARD' }),
    integrate: async (number, expected) => {
      assert.deepEqual(expected, { candidate, base });
      released.push(number);
      return { decision: 'POST_MERGE_VERIFIED' };
    },
  });
  assert.deepEqual(released, [2311, 2313]);
  assert.equal(result.chains[1].state, 'WAITING');
});

test('documentation cannot bypass the always-required Agent Governance check', () => {
  assert.equal(evaluate({ runs: passed.slice(0, 3) }).decision, 'BLOCKED');
  assert.equal(evaluate({ runs: passed.map(run => run.path.endsWith('agent-governance.yml')
    ? { ...run, conclusion: 'failure' } : run) }).decision, 'BLOCKED');
  const workflow = readFileSync('.github/workflows/agent-governance.yml', 'utf8');
  assert.doesNotMatch(workflow.split('permissions:')[0], /paths(?:-ignore)?:/);
});
