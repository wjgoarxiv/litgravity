// C01 `lit prune` / `litgravity prune`: a read-only report on the text agy loads into every session of a folder. It
// lists each memory and rule file with a token estimate, flags list items and table rows that only restate a path the
// repo already shows, and suggests an A/B/C ablation for the rest. This module has no write call.
//
// The file set is what LitGravity knows agy loads: the workspace's AGENTS.md and GEMINI.md, its .agents/rules/*.md,
// and the user's ~/.gemini/GEMINI.md and ~/.gemini/config/rules/*.md. A link or unreadable file is listed as such.

import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const MAX_BYTES = 512 * 1024;

/** One token per CJK character, one per four other characters (no tokenizer). */
export function estimateTokens(text) {
  const cjk = (String(text).match(/[ᄀ-ᇿ⺀-鿿가-힯豈-﫿]/gu) ?? []).length;
  const rest = String(text).replace(/[ᄀ-ᇿ⺀-鿿가-힯豈-﫿]/gu, '').replace(/\s+/gu, ' ').trim().length;
  return cjk + Math.ceil(rest / 4);
}

function candidates(root, home) {
  const md = (dir) => { try { return readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => join(dir, f)); } catch { return []; } };
  return [
    join(root, 'AGENTS.md'), join(root, 'GEMINI.md'), ...md(join(root, '.agents', 'rules')),
    join(home, '.gemini', 'GEMINI.md'), ...md(join(home, '.gemini', 'config', 'rules')),
  ];
}

// A list item or table row whose only substance is a repo path that exists: the repo already says it.
function restating(lines, root) {
  const flagged = [];
  lines.forEach((line, i) => {
    if (!/^\s*(?:[-*+]|\d+\.)\s|^\s*\|/u.test(line)) return;
    for (const m of line.matchAll(/`?((?:[\w.-]+\/)+[\w.-]+\.\w+|[\w-]+\.(?:mjs|cjs|js|ts|tsx|py|go|rs|json|md|toml|yaml|yml))`?/gu)) {
      const target = resolve(root, m[1]);
      if (!relative(root, target).startsWith('..') && existsSync(target)) { flagged.push(i + 1); break; }
    }
  });
  return flagged;
}

/** The report as data: { root, files: [{ path, tokens, state, restates: [line numbers] }], total }. */
export function pruneReport(root, { home = process.env.HOME || homedir() } = {}) {
  const files = [];
  for (const path of candidates(root, home)) {
    let st;
    try { st = lstatSync(path); } catch { continue; }
    if (!st.isFile() || st.size > MAX_BYTES) { files.push({ path, tokens: null, state: st.isSymbolicLink() ? 'unreadable (a link; not followed)' : 'unreadable', restates: [] }); continue; }
    let text;
    try { text = readFileSync(path, 'utf8'); } catch { files.push({ path, tokens: null, state: 'unreadable', restates: [] }); continue; }
    files.push({ path, tokens: estimateTokens(text), state: 'read', restates: restating(text.split('\n'), root) });
  }
  return { root, files, total: files.reduce((s, f) => s + (f.tokens ?? 0), 0) };
}

/** The report as lines. File text is never quoted; only paths, counts and line numbers. */
export function pruneLines(report) {
  const out = [`LitGravity prune: what agy loads in ${report.root} (about ${report.total} tokens in all)`];
  if (!report.files.length) out.push('  no memory or rule file found');
  for (const f of report.files) {
    out.push(`  ${f.path}  ${f.tokens === null ? f.state : `~${f.tokens} tokens`}`);
    if (f.restates.length) out.push(`    restates the repo: line ${f.restates.join(', line ')} (a list line naming a file the repo already shows; a test or the tree holds it better)`);
  }
  out.push('For the rest, try an A/B/C check before cutting: A the file as is, B without the line, C without the file; keep a line only when B or C does worse.');
  out.push('Nothing was changed.');
  return out;
}
