import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, runHook, basePayload, turn, injected, modelStep, PLUGIN } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { proposeGoal, proposeLoopGoal, readGoalRecord } from '../plugin/hooks/lib/goal.mjs';
import { readStack } from '../plugin/hooks/lib/workflow-stack.mjs';

// Row 27: go, lit approve, lit deny and lit cancel do what they say. Every case runs the real hooks (PreInvocation for
// the typed word, PostToolUse for the goal-propose step, Stop for the inbox), as agy would.

const CONV = 'conv-test-0001';
const OTHER = 'conv-test-0002';
const SCRIPT = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs');
const fail = () => ({ status: 1, signal: null, error: null });
const START_ONLY = '# Plan\n\n- [ ] 1. one\n- [ ] 2. two\n';
const OFFERED = '# Plan\n\n- [ ] 1. one\n\n## Done when\n- check: `node --test test/a.test.mjs`\n';
const NATIVE = `# Plan\n\ngoal: native\n\n- [ ] 1. one\n\n## Done when\n- check: \`node --test test/a.test.mjs\`\n`;

function project(planText, { dir = 'plans', name = 'p.md' } = {}) {
  const ws = workspace();
  mkdirSync(join(ws.dir, dir), { recursive: true });
  writeFileSync(join(ws.dir, dir, name), planText);
  return ws;
}
const frames = (ws, env, conv = CONV) => readStack(ws.dir, conv, env).frames;
// An open start-work frame: active and not marked done (a cancel marks it done, as the stack's other closes do).
const startWorkFrame = (ws, env, conv = CONV) => frames(ws, env, conv).find((f) => f.skill === 'start-work' && f.status === 'active' && !f.done);
const runFile = (dir, env, conv = CONV) => sessionPath(dir, conv, env).replace(/\.json$/u, '.run.json');
const readRunFile = (dir, env, conv = CONV) => JSON.parse(readFileSync(runFile(dir, env, conv), 'utf8'));
const stop = (ws, env, extra = {}) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, ...extra }), env);
const reason = (r) => r.json?.reason ?? '';
const routeOf = (dir, env, conv = CONV) => { try { return JSON.parse(readFileSync(sessionPath(dir, conv, env), 'utf8')).route ?? null; } catch { return null; } };
function park(ws, command, cwd = ws.dir, conv = CONV) {
  mkdirSync(join(ws.dir, '.litgravity', 'ledger'), { recursive: true });
  appendFileSync(join(ws.dir, '.litgravity', 'ledger', `${conv}.jsonl`), `${JSON.stringify({ ts: `${Date.now()}-${Math.random()}`, kind: 'park', command, cwd })}\n`);
}

// ---- go ----------------------------------------------------------------------------------------------------------

test('go answers the waiting start question exactly as yes: the run starts, the question is used up, no offered goal is armed', () => {
  const { env } = sandbox();
  const ws = project(OFFERED);
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', conversationId: CONV });
  const text = injected(turn(ws, env, 'go', 0));
  assert.match(text, /LIT IGNITED · start-work/u);
  assert.match(text, /The user approved plans\/p\.md with `go`: this is the typed approval for start-work/u);
  assert.match(text, /Plan approved: start-work runs plans\/p\.md now\. No goal is set\./u);
  assert.ok(startWorkFrame(ws, env), 'the start-work frame is on the stack');
  assert.equal(readGoalRecord(ws.dir, 'consent'), null, 'the question is used up');
  assert.equal(readGoalRecord(ws.dir, 'owner'), null, 'go never arms the goal on offer; that takes yes goal');
});

test('go to a goal: native question does what yes does there (starts and arms that goal)', () => {
  const { env } = sandbox();
  const ws = project(NATIVE);
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', conversationId: CONV });
  const text = injected(turn(ws, env, 'ㄱㄱ', 0));
  assert.match(text, /LIT IGNITED · start-work/u);
  assert.match(text, /Goal armed by LitGravity: Every row in plans\/p\.md/u);
  assert.ok(readGoalRecord(ws.dir, 'owner'));
});

