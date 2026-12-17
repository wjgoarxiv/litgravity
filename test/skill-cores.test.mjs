// Skill cores and the decision line: a `lit` skill plan carries the working core of each cored companion and asks for
// one `Skills: <id> use | <id> skip: <reason>` line, which settles the Stop hook's load-or-SKIP check. The first file
// change of a planned turn with an undecided companion goes through (agy's PreToolUse sees only subagent calls here,
// and its answer can never abstain), PostToolUse notes it, and the next PreInvocation of that turn reminds the model
// once. Reads, searches and read-only shell calls never count; an editing shell call does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { sandbox, workspace, runHook, basePayload, turn, injected, modelStep } from './helpers.mjs';
import { CORE_MAX_BYTES, CORES_MAX_BYTES, SKILL_CORES, coresFor } from '../plugin/hooks/lib/skill-cores.mjs';
import { buildSkillPlan, editsFiles, openIds, planDecisions, skillPlanContext, PLAN_MAX_BYTES } from '../plugin/hooks/lib/skill-plan.mjs';
import { detectRoute } from '../plugin/hooks/lib/routes.mjs';

const RISKY_DESIGN = 'lit redesign the sync architecture of the CLI';
const reply = (ws, step, text) => writeFileSync(ws.transcript, `${readFileSync(ws.transcript, 'utf8')}${modelStep(step, text)}\n`);
const tool = (ws, env, name, args, extra = {}) => runHook('post-tool-use', basePayload(ws, { toolCall: { name, args }, ...extra }), env);
const nextCall = (ws, env, n = 1) => runHook('pre-invocation', basePayload(ws, { invocationNum: n }), env);
const stop = (ws, env) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
const held = (r) => r.json?.decision === 'continue';

function planned(prompt = RISKY_DESIGN) {
  const { env } = sandbox();
  const ws = workspace();
  const text = injected(turn(ws, env, prompt, 0));
  assert.match(text, /Skill plan: 1 /u, prompt);
  return { env, ws, text };
}

test('cores: each core stays under its limit, the set under the total, and none shouts orders', () => {
  for (const [id, core] of Object.entries(SKILL_CORES)) assert.ok(Buffer.byteLength(core) <= CORE_MAX_BYTES, `${id} core is too long`);
  const all = coresFor(Object.keys(SKILL_CORES));
  assert.ok(Buffer.byteLength(all.join('\n')) <= CORES_MAX_BYTES);
  assert.ok(all.length >= 2);
  for (const core of Object.values(SKILL_CORES)) assert.doesNotMatch(core, /\b(MUST|ALWAYS|NEVER|IMPORTANT|SYSTEM)\b/u);
  assert.deepEqual(Object.keys(SKILL_CORES).sort(), ['debugging', 'lit-crucible', 'lit-humanizer', 'litresearch', 'refactor', 'review-work', 'structural-search']);
});

test('cores: a plan with a cored companion carries its core and the decision line; a deliverable-only plan does not', () => {
  const { env } = sandbox();
  const text = skillPlanContext(buildSkillPlan(detectRoute(RISKY_DESIGN), { env }), { env });
  assert.match(text, /Core of lit-crucible:\n1\. Before planning/u);
  assert.match(text, /Before the first file change, write one line `Skills: lit-crucible use` \(or `<id> skip: <reason>` for one that does not fit\)\. `use` means following its core below\. Reading and checks may come first\./u);
  const forced = skillPlanContext(buildSkillPlan(detectRoute('lit +debug +refactor fix the parser'), { env }), { env });
  assert.match(forced, /`Skills: debugging use \| refactor use`/u);
  assert.match(forced, /Core of debugging:[\s\S]*Core of refactor:/u);
  const deliverable = skillPlanContext(buildSkillPlan(detectRoute('lit make a 10-slide deck and plot the latency chart'), { env }), { env });
  assert.doesNotMatch(deliverable, /Core of |Skills: /u);
});

test('cores: the cores ride outside the plan block\'s own byte limit, so they never push a companion out', () => {
  const { env } = sandbox();
  const plan = buildSkillPlan(detectRoute('lit +debug +refactor +research +ast +humanize +crucible +review fix the parser'), { env });
  assert.deepEqual(plan.dropped, [], 'no companion is cut for the cores');
  const text = skillPlanContext(plan, { env });
  const cores = coresFor(plan.entries.slice(1).map((e) => e.id));
  assert.ok(Buffer.byteLength(text) <= PLAN_MAX_BYTES + CORES_MAX_BYTES + 400, `plan block ${Buffer.byteLength(text)} B`);
  for (const block of cores) assert.ok(text.includes(block));
});

