import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, turn, injected } from './helpers.mjs';
import { detectRoute } from '../plugin/hooks/lib/routes.mjs';
import { buildSkillPlan, skillPlanLine, skillPlanContext, wantedText, PLAN_MAX_COMPANIONS, PLAN_MAX_BYTES } from '../plugin/hooks/lib/skill-plan.mjs';

const plan = (prompt, opts = {}) => buildSkillPlan(detectRoute(prompt), { env: opts.env ?? sandbox().env, workspace: opts.workspace ?? null, ...(opts.maxBytes ? { maxBytes: opts.maxBytes } : {}) });
const ids = (p) => p?.entries.map((e) => e.id) ?? null;

test('a task that names a deck and a figure plans lit-loop first, then both skills', () => {
  const p = plan('lit make a 10-slide deck and plot the latency chart from data.csv');
  assert.deepEqual(ids(p), ['lit-loop', 'lit-pptx', 'lit-scientific-visualization']);
  assert.match(skillPlanLine(p), /^Skill plan: 1 lit-loop \(primary\) → 2 lit-pptx /);
  assert.deepEqual(ids(plan('lit build a landing page and plot the latency chart from data.csv')), ['lit-loop', 'frontend-ui-ux', 'lit-scientific-visualization']);
  assert.deepEqual(ids(plan('lit build a landing page for the product')), ['lit-loop', 'frontend-ui-ux'], 'one deliverable joins lit-loop too');
  assert.deepEqual(ids(plan('make a 10-slide deck and plot the latency chart lit')), ['lit-loop', 'lit-pptx', 'lit-scientific-visualization'], 'a trailing lit plans the same');
});

test('workflow routes keep their own lead and the deliverables join them', () => {
  assert.equal(ids(plan('lit plan a 10-slide deck and a latency chart'))[0], 'lit-plan');
  assert.equal(detectRoute('lit review the dashboard branch and build a landing page').route, 'review-work');
  assert.equal(detectRoute('lit start plans/deck.md').route, 'start-work');
  assert.equal(detectRoute('lit adhd').route, 'lit-adhd');
});

test('more than three matches all join; only more than 8 companions or a block over the byte limit is cut, each cut named', () => {
  const p = plan('lit make a 10-slide deck, build a dashboard, plot the latency chart, draw a flow chart of the pipeline and make a lyric video');
  assert.deepEqual(ids(p).slice(0, 1), ['lit-loop']);
  for (const id of ['lit-pptx', 'frontend-ui-ux', 'lit-scientific-visualization', 'lit-diagram-drawer', 'lit-typographic-motion']) assert.ok(ids(p).includes(id), id);
  assert.deepEqual(p.dropped, [], 'nothing is cut under the limits');
  assert.equal(PLAN_MAX_COMPANIONS, 8);
  assert.equal(PLAN_MAX_BYTES, 3000);
  const many = buildSkillPlan(detectRoute('lit +viz +ui +qa +crucible +research +debug +deck +doc +diagram +schematic make it'), { env: sandbox().env });
  assert.equal(many.entries.length, 1 + PLAN_MAX_COMPANIONS);
  assert.deepEqual(many.dropped.map((d) => d.id), ['lit-diagram-drawer', 'lit-schematic']);
  assert.ok(many.dropped.every((d) => d.why === 'over the limit of 8 companions'));
  assert.match(skillPlanContext(many, { env: sandbox().env }), /Left out: lit-schematic \(over the limit of 8 companions\)\./);
  const tight = plan('lit make a 10-slide deck, build a dashboard, plot the latency chart, draw a flow chart of the pipeline and make a lyric video', { maxBytes: 1000 });
  assert.ok(tight.dropped.length > 0, 'a block over the limit is cut');
  assert.ok(tight.dropped.every((d) => d.why === 'the plan block would pass 1000 bytes'));
  assert.ok(Buffer.byteLength(skillPlanContext(tight, { env: sandbox().env })) <= 1000);
  assert.doesNotMatch(skillPlanContext(tight, { env: sandbox().env }), /catalog/i, 'the catalog goes before any skill');
  assert.equal(tight.entries[0].id, 'lit-loop', 'the lead is never cut');
});

test('a refused or asked-about deliverable is left out; the rest of the request still plans', () => {
  assert.deepEqual(ids(plan('lit make a chart of the latency, but no slide deck')), ['lit-loop', 'lit-scientific-visualization']);
  assert.deepEqual(ids(plan('lit make the latency chart instead of a slide deck')), ['lit-loop', 'lit-scientific-visualization']);
  assert.deepEqual(ids(plan('lit 이 데이터를 슬라이드 말고 그래프로 만들어줘')), ['lit-loop', 'lit-scientific-visualization']);
  assert.deepEqual(ids(plan('lit 발표자료도 만들 수 있어? 일단 그래프만 그려줘')), ['lit-loop', 'lit-scientific-visualization']);
  assert.deepEqual(ids(plan('lit is it possible to make a slide deck from this? for now plot the latency chart')), ['lit-loop', 'lit-scientific-visualization']);
  assert.equal(plan('lit is it possible to build a dashboard?'), null, 'only an asked-about deliverable: plain lit-loop');
});

