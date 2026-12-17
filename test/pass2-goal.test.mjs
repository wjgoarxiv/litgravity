import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, runHook, basePayload, turn, PLUGIN } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { GOAL_LOOP_HOLDS } from '../plugin/hooks/lib/continuation.mjs';
import { checkGoal } from '../plugin/skills/litgoal/scripts/check-goal.mjs';

// X08 litgoal autoloop caps, X09 unknown register, X10 hashed evidence inputs, X11 native-worker dry run.

const CONV = 'conv-test-0001';
const SCRIPT = join(PLUGIN, 'skills', 'litgoal', 'scripts', 'goal-record.mjs');
const cli = (cwd, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });
const stop = (ws, env) => runHook('stop', basePayload(ws, { terminationReason: 'NO_TOOL_CALL' }), env);
const held = (r) => r.json?.decision === 'continue';

function goalSession(prompt = 'lit goal ship the export') {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, prompt, 0);
  mkdirSync(join(ws.dir, '.litgravity', 'goals'), { recursive: true });
  const file = join(ws.dir, '.litgravity', 'goals', 'export.json');
  const rec = { slug: 'export', objective: 'ship', status: 'active', conversation_id: CONV, updated: 'u0', criteria: [{ id: 'c1', text: 'csv export exits 0', status: 'open' }] };
  writeFileSync(file, JSON.stringify(rec));
  return { env, ws, file, rec };
}

test('X08 the litgoal autoloop holds a prompt again while the record moves, and stops at its hold cap', () => {
  const { env, ws, file, rec } = goalSession();
  for (let i = 0; i < GOAL_LOOP_HOLDS; i += 1) {
    writeFileSync(file, JSON.stringify({ ...rec, updated: `u${i}` }));
    assert.ok(held(stop(ws, env)), `hold ${i + 1}`);
  }
  writeFileSync(file, JSON.stringify({ ...rec, updated: 'later' }));
  assert.equal(held(stop(ws, env)), false, 'the cap ends the loop');
});

test('X08 must never: past 30 minutes, with a pause word, or with a counter that cannot be written, nothing is held', () => {
  const late = goalSession();
  const state = sessionPath(late.ws.dir, CONV, late.env);
  assert.ok(held(stop(late.ws, late.env)));
  const s = JSON.parse(readFileSync(state, 'utf8'));
  writeFileSync(state, JSON.stringify({ ...s, goalFirstHoldAt: Date.now() - 31 * 60 * 1000 }));
  writeFileSync(late.file, JSON.stringify({ ...late.rec, updated: 'moved' }));
  assert.equal(held(stop(late.ws, late.env)), false);

  const paused = goalSession('lit goal ship the export, pause for now');
  assert.equal(held(stop(paused.ws, paused.env)), false);

  const locked = goalSession();
  const dir = join(state, '..').replace(late.ws.dir, locked.ws.dir);
  const lockedDir = join(sessionPath(locked.ws.dir, CONV, locked.env), '..');
  chmodSync(lockedDir, 0o555);
  try {
    assert.equal(held(stop(locked.ws, locked.env)), false, dir);
  } finally {
    chmodSync(lockedDir, 0o755);
  }
});

test('X09 an open critical unknown blocks completion; resolving it lifts the block; a minor one does not block', () => {
  const ws = workspace();
  const file = join(ws.dir, 'g.json');
  writeFileSync(file, JSON.stringify({ slug: 'g', objective: 'o', status: 'active', criteria: [{ id: 'c1', text: 't', status: 'open' }] }));
  assert.equal(cli(ws.dir, 'unknown', 'add', file, '--text', 'which CSV dialect?', '--critical').status, 0);
  assert.equal(cli(ws.dir, 'unknown', 'add', file, '--text', 'nice header colour?').status, 0);
  const rec = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(rec.unknowns.map((u) => [u.id, u.critical, u.resolved]), [['u1', true, false], ['u2', false, false]]);
  const before = checkGoal(rec, ws.dir);
  assert.ok(before.problems.some((p) => /open critical unknown u1: which CSV dialect\?/u.test(p)));
  assert.equal(before.canClose, false);
  assert.equal(cli(ws.dir, 'unknown', 'resolve', file, 'u1', '--answer', 'RFC 4180').status, 0);
  const after = checkGoal(JSON.parse(readFileSync(file, 'utf8')), ws.dir);
  assert.ok(!after.problems.some((p) => /unknown/u.test(p)));
  assert.equal(cli(ws.dir, 'unknown', 'resolve', file, 'u9', '--answer', 'x').status, 2, 'an unknown id is a usage error');
});

