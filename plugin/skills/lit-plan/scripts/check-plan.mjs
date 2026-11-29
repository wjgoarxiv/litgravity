#!/usr/bin/env node
// check-plan.mjs: structural checker for plans/<slug>.md, as read by start-work, the Stop hook and the resume logic.
//
//   node check-plan.mjs --check <plan.md>      handoff check: structure complete, rows may be unchecked
//   node check-plan.mjs --complete <plan.md>   post-execution audit: structure complete and every row ticked
//   node check-plan.mjs --skeleton <slug>      print templates/plan.md for <slug> on stdout (writes nothing)
//
// Node built-ins only. Reads one file, refuses symlinks and files over 256 KiB, and writes only to stdout and stderr,
// which is why a planning turn may run it. Exit 0 = pass, 1 = findings, 2 = usage.

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const WORK_ROW = /^- \[[ xX]\] (\d+)\. .+$/u;
const FINAL_ROW = /^- \[[ xX]\] F(\d+)\. .+$/u;
const INDENTED_ROW = /^[ \t]+- \[[ xX]\] (?:\d+|F\d+)\. /u;
const MAX_BYTES = 256 * 1024;

export const SECTIONS = [
  '## TL;DR (for humans)', '## Scope', '## Bootstrap', '## Verification strategy', '## Execution strategy',
  '## Todos', '## Final verification wave', '## Commit strategy', '## Success criteria', '## DoneClaim',
];
export const ROW_LABELS = ['What to do', 'Files', 'References', 'Tests', 'Acceptance', 'QA scenario', 'Depends on', 'Commit'];
export const STATUSES = ['approved', 'awaiting approval', 'assumptions unconfirmed'];

// Lines outside code fences, with their original index, so a quoted example never counts as structure.
export function visibleLines(text) {
  const out = [];
  let fence = null;
  text.split(/\r?\n/u).forEach((line, index) => {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (!fence && m) {
      fence = { char: m[1][0], size: m[1].length };
    } else if (fence && m && m[1][0] === fence.char && m[1].length >= fence.size && m[2].trim() === '') {
      fence = null;
    } else if (!fence) {
      out.push({ line, index });
    }
  });
  return out;
}

