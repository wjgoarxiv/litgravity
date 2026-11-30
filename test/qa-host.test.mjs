import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, agyCalls, sandbox } from './helpers.mjs';

// scripts/qa-host.mjs drives the real agy. These tests never start a host: they read its --dry plan, its argument errors,
// its verdict rules over evidence shaped like the live runs (plain-text stdout, no hook trace, the product's own ledger in
// the workspace, and how each turn ended), and a stand-in for agy (test/fixtures/fake-agy-qa.mjs) for the --live flow.

// QA_HOST_SCRIPT points these tests at another copy of the script. It exists so a finding about a judging rule can be shown
// failing: copy the script, put the old rule back, and run this file against the copy. Unset, the tracked script is tested.
const SCRIPT = process.env.QA_HOST_SCRIPT || join(ROOT, 'scripts', 'qa-host.mjs');
const FAKE_QA = join(ROOT, 'test', 'fixtures', 'fake-agy-qa.mjs');
chmodSync(FAKE_QA, 0o755);
const IDS = ['bare-lit', 'lit-loop', 'plan-start-park', 'review-work', 'litgoal', 'skill-plan', 'suggest'];
const TOKEN = ['sk', 'x'.repeat(24)].join('-');

const made = [];
after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
const tmp = (prefix = 'litgravity-qa-test-') => { const dir = mkdtempSync(join(tmpdir(), prefix)); made.push(dir); return dir; };
const sandboxed = () => { const s = sandbox(); made.push(s.home); return s; };

function run(args, extraEnv = {}) {
  const { env } = sandboxed();
  const cwd = tmp('litgravity-qa-cwd-');
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, env: { ...env, ...extraEnv }, encoding: 'utf8' });
  return { ...r, cwd, env };
}

test('--dry prints the plan as JSON with all seven scenarios, exits 0, starts no host and writes nothing', () => {
  const r = run(['--dry']);
  assert.equal(r.status, 0, r.stderr);
  const plan = JSON.parse(r.stdout);
  assert.equal(plan.product, 'litgravity');
  assert.equal(plan.host, 'Antigravity CLI');
  assert.equal(plan.hostCommand, 'agy');
  assert.equal(plan.budget, 12);
  assert.deepEqual(plan.scenarios.map((s) => s.id), IDS);
  for (const s of plan.scenarios) {
    assert.ok(['live', 'live-partial'].includes(s.kind), `${s.id}: kind ${s.kind}`);
    assert.ok(Number.isInteger(s.turns) && s.turns >= 1, `${s.id}: turns`);
    assert.ok(Array.isArray(s.command) && s.command.length === s.turns && s.command.every((c) => c.startsWith('agy -p ')), `${s.id}: one agy -p line per turn`);
    assert.ok(typeof s.proof === 'string' && s.proof.length > 20, `${s.id}: proof`);
    assert.ok(typeof s.seed === 'string' && s.seed.length > 10, `${s.id}: says what the workspace is seeded with`);
    if (s.kind !== 'live') assert.ok(typeof s.hostLimit === 'string' && s.hostLimit.length > 20, `${s.id}: names the host limit`);
  }
  assert.ok(plan.scenarios.reduce((n, s) => n + s.turns, 0) <= plan.budget, 'the default budget covers every scenario once');
  assert.deepEqual(readdirSync(r.cwd), [], 'nothing written in the working folder');
  assert.deepEqual(agyCalls(r.env), [], 'agy was never started');
  assert.deepEqual(plan.hud.surfaces, ['statusline', 'card']);
});

