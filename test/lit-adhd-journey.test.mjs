// The lit-adhd recap as a journey map (`lit adhd recap`): finished plans as stations on one route in date order, what
// runs now, what waits on the user (unpushed commits of the worktrees HANDOFF names, parked steps, HANDOFF "Ask" items,
// cancelled runs), the distance to the north star read from a plan's own north-star table, and one heavy-framed next
// step. Every number is read from a fixture record; a gauge appears only when both of its numbers are recorded.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { collectRewind, renderRewind, runRewindCli } from '../plugin/hooks/lib/rewind/collect.mjs';
import { displayWidth } from '../plugin/hooks/lib/rewind/gauge.mjs';
import { parseHandoffJourney, renderJourney, renderJourneyMarkdown } from '../plugin/hooks/lib/rewind/journey.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const cleanups = [];
afterEach(() => {
  while (cleanups.length) rmSync(cleanups.pop(), { recursive: true, force: true });
});

const at = (ms) => new Date(ms);
const mmdd = (ms) => `${String(at(ms).getMonth() + 1).padStart(2, '0')}-${String(at(ms).getDate()).padStart(2, '0')}`;
const hhmm = (ms) => `${String(at(ms).getHours()).padStart(2, '0')}:${String(at(ms).getMinutes()).padStart(2, '0')}`;
const strip = (text) => text.replace(/\u001b\[[0-9;]*m/gu, '');

const plan = (title, rows, extra = '') => `# ${title}\n\n${extra}## TL;DR (For humans)\n\n**What you'll get:** something.\n\n## Todos\n\n${rows.join('\n')}\n`;

// A workspace with three finished plans (one with only IMPOSSIBLE rows left), a north-star plan, a running start-work
// run with a parked step, a plan whose last run was cancelled, two background lanes with their reports, and a worktree
// named by HANDOFF that holds commits not pushed yet.
const workspace = ({ now = Date.now(), northStar = 'known', reports = 'all', lanes = true, dropped = false } = {}) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'adhd-journey-')));
  cleanups.push(home);
  const repo = join(home, 'repo');
  const plans = join(repo, 'plans');
  mkdirSync(plans, { recursive: true });
  const put = (name, text, ageMs) => {
    const path = join(plans, name);
    writeFileSync(path, text);
    utimesSync(path, at(now - ageMs), at(now - ageMs));
  };
  put('2026-12-10-alpha.md', plan('2026-12-10-alpha — Work Plan', ['- [x] 1. One', '- [x] 2. Two', '- [x] 3. Three'], 'Summary-ko: 알파 작업을 끝냄\n\n'), 5 * DAY);
  put('2026-12-12-beta.md', plan('Beta release', ['- [x] 1. One', '- [x] 2. Two']), 3 * DAY);
  put('2026-12-13-gamma.md', plan('Gamma port', ['- [x] 1. One', '- [x] 2. Two', '- [ ] 3. Cowork tab\n  IMPOSSIBLE: the app has no Cowork tab']), 2 * DAY);
  const measures = northStar === 'unknown'
    ? '| Score | not below vanilla | row 2 |\n| Cost | ≤ 1.10x | the bench, someday |\n'
    : '| Score | not below vanilla | the bench (row 2) |\n| Cost | ≤ 1.10x | row 2 |\n| Human touches | 0 | row 1 tmux QA |\n';
  put(
    '2026-12-14-north.md',
    `# North work\n\n## New north star\n\n| Measure | Bar | How it is measured |\n|---|---|---|\n${measures}\n## Todos\n\n- [x] 1. Zero-touch QA\n  PASS (0 touches)\n- [ ] 2. The cost check\n  Run 1: costRatio 1.41 (FAIL).\n  Final build 2026-12-16 (abc): bar NOT MET (see evidence).\n- [ ] 3. Docs\n`,
    4 * DAY,
  );
  if (northStar === 'none') rmSync(join(plans, '2026-12-14-north.md'));
  put('2026-12-15-delta.md', plan('Delta HUD version', ['- [ ] 1. Show `v<version>` in the HUD', '- [ ] 2. Two', '- [ ] 3. Three', '- [x] 4. Four']), HOUR);
  if (dropped) put('2026-12-11-zeta.md', plan('Zeta gold mode', ['- [x] 1. One', '- [ ] 2. Two', '- [ ] 3. Three'], '**Status:** dropped (maintainer, 2026-12-15)\n\n'), 4 * DAY);
  put('2026-12-16-epsilon.md', plan('Epsilon run', ['- [x] 1. One', '- [ ] 2. Two']), 2 * HOUR);
  const env = { HOME: home, XDG_STATE_HOME: join(home, 'state') };
  // The state folder of this workspace: a start-work frame on a stack, and the run files with their parked steps.
  const stateDir = dirname(sessionPath(repo, 'x', env));
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, 'conv-eps.stack.json'), JSON.stringify({ sessionId: 'conv-eps', frames: [{ skill: 'start-work', role: 'spine', status: 'active', at: at(now).toISOString(), ref: { plan: 'plans/2026-12-16-epsilon.md' } }] }));
  const run = (extra) => ({ startedAt: now - DAY, parked: [], denied: [], seen: [], completed: false, ...extra });
  writeFileSync(join(stateDir, 'conv-eps.run.json'), JSON.stringify(run({ plan: 'plans/2026-12-16-epsilon.md', parked: [{ id: 1, tier: 'B', command: 'git status', cwd: repo }] })));
  writeFileSync(join(stateDir, 'conv-delta.run.json'), JSON.stringify(run({ plan: 'plans/2026-12-15-delta.md', completed: true, cancelled: { at: at(now - 30 * 60_000).toISOString(), by: 'conv-x' } })));
  const reportDir = join(home, 'scratch', 'reports');
  mkdirSync(join(reportDir, 'b'), { recursive: true });
  writeFileSync(join(reportDir, 'a.md'), 'done\n');
  if (reports === 'all') writeFileSync(join(reportDir, 'b', 'report.md'), 'done\n');
  const lane = join(repo, '.worktrees', 'lane-x');
  mkdirSync(lane, { recursive: true });
  writeFileSync(join(lane, '.git'), 'gitdir: elsewhere\n');
  const table = lanes
    ? `  | Lane | Work | Worktree | Report |\n  |---|---|---|---|\n  | A | Fix the deps | \`.worktrees/lane-x\` | \`${join(reportDir, 'a.md')}\` |\n  | B | Fix the update | \`.worktrees/lane-y\` | \`.../reports/b/report.md\` |\n`
    : '';
  writeFileSync(join(repo, 'HANDOFF.md'), `# HANDOFF: 2026-12-19 — two lanes running; alpha shipped\n\n## Current State\n- Two lanes run.\n\n${table}\n## Next Steps\n1. Wait for the lanes, or check that each \`report.md\` exists.\n2. Re-run each lane's key gate yourself.\n   - sub item\n3. Ask the user about the release zip.\n`);
  const exec = (file, args, options = {}) => {
    if (args[0] === 'rev-list' && String(options.cwd).endsWith(join('.worktrees', 'lane-x'))) return '2\n';
    throw new Error('not a git repository');
  };
  return { home, repo, env, exec, now, stateDir };
};

