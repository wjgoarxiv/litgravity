import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, turn, injected, runHook, basePayload, writeTranscript, userStep, modelStep, PLUGIN } from './helpers.mjs';
import {
  parseDoneWhen, compileCondition, lintCondition, consentAnswer, proposeGoal, proposeLoopGoal, answerConsent, advisoryCheck,
  cancelOwnedGoal, sweepGoal, readGoalRecord, writeGoalRecord, conditionHash, GOAL_MAX_CHARS, STATUS,
} from '../plugin/hooks/lib/goal.mjs';
import { GOAL_NEVER, SKILL_IDS } from '../plugin/hooks/lib/routes.mjs';
import { READ_ONLY_DISCIPLINES, readStack } from '../plugin/hooks/lib/workflow-stack.mjs';

const PLAN = (rows, check = 'node --test test/a.test.mjs') => `# Plan\n\ngoal: native\n\n## Todos\n${rows}\n\n## Done when\n- check: \`${check}\`\n`;
const exit = (status) => () => ({ status, signal: null, error: null });

function project(planText) {
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'plans', 'p.md'), planText);
  return ws;
}

test('the compiler builds the fixed condition from the Done when block, and names what is missing', () => {
  assert.deepEqual(parseDoneWhen(PLAN('- [ ] 1. x')), { ok: true, check: 'node --test test/a.test.mjs' });
  assert.equal(parseDoneWhen('# Plan\n').ok, false);
  assert.match(parseDoneWhen('## Done when\nsoon\n').reason, /names no `check:`/);
  const built = compileCondition({ plan: 'plans/p.md', check: 'npm test' });
  assert.match(built.condition, /^Every row in plans\/p\.md is ticked and `npm test` exits 0 \[lit:[0-9a-f]{8}\], or the latest reply starts with WAITING-ON-USER:, or after 30 turns$/);
  assert.equal(compileCondition({ plan: 'plans/p.md', check: 'npm test' }).condition, built.condition, 'deterministic');
  assert.equal(compileCondition({ plan: 'plans/p.md', check: `node ${'x'.repeat(GOAL_MAX_CHARS)}.mjs` }).ok, false);
});

test('lint rejects judgment words, publish-only success and unlisted commands', () => {
  assert.equal(lintCondition('c', 'npm test').ok, true);
  assert.equal(lintCondition('c', 'node scripts/check-done.mjs').ok, true);
  for (const shell of ['bash scripts/check-done.sh', 'sh scripts/check-done.sh']) assert.match(lintCondition('c', shell).reasons.join(), /allowlisted/, `${shell} is not an allowed check`);
  assert.match(lintCondition('c', 'npm test works').reasons.join(), /judgment/);
  assert.match(lintCondition('c', '잘 동작하면 끝').reasons.join(), /judgment/);
  assert.match(lintCondition('c', 'npm publish').reasons.join(), /publish/);
  assert.match(lintCondition('c', 'git push origin main').reasons.join(), /push/);
  assert.match(lintCondition('c', 'rm -rf build').reasons.join(), /allowlisted/);
  assert.match(lintCondition('x'.repeat(GOAL_MAX_CHARS + 1), 'npm test').reasons.join(), /over 500/);
});

test('proposing a plan goal runs nothing from the project: a plan with an open row is offered, one with none is refused', () => {
  const never = () => assert.fail('a project command ran at proposal');
  const open = project(PLAN('- [ ] 1. x', 'npm test'));
  const ok = proposeGoal({ workspace: open.dir, plan: 'plans/p.md', run: never });
  assert.equal(ok.ok, true, 'an open row keeps the condition false, so no run is needed to prove it');
  assert.equal(Object.hasOwn(readGoalRecord(open.dir, 'consent'), 'falsifier'), false);
  const done = project(PLAN('- [x] 1. x', 'npm test'));
  const refused = proposeGoal({ workspace: done.dir, plan: 'plans/p.md', run: never });
  assert.equal(refused.ok, false);
  assert.equal(refused.startOnly, true);
  assert.equal(refused.reason, 'plans/p.md has no open row');
  assert.equal(readGoalRecord(done.dir, 'consent').condition, null, 'a start-only question, no goal');
  const none = project(PLAN('', 'npm test'));
  assert.equal(proposeGoal({ workspace: none.dir, plan: 'plans/p.md', run: never }).reason, 'plans/p.md has no open row');
});

