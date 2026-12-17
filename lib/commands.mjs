// Row 21 part 1 verbs of the litgravity CLI: prune (C01), sessions (C04), invite (C05), public-read (C11),
// workflow-check and workflow-stage (C12). Each reads or writes only what its sheet names; prune, sessions and
// workflow-check write nothing.

import { existsSync, readdirSync, readFileSync, lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { IDLE_STALE_MS, listLive } from '../plugin/hooks/lib/liveness.mjs';
import { readLanes } from '../plugin/hooks/lib/lanes.mjs';
import { pruneReport, pruneLines } from '../plugin/hooks/lib/prune.mjs';
import { inviteExit, inviteMessage, recordInvite, shareLine } from '../plugin/hooks/lib/invite.mjs';
import { applyStackEvent, readStack, writeStack } from '../plugin/hooks/lib/workflow-stack.mjs';
import { MAPS } from '../plugin/hud/render.mjs';
import { run as publicReadRun } from '../plugin/skills/litresearch/scripts/public-read.mjs';
import { agyVersion } from './agy.mjs';
import { destState } from './bundle.mjs';
import { paths } from './paths.mjs';

export function prune({ env, cwd, flags, print }) {
  const report = pruneReport(flags.root ?? cwd, { home: paths(env, cwd).home });
  if (flags.json) print(JSON.stringify(report));
  else for (const line of pruneLines(report)) print(line);
  return 0;
}

const readJson = (file) => { try { return lstatSync(file).isFile() ? JSON.parse(readFileSync(file, 'utf8')) : null; } catch { return null; } };

/** C04: the conversations of this folder that are alive or idle, newest first. Read-only. */
export function sessionsOf(cwd, env, now = Date.now()) {
  const dir = dirname(sessionPath(cwd, 'probe', env));
  const live = new Map(listLive(dir, now).map((r) => [r.id, r]));
  let names = [];
  try { names = readdirSync(dir); } catch { return []; }
  const rows = [];
  for (const name of names) {
    const m = /^([A-Za-z0-9_-]{1,128})\.json$/u.exec(name);
    if (!m) continue;
    const id = m[1];
    const rec = live.get(id);
    let seen = rec ? Date.parse(rec.at) : 0;
    if (!rec) { try { seen = lstatSync(join(dir, name)).mtimeMs; } catch { continue; } }
    if (rec?.state === 'ended' || (!rec && now - seen > IDLE_STALE_MS)) continue;
    const state = readJson(join(dir, name)) ?? {};
    const run = readJson(join(dir, `${id}.run.json`));
    rows.push({
      id, state: rec?.state ?? 'unknown', lastSeen: new Date(seen).toISOString(), route: typeof state.route === 'string' ? state.route : null,
      run: run && typeof run.plan === 'string' && !run.completed && !run.ended ? run.plan : null,
      goal: typeof state.goalPath === 'string' ? state.goalPath : null,
    });
  }
  return rows.sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen));
}

export function sessions({ env, cwd, flags, print }) {
  const rows = sessionsOf(cwd, env);
  if (flags.json) { print(JSON.stringify({ folder: cwd, sessions: rows })); return 0; }
  print(`LitGravity sessions in ${cwd} (newest first)`);
  if (!rows.length) print('  none alive or waiting');
  for (const r of rows) print(`${r.id}  ${r.state}  last seen ${r.lastSeen}  ${r.route ?? '-'}${r.run ? `  run ${r.run}` : ''}${r.goal ? `  goal ${r.goal}` : ''}`);
  return 0;
}

export function invite({ env, args, print }) {
  if (!args[0]) { print(shareLine()); return 0; }
  const result = recordInvite(args[0], { env });
  print(inviteMessage(result));
  return inviteExit(result);
}

export async function publicRead({ args, flags, print }) {
  return publicReadRun([...args, ...(flags.json ? ['--json'] : [])], print);
}

