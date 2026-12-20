import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { sandbox, workspace, runHook, basePayload, turn, injected, modelStep, PLUGIN } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { writeNextStep } from '../plugin/hooks/lib/rewind/next-step.mjs';
import { detectRoute } from '../plugin/hooks/lib/routes.mjs';

// 2026-12-20 family hotfix: route words inside names (9.200), the language word after recap (9.202),
// a finished start-work run left open (9.203).

test('9.200: a skill id typed with a file extension is a file name and picks no route', () => {
  for (const p of ['lit-loop.md', 'lit-loop.md is stale', 'litwork.mjs foo', 'lit-plan.md', 'lit-adhd.md', 'lit-recap.md', '/lit-plan.md x']) {
    assert.equal(detectRoute(p), null, p);
  }
  for (const p of ['lit-recap', 'lit-recap.', 'litrecap', 'lit-plan x', 'lit-recap. 보여줘']) assert.ok(detectRoute(p), p);
  assert.equal(detectRoute('lit-recap.')?.route, 'lit-adhd');
});

test('9.200: a trailing run word joined to a name by a dot is not a trailing route', () => {
  for (const p of ['edit config.lit', 'fix the bug.lit', 'rename a.lit-loop']) assert.equal(detectRoute(p), null, p);
  assert.equal(detectRoute('fix the parser bug lit')?.trailing, true);
  assert.equal(detectRoute('fix the parser bug LIT.')?.trailing, true);
});

test('9.200: route words inside paths and names keep the prompt on its own route', () => {
  const cont = detectRoute('lit continue /x/2026-12-19-recap-readme/RESUME.md');
  assert.equal(cont.resume, true);
  assert.equal(cont.recap, undefined);
  assert.match(cont.task, /2026-12-19-recap-readme\/RESUME\.md$/u);
  assert.equal(detectRoute('lit continue HANDOFF.md').resume, true);
  assert.equal(detectRoute('recap-oc2닫아줘'), null);
  assert.equal(detectRoute('lit recap-oc2닫아줘').route, 'lit-loop');
  const fix = detectRoute('lit fix docs/review-notes.md');
  assert.equal(fix.route, 'lit-loop');
  assert.equal(fix.reviewMode, undefined);
});

test('9.200: compound words and names keep the route they had at HEAD (lit-loop, no route word, no review mode)', () => {
  // Baseline taken from the released 1.1.8 router: the first word is read whole, so none of these ever picked a route.
  for (const p of [
    'lit code-review this PR', 'lit self-review my diff', 'lit re-plan this', 'lit 코드-리뷰 해줘',
    'lit plan/review this', 'lit 리뷰/수정해줘', 'lit 계획/리뷰 해줘', 'lit review/plan', 'lit fix/review',
    'lit review/fix this', 'lit review/tidy this', 'lit plan/design this', 'lit review/notes.md', 'lit plan/x.md',
    'lit docs/review', 'lit fix docs/review', 'lit fix src/plan/index.ts', 'lit src/plan/index.ts', 'lit recap-oc2', 'lit plan-b.md', 'lit my_review_notes', 'lit https://x.y/review',
  ]) {
    const hit = detectRoute(p);
    assert.equal(hit.route, 'lit-loop', p);
    assert.equal(hit.keyword, null, p);
    assert.equal(hit.reviewMode, undefined, p);
    assert.equal(hit.resume, false, p);
  }
});

test('9.202: a language word after recap picks the language and is never a session id', () => {
  for (const [p, lang] of [
    ['lit adhd recap en', 'en'], ['lit adhd recap english', 'en'], ['lit adhd recap --en', 'en'], ['lit adhd recap 영어로', 'en'],
    ['lit adhd recap ko', 'ko'], ['lit adhd recap korean', 'ko'], ['lit adhd recap --ko', 'ko'], ['lit adhd recap 한국어로', 'ko'],
    ['lit recap en', 'en'], ['lit-recap english', 'en'], ['lit recap ko', 'ko'],
  ]) {
    const hit = detectRoute(p);
    assert.equal(hit.recap, true, p);
    assert.equal(hit.lang, lang, p);
    assert.equal(hit.recapOf, undefined, p);
  }
  const id = detectRoute('lit adhd recap abc12345');
  assert.equal(id.recapOf, 'abc12345');
  assert.equal(id.lang, undefined);
  for (const p of ['lit adhd recap abc12345 en', 'lit adhd recap en abc12345']) {
    const both = detectRoute(p);
    assert.equal(both.recapOf, 'abc12345', p);
    assert.equal(both.lang, 'en', p);
  }
});

