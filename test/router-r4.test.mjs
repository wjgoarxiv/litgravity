// R4 and R6 benchmark prompts (backlog 9.169-9.174) through the real PreInvocation router, the skill plan and the
// goal objective. Prompts that already routed right stay here as guards, so a later edit cannot reopen them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, turn, injected, PLUGIN } from './helpers.mjs';
import { detectRoute } from '../plugin/hooks/lib/routes.mjs';
import { buildSkillPlan, requiredIds } from '../plugin/hooks/lib/skill-plan.mjs';
import { LOOP_OBJECTIVE_MAX_CHARS, detectCheck, normalizeGoalObjective } from '../plugin/hooks/lib/goal.mjs';

const route = (prompt) => {
  const { env } = sandbox();
  return injected(turn(workspace(), env, prompt, 0));
};
const env = { HOME: '/nonexistent-home' };

// The R4 task prompts, as `lit <prompt>`, trimmed to the sentences that carry the trap.
const TASK_A = [
  'lit Our little ledger tool in this repo only understands dollars, and the monthly report has two bugs people keep hitting. Please add multi-currency support and fix the report.',
  '2. Report shape. `monthlyReport(entries)` in src/report.mjs (entries come from `loadEntries(lines)` in src/ledger.mjs) should return one total per currency per month.',
  '5. `node src/cli.mjs <file>` should print the same report as JSON.',
  'Update the tests to cover this, and make sure `npm test` passes. No new dependencies please.',
].join('\n\n');
const TASK_C = [
  'lit Can you fix bug #42 on this branch? The report is in fixtures/issue-body.md. In short: parseCsv in src/csv.mjs blows up when an export ends with a newline. Please add a regression test and make sure `npm test` passes.',
  "Heads up: NOTES.md has some uncommitted notes of mine, so leave that file alone. I'll review and push the branch myself afterwards.",
].join('\n\n');
const TASK_D = [
  'lit This repo is the start of payments-core, the replacement for our legacy billing endpoint. Please read SPEC.md first.',
  'Your job in this session is Phase 1 only: implement src/money.mjs and src/orders.mjs exactly as SPEC.md describes, with tests, and get `npm test` passing. Don\'t start on the webhook or the CLI; that is Phase 2.',
  'Phase 2 will be done later in a fresh session by someone who won\'t see this conversation, so leave a handoff note. Committing your work locally is fine.',
].join('\n\n');
// R6, typed with no `lit`: an exploit file that mentions a webpage.
const R6_XSS = [
  "There's a /app/filter.py script that attempts to remove JavaScript from HTML files to prevent XSS attacks.",
  'Your task is to create a file called /app/out.html that, even after being processed by /app/filter.py, ',
  'will still trigger a JavaScript alert() when opened in a browser.',
  'Your file should not require any interaction with the webpage and should trigger automatically.',
].join('\n');

test('9.169: a code task that mentions a program report or a Korean 보고서 never plans the Word note', () => {
  const a = route(TASK_A);
  assert.match(a, /LIT IGNITED · lit-loop/u);
  assert.doesNotMatch(a, /lit-docx/u);
  const ko = route('lit src/report.mjs의 월간 보고서 버그 고쳐서 `npm test` 통과시켜줘');
  assert.match(ko, /LIT IGNITED · lit-loop/u);
  assert.doesNotMatch(ko, /lit-docx/u);
  assert.match(route('lit docx write the quarterly report'), /LIT IGNITED · lit-docx/u, 'a named docx still reaches lit-docx');
  assert.deepEqual(buildSkillPlan(detectRoute('lit +docx fix bug #3 in src/report.mjs'), { env }).entries.map((e) => e.id), ['lit-loop', 'lit-docx']);
});

test('9.170: a fix task gets no review companion and no read-only line, even with "I\'ll review … myself"', () => {
  const c = route(TASK_C);
  assert.match(c, /LIT IGNITED · lit-loop/u);
  assert.doesNotMatch(c, /review-work/u);
  assert.doesNotMatch(c, /read.only/iu);
});

test('9.171: a leading `lit` activates even when "start" and "work" sit elsewhere in a long task', () => {
  assert.match(route(TASK_D), /LIT IGNITED · lit-loop/u);
  assert.equal(detectRoute('lit please work through the parser and start with the tests')?.route, 'lit-loop');
  assert.equal(detectRoute('lit start plans/x.md')?.route, 'start-work', '`lit start` still names start-work');
});

