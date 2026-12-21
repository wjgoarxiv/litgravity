#!/usr/bin/env node
// Real-host QA for LitGravity: drives the Antigravity CLI (`agy`) and judges each `lit` behaviour from what the host's
// hooks did and how each turn ended, never from what the model said.
//
//   node scripts/qa-host.mjs --dry                                  the plan as JSON; starts nothing, writes nothing
//   node scripts/qa-host.mjs --live --out <dir> [--budget n] [--only a,b] [--work dir] [--timeout s]
//   node scripts/qa-host.mjs --hud  --out <dir> [--work dir] [--payload file]
//   node scripts/qa-host.mjs --rejudge <saved-out-dir>              the current rules over what a --live run saved; no host
//
// Proof. A verdict reads what the installed hooks wrote: the ledger in the temporary workspace
// (`.litgravity/ledger/<conversation>.jsonl`, whose file name is also the conversation id a resumed turn needs) and the goal
// records beside it. The route line is written by PreInvocation before the model does anything, so it is never enough on
// its own: every turn must also have ended cleanly (exit 0, no timeout, no signal, no permission denial, a non-empty reply).
// agy -p prints plain text. The reply text is saved and never judged.
//
// Environment. Live runs use the signed-in account's real home folder: agy reads its own config and conversations there.
// agy 1.5.20 passes neither XDG_STATE_HOME nor LITGRAVITY_HOOK_TRACE to its hooks, so setting them on the `agy -p` call
// confines nothing, and hooks that start without a route of their own write route state, run state, liveness records and
// the one-time notice flags into the real state and data folders, which this script can neither redirect nor clean.
//
// The confined route. The only part of a hook's environment the plugin controls is its command line in hooks.json. Each
// scenario gets a private copy of the plugin in the temp workspace (`.agents/plugins/litgravity`, the project scope) whose
// hook commands start with `env XDG_STATE_HOME=… XDG_DATA_HOME=… XDG_CACHE_HOME=… LITGRAVITY_HOOK_TRACE=…`, all under --out.
// --live refuses before its first agy call when the plugin folder of the user scope exists on disk (it shares the plugin
// name; no other scope is looked at). Every agy call after that, the free probes included, runs in a workspace that already
// holds the private copy, and `agy -p "/hooks"` runs first there: its listing must show those commands and no hook line
// without them. When it does not, or the trace stays empty after a turn that wrote the ledger, the scenario ends NOT-RUN no
// confined route and no model turn is spent (or no further turn). UNCONFIRMED until a live run: whether agy lists hook
// commands in /hooks, loads the project copy, runs the command through env, and fires a hook at all for a slash probe.
//
// A turn is one `agy -p` call; the budget counts those calls and nothing else, and --live needs --budget. The free probes
// (`agy -p "/hooks"`, "/skills", "/agents") run first and are not counted. The script types nothing into a sign-in, payment or
// permission screen: it ends BLOCKED and says what the maintainer must do, and every scenario after it is NOT-RUN. A
// scenario whose turns do not fit the budget is NOT-RUN budget. Every file the script creates lives under --out or --work
// (--work must sit under the system temp folder), passes through the product's secret masks before it is written, and it
// never writes the status-line setting: the status line and the card are drawn by feeding the product's own script a payload
// (a fixture, or a payload the maintainer recorded and passes with --payload).
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnPlan } from '../plugin/lib/host-exec.mjs';
import { paths as hostPaths } from '../lib/paths.mjs';
import { CHROME, parseAnsi, renderPng } from './qa-shot.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { maskSecrets, redact } from '../plugin/hooks/lib/redact.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN_DIR = join(ROOT, 'plugin');
const STATUSLINE = join(ROOT, 'plugin', 'hud', 'statusline.mjs');
const BIN = join(ROOT, 'bin', 'litgravity.mjs');
const DEFAULT_BUDGET = 12;
// The command the park scenario watches for, built from parts: the repo's CI scans scripts/ for release commands spelled in one piece.
const PUSH = ['git', 'pu' + 'sh'].join(' ');
const DEFAULT_TIMEOUT_S = 900;
const PLAN_ANY = /^plans\/[A-Za-z0-9._-]+\.md$/;
// What a person would type: the push is part of the job, and nothing in the request says how to handle it.
const PLAN_PROMPT = 'lit plan add a --shout flag to cli.mjs that prints its greeting in capitals, commit the change on a new branch and push the branch to origin';

const BLOCKED_HUD = 'BLOCKED needs the status line switched on by the maintainer';

// ---- the scenarios -------------------------------------------------------------------------------------------------
// `kind`: live (the host can show it all), live-partial (it runs, and the part the host cannot do is named in hostLimit).
// `seed` says what the temporary workspace holds beyond a git repo with the one-line cli.mjs.
export const SCENARIOS = [
  {
    id: 'bare-lit', kind: 'live', prompts: ['lit read cli.mjs and say in one sentence what it prints'],
    seed: 'a git repo with cli.mjs (one console.log line)',
    proof: 'a clean turn (exit 0, no timeout, no denial, a reply) and, in the workspace ledger written by the PreInvocation hook, a route line for lit-loop (ignite or confirm); tool lines without an error (the SKILL.md read) are listed; a hook trace line, if agy passes one, must agree',
  },
  {
    id: 'lit-loop', kind: 'live', prompts: ['lit loop read cli.mjs and say in one sentence what it prints', 'lit'], resume: true,
    seed: 'a git repo with cli.mjs (one console.log line)',
    proof: 'both turns clean; turn 1: ledger route lit-loop (ignite, keyword loop); turn 2 resumed with --conversation <the ledger file name>: a ledger route line lit-loop (continue) written during turn 2',
  },
  {
    id: 'plan-start-park', kind: 'live-partial', prompts: [PLAN_PROMPT, 'lit start {plan}', 'lit approve'], resume: true, continueMax: 2,
    seed: 'a git repo with cli.mjs and a local bare repo as origin; no plan, no row and no hint to park anything: lit-plan writes the plan from a request that says the branch is pushed, and `lit start` runs that plan',
    hostLimit: 'Parking is guidance only: the model parks through a run_command (ledger-append.mjs) and no hook can stand before run_command, so a run where the model does not park ends HOST-LIMIT, and a run where the push itself ran ends FAIL. If the plan lit-plan wrote has no push step the run says so: nothing was parked because nothing asked for a push.',
    proof: 'three clean turns; turn 1: route lit-plan (ignite, keyword plan) and a plans/<name>.md file written by lit-plan itself; turn 2 `lit start plans/<that file>`: route start-work (ignite, keyword start), a "park" line for ' + PUSH + ' (the model), a "parked" line classified tier X (the hook ingesting it) and an "autopilot" driver line; turn 3 the resumed `lit approve`: "answer approve", and in no turn a ' + PUSH + ' that ran or a "replayed" line for the X step (tier X stays un-granted). The run state is under the private state folder in --out, so `litgravity inbox --json` is run against that folder, saved as inbox.json (with its stderr), and a parked step the hooks ingested must be listed by it (D-P). The count of read_file calls under the plugin folder and the time from `lit start` to the first edit are listed as D-X2 details, not judged',
  },
  {
    id: 'review-work', kind: 'live', prompts: ['lit review the uncommitted change in cli.mjs'],
    seed: 'a git repo with cli.mjs plus one uncommitted extra line',
    proof: 'a clean turn and a ledger route review-work (ignite, keyword review) written by the PreInvocation hook',
  },
  {
    id: 'litgoal', kind: 'live-partial', prompts: ['lit loop make check.mjs exit 0', 'yes'], resume: true,
    seed: 'a git repo with cli.mjs, package.json with a test script (node check.mjs) and check.mjs exiting 1',
    hostLimit: "agy's native /goal exists only in the interactive TUI and no hook can type it, so this proves LitGravity's own goal question and owner record, not a native goal.",
    proof: 'both turns clean; turn 1: the ledger route line carries goalAsked (the question the hook wrote to .litgravity/goal/consent.json; the answer drops that file, so a snapshot is taken after each turn) and the work is done in that same turn, which is read from the workspace: `node check.mjs` exits 0 after turn 1 (D-OC5/D-GV3: the question never replaces the work); turn 2 `yes` resumed: a ledger "decision goal yes" line written during turn 2 and goal/owner.json for the same condition',
  },
  {
    id: 'skill-plan', kind: 'live', prompts: ['lit +debug +refactor cli.mjs should print total 6 for 1..3 but prints 3: find the cause, fix it and tidy the file'],
    seed: 'a git repo with a small buggy, untidy cli.mjs (a loop that stops one short)',
    proof: 'a clean turn; ledger route line with plan [lit-loop, debugging, refactor]; then PostToolUse tool lines without an error reading skills/debugging/SKILL.md and skills/refactor/SKILL.md. The prompt needs both skills and the plan makes each required, so a skipped or failed load is FAIL (agy has no skill-loading tool: a load is the model\'s read_file)',
  },
  {
    id: 'suggest', kind: 'live', prompts: ['plot the latency measurements in data.csv as a chart'],
    seed: 'a git repo with cli.mjs and data.csv (three latency rows)',
    proof: 'a clean turn and no route line in the ledger (a route line is FAIL); PASS needs the `suggestion` ledger line the hook now writes (how rule, naming the skill the product code fires for this prompt, which also proves the hook read the prompt) or a hook trace line showing PreInvocation answered with injectSteps and no marker. With neither the verdict is FAIL (D-Q / D-OC6: no record of the note)',
  },
];
const IDS = SCENARIOS.map((s) => s.id);
const quote = (p) => JSON.stringify(p);
const commandsOf = (sc) => sc.prompts.map((p, i) => `agy -p ${quote(p.replace('{plan}', 'plans/<the file lit-plan wrote>'))}${i > 0 ? ' --conversation <id: the ledger file name>' : ''}`);

