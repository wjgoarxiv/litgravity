// Builds the LitGravity status line from the JSON agy pipes to the status line command and from LitGravity's own state:
// the route record the hooks keep per conversation, and the goal, plan, evidence and team files a lit route writes into
// the workspace. Pure apart from those reads and one cached `git status`; statusline.mjs owns stdin and stdout.
//
//   [🔥LIT v0.1.0] | GF3.8 [medium] │ ctx █▎░ 42%/1049k │ quota ▌░ 28% ↻ 2h5m │ litwork 14:03 │
//     PIN ✓ ━ RED ✓ ━  GREEN  ━ VERIFY · ─ REVIEW · ─ RECORD · · goal 1/3 │ git feat/hud +3 ✓
//
// The look is the family's: the bold `[🔥LIT v…]` mark (on truecolor the ` 🔥LIT v… ` pill on the blue chrome), then every
// segment in ONE product accent (LitGravity's flame orange, 255 99 55 from the v7 armory), `|` after the mark and `│`
// between segments, block gauges without brackets, model [effort] first, then context, then quota. Colour means something
// only in the warning bands (context and quota at 70% and 90%), the pink IGNITED word and the current-stage chip. The mark
// is the row's one LIT badge: the route is shown by its name, and the mark keeps its version while a route runs.
//
// On a dark terminal with 256 colours or truecolor and the room (hudForm), the same facts are drawn as a framed card
// (card.mjs, in the nearest 256 colours on a 256-colour terminal) with a sunset in its free cells; a narrow or short one
// gets the row above in the card's colours (truecolor) or the 256-colour row, round where the terminal draws round ends
// (glyphs.mjs). 16 colours, ASCII mode and a light terminal get the one row exactly as above. The row carries no reason
// for being a row: `litgravity doctor` prints it.
//
// Only model and context_window were seen live on agy 1.4.3, quota in payloads others captured on 1.5.16 to 1.5.30; cost, vcs, agent_state, task_count and
// conversation_title come from agy's changelog and binary, so each one is optional and a field of the wrong type is
// skipped instead of printed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { pluginVersion, safeId, sessionPath, stateRoot } from '../hooks/lib/common.mjs';
import { activePlan, openGoal, planRows } from '../hooks/lib/continuation.mjs';
import { readStack } from '../hooks/lib/workflow-stack.mjs';
import { readLanes } from '../hooks/lib/lanes.mjs';
import { listLive } from '../hooks/lib/liveness.mjs';
import { autoHandoffState, readAutoHandoff, recordContext } from '../hooks/lib/context-pressure.mjs';
import { readSetting } from '../hooks/lib/settings.mjs';
import { readInvite } from '../hooks/lib/invite.mjs';
import { DONE_MS, REVIEW_LANES, ROUTE_LOOKS, lookOf, shownRoute } from './looks.mjs';
import { ACCENT, BRAND, CARD_MIN_HEIGHT, CARD_MIN_WIDTH, NEON, STAGE, drawCard, tame, toneInk } from './card.mjs';
import { CAPS, hasIconFont, keptIconFont, roundGlyphs } from './glyphs.mjs';
import { maskSecrets, redact } from '../hooks/lib/redact.mjs';
import { along } from './sunset.mjs';
import { currentBranch } from '../hooks/lib/steps.mjs';

export { NEON };

const IGNITION_MS = 90_000;
const EFFORTS = new Set(['low', 'medium', 'high', 'xhigh', 'max']);

// The three workflow maps and where each route enters them. The loop map has six stops for the eight loop steps.
export const MAPS = {
  main: ['interview', 'plan', 'work', 'review', 'done'],
  research: ['decompose', 'wave', 'expand', 'verify', 'synthesis'],
  loop: ['PIN', 'RED', 'GREEN', 'VERIFY', 'REVIEW', 'RECORD'],
};
const ENTRY = {
  'deep-interview': ['main', 0], 'lit-brainstorm': ['main', 0], 'lit-crucible': ['main', 1], 'lit-plan': ['main', 1],
  'start-work': ['main', 2], litwork: ['main', 2], litgoal: ['main', 2], autoresearch: ['main', 2], 'review-work': ['main', 3],
  litresearch: ['research', 0], 'lit-loop': ['loop', 0],
};
const GOAL_ROUTES = new Set(['lit-loop', 'litwork', 'litgoal']);

// Colour roles. Truecolor gets the exact value where one is given; otherwise the 256-colour code, as the family line
// does for its body text; 16 colours take the basic code.
export const ROLES = {
  accent: { rgb: [255, 99, 55], c256: 202, c16: 33 },
  dim: { c256: 245, c16: 90 },
  empty: { c256: 238, c16: 90 },
  rail: { rgb: [70, 80, 92], c256: 240, c16: 90 },
  green: { c256: 71, c16: 32 },
  yellow: { c256: 178, c16: 33 },
  red: { c256: 167, c16: 31 },
  ink: { rgb: [11, 15, 20], c256: 233, c16: 30 },
  track: { rgb: [42, 35, 64], c256: 236, c16: 30 },
  pink: { rgb: [255, 45, 149], c256: 198, c16: 35 },
  amber: { rgb: [255, 176, 32], c256: 214, c16: 33 },
  // One colour per review-work lane, in REVIEW_LANES order.
  lane1: { rgb: [0, 229, 255], c256: 51, c16: 36 },
  lane2: { rgb: [120, 220, 90], c256: 113, c16: 32 },
  lane3: { rgb: [170, 130, 255], c256: 141, c16: 35 },
  lane4: { rgb: [255, 110, 110], c256: 203, c16: 31 },
  lane5: { rgb: [90, 160, 255], c256: 75, c16: 34 },
};

