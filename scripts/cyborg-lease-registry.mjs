// Canonical supervisor lease registry. All mutators must share the same filesystem root.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function normalizeLeasePaths(paths) {
  if (!Array.isArray(paths) || !paths.length) throw new Error('Lease paths required');
  return [...new Set(paths.map(p => {
    if (typeof p !== 'string' || !p || p.includes('\\') || p.includes('\0') || p.startsWith('/') || /^[A-Za-z]:/.test(p)) throw new Error('Invalid repository path');
    const parts = p.replace(/^\.\//, '').replace(/\/$/, '').split('/');
    if (parts.some(s => !s || s === '.' || s === '..')) throw new Error('Invalid repository path');
    return parts.join('/');
  }))].sort();
}
const contains = (parent, child) => parent === child || child.startsWith(parent + '/');
const overlaps = (a,b) => contains(a,b) || contains(b,a);
const digest = raw => crypto.createHash('sha256').update(raw).digest('hex');
const stamp = () => new Date().toISOString();

function snapshot(file) {
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '[]';
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error('Invalid lease registry');
  return {rows, revision: digest(raw), raw};
}
export function leaseSnapshot(file) { return snapshot(file); }

// Serialize read/check/write on a shared filesystem. Fail closed on a stale lock:
// never assume that elapsed time proves the owner process is dead.
function writeAtomic(file, raw) {
  let temp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    const fd = fs.openSync(temp, 'wx', 0o600);
    try { fs.writeFileSync(fd, raw); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(temp,file);
    temp = undefined;
    const dir = fs.openSync(path.dirname(file),'r');
    try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
  } finally {
    if (temp) fs.rmSync(temp,{force:true});
  }
}
function transaction(file, expectedRevision, change, afterCommit) {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const lock = file + '.lock';
  try { fs.mkdirSync(lock); } catch (e) {
    if (e.code === 'EEXIST') throw new Error('LEASE_REGISTRY_BUSY: retry after verified lock release');
    throw e;
  }
  let temp, registryCommitted = false;
  try {
    const s = snapshot(file);
    if (expectedRevision !== undefined && s.revision !== expectedRevision) throw new Error('STALE_LEASE_REVISION');
    const result = change(s.rows);
    try {
      if (result.changed) {
        temp = file + '.' + crypto.randomUUID() + '.tmp';
        const fd = fs.openSync(temp, 'wx', 0o600);
        try { fs.writeFileSync(fd, JSON.stringify(s.rows,null,2)+'\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        fs.renameSync(temp,file);
        temp = undefined;
        registryCommitted = true;
        const dir = fs.openSync(path.dirname(file),'r');
        try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
      }
      const committed = {...result, revision:snapshot(file).revision};
      afterCommit?.(committed);
      return committed;
    } catch (error) {
      if (registryCommitted) {
        try { writeAtomic(file,s.raw); }
        catch (rollbackError) { throw new Error('LEASE_REGISTRY_ROLLBACK_FAILED', {cause:rollbackError}); }
      }
      throw error;
    }
  } finally {
    if (temp) fs.rmSync(temp,{force:true});
    fs.rmdirSync(lock);
  }
}
function owned(rows, mission) {
  const active = rows.filter(r => r.missionId === mission.missionId && !r.releasedAt);
  if (active.length > 1 || active.some(r => r.runId !== mission.runId)) throw new Error('LEASE_OWNERSHIP_MISMATCH');
  return active[0];
}
function validMission(m) {
  if (!m || typeof m.missionId !== 'string' || !m.missionId || typeof m.runId !== 'string' || !m.runId) throw new Error('Mission and run identity required');
}
export function acquireLease(file, mission, paths, expectedRevision, afterCommit) {
  validMission(mission);
  if (mission.state === 'COMPLETE') throw new Error('COMPLETED_MISSION_CANNOT_ACQUIRE');
  const requested = normalizeLeasePaths(paths);
  return transaction(file, expectedRevision, rows => {
    const current = owned(rows,mission);
    for (const row of rows.filter(r=>!r.releasedAt && r!==current)) for (const p of requested) for (const q of normalizeLeasePaths(row.paths)) if (overlaps(p,q)) throw new Error('SCOPE_COLLISION: '+p+' overlaps '+q+' owned by '+row.missionId);
    if (current) current.paths = normalizeLeasePaths([...current.paths,...requested]);
    else rows.push({missionId:mission.missionId,runId:mission.runId,paths:requested,acquiredAt:stamp(),releasedAt:null});
    return {changed:true,paths:current?.paths ?? requested};
  },afterCommit);
}
export function narrowLease(file, mission, paths, expectedRevision, afterCommit) {
  validMission(mission);
  if (!expectedRevision) throw new Error('Expected registry revision required');
  const requested = normalizeLeasePaths(paths);
  return transaction(file,expectedRevision,rows => {
    const current = owned(rows,mission);
    if (!current) throw new Error('ACTIVE_LEASE_REQUIRED');
    const previousPaths = normalizeLeasePaths(current.paths);
    if (requested.some(p => !previousPaths.some(q=>contains(q,p)))) throw new Error('LEASE_EXPANSION_DENIED');
    const event = {at:stamp(), previousPaths, paths:requested, previousRevision:expectedRevision};
    current.narrowingHistory = [...(current.narrowingHistory || []),event];
    current.paths = requested;
    return {changed:true,paths:requested,previousPaths};
  },afterCommit);
}
export function releaseLease(file, mission, reason='explicit-release', expectedRevision, afterCommit) {
  validMission(mission);
  return transaction(file,expectedRevision,rows => {
    const current = owned(rows,mission);
    if (!current) return {changed:false,paths:[]};
    current.releasedAt=stamp(); current.releaseReason=reason;
    return {changed:true,paths:[...current.paths]};
  },afterCommit);
}
// Detection only: recovery needs positive execution-status evidence and authorization.
export function inspectLeaseCandidates(file, readMission) {
  return snapshot(file).rows.filter(r=>!r.releasedAt).map(row=>{
    const m=readMission(row.missionId);
    return {missionId:row.missionId,runId:row.runId,paths:row.paths,status:!m?'MISSING_MISSION_REQUIRES_RECONCILIATION':m.runId!==row.runId?'OWNERSHIP_MISMATCH':m.state==='COMPLETE'?'COMPLETION_REQUIRES_JOURNAL_VERIFICATION':'ACTIVE_OR_UNVERIFIED',acquiredAt:row.acquiredAt};
  });
}
export function releaseCompletedLease(file, mission, verifyCompletion, expectedRevision, afterCommit) {
  validMission(mission);
  if (mission.state !== 'COMPLETE' || typeof verifyCompletion !== 'function') throw new Error('VERIFIED_COMPLETION_REQUIRED');
  if (verifyCompletion(mission) !== true) throw new Error('VERIFIED_COMPLETION_REQUIRED');
  return releaseLease(file,mission,'verified-completion',expectedRevision,afterCommit);
}
