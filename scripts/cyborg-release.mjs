import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual as equal } from 'node:util';

const repository = 'eduworldkenya-sys/vibeschool';
const endpoint = `repos/${repository}`;
const requiredContexts = ['Exact-current-main freshness', 'Control-plane adversarial regression',
  'Workflow recursion and privilege safety', 'Tier A/B impact and control-plane certification', 'Full Linux validation'];
const commonWorkflows = ['engineering-integration-gate.yml', 'engineering-control-plane.yml', 'typescript-build-gate.yml'];
const shaPattern = /^[0-9a-f]{40}$/;

export function releaseRisk(paths, policy) {
  const { documentation, standard, protectedPrefixes, protectedNames } = policy.cyborg_release;
  const criticalDomains = policy.security_domains.flatMap(domain => policy.domains[domain]);
  if (paths.some(path => {
    const name = path.toLowerCase();
    return protectedPrefixes.some(prefix => name.startsWith(prefix))
      || protectedNames.some(part => name.includes(part))
      || criticalDomains.some(part => name.includes(part.toLowerCase()));
  })) return 'PROTECTED';
  if (paths.every(path => documentation.some(prefix => path.startsWith(prefix)) && /\.(md|txt)$/i.test(path))) return 'DOCUMENTATION';
  if (paths.every(path => standard.some(prefix => path.startsWith(prefix)) && /\.(ts|tsx|js|mjs|css|md|txt)$/i.test(path))) return 'STANDARD';
  return 'PROTECTED';
}

function journalRows(bytes, mission) {
  let previous = 'GENESIS';
  return bytes.trimEnd().split('\n').map(line => {
    const { eventHash, ...event } = JSON.parse(line);
    if (event.missionId !== mission.missionId || event.runId !== mission.runId
      || event.prevHash !== previous || eventHash !== createHash('sha256').update(JSON.stringify(event)).digest('hex')) {
      throw new Error('Invalid journal chain');
    }
    previous = eventHash;
    return { ...event, eventHash };
  });
}

