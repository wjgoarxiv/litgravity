// Context pressure and the typed auto-handoff threshold. agy gives hooks no context figure and has no compaction
// event, but it sends the real used percent to the status line on every refresh. The status line leaves that figure
// beside the conversation's route state (`<id>.context.json`); the hooks read only that host-sent number, never words
// in a prompt, a reply or a tool result.
//
// - M06: when the figure falls sharply between two prompts (agy compacted the conversation on its own), the next prompt
//   carries a notice to reread the handoff, the plan and the run ledger before any edit.
// - M03 (weaker form): `lit-handoff auto on <percent>` stores a per-project threshold. The first turn end at or above it
//   in a conversation is held once to write the handoff; a crossing is spent once per conversation. agy gives a plugin
//   no call that starts a compaction, so `compact` is answered with that and the reminder stays.
// - The install's dial stores a user default (`autoHandoffDefault` in config.json). Which value is in force, first
//   match wins: LITGRAVITY_AUTO_HANDOFF=0, then this folder's typed setting (a typed `off` is a choice), then the user
//   default, then off. `autoHandoffState` is the one reader; the hold, the status line, the card, doctor and
//   `litgravity config` all go through it.

import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { safeId, sessionPath } from './common.mjs';
import { litgravityData } from './extensions.mjs';

const MAX_BYTES = 4096;
// A drop this large between two prompts is read as agy's own compaction.
export const COMPACTION_DROP = 30;
// The figure is rewritten at most this often unless it moved by a whole point.
const WRITE_EVERY_MS = 30_000;

const contextPath = (dir, id, env) => sessionPath(dir, id, env)?.replace(/\.json$/u, '.context.json') ?? null;
const settingPath = (dir, env) => { const p = sessionPath(dir, 'probe', env); return p ? join(dirname(p), 'auto-handoff.json') : null; };
const USER_MAX_BYTES = 16384;
const validPercent = (n) => Number.isInteger(n) && n >= 1 && n <= 99;

