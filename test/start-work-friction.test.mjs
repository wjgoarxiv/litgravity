import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, injected } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { parseAnswer } from '../plugin/hooks/lib/autopilot.mjs';
import { classify, isPlainRead, readSteps } from '../plugin/hooks/lib/steps.mjs';

// Park-intake friction: a wait loop over reads, `date` and a `;` before a `cd`, the project's declared npm scripts and a
// full list must not cost the user an answer; `lit clear` empties the parked list without refusing anything. Writes,
// programs, release scripts, secrets and paths outside the workspace still park or are refused.

// Script bodies judged by their package-manager subcommand, a whole-word fail-safe and the scripts they call.
const BODIES_RUN = [
  'npm --version', 'npm -v && node ok.mjs', 'npm run check:version', 'npm run version:check', 'pnpm --version',
  'node tools/check-version-lockstep.mjs', 'npm-run-all foo d4', 'npm run foo && node ok.mjs',
];
const BODIES_PARK = [
  'npm version patch', 'pnpm -r publish', 'yarn npm publish', 'npm --silent publish', 'npm --registry https://r.invalid publish',
  'npm --foo bar publish', 'npm --foo bar version minor', 'pnpm --foo bar dist-tag rm x beta', 'npm dist-tag add x@1 latest', 'npm-run-all foo inner', "npm-run-all 'lint:*'", 'git commit -m x',
  'git reset --hard', 'git -C sub tag v1', 'gh pr list && gh release create v1', 'changeset publish', 'npm --prefix ../x run foo',
  'npm run -w a foo', '$npm_execpath run foo', 'npm run undeclared-one', 'npm run pc',
];

function project() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-friction-')));
  const ws = join(root, 'proj');
  const home = join(root, 'home');
  for (const d of [ws, join(ws, 'src'), join(ws, 'logs'), join(ws, 'pkg'), join(root, 'elsewhere'), join(home, '.ssh')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(ws, 'src', 'a.mjs'), 'a\n');
  writeFileSync(join(ws, 'logs', 'run.log'), 'running\n');
  writeFileSync(join(ws, 'ok.mjs'), 'ok\n');
  writeFileSync(join(ws, '.env'), 'TOKEN=x\n');
  const scripts = {
    test: 'node --test', 'test:unit': 'node --test src', foo: 'node ok.mjs', chain: 'npm run foo && node ok.mjs',
    sneaky: 'npm publish', tagit: 'npm dist-tag add x@1 latest', pusher: 'git push origin main', ghrel: 'gh release create v1',
    cs: 'changeset version', bumpit: 'node ok.mjs', 'ship-release': 'node ok.mjs', wrapper: 'npm run inner', inner: 'git tag v1',
    viahook: 'node ok.mjs', previahook: 'git push', ghost: 'npm run nowhere', d0: 'npm run d1', d1: 'npm run d2', d2: 'npm run d3', d3: 'npm run d4', d4: 'node ok.mjs',
    nv: 'npm version patch',
    'check:version': 'node ok.mjs', 'version:check': 'node ok.mjs',
    ...Object.fromEntries(BODIES_RUN.map((b, i) => [`r${i}`, b])),
    ...Object.fromEntries(BODIES_PARK.map((b, i) => [`p${i}`, b])),
    pc: 'node ok.mjs', postpc: 'git push',
  };
  writeFileSync(join(ws, 'package.json'), JSON.stringify({ name: 'proj', scripts }));
  writeFileSync(join(ws, 'pkg', 'package.json'), JSON.stringify({ name: 'pkg', scripts: { foo: 'node x.mjs' } }));
  writeFileSync(join(root, 'elsewhere', 'package.json'), JSON.stringify({ name: 'e', scripts: { foo: 'node x.mjs' } }));
  return { ws, ctx: { workspace: ws, cwd: ws, env: { ...process.env, HOME: home }, stateDir: join(root, 'state') } };
}

const P = project();

// (a) and (e): wait loops and `date` read; `;` may end commands before the first `cd`.
const READS = [
  'until grep -q done logs/run.log; do sleep 30; done',
  `until grep -qE "done x|# exit" ${P.ws}/logs/run.log; do sleep 30; done`,
  'until test -f logs/run.log; do sleep 5; done',
  'while grep -q running logs/run.log; do sleep 2; done',
  'until grep -q done logs/run.log; do sleep 1; tail -1 logs/run.log; done',
  'date -u +%H:%M; cd src && ls *.mjs',
  'date; cd src && ls',
  'date', 'date -u', 'date -R', 'date +%s',
  'cat src/a.mjs; date -u',
];
const NOT_READS = [
  'while ! grep -q done logs/run.log; do sleep 5; done',
  'until rm -rf src; do sleep 1; done',
  'until test -f x; do rm -rf src; done',
  'until grep -q x $(cat logs/run.log); do sleep 1; done',
  'until grep -q x `cat logs/run.log`; do sleep 1; done',
  'until test -f x; do node ok.mjs; done',
  'until test -f x; do echo hi > out.txt; done',
  'until test -f x; do sleep 1; done > out.txt',
  'while true; do while true; do ls; done; done',
  'while true; do for f in a; do ls; done; done',
  'until grep -q x /etc/hosts; do sleep 1; done',
  'until cat .env; do sleep 1; done',
  'until test -f x; do sleep 1; done &',
  'date; cd src; ls', 'ls || cd src && ls', 'ls | cd src && ls',
  'date -s 2020-01-01', 'date 0101000020', 'date --set=now',
  'sleep $(echo 1)', 'sleep 1; git push',
];