test('R6f an English clause is a refusal only when a deliverable follows the negation', () => {
  for (const prompt of ["lit don't forget to add a latency chart", 'lit never mind the old notes, plot the latency chart', 'lit no rush: plot the latency chart', 'lit do not break the build and plot the latency chart']) {
    assert.ok(ids(plan(prompt) ?? { entries: [] }).includes('lit-scientific-visualization'), prompt);
  }
  for (const prompt of ['lit make a chart of the latency, but no slide deck', "lit make a chart of the latency, but don't make slides", 'lit make a chart of the latency, but never a deck', 'lit make a chart of the latency, without slides', 'lit make a chart of the latency, skip the presentation']) {
    assert.ok(!(ids(plan(prompt)) ?? []).includes('lit-pptx'), prompt);
    assert.ok((ids(plan(prompt)) ?? []).includes('lit-scientific-visualization'), prompt);
  }
  assert.equal(wantedText("don't forget to add a latency chart"), "don't forget to add a latency chart");
  assert.doesNotMatch(wantedText("make a chart, but don't make slides"), /slides/);
});

test('planned skills are required: the block says to read each SKILL.md or write SKIP <id>: <reason>', () => {
  const text = skillPlanContext(plan('lit make a 10-slide deck and plot the latency chart'), { env: sandbox().env });
  assert.match(text, /lit-loop is the base loop/);
  assert.match(text, /Settle each planned skill once: follow its core below when the `Skills:` line names it \(that line settles it\), else read its SKILL\.md with read_file when its part of the work starts, or write `SKIP <id>: <reason>` in your reply/);
  assert.doesNotMatch(text, /not orders/);
});

test('a plain prompt stays one route and its activation carries no plan', () => {
  assert.equal(plan('lit fix the flaky login test'), null);
  assert.equal(plan('lit plan a tiny todo app'), null);
  const { env } = sandbox();
  const ws = workspace();
  assert.doesNotMatch(injected(turn(ws, env, 'lit fix the flaky login test', 0)), /Skill plan:/);
});

test('fenced, inline-code and quoted text routes nothing', () => {
  assert.equal(plan('lit fix the parser for "build a dashboard and plot a chart" strings'), null);
  assert.equal(plan('lit fix the regex in `make a slide deck`'), null);
});

test('a moved companion that is not installed names its install command once; an installed copy is offered by path', () => {
  const { env, home } = sandbox();
  const missing = plan('lit build a landing page and plot the latency chart', { env });
  assert.match(skillPlanLine(missing), /lit-scientific-visualization \(not installed: ask the user y\/N once; on a yes run npx @litfamily\/litgravity extensions install lit-scientific-visualization --yes yourself\)/);
  assert.match(skillPlanLine(missing), /^Skill plan: 1 lit-loop \(primary\) → 2 frontend-ui-ux \(not installed/);
  mkdirSync(join(home, '.gemini', 'config', 'skills', 'lit-scientific-visualization'), { recursive: true });
  writeFileSync(join(home, '.gemini', 'config', 'skills', 'lit-scientific-visualization', 'SKILL.md'), '---\nname: lit-scientific-visualization\n---\n');
  const found = plan('lit build a landing page and plot the latency chart', { env });
  assert.match(skillPlanLine(found), /lit-scientific-visualization \(figures extension\)/);
  assert.match(skillPlanContext(found, { env }), /Companion files: lit-scientific-visualization: .*\.gemini\/config\/skills\/lit-scientific-visualization\/SKILL\.md/);
  assert.match(skillPlanContext(found, { env }), /Catalog \(installed here\): .*lit-plan — /);
  assert.doesNotMatch(skillPlanContext(missing, { env }), /Catalog[^\n]*lit-docx/, 'an uninstalled extension is never in the catalog');
});

test('a large or risky design ask adds lit-crucible first, never instead of the primary; an explain ask does not', () => {
  assert.deepEqual(ids(plan('lit redesign the sync architecture of the CLI')), ['lit-loop', 'lit-crucible']);
  assert.deepEqual(ids(plan('lit 인증 모듈을 재설계해줘')), ['lit-loop', 'lit-crucible']);
  assert.equal(plan('lit explain the architecture of this repo'), null);
});

test('`lit +viz +ui <task>` forces exactly that plan and reports unknown names', () => {
  const hit = detectRoute('lit +viz +ui +nope make the report');
  assert.deepEqual(hit.forced, ['viz', 'ui', 'nope']);
  assert.equal(hit.route, 'lit-loop');
  const p = buildSkillPlan(hit, { env: sandbox().env });
  assert.deepEqual(ids(p), ['lit-loop', 'lit-scientific-visualization', 'frontend-ui-ux']);
  const text = skillPlanContext(p, { env: sandbox().env });
  assert.match(text, /keep it exactly/);
  assert.match(text, /Ignored unknown plan names: \+nope/);
  assert.doesNotMatch(text, /Catalog/);
  assert.equal(detectRoute('lit +crucible plan the migration').route, 'lit-plan');
});

test('a read-only primary never gains a companion that writes', () => {
  const p = buildSkillPlan(detectRoute('lit +ui +crucible review the dashboard branch'), { env: sandbox().env });
  assert.equal(p.entries[0].id, 'review-work');
  assert.deepEqual(ids(p), ['review-work', 'lit-crucible']);
  assert.ok(p.dropped.some((d) => d.id === 'frontend-ui-ux' && /read-only/.test(d.why)));
  assert.equal(plan('lit research how others build a dashboard and plot charts'), null);
});

test('Korean and English prompts both reach the plan through PreInvocation, and the ledger keeps the ids', () => {
  const { env } = sandbox();
  const ws = workspace();
  const text = injected(turn(ws, env, 'lit 대시보드 화면을 만들고 지연시간 그래프를 그려줘', 0));
  assert.match(text, /LIT IGNITED · lit-loop/);
  assert.match(text, /Skill plan: 1 lit-loop \(primary\) → 2 frontend-ui-ux[^\n]* → 3 lit-scientific-visualization/);
  assert.match(text, /State the final plan on the line right after the ignition line/);
});
