// X20 and X21: path-scoped rules. Each file in references/glob-rules/ carries `globs:` (comma-separated, matched against
// the workspace-relative path) and an optional `platform:`; its body reaches the model in the note after an edit that
// matches, once per conversation (quality.mjs carries it). Nothing about them is always-on.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN_ROOT } from './common.mjs';

const DIR = join(PLUGIN_ROOT, 'references', 'glob-rules');

/** `**` crosses folders, `*` and `?` stay inside one. */
export function globMatch(glob, path) {
  let re = '';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') {
      const slash = glob[i + 2] === '/';
      re += slash ? '(?:.*/)?' : '.*';
      i += slash ? 2 : 1;
    } else if (ch === '*') re += '[^/]*';
    else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/gu, '\\$&');
  }
  return new RegExp(`^${re}$`, 'u').test(path);
}

let cache = null;
function loadRules() {
  if (cache) return cache;
  cache = [];
  let names = [];
  try { names = readdirSync(DIR).filter((f) => f.endsWith('.md')).sort(); } catch { return cache; }
  for (const name of names) {
    const text = readFileSync(join(DIR, name), 'utf8');
    const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/u.exec(text);
    if (!m) continue;
    const field = (key) => new RegExp(`^${key}:\\s*"?([^"\\n]*)"?\\s*$`, 'mu').exec(m[1])?.[1]?.trim() ?? null;
    const globs = (field('globs') ?? '').split(',').map((g) => g.trim()).filter(Boolean);
    if (globs.length) cache.push({ id: name.replace(/\.md$/u, ''), title: field('title') ?? name, platform: field('platform'), globs, body: m[2].trim() });
  }
  return cache;
}

/** The rules whose globs match any of `paths` on `platform`, each with the first path it matched. */
export function globRulesFor(paths, platform = process.platform) {
  return loadRules()
    .filter((r) => !r.platform || r.platform === platform)
    .map((r) => ({ ...r, matched: paths.find((p) => r.globs.some((g) => globMatch(g, p))) }))
    .filter((r) => r.matched);
}
