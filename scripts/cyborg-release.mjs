import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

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

export function assessRelease({ candidate, base, paths, policy, runs, mergeable, sensitiveContent = false, now = Date.now() }) {
  const reasons = [];
  if (!shaPattern.test(candidate) || !shaPattern.test(base) || !paths.length) reasons.push('Invalid or empty release scope');
  if (mergeable !== true) reasons.push('GitHub has not confirmed mergeability');
  const risk = sensitiveContent ? 'PROTECTED' : releaseRisk(paths, policy);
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
  try {
    const branch = api(`${endpoint}/branches/main/protection`);
    const protection = branch.required_status_checks;
    if (branch.enforce_admins?.enabled !== true || !protection) return false;
    const checkNames = new Set([...(protection.contexts ?? []), ...(protection.checks ?? []).map(check => check.context)]);
    const required = risk === 'STANDARD' ? [...requiredContexts, 'Agent Governance'] : requiredContexts;
    return protection.strict === true && required.every(check => checkNames.has(check));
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
  const result = assessRelease({ candidate, base, paths, policy, runs, mergeable: pull.mergeable, sensitiveContent });
  if (specialMode) {
    result.decision = 'BLOCKED';
    result.reasons.push('Executable, symbolic link, submodule or other non-regular file change requires protected review');
  }
  const record = {
    ...result, repository, pullRequest: Number(number), paths,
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