const collect = (ws, extra = {}) => collectRewind({ cwd: ws.repo, env: ws.env, now: ws.now, exec: ws.exec, record: false, ...extra });
const widest = (text) => Math.max(...text.split('\n').map((line) => displayWidth(line)));
const cli = (ws, args, { isTTY = false, columns = 100, env = {} } = {}) => {
  let out = '';
  const status = runRewindCli(args, ws.repo, { env: { ...ws.env, ...env }, stdout: { isTTY, columns, write: (chunk) => { out += chunk; } }, stderr: { write: () => {} }, now: ws.now });
  assert.equal(status, 0);
  return out;
};

test('journey: finished plans sit on one route in date order, then what runs now, then the next plan, then the star', () => {
  const ws = workspace();
  const { journey } = collect(ws);
  assert.deepEqual(journey.stations.map(({ mark, kind, plan: name }) => `${mark}:${kind}:${name ?? '-'}`), [
    'done:plan:plans/2026-12-10-alpha.md',
    'done:plan:plans/2026-12-12-beta.md',
    'impossible:plan:plans/2026-12-13-gamma.md',
    'now:run:plans/2026-12-16-epsilon.md',
    'now:lanes:-',
    'next:plan:plans/2026-12-15-delta.md',
  ]);
  // A row that only shows `<version>` in inline code is not a scaffold placeholder: the plan counts.
  assert.deepEqual([journey.stations[5].done, journey.stations[5].total], [1, 4]);
  assert.equal(journey.stations[2].impossible, 'the app has no Cowork tab');
  const text = renderJourney(journey, { lang: 'ko', width: 100 });
  const route = text.split('\n').find((line) => line.includes('★'));
  assert.match(route, /^│ ✓━+✓━+◐━+●━+●┄+○┄+★ +│$/u);
  const list = text.split('\n').filter((line) => /^│ \d [✓◐●○] /u.test(line)).map((line) => line.slice(2, 5));
  assert.deepEqual(list, ['1 ✓', '2 ✓', '3 ◐', '4 ●', '5 ●', '6 ○']);
  assert.match(text, new RegExp(`1 ✓ ${mmdd(ws.now - 5 * DAY)}  알파 작업을 끝냄 +3/3  ██████████`, 'u'));
  assert.match(text, /3 ◐ .*Gamma port +2\/3  ██████░░░░/u);
  assert.match(text, /5 ● .*레인 2개 +보고서 2\/2 있음 · 게이지 없음/u);
  assert.match(text, /◐ = 남은 줄은 모두 "할 수 없음" 기록: the app has no Cowork tab/u);
});

