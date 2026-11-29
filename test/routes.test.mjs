import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN } from './helpers.mjs';
import { SKILL_ROUTES, KEYWORD_ROUTES, SKILL_IDS, detectRoute, companionIntents } from '../plugin/hooks/lib/routes.mjs';

const FAMILY = JSON.parse(readFileSync(new URL('./fixtures/family-skills.json', import.meta.url), 'utf8'));
// A `lit <task>` with no route word is always lit-loop; the skill its task asks for joins it as the first companion.
const joins = (prompt) => {
  const hit = detectRoute(prompt);
  assert.equal(hit.route, 'lit-loop', prompt);
  return companionIntents(hit.task ?? '')[0] ?? null;
};

test('an intent task routes to lit-loop and its deliverable joins as a companion, never instead of it', () => {
  for (const prompt of ['lit build a landing page for the product', 'lit draw a P&ID of the hydrate reactor loop', 'lit make a lyric video for this song', 'lit make a 10-slide deck', 'make a 10-slide deck lit']) {
    const hit = detectRoute(prompt);
    assert.equal(hit.route, 'lit-loop', prompt);
    assert.equal(hit.keyword, null, prompt);
    assert.ok(hit.task, prompt);
  }
  assert.equal(joins('lit make a 10-slide deck'), 'lit-pptx');
});

test('the route table is the family skill list, each id once', () => {
  const ids = SKILL_ROUTES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), [...FAMILY].sort());
  for (const r of SKILL_ROUTES) assert.ok(r.when.length > 10 && r.when.length < 120, r.id);
});

test('every keyword route lands on a listed skill', () => {
  for (const [word, id] of Object.entries(KEYWORD_ROUTES)) assert.ok(SKILL_IDS.has(id), `${word} -> ${id}`);
});

