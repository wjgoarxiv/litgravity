import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify } from '../plugin/hooks/lib/steps.mjs';

// A Python project's own test run is usually the plan's Done-when check. Park intake sorted `python -m pytest …` and
// `python app.py` as [X], so the run waited on the user for its own verification. pytest (bare or as `python -m`) and a
// script file inside the workspace now sort as tier `run`, like `node --test` and `node <script>`; `-c`, any other
// module, a missing script and a path outside the workspace still park.

function project() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-python-')));
  const ws = join(root, 'proj');
  mkdirSync(join(ws, 'tests'), { recursive: true });
  mkdirSync(join(root, 'outside'), { recursive: true });
  writeFileSync(join(ws, 'tests', 'test_a.py'), 'def test_one():\n    pass\n');
  writeFileSync(join(ws, 'app.py'), 'print(1)\n');
  writeFileSync(join(root, 'outside', 'x.py'), 'print(1)\n');
  return { ws, ctx: { workspace: ws, cwd: ws, env: { ...process.env }, stateDir: join(root, 'state') } };
}

const P = project();

const RUN = [
  'python -m pytest -q tests', 'python3 -m pytest -q -p no:cacheprovider tests', 'pytest -q tests/test_a.py::test_one',
  'pytest', 'python -m pytest', 'pytest --rootdir=tests -q', 'python app.py config', 'python3 app.py', 'python --version',
  'python3 -V', 'cd tests && pytest -q test_a.py',
];
const STILL_PARKED = [
  'python -c "print(1)"', 'python -m pip install requests', 'python3 -m http.server', 'python missing.py', 'python',
  'python ../outside/x.py', 'pytest ../outside', 'python -m pytest -q /app/tests', 'pytest --basetemp ../outside/t tests',
  'pytest --rootdir=../outside', 'pytest -q tests > out.txt', 'python app.py ../outside/x.py', 'pytest tests && git push',
];

test('a Python project\'s own pytest runs and script files sort as run; -c, other modules, missing and outside paths still park', () => {
  for (const cmd of RUN) assert.equal(classify(cmd, P.ctx).tier, 'run', cmd);
  for (const cmd of STILL_PARKED) {
    const t = classify(cmd, P.ctx).tier;
    assert.ok(t === 'X' || t === 'held' || t === 'refused', `${cmd} reads as ${t}`);
  }
});
