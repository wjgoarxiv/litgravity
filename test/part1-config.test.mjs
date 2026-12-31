import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, ROOT } from './helpers.mjs';
import { paths } from '../lib/paths.mjs';
import { renderStatus, hudForm } from '../plugin/hud/render.mjs';

// C15 (with S02 and C08): one `config` command lists every setting and changes one; C14's mode is shown there too.

const CLI = join(ROOT, 'bin', 'litgravity.mjs');
const run = (env, cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { env: { ...env, NO_COLOR: '1' }, cwd, encoding: 'utf8' });
const KEYS = ['agentFile', 'autonomy', 'mark', 'look', 'motion', 'accent', 'appearance', 'spinner', 'club', 'style', 'autoUpdate', 'notice', 'attribution', 'receiptGate', 'verifyNudge', 'autoHandoff', 'autoHandoffDefault', 'permissionMode'];

test('C15 bare config lists every key with its default and choices, and writes nothing', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const r = run(env, ws.dir, 'config');
  assert.equal(r.status, 0, r.stderr);
  for (const key of KEYS) assert.match(r.stdout, new RegExp(`^${key} `, 'mu'), key);
  assert.match(r.stdout, /^autonomy\s+zero-touch\s+\(zero-touch, ask\)/mu);
  assert.match(r.stdout, /^mark\s+on\s+\(on, meta, off\)/mu);
  assert.match(r.stdout, /^look\s+on\s+\(on, still, off\)/mu);
  assert.match(r.stdout, /^spinner\s+on\s+\(on, off\)/mu);
  assert.doesNotMatch(r.stdout, /^glyphs /mu, 'auto is the only choice, so there is no setting for it');
  assert.match(r.stdout, /^notice\s+.*host-no: /mu);
  assert.match(r.stdout, /^permissionMode\s+safe\s+\(safe, balanced, yolo\)/mu);
  assert.match(r.stdout, /Change one with: litgravity config <key> <value>/u);
  assert.equal(existsSync(paths(env).litgravityConfig), false, 'listing is read-only');
  assert.equal(existsSync(join(home, '.local', 'share', 'litgravity')), false);
});

test('C15 S02 C08 a key with a value changes it and prints KEY: value; a key alone shows it', () => {
  const { env } = sandbox();
  const ws = workspace();
  assert.match(run(env, ws.dir, 'config', 'autonomy', 'ask').stdout, /^AUTONOMY: ask/mu);
  assert.match(run(env, ws.dir, 'config', 'mark', 'meta').stdout, /^MARK: meta/mu);
  assert.match(run(env, ws.dir, 'config', 'look', 'still').stdout, /^LOOK: still/mu);
  const cfg = JSON.parse(readFileSync(paths(env).litgravityConfig, 'utf8'));
  assert.deepEqual([cfg.autonomy, cfg.mark, cfg.look], ['ask', 'meta', 'still']);
  assert.match(run(env, ws.dir, 'config').stdout, /^mark\s+meta\s/mu);
  assert.match(run(env, ws.dir, 'config', 'mark').stdout, /^mark: meta$/mu);
  assert.match(run(env, ws.dir, 'config', 'autoHandoff', '60').stdout, /^AUTOHANDOFF: 60/mu);
  assert.match(run(env, ws.dir, 'config').stdout, /^autoHandoff\s+60\s/mu);
  assert.match(run(env, ws.dir, 'config', 'autoHandoff', 'off').stdout, /^AUTOHANDOFF: off/mu);
});

test('C15 must never: a wrong value or key exits 64 naming the choices and leaves the file byte-identical', () => {
  const { env } = sandbox();
  const ws = workspace();
  run(env, ws.dir, 'config', 'mark', 'off');
  const file = paths(env).litgravityConfig;
  const before = readFileSync(file);
  const bad = run(env, ws.dir, 'config', 'autonomy', 'maybe');
  assert.equal(bad.status, 64);
  assert.match(bad.stdout, /autonomy takes one of: zero-touch, ask/u);
  const unknown = run(env, ws.dir, 'config', 'frobnicate', 'on');
  assert.equal(unknown.status, 64);
  for (const key of KEYS) assert.match(unknown.stdout, new RegExp(`\\b${key}\\b`, 'u'), key);
  assert.equal(run(env, ws.dir, 'config', 'mark', 'yes').status, 64);
  assert.equal(run(env, ws.dir, 'config', 'notice', 'finish').status, 64, 'a host-no key cannot be set');
  assert.equal(run(env, ws.dir, 'config', 'autoHandoff', '100').status, 64);
  assert.deepEqual(readFileSync(file), before);
});

test('C08 must never: a config file that is not writable leaves the old value readable and exits non-zero', { skip: process.getuid?.() === 0 }, () => {
  const { env } = sandbox();
  const ws = workspace();
  run(env, ws.dir, 'config', 'mark', 'meta');
  const dir = paths(env).data;
  chmodSync(dir, 0o555);
  try {
    const r = run(env, ws.dir, 'config', 'mark', 'off');
    assert.notEqual(r.status, 0);
  } finally {
    chmodSync(dir, 0o755);
  }
  assert.match(run(env, ws.dir, 'config', 'mark').stdout, /^mark: meta$/mu);
});

test('C15 look off gives the one-row status line, still keeps the card without motion', () => {
  const { env } = sandbox();
  const ws = workspace();
  const hud = { ...env, COLORTERM: 'truecolor', LITGRAVITY_HUD_GLYPHS: 'auto', KITTY_WINDOW_ID: '1' };
  run(env, ws.dir, 'config', 'look', 'off');
  const off = hudForm({ env: hud, width: 120, rows: 40 });
  assert.equal(off.form, 'row');
  assert.match(off.reason, /config look off/u);
  const input = { cwd: ws.dir, conversation_id: 'c1', agent_state: 'running', context_window: { used_percentage: 10 } };
  const draw = (now) => renderStatus(input, { env: hud, width: 120, rows: 40, now });
  run(env, ws.dir, 'config', 'look', 'on');
  assert.notEqual(draw(1_000_000), draw(1_000_000 + 37_777), 'on: the scene moves');
  run(env, ws.dir, 'config', 'look', 'still');
  assert.equal(hudForm({ env: hud, width: 120, rows: 40 }).form, 'card');
  assert.equal(draw(1_000_000), draw(1_000_000 + 37_777), 'still: the card does not move');
});

test('C15 help and the reference name the config command and every key', () => {
  const { env } = sandbox();
  const help = run(env, ROOT, 'help').stdout;
  assert.match(help, /config\s+config: list every setting; config <key> <value>: change one/u);
  const guide = readFileSync(join(ROOT, 'docs', 'reference.md'), 'utf8');
  for (const key of KEYS) assert.match(guide, new RegExp(`\`${key}\``, 'u'), key);
  void statSync; void mkdirSync; void writeFileSync;
});