test('X10 evidence --inputs pins SHA-256 hashes; a changed input reopens the criterion as stale', () => {
  const ws = workspace();
  const file = join(ws.dir, 'g.json');
  for (const name of ['c1-a1-green.log', 'c1-a1-surface.log', 'c1-a1-cleanup.log']) writeFileSync(join(ws.dir, name), 'ok\n');
  writeFileSync(join(ws.dir, 'data.csv'), 'a,b\n');
  writeFileSync(file, JSON.stringify({ slug: 'g', objective: 'o', status: 'active', criteria: [{ id: 'c1', text: 't', status: 'pass', attempt: 1, evidence: ['c1-a1-surface.log', 'c1-a1-cleanup.log'] }] }));
  const add = cli(ws.dir, 'evidence', file, 'c1', 'c1-a1-green.log', '--inputs', 'data.csv');
  assert.equal(add.status, 0, add.stderr);
  const rec = JSON.parse(readFileSync(file, 'utf8'));
  assert.match(rec.criteria[0].inputs['data.csv'], /^sha256:[0-9a-f]{64}$/u);
  assert.equal(checkGoal(rec, ws.dir).canClose, true);
  writeFileSync(join(ws.dir, 'data.csv'), 'a,b,c\n');
  const stale = checkGoal(rec, ws.dir);
  assert.equal(stale.canClose, false);
  assert.ok(stale.demotions[0].gaps.some((g) => /stale: data\.csv changed/u.test(g)));
  assert.equal(cli(ws.dir, 'check', file).status, 1);
  const reopened = JSON.parse(readFileSync(file, 'utf8')).criteria[0];
  assert.deepEqual([reopened.status, reopened.stale, reopened.attempt], ['open', true, 2]);
  assert.equal(cli(ws.dir, 'evidence', file, 'c1', 'c1-a1-green.log', '--inputs', '../outside.txt').status, 2, 'an input outside the root is refused');
});

test('X11 native-worker is a dry run by default and refuses secrets, slash commands, several lines and a nameless bg', () => {
  const ws = workspace();
  const dry = cli(ws.dir, 'native-worker', 'npm test exits 0 and the export writes out.csv');
  assert.equal(dry.status, 0);
  assert.match(dry.stdout, /dry run/u);
  assert.match(dry.stdout, /\/goal npm test exits 0 and the export writes out\.csv/u);
  for (const bad of ['npm test with token=ghp_abcdefghijklmnopqrstu', '/clear then npm test', 'npm test\nrm -rf x']) {
    const r = cli(ws.dir, 'native-worker', bad);
    assert.equal(r.status, 64, bad);
    assert.equal(r.stdout, '', 'nothing is printed to paste');
  }
  assert.equal(cli(ws.dir, 'native-worker', 'npm test exits 0', '--bg').status, 64);
  assert.match(cli(ws.dir, 'native-worker', 'npm test exits 0', '--bg', '--name', 'exp').stdout, /name: exp/u);
  const run = cli(ws.dir, 'native-worker', 'npm test exits 0', '--run');
  assert.equal(run.status, 3, 'agy has no probed way to start a goal from a script, so --run starts nothing');
  assert.match(run.stdout, /Paste this line/u);
});
