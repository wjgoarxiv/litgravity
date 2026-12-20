import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { realpathSync } from 'node:fs';
import { sandbox, workspace, runHook, basePayload, turn, injected, PLUGIN } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { readStack } from '../plugin/hooks/lib/workflow-stack.mjs';
import { consentIsLive, proposeGoal, readGoalRecord } from '../plugin/hooks/lib/goal.mjs';
import { crucibleMode, pointsAtPlan } from '../plugin/hooks/lib/crucible-mode.mjs';

// lit-crucible's three jobs on agy, proven with hook fixtures only: no real `agy` session is started. The prompt is
// PreInvocation (invocationNum 0), the turn end is the Stop hook.

const CONV = 'conv-test-0001';
const stop = (ws, env) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
const held = (r) => r.json?.decision === 'continue';
const skill = (path) => readFileSync(join(PLUGIN, 'skills', path), 'utf8');
const modeLine = (text) => /Crucible mode: [^\n]*/u.exec(text)?.[0] ?? null;
const routeOf = (ws, env) => { try { return JSON.parse(readFileSync(sessionPath(ws.dir, CONV, env), 'utf8')).route ?? null; } catch { return null; } };

let step = 0;
const type = (ws, env, prompt) => injected(turn(ws, env, prompt, step++));

// A project with the named plans: `true` ticks row 1, `false` leaves all rows open. Rows are `- [ ] N. title`.
function project(plans = {}) {
  const { env } = sandbox();
  const ws = workspace();
  step = 0;
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  for (const [name, ticked] of Object.entries(plans)) {
    writeFileSync(join(ws.dir, 'plans', `${name}.md`), `# ${name}\n\n> Status: approved\n\n- [${ticked ? 'x' : ' '}] 1. first\n- [ ] 2. second\n- [ ] 3. third\n\n## Done when\n\ncheck: \`node --version\`\n`);
  }
  return { env, ws };
}

test('no plan: lit crucible keeps today\'s pre-planning turn, and a brief of its own keeps it even beside an open plan', () => {
  const { env, ws } = project();
  const text = type(ws, env, 'lit crucible');
  assert.equal(modeLine(text), null);
  assert.match(text, /LIT IGNITED · lit-crucible/);
  assert.equal(routeOf(ws, env), 'lit-crucible');
  for (const prompt of ['lit crucible a new billing export for the admin page', 'lit crucible plan a wedding', 'lit crucible 결제 내보내기 기능 새로 만들기']) {
    const other = project({ old: false });
    assert.equal(modeLine(type(other.ws, other.env, prompt)), null, prompt);
  }
});

test('a plan with no ticked row gets a premortem, from every spelling of the route, and the lit-plan gate stays unarmed', () => {
  for (const prompt of ['lit crucible', 'lit crucible the plan', 'lit crucible premortem', '/litgravity:lit-crucible', 'lit-crucible', 'lit crucible 이 계획 점검해줘']) {
    const { env, ws } = project({ demo: false });
    const text = type(ws, env, prompt);
    assert.match(modeLine(text), /^Crucible mode: plan premortem, plans\/demo\.md has 0 ticked and 3 open rows\.$/u, prompt);
    assert.match(text, /LIT IGNITED · lit-crucible · plan premortem · plans\/demo\.md/u, prompt);
    assert.match(text, /skills\/lit-crucible\/references\/premortem\.md/u, prompt);
    assert.doesNotMatch(text, /This is a planning turn/u, prompt);
    assert.equal(held(stop(ws, env)), false, `${prompt}: a premortem turn is no lit-plan turn, so no plan file is demanded`);
  }
});

test('a short hand-written checklist counts as a plan, as start-work counts it', () => {
  const { env, ws } = project();
  writeFileSync(join(ws.dir, 'plans', 'short.md'), '# Short\n\n- [ ] 1. First\n- [ ] 2. Second\n');
  assert.match(modeLine(type(ws, env, 'lit crucible')), /plan premortem, plans\/short\.md has 0 ticked and 2 open/u);
  writeFileSync(join(ws.dir, 'plans', 'short.md'), '# Short\n\n- [x] 1. First\n- [x] 2. Second\n');
  assert.equal(modeLine(type(ws, env, 'lit crucible')), null, 'a finished plan is not open');
});

