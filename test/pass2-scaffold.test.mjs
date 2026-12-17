import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, runHook, basePayload, turn, PLUGIN } from './helpers.mjs';

// Q09 and X25: scaffold-plan writes plans/<slug>.md from lit-plan's own template, never over a hand-edited plan
// without --reset --force, and takes a lock so two sessions cannot write the same plan at once.

const SCRIPT = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'scaffold-plan.mjs');
const cli = (cwd, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });

test('Q09 scaffold-plan writes the template for a new slug, and --check reports the structure', () => {
  const ws = workspace();
  const r = cli(ws.dir, 'csv-export', '--check');
  assert.equal(r.status, 0, r.stderr);
  const text = readFileSync(join(ws.dir, 'plans', 'csv-export.md'), 'utf8');
  assert.match(text, /## TL;DR \(for humans\)/u);
  assert.doesNotMatch(text, /\{\{slug\}\}/u);
  assert.match(r.stdout, /wrote plans\/csv-export\.md/u);
  assert.match(r.stdout, /check: /u);
});

test('Q09 must never: a hand-edited plan is not overwritten; --reset replaces only an untouched scaffold; --force is the only way over edits', () => {
  const ws = workspace();
  assert.equal(cli(ws.dir, 'p').status, 0);
  const file = join(ws.dir, 'plans', 'p.md');
  assert.equal(cli(ws.dir, 'p').status, 1, 'an existing plan is left alone');
  assert.equal(cli(ws.dir, 'p', '--reset').status, 0, 'an untouched scaffold may be reset');
  writeFileSync(file, `${readFileSync(file, 'utf8')}\nmy own notes\n`);
  const refused = cli(ws.dir, 'p', '--reset');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /hand-edited/u);
  assert.match(readFileSync(file, 'utf8'), /my own notes/u);
  assert.equal(cli(ws.dir, 'p', '--force').status, 2, '--force alone is a usage error');
  assert.equal(cli(ws.dir, 'p', '--reset', '--force').status, 0);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /my own notes/u);
  writeFileSync(join(ws.dir, 'plans', 'mine.md'), '# mine\n');
  assert.equal(cli(ws.dir, 'mine', '--reset').status, 1, 'a plan the script never wrote counts as hand-edited');
  assert.equal(cli(ws.dir, 'Bad_Slug').status, 2);
});

test('X25 must never: a fresh lock held by another session refuses the write; a stale lock is taken over', () => {
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  const lock = join(ws.dir, 'plans', '.q.lock');
  writeFileSync(lock, 'other');
  const r = cli(ws.dir, 'q');
  assert.equal(r.status, 75);
  assert.match(r.stderr, /another session/u);
  assert.equal(existsSync(join(ws.dir, 'plans', 'q.md')), false);
  const old = new Date(Date.now() - 10 * 60 * 1000);
  utimesSync(lock, old, old);
  assert.equal(cli(ws.dir, 'q').status, 0);
  assert.equal(existsSync(lock), false, 'the lock is released after the write');
});

test('Q09 a planning turn may run scaffold-plan for a slug; other arguments are refused', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan the csv export', 0);
  const pre = (line, cwd = ws.dir) => runHook('pre-tool-use', basePayload(ws, { toolCall: { name: 'run_command', args: { CommandLine: line, Cwd: cwd } }, stepIdx: 2 }), env).json?.decision;
  assert.equal(pre(`node ${SCRIPT} csv-export`, join(ws.dir, '..')), 'deny', 'only the workspace may be its working folder');
  assert.equal(pre(`node ${SCRIPT} csv-export`), 'allow');
  assert.equal(pre(`node ${SCRIPT} csv-export --reset`), 'allow');
  assert.equal(pre(`node ${SCRIPT} ../x`), 'deny');
  assert.equal(pre(`node ${SCRIPT} csv-export --root /tmp`), 'deny');
});