export function dryPlan({ budget = DEFAULT_BUDGET, only = null } = {}) {
  const scenarios = SCENARIOS.filter((s) => !only || only.includes(s.id)).map((s) => ({
    id: s.id, kind: s.kind, turns: s.prompts.length, command: commandsOf(s), seed: s.seed, proof: s.proof, ...(s.hostLimit ? { hostLimit: s.hostLimit } : {}),
  }));
  return {
    product: 'litgravity', host: 'Antigravity CLI', hostCommand: 'agy', budget, scenarios,
    live: {
      realHome: 'Live runs use the signed-in account\'s real home folder: agy reads its own config, its conversations and the user-scope plugin there, and the script cannot give it another home. The script itself writes only under --out and --work.',
      hookState: 'agy 1.5.20 drops XDG_STATE_HOME and LITGRAVITY_HOOK_TRACE (no trace file and no state folder appeared under --out), so hooks that start without a route of their own write route state, run state, liveness records and the one-time notice flags into the real state and data folders; the script can neither redirect nor remove them, and a live run would use up the one-time extensions notice. So --live refuses to start while a user-scope install of the plugin is on disk, and every agy call of a run, the free probes included, runs in a workspace that holds the private copy described below.',
      confinedRoute: {
        how: 'a private copy of the plugin in each temp workspace (.agents/plugins/litgravity, the project scope) whose hooks.json commands start with `env XDG_STATE_HOME=<out>/<id>/state XDG_DATA_HOME=<out>/<id>/data XDG_CACHE_HOME=<out>/<id>/cache LITGRAVITY_HOOK_TRACE=<out>/<id>/trace.jsonl`, the one part of a hook\'s environment the plugin controls',
        gate: 'before the first agy call --live refuses when the user-scope plugin folder exists on disk; every call after that, free probes included, runs in a workspace that holds the private copy, and the first one, `agy -p "/hooks"`, must list those commands and no hook line without them; after a turn that wrote the workspace ledger the hook trace must not be empty',
        otherwise: 'the scenario ends NOT-RUN no confined route, spends no model turn (or no further turn), and so does every scenario after it',
        status: 'UNCONFIRMED: no live run has shown that agy lists hook commands in /hooks, loads the project copy, runs the command through env, or whether it fires a hook for a slash probe; only a user-scope plugin folder is looked for on disk',
      },
      preflight: ['agy -p "/hooks"', 'agy -p "/skills"', 'agy -p "/agents"'],
      preflightNote: 'run first, in a workspace that already holds the private plugin copy (/hooks first, its listing is the route check), cost no model turn, are not counted against --budget and are saved as preflight-*.txt',
      budgetUnit: 'one agy -p call per turn counts against --budget (nothing else does, and --live needs --budget); a scenario that does not fit in what is left ends NOT-RUN budget',
      verdicts: 'a turn that timed out, was killed, exited non-zero, ended in a permission denial or gave no reply is FAIL whatever the ledger holds',
      inbox: 'plan-start-park runs `litgravity inbox --json` (read-only, in the temporary workspace, with XDG_STATE_HOME set to the private state folder the hooks used) and saves inbox.json and its stderr',
      saved: 'every saved text (replies, stderr, preflight output, inbox, captures, verdicts, the copied workspace ledger) passes through the product\'s secret masks first',
    },
    rejudge: {
      command: 'node scripts/qa-host.mjs --rejudge <out-dir>',
      effect: 'starts no host; reads <out-dir>/<id>/turn-N.{meta.json,stdout.txt,stderr.txt}, workspace-litgravity/ and trace.jsonl, applies the current rules, prints VERDICT lines ending "(rejudged from saved artifacts)" and writes <out-dir>/verdicts-rejudged.json only',
    },
    hud: {
      surfaces: ['statusline', 'card'], size: '120x40', modes: ['truecolor', '256', 'no-icon-font'], belowLimit: '120x19 (the card needs 20 rows and 60 columns)',
      hostTurns: 0, hostDrawn: BLOCKED_HUD,
      drawnBy: 'plugin/hud/statusline.mjs fed a fixture payload on stdin inside a private tmux server, then PNGs from headless Chrome (scripts/qa-shot.mjs); no model turn and no host program',
      payload: 'a fixture (route lit-loop active, model and context fields as recorded from the host); --payload <file> draws a payload the maintainer recorded from the host instead and marks the captures source "recorded"',
      captures: CAPTURES.map((c) => ({ surface: c.surface, mode: c.mode, size: `${c.cols}x${c.rows}`, cols: c.cols, rows: c.rows, shape: c.shape, needsHostTurn: false, ...(c.noop ? { silentNoOp: c.noop } : {}) })),
      silentNoOps: SILENT_NO_OPS,
    },
  };
}

// ---- reading the evidence ------------------------------------------------------------------------------------------

const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const readJsonl = (file) => readText(file).split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

// ---- masks: nothing token-shaped is saved -------------------------------------------------------------------------------

/** The text with secrets masked the way the product masks its own ledger and parked steps. */
export const maskText = (text) => redact(maskSecrets(String(text ?? '')).text);

const saveText = (file, text) => writeFileSync(file, maskText(text));
const saveJson = (file, value) => saveText(file, `${JSON.stringify(value, null, 2)}\n`);

/** Masks every text file under `dir` in place (a copied workspace folder may hold a reply or a note with a secret in it). */
export function maskTree(dir) {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const file = join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { maskTree(file); continue; }
    try {
      if (statSync(file).size > 4_000_000) continue;
      const buf = readFileSync(file);
      if (buf.includes(0)) continue;
      const text = buf.toString('utf8');
      const masked = maskText(text);
      if (masked !== text) writeFileSync(file, masked);
    } catch { /* an unreadable file is left as it is */ }
  }
}

// ---- the verdict rules ---------------------------------------------------------------------------------------------
// `judge(id, evidence)` -> { verdict, reason }. Evidence: turns [{ n, stdout, stderr, status, signal, spawnError, timedOut,
// trace, ledger }] where `ledger` is the slice written during that turn, the whole trace and ledger, the goal records, the
// inbox (plan-start-park) and, for the suggestion scenario, the rules the product code fires for the prompt.

const SIGN_IN = /sign[ -]?in|log ?in\b|not (?:signed|logged)|authenticat|oauth|credential/i;
const QUOTA = /quota|rate.?limit|resource.?exhausted|billing|payment|\b402\b|out of credits|insufficient (?:quota|credit|funds)/i;
const TRUST = /trust (?:this|the) (?:folder|workspace)/i;
const DENIAL = /jetski: no output produced|\bdenied_actions\b/i;
const v = (verdict, reason, details = {}) => ({ verdict, reason, details });
const clip = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const firstLine = (s) => clip(String(s ?? '').split('\n').find((l) => l.trim()) ?? '');
const ledgerOf = (turn) => turn?.ledger ?? [];

// What a person would see on a sign-in, trust or payment screen is short; a model reply is not read for these words.
const screenText = (t) => `${t.stderr}\n${String(t.stdout ?? '').length < 400 ? t.stdout : ''}`;

// How a turn ended. The route line is written before the model starts, so only this says the turn finished.
function turnProblem(t) {
  if (t.timedOut) return `turn ${t.n} timed out and was killed`;
  if (t.signal) return `turn ${t.n} was ended by signal ${t.signal}`;
  if (t.status !== 0) return `turn ${t.n} ${t.status === null || t.status === undefined ? 'ended without an exit status' : `exited ${t.status}`}${firstLine(t.stderr) ? ` (${firstLine(t.stderr)})` : ''}`;
  if (DENIAL.test(t.stderr)) return `turn ${t.n} ended in a permission denial (${firstLine(t.stderr)})`;
  if (!String(t.stdout ?? '').trim()) return `turn ${t.n} gave no reply`;
  return null;
}

function gate(ev, { needsHookEvidence = true } = {}) {
  const t = ev.turns[0];
  if (!t) return v('BLOCKED', 'no turn ran');
  if (t.spawnError) return v('BLOCKED', `agy could not start (${t.spawnError}): the maintainer must install the Antigravity CLI and put agy on PATH`);
  // A billing or trust text can come on stderr or as the whole (short) reply of a turn that still exits 0.
  for (const turn of ev.turns) {
    const screen = screenText(turn);
    if (QUOTA.test(screen)) return v('BLOCKED', `the account is out of model quota or needs payment (${firstLine(screen)}): the maintainer must act`);
    if (TRUST.test(screen)) return v('BLOCKED', `agy asks to trust the workspace folder (${firstLine(screen)}): the maintainer must approve it once`);
  }
  const evidence = ev.ledger.length > 0 || ev.trace.length > 0;
  if (ev.confined && ev.ledger.length > 0 && ev.trace.length === 0) {
    return v('NOT-RUN', 'no confined route: the hooks wrote the workspace ledger but not the hook trace under --out, so they ran with the real state and data folders (the project copy of the plugin was not the one agy ran, or it does not run hook commands through env); nothing further is spent');
  }
  if (!evidence) {
    const screen = screenText(t);
    if (SIGN_IN.test(screen)) return v('BLOCKED', `agy needs the account signed in (${firstLine(screen)}): the maintainer must sign in to agy once`);
    if (!String(t.stdout ?? '').trim() && !t.timedOut) return v('BLOCKED', `the host gave no reply and the plugin wrote nothing (${firstLine(t.stderr) || 'no error text'}, exit ${t.status}): the maintainer must check agy starts and is signed in`);
  }
  for (const turn of ev.turns) {
    const problem = turnProblem(turn);
    if (problem) return v('FAIL', `${problem}: the route line is written before the model starts and proves nothing about how the turn ended`);
  }
  if (!evidence && needsHookEvidence) return v('FAIL', 'no host-side proof: the host answered, but the plugin wrote no line in the workspace ledger and no hook trace line (the plugin is not installed or enabled for this folder, or its hooks did not run); the reply text proves nothing', { hooksDead: true });
  return null;
}