// ---- 9.203: a finished run left open --------------------------------------------------------------------------------

const A = 'conv-test-0001';
const B = 'conv-test-0002';
const OPEN = '> Status: approved\n\n- [ ] 1. one\n- [ ] 2. two\n';
const DONE = '> Status: approved\n\n- [x] 1. one\n- [x] 2. two\n';
const NEXT = '> Status: approved\n\n- [ ] 1. next\n';

function setup() {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'plans', 'p.md'), OPEN);
  writeFileSync(join(ws.dir, 'plans', 'q.md'), NEXT);
  turn(ws, env, 'lit start plans/p.md', 0);
  runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
  const other = { dir: ws.dir, transcript: join(ws.dir, 'other.jsonl') };
  return { env, ws, other };
}
const sessionFile = (ws, env, conv) => sessionPath(ws.dir, conv, env);
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const routeOf = (ws, env, conv) => readJson(sessionFile(ws, env, conv))?.route ?? null;
const runOf = (ws, env, conv) => readJson(sessionFile(ws, env, conv).replace(/\.json$/u, '.run.json'));
const pre = (ws, env, name, args, conv = B) => runHook('pre-tool-use', basePayload(ws, { conversationId: conv, toolCall: { name, args }, stepIdx: 2 }), env);

test('9.203: a run whose rows are all ticked gives way when another conversation starts the next plan', () => {
  const { env, ws, other } = setup();
  writeFileSync(join(ws.dir, 'plans', 'p.md'), DONE); // the host was killed before the closing Stop
  const start = injected(turn(other, env, 'lit start plans/q.md', 0, { conversationId: B }));
  assert.doesNotMatch(start, /cannot be taken over|belongs to another conversation/u);
  assert.match(start, /earlier run of `plans\/p\.md` had every row ticked, so it was recorded as finished; its Done when check was not run at that moment/u);
  assert.equal(routeOf(ws, env, B), 'start-work', 'B holds the new run');
  assert.equal(runOf(ws, env, A)?.completed, true, 'the finished run is recorded as finished');
  assert.ok(runOf(ws, env, A)?.finishedAt, 'with the time it was closed');
  assert.equal(routeOf(ws, env, A), null);
  assert.match(readFileSync(join(ws.dir, '.litgravity', 'ledger', `${A}.jsonl`), 'utf8'), /"decision":"run-finished"/u);
});

// Every file conversation A keeps for its run, as bytes.
function filesOf(ws, env, conv) {
  const base = sessionFile(ws, env, conv).replace(/\.json$/u, '');
  const out = {};
  for (const suffix of ['.json', '.run.json', '.stack.json', '.live.json']) {
    try { out[suffix] = readFileSync(`${base}${suffix}`, 'utf8'); } catch { out[suffix] = null; }
  }
  const ledger = join(ws.dir, '.litgravity', 'ledger', `${conv}.jsonl`);
  out.ledger = existsSync(ledger) ? readFileSync(ledger, 'utf8') : null;
  return out;
}

test('9.203: reading paths of B (a tool call, an ordinary prompt, a stale go) leave A\'s all-ticked run byte-identical', () => {
  const { env, ws, other } = setup();
  writeFileSync(join(ws.dir, 'plans', 'p.md'), DONE); // A finished, its closing Stop never ran
  const before = filesOf(ws, env, A);
  assert.equal(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'b.txt'), CodeContent: 'b' }).json?.decision, 'deny', 'the watch-only rule is unchanged');
  assert.equal(pre(ws, env, 'view_file', { AbsolutePath: join(ws.dir, 'a.txt') }).json?.decision, 'allow');
  turn(other, env, 'what is in plans/p.md?', 0, { conversationId: B });
  writeFileSync(join(ws.dir, 'plans', 'done.md'), DONE);
  writeNextStep(join(env.XDG_STATE_HOME, 'litgravity'), B, { kind: 'start-plan', target: { plan: 'plans/done.md' } });
  assert.match(injected(turn(other, env, 'go', 1, { conversationId: B })), /no longer holds/u);
  assert.deepEqual(filesOf(ws, env, A), before);
});