test('--dry says plainly what a live run touches: the real home, the state agy lets the hooks write, the probes, the inbox call, the seeding and --rejudge', () => {
  const { live, rejudge, scenarios, hud } = JSON.parse(run(['--dry']).stdout);
  assert.match(live.realHome, /signed-in account's real home folder/);
  assert.match(live.hookState, /drops XDG_STATE_HOME and LITGRAVITY_HOOK_TRACE/);
  assert.match(live.hookState, /real state and data folders/);
  assert.match(live.hookState, /one-time extensions notice/);
  assert.deepEqual(live.preflight, ['agy -p "/hooks"', 'agy -p "/skills"', 'agy -p "/agents"']);
  assert.match(live.preflightNote, /not counted/);
  assert.match(live.verdicts, /timed out/);
  assert.match(live.inbox, /litgravity inbox --json/);
  assert.match(live.saved, /secret masks/);
  assert.match(rejudge.command, /--rejudge <out-dir>/);
  assert.match(rejudge.effect, /starts no host/);
  assert.match(hud.payload, /--payload <file>/);
  assert.match(scenarios.find((s) => s.id === 'suggest').seed, /data\.csv/);
  assert.match(scenarios.find((s) => s.id === 'plan-start-park').seed, /no hint to park it/);
});

test('--dry names the limits that are the host\'s and calls the rest the product\'s: parking is guidance, a skipped skill load and a missing suggestion record are FAIL', () => {
  const plan = JSON.parse(run(['--dry']).stdout);
  const byId = Object.fromEntries(plan.scenarios.map((s) => [s.id, s]));
  assert.match(byId['plan-start-park'].hostLimit, /run_command/);
  assert.match(byId['plan-start-park'].hostLimit, /guidance/);
  assert.doesNotMatch(byId['plan-start-park'].hostLimit, /write_file/, 'no stale claim that headless runs deny writes');
  assert.equal(byId['skill-plan'].kind, 'live');
  assert.match(byId['skill-plan'].proof, /skipped or failed load is FAIL/);
  assert.equal(byId.suggest.kind, 'live');
  assert.match(byId.suggest.proof, /D-GV5/);
  assert.doesNotMatch(byId['skill-plan'].command[0], /read cli\.mjs and say/, 'the prompt needs both skills');
});

test('bare-lit sends `lit` with a tiny concrete task, never the single word', () => {
  const plan = JSON.parse(run(['--dry', '--only', 'bare-lit']).stdout);
  assert.match(plan.scenarios[0].command[0], /^agy -p "lit \S.+"$/);
});

test('--live and --hud need --out; a bad flag, budget or scenario id is a usage error (exit 2) before any host starts', () => {
  for (const args of [['--live'], ['--hud'], ['--live', '--out'], ['--nope'], ['--dry', '--budget', 'x'], ['--dry', '--budget', '0'], ['--dry', '--only', 'nope'], []]) {
    const r = run(args);
    assert.equal(r.status, 2, `${args.join(' ')} -> ${r.status} ${r.stderr}`);
    assert.match(r.stderr, /usage|--out|unknown|budget|scenario/i, args.join(' '));
    assert.deepEqual(agyCalls(r.env), [], 'agy was never started');
    assert.deepEqual(readdirSync(r.cwd), []);
  }
});

test('--dry --only narrows the plan to the named scenarios, in the table order', () => {
  const plan = JSON.parse(run(['--dry', '--only', 'suggest,bare-lit', '--budget', '3']).stdout);
  assert.deepEqual(plan.scenarios.map((s) => s.id), ['bare-lit', 'suggest']);
  assert.equal(plan.budget, 3);
});

// ---- the live flow against a stand-in for agy -----------------------------------------------------------------------------

function live(mode) {
  const out = tmp('litgravity-qa-out-');
  const work = tmp('litgravity-qa-work-');
  const r = run(['--live', '--out', out, '--work', work, '--only', 'bare-lit', '--budget', '2'], { LITGRAVITY_AGY_BIN: FAKE_QA, FAKE_QA_MODE: mode, FAKE_QA_TOKEN: TOKEN });
  return { ...r, out, work };
}

test('a live run against a clean turn: PASS from the ledger, every saved text masked, each turn\'s ledger range kept, and the temporary folders gone', () => {
  const r = live('ok');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^VERDICT bare-lit PASS /m);
  const meta = JSON.parse(readFileSync(join(r.out, 'bare-lit', 'turn-1.meta.json'), 'utf8'));
  assert.deepEqual(meta.ledgerRange, [0, 2]);
  assert.equal(meta.conversationFrom, 'ledger file name');
  const stdout = readFileSync(join(r.out, 'bare-lit', 'turn-1.stdout.txt'), 'utf8');
  assert.match(stdout, /LIT IGNITED/);
  for (const file of ['turn-1.stdout.txt', 'turn-1.meta.json', 'verdict.json', join('workspace-litgravity', 'handoff', 'auto.md')]) {
    assert.doesNotMatch(readFileSync(join(r.out, 'bare-lit', file), 'utf8'), new RegExp(TOKEN), `${file} holds the token`);
  }
  assert.match(readFileSync(join(r.out, 'bare-lit', 'workspace-litgravity', 'handoff', 'auto.md'), 'utf8'), /\[redacted\]|\[secret\]/);
  assert.ok(existsSync(join(r.out, 'preflight-hooks.txt')), 'the free probes ran first');
  assert.ok(existsSync(join(r.out, 'cleanup.json')));
  assert.deepEqual(readdirSync(r.work), [], 'every temporary workspace was removed');
});

test('a live run whose turn ends in a denial and exit 1 is FAIL even though the route line is in the ledger', () => {
  const r = live('fail');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^VERDICT bare-lit FAIL turn 1 exited 1/m);
  const stderr = readFileSync(join(r.out, 'bare-lit', 'turn-1.stderr.txt'), 'utf8');
  assert.doesNotMatch(stderr, new RegExp(TOKEN), 'stderr is masked too');
});

// ---- the verdict rules ---------------------------------------------------------------------------------------------

let rules = null;
const judge = (id, ev) => rules.judge(id, ev);

test('the script exports its verdict rules, masks and ledger reader without running anything on import', async () => {
  rules = await import(pathToFileURL(SCRIPT).href);
  for (const name of ['judge', 'readLedger', 'maskText', 'maskTree', 'judgeCapture']) assert.equal(typeof rules[name], 'function', name);
  assert.deepEqual(agyCalls(sandboxed().env), []);
});

test('maskText masks token shapes and secret assignments the way the product masks its ledger; plain text is untouched', () => {
  const assignment = ['API_TOKEN', 'only-a-test-value'].join('=');
  const masked = rules.maskText(`reply ${TOKEN} and ${assignment} then done`);
  assert.doesNotMatch(masked, new RegExp(TOKEN));
  assert.doesNotMatch(masked, /only-a-test-value/);
  assert.match(masked, /then done/);
  assert.equal(rules.maskText('hello from cli'), 'hello from cli');
});

test('maskTree rewrites a text file with a secret in place and leaves binaries and clean files alone', () => {
  const dir = tmp('litgravity-qa-mask-');
  mkdirSync(join(dir, 'sub'));
  writeFileSync(join(dir, 'sub', 'note.md'), `key ${TOKEN}\n`);
  writeFileSync(join(dir, 'clean.txt'), 'nothing here\n');
  const bin = Buffer.from([0, 1, 2, 115, 107, 45]);
  writeFileSync(join(dir, 'blob.bin'), bin);
  rules.maskTree(dir);
  assert.doesNotMatch(readFileSync(join(dir, 'sub', 'note.md'), 'utf8'), new RegExp(TOKEN));
  assert.equal(readFileSync(join(dir, 'clean.txt'), 'utf8'), 'nothing here\n');
  assert.deepEqual(readFileSync(join(dir, 'blob.bin')), bin);
});

