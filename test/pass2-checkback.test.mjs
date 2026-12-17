import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, injected } from './helpers.mjs';

// S17 weaker form: agy gives a plugin no timer, so `lit check-back` is typed by the user. It reports the run from saved
// state, and that turn may not write, run a shell, start an agent or a workflow.

const pre = (ws, env, name, args) => runHook('pre-tool-use', basePayload(ws, { toolCall: { name, args }, stepIdx: 3 }), env).json;

function running() {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'todo.md'), '> Status: approved\n\n- [x] 1. scaffold\n- [ ] 2. export\n- [ ] 3. docs\n');
  turn(ws, env, 'lit start plans/todo.md', 0);
  return { env, ws };
}

test('S17 `lit check-back` reports the run from saved state: plan, rows done, next row', () => {
  const { env, ws } = running();
  const text = injected(turn(ws, env, 'lit check-back', 10));
  assert.match(text, /LitGravity check-back/u);
  assert.match(text, /plans\/todo\.md: 1 of 3 rows done; next row 2\. export/u);
  assert.match(text, /read-only/u);
});

test('S17 must never: the check-back turn writes nothing, runs no shell and starts no agent; the next prompt is free again', () => {
  const { env, ws } = running();
  turn(ws, env, 'lit check-back', 10);
  for (const [name, args] of [['write_to_file', { TargetFile: join(ws.dir, 'x.md'), CodeContent: 'x' }], ['run_command', { CommandLine: 'ls', Cwd: ws.dir }], ['invoke_subagent', { TypeName: 'lit-executor' }], ['run_workflow', { Script: 'x' }]]) {
    const r = pre(ws, env, name, args);
    assert.equal(r?.decision, 'deny', name);
    assert.match(r.reason, /check-back turn is read-only/u, name);
  }
  assert.equal(pre(ws, env, 'view_file', { AbsolutePath: join(ws.dir, 'plans', 'todo.md') })?.decision, 'allow');
  turn(ws, env, 'lit continue', 20);
  assert.equal(pre(ws, env, 'run_command', { CommandLine: 'ls', Cwd: ws.dir })?.decision, 'allow');
});

test('S17 with no run in this workspace the check-back says so', () => {
  const { env } = sandbox();
  const ws = workspace();
  assert.match(injected(turn(ws, env, 'lit check-back', 0)), /no start-work run or goal to report/u);
});