test('go answers on a later turn of the same conversation (agy keeps the conversation id through a compaction)', () => {
  const { env } = sandbox();
  const ws = project(START_ONLY);
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', conversationId: CONV });
  const steps = [];
  for (let i = 1; i < 40; i += 1) steps.push(modelStep(i, `summary part ${i}`));
  writeFileSync(ws.transcript, `${steps.join('\n')}\n`);
  assert.match(injected(turn(ws, env, 'go', 40)), /The user approved plans\/p\.md with `go`/u);
});

test('go answers a question goal-propose asked from a nested folder (the step\'s Cwd or a leading cd)', () => {
  for (const form of ['cwd-field', 'cd-chain']) {
    const { env } = sandbox();
    const ws = project(START_ONLY, { dir: join('sub', 'plans') });
    const sub = join(ws.dir, 'sub');
    proposeGoal({ workspace: sub, plan: 'plans/p.md' });
    const args = form === 'cwd-field'
      ? { CommandLine: `node ${SCRIPT} plans/p.md`, Cwd: sub }
      : { CommandLine: `cd sub && node "${SCRIPT}" plans/p.md` };
    runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'run_command', args } }), env);
    const text = injected(turn(ws, env, 'go', 2));
    assert.match(text, /The user approved sub\/plans\/p\.md with `go`/u, form);
    assert.equal(startWorkFrame(ws, env)?.ref?.plan, 'sub/plans/p.md', form);
    assert.match(reason(stop(ws, env)), /sub\/plans\/p\.md has 2 open rows/u, `${form}: the turn-end driver runs the nested plan`);
  }
});

test('a refused start keeps the question, so the same answer works once the reason is gone', () => {
  const { env } = sandbox();
  const ws = project(START_ONLY);
  writeFileSync(join(ws.dir, 'plans', 'q.md'), START_ONLY);
  turn(ws, env, 'lit start plans/q.md', 0);
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', conversationId: CONV });
  for (const word of ['go', 'yes']) {
    const text = injected(turn(ws, env, word, word === 'go' ? 2 : 4));
    assert.match(text, /Plan not started and no goal set: a start-work run is already active in this conversation\./u, word);
    assert.ok(readGoalRecord(ws.dir, 'consent'), `${word}: the question is still waiting`);
  }
});

test('9.203: a yes starts the next plan when this conversation\'s earlier run has every row ticked and was never closed', () => {
  const { env } = sandbox();
  const ws = project(START_ONLY);
  writeFileSync(join(ws.dir, 'plans', 'q.md'), START_ONLY);
  turn(ws, env, 'lit start plans/q.md', 0);
  writeFileSync(join(ws.dir, 'plans', 'q.md'), '# Plan\n\n- [x] 1. one\n- [x] 2. two\n'); // the host died before the closing Stop
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', conversationId: CONV });
  const text = injected(turn(ws, env, 'yes', 2));
  assert.doesNotMatch(text, /already active/u);
  assert.match(text, /LIT IGNITED · start-work/u);
  assert.equal(startWorkFrame(ws, env)?.ref?.plan, 'plans/p.md', 'the next plan runs, the finished one is closed');
});

test('go with nothing waiting starts nothing and hands one line naming the plan to type', () => {
  const { env } = sandbox();
  const ws = project(START_ONLY, { name: 'next.md' });
  const text = injected(turn(ws, env, 'go', 0));
  assert.match(text, /no plan is waiting for approval[^\n]*type `lit start plans\/next\.md`/u);
  assert.equal(startWorkFrame(ws, env), undefined, 'nothing started');
  assert.notEqual(routeOf(ws.dir, env), 'start-work');
  const bare = workspace();
  assert.match(injected(turn(bare, env, 'go', 0)), /no plan is waiting for approval[^\n]*lit plan/u, 'no plan at all: says how to get one');
});