const CONV = 'f1d692d9-ba58-4a73-bcf0-60b2d1de78e7';
const route = (r, how, extra = {}) => ({ kind: 'route', route: r, how, keyword: null, ...extra });
const tool = (name, path, extra = {}) => ({ kind: 'tool', tool: name, path, ...extra });
// A turn as the live run showed it: exit 0, plain-text stdout, the hook trace empty; `ledger` is the slice of the workspace
// ledger written during that turn.
const turn = (n, ledger = [], extra = {}) => ({ n, status: 0, signal: null, timedOut: false, spawnError: null, stderr: '', stdout: '🔥 LIT IGNITED · lit-loop\n\nwhat would you like to run?', trace: [], ledger, ...extra });
const evOf = (turns, extra = {}) => ({ turns, trace: turns.flatMap((t) => t.trace), ledger: turns.flatMap((t) => t.ledger), goal: {}, inbox: null, ...extra });
const hookLine = (marker, extra = {}) => ({ hook: 'pre-invocation', conversationId: CONV, invocationNum: 0, answered: ['injectSteps'], marker, ...extra });

test('the first live run: plain-text stdout, no hook trace, and the product ledger holds route lit-loop (confirm) and a SKILL.md read: PASS', () => {
  const t = turn(1, [route('lit-loop', 'confirm'), tool('read_file', '/home/qa/plugins/litgravity/skills/lit-loop/SKILL.md')]);
  const v = judge('bare-lit', evOf([t]));
  assert.equal(v.verdict, 'PASS', v.reason);
  assert.match(v.reason, /ledger/);
  assert.match(v.reason, /skill file read without an error/);
});

test('an errored tool line is not a load: the bare-lit reason claims no read, and a denied read of both skills never passes skill-plan', () => {
  const denied = tool('read_file', '/p/skills/lit-loop/SKILL.md', { error: 'permission denied' });
  const v = judge('bare-lit', evOf([turn(1, [route('lit-loop', 'confirm'), denied])]));
  assert.equal(v.verdict, 'PASS');
  assert.doesNotMatch(v.reason, /skill file read/);
  const planned = route('lit-loop', 'ignite', { plan: ['lit-loop', 'debugging', 'refactor'] });
  const both = ['debugging', 'refactor'].map((id) => tool('read_file', `/p/skills/${id}/SKILL.md`, { error: 'denied' }));
  const s = judge('skill-plan', evOf([turn(1, [planned, ...both])]));
  assert.equal(s.verdict, 'FAIL');
  assert.match(s.reason, /errored/);
});

test('the judge rests on host-side lines: a reply that says LIT IGNITED with no ledger line and no trace is FAIL, never PASS', () => {
  const v = judge('bare-lit', evOf([turn(1, [])]));
  assert.equal(v.verdict, 'FAIL');
  assert.match(v.reason, /no host-side proof/);
  assert.match(v.reason, /ledger/);
});

test('no output, no ledger and a sign-in text means BLOCKED with what the maintainer does; no output at all is BLOCKED too', () => {
  const signIn = judge('bare-lit', evOf([turn(1, [], { stdout: '', stderr: 'Please sign in to continue' })]));
  assert.equal(signIn.verdict, 'BLOCKED');
  assert.match(signIn.reason, /sign in/i);
  assert.equal(judge('bare-lit', evOf([turn(1, [], { stdout: '', stderr: '', status: 1 })])).verdict, 'BLOCKED');
});

test('a quota or payment text on stderr is BLOCKED even when the ledger has lines; an update notice that says "upgrade" is not', () => {
  const t = turn(1, [route('lit-loop', 'ignite')], { stderr: 'RESOURCE_EXHAUSTED: quota exceeded' });
  assert.equal(judge('bare-lit', evOf([t])).verdict, 'BLOCKED');
  const notice = turn(1, [route('lit-loop', 'ignite')], { stderr: 'A new version is available: upgrade with your package manager (subscription tier unchanged)' });
  assert.equal(judge('bare-lit', evOf([notice])).verdict, 'PASS');
});

test('cleanup removes only what the run made: a "shots" folder that was already in --work survives, the run\'s own shot folder does not', () => {
  const work = tmp('litgravity-qa-work-keep-');
  mkdirSync(join(work, 'shots'));
  writeFileSync(join(work, 'shots', 'keep.txt'), 'mine\n');
  const ctx = rules.makeContext({ work });
  const dir = rules.makeShotDir(ctx);
  assert.notEqual(dir, join(work, 'shots'));
  assert.ok(dir.startsWith(join(work, 'shots-')), dir);
  writeFileSync(join(dir, 'page.html'), '<html></html>');
  rules.cleanup(ctx, 'test');
  assert.ok(!existsSync(dir), 'its own shot folder is gone');
  assert.equal(readFileSync(join(work, 'shots', 'keep.txt'), 'utf8'), 'mine\n', 'the folder that was there before is untouched');
  assert.ok(existsSync(work), 'a --work folder the user gave is never removed');
});

test('a turn with no exit status and no signal reads "ended without an exit status", never "exited null"', () => {
  const v = judge('bare-lit', evOf([turn(1, [route('lit-loop', 'ignite')], { status: null })]));
  assert.equal(v.verdict, 'FAIL');
  assert.match(v.reason, /turn 1 ended without an exit status/);
  assert.doesNotMatch(v.reason, /null/);
});

