// The Tern of Windows as a program inside WSL reaches it. Its window draws the chats of a WSL tab with the plugins of Windows;
// the ones of a Linux Tern in WSL do not count there. On any other system ternForWindows() is null and starts nothing.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { resolveOnPath, runSync } from '../plugin/lib/host-exec.mjs';

function isWsl(platform) {
  if (platform !== 'linux') return false;
  try { return /microsoft/iu.test(readFileSync('/proc/sys/kernel/osrelease', 'utf8')); } catch { return false; }
}

// Windows puts Tern on PATH, and WSL takes that over. A background update may lack it; then the one user who has Tern counts.
function executable(env, users) {
  const found = resolveOnPath('tern.exe', { env, platform: 'linux', isFile: existsSync });
  if (found) return found;
  let names = [];
  try { names = readdirSync(users); } catch { /* no drive C here */ }
  const all = names.map((name) => join(users, name, 'AppData/Local/Programs/Tern/tern.exe')).filter((file) => existsSync(file));
  return all.length === 1 ? all[0] : null;
}

/** `{ bin, cwd, dir, path }`: `dir` is its plugin folder as Linux sees it, `path(file)` a Linux path as Windows sees it. */
export function ternForWindows(env, { wsl, users = '/mnt/c/Users' } = {}) {
  const bin = (wsl ?? isWsl(process.platform)) ? executable(env, users) : null;
  if (!bin) return null;
  const cwd = dirname(bin);
  const answer = (program, args) => {
    const r = runSync(program, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000 });
    if (r.status !== 0) throw new Error(`${program} did not answer`);
    return r.stdout.trim();
  };
  try {
    const dir = answer('wslpath', ['-u', JSON.parse(answer(bin, ['plugin', 'dir', '--json'])).dir]);
    return { bin, cwd, dir, path: (file) => answer('wslpath', ['-w', file]).replace(/\\/gu, '/') };
  } catch {
    return null;
  }
}
