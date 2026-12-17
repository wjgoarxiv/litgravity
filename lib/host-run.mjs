import { spawnSync } from 'node:child_process';
import { paths } from './paths.mjs';
import { destState } from './bundle.mjs';

const INSTALL_LINE = 'npx @litfamily/litgravity@latest install';

function installedFolder(env, cwd) {
  const p = paths(env, cwd);
  for (const dest of [p.userPlugin, p.projectPlugin]) {
    const st = destState(dest);
    // Only a copy LitGravity wrote (owned, or edited since) counts as installed; a foreign folder does not.
    if (st.state === 'owned' || st.state === 'modified') return dest;
  }
  return null;
}

const quoteArg = (a) => (/^[A-Za-z0-9_@%+=:,./-]+$/u.test(a) ? a : JSON.stringify(a));

/** X46: one line, the installed plugin folder. */
export function printPath({ env = process.env, cwd = process.cwd(), print = console.log } = {}) {
  const dest = installedFolder(env, cwd);
  if (!dest) {
    print(`LitGravity is not installed. ${INSTALL_LINE}`);
    return 1;
  }
  print(dest);
  return 0;
}

/** X46: start agy with the given arguments. --dry-run prints the command and starts nothing. */
export function runHost({ env = process.env, cwd = process.cwd(), args = [], flags = {}, print = console.log, spawn = spawnSync } = {}) {
  // The argument parser already consumed the one `--` separator, so every argument here reaches agy as written.
  const hostArgs = [...args];
  if (flags.dryRun) {
    print(['agy', ...hostArgs].map(quoteArg).join(' '));
    return 0;
  }
  if (!installedFolder(env, cwd)) {
    print(`LitGravity is not installed. ${INSTALL_LINE}`);
    return 1;
  }
  const bin = env.LITGRAVITY_AGY_BIN || 'agy';
  const r = spawn(bin, hostArgs, { stdio: 'inherit', env, cwd });
  if (r.error) {
    print(`failed to start agy: ${r.error.code === 'ENOENT' ? 'not found on PATH' : r.error.message}`);
    return 1;
  }
  return r.status ?? 1;
}