test('9.203: a run with an open row still refuses the other conversation\'s start', () => {
  const { env, ws, other } = setup();
  const start = injected(turn(other, env, 'lit start plans/q.md', 0, { conversationId: B }));
  assert.match(start, /cannot be taken over/u);
  assert.equal(runOf(ws, env, A)?.completed, false);
  assert.notEqual(routeOf(ws, env, B), 'start-work');
});

test('9.203: a finished run that still has a parked step awaiting the user still refuses', () => {
  const { env, ws, other } = setup();
  writeFileSync(join(ws.dir, 'plans', 'p.md'), DONE);
  const file = sessionFile(ws, env, A).replace(/\.json$/u, '.run.json');
  const run = readJson(file);
  run.parked = [{ id: 1, command: 'git push origin main', cwd: ws.dir, tier: 'X', outward: true, asked: 1 }];
  writeFileSync(file, JSON.stringify(run));
  const start = injected(turn(other, env, 'lit start plans/q.md', 0, { conversationId: B }));
  assert.match(start, /cannot be taken over/u);
  assert.equal(runOf(ws, env, A)?.completed, false);
});

test('9.203: the same conversation starts the next plan after a finished run it never closed', () => {
  const { env, ws } = setup();
  writeFileSync(join(ws.dir, 'plans', 'p.md'), DONE);
  const out = injected(turn(ws, env, 'lit start plans/q.md', 1));
  runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
  assert.doesNotMatch(out, /already active|cannot/u);
  assert.match(out, /earlier run of `plans\/p\.md` had every row ticked, so it was recorded as finished; its Done when check was not run at that moment/u);
  assert.equal(routeOf(ws, env, A), 'start-work');
  assert.equal(runOf(ws, env, A)?.plan, 'plans/q.md');
});

test('9.203: go starts the planned next step after a finished run this conversation never closed, and not while a row is open', () => {
  for (const [rows, starts] of [['- [x] 1. one\n', true], ['- [ ] 1. one\n', false]]) {
    const { env } = sandbox();
    const ws = workspace();
    mkdirSync(join(ws.dir, 'plans'), { recursive: true });
    writeFileSync(join(ws.dir, 'plans', 'p.md'), '> Status: approved\n\n- [ ] 1. one\n');
    writeFileSync(join(ws.dir, 'plans', 'q.md'), NEXT);
    turn(ws, env, 'lit start plans/p.md', 0);
    writeFileSync(join(ws.dir, 'plans', 'p.md'), `> Status: approved\n\n${rows}`);
    writeNextStep(join(env.XDG_STATE_HOME, 'litgravity'), A, { kind: 'start-plan', target: { plan: 'plans/q.md' } });
    const text = injected(turn(ws, env, 'go', 1));
    assert.equal(/LIT IGNITED/u.test(text), starts, text);
  }
});

// ---- 9.214: the loop goal question runs nothing before the yes ------------------------------------------------------