export function validateBookkeeping(paths, read, verifyEvidence, stagnation = {}) {
  const records = paths.filter(path => path.startsWith('.cyborg/'));
  if (!records.length) return [];
  const changed = new Set(records);
  const validated = [];
  const releases = new Map();
  try {
    for (const path of records) {
      const identity = /^\.cyborg\/journal\/(CYBORG-\d{14}-[a-f0-9]{6})\.ndjson$/.exec(path)?.[1];
      if (!identity) continue;
      const missionPath = `.cyborg/missions/${identity}.json`;
      if (!changed.has(missionPath)) return [];
      const before = JSON.parse(read('base', missionPath));
      const after = JSON.parse(read('head', missionPath));
      const oldJournal = read('base', path);
      const nextJournal = read('head', path);
      if (before.missionId !== identity || before.journalPath !== path || !oldJournal.endsWith('\n')
        || !nextJournal.startsWith(oldJournal) || !nextJournal.endsWith('\n')) return [];
      const oldRows = journalRows(oldJournal, before);
      const rows = journalRows(nextJournal, before);
      const added = rows.slice(oldRows.length);
      if (!added.length || oldRows.at(-1).eventHash !== before.lastJournalHash) return [];
      const expected = structuredClone(before);
      for (const event of added) {
        if (event.state !== before.state || event.headSha !== before.headSha || !Number.isFinite(Date.parse(event.timestamp))) return [];
        if (event.action === 'EVIDENCE_RECORDED') {
          const evidence = after.evidence.find(item => item.id === event.evidenceId);
          const requirement = expected.requirements.find(item => item.id === event.requirementId);
          if (!evidence || !requirement || requirement.state !== 'PASS' || requirement.minimumEvidenceGrade !== 'E5'
            || !/exact_head_ci|required_checks/.test(requirement.id) || !shaPattern.test(before.headSha)
            || typeof evidence.id !== 'string' || !Number.isFinite(Date.parse(evidence.createdAt))
            || !equal(evidence.provenance, {})
            || Object.keys(evidence).some(key => !['id', 'headSha', 'createdAt', 'fresh', 'producer', 'independent',
              'provenance', 'requirementId', 'kind', 'result', 'grade', 'source'].includes(key))
            || expected.evidence.some(item => item.id === evidence.id)
            || event.result !== 'PASS' || event.grade !== 'E5' || evidence.kind !== 'exact-head-ci'
            || evidence.independent !== false || evidence.fresh !== true || evidence.invalidatedAt
            || evidence.result !== 'PASS' || evidence.grade !== event.grade || evidence.source !== event.source
            || evidence.requirementId !== event.requirementId || evidence.headSha !== before.headSha
            || !verifyEvidence(evidence)) return [];
          expected.evidence.push(evidence);
          requirement.evidenceIds.push(evidence.id);
        } else if (event.action === 'REPAIR_ATTEMPT') {
          const fingerprint = event.failureFingerprint;
          if (typeof fingerprint !== 'string' || !fingerprint || ['__proto__', 'constructor', 'prototype'].includes(fingerprint)) return [];
          const prior = expected.attempts[fingerprint] ?? { count: 0, strategies: [] };
          const attempt = prior.count + 1;
          const strategy = stagnation.escalation?.[attempt - 1];
          if (!strategy || attempt >= stagnation.sameFailureFingerprintThreshold || event.result !== 'RETRY'
            || event.attempt !== attempt || event.strategy !== strategy) return [];
          expected.attempts[fingerprint] = { count: attempt, strategy, strategies: [...prior.strategies, strategy] };
        } else if (event.action === 'SCOPE_LEASE_RELEASED') {
          if (before.state !== 'COMPLETE' || !before.completedAt || event.result !== 'PASS'
            || event.reason !== 'verified-completion' || releases.has(identity)
            || !oldRows.some(row => row.action === 'COMPLETION_GATE' && row.result === 'PASS'
              && row.state === 'COMPLETE' && row.headSha === before.headSha)) return [];
          expected.scope.activeMutationPaths = [];
          releases.set(identity, event);
        } else {
          return [];
        }
        expected.updatedAt = event.timestamp;
        expected.lastJournalHash = event.eventHash;
      }
      if (!equal(expected, after)) return [];
      validated.push(path, missionPath);
    }
    const registry = '.cyborg/leases.json';
    if (changed.has(registry)) {
      const original = JSON.parse(read('base', registry));
      const next = JSON.parse(read('head', registry));
      if (!releases.size || original.length !== next.length) return [];
      const registryRevision = createHash('sha256').update(read('head', registry)).digest('hex');
      const consumed = new Set();
      for (const [i, row] of original.entries()) {
        if (equal(row, next[i])) continue;
        const event = releases.get(row.missionId);
        const release = next[i];
        if (!event || consumed.has(row.missionId) || row.releasedAt !== null || row.runId !== event.runId
          || !equal(row.paths, event.paths) || event.registryRevision !== registryRevision
          || !Number.isFinite(Date.parse(release.releasedAt)) || release.releasedAt < row.acquiredAt
          || release.releasedAt > event.timestamp
          || !equal(release, { ...row, releasedAt: release.releasedAt, releaseReason: 'verified-completion' })) return [];
        consumed.add(row.missionId);
      }
      if (consumed.size !== releases.size) return [];
      validated.push(registry);
    } else if (releases.size) {
      return [];
    }
    return validated.length === records.length ? validated : [];
  } catch {
    return [];
  }
}

export function assessRelease({ candidate, base, paths, policy, runs, mergeable, sensitiveContent = false, bookkeeping = [], now = Date.now() }) {
  const reasons = [];
  if (!shaPattern.test(candidate) || !shaPattern.test(base) || !paths.length) reasons.push('Invalid or empty release scope');
  if (mergeable !== true) reasons.push('GitHub has not confirmed mergeability');
  const contentPaths = paths.filter(path => !bookkeeping.includes(path));
  const scope = contentPaths.length ? releaseRisk(contentPaths, policy) : 'STANDARD';
  const risk = sensitiveContent ? 'PROTECTED' : bookkeeping.length && scope === 'DOCUMENTATION' ? 'STANDARD' : scope;
  const required = risk === 'DOCUMENTATION' ? commonWorkflows : [...commonWorkflows, 'agent-governance.yml'];
  for (const workflow of required) {
    const run = runs.find(item => item.path === `.github/workflows/${workflow}`);
    if (!validRun(run, candidate, now)) reasons.push(`Missing fresh exact-head success: ${workflow}`);
  }
  for (const run of runs) {
    if (!required.some(workflow => run.path === `.github/workflows/${workflow}`)
      && run.conclusion !== 'skipped' && !validRun(run, candidate, now)) {
      reasons.push(`Unresolved applicable Actions run: ${run.path}`);
    }
  }
  if (risk === 'PROTECTED') reasons.push('Protected scope requires the existing independent assurance and authorization process');
  return { decision: reasons.length ? 'BLOCKED' : 'CERTIFIED', candidate, base, risk, required, reasons };
}

