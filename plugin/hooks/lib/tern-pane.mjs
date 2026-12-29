// The Tern pane file: where this conversation stands, for the LIT card and the status line plugin/tern draws in Tern's chat.
// Tern shows its own chat instead of agy's screen, so neither is there. `<state>/tern/<TERN_PANE>.json` is written by the hook
// events such a chat fires, after the hook has answered (common.mjs `run`), and only when something changed. agy has no
// session-end event: the plugin's host half removes the file when the pane's command ends.
//
// A chat has no signal of its own, so agy's own screen in Tern writes the file too. agy gives every hook its own
// conversation's id, so an agy started inside the chat cannot be told apart; the chat's next event writes its card back.

import { lstatSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readSession, safeId, stateRoot, toolName, workspaceOf } from './common.mjs';
import { writeFileAtomic } from '../../lib/safe-write.mjs';

// The pane's number as Tern writes it, since the card looks for exactly that name.
const PANE = /^(?:0|[1-9]\d{0,15})$/;
const PANE_FILE = /^\d+\.json$/;
const STALE_MS = 24 * 60 * 60 * 1000;
// An unchanged file is written again after this long, so a chat still at work does not go stale.
const REFRESH_MS = 60 * 60 * 1000;
// The last tool is shown this long, as on the status line.
const TOOL_FRESH_MS = 10 * 60 * 1000;
const THINKING = 'thinking';

// The pane file of this event, or null: no Tern, no conversation, or a helper's event (it names the main conversation as
// its root; the pane shows the main one).
function paneOf(payload, env) {
  const id = safeId(payload.conversationId);
  const workspace = workspaceOf(payload);
  if (!PANE.test(env.TERN_PANE ?? '') || !id || !workspace || (payload.rootConversationId && payload.rootConversationId !== id)) return null;
  const dir = join(stateRoot(env), 'tern');
  return { id, workspace, dir, file: join(dir, `${env.TERN_PANE}.json`) };
}

function readOld(file) {
  try {
    return lstatSync(file).isFile() ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
}

const save = (file, facts) => writeFileAtomic(file, `${JSON.stringify(facts)}\n`, { mode: 0o600 });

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
  const { id, workspace, dir, file } = pane;
  const old = readOld(file);
  const mine = old?.session === id ? old : null;
  const turn = payload.invocationNum !== 0 && Number.isFinite(mine?.turn) ? mine.turn : now;
  const { cardFacts, lastRequest } = await import('./tern-card.mjs');
  const last = mine?.tool;
  const kept = last && !last.running && last.at * 1000 >= turn - 1000 && now - last.at * 1000 <= TOOL_FRESH_MS;
  const tool = !live ? null : kept ? last : { name: THINKING, at: Math.floor(turn / 1000), running: true };
  const next = { version: 1, session: id, at: now, turn, tool, ...cardFacts(payload, readSession(payload), { dir: workspace, id, env, now, live, turn }) };
  // The transcript holds a turn's prompt from its first call on.
  next.last = mine && payload.invocationNum !== 0 ? mine.last ?? null : lastRequest(payload);
  if (!old || now - old.at >= REFRESH_MS || JSON.stringify({ ...old, at: now }) !== JSON.stringify(next)) save(file, next);
  if (clean) sweep(dir, now);
}

/**
 * The tool of this event, set in the pane file the turn already has: `running` for a helper agy is about to start (the only
 * call PreToolUse sees), else the call that just returned. Nothing else is worked out again, except the helpers.
 */
export async function touchTernTool(payload, { running = false, env = process.env, now = Date.now() } = {}) {
  const pane = paneOf(payload, env);
  const name = toolName(payload);
  const old = pane && name ? readOld(pane.file) : null;
  if (old?.session !== pane?.id || !old) return;
  const next = { ...old, at: now, tool: { name: name.replace(/[^\w.:-]/g, '').slice(0, 24), at: Math.floor(now / 1000), running } };
  if (/invoke_subagent/i.test(name)) {
    const { helpersOf } = await import('./tern-card.mjs');
    next.helpers = helpersOf(pane.workspace, pane.id, env, now, old.turn);
  }
  save(pane.file, next);
}