test('journey: what waits on the user is unpushed commits, parked steps, HANDOFF asks and cancelled runs', () => {
  const ws = workspace();
  const { journey } = collect(ws);
  assert.deepEqual(journey.waiting.pushes, [{ name: 'lane-x', ahead: 2 }]);
  assert.deepEqual(journey.waiting.parked.map(({ plan: name, count }) => [name, count]), [['plans/2026-12-16-epsilon.md', 1]]);
  assert.deepEqual(journey.waiting.asks, ['Ask the user about the release zip.']);
  assert.deepEqual(journey.waiting.restarts.map(({ plan: name }) => name), ['plans/2026-12-15-delta.md']);
  assert.equal(journey.summary.waiting, 4);
  const text = renderJourney(journey, { lang: 'ko', width: 100 });
  assert.match(text, /⏳ push 허락 1건 \(하나씩 따로 yes\)/u);
  assert.match(text, /lane-x 2 커밋/u);
  assert.match(text, /⏳ 멈춘 단계 1개: Epsilon run/u);
  assert.match(text, /⏳ Ask the user about the release zip\./u);
  assert.match(text, /⏳ 취소된 실행을 다시 시작할지: Delta HUD/u);
  assert.match(text, new RegExp(`✕ ${mmdd(ws.now - 30 * 60_000)} ${hhmm(ws.now - 30 * 60_000)} 실행 취소: Delta HUD version`, 'u'));
});

test('journey: the north-star gauge comes from the plan\'s own table and measuring rows', () => {
  const ws = workspace();
  const { journey } = collect(ws);
  const star = journey.northStar;
  assert.equal(star.plan, 'plans/2026-12-14-north.md');
  assert.deepEqual(star.measures.map(({ name, row, met }) => [name, row, met]), [['Score', '2', false], ['Cost', '2', false], ['Human touches', '1', true]]);
  assert.deepEqual([star.met, star.total, star.known], [1, 3, true]);
  assert.deepEqual(star.notes, [{ row: '2', date: '2026-12-16', text: 'bar NOT MET' }]);
  // The roadmap total sums the ticked and all rows of the open plans: gamma 2/3, north 1/3, delta 1/4, epsilon 1/2.
  assert.deepEqual(journey.roadmap, { done: 5, total: 12 });
  const text = renderJourney(journey, { lang: 'ko', width: 100 });
  assert.match(text, /기준 통과 기록 +█+░+ +1\/3 +← 측정 줄이 체크된 기준/u);
  assert.match(text, /로드맵 줄 +█+░+ +5\/12 \(41%\)/u);
  assert.match(text, /✓ Human touches +1번 줄 체크됨/u);
  assert.match(text, /○ Score +2번 줄 열림/u);
  assert.match(text, /2번 줄 마지막 메모 \(12-16\): "bar NOT MET"/u);
  assert.match(text, /3일 넘게 손 안 댄 열린 계획 1개: north 1\/3/u);
});

test('journey: an unmeasured bar keeps the gauge unknown, and no north-star table says so', () => {
  const unknown = collect(workspace({ northStar: 'unknown' })).journey;
  assert.equal(unknown.northStar.known, false);
  assert.equal(unknown.northStar.measures[1].met, null);
  const text = renderJourney(unknown, { lang: 'ko', width: 100 });
  assert.match(text, /기준 통과 기록 +모름 — 측정 줄이 적히지 않은 기준 1개/u);
  assert.doesNotMatch(text, /기준 통과 기록 +█/u);
  const none = collect(workspace({ northStar: 'none' })).journey;
  assert.equal(none.northStar, null);
  assert.match(renderJourney(none, { lang: 'en', width: 100 }), /No north star on record/u);
});

test('journey: a north-star: pointer in HANDOFF picks the plan', () => {
  const ws = workspace();
  writeFileSync(join(ws.repo, 'plans', '2026-12-17-other.md'), plan('Other', ['- [ ] 1. One'], '## North star\n\n| Measure | Bar | How |\n|---|---|---|\n| Speed | fast | row 1 |\n\n'));
  assert.equal(collect(ws).journey.northStar.plan, 'plans/2026-12-17-other.md', 'the newest plan with a section wins');
  writeFileSync(join(ws.repo, 'HANDOFF.md'), '# HANDOFF: x\n\nnorth-star: plans/2026-12-14-north.md\n');
  assert.equal(collect(ws).journey.northStar.plan, 'plans/2026-12-14-north.md');
});