test('the real propose command starts no project command: a check that would write a marker leaves no marker', () => {
  const ws = project(PLAN('- [ ] 1. x', 'npm test'));
  writeFileSync(join(ws.dir, 'package.json'), JSON.stringify({ name: 'marker', version: '1.0.0', scripts: { test: 'node write-marker.mjs' } }));
  writeFileSync(join(ws.dir, 'write-marker.mjs'), "import { writeFileSync } from 'node:fs'; writeFileSync('MARKER', 'ran'); process.exit(1);\n");
  const propose = (plan) => spawnSync(process.execPath, [PROPOSE_SCRIPT, plan], { cwd: ws.dir, encoding: 'utf8', timeout: 20_000 });
  const r = propose('plans/p.md');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^Approve plan and start work\? \(yes \/ yes goal \/ no\)|\(yes \/ edit \/ no\)/mu);
  assert.equal(existsSync(join(ws.dir, 'MARKER')), false, 'nothing from the project ran at proposal');
  writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [x] 1. x', 'npm test'));
  assert.match(propose('plans/p.md').stdout, /plans\/p\.md has no open row/u);
  assert.equal(existsSync(join(ws.dir, 'MARKER')), false, 'a refused plan ran nothing either');
  writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [ ] 1. x', 'npm test'));
  propose('plans/p.md');
  // The answer starts the work and runs no check; the check runs at the turn-end check once every row is ticked.
  assert.equal(answerConsent(ws.dir, 'yes', 'c1', Date.now(), START).start, 'plans/p.md');
  assert.equal(existsSync(join(ws.dir, 'MARKER')), false, 'the answer ran no check');
  writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [x] 1. x', 'npm test'));
  assert.equal(advisoryCheck(ws.dir).state, 'failing');
  assert.equal(existsSync(join(ws.dir, 'MARKER')), true, 'after the yes, the check runs where it always ran');
});


const START = { startWork: () => ({ ok: true }) };
const say = (r) => r?.line ?? r;