test('(a)(e) wait loops over reads, plain date and a ; before cd are plain reads; writes, programs and expansions are not', () => {
  for (const cmd of READS) assert.equal(isPlainRead(cmd, P.ctx), true, cmd);
  for (const cmd of NOT_READS) assert.equal(isPlainRead(cmd, P.ctx), false, cmd);
  assert.deepEqual(readSteps('until test -f logs/run.log; do sleep 5; done', P.ctx)?.map((s) => s.words.join(' ')), ['test -f logs/run.log', 'sleep 5']);
  assert.deepEqual(readSteps('date; cd src && ls *.mjs', P.ctx)?.map((s) => s.words.join(' ')), ['date', 'cd src', 'ls a.mjs'], 'a glob after cd expands in that folder');
});

test('(a) a refused read stays refused inside a loop: secrets are refused before any reading by meaning', () => {
  assert.equal(classify('until cat .env; do sleep 1; done', P.ctx).tier, 'refused');
  assert.equal(classify('until rm -rf src; do sleep 1; done', P.ctx).tier, 'X');
});

// (b) the project's declared scripts run under the project's own trust; release-shaped ones park.
const RUN = [
  'npm test', 'npm test -- --watch=false', 'npm run foo', 'npm run foo -- src/a.mjs', 'npm run test:unit -- --grep x',
  'npm run-script foo', 'npm --prefix pkg run foo', 'npm run chain', 'npm run d1',
];
const PARKS = [
  'npm run', 'npm install', 'npm ci', 'npm exec x', 'npm link', 'npm publish', 'npm version patch',
  'npm --prefix ../elsewhere run foo', 'npm run undeclared', 'npm run sneaky', 'npm run tagit', 'npm run pusher',
  'npm run ghrel', 'npm run cs', 'npm run bumpit', 'npm run ship-release', 'npm run wrapper', 'npm run viahook',
  'npm run ghost', 'npm run d0', 'npm run nv', 'npm run foo -- ../elsewhere/x', 'npm run foo > out.txt', 'npm run foo -g',
  'npm run foo; rm -rf src',
];

test('(b) npm test and declared npm scripts run; undeclared, release-shaped, outside and unresolvable ones park', () => {
  for (const cmd of RUN) assert.equal(classify(cmd, P.ctx).tier, 'run', cmd);
  for (const cmd of PARKS) {
    const t = classify(cmd, P.ctx).tier;
    assert.ok(t === 'X' || t === 'held', `${cmd} reads as ${t}`);
  }
});

test('(b) a script body runs unless its manager subcommand or any whole word publishes, versions or moves a dist-tag, or it calls a release', () => {
  BODIES_RUN.forEach((b, i) => assert.equal(classify(`npm run r${i}`, P.ctx).tier, 'run', b));
  BODIES_PARK.forEach((b, i) => assert.equal(classify(`npm run p${i}`, P.ctx).tier, 'X', b));
  assert.equal(classify('npm run check:version', P.ctx).tier, 'run', 'a check named after the version is a check');
});

// ---- through the hooks ------------------------------------------------------------------------------------------

const CONV = 'conv-test-0001';
const stop = (ws, env) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
const reason = (r) => r.json?.reason ?? '';
const WAIT = '> Status: approved\n\n- [x] 1. one\n- [ ] 2. two\n  BLOCKED: waiting\n';
const OPEN = '> Status: approved\n\n- [x] 1. one\n- [ ] 2. two\n- [ ] 3. three\n';

function setup(plan, extra = {}) {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'p.md'), plan);
  for (const [name, body] of Object.entries(extra)) {
    mkdirSync(join(ws.dir, name, '..'), { recursive: true });
    writeFileSync(join(ws.dir, name), body);
  }
  turn(ws, env, 'lit start plans/p.md', 0);
  return { env, ws };
}
function park(ws, command) {
  mkdirSync(join(ws.dir, '.litgravity', 'ledger'), { recursive: true });
  appendFileSync(join(ws.dir, '.litgravity', 'ledger', `${CONV}.jsonl`), `${JSON.stringify({ ts: `${Date.now()}-${Math.random()}`, kind: 'park', command, cwd: ws.dir })}\n`);
}
const say = (r) => r;
const readRun = (ws, env) => JSON.parse(readFileSync(sessionPath(ws.dir, CONV, env).replace(/\.json$/, '.run.json'), 'utf8'));

