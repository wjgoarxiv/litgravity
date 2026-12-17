import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, injected } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

// S15: another conversation may watch a start-work run, not change it; it takes the run over only once the owner has
// been idle for 2 hours. Every case runs the real hooks.

const A = 'conv-test-0001';
const B = 'conv-test-0002';
const PLAN = '> Status: approved\n\n- [ ] 1. one\n- [ ] 2. two\n';

function setup() {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN);
  writeFileSync(join(ws.dir, 'a.txt'), 'a\n');
  turn(ws, env, 'lit start plans/p.md', 0);
  runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
  const other = { dir: ws.dir, transcript: join(ws.dir, 'other.jsonl') };
  return { env, ws, other };
}
const pre = (ws, env, name, args, conv = B) => runHook('pre-tool-use', basePayload(ws, { conversationId: conv, toolCall: { name, args }, stepIdx: 2 }), env);
const routeOf = (ws, env, conv) => { try { return JSON.parse(readFileSync(sessionPath(ws.dir, conv, env), 'utf8')).route ?? null; } catch { return null; } };
const runOf = (ws, env, conv) => { try { return JSON.parse(readFileSync(sessionPath(ws.dir, conv, env).replace(/\.json$/u, '.run.json'), 'utf8')); } catch { return null; } };

// Ages every file the owner wrote, as if its last activity was `ms` ago.
function age(ws, env, conv, ms) {
  const at = new Date(Date.now() - ms);
  const dir = dirname(sessionPath(ws.dir, conv, env));
  for (const name of readdirSync(dir).filter((n) => n.startsWith(`${conv}.`))) utimesSync(join(dir, name), at, at);
  const ledger = join(ws.dir, '.litgravity', 'ledger', `${conv}.jsonl`);
  if (existsSync(ledger)) utimesSync(ledger, at, at);
}

test('S15 1-2: while A\'s run is live, B\'s write and run steps are refused with the owner\'s last activity; B\'s reads pass', () => {
  const { env, ws } = setup();
  const write = pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'b.txt'), CodeContent: 'b' });
  assert.equal(write.json?.decision, 'deny');
  assert.match(write.json.reason, /belongs to another conversation \(last activity [^)]+ ago\)/u);
  assert.match(write.json.reason, /idle for 2 hours/u);
  assert.match(write.json.reason, /lit start plans\/p\.md/u);
  assert.equal(pre(ws, env, 'run_command', { CommandLine: 'touch b.txt', Cwd: ws.dir }).json?.decision, 'deny');
  assert.equal(pre(ws, env, 'view_file', { AbsolutePath: join(ws.dir, 'a.txt') }).json?.decision, 'allow');
  assert.equal(pre(ws, env, 'run_command', { CommandLine: 'cat a.txt', Cwd: ws.dir }).json?.decision, 'allow');
  assert.equal(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'b.txt'), CodeContent: 'b' }, A).json?.decision, 'allow', 'the owner itself is not limited');
});

test('S15 3 must never: B cannot take over or cancel a run whose owner was active 30 minutes ago', () => {
  const { env, ws, other } = setup();
  age(ws, env, A, 30 * 60_000);
  const start = injected(turn(other, env, 'lit start plans/p.md', 0, { conversationId: B }));
  assert.match(start, /cannot be taken over, because its conversation was active 30 min ago/u);
  assert.notEqual(routeOf(ws, env, B), 'start-work', 'B holds no run');
  assert.equal(routeOf(ws, env, A), 'start-work', 'A keeps its run');
  const cancel = injected(turn(other, env, 'lit cancel', 1, { conversationId: B }));
  assert.match(cancel, /belongs to another conversation/u);
  assert.notEqual(runOf(ws, env, A)?.completed, true, 'the cancel changed nothing');
});

test('S15 4-5: once A has been idle 2 h 5 min, B is not limited and typing the start route takes the run over', () => {
  const { env, ws, other } = setup();
  age(ws, env, A, 125 * 60_000);
  assert.equal(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'b.txt'), CodeContent: 'b' }).json?.decision, 'allow');
  turn(other, env, 'lit start plans/p.md', 0, { conversationId: B });
  assert.equal(routeOf(ws, env, B), 'start-work', 'B owns the run now');
  assert.equal(routeOf(ws, env, A), null, 'A no longer holds it');
  assert.equal(runOf(ws, env, A)?.takenOver?.by, B);
  const ledgerOf = (conv) => readFileSync(join(ws.dir, '.litgravity', 'ledger', `${conv}.jsonl`), 'utf8');
  assert.match(ledgerOf(A), /"decision":"run-takeover".*"to":"conv-test-0002"/u);
  assert.match(ledgerOf(B), /"decision":"run-takeover".*"from":"conv-test-0001"/u);
});
