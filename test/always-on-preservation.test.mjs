import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';

// No clause of the released always-on text is lost in a rewrite. test/fixtures/always-on-baseline.json holds every
// model-facing sentence of the 0.1.28 release (`chore(release): prepare 0.1.28`) in the always-on rule, the SessionStart
// hook, the start-work skill and its autopilot contract, and the hook text that answers a run: Markdown split into
// sentences, hook code as its string literals. Each sentence must stand verbatim in today's file, or a `mapped` entry
// names the clauses that now carry its whole meaning and the row that changed it on purpose. A rewrite that drops or
// narrows a clause fails here; restore the clause, do not add a mapping that says less.
const FIXTURE = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'always-on-baseline.json'), 'utf8'));
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const digest = (list) => createHash('sha256').update(list.join('\n')).digest('hex');
const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;

// The same reader that wrote the fixture: one unit per paragraph, list item, table row or heading, then sentences; for
// code, the string literals outside comments, cut at each `${…}`.
function sentences(path, text) {
  if (path.endsWith('.md')) {
    const units = [];
    let cur = '';
    for (const line of text.split('\n')) {
      if (!line.trim()) { units.push(cur); cur = ''; continue; }
      if (/^\s*(?:[-*] |\d+\. |\||#)/.test(line)) { units.push(cur); cur = line; continue; }
      cur += ` ${line}`;
    }
    units.push(cur);
    return [...new Set(units.map(norm).filter(Boolean)
      .flatMap((p) => p.split(/(?<=[.!?])\s+(?=[A-Z`(*"'[])/u)).map(norm).filter((s) => s.length >= 12))];
  }
  const code = text.split('\n').filter((l) => !/^\s*(?:\/\/|\*|\/\*)/.test(l)).join('\n');
  const found = [];
  for (const m of code.matchAll(LITERAL)) {
    for (const piece of (m[1] ?? m[2] ?? m[3] ?? '').split(/\$\{[^}]*\}/)) {
      const s = norm(piece);
      if (/=>|\breturn\b|\bconst\b|\bfunction\b|\bexport\b|\)\s*\{|\}\s*\)/.test(s)) continue;
      if (s.length >= 25 && / /.test(s) && /[a-z]{3}/.test(s)) found.push(s);
    }
  }
  return [...new Set(found)];
}

test('the baseline list is pinned by its hash, and matches the release commit when git history is here', () => {
  assert.ok(Object.keys(FIXTURE.files).includes('plugin/rules/AGENTS.md'), 'the always-on rule is pinned');
  assert.ok(Object.keys(FIXTURE.files).includes('plugin/hooks/session-start.mjs'), 'the SessionStart text is pinned');
  for (const [file, { sha256, sentences: list }] of Object.entries(FIXTURE.files)) {
    assert.ok(list.length > 0, file);
    assert.equal(digest(list), sha256, `${file}: the baseline sentences were edited`);
    const base = spawnSync('git', ['-C', ROOT, 'show', `${FIXTURE.baseline}:${file}`], { encoding: 'utf8', maxBuffer: 64e6 });
    if (base.status === 0) assert.equal(digest(sentences(file, base.stdout)), sha256, `${file}: the fixture is not the ${FIXTURE.baseline} text`);
  }
});

test('every baseline sentence stands verbatim, or its mapped clauses all do', () => {
  const mapped = new Map(FIXTURE.mapped.map((m) => [`${m.file}\u0000${m.baseline}`, m]));
  const lost = [];
  for (const [file, { sentences: list }] of Object.entries(FIXTURE.files)) {
    const now = norm(readFileSync(join(ROOT, file), 'utf8'));
    for (const s of list) {
      if (now.includes(s)) continue;
      const m = mapped.get(`${file}\u0000${s}`);
      if (!m) { lost.push(`${file}: ${s}`); continue; }
      // `nowFile` names the file a clause moved to whole, when it left an always-on surface on purpose.
      const carrier = m.nowFile ? norm(readFileSync(join(ROOT, m.nowFile), 'utf8')) : now;
      for (const clause of m.now) if (!carrier.includes(norm(clause))) lost.push(`${m.nowFile ?? file}: mapped clause missing: ${clause}`);
    }
  }
  assert.deepEqual(lost, []);
});

test('each mapping names a baseline sentence, at least one clause and the reason it changed', () => {
  for (const m of FIXTURE.mapped) {
    assert.ok(FIXTURE.files[m.file]?.sentences.includes(m.baseline), `${m.file}: ${m.baseline}`);
    assert.ok(Array.isArray(m.now) && m.now.length > 0 && m.now.every((c) => typeof c === 'string' && c.trim()), m.baseline);
    assert.match(m.reason, /^rows? \d+/, m.baseline);
  }
});
