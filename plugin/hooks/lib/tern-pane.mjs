// The Tern pane file: where this conversation stands, for the LIT card and the status line plugin/tern draws in Tern's chat.
// Tern shows its own chat instead of agy's screen, so neither is there. `<state>/tern/<TERN_PANE>.json` is written by the hook
// events such a chat fires, after the hook has answered (common.mjs `run`), and only when something changed. agy has no
// session-end event: the plugin's host half removes the file when the pane's command ends.
//
// A chat has no signal of its own, so agy's own screen in Tern writes the file too. agy gives every hook its own
// conversation's id, so an agy started inside the chat cannot be told apart; the chat's next event writes its card back.

import { lstatSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readSession, safeId, stateRoot, toolName, workspaceOf } from './common.mjs';
import { withFileLock } from './file-lock.mjs';
import { fireWord } from './fire-words.mjs';
import { readSetting } from './settings.mjs';
import { assertWritableTarget, writeFileAtomic } from '../../lib/safe-write.mjs';

// The pane's number as Tern writes it, since the card looks for exactly that name.
const PANE = /^(?:0|[1-9]\d{0,15})$/;
const PANE_FILE = /^\d+\.json$/;
const STALE_MS = 24 * 60 * 60 * 1000;
// An unchanged file is written again after this long, so a chat still at work does not go stale.
const REFRESH_MS = 60 * 60 * 1000;
// The last tool is shown this long, as on the status line.
const TOOL_FRESH_MS = 10 * 60 * 1000;
// What stands there before a turn's first tool, with `config spinner off`; else a fire word, one for the whole turn.
const THINKING = 'thinking';
const REST_READ_BYTES = 512 * 1024;

// The pane file of this event, or null: no Tern or no conversation. A helper's event names the main conversation as its root:
// the pane shows that one, and the helper under it.
function paneOf(payload, env) {
  const own = safeId(payload.conversationId);
  const id = payload.rootConversationId ? safeId(payload.rootConversationId) : own;
  const workspace = workspaceOf(payload);
  if (!PANE.test(env.TERN_PANE ?? '') || !own || !id || !workspace) return null;
  const dir = join(stateRoot(env), 'tern');
  return { id, helper: own === id ? null : own, workspace, dir, file: join(dir, `${env.TERN_PANE}.json`) };
}

function readOld(file) {
  try {
    return lstatSync(file).isFile() ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
}

// The chat's hooks and those of its helpers run side by side, so each change is made under a lock. `make` gets the file as it
// stands and answers with the new facts, or null to leave it.
function change(file, make) {
  assertWritableTarget(file);
  mkdirSync(dirname(file), { recursive: true });
  withFileLock(file, () => {
    const next = make(readOld(file));
    if (next) writeFileAtomic(file, `${JSON.stringify(next)}\n`, { mode: 0o600 });
  });
}

/** News of a helper, in the file its chat already has. */
async function touchHelper({ id, helper, file }, now, news, payload = null) {
  if (readOld(file)?.session !== id) return;
  const { afterTool, withHelper } = await import('./tern-crew.mjs');
  change(file, (old) => {
    if (old?.session !== id) return null;
    const helpers = withHelper(old.helpers ?? [], helper, news, now);
    return { ...old, at: now, helpers: payload ? afterTool(helpers, payload, now) : helpers };
  });
}

// What Stop tells about the time after the turn: whether nothing runs any more (null: not told), which commands go on, and
// what a chat without a route waits for.
async function restOf(payload, id, tasks, routed) {
  const idle = typeof payload.fullyIdle === 'boolean' ? payload.fullyIdle : null;
  const goesOn = idle === false && tasks.length > 0;
  if (routed && !goesOn) return { idle, left: [], asks: null };
  const [{ makeBudget, readTranscriptLines, waitingReason }, { tasksLeft }] = await Promise.all([import('./rewind/transcripts.mjs'), import('./tern-crew.mjs')]);
  const lines = readTranscriptLines(payload.transcriptPath, makeBudget(REST_READ_BYTES), { head: 0, tail: REST_READ_BYTES }) ?? [];
  return { idle, left: goesOn ? tasksLeft(tasks, lines, id) : [], asks: routed ? null : waitingReason(lines) };
}

function sweep(dir, now) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (PANE_FILE.test(name) && now - lstatSync(file).mtimeMs > STALE_MS) rmSync(file, { force: true });
  }
}

/**
 * Writes this conversation's pane file. `live`: the turn goes on after this event; `clean`: also remove files of closed
 * panes. It rejects on any problem; `run` drops that, since the hook's answer is already out.
 */
