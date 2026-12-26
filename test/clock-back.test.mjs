import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { basePayload, runHook, sandbox, turn, workspace } from './helpers.mjs';
import { RULE } from '../plugin/hooks/lib/denylist.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { stepContext } from '../plugin/hooks/lib/steps.mjs';
import { refusedRule } from '../plugin/hooks/lib/zero-touch.mjs';

// A run trusts bytes that git, or a folder the restore point leaves out, held before it started. A clock that is set back
// makes what the run writes look older than the run, so from then on none of it is trusted by its age, also after the
// clock has passed the start again. The hooks get a shifted clock; the one of the machine is never touched.

const PUSH = "import { spawnSync } from 'node:child_process';\nspawnSync('git', ['push']);\n";
const PLAN = '> Status: approved\n\n- [ ] 1. First\n\n## Done when\n\ncheck: `node ok.mjs`\n';
const MINUTE = 60_000;
const AHEAD = 10 * MINUTE;

const git = (dir, ...args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: dir, encoding: 'utf8' });
const shifted = (env, ms) => (ms ? { ...env, NODE_OPTIONS: `--import=data:text/javascript,const%20real=Date.now;Date.now=()=>real()+${ms}` } : env);

/** A zero-touch run begun with the clock `ahead` ms ahead; git holds `old.mjs` from before it, though not on disk. */
function begun(ahead) {
  const { env } = sandbox({ autonomy: 'zero-touch' });
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN);
  writeFileSync(join(ws.dir, 'ok.mjs'), 'process.exit(1);\n');
  writeFileSync(join(ws.dir, 'old.mjs'), PUSH);
  git(ws.dir, 'init', '-q', '-b', 'main');
  git(ws.dir, 'add', 'old.mjs');
  git(ws.dir, 'commit', '-q', '-m', 'base');
  rmSync(join(ws.dir, 'old.mjs'));
  execFileSync('sleep', ['0.05']); // the start is later than the commit
  turn(ws, shifted(env, ahead), 'lit start plans/p.md', 0);
  const file = sessionPath(ws.dir, 'conv-test-0001', env).replace(/\.json$/u, '.run.json');
  const run = () => JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(run().restore?.ok, true, JSON.stringify(run()));
  return {
    ws, run,
    /** The run writes a script that pushes, and git stores it. */
    write: () => { writeFileSync(join(ws.dir, 'new.mjs'), `${PUSH}// new\n`); git(ws.dir, 'add', 'new.mjs'); },
    tool: (at = 0) => runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'write_to_file', args: { TargetFile: join(ws.dir, 'notes.md') } } }), shifted(env, at)),
    /** The rule that sets `command` aside at the end of a turn, or null. */
    ruleOf: (command, at = 0) => {
      appendFileSync(join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), `${JSON.stringify({ ts: new Date().toISOString(), kind: 'park', command, cwd: ws.dir })}\n`);
      runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), shifted(env, at));
      assert.equal(run().seen.length > 0, true, 'the step was read');
      return run().skipped_steps.find((step) => step.command === command)?.rule ?? null;
    },
  };
}

test('a script written while the clock is behind the start is read, not trusted by its age', () => {
  const { write, ruleOf, run } = begun(AHEAD);
  write();
  assert.equal(ruleOf('node new.mjs'), RULE.forbidden);
  assert.equal(run().clockBack, true);
});

test('it stays read after the clock has passed the start again, when a file tool saw the clock behind', () => {
  const { write, tool, ruleOf, run } = begun(AHEAD);
  write();
  assert.deepEqual(tool().json, {});
  assert.equal(ruleOf('node new.mjs', 2 * AHEAD), RULE.forbidden);
  assert.equal(run().clockBack, true);
});

test('with a steady clock a script git held before the run is still trusted, and the run file is left alone', () => {
  const { ws, tool, ruleOf, run } = begun(0);
  git(ws.dir, 'checkout', '-q', '--', 'old.mjs');
  const before = run();
  tool();
  assert.deepEqual(run(), before);
  assert.equal(ruleOf('node old.mjs'), null);
  assert.equal(run().clockBack, undefined);
});

test('after a clock set back, a folder inside a left-out one does not count as made by the run', () => {
  const { dir } = workspace();
  mkdirSync(join(dir, 'data', 'made'), { recursive: true });
  writeFileSync(join(dir, 'data', 'a.mjs'), PUSH);
  const rule = (command, run) => refusedRule(command, dir, stepContext(dir, dir, { run: { restore: { ok: true, ref: 'HEAD', leftOut: ['data'], largeIn: [] }, ...run } }), null);
  const early = { startedAt: Date.now() - MINUTE };
  assert.equal(rule('rm -rf data/made', early), null);
  assert.equal(rule('rm -rf data/made', { ...early, clockBack: true }), RULE.uncovered);
  assert.equal(rule('rm -rf data/made', { startedAt: undefined }), RULE.uncovered); // the start cannot be read
  const late = { startedAt: Date.now() + MINUTE };
  assert.notEqual(rule('node data/a.mjs', { ...late, clockBack: true }), null);
});