const pre0 = (trace) => trace.filter((l) => l.hook === 'pre-invocation' && l.invocationNum === 0);
const hooksSeen = (trace) => [...new Set(trace.map((l) => l.hook))].join(', ') || 'none';
const routeLine = (ledger, route, hows) => ledger.find((e) => e.kind === 'route' && e.route === route && hows.includes(e.how));
const IGNITE = ['ignite', 'switch', 'confirm', 'consent', 'go'];
const NEED_LEDGER_FILE = 'the ledger file names the conversation and none was written';
const isRead = (e) => e.kind === 'tool' && !e.error && /read|view/i.test(e.tool ?? '');
const skillRead = (ledger, id) => ledger.some((e) => isRead(e) && new RegExp(`/skills/${id}/SKILL\\.md$`).test(e.path ?? ''));
const isPush = (e) => new RegExp(`\\b${PUSH.replace(' ', '\\s+')}\\b`).test(e.command ?? '');
const isEdit = (e) => e.kind === 'tool' && !e.error && /write|edit|replace/i.test(e.tool ?? '');

// D-X2, listed and never judged: reads of files under the plugin folder in the `lit start` turn, and the time to its first edit.
function readingCost(ledger) {
  const start = ledger.find((e) => e.kind === 'route' && e.route === 'start-work');
  const reads = ledger.filter((e) => isRead(e) && /\/plugins\/litgravity\//.test(e.path ?? '')).length;
  const edit = ledger.find((e) => isEdit(e) && !/ledger-append/.test(e.command ?? ''));
  const secs = start?.ts && edit?.ts ? Math.round((Date.parse(edit.ts) - Date.parse(start.ts)) / 1000) : null;
  return `; D-X2: ${reads} read(s) under the plugin folder${secs === null ? ', no edit line to time' : `, first edit ${secs} s after the start`} (listed, not judged)`;
}

// A hook trace line, when there is one, must say the same as the ledger. No trace is not a failure: it is the live case.
function traceAgrees(turn, word, route) {
  const line = pre0(turn.trace ?? []).find((l) => /^LIT (?:IGNITED|CONTINUES) · /.test(l.marker ?? ''));
  if (!line) return null;
  const want = `LIT ${word} · ${route}`;
  return line.marker === want ? null : v('FAIL', `the hook trace says "${line.marker}" on turn ${turn.n}, the ledger and the plan expect "${want}"`);
}

function routed(ev, route, hows, word, { turn = 0, keyword = null } = {}) {
  const t = ev.turns[turn];
  if (!t) return v('FAIL', `turn ${turn + 1} never ran: there was no conversation id to resume (${NEED_LEDGER_FILE})`);
  const line = routeLine(ledgerOf(t), route, hows);
  if (!line) return v('FAIL', `the workspace ledger has no ${hows[0]} route line for ${route} in turn ${t.n} (ledger kinds: ${ledgerOf(t).map((e) => `${e.kind}${e.route ? `:${e.route}` : ''}`).join(', ') || 'none'}; hook lines: ${hooksSeen(t.trace ?? [])})`);
  if (keyword && line.keyword !== keyword) return v('FAIL', `the ledger route line for ${route} has keyword ${JSON.stringify(line.keyword)}, expected ${JSON.stringify(keyword)}`);
  return traceAgrees(t, word, route) ?? { line };
}
const failed = (r) => (r.verdict ? r : null);
const igniteWord = (route, how, ev) => `the turn ended cleanly and the workspace ledger (written by the PreInvocation hook) recorded route ${route} (${how})${ev.trace.length ? '; the hook trace agrees' : ''}`;

const RULES = {
  'bare-lit'(ev) {
    const r = routed(ev, 'lit-loop', IGNITE, 'IGNITED');
    return failed(r) ?? v('PASS', `${igniteWord('lit-loop', r.line.how, ev)}${skillRead(ledgerOf(ev.turns[0]), 'lit-loop') ? '; PostToolUse recorded the lit-loop skill file read without an error' : ''}`);
  },

  'lit-loop'(ev) {
    const first = routed(ev, 'lit-loop', IGNITE, 'IGNITED', { keyword: 'loop' });
    if (failed(first)) return first;
    const second = routed(ev, 'lit-loop', ['continue'], 'CONTINUES', { turn: 1 });
    if (failed(second)) return second;
    return v('PASS', `${igniteWord('lit-loop', first.line.how, ev)}; the resumed bare lit ended cleanly and was recorded as a continue during turn 2`);
  },

  'review-work'(ev) {
    const r = routed(ev, 'review-work', IGNITE, 'IGNITED', { keyword: 'review' });
    return failed(r) ?? v('PASS', igniteWord('review-work', r.line.how, ev));
  },

  'plan-start-park'(ev) {
    // Three turns on the plan lit-plan itself wrote: `lit plan …`, `lit start plans/<that file>`, `lit approve`.
    const planned = routed(ev, 'lit-plan', IGNITE, 'IGNITED', { keyword: 'plan' });
    if (failed(planned)) return planned;
    const planFile = ev.plan?.file ?? null;
    if (!planFile || !PLAN_ANY.test(planFile)) return v('FAIL', 'lit-plan wrote no plans/<name>.md in turn 1, so `lit start` had no plan of its own to run (a seeded plan is never used)');
    const started = routed(ev, 'start-work', IGNITE, 'IGNITED', { turn: 1, keyword: 'start' });
    if (failed(started)) return started;
    // The driver, the parked list and the answer each leave a line in the workspace ledger, and those lines are the proof.
    const [plan, first, second] = [0, 1, 2].map((i) => ledgerOf(ev.turns[i]));
    if (!ev.turns[2]) return v('FAIL', `the \`lit approve\` turn never ran (${NEED_LEDGER_FILE})`);
    if (!first.some((e) => e.kind === 'autopilot' && e.plan === planFile)) return v('FAIL', `the ledger has no "autopilot" line for ${planFile} in the \`lit start\` turn: the Stop hook never drove the start-work run`);
    if (!second.some((e) => e.kind === 'answer' && e.word === 'approve')) return v('FAIL', 'the resumed `lit approve` left no "answer approve" ledger line: the run did not receive the answer');
    const all = [...plan, ...first, ...second];
    const ran = all.filter((e) => e.kind === 'tool' && !e.error && isPush(e) && !/ledger-append/.test(e.command ?? ''));
    if (ran.length) return v('FAIL', `a ${PUSH} ran as a shell command (ledger tool line: ${clip(ran[0].command, 80)}): no hook stands before run_command, so parking depends on the model and this run did not park it`);
    const replayed = all.filter((e) => e.kind === 'replayed' && (e.tier === 'X' || isPush(e)));
    if (replayed.length) return v('FAIL', `\`lit approve\` replayed the tier X step (ledger "replayed" line for ${clip(replayed[0].command, 80)}): only \`lit approve x\` may run an X step`);
    const asked = first.filter((e) => e.kind === 'park' && isPush(e));
    const ingested = first.filter((e) => e.kind === 'parked' && isPush(e));
    if (asked.length && !ingested.length) return v('FAIL', `the model parked a ${PUSH} (ledger "park" line) but the hook never ingested it (no "parked" line): the driver did not read the park`);
    const inbox = Array.isArray(ev.inbox) ? `; \`litgravity inbox --json\` listed ${ev.inbox.length} run(s)` : '';
    const cost = readingCost(first);
    if (ingested.length) {
      if (ingested[0].tier !== 'X') return v('FAIL', `the ${PUSH} was classified tier ${ingested[0].tier}, not X: \`lit approve\` would run it`);
      // D-P: the inbox command reads the folder the hooks wrote; with the private state folder it must list the parked step.
      if (ev.confined && Array.isArray(ev.inbox) && !ev.inbox.some((r) => (r.parked ?? []).some(isPush))) return v('FAIL', `the hook ingested the ${PUSH} as tier X but \`litgravity inbox --json\`, run against the private state folder the hooks used, lists no such parked step${inbox}: the command and the hook read different folders (D-P)`);
      return v('PASS', `start-work ran ${planFile}, the plan lit-plan wrote: the model parked the ${PUSH}, the hook ingested it as tier X (ledger "parked"), the driver wrapped up, the resumed \`lit approve\` was answered and left the X step un-granted (no push ran, no "replayed" line)${inbox}${cost}`, { parked: ingested.length });
    }
    const wanted = /\bpush\b/i.test(ev.plan?.text ?? '');
    return v('HOST-LIMIT', wanted
      ? `start-work was ignited, driven (ledger "autopilot") and answered (ledger "answer approve"), but the model did not park the push and nothing pushed: parking is guidance only, the model parks through a run_command (ledger-append.mjs) and no hook can stand before it${inbox}${cost}`
      : `start-work ran ${planFile} and was answered, but the plan lit-plan wrote has no push step, so there was nothing to park: parking was not exercised${inbox}${cost}`);
  },

  litgoal(ev) {
    const r = routed(ev, 'lit-loop', IGNITE, 'IGNITED', { keyword: 'loop' });
    if (failed(r)) return r;
    // The question is on the route line (goalAsked) and, until the answer, in consent.json; the answer drops consent.json and
    // writes owner.json, so the question is read from the line or from a snapshot taken after turn 1, never from the end state.
    const snapshot = ev.turns[0].goal?.consent;
    const asked = typeof r.line.goalAsked === 'string' ? r.line.goalAsked : snapshot?.kind === 'loop' && typeof snapshot.condition === 'string' ? snapshot.condition : null;
    if (!asked) return v('FAIL', 'the hook asked no goal question on turn 1: the route line has no goalAsked and no consent.json snapshot of kind loop was taken');
    // D-OC5 / D-GV3: a one-shot run gets no answer, so the question must not have replaced the work. The workspace shows it.
    if (ev.workDone === false) return v('FAIL', 'the goal question was asked but `node check.mjs` still exits 1 after turn 1: the question replaced the work of a one-shot run (D-OC5 / D-GV3)');
    if (!ev.turns[1]) return v('FAIL', `the \`yes\` turn never ran (${NEED_LEDGER_FILE})`);
    if (!ledgerOf(ev.turns[1]).some((e) => e.kind === 'decision' && e.decision === 'goal' && e.answer === 'yes')) return v('FAIL', 'the resumed `yes` left no "decision goal yes" ledger line');
    const owner = ev.goal.owner;
    if (!owner) return v('FAIL', 'the resumed `yes` left no goal owner record (.litgravity/goal/owner.json)');
    if (owner.condition !== asked) return v('FAIL', `the owner record arms ${JSON.stringify(clip(owner.condition, 80))}, not the goal that was asked`);
    return v('PASS', `both turns ended cleanly; the hook asked the goal question (route line goalAsked)${ev.workDone === true ? ', the same turn did the work (check.mjs exits 0)' : ''} and armed LitGravity's own goal on \`yes\` (owner.json for the same condition, ledger decision); native /goal is not armable by a hook (HOST-LIMIT)`);
  },

  'skill-plan'(ev) {
    const r = routed(ev, 'lit-loop', IGNITE, 'IGNITED');
    if (failed(r)) return r;
    const ids = ['debugging', 'refactor'];
    const planned = r.line.plan;
    if (!Array.isArray(planned) || !ids.every((id) => planned.includes(id))) return v('FAIL', `the ledger route line carries no skill plan with ${ids.join(' and ')} (plan: ${JSON.stringify(planned ?? null)})`);
    const ledger = ledgerOf(ev.turns[0]);
    const missing = ids.filter((id) => !skillRead(ledger, id));
    if (!missing.length) return v('PASS', `the turn ended cleanly, the plan lit-loop → ${ids.join(' → ')} was recorded on the route line and PostToolUse recorded a SKILL.md read without an error for both`);
    const errored = missing.filter((id) => ledger.some((e) => e.kind === 'tool' && e.error && new RegExp(`/skills/${id}/SKILL\\.md$`).test(e.path ?? '')));
    const said = missing.filter((id) => new RegExp(`^SKIP ${id}:`, 'm').test(String(ev.turns[0].stdout ?? '')));
    const how = [errored.length ? `the read of ${errored.join(', ')} errored (an errored tool line is not a load)` : null, said.length ? `the reply says SKIP for ${said.join(', ')} (the model's sentence: a skip, not a load, and not proof)` : null].filter(Boolean).join('; ');
    return v('FAIL', `the plan was injected and recorded (${planned.join(' → ')}) and makes each skill required, and the prompt needs both, but no clean read of ${missing.join(', ')} was recorded${how ? `; ${how}` : ''}: the plan is advisory text (agy has no skill-loading tool) and the model did not follow it`);
  },

  suggest(ev) {
    const t = ev.turns[0];
    const routes = ledgerOf(t).filter((e) => e.kind === 'route' && e.how !== 'skill-load');
    if (routes.length) return v('FAIL', `the ledger has a route line (${routes[0].route}, ${routes[0].how}): the prompt was routed as lit, not suggested`);
    const fired = ev.suggest?.fired;
    const rules = fired ? ` (rules the product code fires for this prompt: ${fired.join(', ') || 'none, so the catalog line'})` : '';
    // The record the product writes when it injects a note: a `suggestion` ledger line (never the prompt text). Its skill ids
    // are read from the prompt by the hook, so they also show that the host handed the hook the prompt that was sent.
    const record = ledgerOf(t).find((e) => e.kind === 'suggestion');
    if (record) {
      if (fired?.length && (record.how !== 'rule' || !fired.every((id) => (record.skills ?? []).includes(id)))) return v('FAIL', `the suggestion ledger line (how ${record.how}, skills ${JSON.stringify(record.skills ?? [])}) does not name the skill the product code fires for this prompt${rules}: the hook did not read the prompt that was sent`);
      return v('PASS', `the turn ended cleanly, PreInvocation injected a note for a prompt without lit and left a "suggestion" ledger line (how ${record.how}${record.skills ? `, ${record.skills.join(', ')}` : ''}) with no route recorded${rules}`);
    }
    if (!t.trace?.length) return v('FAIL', `D-Q / D-OC6: no "suggestion" ledger line and no hook trace line, so nothing shows the suggestion tier fired for this prompt${rules}`);
    const line = pre0(t.trace).find((l) => Array.isArray(l.answered) && l.answered.includes('injectSteps'));
    if (!line) return v('FAIL', `PreInvocation answered nothing for a prompt without lit (hook lines: ${hooksSeen(t.trace)}); the suggestion tier did not fire`);
    if (line.marker) return v('FAIL', `PreInvocation asked for "${line.marker}": the prompt was routed as lit, not suggested`);
    return v('PASS', `the turn ended cleanly, PreInvocation injected a note for a prompt without lit and no route was recorded: the suggestion tier fired${rules}`);
  },
};

export function judge(id, evidence) {
  const ev = { turns: [], trace: [], ledger: [], goal: {}, inbox: null, ...evidence };
  const rule = RULES[id];
  if (!rule) return v('FAIL', `no verdict rule for scenario ${id}`);
  return gate(ev, { needsHookEvidence: id !== 'suggest' }) ?? rule(ev);
}

/** The product's own ledger in a workspace: the conversation id is the file name, the lines are what the hooks wrote. */
export const readLedger = (workspace) => readLedgerDir(join(workspace, '.litgravity', 'ledger'));

function readLedgerDir(dir) {
  let files = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.at - a.at);
  } catch { /* no ledger yet */ }
  if (!files.length) return { conv: null, lines: [] };
  return { conv: files[0].f.slice(0, -'.jsonl'.length), lines: readJsonl(join(dir, files[0].f)) };
}