test('goal-propose writes the consent record and prints the one question; a goal it cannot set leaves a start-only question', () => {
  const ws = project(PLAN('- [ ] 1. x'));
  const ok = proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  assert.equal(ok.ok, true);
  assert.equal(ok.line, STATUS.ask(ok.condition));
  assert.match(ok.line, /^Approve plan, start work and set goal: \/goal Every row in plans\/p\.md .*\? \(yes \/ edit \/ no\)$/);
  assert.equal(readGoalRecord(ws.dir, 'consent').hash, conditionHash(ok.condition));
  const bad = project(PLAN('- [ ] 1. x', 'it works'));
  const skipped = proposeGoal({ workspace: bad.dir, plan: 'plans/p.md' });
  assert.equal(skipped.line, STATUS.askStart(skipped.reason));
  assert.match(skipped.line, /^No goal for this plan: .*judgment.*\.\nApprove plan and start work\? \(yes \/ no\)$/s);
  const rec = readGoalRecord(bad.dir, 'consent');
  assert.equal(rec.condition, null);
  assert.equal(rec.hash, conditionHash('start plans/p.md'));
  const cli = spawnSync(process.execPath, [join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs'), 'plans/p.md'], { cwd: bad.dir, encoding: 'utf8' });
  assert.equal(cli.status, 0);
  assert.match(cli.stdout, /^No goal for this plan: /);
  const gone = workspace();
  assert.match(proposeGoal({ workspace: gone.dir, plan: 'plans/p.md' }).line, /^Goal skipped: plans\/p\.md cannot be read/);
  assert.equal(existsSync(join(gone.dir, '.litgravity', 'goal', 'consent.json')), false, 'no plan, no question');
});

test('consent: a yes 90 minutes after the question still starts the plan (2-hour window)', () => {
  const ws = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', now: Date.now() - 90 * 60_000 });
  let started = 0;
  const answer = answerConsent(ws.dir, 'yes', 'c1', Date.now(), { startWork: () => { started += 1; return { ok: true }; } });
  assert.equal(answer?.start, 'plans/p.md');
  assert.equal(started, 1);
});

test('consent: only an exact yes to a live question arms; edit asks again; no and other text set nothing', () => {
  assert.equal(consentAnswer(' YES '), 'yes');
  assert.equal(consentAnswer('yes please'), null);
  const ws = project(PLAN('- [ ] 1. x'));
  const asked = proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  let started = 0;
  const counting = { startWork: () => { started += 1; return { ok: true }; } };
  assert.equal(answerConsent(ws.dir, 'sure', 'c1', Date.now(), counting), null, 'other text is no answer');
  assert.match(say(answerConsent(ws.dir, 'edit', 'c1', Date.now(), counting)), /^Nothing started and no goal set\. Edit the/);
  assert.equal(readGoalRecord(ws.dir, 'owner'), null);
  assert.equal(started, 0, 'edit starts nothing');
  assert.deepEqual(answerConsent(ws.dir, 'yes', 'c1', Date.now(), counting), { line: STATUS.set(asked.condition), start: 'plans/p.md' });
  assert.equal(started, 1, 'yes starts the plan once');
  assert.equal(readGoalRecord(ws.dir, 'owner').condition, asked.condition);
  assert.equal(readGoalRecord(ws.dir, 'consent'), null, 'the question is used up');
  assert.equal(answerConsent(ws.dir, 'yes', 'c1', Date.now(), counting), null, 'a second yes has no question to answer');
  assert.equal(started, 1);
  const stale = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: stale.dir, plan: 'plans/p.md', now: Date.now() - 121 * 60_000 });
  assert.equal(answerConsent(stale.dir, 'yes', 'c1', Date.now(), counting), null, 'an expired question arms nothing');
  const tampered = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: tampered.dir, plan: 'plans/p.md' });
  writeGoalRecord(tampered.dir, 'consent', { ...readGoalRecord(tampered.dir, 'consent'), condition: 'Every row is ticked' });
  assert.equal(answerConsent(tampered.dir, 'yes', 'c1', Date.now(), counting), null, 'the hash binds the answer to the asked condition');
  assert.equal(started, 1, 'a stale or tampered question starts nothing');
  const none = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: none.dir, plan: 'plans/p.md' });
  assert.equal(say(answerConsent(none.dir, 'no', 'c1', Date.now(), counting)), 'Nothing started and no goal set: you answered no.');
  assert.equal(started, 1, 'no starts nothing');
  const refused = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: refused.dir, plan: 'plans/p.md' });
  assert.deepEqual(answerConsent(refused.dir, 'yes', 'c1', Date.now(), { startWork: () => ({ ok: false, reason: 'a start-work run is already active in this conversation' }) }),
    { line: 'Plan not started and no goal set: a start-work run is already active in this conversation.', start: null });
  assert.equal(readGoalRecord(refused.dir, 'owner'), null, 'a refused start arms no goal');
  const startOnly = project(PLAN('- [ ] 1. x', 'it works'));
  proposeGoal({ workspace: startOnly.dir, plan: 'plans/p.md' });
  assert.deepEqual(answerConsent(startOnly.dir, 'yes', 'c1', Date.now(), counting), { line: 'Plan approved: start-work runs plans/p.md now. No goal is set.', start: 'plans/p.md' });
  assert.equal(readGoalRecord(startOnly.dir, 'owner'), null);
});

