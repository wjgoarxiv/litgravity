import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHILD_MS, DAY_MS, startFontInstall, throttleFile } from '../plugin/hooks/lib/font-start.mjs';
import { PLUGIN, basePayload, runHook, sandbox, walk, workspace } from './helpers.mjs';

const SELF = join(PLUGIN, 'hooks', 'lib', 'font-start.mjs');
const NOW = Date.parse('2026-12-21T09:00:00Z');

// A fake spawn that records the call and returns a child whose unref is counted.
function spy() {
  const calls = [];
  return { calls, spawnImpl: (...args) => { calls.push(args); return { unref() { calls.at(-1).unrefed = true; } }; } };
}
const here = (env) => mkdtempSync(join(env.HOME, 'no-fonts-'));

test('(g) a session start with no font starts one detached font install a day, and no more', () => {
  const { env } = sandbox();
  const s = spy();
  const folders = [here(env)];
  assert.equal(startFontInstall({ env, now: NOW, platform: 'linux', folders, ...s }), 'started');
  assert.equal(s.calls.length, 1);
  const [command, args, options] = s.calls[0];
  assert.equal(command, process.execPath);
  assert.deepEqual(args, [SELF, '--run']);
  assert.equal(options.detached, true);
  assert.equal(options.stdio, 'ignore');
  assert.equal(s.calls[0].unrefed, true, 'the session start does not wait for the child');
  assert.deepEqual(JSON.parse(readFileSync(throttleFile(env), 'utf8')), { at: NOW });
  assert.ok(throttleFile(env).startsWith(env.XDG_STATE_HOME), 'the throttle file lives in the state folder');

  assert.equal(startFontInstall({ env, now: NOW + 60_000, platform: 'linux', folders, ...s }), 'throttled');
  assert.equal(startFontInstall({ env, now: NOW + DAY_MS - 1, platform: 'linux', folders, ...s }), 'throttled');
  assert.equal(s.calls.length, 1, 'one try in the day');
  assert.equal(startFontInstall({ env, now: NOW + DAY_MS, platform: 'linux', folders, ...s }), 'started');
  assert.equal(s.calls.length, 2, 'the next day tries again');
  assert.equal(startFontInstall({ env, now: NOW - 3_600_000, platform: 'linux', folders, ...s }), 'started', 'a throttle file from the future does not hold forever');
});

test('no spawn where a font is here, on Windows, or with no font folder; the day still starts so the folders are read once', () => {
  const { env } = sandbox();
  const s = spy();
  const folder = here(env);
  writeFileSync(join(folder, 'HackNerdFont-Regular.ttf'), '');
  assert.equal(startFontInstall({ env, now: NOW, platform: 'linux', folders: [folder], ...s }), 'here');
  assert.equal(startFontInstall({ env, now: NOW + 1000, platform: 'linux', folders: [], ...s }), 'throttled');
  const win = sandbox();
  assert.equal(startFontInstall({ env: win.env, now: NOW, platform: 'win32', ...s }), 'windows');
  assert.ok(!existsSync(throttleFile(win.env)), 'Windows writes nothing');
  const bare = sandbox();
  delete bare.env.HOME;
  delete bare.env.XDG_DATA_HOME;
  assert.equal(startFontInstall({ env: bare.env, now: NOW, platform: 'darwin', ...s }), 'nowhere');
  assert.equal(s.calls.length, 0);
});

test('a spawn that throws leaves the session start whole', () => {
  const { env } = sandbox();
  const answer = startFontInstall({ env, now: NOW, platform: 'linux', folders: [here(env)], spawnImpl: () => { throw new Error('no fork'); } });
  assert.equal(answer, 'failed');
});

test('the real session start adds at most 200 ms for it, and the second start the same day starts nothing', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const payload = basePayload(ws);
  const clock = (extra = {}) => {
    const at = process.hrtime.bigint();
    const r = runHook('session-start', payload, { ...env, ...extra });
    return { r, ms: Number(process.hrtime.bigint() - at) / 1e6 };
  };
  // A hook that never reaches the font code is the baseline: no conversation id, so nothing is started.
  const baseline = (() => {
    const at = process.hrtime.bigint();
    runHook('session-start', { ...payload, conversationId: undefined }, env);
    return Number(process.hrtime.bigint() - at) / 1e6;
  })();
  const first = clock();
  assert.equal(first.r.status, 0, first.r.stderr);
  assert.ok(existsSync(join(env.XDG_STATE_HOME, 'litgravity', 'font-install.json')), 'the day started');
  assert.ok(first.ms - baseline < 200, `${Math.round(first.ms)} ms against ${Math.round(baseline)} ms`);
  const stamp = readFileSync(join(env.XDG_STATE_HOME, 'litgravity', 'font-install.json'), 'utf8');
  clock();
  assert.equal(readFileSync(join(env.XDG_STATE_HOME, 'litgravity', 'font-install.json'), 'utf8'), stamp, 'the second start the same day leaves it');
  assert.deepEqual(walk(join(home, 'Library')).filter((f) => /Fonts/.test(f)), [], 'the hook itself writes no font');
});

test('the child with no archive or a wrong one exits 0, writes no font, and the 60 s clock is named', () => {
  assert.equal(CHILD_MS, 60_000);
  for (const make of [(h) => join(h, 'none.zip'), (h) => { const f = join(h, 'bad.zip'); writeFileSync(f, 'not the archive'); return f; }]) {
    const { env, home } = sandbox();
    const source = make(home);
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../plugin/hooks/lib/font-start.mjs', import.meta.url)), '--run'], { env: { ...env, LITGRAVITY_ICON_FONT_SOURCE: source }, encoding: 'utf8', timeout: 20_000 });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
    assert.ok(!existsSync(join(env.XDG_DATA_HOME, 'fonts')) && !existsSync(join(home, 'Library', 'Fonts')), 'no font folder was made');
  }
});