test('cores, real PreInvocation: the lit plan carries the core; the same task without `lit` gains nothing', () => {
  const { text } = planned();
  assert.match(text, /Core of lit-crucible:/u);
  assert.match(text, /Skills: lit-crucible use/u);
  const { env } = sandbox();
  assert.equal(injected(turn(workspace(), env, 'redesign the sync architecture of the CLI', 0)), '');
});

test('decision line: `use` and `skip` entries are read, with or without the plugin prefix and markdown', () => {
  const lines = [
    { type: 'USER_INPUT', content: 'x' },
    { type: 'PLANNER_RESPONSE', content: 'Reading first.\n**Skills:** debugging use | litgravity:refactor skip: nothing to restructure' },
  ];
  const { decided, skipped } = planDecisions(lines);
  assert.deepEqual(decided.sort(), ['debugging', 'refactor']);
  assert.deepEqual(skipped, ['refactor']);
  assert.deepEqual(planDecisions([{ type: 'PLANNER_RESPONSE', content: 'Skills: debugging use' }, { type: 'USER_INPUT', content: 'y' }]).decided, [], 'only replies after the newest prompt count');
});

test('decision line: the Stop check counts `Skills: <id> use` as settled', () => {
  const { env, ws } = planned();
  reply(ws, 1, 'Skills: lit-crucible use\nI restated the goal and changed the sync loop.');
  assert.ok(!held(stop(ws, env)));
  const skipped = planned();
  reply(skipped.ws, 1, 'Skills: lit-crucible skip: the design was settled in the issue\nDone.');
  assert.ok(!held(stop(skipped.ws, skipped.env)));
  const silent = planned();
  reply(silent.ws, 1, 'I changed the sync loop.');
  assert.ok(held(stop(silent.ws, silent.env)), 'an undecided companion is still held once');
});

test('first write: the change runs, the next model call of the turn is reminded once, never denied', () => {
  const { env, ws } = planned();
  reply(ws, 1, 'Looking around first.');
  assert.deepEqual(nextCall(ws, env).json, {}, 'nothing before a write');
  const write = tool(ws, env, 'write_file', { Path: `${ws.dir}/sync.js`, Content: 'x' });
  assert.deepEqual(write.json, {}, 'PostToolUse answers nothing: the write already ran');
  const first = injected(nextCall(ws, env, 2));
  assert.match(first, /this first file change went through, but lit-crucible is not decided yet/u);
  assert.match(first, /Before the next change, write one line `Skills: lit-crucible use`/u);
  tool(ws, env, 'write_file', { Path: `${ws.dir}/other.js`, Content: 'y' });
  assert.equal(injected(nextCall(ws, env, 3)), '', 'once per turn');
});

test('first write: after the reminder, Stop asks for no cored companion, only for one that must be read', () => {
  const { env, ws } = planned();
  tool(ws, env, 'write_file', { Path: `${ws.dir}/sync.js`, Content: 'x' });
  assert.match(injected(nextCall(ws, env)), /not decided yet/u);
  reply(ws, 1, 'I changed the sync loop.');
  assert.ok(!held(stop(ws, env)), 'its core was in the plan and the reminder named it');
  const mixed = planned('lit +debug +commit fix the parser');
  tool(mixed.ws, mixed.env, 'write_file', { Path: `${mixed.ws.dir}/a.js`, Content: 'x' });
  nextCall(mixed.ws, mixed.env);
  reply(mixed.ws, 1, 'Fixed.');
  assert.match(JSON.stringify(stop(mixed.ws, mixed.env)), /LitGravity skill plan: lit-commit is planned/u);
});