test('a plan with a ticked row gets a mid-run check', () => {
  const { env, ws } = project({ demo: true });
  const text = type(ws, env, 'lit crucible');
  assert.match(modeLine(text), /^Crucible mode: mid-run check, plans\/demo\.md has 1 ticked and 2 open rows\.$/u);
  assert.match(text, /LIT IGNITED · lit-crucible · mid-run check · plans\/demo\.md/u);
  assert.equal(held(stop(ws, env)), false);
});

test('several open plans: one question, and a plan path in the prompt wins; a path that is not there names no plan', () => {
  const { env, ws } = project({ alpha: false, beta: true });
  const ask = type(ws, env, 'lit crucible');
  assert.match(modeLine(ask), /^Crucible mode: undecided\. Several plans are open \((?=.*plans\/alpha\.md)(?=.*plans\/beta\.md)[^)]*\)/u);
  assert.match(ask, /Ask the user which one to judge, in one question/u);
  assert.equal(held(stop(ws, env)), false);
  assert.match(modeLine(type(ws, env, 'lit crucible plans/alpha.md')), /plan premortem, plans\/alpha\.md/u);
  assert.match(modeLine(type(ws, env, '/litgravity:lit-crucible plans/beta.md before we go on')), /mid-run check, plans\/beta\.md/u);
  assert.match(modeLine(type(ws, env, 'lit crucible plans/gone.md')), /^Crucible mode: not found\./u, 'a named plan that is not there is said to be missing, and no other plan is judged');
  assert.equal(held(stop(ws, env)), false, 'and no plan file is demanded');
});

test('the plan waiting for a yes is the one judged, before the only-open-plan rule', () => {
  const { env, ws } = project({ alpha: false, beta: false });
  assert.match(modeLine(type(ws, env, 'lit crucible')), /undecided/u, 'two open plans and no question waiting');
  proposeGoal({ workspace: ws.dir, plan: 'plans/beta.md', conversationId: CONV });
  assert.ok(consentIsLive(readGoalRecord(ws.dir, 'consent')), 'the fixture holds a live question');
  assert.match(modeLine(type(ws, env, 'lit crucible')), /plan premortem, plans\/beta\.md/u);
});

test('this conversation\'s active run is judged, keeps its route and its frame on top, and the next lit plan gets its full contract', () => {
  const { env, ws } = project({ run: false });
  assert.match(type(ws, env, 'lit start plans/run.md'), /start-work/);
  const frames = () => readStack(ws.dir, CONV, env).frames.map((f) => `${f.skill}:${f.status}`);
  assert.deepEqual(frames(), ['start-work:active']);
  const text = type(ws, env, 'lit crucible');
  assert.match(modeLine(text), /^Crucible mode: mid-run check, plans\/run\.md has 0 ticked and 3 open rows; a start-work run of it is going in this conversation\.$/u);
  assert.equal(routeOf(ws, env), 'start-work', 'the run keeps the route, so its Stop hold goes on');
  assert.deepEqual(frames(), ['start-work:active']);
  assert.equal(held(stop(ws, env)), true, 'the run is still driven');
  // A plain question drops the route; the mid-run check takes the run up again, so Stop drives it.
  type(ws, env, 'what does row two do?');
  assert.equal(routeOf(ws, env), null);
  assert.match(modeLine(type(ws, env, 'lit crucible')), /a start-work run of it is going in this conversation/u);
  assert.equal(routeOf(ws, env), 'start-work');
  assert.equal(held(stop(ws, env)), true, 'the run is driven again');
  // A repeat in the same session names the plan again, in full.
  assert.match(modeLine(type(ws, env, 'lit crucible')), /mid-run check, plans\/run\.md/u);
  assert.match(type(ws, env, 'lit plan a search page'), /This is a planning turn/u);
});

test('a lit-plan route is not kept: judging a plan after lit plan holds no gate for a new plan file', () => {
  const { env, ws } = project({ old: false });
  assert.match(type(ws, env, 'lit plan a search page'), /This is a planning turn/u);
  assert.match(modeLine(type(ws, env, 'lit crucible plans/old.md')), /plan premortem, plans\/old\.md/u);
  assert.equal(routeOf(ws, env), null, 'no route record is left');
  assert.equal(held(stop(ws, env)), false);
  assert.match(type(ws, env, 'lit plan a search page'), /This is a planning turn/u, 'a later lit plan still gets its full contract');
});

