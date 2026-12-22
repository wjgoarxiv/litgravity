// Lane state: tracks child agents spawned via invoke_subagent, read by the status line.
// State is a small JSON file next to the stack file. Each invoke_subagent call that PreToolUse lets through opens one
// lane, and its PostToolUse (the tool's return, result or error) ends it. When the payload carries a call id (the
// field is unconfirmed on the host, so several spellings are read), the return ends the lane with that id, or else the
// oldest active id-less lane of that TypeName; with no id it ends the oldest active lane of that TypeName. The file keeps every active lane plus finished ones up to 10, and
// stale lanes (>1h) are dropped. Parallel invoke_subagent calls open and end lanes from separate hook processes at once,
// so each open and each end is one read-modify-write under the lane file's lock (file-lock.mjs); without it the last
// rename wins, a lost end leaves its lane active, and Stop holds a finished run until the lane is an hour old.

import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { sessionPath } from './common.mjs';
import { withFileLock } from './file-lock.mjs';

const MAX_LANES = 10;
const MAX_FILE_BYTES = 256 * 1024;
const STALE_MS = 60 * 60 * 1000;

export const laneFilePath = (cwd, conversationId, env = process.env) => {
  const base = sessionPath(cwd, conversationId, env);
  if (!base) return null;
  return base.replace(/\.json$/, '.lanes.json');
};

// A lane file that is there but cannot be read (oversize, not JSON, not a list) fails closed: it reads as one running
// lane dated by the file's mtime, so the run stays open until the file goes stale; the next write replaces it.
const unreadable = (mtimeMs, now) => (now - mtimeMs <= STALE_MS ? [{ name: 'unreadable lane file', status: 'active', steps: 0, at: new Date(mtimeMs).toISOString(), unreadable: true }] : []);

export const readLanes = (cwd, conversationId, env = process.env, now = Date.now()) => {
  let fd;
  let mtimeMs = null;
  try {
    const path = laneFilePath(cwd, conversationId, env);
    if (!path) return [];
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return [];
    mtimeMs = stat.mtimeMs;
    if (!stat.isFile()) return unreadable(mtimeMs, now);
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const { size } = fstatSync(fd);
    if (size > MAX_FILE_BYTES) return unreadable(mtimeMs, now);
    const buffer = Buffer.alloc(size);
    readSync(fd, buffer, 0, size, 0);
    const parsed = JSON.parse(buffer.toString('utf8'));
    if (!Array.isArray(parsed)) return unreadable(mtimeMs, now);
    return capped(parsed.filter((l) => l && now - Date.parse(l.at) <= STALE_MS));
  } catch {
    return mtimeMs === null ? [] : unreadable(mtimeMs, now);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
};

export const writeLanes = (cwd, conversationId, lanes, env = process.env) => {
  const path = laneFilePath(cwd, conversationId, env);
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  const staging = `${path}.${process.pid}.tmp`;
  writeFileSync(staging, `${JSON.stringify(capped(lanes))}\n`, { flag: 'w' });
  renameSync(staging, path);
};

// At most MAX_LANES, in their own order, dropping finished lanes (oldest first). An active lane is never dropped: the
// run reads this file to know a lane still runs, so only staleness ends one, and the card caps what it draws.
function capped(lanes) {
  const over = lanes.length - MAX_LANES;
  if (over <= 0) return lanes;
  const drop = new Set(lanes.filter((l) => l.status !== 'active').slice(0, over));
  return lanes.filter((l) => !drop.has(l));
}

function locked(cwd, conversationId, env, fn, options) {
  const path = laneFilePath(cwd, conversationId, env);
  if (!path) return [];
  mkdirSync(dirname(path), { recursive: true });
  return withFileLock(path, fn, options);
}

const callIdOf = (payload) => {
  const id = payload.toolCall?.id ?? payload.toolCall?.callId ?? payload.toolCall?.call_id ?? payload.toolCallId ?? payload.tool_call_id;
  return typeof id === 'string' && id ? id.slice(0, 120) : null;
};

const laneNameOf = (payload) => String(payload.toolCall?.args?.TypeName ?? payload.toolCall?.args?.type_name ?? 'agent').slice(0, 60);

// Called from PreToolUse when it lets an invoke_subagent call through: the child starts, so its lane opens.
export const openLane = (cwd, conversationId, payload, env = process.env) => locked(cwd, conversationId, env, () => {
  const id = callIdOf(payload);
  const at = new Date().toISOString();
  const lanes = readLanes(cwd, conversationId, env);
  const existing = id ? lanes.findIndex((l) => l.id === id) : -1;
  if (existing === -1) lanes.push({ ...(id ? { id } : {}), name: laneNameOf(payload), status: 'active', steps: 0, at });
  else lanes[existing].at = at;
  writeLanes(cwd, conversationId, lanes, env);
  return readLanes(cwd, conversationId, env);
});

// Called from PostToolUse when invoke_subagent is seen. PostToolUse is the tool's return, so its result or its error
// ends the lane: the one with the same call id, else the oldest open lane of that TypeName. A return with no open
// lane opens nothing. A lost close holds a finished run open, so it waits up to 7 s of the hook's 10 s limit: past the
// 5 s after which any holder's lock is taken over.
export const recordLane = (cwd, conversationId, payload, env = process.env) => locked(cwd, conversationId, env, () => {
  const id = callIdOf(payload);
  const name = laneNameOf(payload);
  const lanes = readLanes(cwd, conversationId, env);
  const byId = id ? lanes.findIndex((l) => l.id === id && l.status === 'active') : -1;
  // A return whose id matches no lane may close a lane opened without one (the id field is unconfirmed on the host).
  const existing = byId !== -1 ? byId : lanes.findIndex((l) => l.name === name && l.status === 'active' && (!id || !l.id));
  if (existing === -1) return lanes;
  lanes[existing].status = 'done';
  lanes[existing].at = new Date().toISOString();
  writeLanes(cwd, conversationId, lanes, env);
  return readLanes(cwd, conversationId, env);
}, { waitMs: 7000 });

// The user's `lit lane-finalize <name>`: closes the oldest active lane of that name in this conversation's own lane
// file, for a lane whose return was lost. Lanes are per conversation, so another conversation never reaches it.
// Returns the closed lane, or null when this conversation has no active lane of that name.
export const finalizeLane = (cwd, conversationId, name, env = process.env) => locked(cwd, conversationId, env, () => {
  const lanes = readLanes(cwd, conversationId, env);
  const at = lanes.findIndex((l) => l.name === name && l.status === 'active');
  if (at === -1) return null;
  lanes[at] = { ...lanes[at], status: 'done', finalized: true, at: new Date().toISOString() };
  writeLanes(cwd, conversationId, lanes, env);
  return lanes[at];
});