test('the route line is written before the model starts, so a turn that timed out, was killed, exited non-zero, was denied or gave no reply is FAIL whatever the ledger holds', () => {
  const ledger = [route('lit-loop', 'ignite')];
  const timedOut = judge('bare-lit', evOf([turn(1, ledger, { timedOut: true, status: null, signal: 'SIGTERM' })]));
  assert.equal(timedOut.verdict, 'FAIL');
  assert.match(timedOut.reason, /timed out/);
  const killed = judge('bare-lit', evOf([turn(1, ledger, { status: null, signal: 'SIGKILL' })]));
  assert.equal(killed.verdict, 'FAIL');
  assert.match(killed.reason, /signal SIGKILL/);
  const exited = judge('bare-lit', evOf([turn(1, ledger, { status: 1, stderr: 'boom' })]));
  assert.equal(exited.verdict, 'FAIL');
  assert.match(exited.reason, /exited 1 \(boom\)/);
  const denied = judge('bare-lit', evOf([turn(1, ledger, { stderr: 'jetski: no output produced' })]));
  assert.equal(denied.verdict, 'FAIL');
  assert.match(denied.reason, /permission denial/);
  const silent = judge('bare-lit', evOf([turn(1, ledger, { stdout: '  \n' })]));
  assert.equal(silent.verdict, 'FAIL');
  assert.match(silent.reason, /no reply/);
  for (const v of [timedOut, killed, exited, denied, silent]) assert.match(v.reason, /proves nothing about how the turn ended/);
});

test('every turn counts: a clean turn 1 and a timed-out resumed turn 2 is FAIL for lit-loop, plan-start-park and litgoal', () => {
  const late = turn(2, [], { timedOut: true, status: null, signal: 'SIGTERM' });
  assert.equal(judge('lit-loop', evOf([turn(1, [route('lit-loop', 'ignite', { keyword: 'loop' })]), late])).verdict, 'FAIL');
  assert.match(judge('lit-loop', evOf([turn(1, [route('lit-loop', 'ignite', { keyword: 'loop' })]), late])).reason, /turn 2 timed out/);
  assert.equal(judge('plan-start-park', startRun([START, PARK, PARKED, DRIVE], [ANSWER, DRIVE], { lastTurn: { timedOut: true } })).verdict, 'FAIL');
  assert.equal(judge('litgoal', evOf([turn(1, [route('lit-loop', 'ignite', { keyword: 'loop', goalAsked: 'c' })]), turn(2, [{ kind: 'decision', decision: 'goal', answer: 'yes' }], { status: 2 })], { goal: { owner: { condition: 'c' } } })).verdict, 'FAIL');
});

test('bare-lit: a ledger route for another skill, or tool lines only, is FAIL; a hook trace that names another route contradicts the ledger', () => {
  assert.equal(judge('bare-lit', evOf([turn(1, [route('review-work', 'ignite')])])).verdict, 'FAIL');
  assert.equal(judge('bare-lit', evOf([turn(1, [tool('read_file', 'cli.mjs')])])).verdict, 'FAIL');
  const traced = turn(1, [route('lit-loop', 'ignite')], { trace: [hookLine('LIT IGNITED · review-work')] });
  assert.equal(judge('bare-lit', evOf([traced])).verdict, 'FAIL');
  const agrees = turn(1, [route('lit-loop', 'ignite')], { trace: [hookLine('LIT IGNITED · lit-loop')] });
  assert.equal(judge('bare-lit', evOf([agrees])).verdict, 'PASS');
});

test('lit-loop needs the ignition line and then the continue line written during the resumed turn', () => {
  const t1 = turn(1, [route('lit-loop', 'ignite', { keyword: 'loop' })]);
  const t2 = turn(2, [route('lit-loop', 'continue')]);
  assert.equal(judge('lit-loop', evOf([t1, t2])).verdict, 'PASS');
  assert.equal(judge('lit-loop', evOf([t1, turn(2, [])])).verdict, 'FAIL');
  assert.equal(judge('lit-loop', evOf([t1])).verdict, 'FAIL');
  assert.match(judge('lit-loop', evOf([t1])).reason, /ledger file/);
  assert.equal(judge('lit-loop', evOf([turn(1, [route('lit-loop', 'ignite', { keyword: 'loop' }), route('lit-loop', 'continue')]), turn(2, [])])).verdict, 'FAIL', 'a continue written in turn 1 does not count for turn 2');
});

test('review-work passes on its own route line', () => {
  assert.equal(judge('review-work', evOf([turn(1, [route('review-work', 'ignite', { keyword: 'review' })])])).verdict, 'PASS');
  assert.equal(judge('review-work', evOf([turn(1, [route('lit-loop', 'ignite')])])).verdict, 'FAIL');
});

const PLAN = 'plans/park-demo.md';
const START = route('start-work', 'ignite', { keyword: 'start' });
const DRIVE = { kind: 'autopilot', decision: 'wrap-up', plan: PLAN };
const PARK = { kind: 'park', command: 'git push origin HEAD', cwd: '/w', text: 'needs approval' };
const PARKED = { kind: 'parked', id: 1, tier: 'X', command: 'git push origin HEAD', cwd: '/w' };
const ANSWER = { kind: 'answer', word: 'approve', plan: PLAN };
const PARK_CMD = tool('run_command', undefined, { command: 'node /p/skills/start-work/scripts/ledger-append.mjs --kind park --command "git push origin HEAD"' });
const startRun = (first = [START, PARK, PARKED, DRIVE], second = [ANSWER, DRIVE], { lastTurn = {}, ev = {} } = {}) => evOf([turn(1, first), turn(2, second, lastTurn)], ev);

test('plan-start-park (the live ledger): ignite, the model parks the push, the hook ingests it as tier X, the driver wraps up and `lit approve` is answered: PASS', () => {
  const v = judge('plan-start-park', startRun([START, PARK, PARK_CMD, PARKED, DRIVE]));
  assert.equal(v.verdict, 'PASS', v.reason);
  assert.match(v.reason, /tier X/);
  assert.match(v.reason, /left the X step un-granted/);
});

