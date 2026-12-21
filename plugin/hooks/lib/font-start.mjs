// The icon font a session start brings along. The install and update add the font; a machine that missed that step (an
// automatic update never downloads, a download failed, the font was removed) gets one more try from a session start: at
// most once a day, and only when no icon font is here, in a detached child that has 60 seconds. The session start never
// waits for it: it reads one small file, may look at the font folders once a day, and spawns the child. The same file is
// that child (`node font-start.mjs --run`). The answer is quiet; the next status line repaint shows round ends once the
// font is on disk and the kept font answer is dropped.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { forgetIconFont, hasIconFont, userFontFolder } from '../../hud/glyphs.mjs';
import { stateRoot } from './common.mjs';
import { litgravityData } from './extensions.mjs';

export const DAY_MS = 24 * 60 * 60_000;
export const CHILD_MS = 60_000;
const SELF = fileURLToPath(import.meta.url);

export const throttleFile = (env) => join(stateRoot(env), 'font-install.json');

function lastTry(env) {
  try {
    const { at } = JSON.parse(readFileSync(throttleFile(env), 'utf8'));
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

/** Starts the font install in a detached child when none is here and none was tried in the last day. Returns what it did:
 *  `windows`, `nowhere` (no user font folder), `throttled`, `here` (a font is installed) or `started`. Never throws.
 *  `spawnImpl` and `platform` are for tests. */
export function startFontInstall({ env = process.env, now = Date.now(), platform = process.platform, spawnImpl = spawn, folders } = {}) {
  try {
    if (platform === 'win32') return 'windows';
    if (!userFontFolder(env, platform)) return 'nowhere';
    const last = lastTry(env);
    if (last !== null && now >= last && now - last < DAY_MS) return 'throttled';
    // The day starts now, whatever the answer, so the folders are read at most once a day.
    mkdirSync(stateRoot(env), { recursive: true });
    writeFileSync(throttleFile(env), `${JSON.stringify({ at: now })}\n`);
    if (hasIconFont(env, { platform, ...(folders ? { folders } : {}) })) return 'here';
    const child = spawnImpl(process.execPath, [SELF, '--run'], { detached: true, stdio: 'ignore', env, windowsHide: true });
    child.unref?.();
    return 'started';
  } catch {
    return 'failed';
  }
}

// The child: one font install, then a drop of the kept font answer. It stops itself after CHILD_MS whatever it waits on.
async function runChild(env = process.env) {
  setTimeout(() => process.exit(1), CHILD_MS).unref();
  const { addIconFont } = await import('../../lib/icon-font.mjs');
  const result = await addIconFont({ env, p: { iconFontManifest: join(litgravityData(env), 'icon-font.json') } });
  if (result.action === 'added') forgetIconFont(env);
  process.exit(0);
}

if (process.argv[1] && process.argv[2] === '--run' && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runChild().catch(() => process.exit(1));
}