test('9.214: goal-propose --loop --check records the question and never runs the check', () => {
  const ws = workspace();
  mkdirSync(join(ws.dir, 'test'), { recursive: true });
  const marker = join(ws.dir, 'ran.txt');
  for (const [name, body] of [['red.test.mjs', 'assert.equal(1, 2)'], ['green.test.mjs', '']]) {
    writeFileSync(join(ws.dir, 'test', name), `import { writeFileSync } from 'node:fs'; import assert from 'node:assert'; writeFileSync(${JSON.stringify(marker)}, 'ran');\n${body}\n`);
  }
  const { NODE_TEST_CONTEXT, ...cleanEnv } = process.env;
  const go = (check) => spawnSync(process.execPath, [join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs'), '--loop', '--check', check, 'fix', 'the', 'parser'], { cwd: ws.dir, encoding: 'utf8', env: cleanEnv });
  for (const check of ['node test/red.test.mjs', 'node test/green.test.mjs']) {
    const out = go(check);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /^Set goal for this lit-loop: \/goal /u, check);
    assert.doesNotMatch(out.stdout, /already passes|did not finish|cannot run|failed|ran/u, check);
    assert.equal(existsSync(marker), false, `${check} was not run before the yes`);
    assert.ok(existsSync(join(ws.dir, '.litgravity', 'goal', 'consent.json')), 'the question is recorded');
    rmSync(join(ws.dir, '.litgravity'), { recursive: true, force: true });
  }
  // The allowlist, lint and no-clobber rules stay.
  assert.match(go('rm -rf build').stdout, /^Goal skipped: .*not an allowlisted test command/u);
  assert.match(go('node test/red.test.mjs works').stdout, /^Goal skipped: /u);
});

// ---- 9.207-9.209: card truth ---------------------------------------------------------------------------------------

import { scene } from './hud-states.mjs';
import { readFileSync as readText, utimesSync } from 'node:fs';
import { applyStackEvent, readStack, writeStack } from '../plugin/hooks/lib/workflow-stack.mjs';

const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
const allPassActive = (s) => s.file('.litgravity/goals/g1.json', JSON.stringify({ status: 'active', conversation_id: 'conv-states', criteria: [{ id: 'c1', status: 'pass' }, { id: 'c2', status: 'pass', text: 'x' }] }));

test('9.207: with every criterion passed and the goal not yet closed, the map stays at its last step and never goes back to PIN', () => {
  const s = scene('working', { glyphs: 'basic' });
  allPassActive(s);
  for (const width of [60, 120]) {
    const card = strip(s.draw(width));
    assert.doesNotMatch(card.split('\n')[0], /PIN/u, card);
    assert.match(card.split('\n')[0], /RECORD/u, card);
  }
  assert.match(strip(s.draw(120)), /PIN ✓ .*RED ✓ .*GREEN ✓ .*VERIFY ✓ .*REVIEW ✓/u);
  const row = strip(s.draw(160, { rows: 1 }));
  assert.doesNotMatch(row, /PIN ·|PIN +━/u, row);
  assert.match(row, /goal 2\/2/u, row);
});

function finishedRun({ ticked = true, extraThread = true } = {}) {
  const s = scene('ready', { glyphs: 'basic' });
  s.route('start-work', 725_000);
  s.file('plans/p.md', `# Plan\nStatus: approved\n\n- [x] 1. one\n- [${ticked ? 'x' : ' '}] 2. two\n`);
  s.tool('start-work', 'write_file');
  s.stack(...(extraThread ? ['lit-brainstorm', 'start-work'] : ['start-work']));
  let st = readStack(s.ws, 'conv-states', s.env);
  st = applyStackEvent(st, { type: 'move', done: true }).stack;
  writeStack(s.ws, 'conv-states', st, s.env);
  return s;
}

test('9.208: after a finished run the card, the one row and the thread row tell the same story, at any age', () => {
  for (const wait of [0, 600]) {
    const s = finishedRun();
    if (wait) { const t = new Date(Date.now() - wait * 1000); utimesSync(join(s.ws, 'plans', 'p.md'), t, t); }
    for (const out of [strip(s.draw(110)), strip(s.draw(160, { rows: 1 }))]) {
      assert.match(out, /interview ✓ .*plan ✓ .*work ✓ .*review ✓ .*done ✓/u, `${wait}: ${out}`);
      assert.doesNotMatch(out, /running|WORK ●|work ·/u, `${wait}: ${out}`);
    }
    assert.match(strip(s.draw(110)).split('\n')[0], /DONE/u);
  }
});

test('9.208: a finished run leaves no thread row saying running', () => {
  const s = scene('working', { glyphs: 'basic' });
  s.stack('lit-loop', 'lit-brainstorm');
  assert.match(strip(s.draw(110)), /lit-brainstorm .*running/u, 'before the finish the side thread runs');
  s.goal('done');
  let st = readStack(s.ws, 'conv-states', s.env);
  st = applyStackEvent(st, { type: 'move', done: true }).stack;
  writeStack(s.ws, 'conv-states', st, s.env);
  const card = strip(s.draw(110));
  assert.match(card, /lit-brainstorm .*done/u, card);
  assert.doesNotMatch(card, /running/u, card);
});

test('9.208: a run that ended with a row left is not shown as finished', () => {
  const s = finishedRun({ ticked: false, extraThread: false });
  const card = strip(s.draw(110));
  assert.doesNotMatch(card.split('\n')[0], /DONE/u, card);
});

test('9.209: one file edit is one tool record, and one tool is what the card names', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit fix it', 0);
  const ledger = join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl');
  const count = () => readText(ledger, 'utf8').trim().split('\n').filter((l) => JSON.parse(l).kind === 'tool').length;
  const before = existsSync(ledger) ? count() : 0;
  runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'write_to_file', args: { TargetFile: join(ws.dir, 'a.mjs'), CodeContent: 'x' } }, stepIdx: 2 }), env);
  assert.equal(count() - before, 1, 'one edit, one record');
});

// ---- 9.213: doctor never advises a version older than the one installed ----------------------------------------------