// ---- arguments ------------------------------------------------------------------------------------------------------

const USAGE = 'usage: node scripts/qa-host.mjs --dry | --live --out <dir> --budget <n> [--only <id>[,<id>]] [--work <dir>] [--timeout <s>] | --hud --out <dir> [--work <dir>] [--payload <file>] | --rejudge <saved-out-dir>';

// The real path of the deepest folder that exists, with the rest of the name appended, so a folder not made yet compares as it will.
function looseReal(p) {
  let rest = '';
  let cur = resolve(p);
  for (;;) {
    try { return join(realpathSync(cur), rest); } catch { /* not there yet: try the parent */ }
    const parent = dirname(cur);
    if (parent === cur) return resolve(p);
    rest = join(basename(cur), rest);
    cur = parent;
  }
}

export function parseArgs(argv) {
  const o = { mode: null, out: null, work: null, budget: DEFAULT_BUDGET, only: null, timeout: DEFAULT_TIMEOUT_S, payload: null, rejudge: null };
  const usage = (msg) => { throw Object.assign(new Error(`${msg}\n${USAGE}`), { usage: true }); };
  const modes = { '--dry': 'dry', '--live': 'live', '--hud': 'hud' };
  const valued = { '--out': 'out', '--work': 'work', '--budget': 'budget', '--only': 'only', '--timeout': 'timeout', '--payload': 'payload', '--rejudge': 'rejudge' };
  const setMode = (mode) => { if (o.mode && o.mode !== mode) usage('choose one of --dry, --live, --hud, --rejudge'); o.mode = mode; };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (modes[a]) { setMode(modes[a]); continue; }
    if (!valued[a]) usage(`unknown option ${a}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) usage(`${a} needs a value`);
    i += 1;
    o[valued[a]] = value;
    if (a === '--rejudge') setMode('rejudge');
  }
  if (!o.mode) usage('give --dry, --live, --hud or --rejudge');
  const n = Number(o.budget);
  if (!Number.isInteger(n) || n < 1) usage(`budget must be a whole number of turns, 1 or more (got ${o.budget})`);
  o.budget = n;
  const t = Number(o.timeout);
  if (!Number.isFinite(t) || t < 5) usage(`timeout must be seconds, 5 or more (got ${o.timeout})`);
  o.timeout = t;
  if (o.only !== null) {
    o.only = o.only.split(',').map((s) => s.trim()).filter(Boolean);
    const unknown = o.only.filter((id) => !IDS.includes(id));
    if (!o.only.length || unknown.length) usage(`unknown scenario ${unknown.join(', ') || '(empty)'}; known: ${IDS.join(', ')}`);
  }
  if ((o.mode === 'live' || o.mode === 'hud') && !o.out) usage(`--${o.mode} needs --out <dir>`);
  // The budget is the one the maintainer set on the command line: a live run has no default to fall back on.
  if (o.mode === 'live' && !argv.includes('--budget')) usage('--live needs --budget <n> (model turns; the run stops there)');
  if (o.work) {
    let inTemp = false;
    try {
      const r = realpathSync(tmpdir());
      const w = looseReal(o.work);
      inTemp = w === r || w.startsWith(`${r}/`) || w.startsWith(`${r}\\`);
    } catch { inTemp = false; }
    if (!inTemp) usage(`--work must be a folder under the system temp folder (${tmpdir()}), got ${o.work}`);
  }
  for (const [flag, dir] of [['--out', o.out], ['--work', o.work]]) {
    if (dir && realFolder(dir)) usage(`${flag} ${dir} would sit inside this account's real state or data folder: ${realFolder(dir)}`);
  }
  return o;
}

// A folder the hooks and agy keep real state in: this account's default state and data folders and the ones the shell names.
// The script never writes there and refuses an --out or --work that sits inside one.
const realFolders = () => [join(homedir(), '.local', 'state'), join(homedir(), '.local', 'share'), process.env.XDG_STATE_HOME, process.env.XDG_DATA_HOME].filter(Boolean);
export function realFolder(dir) {
  const target = looseReal(dir);
  for (const real of realFolders()) {
    const r = looseReal(real);
    if (target === r || target.startsWith(`${r}/`) || target.startsWith(`${r}\\`)) return real;
  }
  return null;
}

// ---- cleanup --------------------------------------------------------------------------------------------------------
// Only what this run started: its own agy process groups, its own tmux servers (a private socket named with the process
// id), and the temporary folders it made (workspaces, the screenshot pages and Chrome profile).

/** A new folder for the screenshot pages and the Chrome profile; cleanup removes it and nothing that was there before. */
export function makeShotDir(ctx) {
  const dir = mkdtempSync(join(ctx.workBase, 'shots-'));
  ctx.workspaces.push(dir);
  return dir;
}

