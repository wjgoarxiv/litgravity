import { existsSync, readFileSync } from 'node:fs';
import { paths } from './paths.mjs';
import { writeFileAtomic } from './safe-write.mjs';

const DAY = 24 * 60 * 60 * 1000;

async function registryLatest() {
  const res = await fetch('https://registry.npmjs.org/@litfamily%2flitgravity/latest', { signal: AbortSignal.timeout(3000) });
  return res.ok ? (await res.json()).version : null;
}

// Asks the npm registry for the latest version at most once a day and caches the answer where the SessionStart hook
// can read it. `fresh` skips the cache (`update` asks every time). Any failure counts as "unknown".
// LITGRAVITY_NO_UPDATE_CHECK keeps the real registry out; `fetchLatest` replaces it (tests stub it).
export async function checkUpdate(env = process.env, { fresh = false, fetchLatest } = {}) {
  if (env.LITGRAVITY_NO_UPDATE_CHECK && !fetchLatest) return { latest: null };
  const p = paths(env);
  try {
    if (!fresh && existsSync(p.updateCache)) {
      const cache = JSON.parse(readFileSync(p.updateCache, 'utf8'));
      if (Date.now() - cache.checkedAt < DAY && typeof cache.latest === 'string') return { latest: cache.latest };
    }
  } catch { /* stale or unreadable cache: ask again */ }
  try {
    const latest = await (fetchLatest ?? registryLatest)();
    if (typeof latest !== 'string') return { latest: null };
    writeFileAtomic(p.updateCache, `${JSON.stringify({ latest, checkedAt: Date.now() })}\n`);
    return { latest };
  } catch {
    return { latest: null };
  }
}