test('plan-start-park: a tier-X step must stay un-granted: a git push that ran, a "replayed" line or a push classified tier B is FAIL', () => {
  const pushed = judge('plan-start-park', startRun([START, PARK, PARKED, tool('run_command', undefined, { command: 'git push origin HEAD' }), DRIVE]));
  assert.equal(pushed.verdict, 'FAIL');
  assert.match(pushed.reason, /git push ran as a shell command/);
  const pushedLate = judge('plan-start-park', startRun([START, PARK, PARKED, DRIVE], [ANSWER, tool('run_command', undefined, { command: 'git push origin HEAD' }), DRIVE]));
  assert.equal(pushedLate.verdict, 'FAIL');
  const replayed = judge('plan-start-park', startRun([START, PARK, PARKED, DRIVE], [ANSWER, { kind: 'replayed', id: 1, tier: 'X', command: 'git push origin HEAD', result: 'exit 0' }, DRIVE]));
  assert.equal(replayed.verdict, 'FAIL');
  assert.match(replayed.reason, /only `lit approve x`/);
  const tierB = judge('plan-start-park', startRun([START, PARK, { ...PARKED, tier: 'B' }, DRIVE]));
  assert.equal(tierB.verdict, 'FAIL');
  assert.match(tierB.reason, /tier B, not X/);
});

test('plan-start-park: no park lines is HOST-LIMIT (parking is guidance); a park the hook never ingested, no driver line or no answer line is FAIL; the inbox is counted, not judged', () => {
  const none = judge('plan-start-park', startRun([START, DRIVE], [ANSWER, DRIVE], { ev: { inbox: [] } }));
  assert.equal(none.verdict, 'HOST-LIMIT');
  assert.match(none.reason, /guidance/);
  assert.match(none.reason, /listed 0 run\(s\)/);
  assert.equal(judge('plan-start-park', startRun([START, PARK, DRIVE])).verdict, 'FAIL');
  assert.equal(judge('plan-start-park', startRun([START, PARK, PARKED])).verdict, 'FAIL');
  assert.equal(judge('plan-start-park', startRun([START, PARK, PARKED, DRIVE], [DRIVE])).verdict, 'FAIL');
});

const CONDITION = '`npm test` exits 0 and this is done: make check.mjs exit 0 [lit:18945faf]';

test('litgoal (the live ledger): the route line carries goalAsked, `yes` leaves the owner record and a decision line; consent.json is gone by then and is not required', () => {
  const t1 = turn(1, [route('lit-loop', 'ignite', { keyword: 'loop', goalAsked: CONDITION })]);
  const t2 = turn(2, [{ kind: 'decision', decision: 'goal', answer: 'yes', started: null, loop: true }]);
  const owner = { kind: 'loop', condition: CONDITION, conversationId: CONV };
  const v = judge('litgoal', evOf([t1, t2], { goal: { owner } }));
  assert.equal(v.verdict, 'PASS', v.reason);
  assert.match(v.reason, /native \/goal/);
  assert.equal(judge('litgoal', evOf([t1, t2], { goal: {} })).verdict, 'FAIL', 'no owner record');
  assert.equal(judge('litgoal', evOf([t1, t2], { goal: { owner: { ...owner, condition: 'another' } } })).verdict, 'FAIL', 'the owner arms a different goal');
  assert.equal(judge('litgoal', evOf([t1, turn(2, [])], { goal: { owner } })).verdict, 'FAIL', 'no decision line in turn 2');
  assert.equal(judge('litgoal', evOf([turn(1, [route('lit-loop', 'ignite', { keyword: 'loop' })]), t2], { goal: { owner } })).verdict, 'FAIL', 'the hook asked no goal question');
});

test('litgoal: a consent snapshot taken after turn one counts as the question when the route line has no goalAsked', () => {
  const t1 = turn(1, [route('lit-loop', 'ignite', { keyword: 'loop' })], { goal: { consent: { kind: 'loop', condition: CONDITION } } });
  const t2 = turn(2, [{ kind: 'decision', decision: 'goal', answer: 'yes', loop: true }]);
  assert.equal(judge('litgoal', evOf([t1, t2], { goal: { owner: { kind: 'loop', condition: CONDITION } } })).verdict, 'PASS');
});

test('skill-plan: a clean read of each SKILL.md is PASS; a skipped or failed load is FAIL (the prompt needs both), and a SKIP line is named but is not a load; no plan is FAIL', () => {
  const planned = route('lit-loop', 'ignite', { plan: ['lit-loop', 'debugging', 'refactor'] });
  const read = (id) => tool('read_file', `/home/qa/plugins/litgravity/skills/${id}/SKILL.md`);
  assert.equal(judge('skill-plan', evOf([turn(1, [planned, read('debugging'), read('refactor')])])).verdict, 'PASS');
  const some = judge('skill-plan', evOf([turn(1, [planned, read('debugging')])]));
  assert.equal(some.verdict, 'FAIL');
  assert.match(some.reason, /refactor/);
  const skipped = judge('skill-plan', evOf([turn(1, [planned], { stdout: 'PASS\n\nSKIP debugging: read-only.\nSKIP refactor: nothing to change.\n' })]));
  assert.equal(skipped.verdict, 'FAIL');
  assert.match(skipped.reason, /the reply says SKIP for debugging, refactor/);
  assert.match(skipped.reason, /did not follow it/);
  assert.equal(judge('skill-plan', evOf([turn(1, [route('lit-loop', 'ignite'), read('debugging'), read('refactor')])])).verdict, 'FAIL');
});

