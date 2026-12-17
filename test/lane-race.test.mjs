import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSession, sessionPath } from '../plugin/hooks/lib/common.mjs';
import { closeRun, newRun, readRun, writeRun } from '../plugin/hooks/lib/autopilot.mjs';
import { currentRun } from '../plugin/hooks/lib/continuation.mjs';
import { withFileLock } from '../plugin/hooks/lib/file-lock.mjs';
import { laneFilePath, readLanes } from '../plugin/hooks/lib/lanes.mjs';
import { sandbox } from './helpers.mjs';

// Parallel tool calls run their hooks as separate processes at once. Each one reads a state file, changes it and
// renames a new copy over it; without a lock the last rename wins. A lost lane close leaves the lane active, and Stop
// then keeps a finished start-work run open ("lanes still running") until the lane is an hour old.
const WORKER = fileURLToPath(new URL('./fixtures/lane-race-worker.mjs', import.meta.url));
const ROUNDS = 40;
const CALLERS = 4;
const GAP_MS = 40;

// `kind` is one kind for all CALLERS workers, or a list with one kind per worker.
function race(kind, setup) {
  const kinds = Array.isArray(kind) ? kind : Array(CALLERS).fill(kind);
  const { env } = sandbox();
  const base = mkdtempSync(join(tmpdir(), `lg-race-${kinds[0]}-`));
  for (let round = 0; round < ROUNDS; round += 1) {
    const ws = join(base, `r${round}`);
    mkdirSync(ws, { recursive: true });
    setup?.(ws, env);
  }
  const first = Date.now() + 1500;
  const runs = kinds.map((one, k) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER, one, base, String(ROUNDS), String(first), String(GAP_MS), String(k)], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`worker exit ${code}: ${err}`))));
  }));
  return Promise.all(runs).then(() => ({ env, base }));
}

test(`lanes: ${CALLERS} parallel invoke_subagent opens and closes lose no lane, in every one of ${ROUNDS} rounds`, async () => {
  const { env, base } = await race('lanes');
  const bad = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    const lanes = readLanes(join(base, `r${round}`), 'conv-race', env);
    const done = lanes.filter((l) => l.status === 'done').length;
    if (lanes.length !== CALLERS || done !== CALLERS) bad.push(`round ${round}: ${lanes.length} lanes, ${done} done`);
  }
  assert.deepEqual(bad, [], `${bad.length} of ${ROUNDS} rounds lost an open or a close`);
  const left = readdirSync(dirname(laneFilePath(join(base, 'r0'), 'conv-race', env))).filter((n) => /\.lock|\.tmp/.test(n));
  assert.deepEqual(left, [], 'no lock or staging file is left behind');
});

test(`route state: ${CALLERS} parallel skill-read records keep every read, in every one of ${ROUNDS} rounds`, async () => {
  const { env, base } = await race('session', (ws, e) => {
    const file = sessionPath(ws, 'conv-race', e);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ route: 'lit-loop', skillPlan: { ids: ['a'], read: [] } })}\n`);
  });
  const bad = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    const state = withEnv(env, () => readSession({ conversationId: 'conv-race', workspacePaths: [join(base, `r${round}`)] }));
    const read = state?.skillPlan?.read ?? [];
    if (new Set(read).size !== CALLERS) bad.push(`round ${round}: ${read.length} reads`);
  }
  assert.deepEqual(bad, [], `${bad.length} of ${ROUNDS} rounds lost a read`);
});

// The turn-end driver reads the run, spends seconds on its checks and writes the run back. A cancel from another
// conversation that lands in between must survive that write, whether the write comes after it or at the same instant.
const PLAN = '# x\n\n- [ ] 1. first\n- [ ] 2. second\n';
const ownerOf = (ws) => ({ conversationId: 'conv-race', workspacePaths: [ws] });
function seedRun(ws, env) {
  mkdirSync(join(ws, 'plans'), { recursive: true });
  writeFileSync(join(ws, 'plans', 'x.md'), PLAN);
  withEnv(env, () => {
    const run = newRun(ownerOf(ws), 'plans/x.md', PLAN);
    run.parked = [{ id: 1, tier: 'B', cwd: '.', command: 'echo parked' }];
    writeRun(ownerOf(ws), run);
  });
}

test(`cancel: another conversation's cancel survives the run's own turn-end write, in every one of ${ROUNDS} rounds`, async () => {
  const { env, base } = await race(['stop', 'stop', 'cancel'], seedRun);
  const bad = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    const run = withEnv(env, () => readRun(ownerOf(join(base, `r${round}`))));
    if (!run?.completed || !run.cancelled || run.parked.length) bad.push(`round ${round}: completed ${run?.completed}, cancelled ${Boolean(run?.cancelled)}, parked ${run?.parked?.length}`);
  }
  assert.deepEqual(bad, [], `${bad.length} of ${ROUNDS} rounds lost the cancel`);
});

test('cancel: a cancelled run stays closed for the state it cancelled, and a later start opens a fresh run', () => {
  const { env } = sandbox();
  const ws = mkdtempSync(join(tmpdir(), 'lg-cancel-'));
  seedRun(ws, env);
  withEnv(env, () => {
    const before = Date.now() - 1000;
    closeRun(ownerOf(ws), readRun(ownerOf(ws)), 'conv-other');
    const state = { route: 'start-work', planPath: 'plans/x.md', planApproved: 'plans/x.md', activatedAt: before };
    const stale = currentRun(ownerOf(ws), state);
    assert.ok(stale.completed && stale.cancelled, 'a turn end holding the pre-cancel state does not reopen the run');
    const fresh = currentRun(ownerOf(ws), { ...state, activatedAt: Date.now() + 1000 });
    assert.ok(!fresh.completed && !fresh.cancelled, 'a start after the cancel gets a fresh run');
  });
});

function withEnv(env, fn) {
  const saved = process.env.XDG_STATE_HOME;
  process.env.XDG_STATE_HOME = env.XDG_STATE_HOME;
  try { return fn(); } finally { if (saved === undefined) delete process.env.XDG_STATE_HOME; else process.env.XDG_STATE_HOME = saved; }
}

test('lock: a lock left by a dead process is taken over, and a live one makes the caller give up', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lg-lock-'));
  const file = join(dir, 'state.json');
  // A pid far above any real one reads as gone.
  writeFileSync(`${file}.lock`, `99999999 ${Date.now()} deadbeef`);
  assert.equal(withFileLock(file, () => 'ran'), 'ran');
  assert.equal(existsSync(`${file}.lock`), false, 'the lock is released after the change');

  writeFileSync(`${file}.lock`, `${process.pid} ${Date.now()} held`);
  assert.throws(() => withFileLock(file, () => 'ran', { waitMs: 50 }), /state lock busy/);
  assert.equal(existsSync(`${file}.lock`), true, 'a live holder keeps its lock');

  // A lock just made whose holder has not written its pid yet is someone's live lock, not a stale one.
  writeFileSync(`${file}.lock`, '');
  assert.throws(() => withFileLock(file, () => 'ran', { waitMs: 50 }), /state lock busy/);

  writeFileSync(`${file}.lock`, `${process.pid} ${Date.now() - 60_000} old`);
  assert.equal(withFileLock(file, () => 'ran', { waitMs: 50 }), 'ran', 'a lock older than the stale limit is taken over');
});
