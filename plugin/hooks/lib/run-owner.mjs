// Who owns a start-work run in this project. A run belongs to the conversation that started it; another conversation in
// the same project may read, but may not change files, run steps, cancel or start over that run while the owner is
// live. The owner is live while it acted within the last two hours: its route state, run file, liveness record or
// ledger was written in that time. agy fires no session-end event, so "ended" can only be read from that silence.
// Once the owner is stale its run limits nobody, and typing the start route for the same plan takes the work over.

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { appendLedger, readSession, safeId, sessionPath, workspaceOf, writeSession } from './common.mjs';
import { parseRows, readRun, runUnreadable, writeRun } from './autopilot.mjs';
import { applyStackEvent, readStack, writeStack } from './workflow-stack.mjs';
import { readLanes } from './lanes.mjs';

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

// A run is finished when its plan has every row ticked, no step waits for the user, no lane is at work and no failed or
// timed-out Done-when check is on record, even though the host was killed before the closing Stop (9.203). A run with an
// open row, a parked step, a working lane or a check its own Stop hook just saw fail is live. Reads only.
function finishedRun(dir, plan, run, owner) {
  if (run?.parked?.length) return false;
  if (run?.check?.result && run.check.result.ok === false) return false;
  try { if (readLanes(dir, owner.conversationId).some((l) => l.status === 'active')) return false; } catch { /* no lane record */ }
  let text;
  try { text = readFileSync(join(dir, plan), 'utf8'); } catch { return false; }
  const rows = parseRows(text);
  return rows.length > 0 && rows.every((r) => r.done);
}

// A start names a plan that exists and still has an open row; only such a start may close a finished run.
function startable(dir, plan) {
  if (typeof plan !== 'string' || !plan) return false;
  try { return existsSync(join(dir, plan)) && parseRows(readFileSync(join(dir, plan), 'utf8')).some((r) => !r.done); } catch { return false; }
}

/** The line the start carries when it closed an earlier run. The check is never run by the start. */
export const finishedLine = (plan) => `LitGravity start-work: the earlier run of \`${plan}\` had every row ticked, so it was recorded as finished; its Done when check was not run at that moment.`;

/** Records a finished run as finished: the run closed, the route cleared, its card frame marked done, one ledger line. */
export function settleFinished(owner, state, run, plan) {
  const dir = workspaceOf(owner);
  if (run) {
    run.completed = true;
    run.finishedAt = Date.now();
    run.parked = [];
    run.snapshot = null;
    writeRun(owner, run);
  }
  writeSession(owner, { ...state, route: null, planPath: null });
  appendLedger(owner, { kind: 'decision', decision: 'run-finished', plan });
  try {
    const stack = readStack(dir, owner.conversationId);
    if (stack.frames.at(-1)?.skill === 'start-work' && !stack.frames.at(-1).done) writeStack(dir, owner.conversationId, applyStackEvent(stack, { type: 'move', done: true }).stack);
  } catch { /* the card keeps its last frame; the run itself is closed */ }
}

// Read only: the run this conversation holds, when it is finished ({ state, run, plan }), else null.
function ownFinished(payload) {
  const state = readSession(payload);
  if (!state || state.corrupt || state.route !== 'start-work' || runUnreadable(payload)) return null;
  const run = readRun(payload);
  if (run?.completed) return null;
  const plan = run?.plan ?? state.planPath;
  return typeof plan === 'string' && finishedRun(workspaceOf(payload), plan, run, payload) ? { state, run, plan } : null;
}

/** Read only: true when this conversation's open run has every row ticked and no parked step. */
export const ownRunFinished = (payload) => ownFinished(payload) !== null;

/** On the path where the user starts `plan`: closes this conversation's finished run and returns the line that says so, else null. */
export function settleOwnFinished(payload, plan) {
  if (!startable(workspaceOf(payload), plan)) return null;
  const found = ownFinished(payload);
  if (!found) return null;
  settleFinished(payload, found.state, found.run, found.plan);
  return finishedLine(found.plan);
}

/**
 * The open start-work run another conversation holds in this workspace, newest activity first, as
 * { conversationId, plan, run, owner, idleMs, live, finished }, or null. Unreadable or completed runs hold nothing.
 * `finished` is read only; nothing here closes a run.
 */
export const otherRun = (payload, now = Date.now()) => otherRuns(payload, now)[0] ?? null;

function otherRuns(payload, now) {
  const dir = workspaceOf(payload);
  const own = safeId(payload.conversationId);
  const probe = sessionPath(dir, own ?? 'probe');
  if (!dir || !probe) return [];
  let ids;
  try { ids = readdirSync(dirname(probe)).map((n) => /^([A-Za-z0-9_-]{1,128})\.json$/u.exec(n)?.[1]).filter(Boolean); } catch { return []; }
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
    found.push({ conversationId: id, plan, run, state, owner, idleMs, live: idleMs < OWNER_STALE_MS, finished: finishedRun(dir, plan, run, owner) });
  }
  return found.sort((a, b) => a.idleMs - b.idleMs);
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
  const dir = workspaceOf(payload);
  const all = otherRuns(payload, now);
  // Only a start that names a plan with an open row may close a finished run elsewhere, and only once nothing refuses it.
  const closes = startable(dir, plan);
  const other = (closes ? all.filter((o) => !o.finished) : all)[0] ?? null;
  if (other?.live) return { refused: takeoverRefused(other) };
  const settled = [];
  if (closes) {
    for (const o of all.filter((x) => x.finished)) {
      settleFinished(o.owner, o.state, o.run, o.plan);
      settled.push(finishedLine(o.plan));
    }
  }
  if (!other || other.plan !== plan) return settled.length ? { settled } : {};
  const by = safeId(payload.conversationId);
  if (other.run) {
    other.run.completed = true;
    other.run.takenOver = { at: new Date(now).toISOString(), by };
    writeRun(other.owner, other.run);
  }
  writeSession(other.owner, { ...other.state, route: null, planPath: null, takenOverBy: by });
  appendLedger(other.owner, { kind: 'decision', decision: 'run-takeover', plan, to: by });
  appendLedger(payload, { kind: 'decision', decision: 'run-takeover', plan, from: other.conversationId });
  return { tookOver: other.conversationId, ...(settled.length ? { settled } : {}) };
}