const newer = (v, min) => {
  const a = String(v).split('.').map(Number);
  const b = min.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) > b[i];
  return true;
};

/** C12: agy's readiness for multi-agent work, one gate each. Reads only. */
export function workflowCheck({ env, cwd, flags, print }) {
  const host = agyVersion(env);
  const p = paths(env, cwd);
  const installed = [p.userPlugin, p.projectPlugin].some((d) => destState(d).state === 'owned');
  const gates = [
    { name: 'agy', pass: Boolean(host), detail: host ? `agy ${host}` : 'agy not found on PATH' },
    { name: 'run_workflow', pass: Boolean(host) && newer(host, '1.5.10'), detail: 'run_workflow and /goal need agy 1.5.10 or newer' },
    { name: 'subagents', pass: Boolean(host), detail: 'invoke_subagent with the LitGravity agents' },
    { name: 'plugin', pass: installed, detail: installed ? 'LitGravity is installed' : 'LitGravity is not installed here (npx @litfamily/litgravity install)' },
  ];
  const missing = gates.filter((g) => !g.pass).map((g) => g.name);
  if (flags.json) print(JSON.stringify({ pass: !missing.length, gates, missing }));
  else {
    print(missing.length ? 'WORKFLOW_CHECK_FAIL' : 'WORKFLOW_CHECK_PASS');
    for (const g of gates) print(`${g.name}=${g.pass ? 'pass' : 'fail'}  (${g.detail})`);
    print(`missing=${missing.join(',')}`);
  }
  return missing.length ? 1 : 0;
}

/** C12: moves the stage of a conversation's workflow map. Only the family, stage and counts are stored. */
export function workflowStage({ env, cwd, args, flags, print }) {
  const [family, stage] = args;
  if (!Object.hasOwn(MAPS, family ?? '')) { print(`workflow-stage takes a family: ${Object.keys(MAPS).join(', ')}`); return 64; }
  if (!MAPS[family].includes(stage)) { print(`${family} stages: ${MAPS[family].join(', ')}`); return 64; }
  const count = (v) => (v === undefined ? undefined : /^\d{1,4}$/u.test(v) ? Number(v) : NaN);
  const n = count(flags.n);
  const total = count(flags.total);
  if (Number.isNaN(n) || Number.isNaN(total)) { print('--n and --total take whole numbers up to 9999'); return 64; }
  const id = flags.session ?? sessionsOf(cwd, env)[0]?.id;
  if (!id || !/^[A-Za-z0-9_-]{1,128}$/u.test(id) || !existsSync(sessionPath(cwd, id, env))) { print('workflow-stage needs --session <conversation id> of a lit conversation in this folder (litgravity sessions lists them)'); return 64; }
  const { stack } = applyStackEvent(readStack(cwd, id, env), { type: 'move', stage, ...(n !== undefined ? { n } : {}), ...(total !== undefined ? { total } : {}) });
  writeStack(cwd, id, stack, env);
  print(`WORKFLOW_STAGE: ${family} ${stage}${n !== undefined ? ` ${n}/${total ?? '?'}` : ''} (${id})`);
  return 0;
}

const EVIDENCE_STALL_MS = 10 * 60_000;