function validRun(run, candidate, now) {
  if (!run) return false;
  const age = now - Date.parse(run.updated_at);
  return run.head_sha === candidate && run.event === 'pull_request'
    && run.status === 'completed' && run.conclusion === 'success'
    && age >= 0 && age <= 24 * 60 * 60 * 1000;
}

function command(file, args) {
  return execFileSync(file, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trimEnd();
}

function api(path, ...args) {
  return JSON.parse(command('gh', ['api', path, ...args]));
}

function git(...args) {
  return command('git', args);
}

function branchHead() {
  return api(`${endpoint}/git/ref/heads/main`).object.sha;
}

function printDecision(payload) {
  const digest = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  console.log(JSON.stringify({ ...payload, digest }, null, 2));
}

function routineMergeSupported(risk) {
  const required = risk === 'STANDARD' ? [...requiredContexts, 'Agent Governance'] : requiredContexts;
  try {
    const branch = api(`${endpoint}/branches/main/protection`);
    const protection = branch.required_status_checks;
    const names = new Set(protection?.checks?.filter(check => check.app_id === 15368).map(check => check.context));
    if (branch.enforce_admins?.enabled === true && protection?.strict === true
      && required.every(check => names.has(check))) return true;
  } catch {
    // Ruleset reads work with repository credentials that cannot read classic protection.
  }
  try {
    const rules = api(`${endpoint}/rules/branches/main`);
    return rules.some(rule => {
      if (rule.type !== 'required_status_checks' || rule.parameters?.strict_required_status_checks_policy !== true) return false;
      const names = new Set(rule.parameters.required_status_checks
        .filter(check => check.integration_id === 15368).map(check => check.context));
      if (!required.every(check => names.has(check))) return false;
      const ruleset = api(`${endpoint}/rulesets/${rule.ruleset_id}`);
      return ruleset.enforcement === 'active' && ruleset.bypass_actors?.length === 0;
    });
  } catch {
    return false;
  }
}

export function runPullRequestRelease(args) {
  const [number, operation = '--assess', ...extra] = args;
  if (!/^[1-9][0-9]*$/.test(number ?? '') || !['--assess', '--merge'].includes(operation) || extra.length) {
    throw new Error('Usage: cyborg-certify.mjs --pull-request <number> [--assess|--merge]');
  }
  const pull = api(`${endpoint}/pulls/${number}`);
  if (pull.state !== 'open' || pull.draft || pull.base.ref !== 'main' || pull.base.repo.full_name !== repository
    || !shaPattern.test(pull.head.sha)) throw new Error('The candidate must be an open, ready pull request into VibeSchool main');
  const candidate = pull.head.sha;
  const base = branchHead();
  if (!shaPattern.test(base) || git('rev-parse', 'HEAD') !== base || git('status', '--porcelain')) {
    throw new Error('Run the release gate from a clean checkout of current protected main');
  }
  git('fetch', '--no-tags', `https://github.com/${repository}.git`, `refs/pull/${number}/head`);
  if (git('rev-parse', 'FETCH_HEAD') !== candidate) throw new Error('Candidate head changed');
  git('merge-base', '--is-ancestor', base, candidate);
  const paths = git('diff', '--name-only', '--no-renames', '-z', base, candidate).split('\0').filter(Boolean);
  const diffSummary = git('diff', '--summary', '--no-renames', base, candidate);
  const specialMode = /(?:mode change|create mode (?!100644)|delete mode (?!100644))/.test(diffSummary);
  const patch = git('diff', '--unified=0', '--no-ext-diff', '--no-textconv', base, candidate, '--',
    'app/', 'components/', 'lib/', 'src/');
  const authorityTerms = /\b(?:authorize|authorization|authenticate|authentication|isAdmin|hasRole|requireRole|service_role|supabase|payment|secret|process\.env|cookieStore|session|tenant|permission|privilege|middleware)\b/i;
  const sensitiveContent = patch.split('\n').some(line =>
    /^[+-](?![+-])/.test(line) && authorityTerms.test(line));
  const policyPath = '.github/control-plane/policy.json';
  const rawPolicy = readFileSync(policyPath);
  const policy = JSON.parse(rawPolicy);
  const { total_count: count, workflow_runs: providerRuns } = api(
    `${endpoint}/actions/runs?head_sha=${candidate}&event=pull_request&per_page=100`,
  );
  if (count > providerRuns.length) throw new Error('Actions inventory exceeds the verified page');
  const byWorkflow = new Map();
  for (const run of providerRuns.sort((a, b) => b.id - a.id)) {
    if (run.head_sha === candidate && run.head_branch === pull.head.ref
      && run.head_repository?.full_name === pull.head.repo?.full_name && !byWorkflow.has(run.path)) {
      byWorkflow.set(run.path, run);
    }
  }
  const runs = [...byWorkflow.values()];
  const bookkeeping = validateBookkeeping(paths,
    (revision, path) => execFileSync('git', ['show', `${revision === 'base' ? base : candidate}:${path}`], { encoding: 'utf8' }),
    evidence => {
      const id = /^https:\/\/github\.com\/eduworldkenya-sys\/vibeschool\/actions\/runs\/([1-9]\d*)$/.exec(evidence.source)?.[1];
      if (!id || evidence.producer !== 'GitHub Actions') return false;
      const run = api(`${endpoint}/actions/runs/${id}`);
      return String(run.id) === id && commonWorkflows.some(file => run.path === `.github/workflows/${file}`)
        && run.head_repository?.full_name === repository && validRun(run, evidence.headSha, Date.now());
    }, JSON.parse(readFileSync('docs/ai-governance/CYBORG_AGENT_KERNEL.json')).stagnation);
  const result = assessRelease({ candidate, base, paths, policy, runs, mergeable: pull.mergeable, sensitiveContent, bookkeeping });
  if (specialMode) {
    result.decision = 'BLOCKED';
    result.reasons.push('Executable, symbolic link, submodule or other non-regular file change requires protected review');
  }
  const record = {
    ...result, repository, pullRequest: Number(number), paths, bookkeeping,
    policyDigest: createHash('sha256').update(rawPolicy).digest('hex'),
    observedAt: new Date().toISOString(),
    evidence: runs.map(({ id, run_attempt, path, head_sha, conclusion, updated_at }) =>
      ({ id, run_attempt, path, head_sha, conclusion, updated_at, producer: 'GitHub Actions' })),
  };
  printDecision(record);
  if (result.decision !== 'CERTIFIED') return false;
  if (operation !== '--merge') return true;
  if (!routineMergeSupported(result.risk)) throw new Error('Automatic merge requires observable strict current-main protection with the freshness check');
  const fresh = api(`${endpoint}/pulls/${number}`);
  if (fresh.head.sha !== candidate || fresh.state !== 'open' || fresh.draft || branchHead() !== base) {
    throw new Error('Release evidence became stale before merge');
  }
  const merged = api(`${endpoint}/pulls/${number}/merge`, '--method', 'PUT', '-f', `sha=${candidate}`, '-f', 'merge_method=merge');
  if (!merged.merged || !shaPattern.test(merged.sha)) throw new Error('GitHub did not confirm merge');
  const integrated = api(`${endpoint}/git/commits/${merged.sha}`);
  const target = api(`${endpoint}/git/commits/${candidate}`);
  const main = branchHead();
  const lineage = api(`${endpoint}/compare/${merged.sha}...${main}`);
  const verified = integrated.parents.map(parent => parent.sha).join(' ') === `${base} ${candidate}`
    && integrated.tree.sha === target.tree.sha && ['identical', 'ahead'].includes(lineage.status);
  let deployment = { status: 'UNVERIFIED' };
  if (verified) {
    const deployments = api(`${endpoint}/deployments?sha=${merged.sha}&environment=Production&per_page=100`);
    const latest = deployments.find(item => item.sha === merged.sha && item.environment === 'Production');
    if (latest) {
      const [status] = api(`${endpoint}/deployments/${latest.id}/statuses?per_page=1`);
      deployment = { status: status?.state ?? 'UNVERIFIED', id: latest.id, sha: latest.sha };
    }
  }
  printDecision({ ...record, decision: verified ? 'POST_MERGE_VERIFIED' : 'POST_MERGE_BLOCKED',
    mergeSha: merged.sha, main, deployment });
  return verified;
}