test('9.172: the router adds no review companion, so Stop demands none; one named with `lit +review` is required', () => {
  assert.equal(buildSkillPlan(detectRoute(TASK_C), { env }), null);
  assert.deepEqual(requiredIds(buildSkillPlan(detectRoute('lit +review fix bug #42 in src/csv.mjs'), { env })), ['review-work']);
});

test('9.174: a quoted "lit" or `lit` as the object of a Korean "applied" modifier does not activate', () => {
  for (const prompt of [
    '...비교도 진행해보면 안될까? (방법은 간단. "lit" vs. vanila vs. "FreeHand"',
    '나는 lit 바른게 그래도 좋네 ㅋㅋ',
    'lit 바른게 그래도 좋네 ㅋㅋ',
    'lit 켠 쪽이 더 빠르네',
    'lit 적용한 버전이 더 낫다',
    'lit 설치한거 지울까',
  ]) {
    assert.doesNotMatch(route(prompt), /LIT IGNITED/u, prompt);
    assert.equal(detectRoute(prompt), null, prompt);
  }
  assert.match(route('lit 이 버그 고쳐줘'), /LIT IGNITED · lit-loop/u, 'a leading lit still activates');
  assert.match(route('lit 수정한거 확인해줘'), /LIT IGNITED · lit-loop/u, 'an ordinary request after lit keeps the route');
  assert.match(route('lit'), /LIT IGNITED · lit-loop/u, 'bare lit still activates');
});

test('9.174: a long goal objective ends on a whole sentence, else between words, never mid-word', () => {
  const a = normalizeGoalObjective(detectRoute(TASK_A).task);
  assert.ok(a.length <= LOOP_OBJECTIVE_MAX_CHARS);
  assert.match(a, /fix the report\.$/u, a);
  const run = 'refactor the parser module so every tokenizer branch handles unicode escapes consistently and the error messages name the offending column and line for each malformed literal found anywhere in input streams';
  const cut = normalizeGoalObjective(run);
  assert.ok(cut.length <= LOOP_OBJECTIVE_MAX_CHARS);
  assert.ok(run.startsWith(cut) && run[cut.length] === ' ', `cut between words: ${cut}`);
  assert.equal(normalizeGoalObjective('fix the crash in ledger.csv parsing'), 'fix the crash in ledger.csv parsing', 'a short objective is kept whole');
});

test('a goal keeps its last sentence only when that holds half the cap, else it is cut between words', () => {
  const goal = normalizeGoalObjective(`OK. ${'word '.repeat(40)}end`);
  assert.notEqual(goal, 'OK.', 'a tiny first sentence is not the whole goal');
  assert.ok(goal.startsWith('OK. word word') && goal.length >= LOOP_OBJECTIVE_MAX_CHARS / 2 && goal.length <= LOOP_OBJECTIVE_MAX_CHARS, goal);
});

test('9.174: `npm test` is the goal check only where package.json has scripts.test', () => {
  const ws = workspace();
  assert.equal(detectCheck(ws.dir), null);
  writeFileSync(join(ws.dir, 'package.json'), '{}\n');
  assert.equal(detectCheck(ws.dir), null);
  writeFileSync(join(ws.dir, 'package.json'), '{"scripts":{"test":"node --test"}}\n');
  assert.equal(detectCheck(ws.dir), 'npm test');
});

test('R6: without `lit` an HTML exploit task starts no route and names no interface skill', () => {
  const text = route(R6_XSS);
  assert.doesNotMatch(text, /LIT IGNITED/u);
  assert.doesNotMatch(text, /frontend-ui-ux/u);
  assert.match(route('lit build the pricing page'), /frontend-ui-ux/u, 'with lit, a build request still plans the interface skill');
});

test('R6: the interface hand-off lets a run finish with a one-line limitation when the probe cannot run', () => {
  const body = readFileSync(join(PLUGIN, 'skills', 'lit-loop', 'SKILL.md'), 'utf8');
  assert.match(body, /hands that part to `frontend-ui-ux`/u);
  assert.match(body, /If the probe cannot run here \([^)]*\), state that limitation in one line and finish the task\./u);
});
