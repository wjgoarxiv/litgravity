import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conditionHash } from '../plugin/hooks/lib/goal.mjs';
import { writeNextStep } from '../plugin/hooks/lib/rewind/next-step.mjs';

// A one-shot record (a pending approval, the next `go`, a goal to cancel or sweep) is consumed by whoever wins it. Deleting the file and
// letting a successful delete decide the winner is not exclusive on macOS, and a read followed by a delete lets two callers both read it.
// Each round has its own folder; three processes start on a shared time and make the same claim on it: exactly one may win.
const WORKER = fileURLToPath(new URL('./fixtures/claim-worker.mjs', import.meta.url));
const ROUNDS = 60;
const CALLERS = 3;
const GAP_MS = 20;

const goalFile = (dir, name, value) => {
  mkdirSync(join(dir, '.litgravity', 'goal'), { recursive: true });
  writeFileSync(join(dir, '.litgravity', 'goal', `${name}.json`), `${JSON.stringify(value)}\n`);
};

const setups = {
  consent: (dir) => goalFile(dir, 'consent', { route: 'lit-plan', plan: 'plans/x.md', condition: null, hash: conditionHash('start plans/x.md'), askedAt: new Date().toISOString() }),
  'next-step': (dir) => writeNextStep(dir, 'conv-1', { kind: 'continue-work', target: { plan: 'plans/x.md' } }),
  cancel: (dir) => goalFile(dir, 'owner', { condition: 'tests pass', hash: conditionHash('tests pass'), plan: 'plans/x.md', check: 'node check.mjs', armedAt: new Date().toISOString() }),
  sweep: (dir) => goalFile(dir, 'owner', { condition: 'tests pass', hash: conditionHash('tests pass'), plan: 'plans/gone.md', check: 'node check.mjs', armedAt: new Date().toISOString() }),
};

function race(kind) {
  const base = mkdtempSync(join(tmpdir(), `lg-claim-${kind}-`));
  for (let round = 0; round < ROUNDS; round += 1) {
    const dir = join(base, `r${round}`);
    mkdirSync(dir, { recursive: true });
    setups[kind](dir);
  }
  const first = Date.now() + 1500;
  const runs = Array.from({ length: CALLERS }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER, kind, base, String(ROUNDS), String(first), String(GAP_MS)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`worker exit ${code}: ${err}`))));
  }));
  return Promise.all(runs);
}

for (const kind of Object.keys(setups)) {
  test(`one-shot claim (${kind}): of three simultaneous callers exactly one wins, in every one of ${ROUNDS} rounds`, async () => {
    const results = await race(kind);
    const bad = [];
    for (let round = 0; round < ROUNDS; round += 1) {
      const winners = results.filter((wins) => wins[round]).length;
      if (winners !== 1) bad.push(`round ${round}: ${winners} winners`);
    }
    assert.deepEqual(bad, [], `${kind}: ${bad.length} of ${ROUNDS} rounds were not won exactly once`);
  });
}