test('go never answers another conversation\'s question, an expired one, or a lit-loop goal question', () => {
  const { env } = sandbox();
  const theirs = project(START_ONLY);
  proposeGoal({ workspace: theirs.dir, plan: 'plans/p.md', conversationId: OTHER });
  assert.doesNotMatch(injected(turn(theirs, env, 'go', 0)), /LIT IGNITED · start-work/u);
  assert.ok(readGoalRecord(theirs.dir, 'consent'), 'the other conversation\'s question is untouched');
  const old = project(START_ONLY);
  proposeGoal({ workspace: old.dir, plan: 'plans/p.md', conversationId: CONV, now: Date.now() - 121 * 60_000 });
  assert.doesNotMatch(injected(turn(old, env, 'go', 0)), /LIT IGNITED · start-work/u, 'an expired question starts nothing');
  const loop = project(START_ONLY);
  writeFileSync(join(loop.dir, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  proposeLoopGoal({ workspace: loop.dir, check: 'npm test', objective: 'fix the parser', conversationId: CONV });
  turn(loop, env, 'go', 0);
  assert.equal(readGoalRecord(loop.dir, 'owner'), null, 'go arms no lit-loop goal');
});

// ---- lit approve / lit approve x ----------------------------------------------------------------------------------

const LOGGER = { 'log.mjs': "import { appendFileSync } from 'node:fs';\nappendFileSync('order.log', `${process.argv[2]}\\n`);\n" };
const WAITING = '> Status: approved\n\n- [x] 1. one\n- [ ] 2. two\n  BLOCKED: waiting\n';

function runSetup(plan, files = {}) {
  const { env } = sandbox();
  const ws = project(plan);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(ws.dir, name), body);
  turn(ws, env, 'lit start plans/p.md', 0);
  return { env, ws };
}

test('lit approve x runs the listed steps in the order they were parked, and the inbox says so', () => {
  const { env, ws } = runSetup(WAITING, LOGGER);
  for (const word of ['first', 'second', 'third']) park(ws, `node log.mjs ${word} > /dev/null`);
  const inbox = reason(stop(ws, env));
  assert.match(inbox, /in the order they were parked/u);
  const r = injected(turn(ws, env, 'lit approve x', 10));
  assert.match(r, /ran 3 of 3 listed \[X\] steps/u);
  assert.equal(readFileSync(join(ws.dir, 'order.log'), 'utf8'), 'first\nsecond\nthird\n');
});

test('a step of that tier parked after the shown list: nothing runs and the list is drawn again', () => {
  const { env, ws } = runSetup(WAITING, LOGGER);
  park(ws, 'node log.mjs early > /dev/null');
  stop(ws, env);
  park(ws, 'node log.mjs late > /dev/null');
  const r = injected(turn(ws, env, 'lit approve x', 10));
  assert.match(r, /ran nothing: 1 \[X\] step was parked after the list you answered/u);
  assert.match(r, /LitGravity start-work inbox for plans\/p\.md[\s\S]*`node log\.mjs late > \/dev\/null`[\s\S]*`node log\.mjs early > \/dev\/null`/u, 'the list is drawn again, newest first');
  assert.equal(existsSync(join(ws.dir, 'order.log')), false, 'nothing ran');
  const again = injected(turn(ws, env, 'lit approve x', 12));
  assert.match(again, /ran 2 of 2 listed \[X\] steps/u, 'the redrawn list is the one an answer runs');
  assert.equal(readFileSync(join(ws.dir, 'order.log'), 'utf8'), 'early\nlate\n');
});

test('a step whose named file changed since parking is dropped unrun and named; an earlier step of the same list does not stale a later one', () => {
  const { env, ws } = runSetup(WAITING, {
    ...LOGGER,
    'data.txt': 'one\n',
    'shared.txt': 'start\n',
    'touch-shared.mjs': "import { appendFileSync } from 'node:fs';\nappendFileSync('shared.txt', 'more\\n');\n",
    'gen.mjs': "process.stdout.write('made\\n');\n",
  });
  park(ws, 'node log.mjs data data.txt > /dev/null');
  park(ws, 'node touch-shared.mjs > /dev/null');
  park(ws, 'node log.mjs shared shared.txt > /dev/null');
  park(ws, 'node gen.mjs > out.txt');
  stop(ws, env);
  writeFileSync(join(ws.dir, 'data.txt'), 'one changed\n');
  writeFileSync(join(ws.dir, 'out.txt'), 'appeared\n');
  const r = injected(turn(ws, env, 'lit approve x', 10));
  assert.match(r, /dropped 2 stale steps, not run/u);
  assert.match(r, /`node log\.mjs data data\.txt > \/dev\/null` \(`data\.txt`\)/u);
  assert.match(r, /`node gen\.mjs > out\.txt` \(`out\.txt`\)/u);
  assert.equal(readFileSync(join(ws.dir, 'order.log'), 'utf8'), 'shared\n', 'only the step whose file changed before the answer was dropped');
  assert.equal(readFileSync(join(ws.dir, 'out.txt'), 'utf8'), 'appeared\n', 'the redirect destination was not overwritten');
  assert.deepEqual(readRunFile(ws.dir, env).parked, [], 'dropped steps leave the inbox');
});

test('a park line written by ledger-append records the files it names at park time', () => {
  const { env, ws } = runSetup(WAITING, { 'data.txt': 'one\n' });
  const script = join(PLUGIN, 'skills', 'start-work', 'scripts', 'ledger-append.mjs');
  const r = spawnSync(process.execPath, [script, '--conversation', CONV, '--kind', 'park', '--command', 'node log.mjs x data.txt > made.txt', '--workspace', ws.dir], { cwd: ws.dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const line = readFileSync(join(ws.dir, '.litgravity', 'ledger', `${CONV}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).find((e) => e.kind === 'park');
  const real = realpathSync(ws.dir);
  const paths = line.targets.map((t) => t.path.replace(real, '').replace(ws.dir, ''));
  assert.deepEqual(paths.sort(), ['/data.txt', '/made.txt'].sort());
  assert.equal(line.targets.find((t) => t.path.endsWith('made.txt')).absent, true);
  writeFileSync(join(ws.dir, 'data.txt'), 'changed after parking, before the Stop\n');
  stop(ws, env);
  assert.match(injected(turn(ws, env, 'lit approve x', 10)), /dropped 1 stale step, not run/u, 'staleness counts from the park line, not from the Stop');
});

test('with no run open, lit approve, lit approve x and lit deny start nothing and say in one line that nothing is parked', () => {
  const { env } = sandbox();
  const ws = workspace();
  const cases = [['lit approve', /`lit approve` ran nothing: nothing is parked/u], ['lit approve x', /`lit approve x` ran nothing: nothing is parked/u], ['lit deny', /`lit deny` cleared 0 parked steps/u]];
  let step = 0;
  for (const [word, line] of cases) {
    const text = injected(turn(ws, env, word, step += 2));
    assert.match(text, line, word);
    assert.match(text, /no start-work run is open in this conversation/u, word);
    assert.doesNotMatch(text, /typed approval|Proceed with the work|LIT IGNITED/u, word);
    assert.notEqual(routeOf(ws.dir, env), 'start-work', word);
    assert.equal(startWorkFrame(ws, env), undefined, word);
  }
});

test('lit deny says how many steps it cleared, with the right plural, also 0', () => {
  const { env, ws } = runSetup(WAITING, LOGGER);
  park(ws, 'node log.mjs a > /dev/null');
  park(ws, 'node log.mjs b > /dev/null');
  stop(ws, env);
  assert.match(injected(turn(ws, env, 'lit deny', 10)), /`lit deny` dropped 2 parked steps/u);
  assert.match(injected(turn(ws, env, 'lit deny', 12)), /`lit deny` dropped 0 parked steps/u);
  park(ws, 'node log.mjs c > /dev/null');
  stop(ws, env);
  assert.match(injected(turn(ws, env, 'lit deny', 14)), /`lit deny` dropped 1 parked step;/u);
});

// ---- lit cancel ---------------------------------------------------------------------------------------------------

test('lit cancel closes this conversation\'s run, empties its inbox and says so in one line; the driver is quiet after', () => {
  const { env, ws } = runSetup(WAITING, LOGGER);
  park(ws, 'node log.mjs a > /dev/null');
  park(ws, 'node log.mjs b > /dev/null');
  stop(ws, env);
  const text = injected(turn(ws, env, 'lit cancel', 10));
  assert.match(text, /LitGravity start-work cancelled the run of `plans\/p\.md`: 2 parked steps were cleared, none ran/u);
  const run = readRunFile(ws.dir, env);
  assert.deepEqual(run.parked, []);
  assert.equal(run.completed, true);
  assert.equal(routeOf(ws.dir, env), null);
  assert.equal(startWorkFrame(ws, env), undefined, 'the start-work frame is closed');
  assert.equal(reason(stop(ws, env)), '', 'no inbox, no push after the cancel');
  assert.equal(existsSync(join(ws.dir, 'order.log')), false);
});

test('lit cancel from another conversation: refused while the owner is live (S15), closes the run once it sat idle 2 hours', () => {
  const { env, ws } = runSetup(WAITING, LOGGER);
  park(ws, 'node log.mjs a > /dev/null');
  stop(ws, env);
  const other = { dir: ws.dir, transcript: join(ws.dir, 'other.jsonl') };
  assert.match(injected(turn(other, env, 'lit cancel', 0, { conversationId: OTHER })), /belongs to another conversation/u);
  assert.notEqual(readRunFile(ws.dir, env).completed, true);
  const old = new Date(Date.now() - 125 * 60_000);
  const sessions = dirname(sessionPath(ws.dir, CONV, env));
  for (const name of readdirSync(sessions).filter((n) => n.startsWith(`${CONV}.`))) utimesSync(join(sessions, name), old, old);
  utimesSync(join(ws.dir, '.litgravity', 'ledger', `${CONV}.jsonl`), old, old);
  const text = injected(turn(other, env, 'lit cancel', 1, { conversationId: OTHER }));
  assert.match(text, /cancelled the run of `plans\/p\.md` \(another conversation's run\): 1 parked step was cleared, none ran/u);
  assert.equal(readRunFile(ws.dir, env).completed, true);
  assert.equal(reason(stop(ws, env)), '', 'the owner\'s driver is quiet');
});

test('lit cancel from a conversation opened in a nested folder finds the run in the folder above', () => {
  const { env, ws } = runSetup(WAITING, LOGGER);
  park(ws, 'node log.mjs a > /dev/null');
  stop(ws, env);
  const sub = join(ws.dir, 'sub');
  mkdirSync(sub);
  const nested = { dir: sub, transcript: join(sub, 'nested.jsonl') };
  const text = injected(turn(nested, env, 'lit cancel', 0));
  assert.match(text, /cancelled the run of `plans\/p\.md` in `[^`]+`: 1 parked step was cleared, none ran/u);
  assert.equal(readRunFile(ws.dir, env).completed, true);
});

test('lit cancel also closes the goal armed for the run and hands the user the /goal clear line', () => {
  const { env } = sandbox();
  const ws = project(NATIVE);
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', conversationId: CONV });
  turn(ws, env, 'yes', 0);
  assert.ok(readGoalRecord(ws.dir, 'owner'));
  const text = injected(turn(ws, env, 'lit cancel', 2));
  assert.match(text, /cancelled the run of `plans\/p\.md`: 0 parked steps were cleared, none ran\. Goal cleared by lit cancel: Every row in plans\/p\.md[^\n]*type \/goal clear\./u);
  assert.equal(readGoalRecord(ws.dir, 'owner'), null);
});

test('lit cancel with no run open says in one line where it looked and closes nothing', () => {
  const { env } = sandbox();
  const ws = workspace();
  const text = injected(turn(ws, env, 'lit cancel', 0));
  assert.match(text, /no run is open in [^\n]+ or the folders above it[^\n]*so nothing was closed/u);
  assert.equal(text.trim().split('\n').filter((l) => /nothing was closed/u.test(l)).length, 1);
});