test('9.213: doctor drops the recorded-update line when that version is not newer than this package, and keeps a newer one', async () => {
  const { collect } = await import('./helpers.mjs');
  const { doctor } = await import('../lib/doctor.mjs');
  const { receiptPath } = await import('../plugin/hooks/lib/auto-update.mjs');
  const { pluginVersion } = await import('../plugin/hooks/lib/common.mjs');
  const here = pluginVersion();
  for (const [recorded, shown] of [['0.1.2', false], [here, false], ['99.0.0', true]]) {
    const { env } = sandbox();
    mkdirSync(join(env.XDG_DATA_HOME, 'litgravity'), { recursive: true });
    writeFileSync(receiptPath(env), JSON.stringify({ status: 'available', version: recorded, why: 'a newer release is recorded', fix: 'npx @litfamily/litgravity@latest install' }));
    const out = collect();
    await doctor({ env, print: out.print, flags: { offline: true } });
    assert.equal(/automatic update/u.test(out.text()), shown, `${recorded}: ${out.text()}`);
  }
});

// ---- after review ---------------------------------------------------------------------------------------------------

import { writeLanes } from '../plugin/hooks/lib/lanes.mjs';
import { renderStatus } from '../plugin/hud/render.mjs';

// X1: a run whose own finish check just failed, or whose lanes still work, is live whoever starts the next plan.
test('X1: a run whose Done-when check is on record as failed is not closed by another conversation\'s start', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'check.mjs'), 'process.exit(1);\n');
  const withCheck = (rows) => `> Status: approved\n\n${rows}\n## Done when\n- check: \`node check.mjs\`\n`;
  writeFileSync(join(ws.dir, 'plans', 'p.md'), withCheck('- [ ] 1. one\n'));
  writeFileSync(join(ws.dir, 'plans', 'q.md'), NEXT);
  turn(ws, env, 'lit start plans/p.md', 0);
  writeFileSync(join(ws.dir, 'plans', 'p.md'), withCheck('- [x] 1. one\n')); // A ticks its last row, then its Stop runs the check
  const stop = runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
  assert.match(stop.json?.reason ?? '', /exited 1/u, 'A\'s own hook said the check fails');
  const other = { dir: ws.dir, transcript: join(ws.dir, 'other.jsonl') };
  const start = injected(turn(other, env, 'lit start plans/q.md', 0, { conversationId: B }));
  assert.match(start, /cannot be taken over/u);
  assert.equal(runOf(ws, env, A)?.completed, false);
  assert.equal(routeOf(ws, env, A), 'start-work');
  assert.doesNotMatch(start, /recorded as finished/u);
});

test('X1: a run with a lane still at work is not closed by another conversation\'s start', () => {
  const { env, ws, other } = setup();
  writeFileSync(join(ws.dir, 'plans', 'p.md'), DONE);
  writeLanes(ws.dir, A, [{ name: 'lit-executor', status: 'active', steps: 1, at: new Date().toISOString() }], env);
  assert.match(injected(turn(other, env, 'lit start plans/q.md', 0, { conversationId: B })), /cannot be taken over/u);
  assert.equal(runOf(ws, env, A)?.completed, false);
});

test('X1: a start that names a plan that does not exist closes nothing', () => {
  const { env, ws, other } = setup();
  writeFileSync(join(ws.dir, 'plans', 'p.md'), DONE);
  const before = filesOf(ws, env, A);
  turn(other, env, 'lit start plans/nosuch.md', 0, { conversationId: B });
  assert.equal(runOf(ws, env, A)?.completed, false);
  assert.deepEqual(filesOf(ws, env, A), before);
});

// V1: a second task typed with `lit` on the same route is live, whatever the first one left behind.
test('V1: after a finished goal, a second `lit` task in the same conversation is not shown as DONE', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit fix the parser', 0);
  mkdirSync(join(ws.dir, '.litgravity', 'goals'), { recursive: true });
  writeFileSync(join(ws.dir, '.litgravity', 'goals', 'g1.json'), JSON.stringify({ status: 'done', conversation_id: A, criteria: [{ id: 'c1', status: 'pass' }] }));
  runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
  const wait = Date.now() + 15; while (Date.now() < wait) { /* the goal record is older than the next prompt */ }
  turn(ws, env, 'lit fix the lexer now', 1);
  runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'run_command', args: { CommandLine: 'node --version' } }, stepIdx: 3 }), env);
  const draw = (rows, width) => strip(renderStatus({ cwd: ws.dir, conversation_id: A, agent_state: 'working', model: { display_name: 'Gemini 3.8 Flash (Medium)' }, context_window: { used_percentage: 42, context_window_size: 1048576 } },
    { env: { ...env, COLORTERM: 'truecolor' }, now: Date.now() + 60_000, width, rows }));
  const card = draw(40, 110);
  assert.doesNotMatch(card, /DONE/u, card);
  assert.match(card.split('\n')[0], /PIN/u, card);
  assert.doesNotMatch(draw(1, 160), /DONE|PIN ✓/u);
});