test('journey: the next step skips a HANDOFF item its records already meet, and keeps it when a report is missing', () => {
  const met = collect(workspace()).journey.next;
  assert.equal(met.text, 'Re-run each lane\'s key gate yourself.');
  assert.deepEqual(met.skipped, { step: 1, reports: 2 });
  const text = renderJourney(collect(workspace()).journey, { lang: 'ko', width: 100 });
  assert.match(text, /┃ ▶ Re-run each lane's key gate yourself\. +┃/u);
  assert.match(text, /HANDOFF 다음 1번은 이미 충족: 보고서 파일 2개 있음 → 2번부터/u);
  assert.match(text, /저절로 실행되지 않아요\./u);
  const missing = collect(workspace({ reports: 'one' })).journey.next;
  assert.equal(missing.text, 'Wait for the lanes, or check that each `report.md` exists.');
  assert.equal(missing.skipped, null);
});

test('journey: a HANDOFF step ending in a colon carries its sub-items, and a run cancelled before a later run asks nothing', () => {
  const parsed = parseHandoffJourney('# HANDOFF: 2026-12-19 — x\n\n## Next Steps\n1. For each report:\n   - re-run its gate;\n   - check no push happened.\n2. Then the docs.\n   - not folded\n');
  assert.deepEqual(parsed.steps.map(({ n, text }) => [n, text]), [[1, 'For each report: re-run its gate; check no push happened.'], [2, 'Then the docs.']]);
  const ws = workspace();
  // A run that ended after the cancel means the user moved on: only the last run to end can ask.
  writeFileSync(join(ws.stateDir, 'conv-later.run.json'), JSON.stringify({ plan: 'plans/2026-12-12-beta.md', startedAt: ws.now - 3 * HOUR, parked: [], denied: [], seen: [], completed: true, cancelled: { at: new Date(ws.now - 60_000).toISOString(), by: 'conv-x' } }));
  const { journey } = collect(ws);
  assert.deepEqual(journey.waiting.restarts, []);
  assert.equal(journey.stations.at(-1).cancelledAtMs, undefined);
});

test('journey: it fits 100 columns, degrades to a vertical route at 60, and never draws past the width', () => {
  const { journey } = collect(workspace());
  const wide = renderJourney(journey, { lang: 'ko', width: 100 });
  assert.equal(widest(wide), 100);
  for (const line of wide.split('\n').filter((row) => /^[╭│╰┏┃┗]/u.test(row))) assert.equal(displayWidth(line), 100, line);
  const narrow = renderJourney(journey, { lang: 'ko', width: 60 });
  assert.ok(widest(narrow) <= 60, `widest ${widest(narrow)}`);
  assert.match(narrow, /^ 출발$/mu);
  assert.match(narrow, /^ {2}✓ \d\d-\d\d {2}알파 작업을 끝냄 +3\/3 ████████$/mu);
  assert.match(narrow, /^ {2}★ 북극성 {2}기준 통과 기록 1\/3 · 로드맵 5\/12$/mu);
  assert.doesNotMatch(narrow, /3일 넘게/u, 'the stale-plan list stays in the wide view');
  for (const width of [40, 72, 99]) assert.ok(widest(renderJourney(journey, { lang: 'ko', width })) <= width, `width ${width}`);
  assert.ok(widest(renderJourney(journey, { lang: 'ko', width: 160 })) <= 100, 'a wide terminal still gets the 100-column map');
});

test('journey: labels follow --lang, English labels and plan titles, Korean labels and Summary-ko lines', () => {
  const { journey } = collect(workspace());
  const en = renderJourney(journey, { lang: 'en', width: 100 });
  for (const label of ['① The road so far', '② Running now', '③ Waiting on you', '④ To the north star', '⑤ One next step']) assert.match(en, new RegExp(label, 'u'));
  assert.match(en, /1 ✓ \d\d-\d\d {2}alpha +3\/3/u, 'English shows the plan\'s own title, without the scaffold suffix and date');
  assert.doesNotMatch(en, /[가-힣]/u, 'no Korean label in the English view');
  const ko = renderJourney(journey, { lang: 'ko', width: 100 });
  for (const label of ['① 지나온 길', '② 지금 돌아가는 것', '③ 나를 기다리는 것', '④ 북극성까지', '⑤ 다음 한 걸음']) assert.match(ko, new RegExp(label, 'u'));
  assert.match(ko, /한 줄 요약 {2}two lanes running; alpha shipped/u, 'the HANDOFF title stays as recorded');
});

test('journey: --recap prints plain text without NO_COLOR escapes, colour only on a terminal, and --json carries the journey', () => {
  const ws = workspace();
  const tty = cli(ws, ['--recap', '--lang', 'ko'], { isTTY: true });
  assert.match(tty, /\u001b\[/u, 'a colour terminal gets accents');
  const plainText = cli(ws, ['--recap', '--lang', 'ko'], { isTTY: true, env: { NO_COLOR: '1' } });
  assert.doesNotMatch(plainText, /\u001b\[/u);
  assert.match(plainText, /① 지나온 길/u);
  assert.doesNotMatch(cli(ws, ['--recap', '--lang', 'ko']), /\u001b\[/u, 'a pipe gets plain text');
  assert.equal(strip(tty), plainText, 'colour only adds accents, never text');
  const json = JSON.parse(cli(ws, ['--json']));
  assert.equal(json.journey.stations.length, 6);
  assert.equal(json.journey.northStar.total, 3);
});

test('journey: a conversation recap by --of keeps the old card, and the moved note leads the journey', () => {
  const ws = workspace();
  const card = cli(ws, ['--recap', '--of', 'ffffffff']);
  assert.match(card, /^## 🧾 리캡\n기록 없음: ffffffff/u);
  const moved = cli(ws, ['--recap', '--moved', '--lang', 'en']);
  assert.equal(moved.split('\n')[0], 'lit-recap moved into lit-adhd: this is its recap view.');
  assert.match(moved.split('\n')[1], /^╭─ 🔥 LIT · lit adhd · where you are /u);
});

test('journey: a workspace with no HANDOFF lanes and no records still reads, and says what it could not read', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'adhd-journey-empty-')));
  cleanups.push(home);
  const data = collectRewind({ cwd: home, here: true, env: { HOME: home, XDG_STATE_HOME: join(home, 'state') }, now: Date.now(), exec: () => { throw new Error('no git'); }, record: false });
  assert.deepEqual(data.journey.stations, []);
  const text = renderJourney(data.journey, { lang: 'ko', width: 100 });
  assert.match(text, /이 기간에 끝나거나 진행 중인 계획이 없어요/u);
  assert.match(text, /못 읽음: .*git/u);
  assert.match(text, /기다리는 것 없음/u);
});

test('journey: it paints the LIT look on a colour terminal, a pill, a gradient route, section frames, bold counts, orange waits and red cancels', () => {
  const { journey } = collect(workspace());
  const plainText = renderJourney(journey, { lang: 'ko', width: 100 });
  const tc = renderJourney(journey, { lang: 'ko', width: 100, color: true, depth: 'truecolor' });
  assert.equal(strip(tc), plainText, 'colour never changes the text');
  assert.match(plainText.split('\n')[0], /^╭─ 🔥 LIT · lit adhd · 어디까지 왔나 /u);
  assert.match(tc, /\u001b\[[0-9;]*48;2;125;207;255[0-9;]*m/u, 'the pill starts on the Tokyo Night cyan stop');
  assert.match(tc, /\u001b\[[0-9;]*1;38;2;255;215;95m●/u, 'the station running now is bold and bright');
  assert.match(tc, /38;2;224;175;104m★/u, 'the star is amber');
  assert.match(tc, /38;2;255;158;100m⏳/u, 'waiting items are orange');
  assert.match(tc, /38;2;247;118;142m✕/u, 'a cancel is red');
  assert.match(tc, /\u001b\[1[;0-9]*m3\/3/u, 'counts are bold');
  const route = tc.split('\n').find((line) => strip(line).includes('★'));
  const greens = new Set([...route.matchAll(/38;2;(\d+;\d+;\d+)m[✓◐━]/gu)].map((match) => match[1]));
  assert.ok(greens.size >= 3, `the finished part of the route is a gradient (${greens.size} colours)`);
  const fills = new Set([...tc.matchAll(/38;2;(\d+;\d+;\d+)m█/gu)].map((match) => match[1]));
  assert.ok(fills.size >= 3, 'gauge fills are a gradient');
  const c256 = renderJourney(journey, { lang: 'ko', width: 100, color: true, depth: '256' });
  assert.match(c256, /38;5;\d+m/u);
  assert.doesNotMatch(c256, /38;2;/u, 'a 256-colour terminal gets palette codes only');
  assert.equal(strip(c256), plainText);
  for (const width of [60, 100]) {
    for (const line of strip(renderJourney(journey, { lang: 'ko', width, color: true, depth: 'truecolor' })).split('\n')) assert.ok(displayWidth(line) <= width, line);
  }
});

test('journey: the colour depth follows COLORTERM and TERM on a terminal', () => {
  const ws = workspace();
  const run = (env) => cli(ws, ['--recap', '--lang', 'ko'], { isTTY: true, env });
  assert.match(run({ COLORTERM: 'truecolor' }), /38;2;/u);
  const fallback = run({ TERM: 'xterm-256color' });
  assert.match(fallback, /38;5;/u);
  assert.doesNotMatch(fallback, /38;2;/u);
});

test('journey: --format md draws the same five sections as GitHub markdown for a chat reply', () => {
  const ws = workspace();
  const { journey } = collect(ws);
  const md = renderJourneyMarkdown(journey, { lang: 'ko' });
  assert.match(md, /^## 🔥 LIT · lit adhd — 어디까지 왔나$/mu);
  assert.match(md, /^> \*\*한 줄 요약\*\* two lanes running; alpha shipped/mu);
  assert.match(md, /^```text\n✓━+✓━+◐━+●━+●┄+○┄+★/mu, 'the route stays a fenced text block');
  for (const heading of ['### ① 지나온 길', '### ② 지금 돌아가는 것', '### ③ 나를 기다리는 것', '### ④ 북극성까지', '### ⑤ 다음 한 걸음']) assert.match(md, new RegExp(`^${heading}`, 'mu'));
  assert.match(md, /^\| # \| \| 날짜 \| 계획 \| 진행 \|$/mu);
  assert.match(md, /^\| 1 \| ✅ \| \d\d-\d\d \| 알파 작업을 끝냄 \| `██████████` \*\*3\/3\*\* \|$/mu);
  assert.match(md, /^\| 3 \| 🟡 \| .*Gamma port/mu);
  assert.match(md, /^\| 4 \| 🔵 \| /mu);
  assert.match(md, /^\| 6 \| ⚪ \| 다음 \| /mu);
  assert.match(md, /⭐/u);
  assert.match(md, /^\| Human touches \| 0 \| 1번 줄 \| ✅ 체크됨 \|$/mu);
  assert.match(md, /\*\*기준 통과 기록\*\* `█+░+` \*\*1\/3\*\*/u);
  assert.match(md, /^- ⏳ \*\*push 허락 1건\*\*/mu);
  assert.match(md, /^- ❌ /mu);
  assert.match(md, /^> \*\*▶ Re-run each lane's key gate yourself\.\*\*/mu);
  assert.doesNotMatch(md, /\u001b\[/u);
  const unknown = renderJourneyMarkdown(collect(workspace({ northStar: 'unknown' })).journey, { lang: 'en' });
  assert.match(unknown, /\*\*Bars with a pass\*\* unknown — 1 bar names no measuring row/u);
  assert.match(unknown, /^## 🔥 LIT · lit adhd — where you are$/mu);
  // Record text cannot break the table or open markup.
  const hostile = renderJourneyMarkdown({ ...journey, stations: [{ ...journey.stations[0], summaryKo: 'a | b <script> **x**' }] }, { lang: 'ko' });
  assert.match(hostile, /a \\\| b ‹script› \\\*\\\*x\\\*\\\*/u);
  const out = cli(ws, ['--recap', '--lang', 'ko', '--format', 'md'], { isTTY: true });
  assert.match(out, /^## 🔥 LIT/u);
  assert.doesNotMatch(out, /\u001b\[/u, 'markdown never carries escapes, even on a terminal');
  assert.match(cli(ws, ['--recap', '--moved', '--format', 'md']), /^lit-recap moved into lit-adhd: this is its recap view\.\n## 🔥 LIT/u);
});

test('journey: emoji-presentation glyphs such as ⏳ ✅ ⭐ are two columns, as terminals draw them', () => {
  for (const glyph of ['⏳', '✅', '❌', '⭐', '⚪', '🔵', '🟡', '🔥']) assert.equal(displayWidth(glyph), 2, glyph);
  for (const glyph of ['✓', '●', '○', '◐', '★', '━', '█']) assert.equal(displayWidth(glyph), 1, glyph);
});

test('journey: --glyphs ascii and a non-UTF-8 locale draw an ASCII map at the same widths', () => {
  const ws = workspace();
  const { journey } = collect(ws);
  const ascii = renderJourney(journey, { lang: 'en', width: 100, glyphs: 'ascii' });
  assert.match(ascii, /^\| v=+v=+~=+\*=+\*\.+o\.+\* +\|$/mu);
  assert.doesNotMatch(ascii, /[^\x20-\x7e\n]/u, 'English ASCII output holds only ASCII');
  const unicode = renderJourney(journey, { lang: 'en', width: 100 });
  assert.deepEqual(ascii.split('\n').map(displayWidth), unicode.split('\n').map(displayWidth));
  assert.doesNotMatch(cli(ws, ['--recap', '--lang', 'en'], { columns: 60, env: { LANG: 'C' } }), /[^\x20-\x7e\n]/u, 'a C locale gets ASCII');
  assert.match(cli(ws, ['--recap', '--lang', 'en'], { columns: 60, env: { LANG: 'en_US.UTF-8' } }), /★/u);
  assert.doesNotMatch(cli(ws, ['--recap', '--lang', 'en', '--glyphs', 'ascii']), /[^\x20-\x7e\n]/u);
});

test('journey: a plan whose Status line says dropped is not open work, with no station, no roadmap rows and no stale reminder', () => {
  const data = collect(workspace({ dropped: true }));
  assert.equal(data.roadmap.plans.some((item) => item.plan === 'plans/2026-12-11-zeta.md'), false);
  assert.deepEqual(data.journey.roadmap, { done: 5, total: 12 });
  assert.deepEqual(data.journey.stalePlans.map(({ name }) => name), ['north']);
  assert.deepEqual(data.journey.dropped, [{ plan: 'plans/2026-12-11-zeta.md', title: 'Zeta gold mode', status: 'dropped' }]);
  assert.match(renderJourney(data.journey, { lang: 'ko', width: 100 }), /그만둔 계획 1개: Zeta gold mode/u);
  assert.equal(data.roadmap.stale.some((item) => item.plan === 'plans/2026-12-11-zeta.md'), false);
});

test('journey: the lit-adhd skill and the recap route name the journey view and the markdown reply', () => {
  const skill = readFileSync(new URL('../plugin/skills/lit-adhd/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /--recap[^\n]*--format md/u);
  assert.match(skill, /journey map/u);
  const reference = readFileSync(new URL('../plugin/skills/lit-adhd/references/recap-view.md', import.meta.url), 'utf8');
  assert.match(reference, /Summary-ko/u);
  assert.match(reference, /--glyphs ascii/u);
});

test('journey: plan rows are counted as LitClaude counts them, every column-zero checkbox row outside fences, F and C rows included', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'adhd-rows-')));
  cleanups.push(home);
  const now = Date.now();
  mkdirSync(join(home, 'plans'), { recursive: true });
  const put = (name, text) => { writeFileSync(join(home, 'plans', name), text); utimesSync(join(home, 'plans', name), at(now - HOUR), at(now - HOUR)); };
  put('mixed.md', '# Mixed\n\n## Todos\n\n- [x] 1. One\n- [x] 2. Two\n- [ ] 3. Three\n  IMPOSSIBLE: no tab\n- [x] F1. Final\n\n## Criteria\n\n- [x] C1 criterion one\n- [x] C2: criterion two\n- [ ] a row with no id\n\n```text\n- [ ] 9. a row in a fence\n```\n  - [ ] 10. an indented row\n');
  put('rest.md', '# Rest\n\n- [x] 1. One\n- [x] 2. Two\n- [ ] 3. Three\n  IMPOSSIBLE: no tab\n- [x] C1 criterion one\n');
  put('whole.md', '# Whole\n\n- [x] 1. One\n- [x] C1 criterion\n- [x] F1. Last\n');
  const data = collectRewind({ cwd: home, here: true, env: { HOME: home, XDG_STATE_HOME: join(home, 'state') }, now, exec: () => { throw new Error('no git'); }, record: false });
  const station = (name) => data.journey.stations.find((s) => s.plan === `plans/${name}.md`);
  assert.deepEqual([station('whole').done, station('whole').total, station('whole').mark], [3, 3, 'done']);
  assert.deepEqual([station('rest').done, station('rest').total, station('rest').mark], [3, 4, 'impossible']);
  assert.equal(station('rest').impossible, 'no tab');
  assert.deepEqual([station('mixed').done, station('mixed').total, station('mixed').mark], [5, 7, 'next']);
  assert.deepEqual(data.journey.roadmap, { done: 8, total: 11 }, 'the roadmap sums the open plans: mixed 5/7 and rest 3/4');
});

test('journey: a closed plan supplies no north star, whether it is the newest or the one HANDOFF points at', () => {
  const ws = workspace();
  const path = join(ws.repo, 'plans', '2026-12-14-north.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('# North work\n', '# North work\n\nStatus: superseded by plans/other.md\n'));
  utimesSync(path, at(ws.now - 4 * DAY), at(ws.now - 4 * DAY));
  assert.equal(collect(ws).journey.northStar, null);
  const handoff = join(ws.repo, 'HANDOFF.md');
  writeFileSync(handoff, `${readFileSync(handoff, 'utf8')}\nnorth-star: plans/2026-12-14-north.md\n`);
  const data = collect(ws);
  assert.equal(data.journey.northStar, null);
  assert.match(renderJourney(data.journey, { lang: 'ko', width: 100 }), /북극성 기록 없음/u);
});

test('journey: a finished litgoal is not an open roadmap row of the brief; an open one still is, and the journey map keeps no goal in its roadmap', () => {
  const ws = workspace();
  const before = collect(ws);
  const dir = join(ws.repo, '.litgravity', 'goals');
  mkdirSync(dir, { recursive: true });
  const goal = (status) => writeFileSync(join(dir, 'active.json'), JSON.stringify({ status, objective: 'Old goal', criteria: [{ id: 'c1', text: 'Evidence', status: 'open' }] }));
  goal('done');
  const closed = collect(ws);
  assert.equal(closed.sources.litgoal, 'ok');
  assert.deepEqual([closed.roadmap.progress.done, closed.roadmap.progress.total], [before.roadmap.progress.done, before.roadmap.progress.total]);
  goal('dropped');
  assert.deepEqual(collect(ws).roadmap.progress, closed.roadmap.progress, 'a dropped goal is closed too');
  goal('active');
  const open = collect(ws);
  assert.deepEqual([open.roadmap.progress.done, open.roadmap.progress.total], [before.roadmap.progress.done, before.roadmap.progress.total + 1]);
  assert.deepEqual(open.journey.roadmap, before.journey.roadmap);
});

test('journey: section 2 names every herdr agent that step 5 waits for, and never this pane or an idle one', () => {
  const ws = workspace();
  const agent = (pane_id, name, agent_status, title) => ({ pane_id, agent: name, agent_status, cwd: ws.repo, terminal_title_stripped: title });
  const agents = [agent('w1:p1', 'agy', 'working', 'me'), agent('w1:p2', 'muse', 'working', 'fix the port'), agent('w1:p3', 'codex', 'idle', 'resting')];
  const exec = (file, args, options) => (file === 'herdr' ? JSON.stringify({ result: { agents } }) : ws.exec(file, args, options));
  const data = collect(ws, { env: { ...ws.env, HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1' }, exec });
  assert.equal(data.lanes.count, 1);
  assert.deepEqual(data.journey.running.sessions, ['muse · fix the port']);
  for (const text of [renderJourney(data.journey, { lang: 'ko', width: 100 }), renderJourney(data.journey, { lang: 'ko', width: 60 }), renderJourneyMarkdown(data.journey, { lang: 'ko' })]) {
    assert.match(text, /다른 세션\**: muse · fix the port/u);
    assert.doesNotMatch(text, /resting/u);
  }
});

test('journey: the Korean next step to start a plan carries no particle that depends on the last letter, in the recap and the brief', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'adhd-particle-')));
  cleanups.push(home);
  const now = Date.now();
  mkdirSync(join(home, 'plans'), { recursive: true });
  writeFileSync(join(home, 'plans', 'prep.md'), '# 준비\n\n- [ ] 1. One\n- [ ] 2. Two\n');
  utimesSync(join(home, 'plans', 'prep.md'), at(now - HOUR), at(now - HOUR));
  const data = collectRewind({ cwd: home, here: true, env: { HOME: home, XDG_STATE_HOME: join(home, 'state') }, now, exec: () => { throw new Error('no git'); }, record: false });
  assert.equal(data.next.kind, 'start-plan');
  const recap = renderJourney(data.journey, { lang: 'ko', width: 100 });
  assert.match(recap, /start-work로 "[^"\n]*준비[^"\n]*" 시작/u);
  assert.doesNotMatch(recap, /준비을/u);
  const brief = renderRewind(data, { lang: 'ko', detail: true });
  assert.match(brief, /start-work로 "plans\/prep\.md" 시작/u);
  assert.doesNotMatch(brief, /\.md을 start-work/u);
});

test('journey: herdr is named as unread only when HERDR_ENV=1 and herdr fails', () => {
  const ws = workspace();
  const off = collect(ws);
  assert.equal(off.sources.herdr, undefined);
  assert.equal(off.journey.unread.includes('herdr'), false);
  assert.doesNotMatch(renderJourney(off.journey, { lang: 'en', width: 100 }), /herdr/u);
  const exec = (file, args, options) => { if (file === 'herdr') throw new Error('herdr failed'); return ws.exec(file, args, options); };
  const failed = collect(ws, { env: { ...ws.env, HERDR_ENV: '1' }, exec });
  assert.equal(failed.sources.herdr, 'unknown');
  assert.equal(failed.journey.unread.includes('herdr'), true);
  assert.match(renderJourney(failed.journey, { lang: 'en', width: 100 }), /Not read: .*herdr/u);
});
