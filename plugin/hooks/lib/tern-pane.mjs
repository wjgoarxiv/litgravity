// The Tern pane file: where this conversation stands, for the LIT line plugin/tern draws in Tern's widget bar. Tern shows
// its own chat instead of agy's screen, so the status line is not there. `<state>/tern/<TERN_PANE>.json` is written by the
// four hook events such a chat fires, after the hook has answered (common.mjs `run`), and only when something changed. agy
// has no session-end event: the plugin's host half removes the file when the pane's command ends.
//
// A chat has no signal of its own, so agy's own screen in Tern writes the file too. agy gives every hook its own
// conversation's id, so an agy started inside the chat cannot be told apart; the chat's next event writes its line back.

import { lstatSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { readSession, safeId, stateRoot, workspaceOf } from './common.mjs';
import { writeFileAtomic } from '../../lib/safe-write.mjs';

// The pane's number as Tern writes it, since the bar looks for exactly that name.
const PANE = /^(?:0|[1-9]\d{0,15})$/;
const PANE_FILE = /^\d+\.json$/;
const STALE_MS = 24 * 60 * 60 * 1000;
// An unchanged file is written again after this long, so a chat still at work does not go stale.
const REFRESH_MS = 60 * 60 * 1000;
const WAITS = { question: 'a question', asked: 'a question', approve: 'your approval', decision: 'a decision', BLOCKED: 'blocked', 'waiting on you': 'your reply' };

async function lineOf(payload, dir, id, env) {
  const state = readSession(payload);
  if (!state?.route || state.corrupt) return { state: 'READY', title: '', done: null, total: null, waiting: null, skill: '' };
  const { ENTRY, GOAL_ROUTES, MAPS, goalRecordOf, namedPlanOf, parkedOf, planOf, recordedWait, restedOf } = await import('./route-status.mjs');
  const { shownRoute } = await import('../../hud/looks.mjs');
  const route = { state, dir, id };
  const plan = state.route === 'start-work' ? planOf(route, namedPlanOf(route) ?? undefined) : null;
  const criteria = GOAL_ROUTES.has(state.route) ? goalRecordOf(route)?.rec.criteria : null;
  const count = plan ?? (Array.isArray(criteria) && criteria.length ? { done: criteria.filter((c) => c?.status === 'pass').length, total: criteria.length } : null);
  const steps = plan?.allBlocked ? parkedOf(route, env).runnable : 0;
  const reason = recordedWait(route);
  const waiting = steps ? `approval of ${steps} ${steps === 1 ? 'step' : 'steps'}` : reason ? WAITS[reason] ?? 'your reply' : plan?.allBlocked ? 'your reply' : null;
  const [family, stop] = ENTRY[state.route] ?? [];
  const word = { main: MAPS.main[stop]?.toUpperCase(), research: 'RESEARCH', loop: 'WORK' }[family] ?? 'ACTIVE';
  const finished = plan ? plan.done === plan.total : restedOf(route, env);
  return {
    state: waiting ? 'YOUR TURN' : finished ? 'DONE' : word,
    title: plan ? basename(plan.file, '.md') : shownRoute(state.route),
    done: count?.done ?? null,
    total: count?.total ?? null,
    waiting,
    skill: state.skillPlan?.read?.at(-1) ?? shownRoute(state.route),
  };
}

function readOld(file) {
  try {
    return lstatSync(file).isFile() ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
}

function sweep(dir, now) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (PANE_FILE.test(name) && now - lstatSync(file).mtimeMs > STALE_MS) rmSync(file, { force: true });
  }
}

/** Writes this conversation's pane file. It rejects on any problem; `run` drops that after the hook's answer is out. */
export async function writeTernPane(payload, { env = process.env, now = Date.now() } = {}) {
  if (!PANE.test(env.TERN_PANE ?? '')) return;
  const id = safeId(payload.conversationId);
  const workspace = workspaceOf(payload);
  // A helper's events name the main conversation as their root; the pane shows the main one.
  if (!id || !workspace || (payload.rootConversationId && payload.rootConversationId !== id)) return;
  const dir = join(stateRoot(env), 'tern');
  const file = join(dir, `${env.TERN_PANE}.json`);
  const next = { version: 1, session: id, at: now, ...await lineOf(payload, workspace, id, env) };
  const old = readOld(file);
  if (!old || now - old.at >= REFRESH_MS || JSON.stringify({ ...old, at: now }) !== JSON.stringify(next)) {
    writeFileAtomic(file, `${JSON.stringify(next)}\n`, { mode: 0o600 });
  }
  if (payload.hookEventName === 'SessionStart') sweep(dir, now);
}
