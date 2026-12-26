import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sandbox, collect, workspace, runHook, basePayload, turn, injected, PLUGIN } from './helpers.mjs';
import { install } from '../lib/install.mjs';
import { doctor } from '../lib/doctor.mjs';
import { skillIds, agentNames, bundleHashes } from '../lib/bundle.mjs';
import { SKILL_ROUTES } from '../plugin/hooks/lib/routes.mjs';

// One place that proves a skill is enrolled on every surface a user or the package touches, not only present on disk.
const ids = skillIds();

test('the plugin folder, the route table and the family list agree on 43 skills and 11 agents', () => {
  assert.equal(ids.length, 43);
  assert.deepEqual(SKILL_ROUTES.map((r) => r.id).sort(), ids);
  assert.equal(agentNames().length, 11);
  for (const a of agentNames()) assert.ok(existsSync(join(PLUGIN, 'agents', `${a}.md`)), a);
});

// Row 9b: SessionStart lists the ids and names the references file that holds each route's purpose.
test('SessionStart lists every skill id and points at each purpose, so a prompt without the keyword can still pick a route', () => {
  const { env } = sandbox();
  const ws = workspace();
  const msg = runHook('session-start', basePayload(ws), env).json.injectSteps[0].systemMessage.systemMessage;
  const ref = join(PLUGIN, 'references', 'lit-route.md');
  assert.ok(msg.includes(ref), 'names the references file');
  const table = readFileSync(ref, 'utf8');
  for (const r of SKILL_ROUTES) {
    assert.match(msg, new RegExp(`(?:: |, )${r.id}(?: \\(moved\\))?(?:,|\\.)`), r.id);
    assert.ok(table.includes(`- ${r.id}: ${r.when}`), `${r.id}: purpose`);
  }
});

test('`lit <id>` activates each skill with the absolute path of a SKILL.md that exists (lit-adhd: its collector)', () => {
  const { env } = sandbox();
  for (const id of ids) {
    const ws = workspace();
    const text = injected(turn(ws, env, `lit ${id} the task`, 0));
    assert.match(text, /LIT IGNITED|lit keyword/, id);
    // The status answer needs no skill text: its note names the collector of the skill to run.
    const file = join(PLUGIN, 'skills', id, id === 'lit-adhd' ? 'scripts/rewind.mjs' : 'SKILL.md');
    assert.ok(text.includes(file), `${id}: activation names ${file}`);
    assert.ok(statSync(file).isFile());
  }
});

test('A5 review-plan reaches review-work with a read-only plan-mode note; plan review audits orchestration; work review checks the run kept its plan', () => {
  const { env } = sandbox();
  const text = injected(turn(workspace(), env, 'review-plan plans/x.md', 0));
  assert.ok(text.includes(join(PLUGIN, 'skills', 'review-work', 'SKILL.md')), text);
  assert.match(text, /The user forced the plan review mode\. Read only: review the plan and change no project file \(the review report goes under \.litgravity\/evidence\/<slug>\/review\/\)/);

  const read = (...p) => readFileSync(join(PLUGIN, 'skills', ...p), 'utf8');
  const skill = read('review-work', 'SKILL.md');
  const checklist = read('review-work', 'references', 'plan-review-checklist.md');
  assert.match(skill, /review-plan plans\/<slug>\.md/);
  assert.match(skill, /nine dimensions[^.]*orchestration/i);
  assert.match(checklist, /^## The nine dimensions$/m);
  assert.match(checklist, /^### 9\. Orchestration$/m);
  assert.match(checklist, /missing part[^.]*`ITERATE`/);
  for (const part of ['Executors', 'Isolation', 'Concurrency', 'Hand-back', 'Watchdog', 'Courier rows', 'Guard notes']) assert.ok(checklist.includes(part), part);
  const lanes = read('review-work', 'references', 'lane-goal.md');
  for (const re of [/hand-back file/i, /no lane committed/i, /courier row[^.]*answered or carried forward with a date/i, /taken[- ]over row[^.]*says so/i]) {
    assert.match(lanes, re);
  }
  const plan = read('lit-plan', 'SKILL.md');
  assert.match(plan, /`review-plan plans\/<slug>\.md`[^.]*optional[^.]*read-only[^.]*before[^.]*`yes`/i);
});

test('doctor --json lists every skill, agent and route, and the moved skills with their install line', async () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-proj-'));
  const out = collect();
  assert.equal(await install({ env, flags: { yes: true, scope: 'project' }, cwd, print: out.print }), 0, out.text());
  const rep = collect();
  const code = await doctor({ env: { ...env, LITGRAVITY_SKIP_HOST_TOOLS: '' }, flags: { json: true, offline: true }, cwd, print: rep.print });
  const doc = JSON.parse(rep.text());
  assert.equal(code, 0, JSON.stringify(doc.checks.filter((c) => c.status === 'FAIL')));
  assert.deepEqual(doc.skills, ids);
  assert.equal(doc.agents.length, 11);
  assert.equal(doc.routes.length, 43);
  assert.ok(doc.checks.some((c) => c.name === 'moved skills'));
  for (const label of ['handoff closure', 'wikify script', 'checker inventory']) {
    assert.equal(doc.checks.find((c) => c.name === label)?.status, 'PASS', label);
  }
  assert.match(doc.checks.find((c) => c.name === 'skills').detail, /43 shipped, all present in the installed copy/);
});

test('the installed copy carries every skill (the moved ones as stubs) and the shared libraries, byte for byte', async () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-proj-'));
  const out = collect();
  assert.equal(await install({ env, flags: { yes: true, scope: 'project' }, cwd, print: out.print }), 0, out.text());
  const dest = join(cwd, '.agents', 'plugins', 'litgravity');
  assert.deepEqual(skillIds(dest), ids);
  for (const f of ['lib/host-exec.mjs', 'hooks/lib/routes.mjs', 'skills/lit-pptx/SKILL.md', 'skills/lit-typographic-motion/SKILL.md']) {
    assert.ok(existsSync(join(dest, f)), f);
  }
  for (const f of ['hooks/lib/motion.mjs', 'lib/python-pick.mjs', 'skills/lit-pptx/scripts', 'skills/lit-typographic-motion/engine']) {
    assert.ok(!existsSync(join(dest, f)), `${f} left with the moved bodies`);
  }
  const want = bundleHashes(PLUGIN);
  const got = bundleHashes(dest);
  for (const [file, hash] of Object.entries(want)) assert.equal(got[file], hash, file);
});

