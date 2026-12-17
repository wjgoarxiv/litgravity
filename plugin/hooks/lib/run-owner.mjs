// Who owns a start-work run in this project. A run belongs to the conversation that started it; another conversation in
// the same project may read, but may not change files, run steps, cancel or start over that run while the owner is
// live. The owner is live while it acted within the last two hours: its route state, run file, liveness record or
// ledger was written in that time. agy fires no session-end event, so "ended" can only be read from that silence.
// Once the owner is stale its run limits nobody, and typing the start route for the same plan takes the work over.

import { lstatSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { appendLedger, readSession, safeId, sessionPath, workspaceOf, writeSession } from './common.mjs';
import { readRun, runUnreadable, writeRun } from './autopilot.mjs';

export const OWNER_STALE_MS = 2 * 60 * 60 * 1000;

const mtime = (path) => { try { return lstatSync(path).mtimeMs; } catch { return 0; } };

/** The newest write among a conversation's own files in `dir`, in ms since the epoch (0 when it has none). */
export function ownerActivity(dir, id) {
  const base = sessionPath(dir, id);
  return Math.max(
    mtime(base),
    mtime(base.replace(/\.json$/u, '.run.json')),
    mtime(base.replace(/\.json$/u, '.live.json')),
    mtime(join(dir, '.litgravity', 'ledger', `${id}.jsonl`)),
  );
}

/**
 * The open start-work run another conversation holds in this workspace, newest activity first, as
 * { conversationId, plan, run, owner, idleMs, live }, or null. Unreadable or completed runs hold nothing.
 */
export function otherRun(payload, now = Date.now()) {
  const dir = workspaceOf(payload);
  const own = safeId(payload.conversationId);
  const probe = sessionPath(dir, own ?? 'probe');
  if (!dir || !probe) return null;
  let ids;
  try { ids = readdirSync(dirname(probe)).map((n) => /^([A-Za-z0-9_-]{1,128})\.json$/u.exec(n)?.[1]).filter(Boolean); } catch { return null; }
  const found = [];
  for (const id of ids) {
    if (id === own) continue;
    const owner = { conversationId: id, workspacePaths: [dir] };
    if (runUnreadable(owner)) continue;
    const state = readSession(owner);
    if (!state || state.corrupt || state.fromJournal || state.route !== 'start-work') continue;
    // A started run whose first turn has not ended yet has no run file: its route state names the plan.
    const run = readRun(owner);
    if (run?.completed) continue;
    const plan = run?.plan ?? state.planPath;
    if (typeof plan !== 'string') continue;
    const idleMs = Math.max(0, now - ownerActivity(dir, id));
    found.push({ conversationId: id, plan, run, state, owner, idleMs, live: idleMs < OWNER_STALE_MS });
  }
  found.sort((a, b) => a.idleMs - b.idleMs);
  return found[0] ?? null;
}

const ago = (ms) => (ms < 60_000 ? 'under a minute' : ms < 3_600_000 ? `${Math.round(ms / 60_000)} min` : `${(ms / 3_600_000).toFixed(1)} h`);

/** The refusal another conversation sees while the owner is live. */
export const watchOnly = (other) => `LitGravity start-work: the run of \`${other.plan}\` belongs to another conversation (last activity ${ago(other.idleMs)} ago). This conversation may read, but not change files, run steps or cancel that run. Once that conversation has been idle for 2 hours it no longer limits this one, and the user can take the work over by typing \`lit start ${other.plan}\` here.`;

/** One sentence for a refused takeover. */
export const takeoverRefused = (other) => `LitGravity start-work: the run of \`${other.plan}\` cannot be taken over, because its conversation was active ${ago(other.idleMs)} ago; a takeover waits until it has been idle for 2 hours.`;

/**
 * Before this conversation starts `plan`: a live run elsewhere refuses the start ({ refused: text }); a stale run of
 * the same plan is taken over (closed there, recorded in both ledgers) and the start goes on. Otherwise nothing.
 */
export function claimStart(payload, plan, now = Date.now()) {
  const other = otherRun(payload, now);
  if (!other) return {};
  if (other.live) return { refused: takeoverRefused(other) };
  if (other.plan !== plan) return {};
  const by = safeId(payload.conversationId);
  if (other.run) {
    other.run.completed = true;
    other.run.takenOver = { at: new Date(now).toISOString(), by };
    writeRun(other.owner, other.run);
  }
  writeSession(other.owner, { ...other.state, route: null, planPath: null, takenOverBy: by });
  appendLedger(other.owner, { kind: 'decision', decision: 'run-takeover', plan, to: by });
  appendLedger(payload, { kind: 'decision', decision: 'run-takeover', plan, from: other.conversationId });
  return { tookOver: other.conversationId };
}