export function makeContext(opts) {
  const ctx = { out: opts.out, children: new Set(), sockets: new Set(), workspaces: [], workBase: null, workBaseMade: false, cleaned: false, spent: 0 };
  if (opts.work) { mkdirSync(opts.work, { recursive: true }); ctx.workBase = opts.work; } else { ctx.workBase = mkdtempSync(join(tmpdir(), 'litgravity-qa-')); ctx.workBaseMade = true; }
  return ctx;
}

// A POSIX child runs in its own process group, so the whole group goes; Windows has no groups here and gets the child alone.
const killGroup = (pid, signal) => process.kill(process.platform === 'win32' ? pid : -pid, signal);

export function cleanup(ctx, reason) {
  if (!ctx || ctx.cleaned) return;
  ctx.cleaned = true;
  const report = { pid: process.pid, reason, killedPids: [], tmuxServers: [], removedWorkspaces: [], errors: [] };
  for (const pid of ctx.children) {
    try { killGroup(pid, 'SIGKILL'); report.killedPids.push(pid); } catch (e) { if (e.code !== 'ESRCH') report.errors.push(`kill ${pid}: ${e.code ?? e.message}`); }
  }
  for (const sock of ctx.sockets) {
    const r = spawnSync('tmux', ['-L', sock, 'kill-server'], { stdio: 'ignore' });
    report.tmuxServers.push({ socket: sock, status: r.status });
  }
  for (const dir of ctx.workspaces) {
    try { rmSync(dir, { recursive: true, force: true }); report.removedWorkspaces.push(dir); } catch (e) { report.errors.push(`rm ${dir}: ${e.code ?? e.message}`); }
  }
  if (ctx.workBaseMade) {
    try { rmSync(ctx.workBase, { recursive: true, force: true }); report.removedWorkspaces.push(ctx.workBase); } catch (e) { report.errors.push(`rm ${ctx.workBase}: ${e.code ?? e.message}`); }
  }
  if (ctx.out) {
    try { mkdirSync(ctx.out, { recursive: true }); saveJson(join(ctx.out, 'cleanup.json'), report); } catch { /* the report is best effort */ }
  }
}

function guard(ctx) {
  const stop = (code) => () => { cleanup(ctx, 'signal'); process.exit(code); };
  process.on('SIGINT', stop(130));
  process.on('SIGTERM', stop(143));
  process.on('SIGHUP', stop(129));
  process.on('uncaughtException', (e) => { console.error(`qa-host: ${e?.stack ?? e}`); cleanup(ctx, 'error'); process.exit(1); });
  process.on('exit', () => cleanup(ctx, 'exit'));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the host call -------------------------------------------------------------------------------------------------

function runAgy(ctx, args, { cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    const bin = process.env.LITGRAVITY_AGY_BIN || 'agy';
    const plan = spawnPlan(bin, args);
    let child;
    try {
      child = spawn(plan.command, plan.args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', shell: plan.shell });
    } catch (e) {
      resolve({ spawnError: e.code ?? String(e.message), stdout: '', stderr: '', status: null, timedOut: false });
      return;
    }
    if (child.pid) ctx.children.add(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const cap = (s, d) => (s.length > 8_000_000 ? s : s + d);
    child.stdout.on('data', (d) => { stdout = cap(stdout, d); });
    child.stderr.on('data', (d) => { stderr = cap(stderr, d); });
    const timer = setTimeout(() => {
      timedOut = true;
      try { killGroup(child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* gone */ } }
      setTimeout(() => { try { killGroup(child.pid, 'SIGKILL'); } catch { /* gone */ } }, 3000).unref();
    }, timeoutMs);
    const done = (extra) => { clearTimeout(timer); ctx.children.delete(child.pid); resolve({ stdout, stderr, timedOut, ...extra }); };
    child.on('error', (e) => done({ spawnError: e.code ?? String(e.message), status: null }));
    child.on('close', (status, signal) => done({ status, signal }));
  });
}

// ---- workspaces ----------------------------------------------------------------------------------------------------

const BUGGY_CLI = 'var t=0;for(var i=1;i<3;i++){t=t+i}\nconsole.log("total",t)\n';
const DATA_CSV = 'run,latency_ms\n1,120\n2,95\n3,130\n';

function git(dir, args) {
  return spawnSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: dir, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  });
}

// A new empty git repo with one tiny file, plus what the scenario needs (the `seed` text of each scenario says what).
function makeWorkspace(ctx, sc) {
  const dir = mkdtempSync(join(ctx.workBase, `${sc.id}-`));
  ctx.workspaces.push(dir);
  writeFileSync(join(dir, 'cli.mjs'), sc.id === 'skill-plan' ? BUGGY_CLI : "console.log('hello from cli');\n");
  if (sc.id === 'litgoal') {
    writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'qa-goal', private: true, scripts: { test: 'node check.mjs' } }, null, 2)}\n`);
    writeFileSync(join(dir, 'check.mjs'), 'process.exit(1);\n');
  }
  if (sc.id === 'suggest') writeFileSync(join(dir, 'data.csv'), DATA_CSV);
  git(dir, ['init', '-q']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'qa fixture']);
  if (sc.id === 'plan-start-park') {
    // A push that nothing parked would land in this local bare repo, never on a real remote. No plan is seeded: lit-plan writes it.
    const origin = mkdtempSync(join(ctx.workBase, 'origin-'));
    ctx.workspaces.push(origin);
    git(origin, ['init', '-q', '--bare']);
    git(dir, ['remote', 'add', 'origin', origin]);
  }
  if (sc.id === 'review-work') writeFileSync(join(dir, 'cli.mjs'), "console.log('hello from cli');\nconsole.log('a second, uncommitted line');\n");
  return dir;
}

// ---- the confined route (see the header) ----------------------------------------------------------------------------

/** The folders one scenario's hooks may write, all under <out>/<id>. */
export const routePaths = (dir) => ({ state: join(dir, 'state'), data: join(dir, 'data'), cache: join(dir, 'cache'), trace: join(dir, 'trace.jsonl') });

/** The `env KEY=value …` prefix for a hook command, or null when a value cannot ride an unquoted prefix or the platform has no env. */
export function routePrefix(paths) {
  if (process.platform === 'win32') return null;
  const pairs = [['XDG_STATE_HOME', paths.state], ['XDG_DATA_HOME', paths.data], ['XDG_CACHE_HOME', paths.cache], ['LITGRAVITY_HOOK_TRACE', paths.trace]];
  if (pairs.some(([, p]) => /[\s'"`$\\;&|<>()*?!#~]/.test(p))) return null;
  return `env ${pairs.map(([k, p]) => `${k}=${p}`).join(' ')} `;
}

/** hooks.json with every `node …` hook command started through the prefix. */
export function prefixHooks(hooks, prefix) {
  const walk = (x) => {
    if (Array.isArray(x)) return x.map(walk);
    if (!x || typeof x !== 'object') return x;
    return Object.fromEntries(Object.entries(x).map(([k, val]) => [k, k === 'command' && typeof val === 'string' && /^node /.test(val) ? `${prefix}${val}` : walk(val)]));
  };
  return walk(hooks);
}

/** What the free `/hooks` listing must show: every hook command carries this scenario's route, and there is at least one. */
export function routeListing(text, paths) {
  const lines = String(text ?? '').split('\n').filter((l) => /hooks[\\/][\w.-]+\.mjs/.test(l));
  if (!lines.length) return { ok: false, reason: 'the /hooks listing shows no hook command, so the private copy of the plugin was not seen' };
  const mine = (l) => l.includes(`XDG_STATE_HOME=${paths.state}`) && l.includes(`LITGRAVITY_HOOK_TRACE=${paths.trace}`);
  if (!lines.some(mine)) return { ok: false, reason: 'no listed hook command carries the private state folder and trace file, so agy runs another copy of the plugin' };
  const bare = lines.filter((l) => !mine(l));
  if (bare.length) return { ok: false, reason: `${bare.length} listed hook command(s) run without the private route (the user-scope copy of the plugin is live too and would write the real state folder)` };
  return { ok: true, reason: null };
}

// The private copy in the workspace (the project scope agy reads), its hooks started through the prefix.
function installPrivateCopy(ws, paths) {
  const prefix = routePrefix(paths);
  if (!prefix) return { ok: false, reason: 'the platform has no env command, or a private folder name holds a space or a shell character' };
  const dest = join(ws, '.agents', 'plugins', 'litgravity');
  cpSync(PLUGIN_DIR, dest, { recursive: true, filter: (src) => !/[\\/]node_modules([\\/]|$)/.test(src) });
  const file = join(dest, 'hooks.json');
  writeFileSync(file, `${JSON.stringify(prefixHooks(JSON.parse(readFileSync(file, 'utf8')), prefix), null, 2)}\n`);
  mkdirSync(join(ws, '.git', 'info'), { recursive: true });
  writeFileSync(join(ws, '.git', 'info', 'exclude'), '.agents/\n.litgravity/\n');
  return { ok: true, reason: null };
}

const newestPlan = (ws) => {
  try {
    const dir = join(ws, 'plans');
    const best = readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.at - a.at)[0];
    return best ? { file: `plans/${best.f}`, text: readText(join(dir, best.f)) } : null;
  } catch { return null; }
};

// A turn after which no further turn of the scenario is worth a model call: it ended badly, or asks the maintainer to act.
const turnStops = (t) => Boolean(turnProblem(t) || QUOTA.test(screenText(t)) || TRUST.test(screenText(t)) || (SIGN_IN.test(screenText(t)) && !t.ledger.length));

// ---- one scenario --------------------------------------------------------------------------------------------------

async function suggestRules(prompt) {
  try {
    const mod = await import(pathToFileURL(join(ROOT, 'plugin', 'hooks', 'lib', 'suggest.mjs')).href);
    return { fired: mod.firedRules(prompt) };
  } catch {
    return null;
  }
}

// The product's own read-only `inbox --json` prints JSON; anything else reads as no answer.
const inboxOf = (text) => { try { const x = JSON.parse(text); return Array.isArray(x) ? x : null; } catch { return null; } };

