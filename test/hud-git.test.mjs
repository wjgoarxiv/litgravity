import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stateRoot } from '../plugin/hooks/lib/common.mjs';
import { gitStatusCached, renderStatus } from '../plugin/hud/render.mjs';

// The status line is a new process on every refresh, so a slow `git status` (a repository on a network or Windows
// drive) must not start one collector per refresh, block every few seconds, or lose the branch it already knew.
const NOW = Date.parse('2026-12-01T09:00:00Z');
const STATUS = '# branch.oid abc\n# branch.head feat/x\n# branch.ab +1 -0\n1 .M N... 100644 100644 100644 a a a.txt\n';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'litgravity-hud-git-'));
  const ws = join(root, 'ws');
  mkdirSync(join(ws, '.git'), { recursive: true });
  writeFileSync(join(ws, '.git', 'HEAD'), 'ref: refs/heads/slow-branch\n');
  const env = { HOME: root, XDG_STATE_HOME: join(root, 'state') };
  const file = join(stateRoot(env), 'hud', `git-${createHash('sha256').update(ws).digest('hex').slice(0, 16)}.json`);
  return { root, ws, env, file, lock: `${file}.lock` };
}

function runner(result) {
  const calls = [];
  const run = (dir) => {
    calls.push(dir);
    if (result instanceof Error) throw result;
    return result;
  };
  return { run, calls };
}

const timeout = () => Object.assign(new Error('spawnSync git ETIMEDOUT'), { code: 'ETIMEDOUT' });
const seed = (f, record) => {
  mkdirSync(join(f.file, '..'), { recursive: true });
  writeFileSync(f.file, JSON.stringify(record));
};
const KNOWN = { branch: 'known', changes: 2, dirty: true, ahead: 0, behind: 0 };

test("Node's execFileSync timeout error carries code ETIMEDOUT", () => {
  let err = null;
  try {
    execFileSync(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { timeout: 100, stdio: 'ignore' });
  } catch (e) {
    err = e;
  }
  assert.equal(err?.code, 'ETIMEDOUT');
});

test('a normal run parses git status, caches it for 5 s and removes the lock', () => {
  const f = fixture();
  const r = runner(STATUS);
  assert.deepEqual(gitStatusCached(f.ws, f.env, NOW, r.run), { branch: 'feat/x', changes: 1, dirty: true, ahead: 1, behind: 0 });
  assert.equal(existsSync(f.lock), false);
  gitStatusCached(f.ws, f.env, NOW + 4000, r.run);
  assert.equal(r.calls.length, 1, 'cached');
  gitStatusCached(f.ws, f.env, NOW + 5000, r.run);
  assert.equal(r.calls.length, 2, 'expired after 5 s');
});

test('a fresh lock means another refresh is collecting: show the last value, start no git', () => {
  const f = fixture();
  seed(f, { at: NOW - 60_000, git: KNOWN });
  writeFileSync(f.lock, String(NOW - 1000));
  const r = runner(STATUS);
  assert.deepEqual(gitStatusCached(f.ws, f.env, NOW, r.run), KNOWN);
  assert.equal(r.calls.length, 0);
  assert.ok(existsSync(f.lock), 'someone else owns the lock');
});

test('a fresh lock with no cache yet shows nothing and starts no git', () => {
  const f = fixture();
  mkdirSync(join(f.file, '..'), { recursive: true });
  writeFileSync(f.lock, String(NOW));
  const r = runner(STATUS);
  assert.equal(gitStatusCached(f.ws, f.env, NOW, r.run), null);
  assert.equal(r.calls.length, 0);
});

test('a lock older than a minute is taken over and removed afterwards', () => {
  const f = fixture();
  mkdirSync(join(f.file, '..'), { recursive: true });
  writeFileSync(f.lock, String(NOW - 61_000));
  const r = runner(STATUS);
  assert.equal(gitStatusCached(f.ws, f.env, NOW, r.run)?.branch, 'feat/x');
  assert.equal(r.calls.length, 1);
  assert.equal(existsSync(f.lock), false);
});

test('the lock is removed when git fails, and a plain failure is cached for 5 s as before', () => {
  const f = fixture();
  const r = runner(Object.assign(new Error('not a git repository'), { status: 128 }));
  assert.equal(gitStatusCached(f.ws, f.env, NOW, r.run), null);
  assert.equal(existsSync(f.lock), false);
  gitStatusCached(f.ws, f.env, NOW + 4000, r.run);
  assert.equal(r.calls.length, 1);
  gitStatusCached(f.ws, f.env, NOW + 5000, r.run);
  assert.equal(r.calls.length, 2);
});