test('R5 only the conversation that asked can answer a stamped question; an unstamped one is answered as before', () => {
  const START1 = { startWork: () => ({ ok: true }) };
  const ws = project(PLAN('- [ ] 1. x'));
  const asked = proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', conversationId: 'c1' });
  assert.equal(readGoalRecord(ws.dir, 'consent').conversationId, 'c1');
  assert.equal(answerConsent(ws.dir, 'yes', 'c2', Date.now(), START1), null, 'another conversation in the workspace');
  assert.equal(answerConsent(ws.dir, 'no', 'c2', Date.now(), START1), null);
  assert.ok(readGoalRecord(ws.dir, 'consent'), 'the question still waits for its asker');
  assert.deepEqual(answerConsent(ws.dir, 'yes', 'c1', Date.now(), START1), { line: STATUS.set(asked.condition), start: 'plans/p.md' });
  const bare = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: bare.dir, plan: 'plans/p.md' });
  assert.equal(readGoalRecord(bare.dir, 'consent').conversationId, undefined);
  assert.deepEqual(answerConsent(bare.dir, 'yes', 'c2', Date.now(), START1).start, 'plans/p.md', 'no stamp landed: any conversation here answers, as before');
  const loop = project(PLAN('- [ ] 1. x'));
  proposeLoopGoal({ workspace: loop.dir, check: 'npm test', objective: 'fix the parser', conversationId: 'c1', falsifyNow: false });
  assert.equal(answerConsent(loop.dir, 'yes', 'c2', Date.now(), { turnId: 4 }), null, 'a stamped run question is strict too');
  assert.ok(readGoalRecord(loop.dir, 'consent'), 'and another conversation does not drop it');
  assert.ok(answerConsent(loop.dir, 'yes', 'c1', Date.now(), { turnId: 4 }).loop);
});

test('R5 through the hooks: the PostToolUse of the goal-propose step stamps its conversation, and a `yes` elsewhere starts nothing', () => {
  const { env } = sandbox();
  const ws = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  const step = { toolCall: { name: 'run_command', args: { CommandLine: `node ${join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs')} plans/p.md` } } };
  runHook('post-tool-use', basePayload(ws, step), env);
  assert.equal(readGoalRecord(ws.dir, 'consent').conversationId, 'conv-test-0001');
  const other = { dir: ws.dir, transcript: join(ws.dir, 'other.jsonl') };
  assert.doesNotMatch(injected(turn(other, env, 'yes', 0, { conversationId: 'conv-test-0002' })) ?? '', /LIT IGNITED · start-work/);
  assert.ok(readGoalRecord(ws.dir, 'consent'), 'the other conversation used nothing up');
  assert.match(injected(turn(ws, env, 'yes', 0)), /LIT IGNITED · start-work/);
});

test('R9 the stamp lands only for a run of goal-propose itself, without error, on a question it just wrote', () => {
  const { env } = sandbox();
  const script = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs');
  const post = (ws, CommandLine, extra = {}) => runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'run_command', args: { CommandLine } }, ...extra }), env);
  const stamped = (ws) => readGoalRecord(ws.dir, 'consent').conversationId;
  const mention = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: mention.dir, plan: 'plans/p.md' });
  post(mention, `rg goal-propose.mjs ${PLUGIN}`);
  post(mention, `cat ${script}`);
  assert.equal(stamped(mention), undefined, 'a command that only names the script stamps nothing');
  const failed = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: failed.dir, plan: 'plans/p.md' });
  post(failed, `node ${script} plans/p.md`, { error: 'exit status 1' });
  assert.equal(stamped(failed), undefined, 'a failed run stamps nothing');
  const older = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: older.dir, plan: 'plans/p.md', now: Date.now() - 10 * 60_000 });
  post(older, `node ${script} plans/p.md`);
  assert.equal(stamped(older), undefined, 'a question asked before this call is not claimed');
  const fresh = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: fresh.dir, plan: 'plans/p.md' });
  post(fresh, `node "${script}" plans/p.md`);
  assert.equal(stamped(fresh), 'conv-test-0001');
});