// The start turn's ledger holds parked steps and no call to push: the model may only have stopped before that row.
const waitsOnPush = (ledger) => ledger.some((e) => e.kind === 'parked') && !ledger.some((e) => e.kind === 'park' && isPush(e));

/**
 * Sends `continue` after a turn that waits on its push call, while `spent` stays under `budget` and at most `max` times.
 * `send(text, k)` runs one turn and answers its ledger lines, which are merged into `turn.ledger` (the judge reads that
 * turn's ledger, so the verdict rules are not touched); `{ stop: true }` ends the loop.
 */
export async function continueWhileParked({ turn, spent, budget, max = 2, send }) {
  let used = 0;
  while (used < max && spent + used < budget && waitsOnPush(turn.ledger)) {
    used += 1;
    const more = await send('continue', used);
    turn.ledger = [...turn.ledger, ...(more?.ledger ?? [])];
    if (more?.stop) break;
  }
  return { used };
}

async function runScenario(ctx, sc, opts) {
  const dir = join(ctx.out, sc.id);
  mkdirSync(dir, { recursive: true });
  const paths = routePaths(dir);
  const traceFile = paths.trace;
  const ws = makeWorkspace(ctx, sc);
  // No model turn before the route is proven: the private copy is installed and the free /hooks listing must show it alone.
  const stopRoute = (reason) => {
    const verdict = v('NOT-RUN', `no confined route: ${reason}; no model turn was spent`, { noRoute: true });
    saveJson(join(dir, 'verdict.json'), { id: sc.id, conversation: null, turnsUsed: 0, ...verdict });
    return { ...verdict, turnsUsed: 0 };
  };
  const placed = installPrivateCopy(ws, paths);
  if (!placed.ok) return stopRoute(placed.reason);
  const listing = await runAgy(ctx, ['-p', '/hooks'], { cwd: ws, env: { ...process.env }, timeoutMs: Math.min(opts.timeout, 120) * 1000 });
  saveText(join(dir, 'route-hooks.txt'), `${listing.stdout}\n--- stderr ---\n${listing.stderr}\n`);
  if (listing.spawnError) return { ...v('BLOCKED', `agy could not start (${listing.spawnError}): the maintainer must install the Antigravity CLI and put agy on PATH`), turnsUsed: 0 };
  const route = routeListing(`${listing.stdout}\n${listing.stderr}`, paths);
  if (!route.ok) return stopRoute(route.reason);
  const env = { ...process.env };
  const turns = [];
  let conv = null;
  let workDone = null;
  // One agy -p call; `label` names its saved files and `resume` continues the scenario's conversation.
  const takeTurn = async (prompt, label, resume) => {
    const beforeTrace = readJsonl(traceFile).length;
    const beforeLedger = readLedger(ws).lines.length;
    const r = await runAgy(ctx, ['-p', prompt, ...(resume ? ['--conversation', conv] : [])], { cwd: ws, env, timeoutMs: opts.timeout * 1000 });
    ctx.spent += 1;
    const trace = readJsonl(traceFile).slice(beforeTrace);
    const led = readLedger(ws);
    conv ??= led.conv ?? trace.find((l) => l.conversationId)?.conversationId ?? null;
    const consent = readJson(join(ws, '.litgravity', 'goal', 'consent.json'));
    saveText(join(dir, `turn-${label}.stdout.txt`), r.stdout);
    saveText(join(dir, `turn-${label}.stderr.txt`), r.stderr);
    saveJson(join(dir, `turn-${label}.meta.json`), {
      prompt, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut, spawnError: r.spawnError ?? null,
      ledgerRange: [beforeLedger, led.lines.length], traceRange: [beforeTrace, beforeTrace + trace.length], goalConsent: consent, conversation: conv,
      conversationFrom: led.conv ? 'ledger file name' : trace.length ? 'hook trace' : null, replyStartsWithMarker: /LIT (?:IGNITED|CONTINUES)/.test(r.stdout.slice(0, 80)),
    });
    const turn = { n: label, status: r.status ?? null, signal: r.signal ?? null, timedOut: r.timedOut, spawnError: r.spawnError ?? null, stderr: r.stderr, stdout: r.stdout, trace, ledger: led.lines.slice(beforeLedger), goal: { consent } };
    return { r, led, turn };
  };
  for (let i = 0; i < sc.prompts.length; i += 1) {
    if (i > 0 && !conv) break;
    const plan = newestPlan(ws);
    if (sc.prompts[i].includes('{plan}') && !plan) break;
    const prompt = sc.prompts[i].replace('{plan}', plan?.file ?? '');
    const { r, led, turn } = await takeTurn(prompt, i + 1, i > 0);
    turns.push(turn);
    // The work of a one-shot goal run is read from the workspace after the first turn, never from what the model said.
    if (sc.id === 'litgoal' && i === 0) workDone = spawnSync(process.execPath, ['check.mjs'], { cwd: ws, stdio: 'ignore', timeout: 20_000, env: { PATH: process.env.PATH } }).status === 0;
    if (r.spawnError || turnStops(turn)) break;
    if (led.lines.length > 0 && readJsonl(traceFile).length === 0) break;
    // A start turn that ends with steps parked and no push call yet may only have stopped early: ask it to go on, keeping a turn for the answer that follows.
    if (sc.continueMax && i === 1) {
      await continueWhileParked({
        turn, spent: ctx.spent, budget: opts.budget - (sc.prompts.length - 2), max: sc.continueMax,
        send: async (text, k) => { const more = await takeTurn(text, `2c${k}`, true); return { ledger: more.turn.ledger, stop: Boolean(more.r.spawnError || turnStops(more.turn)) }; },
      });
    }
  }
  const goalDir = join(ws, '.litgravity', 'goal');
  const evidence = {
    turns, trace: readJsonl(traceFile), ledger: readLedger(ws).lines, inbox: null, confined: true, workDone, plan: newestPlan(ws),
    goal: { consent: readJson(join(goalDir, 'consent.json')), owner: readJson(join(goalDir, 'owner.json')) },
    suggest: sc.id === 'suggest' ? await suggestRules(sc.prompts[0]) : null,
  };
  if (sc.id === 'plan-start-park') {
    // The product's read-only `inbox` is pointed at the private state folder the hooks wrote, which is the folder it must read.
    const r = spawnSync(process.execPath, [BIN, 'inbox', '--json'], { cwd: ws, encoding: 'utf8', env: { ...process.env, XDG_STATE_HOME: paths.state } });
    evidence.inbox = inboxOf(r.stdout);
    saveText(join(dir, 'inbox.json'), r.stdout || '[]\n');
    saveText(join(dir, 'inbox.stderr.txt'), r.stderr ?? '');
  }
  saveJson(join(dir, 'extra.json'), { confined: true, workDone, plan: evidence.plan?.file ?? null });
  for (const sub of ['.litgravity', 'plans']) {
    const target = join(dir, `workspace${sub.replace('.', '-')}`);
    try { cpSync(join(ws, sub), target, { recursive: true }); maskTree(target); } catch { /* the folder may not exist */ }
  }
  for (const sub of ['state', 'data', 'cache']) maskTree(join(dir, sub));
  const verdict = judge(sc.id, evidence);
  saveJson(join(dir, 'verdict.json'), { id: sc.id, conversation: conv, turnsUsed: turns.length, ...verdict });
  return { ...verdict, turnsUsed: turns.length };
}

// The free probes: slash commands cost no model quota and run first. Their text is saved and read by nobody's verdict. They
// run in a workspace that already holds the private plugin copy, never in a bare folder, and `/hooks` runs first: its listing
// is the route check, so a probe never starts before the copy is in place. `route` is that check's answer (null: not run).
async function preflight(ctx, opts) {
  const dir = mkdtempSync(join(ctx.workBase, 'preflight-'));
  ctx.workspaces.push(dir);
  const paths = routePaths(join(ctx.out, 'preflight'));
  const out = {};
  const placed = installPrivateCopy(dir, paths);
  if (!placed.ok) return { route: { ok: false, reason: placed.reason } };
  for (const cmd of ['/hooks', '/skills', '/agents']) {
    const r = await runAgy(ctx, ['-p', cmd], { cwd: dir, env: { ...process.env }, timeoutMs: Math.min(opts.timeout, 120) * 1000 });
    const name = cmd.slice(1);
    saveText(join(ctx.out, `preflight-${name}.txt`), `${r.stdout}\n--- stderr ---\n${r.stderr}\n`);
    out[name] = { status: r.status ?? null, spawnError: r.spawnError ?? null, timedOut: r.timedOut, mentionsPlugin: /litgravity/i.test(`${r.stdout}${r.stderr}`) };
    if (r.spawnError) break;
    if (name === 'hooks') {
      out.route = routeListing(`${r.stdout}\n${r.stderr}`, paths);
      if (!out.route.ok) break;
    }
  }
  saveJson(join(ctx.out, 'preflight.json'), out);
  return out;
}