test('every skill folder that ships is enrolled in the route table', () => {
  const dirs = readdirSync(join(PLUGIN, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const d of dirs) assert.ok(SKILL_IDS.has(d), `${d} has no route`);
});

test('all 42 family skills are shipped', () => {
  const dirs = new Set(readdirSync(join(PLUGIN, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name));
  assert.deepEqual(FAMILY.filter((id) => !dirs.has(id)), []);
});

test('bare lit, continue and restart words', () => {
  assert.deepEqual(
    { ...detectRoute('lit'), keyword: undefined },
    { route: 'lit-loop', keyword: undefined, bare: true, resume: false, restart: false, approve: null, direct: false, empty: true },
  );
  assert.equal(detectRoute('LIT').bare, true);
  const c = detectRoute('lit continue');
  assert.equal(c.resume, true);
  assert.equal(c.bare, true);
  const cw = detectRoute('lit resume the migration');
  assert.equal(cw.resume, true);
  assert.equal(cw.bare, false);
  const n = detectRoute('lit new plan the export');
  assert.equal(n.restart, true);
  assert.equal(n.route, 'lit-plan');
  assert.equal(n.bare, false);
  assert.equal(detectRoute('lit restart').empty, true);
});

test('D2 brainstorm words all reach lit-brainstorm', () => {
  for (const w of ['brainstorm', 'brainstorming', 'ideation', 'ideate', 'idea', 'ideas']) {
    assert.equal(detectRoute(`lit ${w} names for the tool`).route, 'lit-brainstorm', w);
  }
  assert.equal(detectRoute('lit ideation').route, 'lit-brainstorm');
});

test('D3 review picks plan or work and records a forced mode', () => {
  assert.equal(detectRoute('lit review').route, 'review-work');
  assert.equal(detectRoute('lit review').reviewMode, null);
  assert.equal(detectRoute('lit review plan').reviewMode, 'plan');
  assert.equal(detectRoute('lit review work now').reviewMode, 'work');
  assert.equal(detectRoute('lit review the diff').reviewMode, null);
});

test('A5 review-plan is a route of its own: every form opens review-work with plan mode forced and read only', () => {
  for (const prompt of ['review-plan plans/x.md', 'lit review plan plans/x.md', 'lit plan review plans/x.md', 'lit 계획 리뷰 plans/x.md', '/litgravity:review-plan plans/x.md', 'lit review-plan plans/x.md']) {
    const hit = detectRoute(prompt);
    assert.equal(hit?.route, 'review-work', prompt);
    assert.equal(hit.reviewMode, 'plan', prompt);
    assert.equal(hit.readOnly, true, prompt);
    assert.match(hit.task ?? '', /plans\/x\.md$/, prompt);
  }
  assert.equal(detectRoute('review-plan').reviewMode, 'plan', 'no path: the skill picks the plan');
  assert.equal(detectRoute('lit plan a review flow for the admin page').route, 'lit-plan', 'plan with a task stays lit-plan');
  assert.equal(detectRoute('lit plan the review screen').route, 'lit-plan');
  assert.equal(detectRoute('lit 계획 세워줘').route, 'lit-loop', '계획 alone is no route word');
  assert.equal(detectRoute('please review-plan this'), null, 'not first: prose');
  assert.equal(detectRoute('lit review work').readOnly, undefined);
});

test('R6e `lit plan review` is plan review only with nothing or a plan path after it; a planning request stays lit-plan', () => {
  for (const prompt of ['lit plan review process for onboarding PRs', 'lit plan review rotation for the on-call team', 'lit plan review: a checklist for releases']) {
    const hit = detectRoute(prompt);
    assert.equal(hit?.route, 'lit-plan', prompt);
    assert.equal(hit.reviewMode ?? null, null, prompt);
  }
  assert.notEqual(detectRoute('lit 계획 리뷰 절차를 짜줘')?.reviewMode, 'plan', 'Korean planning request');
  for (const prompt of ['lit plan review', 'lit plan review plans/x.md', 'lit plan review: plans/x.md', 'lit 계획 리뷰', 'lit 계획 리뷰 plans/x.md', 'lit plan review notes/plan.md']) {
    assert.equal(detectRoute(prompt)?.reviewMode, 'plan', prompt);
  }
});

test('litgoal and the other route words', () => {
  assert.equal(detectRoute('lit goal ship the export').route, 'litgoal');
  assert.equal(detectRoute('lit start plans/x.md').route, 'start-work');
  assert.equal(detectRoute('lit handoff').route, 'lit-handoff');
  assert.equal(detectRoute('lit research prior art').route, 'litresearch');
  assert.equal(detectRoute('lit fix the login redirect').route, 'lit-loop');
  assert.equal(detectRoute('lit: plan the thing').route, 'lit-plan');
});

test('activation is case-sensitive and ignores prose, code fences and look-alike words', () => {
  assert.equal(detectRoute('Lit me know'), null);
  assert.equal(detectRoute('literally anything'), null);
  assert.equal(detectRoute('```\nlit plan\n```'), null);
  assert.equal(detectRoute('the lit fuse'), null);
  assert.equal(detectRoute(42), null);
});

test('a run word typed last routes like one typed first, and the words before it are the task', () => {
  for (const [prompt, route, task] of [
    ['fix the parser bug lit', 'lit-loop', 'fix the parser bug'],
    ['로그인 버튼 고쳐줘. 부탁해 lit', 'lit-loop', '로그인 버튼 고쳐줘. 부탁해'],
    ['fix the parser bug LIT.', 'lit-loop', 'fix the parser bug'],
    ['로그인 버튼 고쳐줘 lit-loop', 'lit-loop', '로그인 버튼 고쳐줘'],
    ['fix the parser litwork', 'litwork', 'fix the parser'],
    ['port the ranker lit-hijack', 'lit-hijack', 'port the ranker'],
  ]) {
    const hit = detectRoute(prompt);
    assert.equal(hit?.route, route, prompt);
    assert.equal(hit.task, task, prompt);
    assert.equal(hit.trailing, true, prompt);
    assert.equal(hit.bare, false, prompt);
  }
  for (const prompt of ['what does lit-loop do?', 'should I use lit?', 'the lit fuse', 'Fix it Lit', 'fix it lit-plan', 'fix it lit-humanizer', 'fix it splitlit', '```\nfix it lit\n```']) {
    assert.equal(detectRoute(prompt), null, prompt);
  }
});

test('skill ids typed as the first word, plain or as a slash command, route directly', () => {
  for (const p of ['lit-plan x', '/lit-plan x', '/litgravity:lit-plan x', 'litgoal set it', '/start-work plans/a.md', '/debugging the crash']) {
    assert.equal(detectRoute(p).direct, true, p);
  }
  assert.equal(detectRoute('/lit-plan x').route, 'lit-plan');
  assert.equal(detectRoute('/start-work plans/a.md').route, 'start-work');
  assert.equal(detectRoute('/lit'), null);
  assert.equal(detectRoute('start-work plans/a.md'), null, 'without the slash it is prose');
});

test('schematic keywords and natural-language intent route to lit-schematic', () => {
  for (const word of ['schematic', 'pid', 'pfd', 'cutaway', '계통도', '공정도', '모식도', '장치도']) {
    assert.equal(detectRoute(`lit ${word} of the reactor loop`).route, 'lit-schematic', word);
  }
  for (const prompt of [
    'lit draw a P&ID of the hydrate reactor loop',
    'lit 논문용 실험 장치 모식도 만들어줘',
    'lit isometric cutaway of a stirred autoclave',
    'lit 반응기 단면도',
    'lit draw the PFD for the absorber section',
    'lit 공정 계통도 그려줘',
    'lit 실험 장치 그림 그려줘',
  ]) {
    assert.equal(joins(prompt), 'lit-schematic', prompt);
  }
});

test('schematic near-miss negatives stay with their owners', () => {
  assert.notEqual(joins('lit 단면도 데이터로 그래프 그려줘'), 'lit-schematic');
  assert.equal(joins('lit P&ID 설명 보고서 작성해줘'), null);
  assert.equal(joins('lit P&ID 모니터링 대시보드 만들어줘'), 'frontend-ui-ux');
  assert.equal(joins('lit fix the database schema migration'), null);
  assert.equal(detectRoute('lit diagram the service architecture').route, 'lit-diagram-drawer');
});

test('film-making tasks route to the motion skill; footage editing does not', () => {
  assert.equal(joins('lit make a lyric video for this song'), 'lit-typographic-motion');
  assert.equal(detectRoute('lit 영상 만들어줘').route, 'lit-typographic-motion');
  assert.equal(joins('lit trim the video to ten seconds'), null);
  assert.equal(joins('lit add captions to the clip'), null);
});

test('every skill is reachable three ways: `lit <id>`, a bare id as the first word, and the slash command', () => {
  for (const id of SKILL_IDS) {
    assert.equal(detectRoute(`lit ${id} the task`).route, id, `lit ${id}`);
    assert.equal(detectRoute(`/litgravity:${id} the task`).route, id, `/litgravity:${id}`);
    assert.equal(detectRoute(`/${id} the task`).direct, true, `/${id}`);
  }
});

test('the route words the skill documents reach their skills: wikify, autoresearch, readme, deck and doc words, diagrams, figures, code, structural search, frontend', () => {
  const want = {
    wikify: 'wikify', wiki: 'wikify', autoresearch: 'autoresearch', readme: 'readme-studio',
    deck: 'lit-pptx', slides: 'lit-pptx', pptx: 'lit-pptx', docx: 'lit-docx',
    schematic: 'lit-schematic', pid: 'lit-schematic', pfd: 'lit-schematic', cutaway: 'lit-schematic',
    diagram: 'lit-diagram-drawer', 다이어그램: 'lit-diagram-drawer', figure: 'lit-scientific-visualization', plot: 'lit-scientific-visualization',
    code: 'lit-code', tdd: 'lit-code', structural: 'structural-search', codemod: 'structural-search', typecheck: 'lsp',
    motion: 'lit-typographic-motion', film: 'lit-typographic-motion', 영상: 'lit-typographic-motion',
    frontend: 'frontend-ui-ux', ui: 'frontend-ui-ux',
  };
  for (const [word, id] of Object.entries(want)) assert.equal(detectRoute(`lit ${word} for the project`).route, id, word);
  assert.equal(detectRoute('lit comment out the dead branch').route, 'lit-loop', 'ordinary verbs stay with lit-loop');
});

test('English build-intent routes to frontend-ui-ux; BI and backend stay out', () => {
  assert.equal(joins('lit build a landing page for the product'), 'frontend-ui-ux');
  assert.equal(joins('lit create a dashboard for the team'), 'frontend-ui-ux');
  assert.equal(joins('lit design the homepage layout'), 'frontend-ui-ux');
  assert.notEqual(joins('lit build the backend API'), 'frontend-ui-ux');
  assert.notEqual(joins('lit build a Grafana dashboard'), 'frontend-ui-ux');
  assert.notEqual(detectRoute('lit explain CSS grid').route, 'frontend-ui-ux');
});