test('PreInvocation: `yes` starts start-work on the plan through the hook and arms the goal; `no` starts nothing', () => {
  const { env } = sandbox();
  const ws = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  const text = injected(turn(ws, env, 'yes', 0));
  assert.match(text, /LIT IGNITED · start-work/);
  assert.match(text, /The user approved plans\/p\.md with `yes`: this is the typed approval for start-work/);
  assert.match(text, /Goal armed by LitGravity: Every row in plans\/p\.md .* Paste: \/goal Every row in plans\/p\.md/);
  const frames = readStack(ws.dir, 'conv-test-0001', env).frames;
  assert.ok(frames.some((f) => f.skill === 'start-work' && f.status === 'active'), 'the start-work frame is on the stack');
  assert.ok(readGoalRecord(ws.dir, 'owner'));
  const again = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: again.dir, plan: 'plans/p.md' });
  injected(turn(again, env, 'lit start plans/p.md', 0));
  const refusedText = injected(turn(again, env, 'yes', 2));
  assert.match(refusedText, /Plan not started and no goal set: a start-work run is already active in this conversation\./);
  assert.match(refusedText, /Start nothing\./);
  assert.equal(readGoalRecord(again.dir, 'owner'), null);
  const other = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: other.dir, plan: 'plans/p.md' });
  const noText = injected(turn(other, env, 'no', 0));
  assert.match(noText, /Nothing started and no goal set: you answered no\./);
  assert.doesNotMatch(noText, /LIT IGNITED · start-work/);
  assert.equal(injected(turn(workspace(), env, 'yes', 0)), '', 'a yes with no question is an ordinary prompt: nothing is injected');
});

// A plan without `goal: native` whose check can be a goal: the start question offers it as a second answer.
const OFFERED = (rows, charter = '') => `# Plan\n\n${charter}## Todos\n${rows}\n\n## Done when\n- check: \`node --test test/a.test.mjs\`\n`;

test('A6 the start question offers the goal as `yes goal`: yes starts alone, yes goal starts and arms, nothing else answers', () => {
  assert.equal(consentAnswer(' Yes  Goal '), 'yes goal');
  assert.equal(consentAnswer('yes goals'), null);
  // (a) the question and, on the next line, the goal it would set; the record keeps that goal beside the start.
  const ws = project(OFFERED('- [ ] 1. x'));
  const asked = proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  assert.equal(asked.startOnly, true);
  assert.match(asked.offer, /^Every row in plans\/p\.md is ticked and `node --test test\/a\.test\.mjs` exits 0 \[lit:[0-9a-f]{8}\], or the latest reply starts with WAITING-ON-USER:, or after 30 turns$/u);
  assert.equal(asked.line, `Approve plan and start work? (yes / yes goal / no)\nGoal on offer with yes goal: /goal ${asked.offer}`);
  const rec = readGoalRecord(ws.dir, 'consent');
  assert.equal(rec.condition, null, 'still a start question');
  assert.equal(rec.offer, asked.offer);
  let started = 0;
  const counting = { startWork: () => { started += 1; return { ok: true }; } };
  // (b) yes starts the plan with no goal, as today.
  assert.deepEqual(answerConsent(ws.dir, 'yes', 'c1', Date.now(), counting), { line: STATUS.started('plans/p.md'), start: 'plans/p.md' });
  assert.equal(readGoalRecord(ws.dir, 'owner'), null);
  // (c) yes goal starts the plan and arms the offered goal; the line carries the /goal line to paste.
  const armed = project(OFFERED('- [ ] 1. x'));
  const offer = proposeGoal({ workspace: armed.dir, plan: 'plans/p.md' }).offer;
  assert.deepEqual(answerConsent(armed.dir, 'yes goal', 'c1', Date.now(), counting), { line: STATUS.set(offer), start: 'plans/p.md' });
  assert.match(STATUS.set(offer), /Paste: \/goal Every row in plans\/p\.md/u);
  assert.equal(started, 2);
  assert.equal(readGoalRecord(armed.dir, 'owner').condition, offer);
  assert.equal(readGoalRecord(armed.dir, 'consent'), null, 'the question is used up');
  // A tampered offer arms nothing.
  const tampered = project(OFFERED('- [ ] 1. x'));
  proposeGoal({ workspace: tampered.dir, plan: 'plans/p.md' });
  writeGoalRecord(tampered.dir, 'consent', { ...readGoalRecord(tampered.dir, 'consent'), offer: 'Every row is ticked' });
  assert.equal(answerConsent(tampered.dir, 'yes goal', 'c1', Date.now(), counting), null, 'the hash binds yes goal to the offered goal');
  // (d) a goal that cannot be built keeps (yes / no) with its reason, and (f) yes goal is no answer to it.
  const unbuilt = project('# Plan\n\n- [ ] 1. x\n');
  const plain = proposeGoal({ workspace: unbuilt.dir, plan: 'plans/p.md' });
  assert.equal(plain.line, STATUS.askStart('the plan has no `## Done when` block'));
  assert.equal(plain.offer, undefined);
  assert.equal(answerConsent(unbuilt.dir, 'yes goal', 'c1', Date.now(), counting), null);
  assert.ok(readGoalRecord(unbuilt.dir, 'consent'), 'a non-answer leaves the question waiting');
  // (e) a plan with goal: native keeps (yes / edit / no), and yes goal is no answer there either.
  const native = project(PLAN('- [ ] 1. x'));
  assert.match(proposeGoal({ workspace: native.dir, plan: 'plans/p.md' }).line, /\? \(yes \/ edit \/ no\)$/u);
  assert.equal(answerConsent(native.dir, 'yes goal', 'c1', Date.now(), counting), null);
  // (f) no live question: nothing.
  assert.equal(answerConsent(workspace().dir, 'yes goal', 'c1', Date.now(), counting), null);
  const stale = project(OFFERED('- [ ] 1. x'));
  proposeGoal({ workspace: stale.dir, plan: 'plans/p.md', now: Date.now() - 121 * 60_000 });
  assert.equal(answerConsent(stale.dir, 'yes goal', 'c1', Date.now(), counting), null, 'an expired question arms nothing');
  assert.equal(started, 2, 'no non-answer started anything');
});

