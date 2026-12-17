import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { sessionPath } from './common.mjs';

export const ARCHIVE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const isLink = (p) => {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};

/**
 * X44: move a session file unused for 7 days into archive/sessions. Never the current
 * conversation, never a delete, and never over an earlier archived copy: a session whose
 * archived name is taken, or whose file is a link or not a regular file, stays where it is.
 */
export function archiveIdleSessions({ cwd, env = process.env, now = Date.now(), currentId = null } = {}) {
  const probe = sessionPath(cwd, 'probe', env);
  if (!probe) return { moved: [] };
  const dir = dirname(probe);
  const archive = join(dirname(dirname(dir)), 'archive', 'sessions', basename(dir));
  let names = [];
  try { names = readdirSync(dir); } catch { return { moved: [] }; }
  const moved = [];
  for (const name of names) {
    const m = /^([A-Za-z0-9_-]{1,128})\.json$/u.exec(name);
    if (!m || m[1] === currentId) continue;
    const file = join(dir, name);
    let age = 0;
    try {
      const st = lstatSync(file);
      if (st.isSymbolicLink() || !st.isFile()) continue;
      age = now - st.mtimeMs;
    } catch { continue; }
    if (!(age > ARCHIVE_AFTER_MS)) continue;
    const siblings = [name, `${m[1]}.run.json`, `${m[1]}.journal`, `${m[1]}.quality.json`]
      .map((sib) => join(dir, sib))
      .filter((from) => existsSync(from));
    if (siblings.some((from) => isLink(from))) continue;
    mkdirSync(archive, { recursive: true });
    if (isLink(archive)) continue;
    if (siblings.some((from) => existsSync(join(archive, basename(from))))) continue;
    for (const from of siblings) renameSync(from, join(archive, basename(from)));
    moved.push(m[1]);
  }
  return { moved, archive };
}
