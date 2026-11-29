// Lane state: tracks child agents spawned via invoke_subagent, read by the status line.
// State is a small JSON file next to the stack file. Each invoke_subagent PostToolUse is one lane. When the payload
// carries a call id (the field is unconfirmed on the host, so several spellings are read), a later event with the
// same id updates that lane and an error ends it; with no id, every call is a new lane and an error ends the oldest
// active lane of that TypeName. The file keeps every active lane plus finished ones up to 10, and stale lanes (>1h)
// are dropped.

import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { sessionPath } from './common.mjs';

const MAX_LANES = 10;
const MAX_FILE_BYTES = 256 * 1024;
const STALE_MS = 60 * 60 * 1000;

export const laneFilePath = (cwd, conversationId, env = process.env) => {
  const base = sessionPath(cwd, conversationId, env);
  if (!base) return null;
  return base.replace(/\.json$/, '.lanes.json');
};

export const readLanes = (cwd, conversationId, env = process.env, now = Date.now()) => {
  let fd;
  try {
    const path = laneFilePath(cwd, conversationId, env);
    if (!path || !lstatSync(path).isFile()) return [];
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const { size } = fstatSync(fd);
    if (size > MAX_FILE_BYTES) return [];
    const buffer = Buffer.alloc(size);
    readSync(fd, buffer, 0, size, 0);
    const parsed = JSON.parse(buffer.toString('utf8'));
    if (!Array.isArray(parsed)) return [];
    return capped(parsed.filter((l) => l && now - Date.parse(l.at) <= STALE_MS));
  } catch {
    return [];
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

const callIdOf = (payload) => {
  const id = payload.toolCall?.id ?? payload.toolCall?.callId ?? payload.toolCall?.call_id ?? payload.toolCallId ?? payload.tool_call_id;
  return typeof id === 'string' && id ? id.slice(0, 120) : null;
};

// Called from PostToolUse when invoke_subagent is seen. Records or updates the lane.
export const recordLane = (cwd, conversationId, payload, env = process.env) => {
  const name = String(payload.toolCall?.args?.TypeName ?? payload.toolCall?.args?.type_name ?? 'agent').slice(0, 60);
  const id = callIdOf(payload);
  const at = new Date().toISOString();
  const lanes = readLanes(cwd, conversationId, env);
  const existing = id ? lanes.findIndex((l) => l.id === id) : payload.error ? lanes.findIndex((l) => l.name === name && l.status === 'active') : -1;
  if (payload.error) {
    if (existing !== -1) { lanes[existing].status = 'done'; lanes[existing].at = at; }
  } else if (existing === -1) {
    lanes.push({ ...(id ? { id } : {}), name, status: 'active', steps: 0, at });
  } else {
    lanes[existing].steps = (lanes[existing].steps ?? 0) + 1;
    lanes[existing].at = at;
  }
  writeLanes(cwd, conversationId, lanes, env);
  return readLanes(cwd, conversationId, env);
};
