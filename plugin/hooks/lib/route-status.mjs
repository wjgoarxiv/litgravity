// What a conversation's route stands on, read from the records the hooks keep: the plan and its count, the goal record,
// what waits on the user, whether the run is finished. The status line (hud/render.mjs) and the Tern pane file
// (tern-pane.mjs) tell the same story from here. A `route` is { state, dir, id }.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sessionPath } from './common.mjs';
import { parseRows } from './autopilot.mjs';
import { activePlan, planRows } from './continuation.mjs';
import { readStack } from './workflow-stack.mjs';

// The three workflow maps and where each route enters them. The loop map has six stops for the eight loop steps.
export const MAPS = {
  main: ['interview', 'plan', 'work', 'review', 'done'],
  research: ['decompose', 'wave', 'expand', 'verify', 'synthesis'],
  loop: ['PIN', 'RED', 'GREEN', 'VERIFY', 'REVIEW', 'RECORD'],
};
export const ENTRY = {
  'deep-interview': ['main', 0], 'lit-brainstorm': ['main', 0], 'lit-crucible': ['main', 1], 'lit-plan': ['main', 1],
  'start-work': ['main', 2], litwork: ['main', 2], litgoal: ['main', 2], autoresearch: ['main', 2], 'review-work': ['main', 3],
  litresearch: ['research', 0], 'lit-loop': ['loop', 0],
};
export const GOAL_ROUTES = new Set(['lit-loop', 'litwork', 'litgoal']);

export const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
export const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

export function list(dir, limit = 400) {
  try {
    return readdirSync(dir).slice(0, limit);
  } catch {
    return [];
  }
}

// H08: read-only parked step count from <id>.run.json.
export function parkedOf(route, env) {
  if (!route) return { total: 0, runnable: 0 };
  const file = sessionPath(route.dir, route.id, env)?.replace(/\.json$/u, '.run.json');
  if (!file || !existsSync(file)) return { total: 0, runnable: 0 };
  try {
    const run = JSON.parse(readFileSync(file, 'utf8'));
    const parked = Array.isArray(run?.parked) ? run.parked.filter(obj) : [];
    const runnable = parked.filter((s) => (s.tier === 'B' || s.tier === 'X') && !s.held && !s.refused).length;
    return { total: parked.length, runnable };
  } catch {
    return { total: 0, runnable: 0 };
  }
}

// The plan path the route state names, or null.
export function namedPlanOf(route) {
  const named = route.state.planPath;
  return typeof named === 'string' && /^plans\/[^/\\]+\.md$/u.test(named) ? named : null;
}

export function planOf(route, file = activePlan({ conversationId: route.id, workspacePaths: [route.dir] }, route.dir)) {
  if (!file) return null;
  try {
    const rows = parseRows(readFileSync(join(route.dir, file), 'utf8'));
    if (!rows.length) return null;
    const open = rows.filter((r) => !r.done);
    const named = (r) => /^BLOCKED:/iu.test(r.title);
    const workable = open.filter((r) => !named(r)).length;
    const blocked = open.filter((r) => r.blocked || r.impossible || named(r)).length;
    const allBlocked = open.length > 0 && workable === 0;
    return { file, workable, blocked, done: rows.filter((r) => r.done).length, total: rows.length, next: open[0]?.id ?? null, title: open[0]?.title ?? '', allBlocked };
  } catch {
    return null;
  }
}

// The goal record this conversation is bound to (the hooks saw it touch the record, or the record names it), newest
// first, with its write time.
export function goalRecordOf(route) {
  const base = join(route.dir, '.litgravity', 'goals');
  const bound = typeof route.state.goalPath === 'string' ? route.state.goalPath.split('/').pop() : null;
  let best = null;
  for (const name of list(base, 40).filter((f) => f.endsWith('.json'))) {
    try {
      const rec = JSON.parse(readFileSync(join(base, name), 'utf8'));
      if (!obj(rec) || (name !== bound && rec.conversation_id !== route.id)) continue;
      const mtime = statSync(join(base, name)).mtimeMs;
      if (!best || mtime > best.mtime) best = { rec, mtime };
    } catch {
      // a record being rewritten: skip it
    }
  }
  return best;
}

// Why the session waits on the user, from what is on record: the reason the Stop hook saved when the turn ended, or a
// goal record that stopped on a decision or a blocker. null when nothing says so.
const GOAL_WAITS = { needs_user_decision: 'decision', blocked: 'BLOCKED', review_blocked: 'BLOCKED' };
export function recordedWait(route) {
  const saved = obj(route.state.waiting)?.reason;
  if (typeof saved === 'string' && saved) return saved;
  return GOAL_WAITS[goalRecordOf(route)?.rec.status] ?? null;
}

// When the work on this route last started: its activation, or a later prompt on the same route (a `continue` keeps the
// activation but is a new task, so a finish written before it is not this task's).
export const startedAt = (route) => {
  const at = num(route.state.activatedAt);
  const again = num(route.state.continuedAt);
  return at !== null && again !== null ? Math.max(at, again) : (at ?? again);
};

// True while the run's own plan has an open row (the plan its route state names, not whichever plan in the folder is open);
// a run whose route state names no plan falls back to the plan the card shows.
function runPlanOpen(route) {
  const named = namedPlanOf(route);
  if (!named) return Boolean(planOf(route));
  try {
    return planRows(readFileSync(join(route.dir, named), 'utf8')).some((r) => !r.done);
  } catch {
    return false;
  }
}

// True once the route's run was finished and nothing newer started: the bound goal record is `done`, or the top thread
// was marked done by the Stop hook, both written since the route started. Unlike the status line's DONE label it does not
// age out, so every surface keeps telling the same story after that label is gone (9.208).
export function restedOf(route, env) {
  const since = startedAt(route) ?? 0;
  const goal = goalRecordOf(route);
  if (goal?.rec.status === 'done' && goal.mtime >= since) return true;
  try {
    const top = readStack(route.dir, route.id, env).frames.at(-1);
    // A run that ended with rows left also marks its thread done, but it is not finished: its plan still has an open row.
    if (route.state.route === 'start-work' && runPlanOpen(route)) return false;
    return Boolean(top?.done) && Date.parse(top.at) >= since;
  } catch {
    return false;
  }
}
