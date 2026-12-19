import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function gitRoot(start) {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, '.git'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * X45: a `.gitignore` of `*` inside the project's `.litgravity` folder, at the outer Git root.
 * Never replaces an existing file there, never writes through a symlink, never touches the
 * user's `.gitignore`.
 */
export function ensureStateIgnore(cwd) {
  const root = gitRoot(cwd);
  if (!root) return { status: 'no-git' };
  const state = join(root, '.litgravity');
  try {
    const st = lstatSync(state);
    if (st.isSymbolicLink()) return { status: 'refused-symlink', root };
    if (!st.isDirectory()) return { status: 'refused-not-dir', root };
  } catch (err) {
    if (err.code !== 'ENOENT') return { status: 'refused', root };
    try {
      mkdirSync(state);
    } catch (mkdirErr) {
      if (mkdirErr.code !== 'EEXIST') throw mkdirErr;
      if (!lstatSync(state).isDirectory()) return { status: 'refused-not-dir', root };
    }
  }
  const gi = join(state, '.gitignore');
  let status = 'ready';
  try {
    const gst = lstatSync(gi);
    if (gst.isSymbolicLink() || !gst.isFile()) return { status: 'left', root };
    status = 'left';
  } catch (err) {
    if (err.code !== 'ENOENT') return { status: 'refused', root };
    writeFileSync(gi, '*\n');
    status = 'written';
  }
  return { status, root, ignore: gi };
}
