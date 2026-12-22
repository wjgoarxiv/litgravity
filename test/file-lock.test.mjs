import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { withFileLock } from '../plugin/hooks/lib/file-lock.mjs';
import { laneFilePath, openLane, readLanes, recordLane } from '../plugin/hooks/lib/lanes.mjs';
import { sandbox } from './helpers.mjs';

// The lock can go away between a waiter's failed create and its staleness reading, and the next caller can take it
// right after that reading. The hand-over is forced here on the first two readings: each one finds no file, and a live
// caller's new lock is in place before the waiter acts on the answer.
test('a lock taken right after a waiter found none is never deleted', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lg-lock-fresh-')), 'state.json');
  const lock = `${file}.lock`;
  const real = fs.lstatSync;
  let readings = 0;
  writeFileSync(lock, `${process.pid} ${Date.now()} first`);
  fs.lstatSync = (path, ...rest) => {
    if (path !== lock || (readings += 1) > 2) return real(path, ...rest);
    unlinkSync(lock);
    try { return real(path, ...rest); } finally { writeFileSync(lock, `${process.pid} ${Date.now()} fresh-${readings}`); }
  };
  syncBuiltinESMExports();
  try {
    assert.throws(() => withFileLock(file, () => 'ran beside a live holder', { waitMs: 60 }), /state lock busy/);
  } finally {
    fs.lstatSync = real;
    syncBuiltinESMExports();
  }
  assert.ok(readings > 2, 'both hand-overs happened');
  assert.match(readFileSync(lock, 'utf8'), / fresh-2$/, 'the live holder still has its lock');
});

// A lost close leaves the lane active, and Stop then keeps a finished run open. The holder is a thread, because the
// close itself blocks this one.
test('a lane close waits out a holder that keeps the lock for three seconds', async () => {
  const { env } = sandbox();
  const ws = mkdtempSync(join(tmpdir(), 'lg-slow-lock-'));
  const payload = { toolCall: { id: 'c1', args: { TypeName: 'reviewer' } } };
  openLane(ws, 'conv-slow', payload, env);
  const holder = new Worker(new URL('./fixtures/lock-holder.mjs', import.meta.url), { workerData: `${laneFilePath(ws, 'conv-slow', env)}.lock` });
  await new Promise((resolve, reject) => { holder.once('message', resolve); holder.once('error', reject); });
  recordLane(ws, 'conv-slow', payload, env);
  assert.deepEqual(readLanes(ws, 'conv-slow', env).map((l) => l.status), ['done']);
});