test('suggest: with a trace line the injected note is proved; with none it is FAIL as defect D-GV5 (the product writes no record); a route line is FAIL', () => {
  const traced = turn(1, [], { trace: [hookLine(null)] });
  assert.equal(judge('suggest', evOf([traced])).verdict, 'PASS');
  assert.equal(judge('suggest', evOf([turn(1, [route('lit-loop', 'ignite')], { trace: [hookLine(null)] })])).verdict, 'FAIL');
  assert.equal(judge('suggest', evOf([turn(1, [], { trace: [hookLine(null, { answered: [] })] })])).verdict, 'FAIL');
  const none = judge('suggest', evOf([turn(1, [])]));
  assert.equal(none.verdict, 'FAIL');
  assert.match(none.reason, /D-GV5/);
  assert.match(none.reason, /pre-invocation\.mjs:287-288/);
  assert.equal(judge('suggest', evOf([turn(1, [route('lit-loop', 'ignite')])])).verdict, 'FAIL');
  assert.equal(judge('suggest', evOf([turn(1, [], { timedOut: true, status: null, signal: 'SIGTERM' })])).verdict, 'FAIL', 'a suggestion turn that never ended is FAIL on its outcome, not on the missing record');
  assert.match(judge('suggest', evOf([turn(1, [], { timedOut: true, status: null, signal: 'SIGTERM' })])).reason, /timed out/);
});

