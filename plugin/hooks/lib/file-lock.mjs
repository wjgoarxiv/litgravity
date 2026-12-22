// A short exclusive lock around one read-modify-write of a state file. agy runs the hooks of parallel tool calls
// (several invoke_subagent calls, several read_file calls) as separate processes at once; each one reads the file,
// changes it and renames a new copy over it, so without a lock the last rename wins and the others' changes are lost.
// The lock is `<file>.lock`, made with O_EXCL and holding `<pid> <ms> <token>`. A lock whose owner process is gone, or
// that is older than STALE_MS, is taken over (see takeOver), so a hook killed by its timeout never wedges the file. A
// caller that cannot get the lock within WAIT_MS throws; every caller treats state tracking as never blocking the hook.

import { closeSync, constants, lstatSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const WAIT_MS = 2000;
const STALE_MS = 5000;
const SLEEP = new Int32Array(new SharedArrayBuffer(4));
const nap = (ms) => Atomics.wait(SLEEP, 0, 0, ms);

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
};

function holder(lock) {
  try {
    const [pid, ms] = readFileSync(lock, 'utf8').split(' ').map(Number);
    return Number.isInteger(pid) && pid > 0 && Number.isFinite(ms) ? { pid, ms } : null;
  } catch {
    return null;
  }
}

function stale(lock, now) {
  let stat;
  try { stat = lstatSync(lock); } catch { return false; } // Gone is not stale: the next one there may be a live caller's.
  const owner = holder(lock);
  // A lock file that is half written (made, its pid not yet in it) is judged by its own age alone.
  if (!owner) return now - stat.mtimeMs > STALE_MS;
  return !alive(owner.pid) || now - owner.ms > STALE_MS;
}

// True when this caller removed a stale lock; the caller then tries O_EXCL again at once.
// Removal happens under a second O_EXCL file, `<file>.lock.break`, with the staleness read again inside it: two callers
// that both judged the old lock stale would otherwise let the slower one delete the lock the faster one just made.
// The break file is held for one check and one delete, so one older than STALE_MS belongs to a dead caller.
function takeOver(lock, now) {
  if (!stale(lock, now)) return false;
  const brk = `${lock}.break`;
  let fd;
  try {
    fd = openSync(brk, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    try { if (now - lstatSync(brk).mtimeMs > STALE_MS) rmSync(brk, { force: true }); } catch { /* gone */ }
    return false;
  }
  closeSync(fd);
  try {
    if (!stale(lock, Date.now())) return false;
    rmSync(lock, { force: true });
    return true;
  } finally {
    rmSync(brk, { force: true });
  }
}

export function withFileLock(file, fn, { waitMs = WAIT_MS } = {}) {
  const lock = `${file}.lock`;
  const token = randomBytes(8).toString('hex');
  const deadline = Date.now() + waitMs;
  let fd;
  for (;;) {
    try {
      fd = openSync(lock, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (takeOver(lock, Date.now())) continue;
    if (Date.now() >= deadline) throw new Error(`state lock busy: ${lock}`);
    nap(2 + Math.floor(Math.random() * 6));
  }
  try {
    writeSync(fd, `${process.pid} ${Date.now()} ${token}`);
  } finally {
    closeSync(fd);
  }
  try {
    return fn();
  } finally {
    // Release only our own lock: a holder that overran STALE_MS may have been taken over meanwhile.
    try { if (readFileSync(lock, 'utf8').endsWith(` ${token}`)) rmSync(lock, { force: true }); } catch { /* already gone */ }
  }
}