test('the stuck-row offer: once per row, with the second nudge of an unchanged row, never with the first, silent while rows are ticked', () => {
  const { env, ws } = project();
  const plan = join(ws.dir, 'plans', 'run.md');
  const write = (a, b, extra = '') => writeFileSync(plan, `# Run\n\n> Status: approved\n\n- [${a}] 1. First\n- [${b}] 2. Second\n- [ ] 3. Third\n${extra}\n## Done when\n\ncheck: \`node --version\`\n`);
  write(' ', ' ');
  type(ws, env, 'lit start plans/run.md');
  const offer = /last nudge for this row.*lit-crucible/u;
  const next = () => stop(ws, env).json?.reason ?? '';

  assert.doesNotMatch(next(), offer, 'not at a new run\'s first nudge');
  write('x', ' ');
  const first = next();
  assert.match(first, /next: row 2/u);
  assert.doesNotMatch(first, offer, 'not with the first nudge on a row');
  const second = next();
  assert.match(second, /No row changed since the last stop/u);
  assert.match(second, offer, 'with the second');
  write('x', 'x');
  assert.doesNotMatch(next(), offer, 'silent while rows are being ticked');
  assert.match(next(), offer, 'the next row, at its second nudge');
  write('x', 'x', '- [ ] 4. Fourth\n');
  assert.equal(held(stop(ws, env)), true);
  const again = next();
  assert.match(again, /next: row 3/u);
  assert.doesNotMatch(again, offer, 'never twice for one row');
});

test('pointing at a plan is told from bringing a brief', () => {
  for (const task of ['', 'the plan', 'this run', 'premortem', 'the approved plan please', '지금 작업 점검', '이 계획 점검해줘']) assert.equal(pointsAtPlan(task), true, task);
  for (const task of ['plan a wedding', 'run the tests nightly on a new server', '작업 관리 앱 만들기', 'a new billing export']) assert.equal(pointsAtPlan(task), false, task);
});

