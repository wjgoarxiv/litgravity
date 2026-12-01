import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN } from './helpers.mjs';
import { snapshotDigest } from '../plugin/hooks/lib/autopilot.mjs';

// `litgravity inbox` run as the user runs it, against a run state written by hand in a temp folder: it prints the
// same numbered list and folders the hooks' inbox printed, plus the digest and whether the seal matches.
const BIN = join(PLUGIN, '..', 'bin', 'litgravity.mjs');

function fixture({ seal = true } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-inbox-')));
  const ws = join(root, 'proj');
  mkdirSync(join(ws, 'src'), { recursive: true });
  const state = join(root, 'state');
  const dir = join(state, 'litgravity', 'sessions', createHash('sha256').update(ws).digest('hex').slice(0, 16));
  mkdirSync(dir, { recursive: true });
  const parked = [
    { id: 1, command: 'touch a.txt', cwd: ws, tier: 'B' },
    { id: 2, command: 'touch b.txt', cwd: join(ws, 'src'), tier: 'B' },
    { id: 3, command: 'node ship.mjs', cwd: ws, tier: 'X' },
    { id: 4, command: 'touch late.txt', cwd: ws, tier: 'B' },
    { id: 5, command: 'time touch h.txt', cwd: ws, tier: 'held', held: '`time` runs or changes another verb' },
    { id: 6, command: 'time touch i.txt', cwd: ws, tier: 'held', held: '`time` runs or changes another verb' },
  ];
  const steps = parked.slice(0, 3).map(({ id, command, cwd, tier }) => ({ id, command, cwd, tier }));
  const digest = snapshotDigest(steps);
  writeFileSync(join(dir, 'conv-1.run.json'), JSON.stringify({ plan: 'plans/p.md', parked, snapshot: { id: 's', steps, digest } }));
  if (seal) writeFileSync(join(dir, 'conv-1.seal'), digest);
  const env = { PATH: process.env.PATH, HOME: join(root, 'home'), XDG_STATE_HOME: state, NO_COLOR: '1' };
  return { ws, env, digest, dir };
}

const run = (f) => spawnSync(process.execPath, [BIN, 'inbox'], { cwd: f.ws, env: f.env, encoding: 'utf8' });

test('B9 litgravity inbox prints the same numbered list as the hooks, folders only off the root, and the digest', () => {
  const f = fixture();
  const before = readFileSync(join(f.dir, 'conv-1.run.json'), 'utf8');
  const r = run(f);
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout;
  assert.match(out, /plans\/p\.md · conversation conv-1 · running/);
  assert.match(out, /^ {2}1\. \[B\] `touch a\.txt`$/m);
  assert.match(out, /^ {2}2\. \[B\] `touch b\.txt` \(in `src`\)$/m);
  assert.match(out, /^ {2}3\. \[X\] `node ship\.mjs`$/m);
  assert.match(out, new RegExp(`snapshot ${f.digest} · matches the seal the hook wrote`));
  assert.match(out, /not in the last inbox, so no answer runs it yet: \[B\] `touch late\.txt`/);
  assert.match(out, /2 held steps never run from here \(`time` runs or changes another verb ×2\)/);
  assert.ok(!out.split('\n').some((l) => /^ {2}\d+\. /.test(l) && l.includes(f.ws)), 'no numbered line repeats the workspace path');
  assert.equal(readFileSync(join(f.dir, 'conv-1.run.json'), 'utf8'), before, 'reading writes nothing');
});

test('B9 litgravity inbox says when the seal does not match', () => {
  const f = fixture({ seal: false });
  const r = run(f);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /does NOT match the seal: the run file was edited, and an approval will refuse it/);
});

// D-P: a miss names the state folder it searched, so a run written under another XDG_STATE_HOME or HOME can be found.
test('D-P litgravity inbox names the state folder it searched when it finds no run', () => {
  const f = fixture();
  const empty = join(f.ws, '..', 'other');
  mkdirSync(empty, { recursive: true });
  const searched = join(f.env.XDG_STATE_HOME, 'litgravity', 'sessions', createHash('sha256').update(realpathSync(empty)).digest('hex').slice(0, 16));
  const text = spawnSync(process.execPath, [BIN, 'inbox'], { cwd: empty, env: f.env, encoding: 'utf8' });
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /No start-work run in /);
  assert.ok(text.stdout.includes(searched), `the folder is named: ${text.stdout}`);
  const json = spawnSync(process.execPath, [BIN, 'inbox', '--json'], { cwd: empty, env: f.env, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(json.stdout), [], 'stdout stays the empty list');
  assert.ok(json.stderr.includes(searched), `stderr names the folder: ${json.stderr}`);
});

test('D-P a hit prints no extra search line', () => {
  const f = fixture();
  const r = run(f);
  assert.ok(!r.stdout.includes('Searched'), r.stdout);
  assert.equal(r.stderr, '');
});
