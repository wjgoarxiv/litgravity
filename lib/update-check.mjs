import { existsSync, readFileSync } from 'node:fs';
import { paths } from './paths.mjs';
import { writeFileAtomic } from './safe-write.mjs';

const DAY = 24 * 60 * 60 * 1000;

async function registryLatest() {
  const res = await fetch('https://registry.npmjs.org/@litfamily%2flitgravity/latest', { signal: AbortSignal.timeout(3000) });
  return res.ok ? (await res.json()).version : null;
}

// Only a plain release or prerelease number counts; anything else from the registry or the cache is "unknown", so it
// is never printed, cached or compared.
export const isVersion = (v) => typeof v === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(v);

// Asks the npm registry for the latest version at most once a day and caches the answer where the SessionStart hook
// can read it. `fresh` skips the cache (`update` asks every time). Any failure counts as "unknown".
// LITGRAVITY_NO_UPDATE_CHECK keeps the real registry out (`off: true`); `fetchLatest` replaces it (tests stub it).
export async function checkUpdate(env = process.env, { fresh = false, fetchLatest } = {}) {
  if (env.LITGRAVITY_NO_UPDATE_CHECK && !fetchLatest) return { latest: null, off: true };
  const p = paths(env);
  try {
    if (!fresh && existsSync(p.updateCache)) {
      const cache = JSON.parse(readFileSync(p.updateCache, 'utf8'));
      if (Date.now() - cache.checkedAt < DAY && isVersion(cache.latest)) return { latest: cache.latest };
    }
  } catch { /* stale or unreadable cache: ask again */ }
  try {
    const latest = await (fetchLatest ?? registryLatest)();
    if (!isVersion(latest)) return { latest: null };
    writeFileAtomic(p.updateCache, `${JSON.stringify({ latest, checkedAt: Date.now() })}\n`);
    return { latest };
  } catch {
    return { latest: null };
  }
}