test('(c) parseAnswer reads lit clear and lit 비우기 as the whole prompt only', () => {
  assert.deepEqual(parseAnswer('lit clear'), { word: 'clear' });
  assert.deepEqual(parseAnswer('  LIT clear '), { word: 'clear' });
  assert.deepEqual(parseAnswer('lit 비우기'), { word: 'clear' });
  assert.equal(parseAnswer('lit clear the cache'), null);
  assert.equal(parseAnswer('please lit clear'), null);
  assert.deepEqual(parseAnswer('lit deny'), { word: 'deny' }, 'lit deny is unchanged');
});

test('(c) lit clear drops every parked step, held ones too, refuses nothing, and the same step can be parked again', () => {
  const { env, ws } = setup(OPEN);
  park(ws, 'time touch held.txt');
  park(ws, 'git push origin main');
  say(stop(ws, env));
  const out = injected(turn(ws, env, 'lit clear', 10));
  assert.match(out, /`lit clear` cleared 2 parked steps; none ran and none is refused\./);
  const run = readRun(ws, env);
  assert.deepEqual(run.parked, []);
  assert.deepEqual(run.denied, [], 'nothing is added to the refused list');
  park(ws, 'git push origin main');
  const again = reason(stop(ws, env));
  assert.doesNotMatch(again, /refused for this run/);
  assert.match(again, /parked as X/);
  assert.equal(readRun(ws, env).parked.length, 1);
});

test('(c) lit 비우기 works too, and with no run open lit clear says it cleared 0', () => {
  const { env, ws } = setup(WAIT);
  park(ws, 'git push origin main');
  say(stop(ws, env));
  assert.match(injected(turn(ws, env, 'lit 비우기', 10)), /`lit clear` cleared 1 parked step;/);
  const { env: env2 } = sandbox();
  const ws2 = workspace();
  assert.match(injected(turn(ws2, env2, 'lit clear', 0)), /`lit clear` cleared 0 parked steps/);
});

test('(c) the inbox names lit clear right after lit deny, and a full list names it next to lit deny', () => {
  const { env, ws } = setup(WAIT, { 'w.mjs': 'process.exit(0);\n' });
  for (let i = 0; i < 18; i += 1) park(ws, `node w.mjs f${i} 2>&1`);
  const text = reason(say(stop(ws, env)));
  const answers = text.slice(text.indexOf('Answer with one of:\n')).split('\n').filter((l) => l.startsWith('  '));
  const deny = answers.findIndex((l) => /^ {2}`lit deny` /.test(l));
  assert.ok(deny >= 0, text);
  assert.match(answers[deny + 1], /^ {2}`lit clear` +empties the list without refusing anything; the same steps may be parked again$/);
  const open = setup(OPEN, { 'w.mjs': 'process.exit(0);\n' });
  for (let i = 0; i < 18; i += 1) park(open.ws, `node w.mjs f${i} 2>&1`);
  const note = reason(stop(open.ws, open.env));
  assert.match(note, /`lit deny` drops them, and after that these commands can be tried again\. `lit clear` empties the list without refusing them\./);
});

test('(d) with every list full, reads, the project\'s scripts, a wait loop and a ; read chain still run', () => {
  const pkg = JSON.stringify({ name: 'p', scripts: { test: 'node --test', foo: 'node ok.mjs' } });
  const extra = { 'package.json': pkg, 'ok.mjs': 'ok\n', 'logs/run.log': 'x\n' };
  for (let i = 0; i < 32; i += 1) extra[`f${i}.txt`] = 'x\n';
  const { env, ws } = setup(OPEN, extra);
  for (let i = 0; i < 32; i += 1) park(ws, `git add f${i}.txt`);
  for (let i = 0; i < 16; i += 1) park(ws, `git push origin b${i}`);
  for (let i = 0; i < 32; i += 1) park(ws, `time touch h${i}.txt`);
  say(stop(ws, env));
  const run = readRun(ws, env);
  assert.equal(run.parked.filter((s) => s.tier === 'B').length, 32);
  assert.equal(run.parked.filter((s) => s.tier === 'X').length, 16);
  assert.equal(run.parked.filter((s) => s.held).length, 32);
  const free = ['cat ok.mjs', 'ls', 'git status', 'node ok.mjs', 'npm test', 'npm run foo', 'until test -f logs/run.log; do sleep 1; done', 'cat ok.mjs; ls'];
  for (const cmd of free) park(ws, cmd);
  park(ws, 'git push origin late');
  const text = reason(stop(ws, env));
  for (const cmd of free) assert.match(text, new RegExp(`not parked: \`${cmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\``), cmd);
  assert.match(text, /did not run `git push origin late`: 16 irreversible commands already wait/);
});
