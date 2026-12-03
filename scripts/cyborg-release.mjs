import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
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

export function createGitHubApi({ run = spawnSync, env = process.env } = {}) {
  let restReads = false;
  return function request(path, ...args) {
    if (!path.startsWith(endpoint + '/') || /[\r\n]/.test(path)) throw new Error('Unexpected GitHub resource');
    if (!restReads || args.length) {
      const cli = run('gh', ['api', '--hostname', 'github.com', path, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
      if (cli.status === 0) return JSON.parse(cli.stdout);
      const unavailable = cli.error?.code === 'ENOENT' ||
        /not logged in|gh auth login|connection refused|connection reset|timed out|could not resolve/i.test(cli.stderr ?? '');
      // Never retry a mutation, or switch identities following an authorization denial.
      if (args.length || !unavailable || /HTTP (401|403|404)/i.test(cli.stderr ?? '')) {
        throw new Error('GitHub CLI request failed for ' + path);
      }
    }
    const token = env.GH_TOKEN || env.GITHUB_TOKEN;
    if (!/^[a-zA-Z0-9_-]+$/.test(token ?? '')) throw new Error('No authenticated GitHub read transport available');
    const rest = run('curl', ['--disable', '--config', '-', '--silent', '--show-error', '--fail',
      '--proto', '=https', '--connect-timeout', '10', '--max-time', '30', 'https://api.github.com/' + path], {
      encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
      input: 'header = "Authorization: Bearer ' + token + '"\nheader = "Accept: application/vnd.github+json"\n',
    });
    if (rest.status !== 0) throw new Error('Authenticated GitHub REST request failed for ' + path);
    restReads = true;
    return JSON.parse(rest.stdout);
  };
}

const api = createGitHubApi();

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

const lane = { DOCUMENTATION: 'FAST', STANDARD: 'STANDARD', PROTECTED: 'PROTECTED' };

function verifyIntegration(mergeSha, candidate, expectedBase) {
  const integrated = api(`${endpoint}/git/commits/${mergeSha}`);
  const target = api(`${endpoint}/git/commits/${candidate}`);
  const main = branchHead();
  const lineage = api(`${endpoint}/compare/${mergeSha}...${main}`);
  const parents = integrated.parents.map(parent => parent.sha);
  const verified = parents.length === 2 && shaPattern.test(parents[0]) &&
    (!expectedBase || parents[0] === expectedBase) && parents[1] === candidate &&
    integrated.tree.sha === target.tree.sha && ['identical', 'ahead'].includes(lineage.status);
  return { verified, main };
}

// Re-read the provider on every invocation. The caller supplies ordering, never
// proof of a merge or a substitute for the canonical release decision.
export async function sequenceReleases(numbers, { observe, integrate, approvals = [], allowProviderDecision = false, routineBatch = false }) {
  if (!numbers.length || numbers.some(number => !/^[1-9][0-9]*$/.test(String(number))) ||
      new Set(numbers.map(String)).size !== numbers.length) throw new Error('Supply unique ordered pull request numbers');
  const results = [];
  for (const number of numbers) {
    const observed = await observe(number);
    if (observed.decision === 'POST_MERGE_VERIFIED') {
      results.push({ ...observed, pullRequest: Number(number), phase: 'Confirm' });
      continue;
    }
    const providerApproval = observed.reviews?.owner;
    const approved = (routineBatch && ['STANDARD', 'DOCUMENTATION'].includes(observed.risk) &&
      shaPattern.test(observed.candidate) && shaPattern.test(observed.base)) || (allowProviderDecision && providerApproval && providerApproval?.candidate === observed.candidate &&
      providerApproval?.base === observed.base) || approvals.some(grant => grant.pullRequest === Number(number) &&
      grant.candidate === observed.candidate && grant.base === observed.base);
    if (observed.decision === 'CERTIFIED' && observed.risk !== 'PROTECTED' && integrate && approved) {
      const integrated = await integrate(number, { candidate: observed.candidate, base: observed.base });
      results.push({ ...integrated, pullRequest: Number(number), phase: 'Confirm' });
      if (integrated.decision === 'POST_MERGE_VERIFIED') continue;
    } else {
      results.push({ ...observed, pullRequest: Number(number), phase: observed.phase || 'Release',
        requiresAuthorization: observed.decision === 'CERTIFIED' && !approved });
    }
    return { state: 'WAITING', results, pending: numbers.slice(results.length).map(Number) };
  }
  return { state: 'CONFIRMED', results, pending: [] };
}

export function selectProviderRuns(providerRuns, pull, base) {
  const byWorkflow = new Map();
  for (const run of [...providerRuns].sort((a, b) => b.id - a.id || b.run_attempt - a.run_attempt)) {
    if (run.head_sha !== pull.head.sha || run.head_branch !== pull.head.ref ||
        run.head_repository?.full_name !== pull.head.repo?.full_name || byWorkflow.has(run.path)) continue;
    if (base && !run.pull_requests?.some(link => link.number === pull.number &&
        link.base?.repo?.id === pull.base.repo.id && link.base.ref === pull.base.ref && link.base.sha === base)) continue;
    byWorkflow.set(run.path, run);
  }
  return [...byWorkflow.values()];
}

export function reviewDecisions({ pull, base, reviews, contributorIds, reviewerCanAssure, now = Date.now() }) {
  const owner = pull.base.repo.owner;
  const head = pull.head.sha;
  const decisions = { owner: null, assurance: null, waiver: null };
  if (!shaPattern.test(head) || !shaPattern.test(base) || !Number.isSafeInteger(owner?.id)) return decisions;
  const contract = `${head} ${base}`;
  const latest = new Map();
  for (const review of [...reviews].sort((a, b) => b.id - a.id)) {
    if (!Number.isSafeInteger(review.user?.id) || review.state === 'PENDING' || latest.has(review.user.id)) continue;
    latest.set(review.user.id, review);
  }
  for (const [id, review] of latest) {
    const age = now - Date.parse(review.submitted_at);
    if (review.commit_id !== head || !(age >= 0 && age <= 24 * 60 * 60 * 1000)) continue;
    const receipt = { reviewId: review.id, actorId: id, candidate: head, base };
    if (id === owner.id && owner.type === 'User' && ['APPROVED', 'COMMENTED'].includes(review.state)) {
      const lines = review.body?.trim().split(/\r?\n/);
      if (lines?.[0] === 'CYBORG RELEASE APPROVE ' + contract) decisions.owner = receipt;
      if (lines?.[0] === 'CYBORG RELEASE APPROVE ' + contract &&
          lines[1] === 'CYBORG WAIVE INDEPENDENT ASSURANCE ' + contract && lines.slice(2).join(' ').trim()) {
        decisions.waiver = { ...receipt, reason: lines.slice(2).join(' ').trim() };
      }
    }
    if (id !== owner.id && id !== pull.user?.id && !contributorIds.has(id) &&
        review.state === 'APPROVED' && review.body?.trim() === 'CYBORG INDEPENDENT ASSURANCE PASS ' + contract &&
        reviewerCanAssure(review.user)) decisions.assurance ??= receipt;
  }
  return decisions;
}

// The trust configuration is read from protected main, and can only name keys
// held by a separately governed evaluator. Candidate-supplied keys have no authority.
export function verifyAutomatedAssurance(envelope, { policy, policyDigest, pullRequest, candidate, base, now = Date.now() }) {
  const digest = /^[0-9a-f]{64}$/;
  try {
    const { statement, signature } = envelope;
    if (typeof statement !== 'string' || statement.length > 4096 || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) return null;
    const receipt = JSON.parse(statement);
    if (receipt.version !== 1 || receipt.repository !== repository || receipt.pullRequest !== pullRequest ||
        receipt.candidate !== candidate || receipt.base !== base || receipt.policyDigest !== policyDigest ||
        !shaPattern.test(candidate) || !shaPattern.test(base) || !digest.test(policyDigest) ||
        receipt.result !== 'PASS' || !digest.test(receipt.evidenceDigest) ||
        typeof receipt.runId !== 'string' || !/^[a-z0-9_.:-]{1,120}$/i.test(receipt.runId)) return null;
    const issued = Date.parse(receipt.issuedAt);
    const expires = Date.parse(receipt.expiresAt);
    if (!(issued <= now && now < expires && expires - issued <= 24 * 60 * 60 * 1000)) return null;
    if (typeof receipt.assessor !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(receipt.assessor)) return null;
    const assessors = policy.cyborg_release.automatedAssuranceAssessors || {};
    if (!Object.hasOwn(assessors, receipt.assessor)) return null;
    const trusted = assessors[receipt.assessor];
    if (!digest.test(trusted.suiteDigest) || receipt.suiteDigest !== trusted.suiteDigest) return null;
    const key = createPublicKey(trusted.publicKey);
    if (key.asymmetricKeyType !== 'ed25519' ||
        !verify(null, Buffer.from(statement), key, Buffer.from(signature, 'base64'))) return null;
    return receipt;
  } catch {
    return null;
  }
}

function readReviewDecisions(pull, base, risk) {
  const resource = `${endpoint}/pulls/${pull.number}`;
  const reviews = api(resource + '/reviews?per_page=100');
  if (reviews.length === 100) return { owner: null, assurance: null, waiver: null };
  const possibleAssessor = risk === 'PROTECTED' && reviews.some(review =>
    review.state === 'APPROVED' && review.commit_id === pull.head.sha &&
    review.body?.trim() === `CYBORG INDEPENDENT ASSURANCE PASS ${pull.head.sha} ${base}`);
  const commits = possibleAssessor ? api(resource + '/commits?per_page=100') : [];
  const attributable = commits.length > 0 && commits.length < 100 &&
    commits.every(commit => Number.isSafeInteger(commit.author?.id) && Number.isSafeInteger(commit.committer?.id));
  return reviewDecisions({ pull, base, reviews,
    contributorIds: new Set(commits.flatMap(commit => [commit.author?.id, commit.committer?.id])),
    reviewerCanAssure: user => {
      if (!attributable || !/^[a-z0-9][a-z0-9-]*$/i.test(user.login ?? '')) return false;
      const access = api(`${endpoint}/collaborators/${user.login}/permission`);
      return access.user?.id === user.id && ['maintain', 'admin'].includes(access.role_name);
    },
  });
}

export async function processReleaseQueue(chains, options) {
  const numbers = chains.flat().map(String);
  if (!chains.length || chains.some(chain => !chain.length) || numbers.some(number => !/^[1-9][0-9]*$/.test(number)) ||
      new Set(numbers).size !== numbers.length) {
    throw new Error('Supply disjoint ordered release chains');
  }
  const results = [];
  for (const chain of chains) {
    try {
      results.push(await sequenceReleases(chain, options));
    } catch (error) {
      results.push({ state: 'WAITING', results: [], pending: chain.map(Number), reason: error.message });
    }
  }
  return { state: results.every(item => item.state === 'CONFIRMED') ? 'CONFIRMED' : 'WAITING', chains: results };
}

export function runReleaseQueue(chains, { authorizeMerge = false, routineBatch = false, assurance } = {}) {
  if (routineBatch && !authorizeMerge) throw new Error('Routine authorization requires an authorized queue');
  const trustedHead = authorizeMerge ? branchHead() : null;
  if (trustedHead && (git('rev-parse', 'HEAD') !== trustedHead || git('status', '--porcelain'))) {
    throw new Error('Start authorized execution from clean current protected main');
  }
  return processReleaseQueue(chains, {
    observe: number => runPullRequestRelease([String(number)], { shadow: true, review: true, assurance }),
    allowProviderDecision: authorizeMerge,
    routineBatch,
    integrate: authorizeMerge ? (number, expected) => runPullRequestRelease([String(number), '--merge-authorized'],
      { expected, trustedHead, routineBatch }) : undefined,
  });
}

export function runReleaseShadow(numbers) {
  return sequenceReleases(numbers, { observe: number => runPullRequestRelease([String(number)], { shadow: true }) });
}

export function runPullRequestRelease(args, { shadow = false, review = false, expected, trustedHead, routineBatch = false, assurance } = {}) {
  const [number, operation = '--assess', ...extra] = args;
  if (!/^[1-9][0-9]*$/.test(number ?? '') || !['--assess', '--merge', '--merge-authorized'].includes(operation) || extra.length) {
    throw new Error('Usage: cyborg-certify.mjs --pull-request <number> [--assess|--merge|--merge-authorized]');
  }
  if (routineBatch && (!expected || !trustedHead || operation !== '--merge-authorized')) throw new Error('Invalid routine batch context');
  if (shadow && operation !== '--assess') throw new Error('Shadow mode is read-only');
  const pull = api(`${endpoint}/pulls/${number}`);
  if (shadow && pull.merged && pull.base.ref === 'main' && pull.base.repo.full_name === repository &&
      shaPattern.test(pull.merge_commit_sha) && shaPattern.test(pull.head.sha)) {
    const { verified, main } = verifyIntegration(pull.merge_commit_sha, pull.head.sha);
    return { decision: verified ? 'POST_MERGE_VERIFIED' : 'POST_MERGE_BLOCKED', candidate: pull.head.sha,
      mergeSha: pull.merge_commit_sha, main, phase: 'Confirm' };
  }
  if (shadow && (pull.state !== 'open' || pull.draft)) {
    return { decision: 'WAITING_FOR_OPEN_READY_PR', candidate: pull.head.sha, phase: 'Execute' };
  }
  if (pull.state !== 'open' || pull.draft || pull.base.ref !== 'main' || pull.base.repo.full_name !== repository
    || !shaPattern.test(pull.head.sha)) throw new Error('The candidate must be an open, ready pull request into VibeSchool main');
  const candidate = pull.head.sha;
  const base = branchHead();
  if (expected && (candidate !== expected.candidate || base !== expected.base)) {
    return { decision: 'WAITING_FOR_RECONCILIATION', candidate, base, phase: 'Understand' };
  }
  const providerBase = shadow || Boolean(trustedHead);
  if (!shaPattern.test(base) || (!providerBase && (git('rev-parse', 'HEAD') !== base || git('status', '--porcelain')))) {
    throw new Error('Run the release gate from a clean checkout of current protected main');
  }
  if (providerBase) {
    git('fetch', '--no-tags', '--no-write-fetch-head', `https://github.com/${repository}.git`, base, candidate);
    try {
      git('merge-base', '--is-ancestor', base, candidate);
    } catch (error) {
      if (error.status !== 1) throw error;
      return { decision: 'WAITING_FOR_CURRENT_BASE', candidate, base, phase: 'Execute' };
    }
  } else {
    git('fetch', '--no-tags', `https://github.com/${repository}.git`, `refs/pull/${number}/head`);
    if (git('rev-parse', 'FETCH_HEAD') !== candidate) throw new Error('Candidate head changed');
    git('merge-base', '--is-ancestor', base, candidate);
  }
  if (trustedHead && (git('rev-parse', 'HEAD') !== trustedHead || git('status', '--porcelain') ||
      git('diff', '--name-only', trustedHead, base, '--', 'scripts/cyborg-release.mjs',
        'scripts/cyborg-certify.mjs', '.github/control-plane/', 'docs/ai-governance/'))) {
    throw new Error('Trusted execution checkout or release policy changed during queue processing');
  }
  const paths = git('diff', '--name-only', '--no-renames', '-z', base, candidate).split('\0').filter(Boolean);
  const diffSummary = git('diff', '--summary', '--no-renames', base, candidate);
  const specialMode = /(?:mode change|create mode (?!100644)|delete mode (?!100644))/.test(diffSummary);
  const patch = git('diff', '--unified=0', '--no-ext-diff', '--no-textconv', base, candidate, '--',
    'app/', 'components/', 'lib/', 'src/');
  const authorityTerms = /\b(?:authorize|authorization|authenticate|authentication|isAdmin|hasRole|requireRole|service_role|supabase|payment|secret|process\.env|cookieStore|session|tenant|permission|privilege|middleware)\b/i;
  const sensitiveContent = patch.split('\n').some(line =>
    /^[+-](?![+-])/.test(line) && authorityTerms.test(line));
  const policyPath = '.github/control-plane/policy.json';
  const rawPolicy = providerBase ? Buffer.from(git('show', `${base}:${policyPath}`) + '\n') : readFileSync(policyPath);
  const policy = JSON.parse(rawPolicy);
  const { total_count: count, workflow_runs: providerRuns } = api(
    `${endpoint}/actions/runs?head_sha=${candidate}&event=pull_request&per_page=100`,
  );
  if (count > providerRuns.length) throw new Error('Actions inventory exceeds the verified page');
  const runs = selectProviderRuns(providerRuns, pull, shadow || operation === '--merge-authorized' ? base : undefined);
  const bookkeeping = validateBookkeeping(paths,
    (revision, path) => execFileSync('git', ['show', `${revision === 'base' ? base : candidate}:${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    evidence => {
      const id = /^https:\/\/github\.com\/eduworldkenya-sys\/vibeschool\/actions\/runs\/([1-9]\d*)$/.exec(evidence.source)?.[1];
      if (!id || evidence.producer !== 'GitHub Actions') return false;
      const run = api(`${endpoint}/actions/runs/${id}`);
      return String(run.id) === id && commonWorkflows.some(file => run.path === `.github/workflows/${file}`)
        && run.head_repository?.full_name === repository && validRun(run, evidence.headSha, Date.now());
    }, JSON.parse(providerBase ? git('show', `${base}:docs/ai-governance/CYBORG_AGENT_KERNEL.json`) :
      readFileSync('docs/ai-governance/CYBORG_AGENT_KERNEL.json')).stagnation);
  const result = assessRelease({ candidate, base, paths, policy, runs, mergeable: pull.mergeable, sensitiveContent, bookkeeping });
  if (specialMode) {
    result.decision = 'BLOCKED';
    result.reasons.push('Executable, symbolic link, submodule or other non-regular file change requires protected review');
  }
  const record = {
    ...result, lane: lane[result.risk], repository, pullRequest: Number(number), paths, bookkeeping,
    policyDigest: createHash('sha256').update(rawPolicy).digest('hex'),
    observedAt: new Date().toISOString(),
    evidence: runs.map(({ id, run_attempt, path, head_sha, conclusion, updated_at }) =>
      ({ id, run_attempt, path, head_sha, conclusion, updated_at, producer: 'GitHub Actions' })),
  };
  if (review || operation === '--merge-authorized' && !routineBatch) {
    record.reviews = readReviewDecisions(pull, base, result.risk);
  }
  if (routineBatch && result.risk !== 'PROTECTED') record.authorization = 'OPERATOR_AUTHORIZED_ROUTINE_BATCH';
  if (result.risk === 'PROTECTED' && assurance) {
    record.automatedAssurance = verifyAutomatedAssurance(assurance, { policy, policyDigest: record.policyDigest,
      pullRequest: Number(number), candidate, base });
  }
  if (shadow) {
    const fresh = api(`${endpoint}/pulls/${number}`);
    if (fresh.head.sha !== candidate || fresh.state !== 'open' || fresh.draft || branchHead() !== base) {
      return { decision: 'WAITING_FOR_RECONCILIATION', candidate, base, phase: 'Understand' };
    }
    const failedRuns = runs.filter(run => ['failure', 'timed_out', 'cancelled', 'action_required'].includes(run.conclusion));
    const phase = failedRuns.length ? 'Repair'
      : result.risk === 'PROTECTED' || result.decision === 'CERTIFIED' ? 'Release' : 'Verify';
    return { ...record, phase };
  }
  if (!expected) printDecision(record);
  if (expected && (result.decision !== 'CERTIFIED' || !routineBatch && !record.reviews?.owner)) return record;
  if (result.decision !== 'CERTIFIED') return false;
  if (operation === '--assess') return true;
  if (operation === '--merge-authorized' && !routineBatch && !record.reviews.owner) {
    throw new Error('An exact-candidate GitHub owner decision is required');
  }
  if (!routineMergeSupported(result.risk)) throw new Error('Automatic merge requires observable strict current-main protection with the freshness check');
  const fresh = api(`${endpoint}/pulls/${number}`);
  if (fresh.head.sha !== candidate || fresh.state !== 'open' || fresh.draft || branchHead() !== base) {
    throw new Error('Release evidence became stale before merge');
  }
  if (operation === '--merge-authorized' && !routineBatch &&
      readReviewDecisions(fresh, base, result.risk).owner?.reviewId !== record.reviews.owner.reviewId) {
    throw new Error('The GitHub owner decision changed before merge');
  }
  if (operation === '--merge-authorized' && branchHead() !== base) {
    if (expected) return { decision: 'WAITING_FOR_RECONCILIATION', candidate, base, phase: 'Understand' };
    throw new Error('Protected main changed during decision refresh');
  }
  const merged = api(`${endpoint}/pulls/${number}/merge`, '--method', 'PUT', '-f', `sha=${candidate}`, '-f', 'merge_method=merge');
  if (!merged.merged || !shaPattern.test(merged.sha)) throw new Error('GitHub did not confirm merge');
  const { main, verified } = verifyIntegration(merged.sha, candidate, base);
  let deployment = { status: 'UNVERIFIED' };
  if (verified) {
    const deployments = api(`${endpoint}/deployments?sha=${merged.sha}&environment=Production&per_page=100`);
    const latest = deployments.find(item => item.sha === merged.sha && item.environment === 'Production');
    if (latest) {
      const [status] = api(`${endpoint}/deployments/${latest.id}/statuses?per_page=1`);
      deployment = { status: status?.state ?? 'UNVERIFIED', id: latest.id, sha: latest.sha };
    }
  }
  const confirmation = { ...record, decision: verified ? 'POST_MERGE_VERIFIED' : 'POST_MERGE_BLOCKED',
    mergeSha: merged.sha, main, deployment };
  if (expected) return confirmation;
  printDecision(confirmation);
  return verified;
}
