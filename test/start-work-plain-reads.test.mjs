// Dogfood 2026-12-13: a bench run's guard refused `docker ps`, `ps aux | grep` and `find -newermt`,
// three commands that only look, and each refusal took a slot in a list the user then had to answer.
// This file is the RED→GREEN test for the B-GUARD-FULL plain-read allowlist additions.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isPlainRead } from '../plugin/hooks/lib/steps.mjs';

function project() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-plainread-')));
  const ws = join(root, 'proj');
  const home = join(root, 'home');
  mkdirSync(ws, { recursive: true });
  mkdirSync(join(ws, 'src'), { recursive: true });
  mkdirSync(home, { recursive: true });
  writeFileSync(join(ws, 'src', 'a.mjs'), 'a\n');
  const env = { ...process.env, HOME: home };
  return { ws, ctx: { workspace: ws, cwd: ws, env, stateDir: join(root, 'state') } };
}

const P = project();
const passes = (cmd) => assert.ok(isPlainRead(cmd, P.ctx), `should be a plain read: ${cmd}`);
const refused = (cmd) => assert.equal(isPlainRead(cmd, P.ctx), false, `should not be a plain read: ${cmd}`);

test('docker ps and docker images with listing flags only are plain reads', () => {
  passes('docker ps');
  passes('docker ps -a');
  passes('docker ps -q');
  passes('docker images');
  passes('docker images -q');
  passes('docker ps --no-trunc');
  passes('docker ps --format "{{.Names}} {{.Status}}"');
  passes('docker ps --filter name=bench');
  passes('docker ps -f status=running');
  passes('docker ps -a --filter name=bench --no-trunc');
  passes('docker images --digests');
  passes('docker ps -n 5');
  passes('docker ps --last 10');
});

test('every other docker verb, or a container/image name operand, is not a plain read', () => {
  refused('docker run alpine');
  refused('docker rm bench');
  refused('docker exec bench sh');
  refused('docker logs bench');
  refused('docker inspect bench');
  refused('docker ps bench');
  refused('docker stop bench');
  refused('docker pull alpine');
});

test('ps with process-listing flags is a plain read', () => {
  passes('ps aux');
  passes('ps ax');
  passes('ps -ax');
  passes('ps -a');
  passes('ps -x');
  passes('ps -A');
  passes('ps ux');
  passes('ps u');
  passes('ps -p 123');
  passes('ps -p 123,456,789');
  passes('ps -o pid,comm');
  passes('ps -o pid,%cpu,vsz');
});

test('ps aux | grep is a plain read', () => {
  passes('ps aux | grep -c "[h]arbor"');
  passes('ps aux | grep bench');
});

test('ps forms that print each process environment are not plain reads', () => {
  refused('ps auxe');
  refused('ps -e');
  refused('ps -E');
  refused('ps eww');
  refused('ps -o pid -e');
});

test('find with -newerXt <date> and -newerXY <file> is a plain read', () => {
  passes('find . -newermt "2026-12-13 15:58" -type f');
  passes('find . -newerct 2026-12-13');
  passes('find . -newerat 2026-01-01');
  passes('find src -newer src/a.mjs');
  passes('find . -newer src/a.mjs -type f');
});

test('find with unsafe forms is not a plain read', () => {
  refused('find . -delete');
  refused('find . -exec rm {} +');
  refused('find . -fprint /tmp/out');
});

test('find with command substitution in -newermt value is not a plain read', () => {
  refused('find . -newermt "$(date)"');
});