function readJson(path) {
  try {
    if (!path || !lstatSync(path).isFile() || lstatSync(path).size > MAX_BYTES) return null;
    const v = JSON.parse(readFileSync(path, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function writeJson(path, value) {
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value)}\n`);
  renameSync(tmp, path);
}

const validPct = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;

/** Called by the status line with agy's own figure; only for a conversation that has route state here. */
export function recordContext(dir, id, pct, { env = process.env, now = Date.now() } = {}) {
  if (!safeId(id) || !validPct(pct)) return;
  const state = sessionPath(dir, id, env);
  if (!state || !existsSync(state)) return;
  const path = contextPath(dir, id, env);
  const old = readJson(path);
  const rounded = Math.round(pct * 10) / 10;
  if (old && Math.abs((old.pct ?? -100) - rounded) < 1 && now - (old.at ?? 0) < WRITE_EVERY_MS) return;
  writeJson(path, { ...(old ?? {}), pct: rounded, at: now });
}

/** The host figure for a conversation: { pct, at, seen } or null. */
export const readContext = (dir, id, env = process.env) => {
  const v = readJson(contextPath(dir, id, env));
  return v && validPct(v.pct) ? v : null;
};

/**
 * M06, read at each prompt: true once after the figure fell by COMPACTION_DROP or more since the last prompt saw it.
 * Each call records the figure it saw.
 */
export function compactedSinceLastPrompt(dir, id, env = process.env) {
  const ctx = readContext(dir, id, env);
  if (!ctx) return false;
  const dropped = validPct(ctx.seen) && ctx.seen - ctx.pct >= COMPACTION_DROP;
  writeJson(contextPath(dir, id, env), { ...ctx, seen: ctx.pct });
  return dropped;
}

export const REREAD_NOTICE = 'LitGravity context: agy shortened this conversation since the last prompt (its context figure fell sharply). Before any edit, reread the root `HANDOFF.md` if there is one, the active plan under `plans/` and the run ledger under `.litgravity/ledger/`, so the work goes on from the files and not from memory.';

// ---- M03: the typed threshold --------------------------------------------------------------------------------------

/** The install's user default: { state: 'none' | 'off' | 'on' | 'invalid', percent }. A damaged file is 'invalid' and counts for nothing. */
export function readUserAutoHandoff(env = process.env) {
  const file = join(litgravityData(env), 'config.json');
  let st;
  try { st = lstatSync(file); } catch { return { state: 'none', percent: null }; }
  if (!st.isFile() || st.size > USER_MAX_BYTES) return { state: 'invalid', percent: null };
  let value;
  try { value = JSON.parse(readFileSync(file, 'utf8')); } catch { return { state: 'invalid', percent: null }; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { state: 'invalid', percent: null };
  if (!Object.hasOwn(value, 'autoHandoffDefault')) return { state: 'none', percent: null };
  const v = value.autoHandoffDefault;
  if (v === 'off') return { state: 'off', percent: null };
  return validPercent(v) ? { state: 'on', percent: v } : { state: 'invalid', percent: null };
}

/**
 * The threshold in force for a folder: { state: 'on' | 'off' | 'invalid', percent, source, compact, spent }.
 * `source` is env, project, user or default. A folder's own file that cannot be read, or holds a bad percent, is
 * 'invalid' and off: a typed setting is never replaced by another value. `dir` may be null (the user default only).
 */
export function autoHandoffState(dir, env = process.env) {
  const path = dir ? settingPath(dir, env) : null;
  const file = path ? readJson(path) : null;
  const kept = { compact: file?.compact === true, spent: file?.spent && typeof file.spent === 'object' ? file.spent : {} };
  if (env.LITGRAVITY_AUTO_HANDOFF === '0') return { state: 'off', percent: null, source: 'env', ...kept };
  if (path && existsSync(path)) {
    if (!file) return { state: 'invalid', percent: null, source: 'project', ...kept };
    if (file.percent === null) return { state: 'off', percent: null, source: 'project', ...kept };
    if (validPercent(file.percent)) return { state: 'on', percent: file.percent, source: 'project', ...kept };
    if (file.percent !== undefined) return { state: 'invalid', percent: null, source: 'project', ...kept };
  }
  const user = readUserAutoHandoff(env);
  if (user.state === 'on') return { state: 'on', percent: user.percent, source: 'user', ...kept };
  if (user.state === 'off') return { state: 'off', percent: null, source: 'user', ...kept };
  return { state: 'off', percent: null, source: 'default', ...kept };
}

/** The setting with `percent` (null when off) and `spent`, as the hooks and the status line read it. */
export const readAutoHandoff = (dir, env = process.env) => autoHandoffState(dir, env);

const WORDS = /^(?:lit[ \t]+handoff|lit-handoff)[ \t]+auto(?:[ \t]+(.*))?$/iu;
const FROM = { env: ' (LITGRAVITY_AUTO_HANDOFF=0)', project: '', user: ' (your default from install)', default: '' };

/** The answer line for `lit-handoff auto …`, or null when the prompt is not that word. Writes the setting. */
export function autoHandoffWord(text, dir, env = process.env) {
  const m = WORDS.exec(String(text ?? '').trim());
  if (!m) return null;
  const rest = (m[1] ?? '').trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const setting = autoHandoffState(dir, env);
  const compactLine = ' agy gives a plugin no way to start a compaction, so `compact` cannot be honoured: at the threshold the handoff is written and you open a fresh conversation yourself.';
  if (rest[0] === 'status' || rest.length === 0) {
    return setting.state === 'on'
      ? `LitGravity auto handoff is on at ${setting.percent}%${FROM[setting.source]}${setting.compact ? ' (compact asked; agy cannot compact from a plugin)' : ''}: the first turn end at or above it in a conversation stops once to write the handoff.`
      : `LitGravity auto handoff is off${FROM[setting.source]}. Turn it on with \`lit-handoff auto on <percent>\` (for example 60). The turn-end note is saved either way.`;
  }
  if (rest[0] === 'off') {
    writeJson(settingPath(dir, env), { percent: null, compact: false, spent: {} });
    return 'LitGravity auto handoff is off. The note saved at every turn end stays.';
  }
  if (rest[0] === 'on') {
    const pct = /^\d{1,2}$/u.test(rest[1] ?? '') ? Number(rest[1]) : null;
    const compact = rest.includes('compact');
    if (!pct || pct < 1 || pct > 99) return 'LitGravity auto handoff: tell me the percent, as `lit-handoff auto on <percent>` with a number from 1 to 99 (for example 60). Nothing was changed.';
    writeJson(settingPath(dir, env), { percent: pct, compact, spent: {} });
    return `LitGravity auto handoff is on at ${pct}%: the first turn end at or above it in a conversation stops once to write the handoff.${compact ? compactLine : ''}`;
  }
  return 'LitGravity auto handoff takes `on <percent>`, `off` or `status`. Nothing was changed.';
}

/**
 * M03 at a turn end that nothing else holds: the hold reason the first time this conversation's figure is at or above
 * the threshold, or null. The crossing is spent before the reason is returned, so it never fires twice.
 */
export function autoHandoffHold(dir, id, { env = process.env, running = false } = {}) {
  const setting = autoHandoffState(dir, env);
  const key = safeId(id);
  if (!key || setting.state !== 'on' || setting.spent[key]) return null;
  const ctx = readContext(dir, id, env);
  if (!ctx || ctx.pct < setting.percent) return null;
  // Only `spent` is added to the folder's own file: a user default never turns into a typed setting here.
  writeJson(settingPath(dir, env), { ...(readJson(settingPath(dir, env)) ?? {}), spent: { ...setting.spent, [key]: true } });
  const after = running ? 'then carry on with the work' : 'then tell the user in one line to open a fresh conversation, which resumes from it, and end the turn';
  return `LitGravity auto handoff: the context is at ${Math.round(ctx.pct)}% (the threshold is ${setting.percent}%). Write the handoff now as the lit-handoff skill says (root \`HANDOFF.md\`), ${after}. agy gives a plugin no way to compact this conversation.`;
}