// V2: a passing mention after recap stays Korean.
test('V2: a language word counts only when nothing but language words and at most one id follows recap', () => {
  for (const p of ['lit recap english homework session', 'lit adhd recap the en dash work', 'lit adhd recap english homework', 'lit adhd recap 3fa9c1d2 en please']) {
    assert.equal(detectRoute(p).lang, undefined, p);
  }
  assert.equal(detectRoute('lit adhd recap 3fa9c1d2 en').lang, 'en');
  assert.equal(detectRoute('lit adhd recap 3fa9c1d2 en').recapOf, '3fa9c1d2');
  assert.equal(detectRoute('lit adhd recap en 3fa9c1d2').lang, 'en');
  assert.equal(detectRoute('lit adhd recap en english').lang, 'en');
});

// V3: `lit` joined to an extension is a file name.
test('V3: `lit.md`, `lit.json` and `lit.config.mjs` are file names and activate nothing', () => {
  for (const p of ['lit.md fix', 'lit.json', 'lit.config.mjs is broken', 'LIT.md fix', 'lit.md.', 'lit-loop.md.']) assert.equal(detectRoute(p), null, p);
  for (const p of ['lit. fix this', 'lit.', 'lit: fix', 'lit.고쳐줘', 'lit... fix this']) assert.ok(detectRoute(p), p);
});

// Dot rule: only an ASCII letter, digit, `_` or `-` after a dot joins a name.
test('dot rule: Korean text and more dots right after a dot keep their HEAD route', () => {
  for (const p of ['lit review.고쳐줘', 'lit plan.그리고 고쳐줘', 'lit.고쳐줘', 'lit... fix this', 'lit-loop... fix this', 'lit-recap...']) {
    const hit = detectRoute(p);
    assert.ok(hit, p);
    assert.equal(hit.route, detectRoute(p.replace(/\./gu, '. ').replace(/\.\s\./gu, '..'))?.route ?? hit.route);
  }
  assert.equal(detectRoute('lit review.고쳐줘').route, 'review-work');
  assert.equal(detectRoute('lit plan.그리고 고쳐줘').route, 'lit-plan');
  assert.equal(detectRoute('lit-recap...').route, 'lit-adhd');
});

// A, compounds in full: each form below routed at HEAD as listed and still does (compared against a HEAD copy of the router).
test('A: hyphen compounds, route words before ( or :, Hangul after a file name, and marked forms keep their HEAD route', () => {
  const route = (p) => detectRoute(p)?.route ?? null;
  for (const p of ['lit review-and-fix', 'lit plan-only', 'lit plan-b', 'lit q3-plan', 'lit post-merge-review', 'lit recap-oc2', 'lit recap-b', 'lit review(src/a.ts)',
    'lit src/a.ts리뷰해줘', 'lit API/DB계획 세워줘', 'lit 리캡.md', 'lit plan_x', 'lit review.md', 'lit foo.lit']) assert.equal(route(p), 'lit-loop', p);
  for (const p of ['lit review:src/a.ts', 'lit: review this', 'LIT review this']) assert.equal(route(p), 'review-work', p);
  for (const p of ['lit, plan this', 'lit: plan this']) assert.equal(route(p), 'lit-plan', p);
  assert.equal(route('lit recap'), 'lit-adhd');
  for (const p of ['/lit review', '$lit review this']) assert.equal(route(p), null, p);
  // A trailing `lit` after a dotted name is no longer read as a word of its own.
  for (const p of ['foo.lit', 'see x.lit']) assert.equal(route(p), null, p);
  assert.equal(route('fix it lit'), 'lit-loop');
});

// ---- review 3 --------------------------------------------------------------------------------------------------------