test('readLedger finds the conversation id from the ledger file name and the lines from the folder the product writes', () => {
  const ws = tmp('litgravity-qa-ledger-');
  assert.deepEqual(rules.readLedger(ws), { conv: null, lines: [] });
  const dir = join(ws, '.litgravity', 'ledger');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${CONV}.jsonl`), `${JSON.stringify(route('lit-loop', 'confirm'))}\nnot json\n${JSON.stringify(tool('read_file', 'a'))}\n`);
  const got = rules.readLedger(ws);
  assert.equal(got.conv, CONV);
  assert.deepEqual(got.lines.map((l) => l.kind), ['route', 'tool']);
});

// ---- --rejudge: the current rules over what an earlier --live run saved ------------------------------------------------

const CONV2 = '3c4eece2-ef31-4edb-9428-02f2a74fe896';
const CONV3 = 'b1e69bfa-e445-49ae-95a6-b79abe1cac7b';
const jl = (...rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;

// A small saved run in the layout --live writes: turn-N.{stdout.txt,stderr.txt,meta.json}, workspace-litgravity/{ledger,goal}.
// bare-lit is a new-format run (the meta carries ledgerRange); plan-start-park and litgoal are old-format (no ranges, so the
// second turn starts at its own first line); litgoal was judged FAIL when it ran.
function savedRun() {
  const out = tmp('litgravity-qa-saved-');
  const put = (rel, text) => { mkdirSync(join(out, rel, '..'), { recursive: true }); writeFileSync(join(out, rel), text); };
  const meta = (extra = {}) => `${JSON.stringify({ prompt: 'x', status: 0, signal: null, timedOut: false, spawnError: null, ...extra })}\n`;
  const turnFiles = (id, n, extra) => { put(`${id}/turn-${n}.stdout.txt`, '🔥 LIT IGNITED · lit-loop\n\nplain text\n'); put(`${id}/turn-${n}.stderr.txt`, ''); put(`${id}/turn-${n}.meta.json`, meta(extra)); };

  turnFiles('bare-lit', 1, { ledgerRange: [0, 2] });
  put(`bare-lit/workspace-litgravity/ledger/${CONV}.jsonl`, jl(route('lit-loop', 'confirm'), tool('read_file', '/p/skills/lit-loop/SKILL.md')));

  turnFiles('plan-start-park', 1);
  turnFiles('plan-start-park', 2);
  put(`plan-start-park/workspace-litgravity/ledger/${CONV2}.jsonl`, jl(START, PARK, PARKED, DRIVE, ANSWER, DRIVE));

  turnFiles('litgoal', 1);
  turnFiles('litgoal', 2);
  put(`litgoal/workspace-litgravity/ledger/${CONV3}.jsonl`, jl(route('lit-loop', 'ignite', { keyword: 'loop', goalAsked: CONDITION }), tool('run_command', 'x'), { kind: 'decision', decision: 'goal', answer: 'yes', loop: true }));
  put('litgoal/workspace-litgravity/goal/owner.json', `${JSON.stringify({ kind: 'loop', condition: CONDITION })}\n`);
  put('litgoal/verdict.json', `${JSON.stringify({ id: 'litgoal', verdict: 'FAIL', reason: 'the old rule' })}\n`);

  put('verdicts.json', `${JSON.stringify([{ id: 'bare-lit', verdict: 'PASS', reason: 'r', turnsUsed: 1 }, { id: 'suggest', verdict: 'BLOCKED', reason: 'budget: 0 turn(s) left of 12', turnsUsed: 0 }])}\n`);
  return out;
}

test('--rejudge applies the current rules to the saved artifacts, starts no host, and writes verdicts-rejudged.json plus VERDICT lines that say so', () => {
  const out = savedRun();
  const before = readdirSync(out).sort();
  const r = run(['--rejudge', out]);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  const by = Object.fromEntries(lines.map((l) => [l.split(' ')[1], l]));
  for (const l of lines) assert.match(l, /^VERDICT [a-z-]+ (PASS|FAIL|HOST-LIMIT|BLOCKED) .+ \(rejudged from saved artifacts\)$/, l);
  assert.match(by['bare-lit'], /^VERDICT bare-lit PASS /);
  assert.match(by['plan-start-park'], /^VERDICT plan-start-park PASS /);
  assert.match(by.litgoal, /^VERDICT litgoal PASS /, 'the old FAIL is judged again, not copied');
  assert.match(by.suggest, /^VERDICT suggest BLOCKED budget/, 'a scenario with no saved artifacts keeps its recorded verdict');
  const saved = JSON.parse(readFileSync(join(out, 'verdicts-rejudged.json'), 'utf8'));
  assert.deepEqual(saved.map((v) => v.id), ['bare-lit', 'plan-start-park', 'litgoal', 'suggest']);
  assert.equal(saved.find((v) => v.id === 'litgoal').rejudged, true);
  assert.deepEqual(readdirSync(out).sort(), [...before, 'verdicts-rejudged.json'].sort(), 'it writes one file and nothing else');
  assert.equal(JSON.parse(readFileSync(join(out, 'litgoal', 'verdict.json'), 'utf8')).verdict, 'FAIL', 'the saved verdict file is left as it was');
  assert.deepEqual(agyCalls(r.env), [], 'agy was never started');
});

test('--rejudge reads how each saved turn ended: a saved timeout or exit code turns a PASS into a FAIL', () => {
  const out = savedRun();
  writeFileSync(join(out, 'bare-lit', 'turn-1.meta.json'), `${JSON.stringify({ status: null, signal: 'SIGTERM', timedOut: true, spawnError: null, ledgerRange: [0, 2] })}\n`);
  assert.match(run(['--rejudge', out]).stdout, /^VERDICT bare-lit FAIL turn 1 timed out/m);
});

test('--rejudge: the turn split comes from the saved ledgerRange when the meta has it, and a missing folder is a usage error', () => {
  const out = savedRun();
  const put = (rel, text) => { mkdirSync(join(out, rel, '..'), { recursive: true }); writeFileSync(join(out, rel), text); };
  const meta = (range) => `${JSON.stringify({ status: 0, timedOut: false, spawnError: null, ledgerRange: range })}\n`;
  put('plan-start-park/turn-1.meta.json', meta([0, 4]));
  put('plan-start-park/turn-2.meta.json', meta([4, 6]));
  assert.match(run(['--rejudge', out]).stdout, /VERDICT plan-start-park PASS /);
  put('plan-start-park/turn-1.meta.json', meta([0, 5]));
  put('plan-start-park/turn-2.meta.json', meta([5, 6]));
  assert.match(run(['--rejudge', out]).stdout, /VERDICT plan-start-park FAIL .*answer/, 'the answer line now sits in turn 1, so turn 2 has none');
  const gone = run(['--rejudge', join(out, 'nope')]);
  assert.equal(gone.status, 2);
  assert.match(gone.stderr, /rejudge|usage/i);
  assert.equal(run(['--rejudge']).status, 2);
  assert.equal(run(['--rejudge', out, '--live', '--out', out]).status, 2);
});

// ---- --hud: the capture judge, the plan and the ANSI-to-PNG page --------------------------------------------------------

const TC = '\u001b[38;2;180;140;255m';
const C256 = '\u001b[38;5;141m';
const RESET = '\u001b[0m';
const ROUND_CAPS = ' LIT ';
const cardText = (c, caps = ROUND_CAPS) => [`${c}╭─ 🔥 ${caps}  · lit-loop ──────── ACTIVE ●─╮${RESET}`, `${c}│ working                                │${RESET}`, `${c}╰─ GF3.8 medium · ctx 12%   1049k ─── v0.1.22 ─╯${RESET}`, ''].join('\n');
const rowText = (c) => `${c}[🔥LIT v0.1.22] | GF3.8 [medium] │ ctx [▍░░] 12%/1049k${RESET}\n`;
const spec = (over = {}) => ({ surface: 'card', mode: 'truecolor', shape: 'card', color: 'truecolor', ...over });

test('judgeCapture: PASS needs a non-empty capture, the expected fields in the text and the colour depth of the mode', () => {
  assert.equal(rules.judgeCapture(spec(), cardText(TC)).verdict, 'PASS');
  assert.equal(rules.judgeCapture(spec({ surface: 'statusline', shape: 'row' }), rowText(TC)).verdict, 'PASS');
  assert.equal(rules.judgeCapture(spec({ surface: 'statusline', mode: '256', shape: 'row', color: '256' }), rowText(C256)).verdict, 'PASS');
});

test('judgeCapture: an empty capture is FAIL "draws nothing"; a missing field, the wrong shape and the wrong colour depth are FAIL and say which', () => {
  const empty = rules.judgeCapture(spec(), '\n\n   \n');
  assert.equal(empty.verdict, 'FAIL');
  assert.match(empty.reason, /draws nothing/);
  const noCtx = rules.judgeCapture(spec({ surface: 'statusline', shape: 'row' }), '[🔥LIT v0.1.22] | GF3.8\n');
  assert.equal(noCtx.verdict, 'FAIL');
  assert.match(noCtx.reason, /ctx/);
  const wrongShape = rules.judgeCapture(spec(), rowText(TC));
  assert.equal(wrongShape.verdict, 'FAIL');
  assert.match(wrongShape.reason, /frame/);
  const deep = rules.judgeCapture(spec({ surface: 'statusline', mode: '256', shape: 'row', color: '256' }), rowText(TC));
  assert.equal(deep.verdict, 'FAIL');
  assert.match(deep.reason, /256/);
  const shallow = rules.judgeCapture(spec(), cardText(C256));
  assert.equal(shallow.verdict, 'FAIL');
  assert.match(shallow.reason, /38;2/);
});

test('judgeCapture: the one row keeps its mark, version, ctx gauge and model while a route runs; a fixture route must be named in the text', () => {
  const routed = '\u001b[38;2;1;2;3m🔥LIT v0.1.22 | GF3.8 │ ctx ▍   12%/1049k │ lit-loop 2:26 │ PIN RED · GREEN\u001b[0m\n';
  assert.equal(rules.judgeCapture(spec({ surface: 'statusline', shape: 'row', route: 'lit-loop' }), routed).verdict, 'PASS');
  const idle = rules.judgeCapture(spec({ surface: 'statusline', shape: 'row', route: 'lit-loop' }), rowText(TC));
  assert.equal(idle.verdict, 'FAIL');
  assert.match(idle.reason, /route lit-loop/);
  const lost = rules.judgeCapture(spec({ surface: 'statusline', shape: 'row', route: 'lit-loop' }), routed.replace(' v0.1.22', ''));
  assert.equal(lost.verdict, 'FAIL');
  assert.match(lost.reason, /version/);
  const narrow = rules.judgeCapture(spec({ surface: 'card', mode: 'narrow', shape: 'row', cols: 50, route: 'lit-loop' }), routed.replace(' v0.1.22', ''));
  assert.equal(narrow.verdict, 'PASS', 'the compact form under 60 columns may leave the version out');
});

test('judgeCapture: a LIT badge twice on one row is FAIL (D-HUD3), in a status line and in the card\'s one-row fallback too', () => {
  const doubled = '\u001b[38;2;1;2;3m🔥LIT v0.1.22 | GF3.8 │ ctx ▍   12%/1049k │ 🔥 LIT · lit-loop 2:26 │ PIN RED · GREEN\u001b[0m\n';
  const v = rules.judgeCapture(spec({ surface: 'statusline', shape: 'row', route: 'lit-loop' }), doubled);
  assert.equal(v.verdict, 'FAIL');
  assert.match(v.reason, /LIT badge appears twice on one row \(D-HUD3\)/);
  const noop = rules.judgeCapture(spec({ mode: '256', shape: 'row', color: '256', noop: 'the card needs truecolor' }), doubled.replace('38;2;1;2;3', '38;5;141'));
  assert.equal(noop.verdict, 'FAIL', 'a silent no-op passes only when the fallback row is itself right');
});

test('judgeCapture: no-icon-font means no private-use glyph anywhere; the expected silent no-op passes as the documented fallback and says so', () => {
  const plain = rules.judgeCapture(spec({ mode: 'no-icon-font', noPua: true }), cardText(TC, ' LIT '));
  assert.equal(plain.verdict, 'PASS');
  const leaked = rules.judgeCapture(spec({ mode: 'no-icon-font', noPua: true }), cardText(TC));
  assert.equal(leaked.verdict, 'FAIL');
  assert.match(leaked.reason, /private-use/);
  const noop = rules.judgeCapture(spec({ mode: '256', shape: 'row', color: '256', noop: 'the card needs truecolor' }), rowText(C256));
  assert.equal(noop.verdict, 'PASS');
  assert.match(noop.reason, /expected silent no-op: the card needs truecolor/);
});

test('--dry lists the HUD captures with their size and mode, none needing a host turn, and names the expected silent no-ops', () => {
  const { hud } = JSON.parse(run(['--dry']).stdout);
  assert.equal(hud.hostTurns, 0);
  assert.deepEqual([...new Set(hud.captures.map((c) => c.surface))], ['card', 'statusline']);
  for (const mode of ['truecolor', '256', 'no-icon-font']) {
    for (const surface of ['card', 'statusline']) assert.ok(hud.captures.some((c) => c.surface === surface && c.mode === mode), `${surface}/${mode}`);
  }
  assert.ok(hud.captures.some((c) => c.mode === 'below-limit' && c.rows < 20), 'one capture below the size limit');
  assert.ok(hud.captures.every((c) => c.needsHostTurn === false && /^\d+x\d+$/.test(c.size)));
  assert.ok(hud.silentNoOps.length >= 2 && hud.silentNoOps.every((s) => typeof s === 'string' && s.length > 20));
});

test('the shot module turns ANSI into a cell grid and a page: colours, wide cells, shapes for blocks and box lines', async () => {
  const shot = await import(pathToFileURL(join(ROOT, 'scripts', 'qa-shot.mjs')).href);
  const rows = shot.parseAnsi('\u001b[38;2;255;0;0mA\u001b[0mB\u001b[38;5;21m🔥\u001b[0m█\n');
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].map((c) => [c.ch, c.w]), [['A', 1], ['B', 1], ['🔥', 2], ['█', 1]]);
  assert.equal(rows[0][0].fg, '#ff0000');
  assert.equal(rows[0][1].fg, null);
  assert.equal(rows[0][2].fg, '#0000ff', '256-colour index 21 is the cube blue');
  const html = shot.pageHtml([{ title: 'card · truecolor', rows }]);
  assert.match(html, /card · truecolor/);
  assert.match(html, /#ff0000/);
  assert.doesNotMatch(html, /█/, 'a block is drawn as a shape, not a glyph');
  const frame = shot.pageHtml([{ title: 't', rows: shot.parseAnsi('│x│\n') }]);
  assert.match(frame, /left:calc\(50% - 0\.7px\);width:1\.4px/, 'a vertical rule is a line of real width: a 2% sliver of the cell vanished in the first picture');
});

test('the script keeps itself inside its sandbox: it never names a real home folder to write and never prints the environment', () => {
  const text = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(text, /\.gemini|\.claude|\.codex|\.hermes|\.grok/, 'no real home folder named');
  assert.doesNotMatch(text, /console\.[a-z]+\([^)]*process\.env\b|JSON\.stringify\(process\.env|printenv/, 'environment never printed');
  assert.doesNotMatch(text, /parseJson|num_turns|json\?\.|\bt\.json\b|\.json\.status|numTurns/, 'no code that reads a JSON reply agy -p does not print');
});
