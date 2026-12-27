// Lanes of one run save notes and goal evidence at the same moment. Every save has to wait its turn: none is refused,
// and a save that said it worked is still there afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SKILLS = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugin', 'skills');
const WIKI = join(SKILLS, 'wikify', 'scripts', 'wikify-knowledge.mjs');
const GOAL = join(SKILLS, 'litgoal', 'scripts', 'goal-record.mjs');
const FOUR = [1, 2, 3, 4];

const run = (cwd, script, ...args) => new Promise((resolve) => {
  const child = spawn(process.execPath, [script, ...args], { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('close', (status) => resolve({ status, stderr }));
});
async function inFolder(fn) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-parallel-')));
  try { await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const note = (text) => JSON.stringify({ kind: 'fact', text, provenance: { ref: 'test' }, evidence: { ref: 'docs/a.md' } });
const notes = (base) => readFileSync(join(base, 'wiki', '.knowledge', 'claims.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line).text).sort();

test('savers that write the first notes of a project together all succeed', async () => {
  for (let round = 0; round < 6; round += 1) {
    await inFolder(async (dir) => {
      const base = join(dir, '.litgravity');
      const results = await Promise.all(FOUR.map((n) => run(dir, WIKI, 'capture', '--event-json', note(`note ${n}`), '--base', base)));
      for (const r of results) assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(notes(base), FOUR.map((n) => `note ${n}`));
    });
  }
});

// Right after a save swapped the file, the system can still answer for the old one: a file with 0 links.
test('a search that meets a save reads the notes; a second link is still refused', async () => {
  await inFolder(async (dir) => {
    const base = join(dir, '.litgravity');
    assert.equal((await run(dir, WIKI, 'capture', '--event-json', note('findable'), '--base', base)).status, 0);
    const search = (links) => {
      const preload = join(dir, `links-${links}.mjs`);
      writeFileSync(preload, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
const real = fs.lstatSync; fs.lstatSync = (path, ...rest) => { const info = real(path, ...rest); if (String(path).endsWith('claims.jsonl')) info.nlink = ${links}; return info; }; syncBuiltinESMExports();`);
      return spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, WIKI, 'list', '--base', base], { cwd: dir, encoding: 'utf8' });
    };
    assert.match(search(0).stdout, /findable/u);
    assert.match(search(2).stderr, /unsafe link count/u);
  });
});

test('evidence and questions added to one goal record together are all kept', async () => {
  for (let round = 0; round < 3; round += 1) {
    await inFolder(async (dir) => {
      const file = join(dir, 'goal.json');
      writeFileSync(file, JSON.stringify({ slug: 'goal', objective: 'o', status: 'active', unknowns: [], criteria: FOUR.map((n) => ({ id: `c${n}`, text: `t${n}`, status: 'open', attempt: 1, evidence: [] })) }));
      for (const n of FOUR) writeFileSync(join(dir, `e${n}.txt`), `evidence ${n}\n`);
      const results = await Promise.all(FOUR.flatMap((n) => [
        run(dir, GOAL, 'evidence', file, `c${n}`, `e${n}.txt`),
        run(dir, GOAL, 'unknown', 'add', file, '--text', `q${n}`),
      ]));
      for (const r of results) assert.equal(r.status, 0, r.stderr);
      const record = JSON.parse(readFileSync(file, 'utf8'));
      assert.deepEqual(record.criteria.map((c) => c.evidence), FOUR.map((n) => [`e${n}.txt`]));
      assert.deepEqual(record.unknowns.map((u) => u.text).sort(), FOUR.map((n) => `q${n}`));
      assert.deepEqual(record.unknowns.map((u) => u.id), FOUR.map((n) => `u${n}`));
      assert.deepEqual(readdirSync(dir).filter((f) => /lock|tmp/u.test(f)), [], 'no lock or temporary file stays');
    });
  }
});

test('a goal record that does not exist is refused and leaves nothing behind', async () => {
  await inFolder(async (dir) => {
    const r = spawnSync(process.execPath, [GOAL, 'unknown', 'add', join(dir, 'none', 'goal.json'), '--kind', 'KU', '--text', 'q', '--ask-user'], { cwd: dir, encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /ENOENT/u);
    assert.deepEqual(readdirSync(dir), []);
  });
});
