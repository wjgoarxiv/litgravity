import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers.mjs';

// `npm test` leaves the system temp folder as it found it: it preloads test/support/suite-temp.mjs, which points TMPDIR
// (TEMP and TMP on Windows) at one short suite folder and removes it, with whatever a test, a hook it spawned or a
// fixture left there, when the runner exits. Test-file processes inherit LITGRAVITY_SUITE_TMP and use that folder.
const PRELOAD = join(ROOT, 'test', 'support', 'suite-temp.mjs');
const outer = realpathSync(mkdtempSync(join(tmpdir(), 'lgv-t-')));
after(() => rmSync(outer, { recursive: true, force: true }));

const FIXTURE = join(outer, 'leave.mjs');
writeFileSync(FIXTURE, [
  "import { mkdtempSync, writeFileSync } from 'node:fs';",
  "import { tmpdir } from 'node:os';",
  "import { join } from 'node:path';",
  "writeFileSync(join(mkdtempSync(join(tmpdir(), 'litgravity-ws-')), 'f'), 'x');",
  'console.log(tmpdir());',
  '',
].join('\n'));

// A process started the way `npm test` starts one, with a temp folder of its own so only its folders are counted.
const run = (temp, extra = {}) => spawnSync(process.execPath, ['--import', PRELOAD, FIXTURE], {
  cwd: outer, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: join(outer, 'home'), TMPDIR: temp, TEMP: temp, TMP: temp, ...extra },
});

test('npm test preloads the suite temp folder', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.test, 'node --test --import ./test/support/suite-temp.mjs test/*.test.mjs');
});

test('a test process works in one short suite folder and removes it, with what a fixture left there, on exit', () => {
  const temp = mkdtempSync(join(outer, 'sys-'));
  const r = run(temp);
  assert.equal(r.status, 0, r.stderr);
  const suite = r.stdout.trim();
  assert.ok(suite.startsWith(join(realpathSync(temp), 'lgv-')), suite);
  assert.ok(suite.length - realpathSync(temp).length <= 12, `the suite folder name stays short: ${suite}`);
  assert.equal(existsSync(suite), false, 'the suite folder is gone after exit');
  assert.deepEqual(readdirSync(temp), [], 'nothing is left in the temp folder');
});

test("a test-file process uses the runner's suite folder and leaves its removal to the runner", () => {
  const shared = mkdtempSync(join(outer, 'run-'));
  mkdirSync(join(shared, 'keep'));
  const r = run(shared, { LITGRAVITY_SUITE_TMP: shared });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), shared);
  assert.equal(existsSync(join(shared, 'keep')), true, 'the runner, not the test file, removes the shared folder');
});