test('a timeout keeps the last known value and backs off 1, 2, 4, then 5 minutes; a success resets to 5 s', () => {
  const f = fixture();
  seed(f, { at: NOW - 10_000, git: KNOWN });
  const slow = runner(timeout());
  assert.deepEqual(gitStatusCached(f.ws, f.env, NOW, slow.run), KNOWN);
  assert.equal(existsSync(f.lock), false);
  let t = NOW;
  for (const wait of [60_000, 120_000, 240_000, 300_000, 300_000]) {
    const before = slow.calls.length;
    assert.deepEqual(gitStatusCached(f.ws, f.env, t + wait - 1, slow.run), KNOWN, `still waiting before ${wait} ms`);
    assert.equal(slow.calls.length, before, `no git before ${wait} ms`);
    t += wait;
    assert.deepEqual(gitStatusCached(f.ws, f.env, t, slow.run), KNOWN);
    assert.equal(slow.calls.length, before + 1, `tried again after ${wait} ms`);
  }
  const fast = runner(STATUS);
  t += 300_000;
  assert.equal(gitStatusCached(f.ws, f.env, t, fast.run)?.branch, 'feat/x');
  gitStatusCached(f.ws, f.env, t + 5000, fast.run);
  assert.equal(fast.calls.length, 2, 'back to the 5 s cache');
});

test('a timeout with nothing known falls back to the branch in .git/HEAD, without a change count', () => {
  const f = fixture();
  const r = runner(timeout());
  assert.deepEqual(gitStatusCached(f.ws, f.env, NOW, r.run), { branch: 'slow-branch', changes: 0, dirty: false, ahead: 0, behind: 0, partial: true });
  assert.equal(JSON.parse(readFileSync(f.file, 'utf8')).wait, 60_000);
  // The record says the sync state is unknown, and it still says so when the next refresh reads it from the cache.
  assert.equal(gitStatusCached(f.ws, f.env, NOW + 1000, r.run).partial, true);
});

test('the line leaves the in-sync mark out when only the branch is known, and keeps it for a full record', () => {
  const strip = (text) => String(text).replace(/\u001b\[[0-9;]*m/g, '');
  const draw = (git) => {
    const f = fixture();
    seed(f, { at: NOW, git, wait: 60_000 });
    return strip(renderStatus({ cwd: f.ws }, { env: { ...f.env, NO_COLOR: '1', COLUMNS: '200' }, now: NOW + 1000, persist: false }));
  };
  const partial = draw({ branch: 'slow-branch', partial: true });
  assert.match(partial, /git slow-branch/);
  assert.doesNotMatch(partial, /git slow-branch \S/, partial);
  assert.match(draw({ branch: 'slow-branch' }), /git slow-branch \S/);
});

test('a cached record is shape-checked and a branch with a control character is dropped', () => {
  const r = runner(STATUS);
  for (const git of [{ branch: 'x\u001b[2Jy' }, { branch: 'a\nb' }, { branch: 7 }, 'main', [1]]) {
    const f = fixture();
    seed(f, { at: NOW, git });
    assert.equal(gitStatusCached(f.ws, f.env, NOW, r.run), null, JSON.stringify(git));
  }
  const f = fixture();
  seed(f, { at: NOW, git: KNOWN, wait: 'forever' });
  assert.deepEqual(gitStatusCached(f.ws, f.env, NOW + 1000, r.run), KNOWN);
  assert.equal(gitStatusCached(f.ws, f.env, NOW + 5000, r.run)?.branch, 'feat/x', 'a bad wait falls back to 5 s');
  const bad = fixture();
  assert.equal(gitStatusCached(bad.ws, bad.env, NOW, runner('# branch.head ev\u0007il\n').run), null, 'git output is checked too');
});

test('the state folder is created private, and an existing folder keeps its mode', () => {
  const f = fixture();
  gitStatusCached(f.ws, f.env, NOW, runner(STATUS).run);
  assert.equal(statSync(stateRoot(f.env)).mode & 0o777, 0o700);
  assert.equal(statSync(join(stateRoot(f.env), 'hud')).mode & 0o777, 0o700);
  const g = fixture();
  mkdirSync(join(g.file, '..'), { recursive: true, mode: 0o755 });
  gitStatusCached(g.ws, g.env, NOW, runner(STATUS).run);
  assert.equal(statSync(join(g.file, '..')).mode & 0o777, 0o755);
});