function rowBlock(lines, at, rows) {
  const end = rows[at + 1]?.index ?? Number.MAX_SAFE_INTEGER;
  const block = [];
  for (const v of lines) {
    if (v.index <= rows[at].index || v.index >= end) continue;
    if (/^#{1,6} /u.test(v.line)) break;
    block.push(v.line);
  }
  return block.join('\n');
}

const SCOPE_ROOT = /^Scope roots:\s*(\/\S*?)\/?(?:\s+\(([^)]*)\))?\s*$/u;
// An absolute path of at least two segments after a space, quote, backtick or bracket: URLs (`https://…`) and
// one-word slash routes (`/hooks`, `/litgravity:lit-plan`) are not paths.
const ABSOLUTE = /(?<=^|[\s`'"(<[])\/[A-Za-z0-9._@+~-]+(?:\/[A-Za-z0-9._@+~-]+)+\/?/gu;
const under = (path, root) => path === root || path.startsWith(`${root}/`);

// Absolute paths that a todo row names outside the project and outside every `Scope roots: <path> (<actions>)` line.
// Only the Todos section outside code fences is read. The grant is advisory: the Stop hook asks for the line once,
// and nothing gates a tool call on it.
export function uncoveredPaths(text, root) {
  const lines = visibleLines(text);
  const roots = [root.replace(/\/+$/u, '')];
  for (const { line } of lines) {
    const m = SCOPE_ROOT.exec(line);
    if (m) roots.push(m[1]);
  }
  const found = [];
  let inTodos = false;
  for (const { line } of lines) {
    if (/^## /u.test(line)) inTodos = line.trimEnd() === '## Todos';
    if (!inTodos) continue;
    for (const raw of line.match(ABSOLUTE) ?? []) {
      const path = raw.replace(/\/+$/u, '');
      if (!roots.some((r) => under(path, r)) && !found.includes(path)) found.push(path);
    }
  }
  return found;
}

// Orchestration: who runs each row. A plan whose rows all run in the main session, one after another, says
// `Orchestration: single lane` or nothing. A row with a `TASK:` brief, a matrix that runs rows together, or an
// `## Orchestration` section asks for both the dependency matrix and the seven-part section, checked below.
const SINGLE_LANE = /^Orchestration:\s*single lane\s*$/iu;
const TASK_BRIEF = /^\s*(?:[-*]\s+)?TASK:/mu;
export const ORCHESTRATION_PARTS = ['Executors', 'Isolation', 'Concurrency', 'Hand-back', 'Watchdog', 'Courier rows', 'Guard notes'];
export const MATRIX_HEAD = ['Row', 'Needs first', 'Same lane as', 'Runs with', 'Who else must act'];
const EXECUTORS_HEAD = ['Row', 'Executor', 'Why', 'Fallback'];
const COURIER_HEAD = ['Row', 'Question', 'Where to ask', 'Answer file', 'Meanwhile', 'If no answer'];
const EXECUTORS = 'main session, invoke_subagent <an id from agents/>, run_workflow, lit-team, the user';
const AGENTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'agents');

const cellsOf = (line) => (/^\s*\|.*\|\s*$/u.test(line) ? line.trim().slice(1, -1).split('|').map((c) => c.trim()) : null);
const bare = (cell) => String(cell ?? '').replace(/`/gu, '').trim();
const blank = (cell) => /^(?:|[-–—]|none)$/iu.test(bare(cell));
const rowList = (cell) => [...bare(cell).matchAll(/(\d+)\s*[-–]\s*(\d+)|\d+/gu)]
  .flatMap((m) => (m[2] ? Array.from({ length: Math.max(0, m[2] - m[1]) + 1 }, (_, k) => Number(m[1]) + k) : [Number(m[0])]));

// The data rows of the first table whose header starts with `head`, or null when there is none.
function table(lines, head) {
  for (let i = 0; i < lines.length; i += 1) {
    const h = cellsOf(lines[i].line);
    if (!h || h.length < head.length || head.some((x, k) => bare(h[k]).toLowerCase() !== x.toLowerCase())) continue;
    const out = [];
    for (const { line } of lines.slice(i + 1)) {
      const c = cellsOf(line);
      if (!c) break;
      if (!c.every((x) => /^:?-{3,}:?$/u.test(x))) out.push(c);
    }
    return out;
  }
  return null;
}

function agentIds() {
  try {
    return readdirSync(AGENTS_DIR).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
  } catch {
    return null;
  }
}

// main, user, lit-team, run_workflow or subagent; null for anything agy has no way to run.
function executorKind(cell, ids) {
  const e = bare(cell).toLowerCase();
  if (e === 'main session') return 'main';
  if (/^(?:the )?user$/u.test(e)) return 'user';
  if (e === 'lit-team') return 'lit-team';
  if (/^run_workflow\b/u.test(e)) return 'run_workflow';
  const sub = /^(?:invoke_subagent|subagent)\b[\s:(]*(?:litgravity:)?([a-z0-9][a-z0-9-]*)/u.exec(e);
  return sub && (!ids || ids.includes(sub[1])) ? 'subagent' : null;
}

function orchestrationProblems(lines, briefed) {
  const problems = [];
  const start = lines.findIndex(({ line }) => line.trimEnd() === '## Orchestration');
  const end = start < 0 ? -1 : lines.findIndex((v, i) => i > start && /^## /u.test(v.line));
  const section = start < 0 ? null : lines.slice(start + 1, end < 0 ? undefined : end);
  const matrix = table(lines, MATRIX_HEAD);
  const together = Boolean(matrix?.some((c) => !blank(c[3])));
  if (!briefed.length && !together && !section) return problems;

  const why = briefed.length ? `row ${briefed.join(', ')} hands work to a lane (a TASK: brief)`
    : together ? 'the dependency matrix runs rows together' : 'the plan has ## Orchestration';
  if (lines.some(({ line }) => SINGLE_LANE.test(line))) problems.push(`${why}, so the plan cannot say "Orchestration: single lane": delete that line`);
  if (!matrix) problems.push(`${why}: missing the dependency matrix | ${MATRIX_HEAD.join(' | ')} |`);
  if (!section) problems.push(`${why}: missing section: ## Orchestration with ### ${ORCHESTRATION_PARTS.join(', ### ')}`);

  if (matrix) {
    const lanes = new Map();
    for (const c of matrix) for (const r of rowList(c[0])) lanes.set(r, { lane: blank(c[2]) ? null : bare(c[2]).toLowerCase(), with: rowList(c[3]) });
    const seen = new Set();
    for (const [a, row] of lanes) {
      for (const b of row.with) {
        const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
        if (!row.lane || lanes.get(b)?.lane !== row.lane || seen.has(key)) continue;
        seen.add(key);
        problems.push(`dependency matrix: rows ${Math.min(a, b)} and ${Math.max(a, b)} share the lane "${row.lane}" and cannot run together: one writer per checkout, one run per host`);
      }
    }
  }
  if (!section) return problems;

  const part = (name) => {
    const at = section.findIndex(({ line }) => line.trimEnd() === `### ${name}`);
    if (at < 0) return null;
    const next = section.findIndex((v, i) => i > at && /^#{2,3} /u.test(v.line));
    return section.slice(at + 1, next < 0 ? undefined : next);
  };
  for (const name of ORCHESTRATION_PARTS) {
    const body = part(name);
    if (!body) problems.push(`## Orchestration is missing ### ${name}`);
    else if (!body.some(({ line }) => line.trim())) problems.push(`## Orchestration: ### ${name} is empty`);
  }

  const executors = part('Executors');
  if (executors?.some(({ line }) => line.trim())) {
    const rows = table(executors, EXECUTORS_HEAD);
    if (!rows) problems.push(`### Executors needs the table | ${EXECUTORS_HEAD.join(' | ')} |`);
    const ids = agentIds();
    for (const c of rows ?? []) {
      const kind = executorKind(c[1], ids);
      if (!kind) problems.push(`### Executors row ${bare(c[0])}: "${bare(c[1])}" is not an executor agy has (${EXECUTORS})`);
      else if (kind !== 'main' && blank(c[3])) problems.push(`### Executors row ${bare(c[0])}: a delegated row needs a Fallback, usually main session`);
    }
  }

  const courier = part('Courier rows');
  const said = courier?.filter(({ line }) => line.trim()) ?? [];
  if (said.length && !(said.length === 1 && blank(said[0].line))) {
    const rows = table(courier, COURIER_HEAD);
    if (!rows) problems.push(`### Courier rows: write none or the table | ${COURIER_HEAD.join(' | ')} |`);
    for (const c of rows ?? []) {
      const missing = [['Question', 1], ['Answer file', 3], ['If no answer', 5]].filter(([, k]) => blank(c[k])).map(([n]) => n);
      if (missing.length) problems.push(`### Courier rows row ${bare(c[0])}: missing ${missing.join(', ')}`);
    }
  }
  return problems;
}

export function checkPlan(text, { complete = false, root = null } = {}) {
  const problems = [];
  const lines = visibleLines(text);

  const status = lines.map(({ line }) => /^Status:\s*(.+?)\s*$/u.exec(line)).find(Boolean);
  if (!status) problems.push('missing header line: Status: approved | awaiting approval | assumptions unconfirmed');
  else if (!STATUSES.includes(status[1].toLowerCase())) problems.push(`unknown Status value: ${status[1]}`);

  let last = -1;
  for (const header of SECTIONS) {
    const hit = lines.find(({ line }) => line.trimEnd() === header);
    if (!hit) problems.push(`missing section: ${header}`);
    else if (hit.index < last) problems.push(`section out of order: ${header}`);
    else last = hit.index;
  }

  const work = lines.filter(({ line }) => WORK_ROW.test(line));
  const finals = lines.filter(({ line }) => FINAL_ROW.test(line));
  if (!work.length) problems.push('no implementation rows: expected at least one column-zero `- [ ] N. <title>`');
  if (!finals.length) problems.push('no final-verifier rows: expected column-zero `- [ ] F<number>. <title>`');
  for (const { line } of lines) {
    if (INDENTED_ROW.test(line)) problems.push(`indented task row is invisible to start-work: ${line.trim()}`);
  }

  const numbers = work.map(({ line }) => Number(WORK_ROW.exec(line)[1]));
  const repeated = new Set(numbers.filter((n, i) => numbers.indexOf(n) !== i));
  if (repeated.size) problems.push(`duplicate task numbers: ${[...repeated].join(', ')}`);
  numbers.forEach((n, i) => {
    if (n !== i + 1 && !repeated.has(n)) problems.push(`task numbers are not consecutive from 1: found ${n} at position ${i + 1}`);
  });
  finals.map(({ line }) => Number(FINAL_ROW.exec(line)[1])).forEach((n, i) => {
    if (n !== i + 1) problems.push(`final-verifier numbers are not consecutive from F1: found F${n} at position ${i + 1}`);
  });
  if (work.length && finals.length && finals[0].index < work[work.length - 1].index) {
    problems.push('final-verifier rows must come after the last implementation row');
  }

  const rows = lines.filter(({ line }) => WORK_ROW.test(line) || FINAL_ROW.test(line));
  const briefed = [];
  rows.forEach(({ line }, at) => {
    if (!WORK_ROW.test(line)) return;
    const body = rowBlock(lines, at, rows);
    for (const label of ROW_LABELS) {
      if (!new RegExp(`(^|[^A-Za-z])${label}\\s*:`, 'iu').test(body)) problems.push(`${line.trim()} - missing "${label}:"`);
    }
    if (TASK_BRIEF.test(body)) briefed.push(Number(WORK_ROW.exec(line)[1]));
  });
  problems.push(...orchestrationProblems(lines, briefed));

  if (root) {
    for (const path of uncoveredPaths(text, root)) {
      problems.push(`a todo names ${path}, outside the project: add a line "Scope roots: <path> (<actions>)" that covers it, after asking the user`);
    }
  }
  if (/<fill\b/u.test(text)) problems.push('unfilled <fill ...> placeholders remain: the plan is not decision-complete');
  if (complete) {
    for (const { line } of rows) if (/^- \[ \] /u.test(line)) problems.push(`row still open: ${line.trim()}`);
  }
  return { ok: problems.length === 0, problems, rows: work.length, finals: finals.length, status: status ? status[1] : null };
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  return 1;
}

function checkFile(planPath, options) {
  const path = resolve(process.cwd(), planPath);
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return fail(`FAIL PLAN_NOT_FOUND: ${path}`);
  }
  if (stat.isSymbolicLink() || !stat.isFile()) return fail(`FAIL PLAN_UNSAFE: ${path} must be a regular file`);
  if (stat.size > MAX_BYTES) return fail(`FAIL PLAN_TOO_LARGE: ${path}`);
  // plans/<slug>.md sits one folder below its project; any other location leaves the outside-path check off.
  const root = basename(dirname(path)) === 'plans' ? dirname(dirname(path)) : null;
  const result = checkPlan(readFileSync(path, 'utf8'), { ...options, root });
  if (!result.ok) {
    for (const problem of result.problems) process.stderr.write(`FAIL ${problem}\n`);
    return 1;
  }
  process.stdout.write(`${options.complete ? 'PLAN_COMPLETE_PASS' : 'PLAN_STRUCTURE_PASS'} ${planPath} rows=${result.rows} final=${result.finals} status="${result.status}"\n`);
  return 0;
}

function skeleton(slug) {
  if (typeof slug !== 'string' || slug.length === 0 || slug.length > 40 || !SLUG_PATTERN.test(slug)) {
    return fail('refused: slug must be lowercase kebab-case, at most 40 characters');
  }
  const template = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'plan.md');
  if (!existsSync(template)) return fail(`FAIL TEMPLATE_NOT_FOUND: ${template}`);
  process.stdout.write(readFileSync(template, 'utf8').replaceAll('{{slug}}', slug));
  return 0;
}

export function run(argv = process.argv.slice(2)) {
  const [mode, value, ...rest] = argv;
  if (rest.length || !value) return usage();
  if (mode === '--check') return checkFile(value, { complete: false });
  if (mode === '--complete') return checkFile(value, { complete: true });
  if (mode === '--skeleton') return skeleton(value);
  return usage();
}

function usage() {
  process.stderr.write('usage: check-plan.mjs --check <plan.md> | --complete <plan.md> | --skeleton <slug>\n');
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = run();
  } catch (error) {
    process.exitCode = fail(error instanceof Error ? error.message : String(error));
  }
}