export async function writeTernPane(payload, { live = false, clean = false, env = process.env, now = Date.now() } = {}) {
  const pane = paneOf(payload, env);
  if (!pane) return;
  // A helper whose loop ended while a command of its own goes on is not back yet.
  if (pane.helper) return touchHelper(pane, now, { state: live || clean || payload.fullyIdle === false ? 'running' : 'back' });
  const { id, workspace, dir, file } = pane;
  const rests = !live && !clean;
  const session = readSession(payload);
  const route = session?.route && !session.corrupt ? session.route : null;
  const before = readOld(file);
  const [{ cardFacts, lastRequest }, { noteTime, usualTime }] = await Promise.all([import('./tern-card.mjs'), import('./tern-times.mjs')]);
  const { idle, left, asks } = rests ? await restOf(payload, id, before?.session === id ? before.tasks ?? [] : [], Boolean(route)) : { idle: null, left: null, asks: null };
  const { plan = null, ...facts } = cardFacts(payload, session, { dir: workspace, id, env, now, live, asks });
  // The transcript holds a turn's prompt from its first call on.
  const request = payload.invocationNum === 0 ? lastRequest(payload) : null;
  const at = Math.floor(now / 1000);
  const took = [];
  const spinner = readSetting('spinner', env) === 'on';

  change(file, (old) => {
    const mine = old?.session === id ? old : null;
    const turn = payload.invocationNum !== 0 && Number.isFinite(mine?.turn) ? mine.turn : now;
    // The end of a helper or a command begins a turn too, with the request the chat had before.
    const anew = !mine || (request && (request.step === null || request.step !== mine.step));
    const last = mine?.tool;
    const kept = last && !last.running && last.at * 1000 >= turn - 1000 && now - last.at * 1000 <= TOOL_FRESH_MS;
    const tool = !live ? null : kept ? last : { name: spinner ? fireWord(turn + env.TERN_PANE * 10_000) : THINKING, at: Math.floor(turn / 1000), running: true };

    let helpers = mine?.helpers ?? [];
    if (anew) helpers = helpers.map((h) => (h.state === 'back' ? { ...h, state: 'gone' } : h));
    if (idle) helpers = helpers.map((h) => (h.state === 'running' ? { ...h, state: 'back', tool: null } : h));
    const tasks = idle ? [] : left ?? mine?.tasks ?? [];

    const asked = !anew ? mine.asked ?? null : request && live ? { kind: request.status ? 'lit-now' : route ?? 'chat', at } : null;
    const ended = !payload.terminationReason || payload.terminationReason === 'NO_TOOL_CALL';
    if (idle && asked && ended) took.push([asked.kind, at - asked.at]);
    const known = plan && mine?.row?.id === plan.id ? mine.row : null;
    if (known && plan.done > known.done) took.push(['row', (at - known.at) / (plan.done - known.done)]);
    const row = !plan ? null : known && known.done === plan.done && !anew ? known : { id: plan.id, done: plan.done, at };

    const next = {
      version: 1, session: id, at: now, turn, tool, ...facts, helpers, tasks, idle, runs: rests ? tasks.map((t) => t.name).filter(Boolean) : [],
      row, asked: idle ? null : asked, usual: null, left: null,
      step: request ? request.step : mine?.step ?? null, last: request ? request.text : mine?.last ?? null,
    };
    for (const [kind, seconds] of took) noteTime(dir, kind, seconds);
    const each = live && plan?.open ? usualTime(dir, 'row') : null;
    if (each) next.left = each.map((one) => one * plan.open);
    else if (live && asked) next.usual = usualTime(dir, asked.kind);
    return !old || now - old.at >= REFRESH_MS || JSON.stringify({ ...old, at: now }) !== JSON.stringify(next) ? next : null;
  });
  if (clean) sweep(dir, now);
}

/**
 * The tool of this event, set in the pane file the turn already has: `running` for a helper agy is about to start (the only
 * call PreToolUse sees), else the call that just returned. Nothing else is worked out again, except the helpers and commands
 * it started. A helper's own tool goes to that helper.
 */
export async function touchTernTool(payload, { running = false, env = process.env, now = Date.now() } = {}) {
  const pane = paneOf(payload, env);
  const name = toolName(payload).replace(/[^\w.:-]/g, '').slice(0, 24);
  if (!pane || !name || readOld(pane.file)?.session !== pane.id) return;
  if (pane.helper) return touchHelper(pane, now, running ? {} : { state: 'running', tool: name }, running ? null : payload);
  const starts = !running && (/subagent/i.test(name) || /background task/.test(String(payload.result ?? '').slice(0, 400)));
  const crew = starts ? await import('./tern-crew.mjs') : null;
  change(pane.file, (old) => old?.session === pane.id ? {
    ...old, at: now, tool: { name, at: Math.floor(now / 1000), running },
    helpers: crew ? crew.afterTool(old.helpers ?? [], payload, now) : old.helpers,
    tasks: crew ? crew.withTask(old.tasks ?? [], payload) : old.tasks,
  } : null);
}