const GLYPHS = {
  unicode: { fire: '🔥', mid: '·', sep: '│', head: '|', done: '✓', todo: '·', rail: '━', link: '─', now: '●', warn: '⚠', fail: '✗', reset: '↻', next: '▸', lane: '●', idle: '◌', ellipsis: '…', spark: '✦', full: '█', empty: '░', partial: ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'] },
  ascii: { fire: '', mid: '.', sep: '|', head: '|', done: '+', todo: '.', rail: '=', link: '-', now: '*', warn: '!', fail: 'x', reset: 'reset', next: '>', lane: '*', idle: '.', ellipsis: '~', spark: '*', full: '#', empty: '-', partial: ['', '.', ':', '+'] },
};

const nonUtf8Locale = (env) => {
  const loc = env.LC_ALL || env.LC_CTYPE || env.LANG || '';
  return Boolean(loc) && !/utf-?8/iu.test(loc);
};

export function colorDepth(env) {
  const forced = String(env.LITGRAVITY_HUD_COLOR_DEPTH ?? env.LITGRAVITY_HUD_COLOR ?? '').toLowerCase();
  if (Object.hasOwn(env, 'NO_COLOR') || /^dumb$/i.test(env.TERM ?? '') || ['0', 'off', 'none', 'plain'].includes(forced) || env.FORCE_COLOR === '0') return 'plain';
  if (nonUtf8Locale(env)) return 'plain';
  if (['truecolor', '24bit', '256', '16'].includes(forced)) return forced === '24bit' ? 'truecolor' : forced;
  if (env.FORCE_COLOR === '3') return 'truecolor';
  if (env.FORCE_COLOR === '2') return '256';
  if (env.FORCE_COLOR === '1') return '16';
  if (/truecolor|24bit/i.test(env.COLORTERM ?? '') || /-direct|truecolor/i.test(env.TERM ?? '')) return 'truecolor';
  if (env.WT_SESSION || /^(iTerm\.app|WezTerm|ghostty|vscode|Hyper)$/i.test(env.TERM_PROGRAM ?? '')) return 'truecolor';
  return /256color/i.test(env.TERM ?? '') ? '256' : '16';
}

function sgr(role, depth, bg) {
  const r = ROLES[role];
  if (!r || depth === 'plain') return '';
  if (depth === 'truecolor' && r.rgb) return `${bg ? 48 : 38};2;${r.rgb.join(';')}`;
  if (depth === '16') return String(bg ? r.c16 + 10 - (r.c16 >= 90 ? 60 : 0) : r.c16);
  return `${bg ? 48 : 38};5;${r.c256}`;
}

// The card and the sunset colours need truecolor and a ground that is not known to be light: LITGRAVITY_HUD_APPEARANCE
// or the saved `appearance` setting wins, then COLORFGBG (its last field is 7 or 15 on a light ground).
export function lightGround(env) {
  const pref = String(env.LITGRAVITY_HUD_APPEARANCE ?? readSetting('appearance', env)).toLowerCase();
  if (pref === 'light') return true;
  if (pref === 'dark') return false;
  return /;(7|15)$/.test(env.COLORFGBG ?? '');
}
const ACCENT_PALETTE = {
  flame: ACCENT,
  cyan: [0, 212, 255],
  violet: [180, 140, 255],
  green: [86, 211, 120],
  gold: [255, 210, 74],
};
function accentRgbOf(env) {
  const name = String(env.LITGRAVITY_HUD_ACCENT ?? readSetting('accent', env)).toLowerCase();
  return ACCENT_PALETTE[name] ?? ACCENT;
}
export const STAGE_STOPS = STAGE;

// The mark. On truecolor it is the family pill: the brackets become padding and ` 🔥LIT v… ` sits in bold letters on a
// ground graded one step per cell along the Tokyo Night stops (#7dcfff, #7aa2f7, #bb9af7, #f7768e), so the pill is
// exactly as wide as the bracketed label; each letter takes its cell's own hue, deep enough for 4.5:1 (`toneInk`).
// 256 colours keep bold magenta (201) and 16 colours bold cyan, with the brackets, as before.
export const PILL_STOPS = BRAND;
export const PILL_INK = [11, 14, 20];
export function brandText(label, depth, round = false) {
  if (depth === 'plain') return label;
  if (depth === '256') return `\u001b[0m\u001b[1m\u001b[38;5;201m${label}\u001b[0m`;
  if (depth === '16') return `\u001b[0m\u001b[1m\u001b[36m${label}\u001b[0m`;
  const chars = [...label.replace(/^\[/, ' ').replace(/\]$/, ' ')];
  const ground = (i) => along(PILL_STOPS, chars.length > 1 ? i / (chars.length - 1) : 0);
  if (round) return roundPill(chars.slice(1, -1), ground(0), ground(chars.length - 1), (i) => ground(i + 1), toneInk);
  const cells = chars.map((ch, i) => `\u001b[38;2;${toneInk(ground(i), ch).join(';')};48;2;${ground(i).join(';')}m${ch}`).join('');
  return `\u001b[0m\u001b[1m${cells}\u001b[0m`;
}

// A pill whose two padding cells are the round caps. `ink` gives each letter its colour from its ground; without it
// every letter takes the dark pill ink.
function roundPill(chars, from, to, ground, ink = null) {
  const cells = chars.map((ch, i) => `\u001b[${ink ? `38;2;${ink(ground(i), ch).join(';')};` : ''}48;2;${ground(i).join(';')}m${ch}`).join('');
  return `\u001b[0m\u001b[38;2;${from.join(';')}m${CAPS[0]}\u001b[0m\u001b[1;38;2;${PILL_INK.join(';')}m${cells}\u001b[0m\u001b[38;2;${to.join(';')}m${CAPS[1]}\u001b[0m`;
}

const ANSI = /\u001b\[[0-9;]*m/g;
// C0 and C1 controls (escape, bell, new line) and bidirectional overrides: host strings are data and never steer the line.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g;

function cellWidth(cp) {
  if (cp === 0x200d || (cp >= 0x300 && cp <= 0x36f) || (cp >= 0xfe00 && cp <= 0xfe0f)) return 0;
  if ((cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1faff)) return 2;
  return 1;
}

/** The manifest version when it reads as one, else null: 'unknown' and other odd strings never print as `vunknown`. */
function shownVersion() {
  const loaded = pluginVersion();
  return /^\d[\w.+-]{0,23}$/.test(loaded) ? loaded : null;
}

export function visibleWidth(text) {
  let w = 0;
  for (const ch of String(text).replace(ANSI, '')) w += cellWidth(ch.codePointAt(0));
  return w;
}

function clipCells(text, cells, ellipsis) {
  if (visibleWidth(text) <= cells) return text;
  let out = '';
  let w = 0;
  for (const ch of text) {
    const cw = cellWidth(ch.codePointAt(0));
    if (w + cw > cells - visibleWidth(ellipsis)) break;
    out += ch;
    w += cw;
  }
  return out + ellipsis;
}

const clean = (value, cells, g) => (typeof value === 'string' ? clipCells(value.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim(), cells, g.ellipsis) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

// The family's clock, m:ss and h:mm:ss past the hour.
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// A reset countdown in the family's form: `↻ 2h5m`, `↻ 3d6h`, `↻ 45m`.
function resetIn(seconds) {
  const m = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d${h % 24}h`;
  if (h > 0) return `${h}h${m % 60}m`;
  return `${m}m`;
}

// A window of whole hundred-thousands over a million reads as 1m; any other size keeps its k count (1048576 is 1049k).
function windowSize(size) {
  if (size >= 1_000_000 && size % 100_000 === 0) return `${size / 1_000_000}m`;
  return `${Math.max(1, Math.round(size / 1000))}k`;
}

function modelOf(input) {
  const m = input.model;
  const name = typeof m === 'string' ? m : obj(m) ? (m.display_name ?? m.displayName ?? m.name ?? m.id) : null;
  if (typeof name !== 'string' || !name.trim()) return null;
  const raw = name.replace(UNSAFE, ' ');
  const n = /\d+(?:\.\d+)?/.exec(raw)?.[0] ?? '';
  let short;
  // One letter per family and the version, as the family line shortens its models: GF3.8, GP3.1, GN4, GC4, O4.6, S4.6.
  // An orchestrator ("Orchestrator (Neon)", id gemini-pro-orchestrator-neon) keeps its planner's letter: Orch-N.
  const planner = /orchestrator/i.test(raw) ? /(neon|carbon|hydrogen|argon)/i.exec(raw)?.[1] : undefined;
  if (/orchestrator/i.test(raw)) short = `Orch${planner ? `-${planner[0].toUpperCase()}` : ''}`;
  else if (/gemini/i.test(raw)) short = `G${/lite/i.test(raw) ? 'L' : /pro/i.test(raw) ? 'P' : /flash/i.test(raw) ? 'F' : /neon/i.test(raw) ? 'N' : /carbon/i.test(raw) ? 'C' : /hydrogen/i.test(raw) ? 'H' : /argon/i.test(raw) ? 'A' : ''}${n}`;
  else if (/opus|sonnet|haiku/i.test(raw)) short = `${/opus/i.test(raw) ? 'O' : /sonnet/i.test(raw) ? 'S' : 'H'}${n}`;
  else if (/gpt-oss/i.test(raw)) short = `gpt-oss${/(\d+b)/i.exec(raw) ? `-${/(\d+b)/i.exec(raw)[1].toLowerCase()}` : ''}`;
  else short = raw.replace(/\([^)]*\)/g, '').trim();
  const effortField = input.effort ?? m?.effort ?? input.reasoning_effort;
  const fromField = typeof effortField === 'string' ? effortField : obj(effortField)?.level;
  // "(Neon)" in an orchestrator's name is its planner, not an effort, so the id's -xhigh suffix still gets a look.
  const fromName = /\(([^)]+)\)/.exec(raw)?.[1];
  const fromId = /-(low|medium|high|xhigh|max)$/i.exec(String(obj(m) ? (m.id ?? '') : raw))?.[1];
  const effort = [fromField, fromName, fromId].map((e) => String(e ?? '').toLowerCase().trim()).find((e) => EFFORTS.has(e)) ?? null;
  return { short, effort, raw };
}

function contextOf(input) {
  const c = obj(input.context_window) ?? obj(input.contextWindow);
  if (!c) return null;
  let pct = num(c.used_percentage ?? c.usedPercentage);
  if (pct === null && num(c.remaining_percentage) !== null) pct = 100 - num(c.remaining_percentage);
  const size = num(c.context_window_size ?? c.contextWindowSize);
  if (pct === null) return null;
  return { pct: Math.max(0, Math.min(100, pct)), size: size && size > 0 ? baseOf(pct, num(c.total_input_tokens), size) : null };
}

// agy measures some models against their lower auto-compact point and still sends the full window (Gemini 4 Neon on
// 1.5.30: 25,950 tokens are 5.068359375% of 512,000, beside a window of 1,048,576). The token count gives that base back;
// it counts only when it is clearly below the window and reproduces the percent exactly.
function baseOf(pct, tokens, size) {
  if (!(pct > 0) || !(tokens > 0)) return size;
  const base = Math.round((tokens * 100) / pct);
  return base < size * 0.99 && Math.abs((tokens * 100) / base - pct) < 1e-9 ? base : size;
}

// agy sends a map of bucket ids (`gemini-5h`, `gemini-weekly`, `3p-5h`, `3p-weekly`; 3p is Claude and GPT), and a bucket
// of the other pool never limits the running model. An array, a `models` list or the object itself is read too. The row
// named for the current model wins over the lowest one.
const poolOfBucket = (id) => /^(gemini|3p)-/.exec(id)?.[1] ?? null;
const poolOfModel = (raw) => (/claude|opus|sonnet|haiku|gpt/i.test(raw) ? '3p' : /gemini|orchestrator/i.test(raw) ? 'gemini' : null);

const WINDOW_5H_SEC = 5 * 3600;
const WINDOW_1W_SEC = 7 * 86400;

// H01: rough time until a quota window runs out at its average pace so far; null when it lasts to reset.
function runOutText(usedPct, resetSec, windowSec) {
  if (!(usedPct > 0) || !(resetSec > 0) || !(windowSec > 0)) return null;
  const elapsed = windowSec - resetSec;
  if (!(elapsed > 0)) return null;
  const remainingPct = Math.max(0, 100 - usedPct);
  const pace = usedPct / elapsed; // pct per second
  const secLeft = remainingPct / pace;
  if (secLeft >= resetSec) return null;
  const hours = secLeft / 3600;
  if (hours < 1) return 'out <1h';
  if (hours < 24) return `out ~${Math.round(hours)}h`;
  return `out ~${Math.round(hours / 24)}d`;
}

// H01: when both a 5h and a weekly bucket exist for the running model's pool, return both with run-out estimates.
function quotaPairOf(input, model) {
  const q = obj(input.quota);
  if (!q) return null;
  const own = model ? poolOfModel(model.raw) : null;
  let b5h = null;
  let b1w = null;
  for (const [id, r] of Object.entries(q)) {
    if (!obj(r)) continue;
    const pool = poolOfBucket(id);
    if (own && pool && pool !== own) continue;
    let left = num(r.remaining_percentage);
    if (left === null && num(r.remaining_fraction) !== null) left = num(r.remaining_fraction) * 100;
    if (left === null && num(r.used_percentage) !== null) left = 100 - num(r.used_percentage);
    if (left === null) continue;
    const entry = { used: Math.round(100 - Math.max(0, Math.min(100, left))), reset: num(r.reset_in_seconds ?? r.refreshes_in_seconds) };
    if (/(?:^|[-_])5h$/iu.test(id)) b5h ??= entry;
    else if (/(?:^|[-_])(?:weekly|7d|1w)$/iu.test(id)) b1w ??= entry;
  }
  if (!b5h || !b1w) return null;
  return {
    h5: { ...b5h, runOut: runOutText(b5h.used, b5h.reset, WINDOW_5H_SEC) },
    w1: { ...b1w, runOut: runOutText(b1w.used, b1w.reset, WINDOW_1W_SEC) },
  };
}

// H03: compact token counts (`950`, `12.3k`, `1.2M`) and per-turn usage + cache rate from host-reported usage objects.
function compactTokens(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/u, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/u, '')}k`;
  return String(Math.round(n));
}

const posInt = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
const hasPosInt = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** H03: sums host-reported per-request usage for the current turn. Never invents a cache % when no cache field was sent. */
export function summarizeTurnUsage(requests) {
  const list = Array.isArray(requests) ? requests : obj(requests) ? [requests] : [];
  if (!list.length) return null;
  let input = 0;
  let created = 0;
  let read = 0;
  let hasCacheField = false;
  for (const r of list) {
    if (!obj(r)) continue;
    input += posInt(r.input_tokens ?? r.inputTokens);
    const cRaw = r.cache_creation_input_tokens ?? r.cacheCreationInputTokens;
    const rRaw = r.cache_read_input_tokens ?? r.cacheReadInputTokens ?? r.cached_input_tokens ?? r.cachedInputTokens;
    if (hasPosInt(cRaw) || hasPosInt(rRaw)) hasCacheField = true;
    created += posInt(cRaw);
    read += posInt(rRaw);
  }
  const added = input + created;
  const total = added + read;
  if (total <= 0) return null;
  const cachePct = hasCacheField ? Math.round((read / total) * 100) : null;
  const text = cachePct === null ? `turn +${compactTokens(added)}` : `turn +${compactTokens(added)} · cache ${cachePct}%`;
  return { added, read, total, cachePct, text };
}

function turnUsageOf(input) {
  const raw = input.turn_usage ?? input.turnUsage ?? input.current_usage ?? input.currentUsage ?? obj(input.context_window)?.current_usage;
  return raw ? summarizeTurnUsage(raw) : null;
}

// X30: semver comparison against installed plugin.json on disk. Only strictly newer valid semver returns a string.
const parseSemver = (v) => {
  const m = /^(\d+)\.(\d+)\.(\d+)/u.exec(String(v ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
function installedNewerVersion(env, dir) {
  const loaded = parseSemver(pluginVersion());
  if (!loaded) return null;
  const home = env.HOME || homedir();
  const candidates = [
    ...(dir ? [join(dir, '.agents', 'plugins', 'litgravity', 'plugin.json')] : []),
    ...(home ? [join(home, '.gemini', 'config', 'plugins', 'litgravity', 'plugin.json')] : []),
  ];
  const cmp = (a, b) => { for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  let best = null;
  let bestRaw = null;
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      const raw = typeof parsed?.version === 'string' ? parsed.version.trim() : '';
      const disk = parseSemver(raw);
      if (!disk || cmp(disk, loaded) <= 0) continue;
      if (!best || cmp(disk, best) > 0) { best = disk; bestRaw = raw; }
    } catch { /* unreadable or absent */ }
  }
  return bestRaw ? tame(bestRaw).slice(0, 40) : null;
}

// X31: the auto-handoff status the row and the card draw: 'on' (valid 1..99), 'invalid' (this folder's file is damaged
// or holds a bad percent), or 'off'. The one reader is context-pressure.mjs, which also applies the install's user default.
function autoHandoffStatus(dir, env) {
  const { state, percent } = autoHandoffState(dir, env);
  return state === 'on' ? { state, percent } : { state };
}

// H08: read-only parked step count from <id>.run.json.
function parkedOf(route, env) {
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

function quotaOf(input, model) {
  const q = input.quota;
  const own = model ? poolOfModel(model.raw) : null;
  const usable = ([id, r]) => obj(r) && (!own || !poolOfBucket(id) || poolOfBucket(id) === own);
  const rows = Array.isArray(q) ? q : obj(q) ? [q, ...(Array.isArray(q.models) ? q.models : []), ...Object.entries(q).filter(usable).map(([, r]) => r)] : [];
  const read = rows.map((r) => {
    if (!obj(r)) return null;
    let left = num(r.remaining_percentage);
    if (left === null && num(r.remaining_fraction) !== null) left = num(r.remaining_fraction) * 100;
    if (left === null && num(r.used_percentage) !== null) left = 100 - num(r.used_percentage);
    if (left === null) return null;
    const label = [r.model, r.display_name, r.label, r.tier_display_name, r.name].find((v) => typeof v === 'string') ?? '';
    return { left: Math.max(0, Math.min(100, left)), reset: num(r.reset_in_seconds ?? r.refreshes_in_seconds), label };
  }).filter(Boolean);
  if (!rows.length || !read.length) return null;
  const tier = model ? /lite|flash|pro|neon|carbon|hydrogen|argon|opus|sonnet|haiku|gpt-oss/i.exec(model.raw)?.[0]?.toLowerCase() : null;
  return read.find((r) => tier && r.label.toLowerCase().includes(tier)) ?? read.reduce((a, b) => (b.left < a.left ? b : a));
}

function costOf(input) {
  const c = input.cost;
  const v = num(c) ?? (obj(c) ? num(c.total_cost_usd ?? c.total ?? c.usd ?? c.amount) : null);
  return v !== null && v >= 0 ? v : null;
}

function agentStateOf(input) {
  const s = input.agent_state;
  const v = (typeof s === 'string' ? s : typeof obj(s)?.state === 'string' ? s.state : '').toLowerCase();
  if (/waiting/.test(v)) return 'turn';
  if (/error|fail/.test(v)) return 'error';
  if (/run|work|think|generat|busy|stream/.test(v)) return 'live';
  return null;
}

const countOf = (v) => (Array.isArray(v) ? v.length : num(v) !== null && num(v) > 0 ? num(v) : 0);

function gitOf(input, dir, env, now) {
  const v = input.vcs;
  if (obj(v) && typeof v.branch === 'string' && v.branch.trim()) {
    const changes = countOf(v.modified) + countOf(v.staged) + countOf(v.untracked) + countOf(v.changes);
    return { branch: v.branch, changes, dirty: v.dirty === true || changes > 0, ahead: num(v.ahead) ?? 0, behind: num(v.behind) ?? 0 };
  }
  if (v !== undefined || !dir) return null;
  return gitStatusCached(dir, env, now);
}

// agy refreshes the line often and `git status` costs 20 to 40 ms in a mid-sized repository, so a result is reused for
// a few seconds from a small file beside the route state. On a slow repository (a network or Windows drive) the run
// hits its 400 ms limit: the last known branch stays on the line, the next try waits 1 minute, doubling up to 5 while
// it keeps timing out, and an exclusive lock file lets one refresh at a time collect while the others show the cache.
const GIT_TTL_MS = 5000;
const GIT_SLOW_MS = 60_000;
const GIT_SLOW_MAX_MS = 300_000;
const GIT_LOCK_STALE_MS = 60_000;

const gitShape = (git) => (obj(git) && typeof git.branch === 'string' && !/[\u0000-\u001f\u007f-\u009f]/.test(git.branch)
  ? { branch: git.branch, changes: num(git.changes) ?? 0, dirty: git.dirty === true, ahead: num(git.ahead) ?? 0, behind: num(git.behind) ?? 0, ...(git.partial === true ? { partial: true } : {}) }
  : null);

const gitWait = (w) => (num(w) !== null && w >= GIT_TTL_MS && w <= GIT_SLOW_MAX_MS ? w : GIT_TTL_MS);

const gitStatusText = (dir) => execFileSync('git', ['-C', dir, '--no-optional-locks', 'status', '--porcelain=v2', '--branch'], { encoding: 'utf8', timeout: 400, stdio: ['ignore', 'pipe', 'ignore'] });

// True when this process now holds the lock; false when a fresh lock belongs to another refresh. A lock older than a
// minute is first renamed to a name of this process's own, so of two refreshes that find it stale only one takes it.
function takeGitLock(lock, now) {
  try {
    writeFileSync(lock, String(now), { flag: 'wx' });
    return true;
  } catch (e) {
    if (e?.code !== 'EEXIST') return true; // a read-only state folder runs git unlocked, as before
  }
  try {
    const at = Number(readFileSync(lock, 'utf8')) || statSync(lock).mtimeMs;
    if (Math.abs(now - at) < GIT_LOCK_STALE_MS) return false;
    const mine = `${lock}.${process.pid}`;
    renameSync(lock, mine);
    rmSync(mine, { force: true });
    writeFileSync(lock, String(now), { flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}

export function gitStatusCached(dir, env, now, run = gitStatusText) {
  const file = join(stateRoot(env), 'hud', `git-${createHash('sha256').update(dir).digest('hex').slice(0, 16)}.json`);
  let hit = null;
  try {
    hit = JSON.parse(readFileSync(file, 'utf8'));
    if (!obj(hit)) hit = null;
  } catch {
    // no cache yet
  }
  const last = gitShape(hit?.git);
  if (hit && Math.abs(now - hit.at) < gitWait(hit.wait)) return last;
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  } catch {
    // a read-only state folder only costs the cache
  }
  const lock = `${file}.lock`;
  if (!takeGitLock(lock, now)) return last;
  let git = null;
  let wait = GIT_TTL_MS;
  try {
    try {
      const out = run(dir);
      const head = /^# branch\.head (.+)$/m.exec(out)?.[1];
      const ab = /^# branch\.ab \+(\d+) -(\d+)$/m.exec(out);
      const changes = out.split('\n').filter((l) => l && !l.startsWith('#')).length;
      if (head && head !== '(detached)') git = gitShape({ branch: head, changes, dirty: changes > 0, ahead: ab ? Number(ab[1]) : 0, behind: ab ? Number(ab[2]) : 0 });
    } catch (e) {
      if (e?.code === 'ETIMEDOUT') {
        const prev = gitWait(hit?.wait);
        wait = prev >= GIT_SLOW_MS ? Math.min(prev * 2, GIT_SLOW_MAX_MS) : GIT_SLOW_MS;
        const branch = last ? null : currentBranch(dir)?.branch;
        git = last ?? gitShape(branch ? { branch, partial: true } : null); // partial: only the branch is known
      }
    }
    try {
      writeFileSync(`${file}.${process.pid}`, JSON.stringify(wait === GIT_TTL_MS ? { at: now, git } : { at: now, git, wait }));
      renameSync(`${file}.${process.pid}`, file);
    } catch {
      // a read-only state folder only costs the cache
    }
  } finally {
    rmSync(lock, { force: true });
  }
  return git;
}

function workspaceDirs(input) {
  const w = input.workspace;
  const dirs = [obj(w)?.project_dir, obj(w)?.current_dir, typeof w === 'string' ? w : null, ...(Array.isArray(input.workspace_paths) ? input.workspace_paths : []), input.cwd];
  return [...new Set(dirs.filter((d) => typeof d === 'string' && d.trim()))];
}

/**
 * M06: leaves agy's own context figure beside this conversation's route state for the hooks (context-pressure.mjs).
 * Only a conversation with route state in one of its workspaces gets a file; nothing else is written.
 */
export function leaveContextFigure(input, opts = {}) {
  const data = obj(input) ?? {};
  const pct = contextOf(data)?.pct;
  const route = routeOf(data, opts.env ?? process.env);
  if (pct == null || !route) return;
  recordContext(route.dir, route.id, pct, { env: opts.env ?? process.env, now: opts.now ?? Date.now() });
}

function routeOf(input, env) {
  const id = input.conversation_id ?? input.conversationId;
  for (const dir of workspaceDirs(input)) {
    const file = sessionPath(dir, id, env);
    if (!file || !existsSync(file)) continue;
    try {
      const state = JSON.parse(readFileSync(file, 'utf8'));
      if (obj(state) && typeof state.route === 'string' && state.route) return { state, dir, id };
    } catch {
      return null;
    }
  }
  return null;
}

function list(dir, limit = 400) {
  try {
    return readdirSync(dir).slice(0, limit);
  } catch {
    return [];
  }
}

// The open criterion's step comes from the evidence files the loop names `<id>-red.log`, `<id>-green.log`,
// `<id>-surface.*` and `<id>-cleanup.*` (`<id>-a<n>-…` from attempt 2), in the folders the goal record points at, else in
// every `.litgravity/evidence/` folder. The map has six stops, so SURFACE marks VERIFY done and CLEAN marks REVIEW done;
// a step counts as done once any later step has its file, and RECORD is current until the criterion passes.
function stageOf(goal, dir) {
  const crit = goal.open;
  const named = Array.isArray(crit?.evidence) ? crit.evidence.filter((p) => typeof p === 'string') : [];
  let folders = [...new Set(goal.paths.map((p) => join(dir, dirname(p))))];
  if (!folders.length) folders = list(join(dir, '.litgravity', 'evidence'), 50).map((d) => join(dir, '.litgravity', 'evidence', d));
  const files = [...named.map((p) => p.split('/').pop()), ...folders.flatMap((f) => list(f))];
  const attempt = num(crit.attempt) > 1 ? `-a${num(crit.attempt)}` : '';
  const id = String(crit.id ?? '').replace(/[^A-Za-z0-9_-]/g, '');
  const has = (kind) => Boolean(id) && files.some((f) => f.startsWith(`${id}${attempt}-${kind}.`));
  const proof = [files.some((f) => /^before\./.test(f)), has('red'), has('green'), has('surface'), has('cleanup')];
  const last = proof.lastIndexOf(true);
  return { current: Math.max(last + 1, 0), id };
}

// A goal record still `active` whose every criterion passed: the work is recorded but the goal is not closed yet. The map
// stays on its last stop (RECORD) instead of going back to the first one (9.207).
function settledGoalOf(route) {
  const rec = goalRecordOf(route)?.rec;
  if (!rec || rec.status !== 'active' || !Array.isArray(rec.criteria) || !rec.criteria.length) return null;
  if (!rec.criteria.every((c) => c?.status === 'pass')) return null;
  return { open: null, pass: rec.criteria.length, total: rec.criteria.length, paths: [], stage: { current: MAPS.loop.length - 1, id: '' } };
}

function goalOf(route) {
  const payload = { conversationId: route.id, workspacePaths: [route.dir] };
  const goal = openGoal(payload, route.state, route.dir);
  if (!goal) return settledGoalOf(route);
  let paths = [];
  try {
    const rec = JSON.parse(readFileSync(join(route.dir, goal.path), 'utf8'));
    paths = rec.criteria.flatMap((c) => (Array.isArray(c?.evidence) ? c.evidence.filter((p) => typeof p === 'string' && !p.startsWith('ledger:')) : []));
  } catch {
    // the record was readable a moment ago; without the paths the stage falls back to the evidence folders
  }
  return { ...goal, paths, stage: stageOf({ ...goal, paths }, route.dir) };
}

function planOf(route) {
  const file = activePlan({ conversationId: route.id, workspacePaths: [route.dir] }, route.dir);
  if (!file) return null;
  try {
    const rows = planRows(readFileSync(join(route.dir, file), 'utf8'));
    if (!rows.length) return null;
    const open = rows.filter((r) => !r.done);
    const allBlocked = open.length > 0 && open.every((r) => /^BLOCKED:/iu.test(r.title));
    return { done: rows.filter((r) => r.done).length, total: rows.length, next: open[0]?.id ?? null, title: open[0]?.title ?? '', allBlocked };
  } catch {
    return null;
  }
}

function teamOf(route) {
  const base = join(route.dir, '.litgravity', 'team');
  let best = null;
  for (const name of list(base, 40)) {
    const file = join(base, name, 'team.json');
    try {
      const team = JSON.parse(readFileSync(file, 'utf8'));
      if (team.status === 'archived' || !Array.isArray(team.members)) continue;
      const mtime = statSync(file).mtimeMs;
      if (!best || mtime > best.mtime) best = { mtime, members: team.members.filter(obj).map((m) => ({ name: tame(m.name ?? m.id ?? 'member').slice(0, 24), status: String(m.status ?? 'pending') })) };
    } catch {
      // a packet being rewritten or a stray folder: skip it
    }
  }
  return best && best.members.length ? best.members : null;
}

// The goal record this conversation is bound to (the hooks saw it touch the record, or the record names it), newest
// first, with its write time.
function goalRecordOf(route) {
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

// Why the session waits on the user, from what is on record: agy's own agent state, the reason the Stop hook saved
// when the turn ended, or a goal record that stopped on a decision or a blocker. null when nothing says so.
const GOAL_WAITS = { needs_user_decision: 'decision', blocked: 'BLOCKED', review_blocked: 'BLOCKED' };
function waitingOf(input, route) {
  const saved = route ? obj(route.state.waiting)?.reason : null;
  if (typeof saved === 'string' && saved) return saved;
  const goal = route ? GOAL_WAITS[goalRecordOf(route)?.rec.status] : null;
  if (goal) return goal;
  return agentStateOf(input) === 'turn' ? 'turn' : null;
}

// When the work on this route last started: its activation, or a later prompt on the same route (a `continue` keeps the
// activation but is a new task, so a finish written before it is not this task's).
const startedAt = (route) => {
  const at = num(route.state.activatedAt);
  const again = num(route.state.continuedAt);
  return at !== null && again !== null ? Math.max(at, again) : (at ?? again);
};

// True for DONE_MS after a plan or goal of this route was finished: a plan under plans/ whose rows are all ticked, or
// the bound goal record set to done, written after the route started. An older finish never shows.
function doneOf(route, now) {
  const since = startedAt(route) ?? now;
  const fresh = (t) => t >= since && now - t <= DONE_MS && t <= now + 1000;
  const goal = goalRecordOf(route);
  if (goal?.rec.status === 'done' && fresh(goal.mtime)) return true;
  const plans = join(route.dir, 'plans');
  for (const name of list(plans, 100).filter((f) => f.endsWith('.md'))) {
    try {
      const mtime = statSync(join(plans, name)).mtimeMs;
      if (!fresh(mtime)) continue;
      const rows = planRows(readFileSync(join(plans, name), 'utf8'));
      if (rows.length && rows.every((r) => r.done)) return true;
    } catch {
      // unreadable plan: no finish to show
    }
  }
  return false;
}

// True while the run's own plan has an open row (the plan its route state names, not whichever plan in the folder is open);
// a run whose route state names no plan falls back to the plan the card shows.
function runPlanOpen(route) {
  const named = route.state.planPath;
  if (typeof named !== 'string' || !/^plans\/[^/\\]+\.md$/u.test(named)) return Boolean(planOf(route));
  try {
    return planRows(readFileSync(join(route.dir, named), 'utf8')).some((r) => !r.done);
  } catch {
    return false;
  }
}

// True once the route's run was finished and nothing newer started: the bound goal record is `done`, or the top thread
// was marked done by the Stop hook, both written since the route started. Unlike doneOf it does not age out, so every
// surface keeps telling the same story after the DONE label is gone (9.208).
function restedOf(route, env) {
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

// The review-work lanes of the review folder written since the route started (`.litgravity/evidence/<slug>/review/`),
// each with the verdict its `lane-N-<name>.md` reports, or null while it has not reported. null before any folder.
function reviewLanesOf(route) {
  const since = num(route.state.activatedAt) ?? 0;
  const base = join(route.dir, '.litgravity', 'evidence');
  let best = null;
  for (const slug of list(base, 50)) {
    const dir = join(base, slug, 'review');
    try {
      const mtime = statSync(dir).mtimeMs;
      if (mtime >= since - 1000 && (!best || mtime > best.mtime)) best = { dir, mtime };
    } catch {
      // no review folder under this slug
    }
  }
  if (!best) return null;
  const files = list(best.dir, 200);
  return REVIEW_LANES.map((name, i) => {
    const file = files.find((f) => f === `lane-${i + 1}-${name}.md`);
    if (!file) return { name, verdict: null };
    try {
      const head = readFileSync(join(best.dir, file), 'utf8').slice(0, 2048);
      return { name, verdict: /^verdict:\s*(PASS|FAIL|BLOCKED)\b/im.exec(head)?.[1]?.toUpperCase() ?? null };
    } catch {
      return { name, verdict: null };
    }
  });
}

function lanesSegment(lanes, { g, caps }) {
  const sp = (t, role, extra = {}) => ({ t, role, ...extra });
  const glyph = { PASS: g.done, FAIL: g.fail, BLOCKED: g.warn };
  const reported = lanes.filter((l) => l.verdict).length;
  const count = sp(` ${reported}/${lanes.length}`, 'accent', { b: true });
  const named = lanes.flatMap((l, i) => [
    ...(i ? [sp(' ', 'dim')] : []),
    l.verdict ? sp(l.name, `lane${i + 1}`, { b: true }) : sp(l.name, 'empty'),
    sp(` ${l.verdict ? glyph[l.verdict] : g.todo}`, l.verdict ? `lane${i + 1}` : 'empty'),
  ]);
  const blocks = lanes.map((l, i) => (l.verdict ? sp(caps ? g.lane : g.full, `lane${i + 1}`) : sp(caps ? g.idle : g.empty, 'empty')));
  return { id: 'lanes', prio: 4, forms: [[...named, count], [...blocks, count], [count]] };
}

// A segment is a list of forms, richest first; a form is a list of spans { t, fg, bg, b }. `keep` marks the brand,
// which shrinks but never goes.

// A segment is a list of forms, richest first; a form is a list of spans { t, role, bg, b } (or { brand } for the
// mark). `keep` marks the mark, which shrinks but never goes.
function segments(input, ctx) {
  const { g, now, env } = ctx;
  const segs = [];
  const sp = (t, role = 'accent', extra = {}) => ({ t, role, ...extra });
  const version = shownVersion();
  const bare = [{ brand: `[${g.fire}LIT]` }];
  segs.push({ id: 'brand', prio: 0, keep: true, forms: version ? [[{ brand: `[${g.fire}LIT v${version}]` }], bare] : [bare] });

  const model = modelOf(input);
  if (model) {
    const short = clean(model.short, 18, g);
    segs.push({ id: 'model', prio: 5, forms: [[sp(short), ...(model.effort ? [sp(` [${model.effort}]`)] : [])], [sp(short)]] });
  }

  const dir = workspaceDirs(input).at(-1) ?? null;
  const ah = autoHandoffStatus(ctx.route?.dir ?? dir, env);
  const c = contextOf(input);
  if (c) {
    const pct = Math.round(c.pct);
    const band = bandOf(pct, 'accent', ah.percent);
    const size = c.size ? `/${windowSize(c.size)}` : '';
    segs.push({ id: 'ctx', prio: 3, forms: [
      [sp('ctx '), ...gauge(pct, 3, band, ctx), sp(` ${pct}%${size}`, band)],
      [sp('ctx '), sp(`${pct}%${size}`, band)],
      [sp('ctx '), sp(`${pct}%`, band)],
    ] });
  }

  const pair = quotaPairOf(input, model);
  const quota = quotaOf(input, model);
  if (pair) {
    const b5 = bandOf(pair.h5.used, 'green');
    const b1 = bandOf(pair.w1.used, 'green');
    const warns = [pair.h5.runOut, pair.w1.runOut].filter(Boolean);
    const warnSpan = warns.length ? [sp(` ${warns.join(' ')}`, 'amber', { b: true })] : [];
    segs.push({ id: 'limits', prio: 6, forms: [
      [sp('5h '), sp(`${pair.h5.used}%`, b5), sp(' 1w '), sp(`${pair.w1.used}%`, b1), ...warnSpan],
      [sp('5h '), sp(`${pair.h5.used}%`, b5), sp(' 1w '), sp(`${pair.w1.used}%`, b1)],
    ] });
  }
  if (quota) {
    const used = Math.round(100 - quota.left);
    const band = bandOf(used, 'green');
    const gap = ctx.caps ? [] : [sp(' ')]; // the round caps close a gauge; bare cells need the space
    const reset = quota.reset && quota.reset > 0 ? [sp(` ${g.reset} ${resetIn(quota.reset)}`)] : [];
    segs.push({ id: 'quota', prio: 6, forms: [
      [sp('quota '), ...gauge(used, 2, band, ctx), ...gap, sp(`${used}%`, band), ...reset],
      [sp('quota '), ...gauge(used, 2, band, ctx), ...gap, sp(`${used}%`, band)],
      [sp('quota '), sp(`${used}%`, band)],
    ] });
  }

  const { route, waiting, done } = ctx;
  const state = agentStateOf(input);
  if (route) {
    const name = clean(shownRoute(route.state.route), 24, g);
    const at = num(route.state.activatedAt);
    const timer = at !== null && now >= at ? [sp(` ${clock(now - at)}`, 'dim')] : [];
    const live = state === 'live' ? [sp(` ${g.now}`, 'accent', { b: true })] : [];
    // The mark at the start of the row is the one LIT badge: the route is shown by its name, never by a second badge. The
    // cells the old chip took stay on each form as its ghost (see fit), so no other part of the row moves.
    const chip = g.fire ? 8 : 5; // ' 🔥 LIT ' or '[LIT]'
    const forms = [];
    const ghosts = [];
    if (route.state.lastKind === 'ignite' && at !== null && now - at < IGNITION_MS) {
      forms.push([sp('IGNITED', 'pink', { b: true }), sp(` ${g.mid} ${name}${g.fire ? ` ${g.fire}` : ''}`, 'accent', { b: true })]);
      ghosts.push(chip + 1);
    }
    forms.push([sp(name, 'accent', { b: true }), ...timer, ...live], [sp(name, 'accent', { b: true })], [sp(name, 'accent', { b: true })]);
    ghosts.push(chip + 3, chip + 3, 0);
    segs.push({ id: 'lit', prio: 1, forms, ghosts });
    const flow = flowSegment(route, ctx);
    if (flow) segs.push(flow);
    const threads = threadSegment(route, ctx);
    if (threads) segs.push(threads);
    const lanes = ROUTE_LOOKS[route.state.route] === 'review' ? reviewLanesOf(route) : null;
    if (lanes) segs.push(lanesSegment(lanes, ctx));
  }

  if (waiting) {
    const why = waiting === 'turn' || waiting === 'asked' ? '' : ` ${g.mid} ${clean(waiting, 12, g)}`;
    segs.push({ id: 'attention', prio: 2, forms: [[sp(`${g.warn} YOUR TURN${why}`, 'amber', { b: true })], [sp(`${g.warn} YOUR TURN`, 'amber', { b: true })], [sp(g.warn, 'amber', { b: true })]] });
  } else if (done) {
    segs.push({ id: 'attention', prio: 2, forms: [[sp(`${g.spark} DONE ${g.spark}`, 'green', { b: true })], [sp('DONE', 'green', { b: true })]] });
  }
  if (state === 'error') segs.push({ id: 'attention', prio: 2, forms: [[sp(`${g.fail} error`, 'red', { b: true })], [sp(g.fail, 'red', { b: true })]] });

  const others = othersSegment(input, ctx);
  if (others) segs.push(others);

  const cost = costOf(input);
  if (cost !== null) segs.push({ id: 'cost', prio: 9, forms: [[sp(`$${cost < 10 ? cost.toFixed(2) : cost.toFixed(1)}`)]] });

  const tasks = num(input.task_count);
  if (tasks !== null && tasks > 0) segs.push({ id: 'tasks', prio: 8, forms: [[sp(`bg ${Math.round(tasks)}`)]] });

  if (ah.state === 'on') segs.push({ id: 'handoff', prio: 5, forms: [[sp(`handoff@${ah.percent}%`, 'dim')]] });
  else if (ah.state === 'invalid') segs.push({ id: 'handoff', prio: 5, forms: [[sp(`handoff ${g.warn}`, 'amber', { b: true })]] });

  const git = gitOf(input, dir, env, now);
  if (git) {
    const sync = `${git.ahead > 0 ? `↑${git.ahead}` : ''}${git.behind > 0 ? `↓${git.behind}` : ''}`;
    const mark = g === GLYPHS.ascii ? sync.replace(/↑/g, '+').replace(/↓/g, '-') : sync;
    const text = `git ${clean(git.branch, 28, g)}${git.changes > 0 ? ` +${git.changes}` : ''}${git.partial ? '' : ` ${mark || g.done}`}`;
    segs.push({ id: 'git', prio: 7, forms: [[sp(text)], [sp(`git ${clean(git.branch, 14, g)}`)]] });
  }

  const title = clean(input.conversation_title, 28, g);
  if (title) segs.push({ id: 'title', prio: 10, forms: [[sp(title)]] });
  const lastPrompt = clean(input.last_prompt ?? input.lastPrompt, 32, g);
  if (lastPrompt) segs.push({ id: 'prompt', prio: 11, forms: [[sp(lastPrompt, 'dim')], [sp(clean(input.last_prompt ?? input.lastPrompt, 14, g), 'dim')]] });
  return segs;
}

// Below 70% the gauge keeps its own colour; 70% turns it yellow and 90% red, as the family gauges do. With auto handoff
// on at `limit` (1..99) the bands move to ten points under it and to it.
const bandOf = (pct, calm, limit = null) => {
  const red = Number.isInteger(limit) && limit >= 1 && limit <= 99 ? limit : 90;
  return pct >= red ? 'red' : pct >= (red === limit ? limit - 10 : 70) ? 'yellow' : calm;
};

// Whole cells and the partial step of the cell being filled, for one percent. Unicode has eighths, ASCII a ramp of four.
function fillOf(pct, cells, steps) {
  const p = Math.max(0, Math.min(100, pct));
  const exact = (p * cells) / 100;
  const full = Math.floor(exact);
  const part = full < cells && exact > full ? Math.max(1, Math.min(steps - 1, Math.round((exact - full) * steps))) : 0;
  return { full, part };
}

// How far a whole percent sits inside the run of percents that draw the same cells, as (0, 1]. The cell being filled
// brightens by it, so neighbouring percents differ even where the glyphs do not.
export function stepWithin(pct, same) {
  const p = Math.round(Math.max(0, Math.min(100, pct)));
  let lo = p;
  let hi = p;
  while (lo > 0 && same(lo - 1, p)) lo -= 1;
  while (hi < 100 && same(hi + 1, p)) hi += 1;
  return (p - lo + 1) / (hi - lo + 1);
}

function blockBar(pct, cells, role, g) {
  const steps = g.partial.length;
  const { full, part } = fillOf(pct, cells, steps);
  const shade = stepWithin(pct, (a, b) => { const x = fillOf(a, cells, steps); const y = fillOf(b, cells, steps); return x.full === y.full && x.part === y.part; });
  // The cell being filled: the partial one, or the last whole one when the fill ends on a cell edge.
  const lead = part ? { t: g.partial[part], role, shade } : full ? { t: g.full, role, shade } : null;
  const whole = { t: g.full.repeat(part ? full : Math.max(0, full - 1)), role };
  return [[whole, ...(lead ? [lead] : [])], { t: g.empty.repeat(cells - full - (part ? 1 : 0)), role: 'empty' }];
}

// A gauge of bare cells, or with round caps in the same cells where the terminal draws them (the auto rule found a font):
// the caps take the colour of the end they close and the unfilled cells become one smooth track. Never a bracket.
function gauge(pct, cells, role, { g, caps }) {
  const [fill, rest] = blockBar(pct, cells, role, g);
  if (!caps) return [...fill, rest];
  return [
    { t: caps[0], role: pct > 0 ? role : 'track' },
    ...fill.map((span) => ({ ...span, bg: 'track' })),
    { t: ' '.repeat(rest.t.length), role: 'empty', bg: 'track' },
    { t: caps[1], role: pct >= 100 ? role : 'track' },
  ];
}

// The 256-colour cube and grey ramp as RGB, for a role that has no RGB of its own.
const xterm256 = (n) => {
  if (n >= 232) return Array(3).fill(8 + (n - 232) * 10);
  const v = [0, 95, 135, 175, 215, 255];
  const i = n - 16;
  return [v[Math.floor(i / 36)], v[Math.floor(i / 6) % 6], v[i % 6]];
};
const mixRgb = (a, b, k) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
// In truecolor the cell being filled is drawn between the track and its own colour, brighter as the percent climbs.
function shadeCode(role, shade) {
  const r = ROLES[role];
  if (!r) return '';
  return `38;2;${mixRgb(ROLES.track.rgb, r.rgb ?? xterm256(r.c256), 0.4 + 0.6 * shade).join(';')}`;
}

// The route's place on its map, drawn as the family card draws it: done stops dim with a check, the current stop a
// filled chip in the accent, the stops ahead dim with a dot; accent `━` rails into done and current stops, a grey `━`
// leaving the current stop, grey `─` further ahead.
function mapForms(labels, current, detail, g) {
  const ascii = g === GLYPHS.ascii;
  const short = (l) => l.replace(/^[A-Za-z]+/, (w) => w.slice(0, 3));
  const stop = (label, i, cut) => {
    const text = cut ? short(label) : label;
    if (i === current) return ascii ? { t: `[${text}]`, role: 'accent', b: true } : { t: ` ${text} `, role: 'ink', bg: 'accent', b: true, stage: true };
    return { t: `${text} ${i < current ? g.done : g.todo}`, role: 'dim' };
  };
  const track = ({ rail, cut = false, window = false }) => {
    const shown = labels.map((_, i) => i).filter((i) => !window || Math.abs(i - Math.min(current, labels.length - 1)) <= 1);
    const out = [];
    if (window && shown[0] > 0) out.push({ t: `${g.ellipsis} `, role: 'dim' });
    shown.forEach((i, k) => {
      if (k) out.push(rail ? { t: ` ${i <= current + 1 ? g.rail : g.link} `, role: i <= current ? 'accent' : 'rail' } : { t: ' ' });
      out.push(stop(labels[i], i, cut));
    });
    if (window && shown.at(-1) < labels.length - 1) out.push({ t: ` ${g.ellipsis}`, role: 'dim' });
    return out;
  };
  const variants = [{ rail: true }, { rail: false }, { rail: false, cut: true }, { rail: false, cut: true, window: true }];
  return [...variants.map((v, i) => (i < 2 ? [...track(v), ...detail] : track(v))), [stop(labels[Math.min(current, labels.length - 1)], current, false)]];
}

function flowSegment(route, ctx) {
  const { g } = ctx;
  const finished = Boolean(ctx.done || ctx.rested);
  const r = route.state.route;
  const sp = (t, role = 'accent', extra = {}) => ({ t, role, ...extra });
  if (r === 'lit-team') {
    const members = teamOf(route);
    if (!members) return null;
    const tone = { reported: 'dim', active: 'green', pending: 'dim', blocked: 'red' };
    const glyph = { reported: g.done, active: g.lane, pending: g.idle, blocked: g.fail };
    const dots = members.slice(0, 8).map(({ status: s }) => sp(glyph[s] ?? g.idle, tone[s] ?? 'dim'));
    const live = members.filter((m) => m.status === 'active').length;
    const settled = members.filter((m) => m.status === 'reported').length;
    return { id: 'flow', prio: 4, forms: [[...dots, sp(` ${live} ${live === 1 ? 'lane' : 'lanes'} ${g.mid} ${settled}/${members.length} reported`, 'dim')], [...dots, sp(` ${live} ${live === 1 ? 'lane' : 'lanes'}`, 'dim')]] };
  }
  const goal = GOAL_ROUTES.has(r) ? goalOf(route) : null;
  if (goal) {
    const detail = [sp('  goal ', 'dim'), sp(`${goal.pass}/${goal.total}`, 'accent', { b: true })];
    return { id: 'flow', prio: 4, forms: mapForms(MAPS.loop, finished ? MAPS.loop.length : goal.stage.current, detail, g) };
  }
  const entry = ENTRY[r];
  if (!entry) return null;
  const [family, entryAt] = entry;
  const labels = [...MAPS[family]];
  const at = finished ? labels.length : entryAt;
  let detail = [];
  if (r === 'start-work') {
    const plan = planOf(route);
    if (plan && !finished) {
      labels[at] = `${labels[at]} ${plan.done}/${plan.total}`;
      if (plan.next) detail = [sp(`  next ${g.next} ${plan.next}`, 'dim')];
    }
  }
  return { id: 'flow', prio: 4, forms: mapForms(labels, at, detail, g) };
}

// Count chain for the top frame: recorded n/total -> plan checkboxes -> goal criteria -> steps N -> null.
// A count appears only when both numbers are real. When only the done count is known, show "N steps".
// Returns null when there is nothing to show.
function topCount(route, top) {
  if (Number.isInteger(top?.n) && Number.isInteger(top?.total)) return `${top.n}/${top.total}`;
  // Plan-ref hand-off: the plan ref from a finished predecessor carries to the successor.
  const ref = top?.ref?.plan;
  if (ref) {
    try {
      const rows = planRows(readFileSync(join(route.dir, ref), 'utf8'));
      if (rows.length) return `${rows.filter((r) => r.done).length}/${rows.length}`;
    } catch { /* plan unreadable */ }
  }
  const goal = GOAL_ROUTES.has(route.state.route) ? openGoal({ conversationId: route.id, workspacePaths: [route.dir] }, route.state, route.dir) : null;
  if (goal) return `${goal.pass}/${goal.total}`;
  if (Number.isInteger(top?.n) && top.n > 0) return `${top.n} steps`;
  return null;
}

function threadSegment(route, ctx) {
  const { env, now } = ctx;
  const sp = (t, role = 'accent', extra = {}) => ({ t, role, ...extra });
  const dir = workspaceDirs({ workspace: route.dir, cwd: route.dir })[0];
  if (!dir) return null;
  const stack = readStack(dir, route.id, env);
  const lanes = readLanes(dir, route.id, env, now);
  const activeLanes = lanes.filter((l) => l.status === 'active');
  const paused = stack ? stack.frames.filter((f) => f.status === 'paused') : [];
  if ((!stack || stack.frames.length < 2) && !activeLanes.length) return null;
  const top = stack?.frames.at(-1);
  const count = topCount(route, top);
  const parts = [];
  if (count) parts.push(sp(count, 'accent'));
  if (activeLanes.length > 0) {
    parts.push(sp(`${count ? ' ' : ''}+${activeLanes.length} ${activeLanes.length === 1 ? 'lane' : 'lanes'}`, 'dim'));
  } else if (paused.length > 0) {
    parts.push(sp(`${count ? ' ' : ''}+${paused.length} paused`, 'dim'));
  }
  if (!parts.length) return null;
  const short = activeLanes.length > 0
    ? [sp(`+${activeLanes.length} ${activeLanes.length === 1 ? 'lane' : 'lanes'}`, 'dim')]
    : paused.length > 0 ? [sp(`+${paused.length} paused`, 'dim')] : [];
  return { id: 'threads', prio: 5, forms: [parts, short.length ? short : parts] };
}

// A start-work in another conversation whose plan is all ticked: shown as done for this long after its last hook event.
const FINISHED_MS = 60_000;

function finishedWork(dir, id, env) {
  try {
    const state = JSON.parse(readFileSync(sessionPath(dir, id, env), 'utf8'));
    if (state?.route !== 'start-work') return false;
    const plan = activePlan({ conversationId: id, workspacePaths: [dir] }, dir);
    const rows = plan ? planRows(readFileSync(join(dir, plan), 'utf8')) : [];
    return rows.length > 0 && rows.every((r) => r.done);
  } catch {
    return false;
  }
}

// The other conversations of this workspace, from their liveness records: `+N running · M idle`, and `K done` for a
// start-work that finished in the last minute. One row has room for counts only; a lone other session still shows.
function othersSegment(input, ctx) {
  const { g, env, now } = ctx;
  const self = input.conversation_id ?? input.conversationId;
  const dir = workspaceDirs(input)[0];
  const probe = dir ? sessionPath(dir, 'probe', env) : null;
  if (!probe) return null;
  const counts = { running: 0, idle: 0, done: 0 };
  for (const rec of listLive(dirname(probe), now)) {
    if (rec.id === self || rec.state === 'ended') continue;
    if (finishedWork(dir, rec.id, env)) {
      if (now - Date.parse(rec.at) <= FINISHED_MS) counts.done += 1;
    } else {
      counts[rec.state === 'alive' ? 'running' : 'idle'] += 1;
    }
  }
  const parts = Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`);
  if (!parts.length) return null;
  const total = counts.running + counts.idle + counts.done;
  const sp = (t) => ({ t, role: 'dim' });
  return { id: 'others', prio: 6, forms: [[sp(`+${parts.join(` ${g.mid} `)}`)], [sp(`+${total} other${total === 1 ? '' : 's'}`)], [sp(`+${total}`)]] };
}

// Display order: the mark, model [effort], context, quota, then the route and its map, then the extras.
const ORDER = ['brand', 'model', 'ctx', 'quota', 'limits', 'handoff', 'lit', 'attention', 'flow', 'lanes', 'threads', 'others', 'cost', 'tasks', 'git', 'title', 'prompt'];

function layout(segs, pick, g) {
  const shown = ORDER.flatMap((id) => segs.filter((s) => s.id === id && pick.get(s) !== null));
  const spans = [];
  shown.forEach((s, i) => {
    if (i === 1) spans.push({ t: ` ${g.head} `, role: 'accent', sep: true });
    else if (i > 1) spans.push({ t: ` ${g.sep} `, role: 'accent', sep: true });
    spans.push(...s.forms[pick.get(s)]);
  });
  return spans;
}

const spanText = (s) => s.brand ?? s.t;
const spanWidth = (spans) => spans.reduce((w, s) => w + visibleWidth(spanText(s)), 0);

// Three passes, most important first. The core segments (mark, route, attention, context, map, model) that fit at
// their shortest form are kept; each then grows to the richest form the width allows, the mark's version after the
// others; the extras (quota, git, tasks, cost, title) fill what is left. A narrow terminal loses the title long before
// the route or the context gauge.
//
// The route used to carry a second badge, and the cells that badge took are `ghosts` of the route's forms. The three passes
// count them, so every segment is chosen exactly as in the released row; a last pass without them gives the freed cells to
// the mark's version and to nothing else. At every width the row therefore shows what the released row showed, minus the
// duplicate badge, and the version where it fits.
const CORE_PRIO = 5;

function fit(segs, width, g) {
  const pick = new Map(segs.map((s) => [s, null]));
  let ghosted = true;
  const ghost = () => segs.reduce((n, s) => n + (pick.get(s) === null ? 0 : s.ghosts?.[pick.get(s)] ?? 0), 0);
  const fits = () => spanWidth(layout(segs, pick, g)) + (ghosted ? ghost() : 0) <= width;
  const byImportance = [...segs].sort((a, b) => a.prio - b.prio);
  const core = byImportance.filter((s) => s.prio <= CORE_PRIO);
  for (const s of core) {
    pick.set(s, s.forms.length - 1);
    if (!fits() && !s.keep) pick.set(s, null);
  }
  const grow = (s, from, richest = 0) => {
    for (let f = richest; f < from; f += 1) {
      const was = pick.get(s);
      pick.set(s, f);
      if (fits()) return;
      pick.set(s, was);
    }
  };
  const mark = core.filter((x) => x.keep);
  for (const s of core.filter((x) => !x.keep)) if (pick.get(s) !== null) grow(s, pick.get(s));
  for (const s of mark) grow(s, pick.get(s));
  for (const s of byImportance.filter((x) => x.prio > CORE_PRIO)) grow(s, s.forms.length);
  ghosted = false;
  for (const s of mark) grow(s, pick.get(s));
  const spans = layout(segs, pick, g);
  if (spanWidth(spans) <= width) return spans;
  const out = [];
  let left = width;
  for (const s of spans) {
    const text = spanText(s);
    const w = visibleWidth(text);
    if (w <= left) { out.push(s); left -= w; continue; }
    out.push({ ...s, brand: undefined, t: clipCells(text, Math.max(left, 1), g.ellipsis) });
    break;
  }
  return out;
}

// The lit-adhd rainbow: every cell of the line takes its own step round the colour wheel, pills
// included (their ground turns, lightened so the dark ink keeps 4.5:1), and the whole wheel moves one
// step per 10-second bucket, so a repaint inside a bucket is identical and nothing flashes. Only the
// colour of fixed glyphs changes; widths and text are those of the plain line. NO_COLOR is the plain
// depth and gets no escape at all.
const RAINBOW_STEP = 15;
const RAINBOW_BUCKET_MS = 10_000;
const RAINBOW_INK = [20, 20, 24];
const BASIC_HUES = [31, 33, 32, 36, 34, 35];

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0; let g = 0; let b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

const cube = ([r, g, b]) => 16 + 36 * Math.round(r / 255 * 5) + 6 * Math.round(g / 255 * 5) + Math.round(b / 255 * 5);

function rainbowCode(rgb, depth, ground, hue) {
  if (depth === 'truecolor') return `${ground ? 48 : 38};2;${rgb.join(';')}`;
  if (depth === '256') return `${ground ? 48 : 38};5;${cube(rgb)}`;
  return String(BASIC_HUES[Math.floor(hue / 60) % BASIC_HUES.length] + (ground ? 10 : 0));
}

function rainbowSpan(s, depth, state) {
  let out = '';
  const chars = [...s.t];
  const pill = state.round && s.bg && s.bg !== 'track' && s.t.startsWith(' ') && s.t.endsWith(' ') && s.t.trim();
  chars.forEach((raw, i) => {
    const cell = state.cell++;
    const cap = pill && (i === 0 ? CAPS[0] : i === chars.length - 1 ? CAPS[1] : null);
    const ch = cap || raw;
    if (ch === ' ' && !s.bg) { out += ch; return; }
    const hue = (cell * RAINBOW_STEP + state.bucket * RAINBOW_STEP * 2) % 360;
    const codes = [s.b ? '1' : ''];
    if (cap) {
      codes.push(rainbowCode(hslToRgb(hue, 0.8, 0.72), depth, false, hue));
    } else if (s.bg === 'track') {
      codes.push(rainbowCode(hslToRgb(hue, 0.8, 0.65), depth, false, hue), sgr('track', depth, true));
    } else if (s.bg) {
      codes.push(rainbowCode(RAINBOW_INK, depth, false, 0), rainbowCode(hslToRgb(hue, 0.8, 0.72), depth, true, hue));
    } else {
      codes.push(rainbowCode(hslToRgb(hue, 0.8, 0.65), depth, false, hue));
    }
    out += `\u001b[${codes.filter(Boolean).join(';')}m${ch}`;
  });
  return out ? `${out}\u001b[0m` : out;
}

// The YOUR TURN paint: every coloured span and every pill ground turns amber, so the row reads as one waiting state;
// dim text, rails, red and the dark pill ink keep their colours. It is static.
const AMBER_KEEPS = new Set(['dim', 'empty', 'rail', 'red', 'ink']);
const amberSpan = (s) => ({ ...s, role: s.role && !AMBER_KEEPS.has(s.role) ? 'amber' : s.role, bg: s.bg ? 'amber' : s.bg });

// With the sunset, a separator takes its place on the pink, violet, accent run across the row, and the current-stage chip
// runs violet to the accent a cell at a time. The glyphs and widths are those of the plain spans.
function neonSpan(s, from, total) {
  if (s.sep) return `\u001b[38;2;${along(NEON, from / total).join(';')}m${s.t}\u001b[0m`;
  const chars = [...s.t];
  return `\u001b[1;${sgr(s.role, 'truecolor', false)}m${chars.map((ch, i) => `\u001b[48;2;${along(STAGE_STOPS, i / Math.max(chars.length - 1, 1)).join(';')}m${ch}`).join('')}\u001b[0m`;
}

function paint(spans, depth, { rainbow = null, amber = false, sunset = false, round = false } = {}) {
  let out = '';
  let cells = 0;
  const neon = sunset && !rainbow && !amber;
  const total = spanWidth(spans);
  const state = rainbow ? { cell: 0, bucket: Math.floor((rainbow.now ?? Date.now()) / RAINBOW_BUCKET_MS), round } : null;
  for (const span of spans) {
    const from = cells;
    cells += visibleWidth(spanText(span));
    if (span.brand !== undefined) { out += brandText(span.brand, depth, round); if (state) state.cell += visibleWidth(span.brand); continue; }
    if (!span.t) continue;
    if (depth === 'plain') { out += span.t; continue; }
    if (state) { out += rainbowSpan(span, depth, state); continue; }
    if (round && span.bg && span.t.startsWith(' ') && span.t.endsWith(' ') && span.t.trim()) {
      const solid = amber ? ROLES.amber.rgb : ROLES[span.bg].rgb;
      const at = (k) => (span.stage && neon ? along(STAGE, k) : solid);
      const chars = [...span.t].slice(1, -1);
      out += roundPill(chars, at(0), at(1), (i) => at(chars.length > 1 ? i / (chars.length - 1) : 0));
      continue;
    }
    if (neon && (span.sep || span.stage)) { out += neonSpan(span, from, total); continue; }
    const s = amber ? amberSpan(span) : span;
    const fg = s.shade !== undefined && depth === 'truecolor' && !amber ? shadeCode(s.role, s.shade) : '';
    const codes = [s.b ? '1' : '', fg || (s.role ? sgr(s.role, depth, false) : ''), s.bg ? sgr(s.bg, depth, true) : ''].filter(Boolean);
    out += codes.length ? `\u001b[${codes.join(';')}m${s.t}\u001b[0m` : s.t;
  }
  return out;
}

// The terminal width of the status line process (opts.columns, from statusline.mjs) is the last word; null when nothing
// says. The text then gets 120 cells and the scene stays away, since a row wider than the terminal would wrap.
function widthOf(input, env, override, columns) {
  const w = num(override) ?? num(input.width) ?? num(input.terminal_width) ?? num(obj(input.terminal)?.columns) ?? num(env.COLUMNS) ?? num(columns);
  return w && w >= 10 ? Math.floor(w) : null;
}

const asciiOnly = (env) => env.LITGRAVITY_HUD_ASCII === '1' || /^dumb$/i.test(env.TERM ?? '');

/**
 * Which form the status line takes: the framed card, or the one row, and when it is the row, the reason in one line
 * (`doctor` prints it, the row itself never carries it). The card needs a dark ground, 256 colours or truecolor, the unicode
 * glyphs, and a terminal of CARD_MIN_WIDTH x CARD_MIN_HEIGHT; `depth` is the depth to draw it in.
 */
export function hudForm({ env = process.env, width = null, rows = null } = {}) {
  const depth = colorDepth(env);
  const need = `${CARD_MIN_WIDTH}x${CARD_MIN_HEIGHT}`;
  const row = (reason) => ({ form: 'row', depth, reason });
  if (readSetting('look', env) === 'off') return row('the card is off (config look off; litgravity config look on brings it back)');
  if (asciiOnly(env)) return row(`the card needs the unicode glyphs and ASCII mode is on (LITGRAVITY_HUD_ASCII or TERM=dumb); card needs ${need}`);
  if (depth === 'plain') return row('the card needs colour and it is off (NO_COLOR, FORCE_COLOR=0 or LITGRAVITY_HUD_COLOR)');
  if (depth === '16') return row('the card needs 256 colours or truecolor and the terminal announces 16 (set COLORTERM=truecolor or use a 256color TERM)');
  if (lightGround(env)) return row('the card is drawn for a dark ground and COLORFGBG says the ground is light');
  // Terminal.app is 256-colour only and its default profile is light: without a background hint it keeps the row, and
  // LITGRAVITY_HUD_COLOR=256 opts in to the card.
  if (env.TERM_PROGRAM === 'Apple_Terminal' && depth === '256' && !env.COLORFGBG && String(env.LITGRAVITY_HUD_COLOR ?? '').toLowerCase() !== '256') {
    return row('Terminal.app announces 256 colours and no background, and its default profile is light: the card is held back (set LITGRAVITY_HUD_COLOR=256 to draw it)');
  }
  if (width === null) return row(`card needs ${need}, the terminal width is unknown (agy sent no terminal_width and there is no terminal)`);
  if (width < CARD_MIN_WIDTH || (rows !== null && rows < CARD_MIN_HEIGHT)) return row(`card needs ${need}, terminal is ${width}x${rows ?? '?'}`);
  return { form: 'card', depth, reason: null };
}

const FAILURE_FILE = (env) => join(stateRoot(env), 'hud', 'last-error.json');
// A failure note older than this is history: `doctor` stops reporting it.
const FAILURE_TTL_MS = 24 * 60 * 60_000;

// The note is local state, but the message may quote a host string: secrets are masked and the home folder reads as `~`.
function noteText(error, env) {
  const home = env.HOME || homedir();
  let text = String(error?.message ?? error).replace(/\s+/g, ' ');
  if (home && home !== '/') text = text.split(home).join('~');
  return redact(maskSecrets(text).text).slice(0, 200);
}

/** The status line script calls this when drawing throws: one small file, so `doctor` can say why only the brand showed. */
export function recordFailure(error, env = process.env, now = Date.now()) {
  try {
    const file = FAILURE_FILE(env);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.${process.pid}`, `${JSON.stringify({ at: now, message: noteText(error, env) })}\n`);
    renameSync(`${file}.${process.pid}`, file);
  } catch {
    // a read-only state folder only costs the note
  }
}

/** The next successful draw (and uninstall) clears the note, so a fixed bug stops showing as a warning. */
export function clearFailure(env = process.env) {
  try {
    const file = FAILURE_FILE(env);
    if (existsSync(file)) rmSync(file, { force: true });
  } catch {
    // nothing to clear, or a read-only folder
  }
}

/** The last drawing failure the status line script recorded within a day: { at, message }, or null. */
export function lastFailure(env = process.env, now = Date.now()) {
  try {
    const hit = JSON.parse(readFileSync(FAILURE_FILE(env), 'utf8'));
    return typeof hit.at === 'number' && typeof hit.message === 'string' && now - hit.at <= FAILURE_TTL_MS ? hit : null;
  } catch {
    return null;
  }
}

// --- the card's facts -------------------------------------------------------------------------------------------------

// The conversation's ledger, newest first: the last tool call and the skill plan of the latest activation.
function ledgerOf(route) {
  try {
    return readFileSync(join(route.dir, '.litgravity', 'ledger', `${route.id}.jsonl`), 'utf8').trim().split('\n').slice(-200)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(obj).reverse();
  } catch {
    return [];
  }
}

const TOOL_FRESH_MS = 10 * 60_000;
function lastToolOf(ledger, now) {
  const hit = ledger.find((e) => e.kind === 'tool' && typeof e.tool === 'string');
  const age = hit ? now - Date.parse(hit.ts) : NaN;
  return age >= 0 && age <= TOOL_FRESH_MS ? { name: tame(hit.tool).slice(0, 24), age: clock(age) } : null;
}

const LANE_STALL_MS = 10 * 60_000;
const LANES_WORD = { agents: 'lanes in parallel', team: 'team lanes', review: 'review lanes' };
const TEAM_STATE = { active: 'running', reported: 'reported', blocked: 'blocked', pending: 'pending' };

function cardModel(input, ctx) {
  const { now, env, route, waiting, done, rested, look, g, plan: prePlan, parked: preParked } = ctx;
  const state = agentStateOf(input);
  const r = route?.state.route ?? null;
  const ledger = route ? ledgerOf(route) : [];
  const goal = route && GOAL_ROUTES.has(r) ? goalOf(route) : null;
  const plan = prePlan !== undefined ? prePlan : (route && r === 'start-work' ? planOf(route) : null);
  const parked = preParked ?? (route && r === 'start-work' ? parkedOf(route, env) : { total: 0, runnable: 0 });
  const entry = ENTRY[r];
  const finished = (done || rested) && entry;
  const map = finished ? { labels: MAPS[entry[0]], current: MAPS[entry[0]].length } : goal ? { labels: MAPS.loop, current: Math.min(goal.stage.current, MAPS.loop.length - 1) } : entry ? { labels: MAPS[entry[0]], current: entry[1] } : null;
  const review = route && ROUTE_LOOKS[r] === 'review' ? reviewLanesOf(route) : null;
  const team = route && r === 'lit-team' ? teamOf(route) : null;

  // Threads: the stack, when something waits under the running discipline.
  const frames = route ? readStack(route.dir, route.id, env).frames : [];
  const agents = route ? readLanes(route.dir, route.id, env, now).filter((l) => l.status === 'active') : [];
  const threadOf = (f, top) => ({
    name: tame(f.skill), stage: top && map ? map.labels[map.current] ?? 'done' : tame(f.stage ?? ''), state: f.status === 'paused' ? 'paused' : waiting ? 'waiting' : f.done || (top && finished) ? 'done' : 'running',
    ...(top && goal ? { done: goal.pass, total: goal.total } : top && plan ? { done: plan.done, total: plan.total } : Number.isInteger(f.n) && Number.isInteger(f.total) ? { done: f.n, total: f.total } : {}),
  });
  const threads = frames.length > 1 || (frames.length && agents.length) ? frames.map((f, i) => threadOf(f, i === frames.length - 1)).reverse() : [];
  const lanes = review
    ? review.map((l) => ({ name: l.name, state: l.verdict ? { PASS: 'passed', FAIL: 'failed', BLOCKED: 'blocked' }[l.verdict] : 'pending' }))
    : team ? team.map((m) => ({ name: m.name, state: TEAM_STATE[m.status] ?? 'pending' }))
      : agents.map((l) => {
        const age = now - Date.parse(l.at);
        if (Number.isFinite(age) && age >= LANE_STALL_MS) {
          return { name: tame(l.name), state: 'waiting', stateLabel: `quiet for ${Math.floor(age / 60_000)}m`, note: 'wake it?' };
        }
        return { name: tame(l.name), state: 'running', note: l.steps > 0 ? `${l.steps} ${l.steps === 1 ? 'step' : 'steps'}` : '' };
      });
  const lanesWord = LANES_WORD[review ? 'review' : team ? 'team' : 'agents'];

  let task = null;
  if (plan?.allBlocked && parked.runnable > 0) task = { alert: 'paused · approval needed', label: `${parked.runnable} parked`, plain: true };
  else if (plan?.allBlocked) task = { alert: '⚠ YOUR TURN', label: 'paused · waiting on you', plain: true };
  else if (waiting) task = { alert: '⚠ YOUR TURN', label: waiting === 'turn' || waiting === 'asked' ? '' : tame(waiting).slice(0, 40), plain: true };
  else if (done) task = { alert: '✦ DONE ✦', tone: 'green', label: plan || goal ? '' : 'finished just now' };
  else if (state === 'error') task = { alert: '✗ error', tone: 'red', label: 'agy reported an error', plain: true };
  if (goal) task = { ...task, label: [task?.label, 'criterion'].filter(Boolean).join(' · '), plain: false, done: goal.pass, total: goal.total, next: tame(`${goal.open?.id ?? ''} ${goal.open?.text ?? ''}`) };
  else if (plan) {
    const parkedTag = !plan.allBlocked && parked.total > 0 ? `${parked.total} parked` : '';
    task = { ...task, label: [task?.label, parkedTag, 'plan'].filter(Boolean).join(' · '), plain: false, done: plan.done, total: plan.total, next: plan.next ? tame(`${plan.next}. ${plan.title}`) : '' };
  }
  else if (review && !task) task = { label: 'review', done: review.filter((l) => l.verdict).length, total: review.length };
  else if (team && !task) task = { label: 'reported', done: team.filter((m) => m.status === 'reported').length, total: team.length };

  const ignited = route && route.state.lastKind === 'ignite' && num(route.state.activatedAt) !== null && now - route.state.activatedAt < IGNITION_MS;
  const since = num(route?.state.activatedAt);
  const word = waiting ? { text: 'YOUR TURN', tone: 'amber', mark: '●' }
    : done || finished ? { text: 'DONE', tone: 'green', mark: '✦' }
      : state === 'error' ? { text: 'ERROR', tone: 'red', mark: '●' }
        : look === 'rewind' ? { text: 'REWIND', tone: 'pink', mark: '«' }
          : map ? { text: (map.labels[map.current] ?? 'done').toUpperCase(), tone: 'accent', mark: '●' }
            : r ? { text: 'ACTIVE', tone: 'accent', mark: '●' }
              : state === 'live' ? { text: 'WORKING', tone: 'accent', mark: '●' } : { text: 'READY', tone: 'dim', mark: '●' };

  const activated = ledger.find((e) => e.kind === 'route');
  const notes = [];
  const title = tame(input.conversation_title);
  if (!route) notes.push('no lit route in this conversation yet');
  const others = othersSegment(input, ctx);
  if (!route && title) notes.push(title);
  // M06: from 5 points under the typed auto-handoff threshold until this conversation's crossing is spent.
  const handoff = route ? readAutoHandoff(route.dir, env) : null;
  const pctNow = contextOf(input)?.pct;
  if (handoff?.percent >= 1 && handoff.percent <= 99 && !handoff.spent?.[safeId(route.id)] && Number.isFinite(pctNow) && pctNow >= handoff.percent - 5) notes.push(`handoff at ${handoff.percent}%: the next turn end writes it`);

  const edge = [];
  const model = modelOf(input);
  if (model) edge.push({ label: '', text: `${tame(model.short)}${model.effort ? ` ${model.effort}` : ''}`, prio: 4 });
  const wsDir = route?.dir ?? workspaceDirs(input).at(-1) ?? null;
  const ah = autoHandoffStatus(wsDir, env);
  const c = contextOf(input);
  if (c) edge.push({ label: 'ctx', text: `${Math.round(c.pct)}%`, pct: Math.round(c.pct), gauge: 5, after: c.size ? windowSize(c.size) : '', prio: 0, limit: ah.percent ?? null });
  const pair = quotaPairOf(input, model);
  const quota = quotaOf(input, model);
  if (quota) {
    const used = Math.round(100 - quota.left);
    edge.push({ label: 'quota', text: `${used}%`, pct: used, gauge: 4, after: quota.reset > 0 ? `${g.reset} ${resetIn(quota.reset)}` : '', prio: 1 });
  }
  if (pair) {
    edge.push({ label: '5h', text: `${pair.h5.used}%`, pct: pair.h5.used, after: pair.h5.runOut || '', afterTone: pair.h5.runOut ? 'amber' : undefined, prio: 1 });
    edge.push({ label: '1w', text: `${pair.w1.used}%`, pct: pair.w1.used, after: pair.w1.runOut || '', afterTone: pair.w1.runOut ? 'amber' : undefined, prio: 1 });
  }
  const usage = turnUsageOf(input);
  if (usage) edge.push({ label: '', text: usage.text, tone: 'dim', prio: 3 });
  if (ah.state === 'on') edge.push({ label: '', text: `handoff@${ah.percent}%`, tone: 'dim', prio: 3 });
  else if (ah.state === 'invalid') edge.push({ label: '', text: `handoff ${g.warn}`, tone: 'amber', prio: 2 });
  const git = gitOf(input, workspaceDirs(input).at(-1) ?? null, env, now);
  if (git) edge.push({ label: 'git', text: `${tame(git.branch).slice(0, 28)}${git.changes > 0 ? ` +${git.changes}` : ''}${git.ahead > 0 ? ` ↑${git.ahead}` : ''}${git.behind > 0 ? ` ↓${git.behind}` : ''}`, prio: 2 });
  if (others) edge.push({ label: '', text: others.forms[0][0].t, tone: 'dim', prio: 3 });
  const tasks = num(input.task_count);
  if (tasks > 0) edge.push({ label: 'bg', text: String(Math.round(tasks)), prio: 5 });
  const cost = costOf(input);
  if (cost !== null) edge.push({ label: '', text: `$${cost < 10 ? cost.toFixed(2) : cost.toFixed(1)}`, prio: 6 });
  if (route && title) edge.push({ label: '', text: title.slice(0, 28), tone: 'dim', prio: 7 });
  const lastPrompt = tame(input.last_prompt ?? input.lastPrompt).slice(0, 32);
  if (lastPrompt) edge.push({ label: '', text: lastPrompt, tone: 'dim', prio: 8 });

  const club = Boolean(readInvite(env)) && readSetting('club', env) !== 'off';
  const restartVersion = installedNewerVersion(env, wsDir);
  const version = shownVersion(); // 'unknown' or anything odd: the pill keeps the mark alone

  return {
    look, route: r, word, map, task, threads, lanes, lanesWord, notes, edge, club, restartVersion, version,
    accentRgb: accentRgbOf(env),
    crumb: r ? tame(shownRoute(r)).slice(0, 32) : 'ready',
    crumbTail: [
      ...(club && !waiting ? [{ t: '★ club', tone: 'gold' }] : []),
      ...(ignited && !waiting ? [{ t: 'IGNITED', tone: 'pink' }] : []),
      ...(since !== null && now >= since ? [{ t: clock(now - since) }] : []),
    ],
    tool: lastToolOf(ledger, now),
    skills: r ? [...new Set([r, ...(Array.isArray(activated?.plan) ? activated.plan : [])].map((x) => tame(x).slice(0, 24)))].slice(0, 3) : [],
  };
}

// The body rows a window leaves room for: agy cuts a status line that does not fit from the bottom, so a short window
// gets a shorter card, and a very short one the single line.
const bodyRowsFor = (height) => (height === null ? 6 : Math.max(3, Math.min(9, Math.floor(height / 2) - 6)));

/** The status line, without the trailing newline: a framed card on a truecolor dark terminal with room for it, else one
 *  row. `opts.now` and `opts.width` exist for tests; `opts.columns` and `opts.rows` are the tty's size. */
export function renderStatus(input, opts = {}) {
  const env = opts.env ?? process.env;
  const data = obj(input) ?? {};
  const g = asciiOnly(env) ? GLYPHS.ascii : GLYPHS.unicode;
  const now = opts.now ?? Date.now();
  const depth = colorDepth(env);
  const route = routeOf(data, env);
  const plan = route && route.state.route === 'start-work' ? planOf(route) : null;
  const parked = route && route.state.route === 'start-work' ? parkedOf(route, env) : { total: 0, runnable: 0 };
  const waiting = waitingOf(data, route) ?? (plan?.allBlocked && parked.runnable === 0 ? 'waiting on you' : null);
  const done = route ? doneOf(route, now) : false;
  const rested = route ? restedOf(route, env) : false;
  const look = lookOf({ route: route?.state.route ?? null, waiting, done });
  const sunset = depth === 'truecolor' && g !== GLYPHS.ascii && !lightGround(env);
  // `persist: false` (doctor's sample draw) looks at the fonts without keeping the answer, so it writes nothing.
  const glyphOpts = { now, ...(opts.persist === false ? { iconFont: () => keptIconFont(env, now) ?? hasIconFont(env) } : {}) };
  const round = sunset && roundGlyphs(env, glyphOpts);
  const amber = look === 'your-turn';
  const ctx = { g, env, now, route, waiting, done, rested, look, plan, parked, caps: round ? CAPS : null };
  const width = widthOf(data, env, opts.width, opts.columns);
  const height = num(opts.rows) || null; // a pty that was never sized says 0
  const form = hudForm({ env, width, rows: height });
  if (form.form === 'card') {
    // C15 look still / H04 motion off|subtle: hold one frame or slow the clock.
    const motion = readSetting('motion', env);
    const still = readSetting('look', env) === 'still' || motion === 'off';
    const frame = still ? 0 : motion === 'subtle' ? Math.floor(now / 3) : now;
    const turn = Math.floor(frame / RAINBOW_BUCKET_MS) * RAINBOW_STEP * 2;
    const hue = look === 'rewind' ? (x, light) => hslToRgb((Math.floor(x / 2) * RAINBOW_STEP + turn) % 360, 0.8, light) : null;
    return drawCard(cardModel(data, ctx), { width, bodyRows: bodyRowsFor(height), round: roundGlyphs(env, glyphOpts), hue, now: frame, depth: form.depth }).join('\n');
  }
  const rainbow = look === 'rewind' && depth !== 'plain' ? { now } : null;
  return paint(fit(segments(data, ctx), width ?? 120, g), depth, { rainbow, amber, sunset, round });
}

/** The line printed when anything above throws: the mark alone, never an error. */
export function fallbackLine(env = process.env) {
  let version = '';
  try {
    const shown = shownVersion();
    version = shown ? ` v${shown}` : '';
  } catch {
    // keep the bare mark
  }
  return `[${asciiOnly(env) ? '' : '🔥'}LIT${version}]`;
}