// V4: a run that really ended reads done on every surface, whatever other plan in the folder is still open.
test('V4: a finished run reads done at 5 s and at 10 min when another plan is open, with and without a `lit continue` before the end', () => {
  for (const cont of [false, true]) {
    const { env } = sandbox();
    const ws = workspace();
    mkdirSync(join(ws.dir, 'plans'), { recursive: true });
    writeFileSync(join(ws.dir, 'plans', 'p.md'), OPEN);
    writeFileSync(join(ws.dir, 'plans', 'o.md'), NEXT);
    turn(ws, env, 'lit start plans/p.md', 0);
    if (cont) turn(ws, env, 'lit continue', 1);
    const wait = Date.now() + 15; while (Date.now() < wait) { /* the tick is newer than the prompt */ }
    writeFileSync(join(ws.dir, 'plans', 'p.md'), DONE);
    runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
    for (const age of [5_000, 600_000]) {
      const draw = (rows, width) => strip(renderStatus({ cwd: ws.dir, conversation_id: A, agent_state: 'ready', model: { display_name: 'Gemini 3.8 Flash (Medium)' }, context_window: { used_percentage: 42, context_window_size: 1048576 } },
        { env: { ...env, COLORTERM: 'truecolor' }, now: Date.now() + age, width, rows }));
      for (const out of [draw(40, 110), draw(1, 160)]) {
        assert.doesNotMatch(out, /WORK ●|PIN ●|work ·|running/u, `continue=${cont} age=${age}: ${out}`);
        assert.match(out, /DONE|done ✓|PIN ✓/u, `continue=${cont} age=${age}: ${out}`);
      }
    }
  }
});

// V5: a start that names a plan that does not exist is refused in the conversation that holds a run, as in a new one.
test('V5: `lit start plans/no.md` in the same conversation leaves the run and its plan as they were', () => {
  const { env, ws } = setup();
  const before = filesOf(ws, env, A);
  turn(ws, env, 'lit start plans/no.md', 1);
  assert.equal(routeOf(ws, env, A), 'start-work');
  assert.equal(readJson(sessionFile(ws, env, A))?.planPath, 'plans/p.md');
  assert.equal(runOf(ws, env, A)?.plan, 'plans/p.md');
  assert.deepEqual({ ...filesOf(ws, env, A), ledger: null, '.json': null, '.stack.json': null, '.live.json': null }, { ...before, ledger: null, '.json': null, '.stack.json': null, '.live.json': null });
});

// ---- review 3, re-check: V6, V7, V8 ----------------------------------------------------------------------------------

const stopOf = (ws, env) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env).json ?? {};

// V6: after a refused start nothing stays armed that orders work.
test('V6: a refused start leaves the plan gate and a carried skill plan silent, and every other state as it was', () => {
  for (const arm of ['plan', 'plan-ended', 'skill-plan', 'loop', 'none']) {
    const { env } = sandbox();
    const ws = { ...workspace(), transcript: join(mkdtempSync(join(tmpdir(), 'litgravity-tr-')), 'transcript.jsonl') }; // outside the project, so the boundary check has nothing to report
    mkdirSync(join(ws.dir, 'plans'), { recursive: true });
    let step = 0;
    if (arm.startsWith('plan') || arm === 'skill-plan') turn(ws, env, 'lit plan a parser', step++);
    if (arm === 'plan-ended') stopOf(ws, env);
    if (arm === 'loop') turn(ws, env, 'lit fix the parser', step++);
    if (arm === 'skill-plan') {
      const file = sessionFile(ws, env, A);
      writeFileSync(file, JSON.stringify({ ...readJson(file), skillPlan: { ids: ['lit-humanizer'], turn: 0, waitedTurn: 0, read: [], skipped: [] } }));
    }
    const before = filesOf(ws, env, A);
    const answer = injected(turn(ws, env, 'lit start plans/no.md', step));
    assert.match(answer, /`plans\/no\.md` was not found, so nothing was started/u, arm);
    const after = filesOf(ws, env, A);
    // The route state keeps every field but the two that say "this turn is already held".
    const strip2 = (json) => { const o = JSON.parse(json ?? 'null'); if (o) { delete o.stopHeldFor; delete o.skillPlan; } return JSON.stringify(o); };
    assert.equal(strip2(after['.json']), strip2(before['.json']), `${arm}: route state`);
    for (const key of ['.run.json', '.stack.json', '.live.json', 'ledger']) assert.equal(after[key], before[key], `${arm}: ${key}`);
    const next = join(env.XDG_STATE_HOME, 'litgravity');
    assert.equal(existsSync(join(next, 'next')) ? readdirSyncSafe(join(next, 'next')).length : 0, 0, `${arm}: nothing armed for go`);
    const stop = stopOf(ws, env);
    assert.ok(!stop.reason && stop.decision !== 'block', `${arm}: Stop is silent, got ${JSON.stringify(stop).slice(0, 200)}`);
  }
});
function readdirSyncSafe(dir) { try { return readdirSync(dir); } catch { return []; } }