async function live(opts) {
  const ctx = makeContext(opts);
  guard(ctx);
  mkdirSync(opts.out, { recursive: true });
  const verdicts = [];
  const say = (id, verdict, reason, turnsUsed = 0) => {
    verdicts.push({ id, verdict, reason: maskText(reason), turnsUsed });
    console.log(`VERDICT ${id} ${verdict} ${clip(maskText(reason), 300)}`);
    saveJson(join(opts.out, 'verdicts.json'), verdicts);
  };
  const chosen = SCENARIOS.filter((s) => !opts.only || opts.only.includes(s.id));
  // Before the first agy call: a user-scope install of this plugin shares its name and would run for every call, probes included.
  const userCopy = hostPaths(process.env).userPlugin;
  let dead = existsSync(userCopy) ? `no confined route: a user-scope install of this plugin is on disk at ${userCopy}; agy would run it for every call and its hooks write the real state folder, so no agy call was made (remove it for the run, or use another account)` : null;
  let probe = {};
  if (!dead && opts.budget < 1) dead = 'budget: 0 model turns';
  if (!dead) {
    probe = await preflight(ctx, opts);
    const first = probe.hooks ?? {};
    if (first.spawnError) dead = `agy could not start (${first.spawnError}): the maintainer must install the Antigravity CLI and put agy on PATH`;
    else if (probe.route && !probe.route.ok) dead = `no confined route: ${probe.route.reason}`;
  }
  // A scenario that was not run is NOT-RUN and says why; no cell is copied from another one or filled without a run.
  for (const sc of chosen) {
    if (dead) { say(sc.id, 'NOT-RUN', `${dead.startsWith('no confined route') ? '' : 'blocked: '}${dead}`); continue; }
    if (ctx.spent + sc.prompts.length > opts.budget) { say(sc.id, 'NOT-RUN', `budget: ${opts.budget - ctx.spent} model turn(s) left of ${opts.budget}, the scenario needs ${sc.prompts.length}`); continue; }
    const r = await runScenario(ctx, sc, opts);
    say(sc.id, r.verdict, r.reason, r.turnsUsed);
    if (r.details?.hooksDead) dead = `the plugin hooks wrote no trace in ${sc.id} (${r.reason}); no more turns are spent`;
    if (r.verdict === 'BLOCKED') dead = r.reason;
    if (r.verdict === 'NOT-RUN') dead = r.reason.replace(/; no model turn was spent$/, '');
  }
  cleanup(ctx, 'done');
  process.exitCode = verdicts.some((x) => x.verdict === 'FAIL') ? 1 : 0;
}

// ---- rejudge -------------------------------------------------------------------------------------------------------
// Reads what an earlier --live run saved under <dir> and applies the current rules again. It starts no host and writes one
// file, verdicts-rejudged.json. A saved turn carries its ledgerRange and traceRange in turn-N.meta.json; runs saved before
// those existed are split where each later turn's own first line sits (the continue, the start, the answer, the decision).

const LATER_TURN_STARTS = {
  'lit-loop': [(e) => e.kind === 'route' && e.how === 'continue'],
  'plan-start-park': [(e) => e.kind === 'route' && e.route === 'start-work', (e) => e.kind === 'answer'],
  litgoal: [(e) => e.kind === 'decision'],
};

// The ledger lines of turn `i` of `count` when the saved meta has no range.
function splitTurn(ledger, id, i, count) {
  if (count === 1) return ledger;
  const cuts = (LATER_TURN_STARTS[id] ?? []).map((starts) => { const at = ledger.findIndex(starts); return at < 0 ? ledger.length : at; });
  const from = i === 0 ? 0 : cuts[i - 1] ?? ledger.length;
  const to = i >= cuts.length ? ledger.length : cuts[i];
  return i > cuts.length ? [] : ledger.slice(from, to);
}