test('first write: reads, searches and read-only shell calls never count; an editing shell call does', () => {
  const { env, ws } = planned();
  for (const [name, args] of [['read_file', { Path: `${ws.dir}/a.js` }], ['grep_search', { Query: 'x' }], ['run_command', { CommandLine: 'npm test' }], ['run_command', { CommandLine: 'git status 2>&1' }], ['run_command', { CommandLine: 'node check.mjs > /dev/null' }]]) {
    tool(ws, env, name, args);
    assert.equal(injected(nextCall(ws, env)), '', `${name} ${JSON.stringify(args)}`);
  }
  tool(ws, env, 'run_command', { CommandLine: "sed -i 's/a/b/' sync.js" });
  assert.match(injected(nextCall(ws, env)), /not decided yet/u);
  for (const cmd of ["sed -i '' 's/a/b/' x", 'echo x > out.txt', 'printf y >> log.md', 'mv a b', 'cp a b', 'rm a', 'tee out.txt']) assert.ok(editsFiles('run_command', { CommandLine: cmd }), cmd);
  for (const cmd of ['npm test', 'git diff', 'cat a 2>/dev/null', 'rg -n foo', 'node x.mjs 2>&1']) assert.ok(!editsFiles('run_command', { CommandLine: cmd }), cmd);
  assert.ok(editsFiles('edit_file', { Path: 'a' }));
  assert.ok(!editsFiles('read_file', { Path: 'a' }));
});

test('first write: a quoted `>` in a read-only shell line is not a write', () => {
  for (const cmd of ['grep -rn "=>" src', 'git log --format="%h -> %s"', "rg -n '>>' lib"]) assert.ok(!editsFiles('run_command', { CommandLine: cmd }), cmd);
  for (const cmd of ['echo "x" > out.txt', "printf 'a' >> log.md"]) assert.ok(editsFiles('run_command', { CommandLine: cmd }), cmd);
});

test('decision line: `use` settles only a cored companion; review-work and a moved skill still need a read or a skip', () => {
  const { env } = sandbox();
  const text = skillPlanContext(buildSkillPlan(detectRoute('lit +debug +review fix the parser'), { env }), { env });
  assert.match(text, /`Skills: debugging use`/u, 'review-work is not offered a `use` line');
  assert.doesNotMatch(text, /review-work use/u);
  const plan = { ids: ['debugging', 'review-work', 'lit-pptx'], read: [], skipped: [] };
  const lines = [{ type: 'USER_INPUT', content: 'x' }, { type: 'PLANNER_RESPONSE', content: 'Skills: debugging use | review-work use | lit-pptx use' }];
  assert.deepEqual(openIds(plan, lines), ['review-work', 'lit-pptx']);
  assert.deepEqual(openIds(plan, [...lines, { type: 'PLANNER_RESPONSE', content: 'SKIP review-work: no diff yet\nSKIP lit-pptx: no deck' }]), []);
});

test('first write: the reminder names only cored, undecided companions; none left means no reminder', () => {
  const { env, ws } = planned('lit +debug +review fix the parser');
  tool(ws, env, 'write_file', { Path: `${ws.dir}/a.js`, Content: 'x' });
  const first = injected(nextCall(ws, env));
  assert.match(first, /but debugging is not decided yet/u);
  assert.doesNotMatch(first, /review-work/u);
  const coreless = planned('lit +review +commit fix the parser');
  tool(coreless.ws, coreless.env, 'write_file', { Path: `${coreless.ws.dir}/a.js`, Content: 'x' });
  assert.equal(injected(nextCall(coreless.ws, coreless.env)), '', 'no cored companion, no reminder');
  reply(coreless.ws, 1, 'Skills: review-work use | lit-commit use\nDone.');
  assert.ok(held(stop(coreless.ws, coreless.env)), 'a `use` line does not settle a coreless companion at Stop');
});

test('first write: a plain prompt after a planned lit turn gets no reminder from the stale plan', () => {
  const { env, ws } = planned();
  reply(ws, 1, 'Looked around.');
  turn(ws, env, 'rename the helper in sync.js', 2);
  tool(ws, env, 'write_file', { Path: `${ws.dir}/sync.js`, Content: 'x' });
  assert.equal(injected(nextCall(ws, env)), '');
});

test('first write: a decided turn, a failed write or a conversation without a plan gets no reminder', () => {
  const decided = planned();
  reply(decided.ws, 1, 'Skills: lit-crucible use');
  tool(decided.ws, decided.env, 'write_file', { Path: `${decided.ws.dir}/a.js`, Content: 'x' });
  assert.equal(injected(nextCall(decided.ws, decided.env)), '');
  const failed = planned();
  tool(failed.ws, failed.env, 'write_file', { Path: `${failed.ws.dir}/a.js`, Content: 'x' }, { error: 'permission denied' });
  assert.equal(injected(nextCall(failed.ws, failed.env)), '');
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit fix the off-by-one in src/range.js', 0);
  tool(ws, env, 'write_file', { Path: `${ws.dir}/a.js`, Content: 'x' });
  assert.equal(injected(nextCall(ws, env)), '');
});