test('the skill, its reference, lit-plan and start-work carry the modes, the answers and the two offers', () => {
  const body = skill('lit-crucible/SKILL.md');
  for (const re of [/Nothing to judge yet, or the prompt carries a brief of its own/u, /A plan whose rows are all open/u, /This conversation's run, or a plan with any ticked row/u, /references\/premortem\.md/u]) assert.match(body, re);
  const reference = skill('lit-crucible/references/premortem.md');
  for (const re of [/at most 25 lines/u, /Nothing\s+serious found/u, /points at a plan row, a file or a command/u, /new read-only child/u, /lit-verifier/u, /`CONTINUE`/u, /`FIX`/u, /`STOP`/u, /BLOCKED: <the decision>/u, /Never end the run yourself/u, /never ticks a\s+row/iu, /no\s+child can start[^.]*decide it yourself/iu]) assert.match(reference, re);
  assert.match(skill('lit-plan/SKILL.md'), /eight or more rows,? or a push, publish, migration or delete row[\s\S]{0,120}`lit crucible plans\/<slug>\.md`/u);
  assert.match(skill('start-work/SKILL.md'), /lit-crucible[\s\S]{0,200}hard to undo[\s\S]{0,80}took for granted proves false/u);
});

const ledgerOf = (ws) => { try { return readFileSync(join(ws.dir, '.litgravity', 'ledger', `${CONV}.jsonl`), 'utf8'); } catch { return ''; } };

test('B a plan path counts however it is written, and a path outside the project names nothing', () => {
  const { env, ws } = project({ a: false, b: false });
  const root = realpathSync(ws.dir);
  for (const path of ['`plans/a.md`', '@plans/a.md', '[plans/a.md]', '**plans/a.md**', '(plans/a.md)', `${root}/plans/a.md`, '../plans/a.md', './plans/a.md', 'plans/a.md를 점검해줘', 'plans/a.md.']) {
    assert.match(modeLine(type(ws, env, `lit crucible ${path}`)), /plan premortem, plans\/a\.md has/u, path);
    assert.match(modeLine(type(ws, env, `/litgravity:lit-crucible ${path}`)), /plan premortem, plans\/a\.md has/u, `slash ${path}`);
  }
  for (const path of ['/etc/plans/a.md', '../../../../../elsewhere/plans/a.md']) {
    assert.match(modeLine(type(ws, env, `lit crucible ${path}`)) ?? '', /^Crucible mode: not found\./u, path);
  }
});

test('B a named plan that cannot be read says so and starts no lit-plan turn, even with another plan open', () => {
  const { env, ws } = project({ other: false });
  const text = type(ws, env, 'lit crucible plans/gone.md');
  assert.match(modeLine(text), /^Crucible mode: not found\. plans\/gone\.md /u);
  assert.doesNotMatch(text, /plans\/other\.md/u, 'no different plan is offered');
  assert.doesNotMatch(text, /This is a planning turn/u);
  assert.equal(held(stop(ws, env)), false);
});

test('C premortem, mid-run and check-in select a plan only beside pointing words; a brief of its own is the packet', () => {
  for (const task of ['a daily check-in feature for the mobile app', 'premortem for a new billing export', 'mid-run progress bar for the uploader', 'check the plan for a new cache layer']) {
    assert.equal(pointsAtPlan(task), false, task);
    const { env, ws } = project({ open: false });
    assert.equal(modeLine(type(ws, env, `lit crucible ${task}`)), null, task);
  }
  for (const task of ['premortem', 'the plan premortem please', 'mid-run check', 'check-in on this run']) assert.equal(pointsAtPlan(task), true, task);
});

test('lit crucible.test.ts is failing and lit crucible/ folder cleanup do not take the crucible route', () => {
  for (const prompt of ['lit crucible.test.ts is failing', 'lit crucible/ folder cleanup', 'lit crucible.md needs a rewrite']) {
    const { env, ws } = project({ open: false });
    const text = type(ws, env, prompt);
    assert.equal(modeLine(text), null, prompt);
    assert.doesNotMatch(text, /lit-crucible/u, prompt);
  }
});

test('F run active, then a judging turn or a packet, then lit continue: the run is found again and Stop still holds it', () => {
  for (const prompt of ['lit crucible', 'lit crucible plans/other.md', 'lit crucible moving the billing queue to a new broker']) {
    const { env, ws } = project({ run: false });
    writeFileSync(join(ws.dir, 'plans', 'other.md'), '# other\n\n> Status: approved\n\n- [ ] 1. other first\n- [ ] 2. other second\n');
    type(ws, env, 'lit start plans/run.md');
    const frames = () => readStack(ws.dir, CONV, env).frames.map((f) => `${f.skill}:${f.status}`);
    assert.equal(held(stop(ws, env)), true, `${prompt}: the run is driven before`);
    type(ws, env, prompt);
    assert.ok(!ledgerOf(ws).includes('plans/other.md'), `${prompt}: the ledger names no plan it only judged`);
    type(ws, env, 'lit continue');
    assert.equal(routeOf(ws, env), 'start-work', prompt);
    assert.deepEqual(frames().filter((f) => f.startsWith('start-work')), ['start-work:active'], prompt);
    assert.equal(frames().at(-1), 'start-work:active', prompt);
    const driven = stop(ws, env);
    assert.equal(held(driven), true, `${prompt}: Stop still holds the run`);
    assert.match(driven.json.reason, /plans\/run\.md/u, `${prompt}: and it is the same plan`);
  }
});

test('F a judging turn after lit plan leaves no route record that a later lit continue or lit plan trips over', () => {
  const { env, ws } = project({ old: false });
  type(ws, env, 'lit plan a search page');
  type(ws, env, 'lit crucible plans/old.md');
  assert.equal(routeOf(ws, env), null, 'no lit-crucible route record is left behind');
  assert.doesNotMatch(type(ws, env, 'lit continue'), /already active/u);
  assert.match(type(ws, env, 'lit plan a search page'), /This is a planning turn/u);
});

test('G the offer is remembered per row number, for every offered row, and a reworded row brings no new one', () => {
  const { env, ws } = project();
  const plan = join(ws.dir, 'plans', 'run.md');
  const write = (a, b, two = 'Second') => writeFileSync(plan, `# Run\n\n> Status: approved\n\n- [${a}] 1. First\n- [${b}] 2. ${two}\n- [ ] 3. Third\n`);
  write(' ', ' ');
  type(ws, env, 'lit start plans/run.md');
  const offer = /last nudge for this row/u;
  const next = () => stop(ws, env).json?.reason ?? '';
  next();
  write('x', ' ');
  next();
  assert.match(next(), offer, 'row 2');
  write('x', 'x');
  next();
  assert.match(next(), offer, 'row 3');
  write('x', ' ', 'Second, reworded');
  next();
  assert.doesNotMatch(next(), offer, 'row 2 again, reworded: already offered');
  const run = JSON.parse(readFileSync(sessionPath(ws.dir, CONV, env).replace(/\.json$/, '.run.json'), 'utf8'));
  assert.deepEqual(run.crucibleOffered, ['2', '3'], 'every offered row is kept');
});

test('A the offer and start-work name the skill to load, the way agy loads it, and read like no shell command', () => {
  const { env, ws } = project();
  const plan = join(ws.dir, 'plans', 'run.md');
  const write = (a) => writeFileSync(plan, `# Run\n\n> Status: approved\n\n- [${a}] 1. First\n- [ ] 2. Second\n`);
  write(' ');
  type(ws, env, 'lit start plans/run.md');
  stop(ws, env);
  write('x');
  stop(ws, env);
  const text = stop(ws, env).json.reason;
  assert.match(text, /last nudge for this row: if it keeps failing, load the `lit-crucible` skill with read_file \(.*skills\/lit-crucible\/SKILL\.md\)/u);
  assert.doesNotMatch(text, /\bread \//u);
  assert.match(skill('start-work/SKILL.md'), /Load the `lit-crucible` skill with read_file/u);
});

test('D, E and H: the reference covers a run that drives itself, an open approval question and a plan nobody is running', () => {
  const reference = skill('lit-crucible/references/premortem.md');
  assert.match(reference, /the other rows go on[\s\S]{0,200}close\s+by itself[\s\S]{0,160}final report/u, 'D: STOP in a self-driving run');
  assert.match(reference, /FIX[\s\S]{0,400}needs the user's yes[\s\S]{0,120}`BLOCKED: <decision>`[\s\S]{0,100}instead of ending the turn/u, 'D: a FIX that needs a yes');
  assert.match(reference, /`yes` starts the plan as it stands now[\s\S]{0,200}`apply 1 and 2`/u, 'E');
  assert.match(reference, /CONTINUE[\s\S]{0,200}only when this conversation's\s+run is active[\s\S]{0,160}report[\s\S]{0,60}start nothing/u, 'H');
});

test('B a brief of its own that names a plan file not written yet is the packet; only pointing words make a missing plan "not found"', () => {
  for (const prompt of ['lit crucible a billing export, to be planned in plans/billing.md', 'lit crucible 결제 내보내기 기능을 `plans/billing.md`에 계획하기', 'lit crucible write the migration plan into **plans/billing.md** for the new broker']) {
    const { env, ws } = project({ other: false });
    assert.equal(modeLine(type(ws, env, prompt)), null, prompt);
  }
  for (const prompt of ['lit crucible plans/gone.md를 점검해줘', 'lit crucible **plans/gone.md**', 'lit crucible @plans/gone.md now', 'lit crucible [plans/gone.md].', 'lit crucible `plans/gone.md`를 점검해줘']) {
    const { env, ws } = project({ other: false });
    assert.match(modeLine(type(ws, env, prompt)) ?? '', /^Crucible mode: not found\. plans\/gone\.md /u, prompt);
  }
});

test('B a named file that exists but has no task rows, with nothing else said, is not a plan; with a brief beside it, the packet', () => {
  const { env, ws } = project({ other: false });
  writeFileSync(join(ws.dir, 'plans', 'notes.md'), '# Notes\n\nJust prose, no rows.\n');
  assert.match(modeLine(type(ws, env, 'lit crucible plans/notes.md')) ?? '', /^Crucible mode: not found\. plans\/notes\.md /u);
  assert.equal(modeLine(type(ws, env, 'lit crucible a new billing export described in plans/notes.md')), null);
});

// Second review (points 1-6).
test('S1 every judging turn (premortem, ask, not found) lets the turn end after an unfinished lit plan turn', () => {
  for (const prompt of ['lit crucible plans/p.md', 'lit crucible', 'lit crucible plans/zz.md']) {
    const { env, ws } = project(prompt === 'lit crucible' ? { p: false, q: false } : { p: false });
    type(ws, env, 'lit plan a search page');
    const text = type(ws, env, prompt);
    assert.ok(modeLine(text), `${prompt}: it judges`);
    assert.equal(held(stop(ws, env)), false, `${prompt}: Stop lets the turn end`);
    assert.equal(routeOf(ws, env), null, `${prompt}: no route record is left`);
  }
});

test('S2 short questions and checks about the plan or the run judge it; briefs of their own stay packets', () => {
  for (const prompt of ['문제없어?', '진행 상황이 어때요?', '이 계획 괜찮을까요?', '위험 없는지 확인해주세요', 'check the plan for risks', 'is this plan any good?', 'how is the run going?', 'review the plan', 'is it ok to continue?', '이 계획 괜찮아?', '진행 상황 점검해줘', '현재 계획 검토해줘', '이 계획 문제점 있는지 봐줘', '이대로 시작해도 돼?']) {
    const { env, ws } = project({ p: false });
    assert.match(modeLine(type(ws, env, `lit crucible ${prompt}`)) ?? '', /^Crucible mode: plan premortem/u, prompt);
  }
  for (const prompt of ['상태관리 위험 점검', '문제은행 리스크 검토해줘', '리뷰기능 문제점 찾아줘', '시작페이지 리스크 검토해줘', '리뷰사이트 문제점 찾아줘', '도서 리뷰 문제점 찾아줘', '맞춤 추천 리스크 검토', 'a theme', 'plan a wedding', 'a daily check-in feature for the mobile app', 'premortem for a new billing export', 'this release', 'should we split billing', 'mid-run retries for the importer', '결제 내보내기 기능 새로 만들기', 'hotel check-in flow redesign', 'review workflow for new hires', 'a risk dashboard']) {
    const { env, ws } = project({ p: false });
    assert.equal(modeLine(type(ws, env, `lit crucible ${prompt}`)), null, prompt);
  }
});

test('S3 a plan that is not there is not found in every spelling, and an existing plan typed plan:plans/a.md is found', () => {
  for (const spelled of ['`plans/no.md`', '"plans/no.md"', "'plans/no.md'", '<plans/no.md>', '[plans/no.md]', '**plans/no.md**', '@plans/no.md', 'premortem of plans/no.md', 'check plans/no.md for risks', '`plans/no.md`를 점검해줘']) {
    const { env, ws } = project({ p: false });
    assert.match(modeLine(type(ws, env, `lit crucible ${spelled}`)) ?? '', /^Crucible mode: not found\. plans\/no\.md /u, spelled);
  }
  const { env, ws } = project({ a: false });
  assert.match(modeLine(type(ws, env, 'lit crucible plan:plans/a.md')) ?? '', /plan premortem, plans\/a\.md has/u);
});

test('S4 a 200 KB prompt without spaces after lit crucible is answered at once', () => {
  const { env, ws } = project({ a: false });
  const blob = Buffer.alloc(150000, 7).toString('base64').replace(/(.{60})/gu, '$1/');
  for (const task of [blob, `${'a/'.repeat(100000)}`, `${'plans/'.repeat(30000)}`]) {
    const begun = process.hrtime.bigint();
    const text = type(ws, env, `lit crucible ${task}`);
    const ms = Number(process.hrtime.bigint() - begun) / 1e6;
    assert.equal(modeLine(text), null);
    assert.ok(ms < 1500, `whole hook turn ${ms} ms`);
  }
  const begun = process.hrtime.bigint();
  crucibleMode({ task: blob, workspace: ws.dir });
  crucibleMode({ task: 'a/'.repeat(100000), workspace: ws.dir });
  assert.ok(Number(process.hrtime.bigint() - begun) / 1e6 < 100);
});

test('S5 and S6 the texts say BLOCKED and Changed mid-run are indented lines, and the judging note forbids work only until the verdict', () => {
  const reference = skill('lit-crucible/references/premortem.md');
  assert.match(reference, /indented line[\s\S]{0,200}column zero/u);
  assert.match(reference, /`BLOCKED: <decision>`[\s\S]{0,200}indented/u);
  assert.match(skill('lit-crucible/SKILL.md'), /indented line/u);
  const { env, ws } = project({ a: false });
  const note = type(ws, env, 'lit crucible plans/a.md');
  assert.match(note, /[Uu]ntil (?:the|your) verdict is given/u);
  assert.match(note, /CONTINUE[\s\S]{0,200}same turn/u);
});