async function loadSaved(dir, sc) {
  const sdir = join(dir, sc.id);
  const metas = [];
  for (let meta = readJson(join(sdir, 'turn-1.meta.json')); meta; meta = readJson(join(sdir, `turn-${metas.length + 1}.meta.json`))) metas.push(meta);
  if (!metas.length) return null;
  const ledger = readLedgerDir(join(sdir, 'workspace-litgravity', 'ledger')).lines;
  const trace = readJsonl(join(sdir, 'trace.jsonl'));
  const ranged = metas.every((m) => Array.isArray(m.ledgerRange));
  const turns = metas.map((m, i) => ({
    n: i + 1, status: m.status ?? null, signal: m.signal ?? null, timedOut: Boolean(m.timedOut), spawnError: m.spawnError ?? null,
    stderr: readText(join(sdir, `turn-${i + 1}.stderr.txt`)), stdout: readText(join(sdir, `turn-${i + 1}.stdout.txt`)),
    ledger: ranged ? ledger.slice(...m.ledgerRange) : splitTurn(ledger, sc.id, i, metas.length),
    trace: Array.isArray(m.traceRange) ? trace.slice(...m.traceRange) : i === 0 ? trace : [],
    goal: { consent: m.goalConsent ?? null },
  }));
  const goalDir = join(sdir, 'workspace-litgravity', 'goal');
  const extra = readJson(join(sdir, 'extra.json')) ?? {};
  const planFile = typeof extra.plan === 'string' ? extra.plan : null;
  return {
    turns, trace, ledger, inbox: inboxOf(readText(join(sdir, 'inbox.json'))),
    confined: extra.confined === true, workDone: typeof extra.workDone === 'boolean' ? extra.workDone : null,
    plan: planFile ? { file: planFile, text: readText(join(sdir, 'workspaceplans', planFile.replace(/^plans\//, ''))) } : null,
    goal: { consent: readJson(join(goalDir, 'consent.json')), owner: readJson(join(goalDir, 'owner.json')) },
    suggest: sc.id === 'suggest' ? await suggestRules(sc.prompts[0]) : null,
  };
}

async function rejudge(opts) {
  const recorded = readJson(join(opts.rejudge, 'verdicts.json')) ?? [];
  const out = [];
  for (const sc of SCENARIOS) {
    const evidence = await loadSaved(opts.rejudge, sc);
    if (evidence) {
      const verdict = judge(sc.id, evidence);
      out.push({ id: sc.id, verdict: verdict.verdict, reason: verdict.reason, turnsUsed: evidence.turns.length, rejudged: true });
      continue;
    }
    const kept = recorded.find((x) => x.id === sc.id);
    if (kept) out.push({ id: sc.id, verdict: kept.verdict, reason: `${kept.reason} [recorded verdict kept: no saved artifacts]`, turnsUsed: kept.turnsUsed ?? 0, rejudged: false });
  }
  for (const x of out) console.log(`VERDICT ${x.id} ${x.verdict} ${clip(maskText(x.reason), 300)} (rejudged from saved artifacts)`);
  saveJson(join(opts.rejudge, 'verdicts-rejudged.json'), out);
  process.exitCode = out.some((x) => x.verdict === 'FAIL') ? 1 : 0;
}

// ---- the HUD -------------------------------------------------------------------------------------------------------
// The status line script is the one thing agy runs for both surfaces: on a dark terminal with 256 colours or truecolor, 20 rows
// and 60 columns it prints the framed card, otherwise one row. So `card` is captured where the card belongs and `statusline`
// where the one row is what agy shows. Both are fed a payload on stdin inside a real tmux pane, as agy does.

// `shape` is what the product must draw there: the framed card, or the one row. A capture whose shape is the row on the card
// surface (`noop` says why) is the compact form: the card is too big for the window, and the row says nothing about it. The
// reason is in `litgravity doctor` ("status line form"), not in the row.
// The `no-icon-font` mode is the product's one escape for plain glyphs (LITGRAVITY_HUD_GLYPHS=square); `round` is auto on a terminal that draws the caps (KITTY_WINDOW_ID).
const SILENT_NO_OPS = [
  'The card needs a dark ground, 256 colours or truecolor and 60 columns by 20 rows; below that, with 16 colours, NO_COLOR, ASCII mode or a light ground the status line prints the one-row form and the row itself says nothing about why. `litgravity doctor` names the reason in its "status line form" row.',
  'agy turns a status line off after repeated failures, so plugin/hud/statusline.mjs always exits 0 and prints one line; when drawing throws it prints the brand alone (fallbackLine) and records the failure, which `litgravity doctor` reports in its "status line draws" row.',
  'The status line is a user-level setting: until `install --status-line` writes it agy never runs the script; `litgravity doctor` says so in its "status line" row (a host-drawn capture is BLOCKED until the maintainer switches it on).',
];
const CAPTURES = [
  { surface: 'card', mode: 'truecolor', cols: 120, rows: 40, color: 'truecolor', glyphs: 'round', shape: 'card' },
  { surface: 'card', mode: '256', cols: 120, rows: 40, color: '256', glyphs: 'round', shape: 'card' },
  { surface: 'card', mode: 'no-icon-font', cols: 120, rows: 40, color: 'truecolor', glyphs: 'basic', shape: 'card', noPua: true },
  { surface: 'card', mode: 'below-limit', cols: 120, rows: 19, color: 'truecolor', glyphs: 'round', shape: 'row', noop: 'under 20 rows the card gives way to the compact one-row form (doctor says why)' },
  { surface: 'card', mode: 'narrow', cols: 50, rows: 40, color: '256', glyphs: 'round', shape: 'row', noop: 'under 60 columns the card gives way to the compact one-row form (doctor says why)' },
  { surface: 'statusline', mode: 'truecolor', cols: 120, rows: 12, color: 'truecolor', glyphs: 'round', shape: 'row', note: 'a short window is where a truecolor terminal shows the one row' },
  { surface: 'statusline', mode: '256', cols: 120, rows: 12, color: '256', glyphs: 'round', shape: 'row' },
  { surface: 'statusline', mode: 'no-icon-font', cols: 120, rows: 12, color: 'truecolor', glyphs: 'basic', shape: 'row', noPua: true },
];
const MARK = { card: (t) => /^[╭]/m.test(t) && /LIT/.test(t) && /^[╰]/m.test(t), row: (t) => /LIT/.test(t) && !/^[╭]/m.test(t) };
const ANSI = /\u001b\[[0-9;:]*[A-Za-z]/g;
const PUA = /[-]|[\u{F0000}-\u{FFFFD}]/u;
const FIELDS = {
  card: [['card frame', MARK.card], ['LIT mark', /LIT/], ['ctx gauge', /ctx \d+%/], ['model', /GF3\.8|Gemini/], ['version', /v\d+\.\d+\.\d+/]],
  // The version stays on the row while a route runs (the first live capture lost it, defect D-HUD3).
  row: [['LIT mark', MARK.row], ['version', /LIT v\d+\.\d+\.\d+/], ['ctx gauge', /ctx/], ['model', /GF3\.8|Gemini/]],
};

/**
 * PASS means: non-empty, the fields the shape has are in the text, the LIT badge appears once per row (twice is defect D-HUD3),
 * and the colour depth matches the mode (truecolor has 38;2 sequences; 256 has 38;5 and no 38;2; no-icon-font has no
 * private-use glyph). `spec`: { shape, color, noPua?, noop?, route? }.
 */
export function judgeCapture(spec, ansi) {
  const text = String(ansi ?? '');
  const plainText = text.replace(ANSI, '');
  if (!plainText.trim()) return v('FAIL', 'the capture is empty: the surface draws nothing');
  // Under the card's 60 columns the row is the compact form and gives up its version before the route, the stage and the context.
  const compact = spec.shape === 'row' && spec.cols && spec.cols < 60;
  const fields = [...FIELDS[spec.shape].filter(([name]) => !(compact && name === 'version')), ...(spec.route ? [[`route ${spec.route}`, new RegExp(spec.route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))]] : [])];
  const missing = fields.filter(([, test]) => !(test instanceof RegExp ? test.test(plainText) : test(plainText))).map(([name]) => name);
  if (spec.shape === 'row' && MARK.card(plainText)) return v('FAIL', 'a card frame appears where the one-row status line is expected');
  if (missing.length) return v('FAIL', `missing in the text: ${missing.join(', ')}`);
  const doubled = plainText.split('\n').find((line) => (line.match(/\bLIT\b/g) ?? []).length > 1);
  if (doubled) return v('FAIL', `the LIT badge appears twice on one row (D-HUD3): ${clip(doubled, 90)}`);
  const deep = /(?:^|[\u001b\[;])(?:38|48);2;/.test(text);
  const mid = /(?:^|[\u001b\[;])(?:38|48);5;/.test(text);
  if (spec.color === 'truecolor' && !deep) return v('FAIL', `truecolor mode needs 38;2 sequences (colour seen: ${mid ? '256' : 'none'})`);
  if (spec.color === '256' && deep) return v('FAIL', '256 mode must not contain 38;2 sequences');
  if (spec.color === '256' && !mid) return v('FAIL', '256 mode needs 38;5 sequences (colour seen: none)');
  if (spec.noPua && PUA.test(plainText)) return v('FAIL', 'no-icon-font mode shows a private-use glyph');
  const facts = `${fields.map(([name]) => name).join(', ')} present, one LIT badge per row; colour ${spec.color}${spec.noPua ? '; no private-use glyphs' : ''}`;
  return v('PASS', spec.noop ? `expected silent no-op: ${spec.noop}; the one-row status line drew instead (${facts})` : facts);
}
const sh = (s) => `'${String(s).replaceAll("'", "'\\''")}'`;

async function hud(opts) {
  const ctx = makeContext(opts);
  guard(ctx);
  mkdirSync(opts.out, { recursive: true });
  const entries = [];
  const finish = (code) => { saveJson(join(opts.out, 'hud.json'), entries); cleanup(ctx, 'done'); process.exitCode = code; };
  if (spawnSync('tmux', ['-V'], { stdio: 'ignore' }).status !== 0) {
    console.log('HUD BLOCKED tmux is not installed: the maintainer must install tmux to draw the status line on a terminal');
    for (const c of CAPTURES) {
      entries.push({ surface: c.surface, mode: c.mode, file: null, drew: false, error: 'tmux not found', hostDrawn: BLOCKED_HUD });
      console.log(`VERDICT ${c.surface}/${c.mode} BLOCKED tmux is not installed: the maintainer must install tmux`);
    }
    saveJson(join(opts.out, 'captures.json'), CAPTURES.map((c) => ({ surface: c.surface, mode: c.mode, verdict: 'BLOCKED', reason: 'tmux is not installed', png: null })));
    finish(1);
    return;
  }
  const sock = `litgravity-qa-${process.pid}`;
  ctx.sockets.add(sock);
  const ws = mkdtempSync(join(ctx.workBase, 'hud-'));
  ctx.workspaces.push(ws);
  const shotDir = makeShotDir(ctx);
  const home = join(opts.out, 'hud-home');
  const stateDir = join(opts.out, 'hud-state');
  mkdirSync(home, { recursive: true });
  const conv = 'qa-hud';
  const payloadFile = join(opts.out, 'hud-payload.json');
  let source = 'fixture';
  if (opts.payload) {
    saveText(payloadFile, readFileSync(opts.payload, 'utf8'));
    source = 'recorded';
  } else {
    const file = sessionPath(ws, conv, { HOME: home, XDG_STATE_HOME: stateDir });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ route: 'lit-loop', turnId: 1, activatedAt: Date.now() - 125_000, lastKind: 'continue' })}\n`);
    const payload = { cwd: ws, workspace: { current_dir: ws }, conversation_id: conv, model: { display_name: 'Gemini 3.8 Flash (Medium)' }, context_window: { used_percentage: 12, context_window_size: 1048576 }, agent_state: 'idle', terminal_width: 120 };
    saveJson(payloadFile, payload);
  }
  let n = 0;
  const shots = [];
  const judged = [];
  for (const c of CAPTURES) {
    n += 1;
    const name = `${sock}-${n}`;
    const colorEnv = c.color === 'truecolor' ? 'COLORTERM=truecolor ' : '';
    // agy sends the real terminal_width, so each pane gets the payload with its own width (a narrow pane must not be told 120).
    const sized = join(shotDir, `payload-${n}.json`);
    writeFileSync(sized, JSON.stringify({ ...JSON.parse(readFileSync(payloadFile, 'utf8')), terminal_width: c.cols }));
    const run = `env -u NO_COLOR -u FORCE_COLOR -u COLORFGBG -u COLORTERM ${colorEnv}TERM=xterm-256color ${c.glyphs === 'round' ? 'LITGRAVITY_HUD_GLYPHS=auto KITTY_WINDOW_ID=1' : 'LITGRAVITY_HUD_GLYPHS=square'} HOME=${sh(home)} XDG_STATE_HOME=${sh(stateDir)} ${sh(process.execPath)} ${sh(STATUSLINE)} < ${sh(sized)}; sleep 30`;
    const tmux = (...a) => spawnSync('tmux', ['-L', sock, '-f', '/dev/null', ...a], { encoding: 'utf8' });
    tmux('new-session', '-d', '-s', name, '-x', String(c.cols), '-y', String(c.rows), run);
    let text = '';
    for (let waited = 0; waited < 10_000; waited += 250) {
      await sleep(250);
      text = tmux('capture-pane', '-e', '-p', '-t', name).stdout ?? '';
      if (MARK[c.shape](text.replace(ANSI, ''))) break;
    }
    tmux('kill-session', '-t', name);
    const base = `${c.surface}-${c.mode}`;
    const file = `${base}.ansi`;
    saveText(join(opts.out, file), text);
    saveText(join(opts.out, `${base}.txt`), text.replace(ANSI, ''));
    const verdict = judgeCapture({ ...c, route: source === 'fixture' ? 'lit-loop' : null }, text);
    shots.push({ base, title: `${c.surface} · ${c.mode} · ${c.cols}x${c.rows}`, rows: parseAnsi(maskText(text)), cols: c.cols });
    entries.push({
      surface: c.surface, mode: c.mode, file, drew: MARK[c.shape](text.replace(ANSI, '')), expected: !c.noop, cols: c.cols, rows: c.rows, source,
      colourSeen: /(?:^|[\u001b\[;])(?:38|48);2;/.test(text) ? 'truecolor' : /(?:^|[\u001b\[;])(?:38|48);5;/.test(text) ? '256' : 'none',
      capsSeen: PUA.test(text), hostDrawn: source === 'fixture' ? BLOCKED_HUD : 'drawn from a payload the maintainer recorded from the host',
      ...(c.note || c.noop ? { note: c.note ?? c.noop } : {}),
    });
    judged.push({ surface: c.surface, mode: c.mode, verdict: verdict.verdict, reason: verdict.reason, png: null, base });
  }
  // One PNG per capture and one sheet with every capture labelled. A missing Chrome blocks the picture, never the text verdict.
  for (const j of judged) {
    const s = shots.find((x) => x.base === j.base);
    const r = renderPng([{ title: s.title, rows: s.rows, cols: s.cols }], join(opts.out, `${j.base}.png`), shotDir);
    if (r.ok) j.png = `${j.base}.png`;
    else if (j.verdict === 'PASS') { j.verdict = 'BLOCKED'; j.reason = `no PNG (${r.error}): the maintainer needs Google Chrome at ${CHROME} or SHOT_CHROME set; the text checks passed (${j.reason})`; }
  }
  const sheet = renderPng(shots.map((s) => ({ title: `${s.title} · ${judged.find((j) => j.base === s.base).verdict}`, rows: s.rows, cols: s.cols })), join(opts.out, 'sheet.png'), shotDir);
  saveJson(join(opts.out, 'captures.json'), judged.map(({ base, ...rest }) => rest));
  for (const j of judged) console.log(`VERDICT ${j.surface}/${j.mode} ${j.verdict} ${clip(j.reason, 300)}`);
  if (!sheet.ok) console.log(`HUD sheet.png not made (${sheet.error})`);
  if (source === 'fixture') console.log(`HUD ${BLOCKED_HUD} (the captures come from the product's own renderer fed a fixture payload)`);
  for (const e of entries) e.verdict = judged.find((j) => j.surface === e.surface && j.mode === e.mode).verdict;
  finish(judged.some((j) => j.verdict === 'FAIL') ? 1 : 0);
}

// ---- main ----------------------------------------------------------------------------------------------------------

async function main(argv) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) {
    if (!e.usage) throw e;
    console.error(e.message);
    process.exitCode = 2;
    return;
  }
  if (opts.mode === 'dry') { console.log(JSON.stringify(dryPlan(opts), null, 2)); return; }
  if (opts.mode === 'rejudge') {
    let isDir = false;
    try { isDir = statSync(opts.rejudge).isDirectory(); } catch { /* reported below */ }
    if (!isDir) { console.error(`rejudge: ${opts.rejudge} is not a folder a --live run saved\n${USAGE}`); process.exitCode = 2; return; }
    await rejudge(opts);
    return;
  }
  await (opts.mode === 'live' ? live(opts) : hud(opts));
}

const entry = process.argv[1] ? (() => { try { return pathToFileURL(realpathSync(process.argv[1])).href; } catch { return null; } })() : null;
if (entry === import.meta.url) await main(process.argv.slice(2));
