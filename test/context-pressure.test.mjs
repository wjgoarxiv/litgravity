import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, sandbox, workspace, runHook, basePayload, turn, injected } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

// M03 (weaker form) and M06: the typed auto-handoff threshold and the reread notice, both read only from the context
// figure agy sends the status line, which the status line leaves beside the route state.

const CONV = 'conv-test-0001';
const stop = (ws, env) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
const contextFile = (ws, env) => sessionPath(ws.dir, CONV, env).replace(/\.json$/u, '.context.json');
const settingFile = (ws, env) => join(dirname(sessionPath(ws.dir, CONV, env)), 'auto-handoff.json');

// One status-line refresh from agy with this used percent.
function statusLine(ws, env, pct) {
  const input = { conversation_id: CONV, workspace: { current_dir: ws.dir }, context_window: { used_percentage: pct, context_window_size: 1000000 } };
  const r = spawnSync(process.execPath, [join(PLUGIN, 'hud', 'statusline.mjs')], { input: JSON.stringify(input), env: { ...env, NO_COLOR: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

function setup() {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit explain the parser', 0);
  return { env, ws };
}

test('M03 must never: `lit-handoff auto on` without a percent asks for one and changes nothing', () => {
  const { env, ws } = setup();
  const text = injected(turn(ws, env, 'lit-handoff auto on', 10));
  assert.match(text, /tell me the percent, as `lit-handoff auto on <percent>`/u);
  assert.match(text, /Nothing was changed/u);
  assert.equal(existsSync(settingFile(ws, env)), false);
  assert.match(injected(turn(ws, env, 'lit-handoff auto on 150', 20)), /tell me the percent/u);
});

test('M03 on 60: the status line leaves agy\'s figure, the first turn end at 61% holds once, and 70% does not again', () => {
  const { env, ws } = setup();
  assert.match(injected(turn(ws, env, 'lit-handoff auto on 60', 10)), /on at 60%/u);
  statusLine(ws, env, 55);
  assert.equal(JSON.parse(readFileSync(contextFile(ws, env), 'utf8')).pct, 55, 'the status line left the figure');
  assert.notEqual(stop(ws, env).json?.reason?.includes('auto handoff'), true, 'below the threshold');
  statusLine(ws, env, 61);
  const held = stop(ws, env);
  assert.equal(held.json?.decision, 'continue');
  assert.match(held.json.reason, /context is at 61% \(the threshold is 60%\)\. Write the handoff now/u);
  assert.match(held.json.reason, /no way to compact/u);
  statusLine(ws, env, 70);
  assert.notEqual(stop(ws, env).json?.reason?.includes('auto handoff'), true, 'one crossing fires once');
});

test('M03 `compact` answers that agy cannot start a compaction; status and off say where it stands', () => {
  const { env, ws } = setup();
  assert.match(injected(turn(ws, env, 'lit-handoff auto on 60 compact', 10)), /agy gives a plugin no way to start a compaction/u);
  assert.match(injected(turn(ws, env, 'lit-handoff auto status', 20)), /on at 60%/u);
  assert.match(injected(turn(ws, env, 'lit-handoff auto off', 30)), /auto handoff is off/u);
  assert.match(injected(turn(ws, env, 'lit-handoff auto status', 40)), /auto handoff is off/u);
});

test('M03 the typed `lit-handoff auto on 40 compact` keeps compact in the saved setting, and status says so', () => {
  const { env, ws } = setup();
  turn(ws, env, 'lit-handoff auto on 40 compact', 10);
  const saved = JSON.parse(readFileSync(settingFile(ws, env), 'utf8'));
  assert.equal(saved.percent, 40);
  assert.equal(saved.compact, true);
  assert.match(injected(turn(ws, env, 'lit-handoff auto status', 20)), /on at 40% \(compact asked/u);
  turn(ws, env, 'lit-handoff auto on 40', 30);
  assert.equal(JSON.parse(readFileSync(settingFile(ws, env), 'utf8')).compact, false, 'without the word, compact is off again');
});

test('M06 a sharp fall of agy\'s figure between two prompts brings the reread notice once', () => {
  const { env, ws } = setup();
  statusLine(ws, env, 82);
  assert.doesNotMatch(injected(turn(ws, env, 'lit go on', 10)), /agy shortened this conversation/u);
  statusLine(ws, env, 31);
  const text = injected(turn(ws, env, 'lit go on', 20));
  assert.match(text, /agy shortened this conversation since the last prompt/u);
  assert.match(text, /HANDOFF\.md.*plans\/.*\.litgravity\/ledger\//u);
  assert.doesNotMatch(injected(turn(ws, env, 'lit go on', 30)), /agy shortened this conversation/u, 'once');
});

test('M06 must never: words about the context limit in a prompt raise no notice; a damaged figure fails quiet', () => {
  const { env, ws } = setup();
  assert.doesNotMatch(injected(turn(ws, env, 'lit we hit the context limit yesterday and it was compacted', 10)), /agy shortened this conversation/u);
  mkdirSync(dirname(contextFile(ws, env)), { recursive: true });
  writeFileSync(contextFile(ws, env), '{not json');
  const r = turn(ws, env, 'lit go on', 20);
  assert.equal(r.status, 0);
  assert.doesNotMatch(injected(r), /agy shortened this conversation/u);
});
