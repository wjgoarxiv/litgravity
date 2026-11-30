import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, realpathSync, utimesSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { renderStatus, visibleWidth } from '../plugin/hud/render.mjs';
import { livePath } from '../plugin/hooks/lib/liveness.mjs';
import { applyStackEvent, emptyStack, writeStack } from '../plugin/hooks/lib/workflow-stack.mjs';
import { laneFilePath, openLane, readLanes, recordLane, writeLanes } from '../plugin/hooks/lib/lanes.mjs';
import { sandbox, runHook, ONE_ROW } from './helpers.mjs';

const now = () => new Date('2026-10-26T12:00:00Z');

function setupRoute(env, cwd, convId, route) {
  const stateHome = env.XDG_STATE_HOME || join(env.HOME, '.local', 'state');
  let real;
  try { real = realpathSync(cwd); } catch { real = resolve(cwd); }
  const ws = createHash('sha256').update(real).digest('hex').slice(0, 16);
  const dir = join(stateHome, 'litgravity', 'sessions', ws);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${convId}.json`), JSON.stringify({ route, activatedAt: now().getTime(), lastKind: 'ignite' }));
  return dir;
}

function render(env, cwd, convId, width = 120) {
  return renderStatus({ conversation_id: convId, workspace: cwd }, { env, now: now().getTime(), width, ...ONE_ROW });
}

function plain(line) {
  return line.replace(/\u001b\[[0-9;]*m/g, '');
}

test('1 thread: single frame keeps the old layout unchanged (no thread segment)', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud1-'));
  const convId = 'conv-hud-001';
  setupRoute(env, cwd, convId, 'lit-loop');
  const { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  writeStack(cwd, convId, stack, env);
  const line = render(env, cwd, convId);
  assert.ok(!line.includes('+1 paused'), 'single frame must not show paused');
  assert.ok(!line.includes('+1 lane'), 'single frame must not show lanes');
});

test('paused parent: shows +1 paused, no ? glyph for the top frame without a recorded count', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud2-'));
  const convId = 'conv-hud-002';
  setupRoute(env, cwd, convId, 'lit-brainstorm');
  let { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  ({ stack } = applyStackEvent(stack, { type: 'start', skill: 'lit-brainstorm' }, now()));
  writeStack(cwd, convId, stack, env);
  const line = plain(render(env, cwd, convId));
  assert.ok(line.includes('+1 paused'), 'should show +1 paused for the paused spine');
  assert.ok(!line.includes('k/?'), 'must not show k/?');
  assert.ok(!line.includes('?/?'), 'must not show ?/?');
});

test('3 lanes: shows +3 lanes when three active subagent lanes exist', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud3-'));
  const convId = 'conv-hud-003';
  setupRoute(env, cwd, convId, 'lit-loop');
  const { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  writeStack(cwd, convId, stack, env);
  const lanes = [
    { name: 'agent-1', status: 'active', steps: 2, at: now().toISOString() },
    { name: 'agent-2', status: 'active', steps: 1, at: now().toISOString() },
    { name: 'agent-3', status: 'active', steps: 0, at: now().toISOString() },
  ];
  writeLanes(cwd, convId, lanes, env);
  const line = plain(render(env, cwd, convId));
  assert.ok(line.includes('+3 lanes'), 'should show +3 lanes');
});

test('overflow +N: lanes preferred over paused count when both exist', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud4-'));
  const convId = 'conv-hud-004';
  setupRoute(env, cwd, convId, 'lit-brainstorm');
  let { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  ({ stack } = applyStackEvent(stack, { type: 'start', skill: 'lit-brainstorm' }, now()));
  writeStack(cwd, convId, stack, env);
  const lanes = [
    { name: 'agent-1', status: 'active', steps: 0, at: now().toISOString() },
    { name: 'agent-2', status: 'active', steps: 0, at: now().toISOString() },
  ];
  writeLanes(cwd, convId, lanes, env);
  const line = plain(render(env, cwd, convId));
  assert.ok(line.includes('+2 lanes'), 'lanes should take precedence');
  assert.ok(!line.includes('paused'), 'paused should not show when lanes are active');
});

test('stale sessions dropped: lanes older than 1 hour are not counted', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud5-'));
  const convId = 'conv-hud-005';
  setupRoute(env, cwd, convId, 'lit-loop');
  const { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  writeStack(cwd, convId, stack, env);
  const staleAt = new Date(now().getTime() - 2 * 60 * 60 * 1000).toISOString();
  const lanes = [
    { name: 'stale-agent', status: 'active', steps: 5, at: staleAt },
  ];
  writeLanes(cwd, convId, lanes, env);
  const line = plain(render(env, cwd, convId));
  assert.ok(!line.includes('lane'), 'stale lanes must be dropped');
});

test('repaint stable: same input produces the same bytes', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud6-'));
  const convId = 'conv-hud-006';
  setupRoute(env, cwd, convId, 'lit-brainstorm');
  let { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  ({ stack } = applyStackEvent(stack, { type: 'move', stage: 'RED', n: 2, total: 5 }, now()));
  ({ stack } = applyStackEvent(stack, { type: 'start', skill: 'lit-brainstorm' }, now()));
  writeStack(cwd, convId, stack, env);
  const a = render(env, cwd, convId, 100);
  const b = render(env, cwd, convId, 100);
  assert.equal(a, b, 'repaint must be stable (same input -> same bytes)');
});

test('rendered line fits within the requested width at all widths', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud7-'));
  const convId = 'conv-hud-007';
  setupRoute(env, cwd, convId, 'lit-loop');
  let { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  ({ stack } = applyStackEvent(stack, { type: 'move', stage: 'RED', n: 2, total: 5 }, now()));
  ({ stack } = applyStackEvent(stack, { type: 'start', skill: 'lit-brainstorm' }, now()));
  writeStack(cwd, convId, stack, env);
  for (const width of [60, 80, 120]) {
    const line = render(env, cwd, convId, width);
    assert.ok(visibleWidth(plain(line)) <= width, `visible width ${visibleWidth(plain(line))} exceeds ${width}`);
  }
});

test('count chain falls through to null when no plan, goal or recorded count — no ? glyph', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud8-'));
  const convId = 'conv-hud-008';
  setupRoute(env, cwd, convId, 'lit-brainstorm');
  let { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-loop' }, now());
  ({ stack } = applyStackEvent(stack, { type: 'start', skill: 'lit-brainstorm' }, now()));
  writeStack(cwd, convId, stack, env);
  const line = plain(render(env, cwd, convId));
  assert.ok(!line.includes('k/?'), 'must not show k/?');
  assert.ok(!line.includes('?/?'), 'must not show ?/?');
  assert.ok(!line.includes('?'), `must not contain any ? glyph, got: ${line}`);
});

test('rainbow paint: lit-adhd route produces ANSI colour codes with truecolor', () => {
  const { env } = sandbox();
  env.COLORTERM = 'truecolor';
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-rainbow-'));
  const convId = 'conv-rainbow-001';
  setupRoute(env, cwd, convId, 'lit-adhd');
  const { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-adhd' }, now());
  writeStack(cwd, convId, stack, env);
  const line = render(env, cwd, convId);
  assert.ok(line.includes('\u001b['), 'rainbow mode should produce ANSI escape codes');
  assert.ok(line.includes('38;2;'), 'truecolor rainbow should use RGB codes');
});

test('rainbow paint: NO_COLOR suppresses all escapes even on lit-adhd route', () => {
  const { env } = sandbox();
  env.NO_COLOR = '1';
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-nocolor-'));
  const convId = 'conv-nocolor-001';
  setupRoute(env, cwd, convId, 'lit-adhd');
  const { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-adhd' }, now());
  writeStack(cwd, convId, stack, env);
  const line = render(env, cwd, convId);
  assert.ok(!line.includes('\u001b['), 'NO_COLOR must suppress all ANSI escapes');
});

test('count chain reads plan checkboxes when the top frame has a plan ref', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-hud9-'));
  mkdirSync(join(cwd, 'plans'), { recursive: true });
  writeFileSync(join(cwd, 'plans', 'test.md'), '- [x] 1. Done\n- [x] 2. Also done\n- [ ] 3. Open\n');
  const convId = 'conv-hud-009';
  setupRoute(env, cwd, convId, 'start-work');
  let { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'start-work', ref: { plan: 'plans/test.md' } }, now());
  ({ stack } = applyStackEvent(stack, { type: 'start', skill: 'lit-brainstorm' }, now()));
  writeStack(cwd, convId, stack, env);
  const line = plain(render(env, cwd, convId));
  assert.ok(line.includes('2/3'), 'should show 2/3 from plan checkboxes');
});

function live(env, cwd, convId, state, agoMs) {
  const file = livePath(cwd, convId, env);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ state, at: new Date(now().getTime() - agoMs).toISOString() }));
}

test('other sessions: a compact chip counts running then idle, never this conversation', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-others-'));
  setupRoute(env, cwd, 'conv-self', 'lit-loop');
  live(env, cwd, 'conv-self', 'alive', 1000);
  live(env, cwd, 'conv-a', 'alive', 5000);
  live(env, cwd, 'conv-b', 'alive', 20_000);
  live(env, cwd, 'conv-c', 'idle', 60_000);
  live(env, cwd, 'conv-gone', 'alive', 11 * 60_000);
  const line = plain(render(env, cwd, 'conv-self', 200));
  assert.match(line, /\+2 running · 1 idle/);
  assert.ok(!line.includes('3 running'), 'this conversation and the stale one are not counted');
  assert.match(plain(render(env, cwd, 'conv-self', 120)), /\+3 others$/, 'a tight line keeps the total');
});

test('other sessions: a lone other session still shows, even when this conversation has no route', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-lone-'));
  live(env, cwd, 'conv-a', 'idle', 5000);
  assert.match(plain(render(env, cwd, 'conv-self')), /\+1 idle/);
  const empty = mkdtempSync(join(tmpdir(), 'litgravity-none-'));
  assert.doesNotMatch(plain(render(env, empty, 'conv-self')), /running|idle/);
});

test('other sessions: a finished start-work shows done for 60 s, then drops', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-finished-'));
  mkdirSync(join(cwd, 'plans'), { recursive: true });
  writeFileSync(join(cwd, 'plans', 'p.md'), '- [x] 1. a\n- [x] 2. b\n');
  mkdirSync(join(cwd, '.litgravity', 'ledger'), { recursive: true });
  writeFileSync(join(cwd, '.litgravity', 'ledger', 'conv-work.jsonl'), `${JSON.stringify({ kind: 'tool', tool: 'write_file', path: 'plans/p.md' })}\n`);
  setupRoute(env, cwd, 'conv-work', 'start-work');
  live(env, cwd, 'conv-work', 'idle', 10_000);
  assert.match(plain(render(env, cwd, 'conv-self')), /\+1 done/);
  live(env, cwd, 'conv-work', 'idle', 70_000);
  assert.doesNotMatch(plain(render(env, cwd, 'conv-self')), /done|idle/);
});

test('other sessions: the chip fits every width and NO_COLOR leaves no escape', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-others-fit-'));
  setupRoute(env, cwd, 'conv-self', 'start-work');
  for (const [i, state] of ['alive', 'alive', 'alive', 'idle', 'idle'].entries()) live(env, cwd, `conv-${i}`, state, 1000);
  const input = { conversation_id: 'conv-self', workspace: cwd, model: { display_name: 'Gemini 3.8 Flash (Medium)' }, context_window: { used_percentage: 42, context_window_size: 1048576 } };
  for (const width of [40, 60, 80, 120, 160]) {
    const line = renderStatus(input, { env, width, now: now().getTime(), ...ONE_ROW });
    assert.ok(visibleWidth(plain(line)) <= width, `wider than ${width}`);
  }
  assert.match(plain(renderStatus(input, { env, width: 200, now: now().getTime(), ...ONE_ROW })), /\+3 running · 2 idle/);
  const flat = renderStatus(input, { env: { ...env, NO_COLOR: '1' }, width: 200, now: now().getTime() });
  assert.ok(!flat.includes('\u001b['));
  assert.match(flat, /\+3 running · 2 idle/);
});

test('rainbow paint: every cell takes its own hue, pills included, and the plain width holds', () => {
  const { env } = sandbox();
  env.COLORTERM = 'truecolor';
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-rainbow-cells-'));
  const convId = 'conv-rainbow-cells';
  setupRoute(env, cwd, convId, 'lit-adhd');
  const { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-adhd' }, now());
  writeStack(cwd, convId, stack, env);
  const line = render(env, cwd, convId);
  const fgs = new Set([...line.matchAll(/38;2;(\d+;\d+;\d+)/g)].map((m) => m[1]).filter((c) => c !== '20;20;24'));
  assert.ok(fgs.size >= 12, `cells should spread round the wheel, saw ${fgs.size} colours`);
  // The one pill left on the row is the LIT mark in its own sunset ground; the route chip that turned with the rainbow is gone (D-HUD3).
  assert.doesNotMatch(line, /38;2;20;20;24;48;2;\d+;\d+;\d+m/);
  assert.equal((plain(line).match(/\bLIT\b/g) ?? []).length, 1);
});

test('rainbow paint: at 60 to 160 columns and across 40 buckets the line measures what the plain line does', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-rainbow-width-'));
  const convId = 'conv-rainbow-width';
  const { env } = sandbox();
  setupRoute(env, cwd, convId, 'lit-adhd');
  const { stack } = applyStackEvent(emptyStack(convId), { type: 'start', skill: 'lit-adhd' }, now());
  writeStack(cwd, convId, stack, env);
  const input = { conversation_id: convId, workspace: cwd, model: { display_name: 'Gemini 3.8 Flash (Medium)' } };
  const t0 = now().getTime();
  for (const width of [60, 80, 100, 120, 160]) {
    for (let frame = 0; frame < 40; frame += 1) {
      const flat = renderStatus(input, { env: { ...env, NO_COLOR: '1' }, width, now: t0 + frame * 10_000 });
      const line = renderStatus(input, { env: { ...env, COLORTERM: 'truecolor' }, width, now: t0 + frame * 10_000, ...ONE_ROW });
      // Truecolor draws the mark as a pill: its brackets become the pill's padding, same cells.
      assert.equal(line.replace(/\u001b\[[0-9;]*m/g, ''), flat.replace(/^\[([^\]]*)\]/, ' $1 '), `text changed at ${width} cols, frame ${frame}`);
      assert.equal(visibleWidth(line), visibleWidth(flat));
      assert.ok(visibleWidth(flat) <= width, `wider than ${width}`);
    }
  }
});

// B10: lanes are counted once each and never dropped on write.
const spawnCall = (name, { call = {}, top = {} } = {}) => ({ toolCall: { name: 'invoke_subagent', args: { TypeName: name }, ...call }, ...top });

test('B10 R3 PreToolUse opens a lane per call and its PostToolUse (result or error) ends it, keyed by the call id when there is one', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-lanes-two-'));
  openLane(cwd, 'conv-two', spawnCall('lit-executor'), env);
  openLane(cwd, 'conv-two', spawnCall('lit-executor'), env);
  assert.equal(readLanes(cwd, 'conv-two', env).filter((l) => l.status === 'active').length, 2, 'no id: one lane per call');
  recordLane(cwd, 'conv-two', spawnCall('lit-executor'), env);
  assert.deepEqual(readLanes(cwd, 'conv-two', env).map((l) => l.status), ['done', 'active'], 'a successful return ends the oldest open lane of that TypeName');
  recordLane(cwd, 'conv-two', spawnCall('lit-executor'), env);
  assert.equal(readLanes(cwd, 'conv-two', env).filter((l) => l.status === 'active').length, 0, 'every returned call has ended');
  recordLane(cwd, 'conv-two', spawnCall('lit-executor'), env);
  assert.equal(readLanes(cwd, 'conv-two', env).length, 2, 'a return with no open lane opens nothing');
  const ided = mkdtempSync(join(tmpdir(), 'litgravity-lanes-id-'));
  openLane(ided, 'conv-id', spawnCall('lit-executor', { call: { id: 'call-a' } }), env);
  openLane(ided, 'conv-id', spawnCall('lit-executor', { call: { id: 'call-b' } }), env);
  openLane(ided, 'conv-id', spawnCall('lit-executor', { call: { id: 'call-a' } }), env);
  assert.equal(readLanes(ided, 'conv-id', env).filter((l) => l.status === 'active').length, 2, 'the same id is the same lane');
  recordLane(ided, 'conv-id', spawnCall('lit-executor', { call: { id: 'call-b' }, top: { error: 'boom' } }), env);
  assert.deepEqual(readLanes(ided, 'conv-id', env).map((l) => [l.id, l.status]), [['call-a', 'active'], ['call-b', 'done']], 'the error ends only its own lane');
  recordLane(ided, 'conv-id', spawnCall('lit-executor', { call: { id: 'call-a' } }), env);
  assert.deepEqual(readLanes(ided, 'conv-id', env).map((l) => [l.id, l.status]), [['call-a', 'done'], ['call-b', 'done']], 'the result ends its own lane');
});

test('R3 through the hooks: an allowed invoke_subagent is a running lane until its PostToolUse, then the run sees none', () => {
  const { env } = sandbox();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-lanes-hook-')));
  setupRoute(env, dir, 'conv-hook', 'start-work');
  const call = { conversationId: 'conv-hook', workspacePaths: [dir], toolCall: { name: 'invoke_subagent', args: { TypeName: 'reviewer', Prompt: 'check' } } };
  assert.equal(runHook('pre-tool-use', call, env).json?.decision, 'allow');
  assert.deepEqual(readLanes(dir, 'conv-hook', env).map((l) => [l.name, l.status]), [['reviewer', 'active']]);
  runHook('post-tool-use', call, env);
  assert.deepEqual(readLanes(dir, 'conv-hook', env).map((l) => [l.name, l.status]), [['reviewer', 'done']]);
});

test('N1 a return with an id ends the oldest id-less lane of its TypeName when no lane has that id', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-lanes-n1-'));
  openLane(cwd, 'conv-n1', spawnCall('lit-executor'), env);
  openLane(cwd, 'conv-n1', spawnCall('lit-executor', { call: { id: 'call-k' } }), env);
  openLane(cwd, 'conv-n1', spawnCall('lit-executor'), env);
  recordLane(cwd, 'conv-n1', spawnCall('lit-executor', { call: { id: 'call-z' } }), env);
  assert.deepEqual(readLanes(cwd, 'conv-n1', env).map((l) => [l.id ?? null, l.status]), [[null, 'done'], ['call-k', 'active'], [null, 'active']],
    'the id-less lane opened first ends; the lane with another id stays');
  recordLane(cwd, 'conv-n1', spawnCall('reviewer', { call: { id: 'call-y' } }), env);
  assert.equal(readLanes(cwd, 'conv-n1', env).filter((l) => l.status === 'active').length, 2, 'another TypeName ends nothing');
});

test('N2 through the hooks: a define_subagent return ends no invoke_subagent lane', () => {
  const { env } = sandbox();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-lanes-n2-')));
  setupRoute(env, dir, 'conv-n2', 'start-work');
  const call = (name) => ({ conversationId: 'conv-n2', workspacePaths: [dir], toolCall: { name, args: { TypeName: 'reviewer', Prompt: 'check' } } });
  runHook('pre-tool-use', call('invoke_subagent'), env);
  runHook('post-tool-use', call('define_subagent'), env);
  assert.deepEqual(readLanes(dir, 'conv-n2', env).map((l) => [l.name, l.status]), [['reviewer', 'active']]);
});

test('readLanes fails closed: an oversize or unparsable lane file reads as one running lane until it goes stale', () => {
  const { env } = sandbox();
  for (const [label, body] of [['garbled', '{not json'], ['oversize', `[${' '.repeat(300 * 1024)}]`], ['not a list', '{"a":1}']]) {
    const cwd = mkdtempSync(join(tmpdir(), 'litgravity-lanes-bad-'));
    const path = laneFilePath(cwd, 'conv-bad', env);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body);
    const lanes = readLanes(cwd, 'conv-bad', env);
    assert.equal(lanes.filter((l) => l.status === 'active').length, 1, `${label}: one running lane`);
    const stale = new Date(Date.now() - 2 * 60 * 60 * 1000);
    utimesSync(path, stale, stale);
    assert.deepEqual(readLanes(cwd, 'conv-bad', env), [], `${label}: a stale file reads as none`);
  }
  assert.deepEqual(readLanes(mkdtempSync(join(tmpdir(), 'litgravity-lanes-none-')), 'conv-none', env), [], 'no file is no lanes');
});

test('B10 R2 finished lanes give way first and no active lane is ever dropped from the file', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-lanes-cap-'));
  const at = new Date().toISOString();
  const old = Array.from({ length: 4 }, (_, i) => ({ name: `old${i}`, status: 'done', steps: 0, at }));
  const running = Array.from({ length: 6 }, (_, i) => ({ name: `run${i}`, status: 'active', steps: 0, at }));
  writeLanes(cwd, 'conv-cap', [...old, ...running], env);
  for (let i = 6; i < 14; i += 1) openLane(cwd, 'conv-cap', spawnCall(`run${i}`), env);
  const lanes = readLanes(cwd, 'conv-cap', env);
  assert.equal(lanes.filter((l) => l.status !== 'active').length, 0, 'every finished lane gave its slot to an active one');
  assert.deepEqual(lanes.map((l) => l.name), Array.from({ length: 14 }, (_, i) => `run${i}`), 'all 14 active lanes stay, the oldest included');
  const mixed = mkdtempSync(join(tmpdir(), 'litgravity-lanes-mix-'));
  writeLanes(mixed, 'conv-mix', [...Array.from({ length: 12 }, (_, i) => ({ name: `d${i}`, status: 'done', steps: 0, at })), { name: 'live', status: 'active', steps: 0, at }], env);
  const kept = readLanes(mixed, 'conv-mix', env);
  assert.equal(kept.length, 10, 'finished lanes still fill only up to 10');
  assert.ok(kept.some((l) => l.name === 'live'));
});
