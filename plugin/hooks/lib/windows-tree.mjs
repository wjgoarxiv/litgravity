// Ends a program with everything it started, on Windows, which has no process groups. `taskkill /t` walks from parent to
// child, but Git's sh replaces a process when it runs another program of its own (bash, or npm, which is a sh script), and
// what comes after has a parent that is gone. So the program also gets a mark in its environment, which its children
// inherit: Git's sh lists every process that carries it, and those are ended the same way.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';

/** The shell of an approved step, which was read as a POSIX command: on Windows Git's own `sh.exe`, else null. */
export function approvedShell({ platform = process.platform, path = process.env.PATH ?? '', exists = existsSync } = {}) {
  if (platform !== 'win32') return '/bin/sh';
  const folders = path.split(';').filter((folder) => win32.isAbsolute(folder));
  const near = (folder) => [win32.join(folder, 'sh.exe'), ...(exists(win32.join(folder, 'git.exe')) ? [win32.join(folder, '..', 'bin', 'sh.exe'), win32.join(folder, '..', 'usr', 'bin', 'sh.exe')] : [])];
  return folders.flatMap(near).find((file) => exists(file)) ?? null;
}

const MARK = 'LITGRAVITY_TREE';
/** The environment to start the program with, so `endTree` finds what it started. */
export const markedEnv = () => ({ ...process.env, [MARK]: randomUUID() });

const LIST = 'for f in $(/usr/bin/grep -lsF "$1" /proc/[0-9]*/environ); do read -r pid < "${f%environ}winpid" && echo "$pid"; done';
const ROUNDS = 3; // a killed program can let its shell start the next one before that shell is ended too

/** Ends the running program `pid`, started with `env` from `markedEnv`. Without Git for Windows only taskkill's own walk is left. */
export function endTree(pid, env, { shell = approvedShell(), run = spawnSync } = {}) {
  const kill = (pids) => run('taskkill', [...pids.flatMap((id) => ['/pid', String(id)]), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
  kill([pid]);
  for (let round = 0; shell && round < ROUNDS; round += 1) {
    const listed = run(shell, ['-c', LIST, 'sh', `${MARK}=${env[MARK]}`], { encoding: 'utf8', timeout: 1_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const left = String(listed.stdout ?? '').split(/\s+/u).filter((id) => /^\d+$/u.test(id));
    if (!left.length) return;
    kill(left);
  }
}