/** X28: read-only three-section view (criteria & evidence, helper lanes, gates) from the same state the card reads. */
export function evidence({ env, cwd, flags, print, now = Date.now() }) {
  const id = flags.session ?? sessionsOf(cwd, env, now)[0]?.id ?? null;
  const sessionFile = id && /^[A-Za-z0-9_-]{1,128}$/u.test(id) ? sessionPath(cwd, id, env) : null;
  const state = sessionFile ? readJson(sessionFile) : null;

  // 1. Criteria & evidence
  const criteria = [];
  let goalName = null;
  const goalDir = join(cwd, '.litgravity', 'goals');
  const bound = typeof state?.goalPath === 'string' ? state.goalPath.split('/').pop() : null;
  let goalFiles = [];
  try { goalFiles = readdirSync(goalDir).filter((f) => f.endsWith('.json')); } catch { /* none */ }
  for (const name of goalFiles) {
    if (bound && name !== bound) continue;
    const rec = readJson(join(goalDir, name));
    if (!rec || !Array.isArray(rec.criteria)) continue;
    if (!bound && id && rec.conversation_id && rec.conversation_id !== id) continue;
    goalName = rec.goal ?? name;
    for (const c of rec.criteria) {
      if (!c || typeof c !== 'object') continue;
      const ev = Array.isArray(c.evidence) ? c.evidence.at(-1) ?? null : null;
      criteria.push({ id: String(c.id ?? '?'), status: String(c.status ?? 'open'), text: String(c.text ?? ''), evidence: ev });
    }
    break;
  }

  // 2. Helper lanes (flagging silent >= 10m)
  const rawLanes = id ? readLanes(cwd, id, env, now) : [];
  const lanes = rawLanes.map((l) => {
    const ageMs = now - Date.parse(l.at);
    const quietMin = l.status === 'active' && Number.isFinite(ageMs) && ageMs >= EVIDENCE_STALL_MS ? Math.floor(ageMs / 60_000) : null;
    return { name: l.name, status: l.status, steps: l.steps ?? 0, at: l.at, ...(quietMin !== null ? { quietMin } : {}) };
  });

  // 3. Gates (receipt gate, interface probe, plan gate, autoloop)
  const qualFile = sessionFile ? sessionFile.replace(/\.json$/u, '.quality.json') : null;
  const qual = qualFile ? readJson(qualFile) : null;
  const gates = [];
  if (qual) {
    if (qual.receiptOutcome) gates.push({ gate: 'receipt', outcome: String(qual.receiptOutcome) });
    else if (qual.gatedSeq) gates.push({ gate: 'receipt', outcome: qual.passedSeq >= qual.gatedSeq ? 'pass' : 'pending check' });
    if (qual.probeOutcome) gates.push({ gate: 'interface-probe', outcome: String(qual.probeOutcome) });
    else if (qual.uiGatedSeq) gates.push({ gate: 'interface-probe', outcome: qual.probedSeq >= qual.uiGatedSeq ? 'pass' : 'pending probe' });
    if (qual.verifyNudgeHolds) gates.push({ gate: 'verify-nudge', outcome: `held ${qual.verifyNudgeHolds}` });
  }
  if (state?.planGateHeld) gates.push({ gate: 'plan-gate', outcome: 'held once' });
  if (Number.isInteger(state?.autoloopCount) && state.autoloopCount > 0) gates.push({ gate: 'autoloop', outcome: `count ${state.autoloopCount}` });

  const report = { session: id, goal: goalName, criteria, lanes, gates };
  if (flags.json) { print(JSON.stringify(report)); return 0; }
  const show = (v, n = 180) => String(v ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, n);
  print(`LitGravity evidence${id ? ` (${id})` : ''}`);
  print('1. Criteria & evidence');
  if (!criteria.length) print('  (empty — no open goal)');
  for (const c of criteria) print(`  ${show(c.id, 40)} [${show(c.status, 24)}] ${show(c.text)}${c.evidence ? ` — ${show(c.evidence)}` : ''}`);
  print('2. Lanes');
  if (!lanes.length) print('  (empty — no helper lanes)');
  for (const l of lanes) print(`  ${show(l.name, 40)}  ${show(l.status, 24)}${Number.isInteger(l.quietMin) ? ` · quiet for ${l.quietMin}m (amber)` : ''}${l.steps ? ` · ${l.steps} steps` : ''}`);
  print('3. Gates');
  if (!gates.length) print('  (empty — no gate outcomes recorded)');
  for (const g of gates) print(`  ${show(g.gate, 40)}: ${show(g.outcome)}`);
  return 0;
}