// V7: only the start's own argument (its first word) can name the missing plan.
test('V7: a task that only mentions a plan path starts as before; a first word naming a missing plan is refused', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'plans', 'a.md'), NEXT);
  let i = 0;
  for (const p of ['lit start fixing the parser and save notes to plans/notes.md', 'lit start like plans/old.md but use plans/a.md', 'lit start pkg/plans/n.md']) {
    assert.doesNotMatch(injected(turn(ws, env, p, i++)), /was not found/u, p);
  }
  for (const p of ['lit start plans/no.md', 'lit start plans/no.md and then more words']) assert.match(injected(turn(ws, env, p, i++)), /`plans\/no\.md` was not found/u, p);
  assert.doesNotMatch(injected(turn(ws, env, 'lit start plans/a.md', i++)), /was not found/u);
});

// V8: a plan with a Korean name is read like any other.
test('V8: a finished run on `plans/한글.md` reads done at 10 min while another plan is open', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'plans', '한글.md'), OPEN);
  writeFileSync(join(ws.dir, 'plans', 'o.md'), NEXT);
  turn(ws, env, 'lit start plans/한글.md', 0);
  const wait = Date.now() + 15; while (Date.now() < wait) { /* the tick is newer than the prompt */ }
  writeFileSync(join(ws.dir, 'plans', '한글.md'), DONE);
  // The autopilot only drives ASCII plan names, so no Stop closes this run; mark its frame done the way a close does.
  writeStack(ws.dir, A, applyStackEvent(readStack(ws.dir, A, env), { type: 'move', done: true }).stack, env);
  const draw = (rows, width) => strip(renderStatus({ cwd: ws.dir, conversation_id: A, agent_state: 'ready', model: { display_name: 'Gemini 3.8 Flash (Medium)' }, context_window: { used_percentage: 42, context_window_size: 1048576 } },
    { env: { ...env, COLORTERM: 'truecolor' }, now: Date.now() + 600_000, width, rows }));
  for (const out of [draw(40, 110), draw(1, 160)]) {
    assert.doesNotMatch(out, /WORK ●|PIN ●|work ·|running/u, out);
    assert.match(out, /DONE|done ✓|PIN ✓/u, out);
  }
});

// ---- review 3, round 3: V9, V10 --------------------------------------------------------------------------------------

// V9: the refusal keeps the skill plan the user still wants; only the refused turn is not held by it.
test('V9: a skill plan carried over a question survives a refused start and holds the answer turn', () => {
  const { env } = sandbox();
  const ws = { ...workspace(), transcript: join(mkdtempSync(join(tmpdir(), 'litgravity-tr-')), 'transcript.jsonl') };
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  turn(ws, env, 'lit +lit-humanizer write the README', 0);
  appendFileSync(ws.transcript, `${modelStep(1, 'Which tone should the README have, formal or friendly?')}\n`);
  assert.ok(!stopOf(ws, env).reason, 'the question turn waits for the user');
  assert.match(injected(turn(ws, env, 'lit start plans/no.md', 2)), /was not found/u);
  assert.ok(!stopOf(ws, env).reason, 'the refused turn is not held by the plan');
  turn(ws, env, 'friendly', 3);
  const answer = stopOf(ws, env);
  assert.match(answer.reason ?? '', /skill plan: lit-humanizer/u, 'the answer turn is still held');
});

// V10: a long run of closing punctuation after `recap` is cheap.
test('V10: a recap prompt ending in 100,000 dots, bangs or question marks is routed in well under a second', () => {
  for (const mark of ['.', '!', '?']) {
    const prompt = `lit adhd recap ${mark.repeat(100_000)}z`;
    const started = process.hrtime.bigint();
    const hit = detectRoute(prompt);
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.equal(hit?.route, 'lit-adhd');
    assert.ok(ms < 500, `${mark}: ${ms} ms`);
  }
  assert.equal(detectRoute('lit adhd recap english...').lang, 'en');
  assert.equal(detectRoute('lit adhd recap 3fa9c1d2 en!?').lang, 'en');
});