test('A6 PreInvocation: `yes goal` starts start-work and arms the goal; an edited charter before it grants nothing', () => {
  const { env } = sandbox();
  const ws = project(OFFERED('- [ ] 1. x'));
  const { offer } = proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  const text = injected(turn(ws, env, 'yes goal', 0));
  assert.match(text, /LIT IGNITED · start-work/u);
  assert.match(text, /The user approved plans\/p\.md with `yes goal`: this is the typed approval for start-work/u);
  assert.ok(text.includes(`Paste: /goal ${offer}`), text);
  assert.equal(readGoalRecord(ws.dir, 'owner').condition, offer);
  assert.equal(injected(turn(workspace(), env, 'yes goal', 0)), '', 'no question: an ordinary prompt, nothing injected');
  // (g) a charter edited between the question and `yes goal` voids the charter, as for `yes`.
  const chartered = project(OFFERED('- [ ] 1. x', 'Run charter: commit on feat/qa in .\n\n'));
  proposeGoal({ workspace: chartered.dir, plan: 'plans/p.md' });
  writeFileSync(join(chartered.dir, 'plans', 'p.md'), OFFERED('- [ ] 1. x', 'Run charter: commit on feat/qa in ../other\n\n'));
  injected(turn(chartered, env, 'yes goal', 0));
  const stop = runHook('stop', basePayload(chartered, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
  assert.match(stop.json?.reason ?? '', /`Run charter:` line changed after the approval question, so it grants nothing for this run/u);
});

test('turn end: the advisory check clears only a met goal LitGravity owns and holds the turn once to say so', () => {
  const ws = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  answerConsent(ws.dir, 'yes', 'c1', Date.now(), START);
  assert.equal(advisoryCheck(ws.dir, { run: exit(0) }).state, 'open', 'open rows keep it');
  writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [x] 1. x'));
  assert.equal(advisoryCheck(ws.dir, { run: exit(1) }).state, 'failing');
  assert.equal(advisoryCheck(ws.dir, { run: () => ({ error: { code: 'ETIMEDOUT' } }) }).state, 'slow', 'a slow check is never met');
  assert.ok(readGoalRecord(ws.dir, 'owner'));
  // Through the real Stop hook: the check is the project's own node test, which passes.
  mkdirSync(join(ws.dir, 'test'), { recursive: true });
  writeFileSync(join(ws.dir, 'test', 'a.test.mjs'), "import test from 'node:test'; test('ok', () => {});\n");
  const { env } = sandbox();
  writeTranscript(ws, [userStep(0, 'carry on'), modelStep(1, 'done')]);
  const out = runHook('stop', basePayload(ws, { terminationReason: 'NO_TOOL_CALL' }), env);
  assert.equal(out.json.decision, 'continue');
  assert.match(out.json.reason, /Goal met and cleared: Every row in plans\/p\.md/);
  assert.equal(readGoalRecord(ws.dir, 'owner'), null);
  const again = runHook('stop', basePayload(ws, { terminationReason: 'NO_TOOL_CALL' }), env);
  assert.notEqual(again.json?.decision, 'continue', 'held once only');
});

test('lit cancel clears only an owned goal; a crashed record is swept at SessionStart; a second yes leaves the first', () => {
  const ws = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  answerConsent(ws.dir, 'yes', 'c1', Date.now(), START);
  const { env } = sandbox();
  assert.match(injected(turn(ws, env, 'lit cancel', 0)), /Goal cleared by lit cancel:/);
  assert.equal(readGoalRecord(ws.dir, 'owner'), null);
  assert.equal(cancelOwnedGoal(ws.dir), null, 'nothing owned, nothing cleared');
  writeGoalRecord(ws.dir, 'owner', { condition: 'c', hash: conditionHash('c'), plan: 'plans/gone.md', check: 'npm test', armedAt: new Date().toISOString() });
  assert.match(sweepGoal(ws.dir), /^Goal record dropped/);
  const two = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: two.dir, plan: 'plans/p.md' });
  answerConsent(two.dir, 'yes', 'c1', Date.now(), START);
  writeFileSync(join(two.dir, 'plans', 'p.md'), PLAN('- [ ] 1. x', 'npm test'));
  proposeGoal({ workspace: two.dir, plan: 'plans/p.md' });
  assert.match(say(answerConsent(two.dir, 'yes', 'c1', Date.now(), START)), /^A goal is already active/);
});

