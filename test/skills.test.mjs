import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN } from './helpers.mjs';
import { checkPlan, uncoveredPaths } from '../plugin/skills/lit-plan/scripts/check-plan.mjs';
import { checkGoal } from '../plugin/skills/litgoal/scripts/check-goal.mjs';

const PLAN_CHECK = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'check-plan.mjs');
const GOAL_CHECK = join(PLUGIN, 'skills', 'litgoal', 'scripts', 'check-goal.mjs');
const node = (args, cwd) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });

function skeleton(slug = 'demo-plan') {
  const r = node([PLAN_CHECK, '--skeleton', slug], PLUGIN);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const fill = (text) => text.replace(/<fill[^>]*>/g, 'x').replace('Status: x', 'Status: approved');

test('lit-plan: the shipped plan template is structurally valid once its placeholders are filled, and not before', () => {
  const raw = checkPlan(skeleton());
  assert.equal(raw.ok, false);
  assert.ok(raw.problems.some((p) => /placeholders/.test(p)));
  const filled = checkPlan(fill(skeleton()));
  assert.deepEqual(filled.problems, []);
  assert.equal(filled.rows, 1);
  assert.equal(filled.finals, 4);
});

test('lit-plan: the checker finds indented rows, bad numbering, missing labels, order and open rows', () => {
  const ok = fill(skeleton());
  assert.ok(checkPlan(ok.replace('- [ ] 1. x', '  - [ ] 1. x')).problems.some((p) => /indented task row/.test(p)));
  assert.ok(checkPlan(ok.replace('- [ ] 1. x', '- [ ] 2. x')).problems.some((p) => /not consecutive/.test(p)));
  assert.ok(checkPlan(ok.replace('  - Acceptance: x\n', '')).problems.some((p) => /missing "Acceptance:"/.test(p)));
  assert.ok(checkPlan(ok.replace('## Scope', '## Scopes')).problems.some((p) => /missing section: ## Scope/.test(p)));
  assert.ok(checkPlan(ok.replace('Status: approved', 'Status: maybe')).problems.some((p) => /unknown Status/.test(p)));
  assert.ok(checkPlan(ok, { complete: true }).problems.some((p) => /row still open/.test(p)));
  const ticked = ok.replace(/^- \[ \] /gm, '- [x] ');
  assert.deepEqual(checkPlan(ticked, { complete: true }).problems, []);
  const fenced = `${ok}\n\`\`\`\n  - [ ] 9. example row inside a fence\n\`\`\`\n`;
  assert.deepEqual(checkPlan(fenced).problems, [], 'rows inside code fences are examples, not structure');
});

test('lit-plan: a todo that names an absolute path outside the project needs a covering `Scope roots:` line', () => {
  const ok = fill(skeleton());
  const outside = ok.replace('  - Files: `x`', '  - Files: `/srv/data/input.csv`, `/work/proj/src/a.js`, `plans/x.md`');
  assert.deepEqual(uncoveredPaths(outside, '/work/proj'), ['/srv/data/input.csv']);
  assert.ok(checkPlan(outside, { root: '/work/proj' }).problems.some((p) => /\/srv\/data\/input\.csv, outside the project.*Scope roots:/.test(p)));
  assert.deepEqual(checkPlan(outside).problems, [], 'without a project root the check stays off');

  const covered = outside.replace('## Scope\n', '## Scope\n\nScope roots: /srv/data (read)\n');
  assert.deepEqual(uncoveredPaths(covered, '/work/proj'), []);
  assert.deepEqual(checkPlan(covered, { root: '/work/proj' }).problems, []);
  assert.deepEqual(uncoveredPaths(outside.replace('## Scope\n', '## Scope\n\nScope roots: /srv/database (read)\n'), '/work/proj'), ['/srv/data/input.csv'], 'a sibling prefix does not cover');

  const fenced = ok.replace('## Final verification wave', '```\n- Files: `/etc/hosts`\n```\n\n## Final verification wave');
  assert.deepEqual(uncoveredPaths(fenced, '/work/proj'), [], 'a fenced example is not a todo path');
  const prose = ok.replace('## Scope\n', '## Scope\n\nNever touch /etc/hosts or https://example.com/a/b, and run /litgravity:lit-plan.\n');
  assert.deepEqual(uncoveredPaths(prose, '/work/proj'), [], 'only todo rows are read; URLs and slash routes are no paths');
});

// A5 fixtures: the filled template plus a second row with a TASK: brief, the dependency matrix and the seven parts.
const ROW2 = '- [ ] 2. y\n  - What to do: y\n  - Files: `y`\n  - References: y\n  - Tests: y\n  - Acceptance: y\n  - QA scenario: none: data only\n  - Depends on: 1\n  - Commit: no\n  - TASK: port the parser. DELIVERABLE: a patch. SCOPE: src/. VERIFY: npm test.\n\n';
const MATRIX = '| Row | Needs first | Same lane as | Runs with | Who else must act |\n| --- | --- | --- | --- | --- |\n| 1 | - | main checkout | - | none |\n| 2 | 1 | worktree wt-2 | - | none |\n\n';
const PARTS = {
  Executors: '| Row | Executor | Why | Fallback |\n| --- | --- | --- | --- |\n| 1 | main session | small edit | - |\n| 2 | invoke_subagent lit-executor | runs beside row 1 | main session |',
  Isolation: 'Row 2 works in its own worktree; every lane has its own scratch folder.',
  Concurrency: 'At most two rows at a time, queued per repository.',
  'Hand-back': 'Each lane writes .litgravity/evidence/demo/task-<N>.md and replies with that path.',
  Watchdog: 'Ten minutes of silence, then one send_message, then the main session takes the row over.',
  'Courier rows': 'none',
  'Guard notes': 'Lanes do not commit; each lane first compares its checkout with origin/main.',
};
function delegating(parts = PARTS, { matrix = MATRIX, row2 = ROW2 } = {}) {
  const section = `## Orchestration\n\n${Object.entries(parts).map(([k, v]) => `### ${k}\n${v}\n`).join('\n')}\n`;
  return fill(skeleton()).replace(/^Orchestration: single lane\n/m, '').replace('## Execution strategy\n', `## Execution strategy\n\n${matrix}`)
    .replace('## Todos\n', `${section}## Todos\n`).replace('## Final verification wave', `${row2}## Final verification wave`);
}
const without = (name) => Object.fromEntries(Object.entries(PARTS).filter(([k]) => k !== name));
const found = (text, re) => checkPlan(text).problems.some((p) => re.test(p));

test('A5 lit-plan: a delegating plan needs the dependency matrix and ## Orchestration, and names the missing part', () => {
  assert.deepEqual(checkPlan(delegating()).problems, [], 'matrix and all seven parts');
  const bare = fill(skeleton()).replace('## Final verification wave', `${ROW2}## Final verification wave`).replace(/^Orchestration: single lane\n/m, '');
  assert.ok(found(bare, /row 2 hands work to a lane.*missing the dependency matrix/), checkPlan(bare).problems.join('\n'));
  assert.ok(found(bare, /missing section: ## Orchestration/));
  assert.ok(found(delegating(PARTS, { matrix: '' }), /missing the dependency matrix/));
  assert.ok(!found(delegating(PARTS, { matrix: '' }), /missing section: ## Orchestration/));
  assert.ok(found(`${bare}`.replace('## Execution strategy\n', '## Execution strategy\n\nOrchestration: single lane\n'), /cannot say "Orchestration: single lane"/));
});

test('A5 lit-plan: one lane passes with `Orchestration: single lane`, and an old plan with no delegation still passes', () => {
  const single = fill(skeleton());
  assert.match(single, /^Orchestration: single lane$/m, 'the template holds the line');
  assert.deepEqual(checkPlan(single).problems, []);
  const old = single.replace(/^Orchestration: single lane\n/m, '').replace('## Execution strategy\n', '## Execution strategy\n\n| Row | Depends on | Blocks | Can run with |\n| --- | --- | --- | --- |\n| 1 | - | - | - |\n\n');
  assert.deepEqual(checkPlan(old).problems, []);
});

test('A5 lit-plan: each of the seven parts is required and named when missing', () => {
  for (const name of ['Executors', 'Isolation', 'Concurrency', 'Hand-back', 'Watchdog', 'Courier rows', 'Guard notes']) {
    assert.ok(found(delegating(without(name)), new RegExp(`missing ### ${name}$`)), name);
  }
  assert.ok(found(delegating({ ...PARTS, Watchdog: '' }), /### Watchdog is empty/));
});

test('A5 lit-plan: rows on one lane never run together; delegated rows need a fallback; courier rows need question, answer file and fallback', () => {
  const clash = MATRIX.replace('| 1 | - | main checkout | - | none |', '| 1 | - | main checkout | 2 | none |').replace('| 2 | 1 | worktree wt-2 | - | none |', '| 2 | - | `main checkout` | 1 | none |');
  assert.ok(found(delegating(PARTS, { matrix: clash }), /rows 1 and 2 share the lane "main checkout" and cannot run together/));
  const apart = clash.replace('| 2 | - | `main checkout` | 1 | none |', '| 2 | - | worktree wt-2 | 1 | none |');
  assert.deepEqual(checkPlan(delegating(PARTS, { matrix: apart })).problems, []);

  const noFallback = { ...PARTS, Executors: PARTS.Executors.replace('| runs beside row 1 | main session |', '| runs beside row 1 | - |') };
  assert.ok(found(delegating(noFallback), /Executors row 2: a delegated row needs a Fallback/));

  const courier = (cells) => ({ ...PARTS, 'Courier rows': `| Row | Question | Where to ask | Answer file | Meanwhile | If no answer |\n| --- | --- | --- | --- | --- | --- |\n| 2 | ${cells} |` });
  assert.deepEqual(checkPlan(delegating(courier('Which region? | the dashboard | plans/answers/region.md | 1 | eu-west'))).problems, []);
  assert.ok(found(delegating(courier(' - | the dashboard | plans/answers/region.md | 1 | eu-west')), /Courier rows row 2: missing Question$/));
  assert.ok(found(delegating(courier('Which region? | the dashboard | - | 1 | -')), /Courier rows row 2: missing Answer file, If no answer/));
});

test('A5 lit-plan: an executor agy lacks fails; agy\'s own executors pass', () => {
  const as = (who, fallback = 'main session') => delegating({ ...PARTS, Executors: `| Row | Executor | Why | Fallback |\n| --- | --- | --- | --- |\n| 1 | main session | x | - |\n| 2 | ${who} | x | ${fallback} |` });
  for (const who of ['invoke_subagent lit-executor', '`invoke_subagent` (litgravity:qa-runner)', 'run_workflow fan-out of three', 'lit-team', 'the user']) {
    assert.deepEqual(checkPlan(as(who)).problems, [], who);
  }
  for (const who of ['terminal pane', 'Workflow', 'invoke_subagent no-such-agent', 'tmux lane']) {
    assert.ok(found(as(who), /is not an executor agy has \(main session, invoke_subagent/), who);
  }
});

test('lit-plan: CLI --check finds an uncovered outside path against the plan folder\'s project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'litgravity-plan-'));
  mkdirSync(join(dir, 'plans'));
  writeFileSync(join(dir, 'plans', 'a.md'), fill(skeleton('a')).replace('  - Files: `x`', '  - Files: `/srv/data/input.csv`'));
  const r = node([PLAN_CHECK, '--check', 'plans/a.md'], dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /\/srv\/data\/input\.csv/);
});

test('lit-plan: CLI exit codes, symlink refusal and slug validation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'litgravity-plan-'));
  mkdirSync(join(dir, 'plans'));
  writeFileSync(join(dir, 'plans', 'a.md'), fill(skeleton('a')));
  const pass = node([PLAN_CHECK, '--check', 'plans/a.md'], dir);
  assert.equal(pass.status, 0);
  assert.match(pass.stdout, /^PLAN_STRUCTURE_PASS plans\/a\.md rows=1 final=4 status="approved"/);
  assert.equal(node([PLAN_CHECK, '--complete', 'plans/a.md'], dir).status, 1);
  symlinkSync(join(dir, 'plans', 'a.md'), join(dir, 'plans', 'link.md'));
  assert.match(node([PLAN_CHECK, '--check', 'plans/link.md'], dir).stderr, /PLAN_UNSAFE/);
  assert.equal(node([PLAN_CHECK, '--check', 'plans/none.md'], dir).status, 1);
  assert.equal(node([PLAN_CHECK], dir).status, 2);
  assert.equal(node([PLAN_CHECK, '--skeleton', 'Bad Slug'], dir).status, 1);
  assert.equal(node([PLAN_CHECK, '--skeleton', 'x'.repeat(41)], dir).status, 1);
});

function record(extra = {}) {
  return { slug: 'csv-export', objective: 'Users can export CSV', criteria: [{ id: 'c1', text: 'cmd exits 0', status: 'open', attempt: 1, evidence: [] }], status: 'active', blockers: [], verdict: null, ...extra };
}

test('litgoal: a fresh record is valid with nothing backed; the shipped template parses', () => {
  const r = checkGoal(record(), '/nonexistent');
  assert.equal(r.ok, true);
  assert.equal(r.canClose, false);
  const tpl = JSON.parse(readFileSync(join(PLUGIN, 'skills', 'litgoal', 'templates', 'goal.json'), 'utf8'));
  assert.equal(tpl.criteria[0].status, 'open');
  assert.equal(tpl.verdict, null);
});

test('litgoal: a pass needs current-attempt green, surface and cleanup evidence on disk', () => {
  const root = mkdtempSync(join(tmpdir(), 'litgravity-goal-'));
  const ev = join(root, '.litgravity', 'evidence', 'csv-export');
  mkdirSync(ev, { recursive: true });
  const rec = record({ criteria: [{ id: 'c1', text: 't', status: 'pass', attempt: 1, evidence: ['.litgravity/evidence/csv-export/c1-green.log'] }] });
  writeFileSync(join(ev, 'c1-green.log'), 'ok');
  let r = checkGoal(rec, root);
  assert.equal(r.ok, false);
  assert.deepEqual(r.demotions[0].gaps, ['no current-attempt surface evidence', 'no cleanup receipt']);
  writeFileSync(join(ev, 'c1-surface.log'), '$ run\nexit 0\ncleanup: removed out.csv\n');
  rec.criteria[0].evidence.push('.litgravity/evidence/csv-export/c1-surface.log');
  r = checkGoal(rec, root);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.canClose, true);
  rec.criteria[0].evidence.push('.litgravity/evidence/csv-export/c1-missing.log');
  assert.match(checkGoal(rec, root).demotions[0].gaps[0], /missing files/);
});

test('litgoal: attempts, ledger receipts, done-without-proof and review blockers', () => {
  const root = mkdtempSync(join(tmpdir(), 'litgravity-goal-'));
  mkdirSync(join(root, 'e'), { recursive: true });
  for (const f of ['c1-green.log', 'c1-surface.log', 'c1-a2-green.log', 'c1-a2-surface.log']) writeFileSync(join(root, 'e', f), 'x');
  const retry = record({ criteria: [{ id: 'c1', text: 't', status: 'pass', attempt: 2, evidence: ['e/c1-green.log', 'e/c1-surface.log', 'ledger:conv#4'] }] });
  assert.ok(checkGoal(retry, root).demotions[0].gaps.includes('no current-attempt green evidence'), 'old-attempt files do not count');
  retry.criteria[0].evidence = ['e/c1-a2-green.log', 'e/c1-a2-surface.log', 'ledger:conv#4'];
  assert.equal(checkGoal(retry, root).ok, true);

  const done = record({ status: 'done', verdict: { result: 'met' } });
  assert.ok(checkGoal(done, root).problems.some((p) => /not every criterion is a backed pass/.test(p)));
  assert.ok(checkGoal(record({ status: 'active', blockers: [{ id: 'b1', source: 'review', detail: 'x', resolved: false }] }), root).problems.some((p) => /review blocker/.test(p)));
  assert.ok(checkGoal(record({ verdict: { result: 'not met' } }), root).problems.some((p) => /needs a reason/.test(p)));
  assert.ok(checkGoal(record({ slug: 'Bad Slug' }), root).problems.some((p) => /slug/.test(p)));
  assert.ok(checkGoal(record({ criteria: [{ id: 'c1', text: 't', status: 'open' }, { id: 'c1', text: 'u', status: 'open' }] }), root).problems.some((p) => /duplicate/.test(p)));
});

test('litgoal: CLI prints PASS/FAIL, --json, and exit 2 for an unreadable record', () => {
  const dir = mkdtempSync(join(tmpdir(), 'litgravity-goal-'));
  writeFileSync(join(dir, 'g.json'), JSON.stringify(record()));
  const r = node([GOAL_CHECK, 'g.json'], dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^PASS csv-export 0\/1 backed, canClose=false/);
  assert.equal(JSON.parse(node([GOAL_CHECK, 'g.json', '--json'], dir).stdout).ok, true);
  writeFileSync(join(dir, 'bad.json'), '{nope');
  assert.equal(node([GOAL_CHECK, 'bad.json'], dir).status, 2);
  assert.equal(node([GOAL_CHECK], dir).status, 2);
  writeFileSync(join(dir, 'done.json'), JSON.stringify(record({ status: 'done', verdict: { result: 'met' } })));
  assert.equal(node([GOAL_CHECK, 'done.json'], dir).status, 1);
});

test('the three pattern skills agree with the hooks on shared names: state dir, ledger, record fields, route words', () => {
  const read = (id) => readFileSync(join(PLUGIN, 'skills', id, 'SKILL.md'), 'utf8');
  for (const id of ['lit-loop', 'lit-plan', 'litgoal']) {
    const text = read(id);
    assert.match(text, /\.litgravity\/ledger\/<conversation-id>\.jsonl/, `${id}: ledger path`);
    assert.doesNotMatch(text, /\.litmuse|session_id|session-id/, `${id}: sibling state names`);
  }
  assert.match(read('litgoal'), /\.litgravity\/goals\/<slug>\.json/);
  assert.match(read('litgoal'), /conversation_id/);
  assert.match(read('lit-plan'), /`🔥 LIT CONTINUES · lit-plan`/);
  assert.match(read('lit-plan'), /`lit start/);
});

test('lit-humanizer: the shipped self-test passes, and its pledge corpus holds every canonical observed pledge', () => {
  const dir = join(PLUGIN, 'skills', 'lit-humanizer');
  const cases = JSON.parse(readFileSync(join(dir, 'fixtures', 'pledge-cases.json'), 'utf8'));
  const observed = new Set(cases.pledges_observed.map((p) => p.text));
  // The rule branches no model-written pledge reached; each one was pinned after a mutation run let it survive.
  for (const text of [
    '두 공정의 수치는 서로 비교할 수 없음.',
    'This table is not meant to be a ranking.',
    'This chart is not a leaderboard.',
    'This summary is not an endorsement.',
    'This report is not intended as a vendor comparison.',
    'These numbers should not be read as a benchmark.',
    'This deck makes no claims about market share.',
  ]) assert.ok(observed.has(text), `pledges_observed lacks: ${text}`);
  const r = node([join(dir, 'scripts', 'test-fixtures.mjs')], dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`Negative-pledge corpus: ${cases.pledges.length} pledges, ${cases.pledges_observed.length} observed, .* passed`));
});

// The internal-path skip is about where a file sits in its project, not about the folders above the project: a repository checked
// out under `.lit…/` or `plans/` (a scratch clone, a CI workspace, a person's own folder naming) must still be scanned.
test('lit-humanizer: the internal-path skip reads the path inside the project, not the folders above it', async () => {
  const { parseRules, scanText } = await import('../plugin/skills/lit-humanizer/scripts/core.mjs');
  const rules = parseRules(readFileSync(join(PLUGIN, 'skills', 'lit-humanizer', 'rules.json'), 'utf8'));
  const text = 'I hope this helps.\n';
  const base = mkdtempSync(join(tmpdir(), 'lg-internal-path-'));
  try {
    const project = join(base, 'plans', '.litscratch', 'evidence', 'ledgers', 'HANDOFF-old', 'proj');
    mkdirSync(join(project, '.git'), { recursive: true });
    const inside = ['plans', 'evidence', '.litgravity', 'ledgers', '.gemini', 'HANDOFF-notes'];
    for (const sub of ['docs', ...inside]) mkdirSync(join(project, sub), { recursive: true });
    assert.ok(scanText(text, rules, join(project, 'docs', 'note.md')).length > 0, 'a project file under odd ancestor names is scanned');
    for (const sub of inside) assert.deepEqual(scanText(text, rules, join(project, sub, 'note.md')), [], `${sub}/ inside the project stays skipped`);
    const loose = join(base, 'plans', 'loose', 'note.md');
    assert.deepEqual(scanText(text, rules, loose), [], 'an absolute path with no project root above it counts whole, as before');
    assert.deepEqual(scanText(text, rules, 'plans/note.md'), [], 'a relative name that says plans/ is judged as written');
    assert.ok(scanText(text, rules, 'docs/note.md').length > 0 && scanText(text, rules).length > 0, 'other relative names and stdin are scanned');
    // A `.git` put inside an internal folder does not make that folder a project root, so its files stay skipped.
    for (const sub of ['plans', '.litgravity']) {
      mkdirSync(join(project, sub, '.git'), { recursive: true });
      assert.deepEqual(scanText(text, rules, join(project, sub, 'note.md')), [], `a .git inside ${sub}/ does not open it up`);
    }
    // A repository checked out under another project's plans/ is its own project and is scanned.
    const nested = join(project, 'plans', 'nested-repo');
    mkdirSync(join(nested, '.git'), { recursive: true });
    assert.ok(scanText(text, rules, join(nested, 'note.md')).length > 0, 'a nested repository under plans/ is scanned');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

// A relative name, `-` and `<stdin>` are judged as the text given, never against the shell's folder: a loose scan run from a folder under
// plans/ or a `.lit…` state folder with no `.git` above it reports what it reported before.
test('lit-humanizer: stdin and a relative file are judged as written, from a shell folder under plans with no .git above', () => {
  const detect = join(PLUGIN, 'skills', 'lit-humanizer', 'scripts', 'detect.mjs');
  const base = mkdtempSync(join(tmpdir(), 'lg-internal-rel-'));
  try {
    const shell = join(base, 'plans', '.litx', 'evidence');
    mkdirSync(shell, { recursive: true });
    writeFileSync(join(shell, 'note.md'), 'I hope this helps.\n');
    const stdin = spawnSync(process.execPath, [detect, '--json', '-'], { cwd: shell, input: 'I hope this helps.\n', encoding: 'utf8' });
    assert.equal(stdin.status, 1, `stdin reports its finding: ${stdin.stdout}${stdin.stderr}`);
    const relative = spawnSync(process.execPath, [detect, '--json', 'note.md'], { cwd: shell, encoding: 'utf8' });
    assert.equal(relative.status, 1, `a relative file reports its finding: ${relative.stdout}${relative.stderr}`);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('user data: a plan names what a new write could destroy, plan review asks for it, and a known loss keeps its severity', () => {
  const read = (...p) => readFileSync(join(PLUGIN, ...p), 'utf8');
  const contract = read('skills', 'lit-plan', 'references', 'plan-contract.md');
  assert.match(contract, /write, replace or delete something, ask what user data it could destroy/);
  assert.match(contract, /program's own data file \(named directly, by another path or through a link\)/);
  assert.match(contract, /nobody asked for is the user's choice: offer it/);
  const gates = read('skills', 'lit-plan', 'references', 'review-gates.md');
  assert.doesNotMatch(gates, /when in doubt, approve/, 'no blanket approval');
  assert.match(gates, /Possible loss of user data is outside that rule/);
  assert.match(read('skills', 'review-work', 'references', 'plan-review-checklist.md'), /says what user data it could destroy, the program's own data file/);
  for (const file of [['skills', 'review-work', 'SKILL.md'], ['skills', 'review-work', 'references', 'lane-quality.md'], ['agents', 'quality-reviewer.md']]) {
    const text = read(...file);
    assert.match(text, /(?:BLOCKER|critical).*lost or damaged user data|lost or damaged user data.*BLOCKER/, file.at(-1));
    assert.match(text, /`known`/, file.at(-1));
    assert.doesNotMatch(text, /accepted limitation/, file.at(-1));
  }
});

test('user data: the litwork gate cannot decline lost data or a security hole for lack of a criterion', () => {
  for (const file of ['SKILL.md', 'references/execution-details.md']) {
    const text = readFileSync(join(PLUGIN, 'skills', 'litwork', file), 'utf8');
    assert.match(text, /[Ll]ost or damaged user data and a security hole block without a criterion/, file);
    assert.match(text, /until the code prevents (?:it|them) or the user says to leave (?:it|them)/, file);
    assert.doesNotMatch(text, /blocks only when it names a criterion|criterion-cited blocker/, file);
  }
});

test('the security audit of autoresearch counts a risk as accepted only in the user\'s own words', () => {
  const text = readFileSync(join(PLUGIN, 'skills/autoresearch/modes/security.md'), 'utf8').replace(/\s+/g, ' ');
  assert.match(text, /Only the user can accept one: without their word, `accepted-risk` and `wont-fix` are proposals, the threat stays open/u);
  assert.match(text, /addressed = findings whose mitigation status is implemented, or accepted-risk or wont-fix in the user's own words/u);
  assert.doesNotMatch(text, /wont-fix with a written justification|who accepted it/u);
});