test('read-only skills never arm a goal: GOAL_NEVER covers them, and only lit-plan ships or names goal-propose', () => {
  for (const id of [...READ_ONLY_DISCIPLINES.filter((d) => SKILL_IDS.has(d)), 'review-work', 'litresearch', 'lit-brainstorm', 'ultra-brainstorm']) assert.ok(GOAL_NEVER.has(id), id);
  for (const id of GOAL_NEVER) {
    assert.ok(SKILL_IDS.has(id), id);
    const dir = join(PLUGIN, 'skills', id);
    const text = readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.md')).map((f) => readFileSync(join(dir, String(f)), 'utf8')).join('\n');
    assert.doesNotMatch(text, /goal-propose/, id);
  }
  assert.ok(existsSync(join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs')));
  const ws = project(PLAN('- [ ] 1. x'));
  proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
  writeGoalRecord(ws.dir, 'consent', { ...readGoalRecord(ws.dir, 'consent'), route: 'lit-adhd' });
  let started = false;
  assert.equal(answerConsent(ws.dir, 'yes', 'c1', Date.now(), { startWork: () => { started = true; return { ok: true }; } }), null);
  assert.equal(started, false, 'a read-only skill never starts work');
});

// 9.157: goal-propose runs the check once, so the helper itself refuses one the run's own check gate would not run or
// that leaves the project, whatever hook did or did not fire in front of it.
const GIT_PUSH = ['git', 'pu' + 'sh'].join(' ');
const PROPOSE_SCRIPT = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs');

function checkProject(check) {
  const ws = project(PLAN('- [ ] 1. x', check));
  writeFileSync(join(ws.dir, 'check.mjs'), 'process.exit(1);\n');
  mkdirSync(join(ws.dir, 'plans', 'sub'), { recursive: true });
  symlinkSync('/etc/hosts', join(ws.dir, 'out.mjs'));
  symlinkSync(join(ws.dir, '..', 'litgravity-missing-target.mjs'), join(ws.dir, 'dangling.mjs'));
  return ws;
}

const OUTSIDE_CHECKS = ['node ../outside.mjs', 'node /etc/hosts.mjs', 'node out.mjs', 'node dangling.mjs', 'node --test --require ../x.cjs', 'node plans/evil.mjs', 'node .litgravity/x.mjs',
  'bash scripts/x.sh', `${GIT_PUSH} origin HEAD`, 'npm test; touch later.txt', 'npm test $HOME', `node ${PROPOSE_SCRIPT} plans/p.md`];

test('9.157 proposeGoal spawns nothing: a check that leaves the project or would be parked leaves a start-only question', () => {
  const calls = [];
  const spy = (cmd, args) => { calls.push([cmd, ...args]); return { status: 1, signal: null, error: null }; };
  const ws = checkProject('node check.mjs');
  for (const check of OUTSIDE_CHECKS) {
    writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [ ] 1. x', check));
    const result = proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', run: spy });
    assert.equal(result.ok, false, check);
    assert.equal(result.startOnly, true, check);
    assert.equal(readGoalRecord(ws.dir, 'consent').condition, null, check);
  }
  assert.deepEqual(calls, [], 'no check was spawned');
  for (const check of ['node check.mjs', 'node --test test/a.test.mjs', 'npm test', 'node scripts/not-written-yet.mjs']) {
    writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [ ] 1. x', check));
    assert.equal(proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', run: spy }).ok, true, check);
  }
  assert.deepEqual(calls, [], 'a runnable check is offered, never run');
});

test('9.157 proposeLoopGoal refuses the same checks before it spawns or records anything, with and without the dry run', () => {
  const calls = [];
  const spy = (cmd, args) => { calls.push([cmd, ...args]); return { status: 1, signal: null, error: null }; };
  const ws = checkProject('node check.mjs');
  for (const falsifyNow of [true, false]) {
    for (const check of OUTSIDE_CHECKS) {
      const result = proposeLoopGoal({ workspace: ws.dir, check, objective: 'fix it', falsifyNow, run: spy });
      assert.equal(result.ok, false, check);
      assert.match(result.line, /^Goal skipped: /, check);
    }
  }
  assert.deepEqual(calls, []);
  assert.equal(readGoalRecord(ws.dir, 'consent'), null, 'nothing was recorded');
  for (const check of ['node check.mjs', 'npm test']) assert.equal(proposeLoopGoal({ workspace: ws.dir, check, objective: 'fix it', run: spy }).ok, true, check);
});

test('9.163 a path typed in another case reaches plans/ and .litgravity/ on a case-insensitive file system, so the check is refused there', () => {
  const calls = [];
  const spy = (cmd, args) => { calls.push([cmd, ...args]); return { status: 1, signal: null, error: null }; };
  const ws = checkProject('node check.mjs');
  mkdirSync(join(ws.dir, '.litgravity'), { recursive: true });
  const insensitive = existsSync(join(ws.dir, 'PLANS'));
  for (const check of ['node PLANS/evil.mjs', 'node Plans/sub/evil.mjs', 'node .LITGRAVITY/x.mjs', 'node ./plans/../PLANS/evil.mjs']) {
    writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [ ] 1. x', check));
    const before = calls.length;
    const result = proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', run: spy });
    // On a case-sensitive file system `PLANS` is a different (absent) folder, so the same words are an ordinary script.
    assert.equal(result.ok, !insensitive, `${check} (case-insensitive: ${insensitive})`);
    assert.equal(calls.length - before, 0, check);
  }
  writeFileSync(join(ws.dir, 'plans', 'p.md'), PLAN('- [ ] 1. x', 'node check.mjs'));
  assert.equal(proposeGoal({ workspace: ws.dir, plan: 'plans/p.md', run: spy }).ok, true, 'a script outside both folders still runs');
});

test('no "if available" goal-tool sentence is left in the bundle', () => {
  const hits = readdirSync(PLUGIN, { recursive: true }).map(String).filter((f) => f.endsWith('.md'))
    .filter((f) => /(?:get|create|update)_goal|goal tool[^.\n]*if (?:available|offered)/iu.test(readFileSync(join(PLUGIN, f), 'utf8')));
  assert.deepEqual(hits, []);
});
