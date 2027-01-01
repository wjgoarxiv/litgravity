import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, injected } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { interfaceMode } from '../plugin/hooks/lib/routes.mjs';

// X03 refusal wording, X04 start-work with no plan named, X16 interface modes, X18 workflow opt-in, X23 the newest plan
// at session start.

const CONV = 'conv-test-0001';
const pre = (ws, env, name, args) => runHook('pre-tool-use', basePayload(ws, { toolCall: { name, args }, stepIdx: 2 }), env);
const runFile = (ws, env) => sessionPath(ws.dir, CONV, env).replace(/\.json$/u, '.run.json');

function project(plans = {}) {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  let t = Date.now() - 60_000;
  for (const [name, body] of Object.entries(plans)) {
    writeFileSync(join(ws.dir, 'plans', name), body);
    t += 1000;
    utimesSync(join(ws.dir, 'plans', name), new Date(t), new Date(t));
  }
  return { env, ws };
}
const OPEN = (title) => `> Status: approved\n\n- [ ] 1. ${title}\n- [ ] 2. more\n`;
const DONE = '> Status: approved\n\n- [x] 1. all done\n';

test('X03 every guard refusal opens with "Not a crash", so the host error label is not read as a failure', () => {
  const { env, ws } = project();
  turn(ws, env, 'lit plan the parser rewrite', 0);
  const r = pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'src.js'), CodeContent: 'x' });
  assert.equal(r.json?.decision, 'deny');
  assert.match(r.json.reason, /^Not a crash: LitGravity stopped this call on purpose\. /u);
});

test('X04 `lit start` with one open plan starts it; with an extra ticked plan too', () => {
  const one = project({ 'a.md': OPEN('alpha'), 'done.md': DONE });
  const text = injected(turn(one.ws, one.env, 'lit start', 0));
  assert.match(text, /`start-work` route/u);
  assert.match(text, /lit start plans\/a\.md/u, 'the only open plan is the run\'s plan');
});

test('X04 must never: two open plans list both and start nothing; `lit start plans/b.md` starts b; no plan says so', () => {
  const two = project({ 'a.md': OPEN('alpha'), 'b.md': OPEN('beta') });
  const text = injected(turn(two.ws, two.env, 'lit start', 0));
  assert.match(text, /more than one plan is open: `plans\/b\.md`, `plans\/a\.md`/u);
  assert.equal(existsSync(sessionPath(two.ws.dir, CONV, two.env)), false, 'no route state written');
  assert.equal(existsSync(runFile(two.ws, two.env)), false);
  assert.match(injected(turn(two.ws, two.env, 'lit start plans/b.md', 10)), /lit start plans\/b\.md/u);
  const none = project();
  assert.match(injected(turn(none.ws, none.env, 'lit start', 0)), /no open plan under plans\//u);
});

test('X16 interface requests get a mode from their wording, after the interface-noun check', () => {
  assert.equal(interfaceMode('audit the settings page'), 'audit');
  assert.equal(interfaceMode('audit and fix the settings page'), 'build');
  assert.equal(interfaceMode('polish the header with a new layout'), 'build');
  assert.equal(interfaceMode('polish the header'), 'polish');
  assert.equal(interfaceMode('harden the signup form'), 'harden');
  assert.notEqual(interfaceMode("don't harden it, just style the form"), 'harden');
  assert.equal(interfaceMode('이 문단 다듬어줘'), null, 'no interface noun');
  assert.equal(interfaceMode('서버 상태 점검'), null);
  assert.equal(interfaceMode('build a landing page'), 'build');
});

test('X16 must never: an audit turn of the interface skill is read-only; its writes are refused', () => {
  const { env, ws } = project();
  const text = injected(turn(ws, env, 'lit ui audit the settings page', 0));
  assert.match(text, /Interface mode: audit/u);
  const w = pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'index.html'), CodeContent: '<p/>' });
  assert.equal(w.json?.decision, 'deny');
  assert.match(w.json.reason, /audit is read-only/u);
  turn(ws, env, 'lit ui audit and fix the settings page', 10);
  assert.equal(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'index.html'), CodeContent: '<p/>' }).json?.decision, 'allow');
});

test('X18 must never: `lit workflow` proposes run_workflow and asks; the same turn cannot start it', () => {
  const { env, ws } = project();
  const text = injected(turn(ws, env, 'lit workflow refactor the parser', 0));
  assert.match(text, /propose/iu);
  assert.match(text, /run_workflow/u);
  assert.match(text, /only after the user agrees/u);
  const w = pre(ws, env, 'run_workflow', { Script: 'x' });
  assert.equal(w.json?.decision, 'deny');
  assert.match(w.json.reason, /waits for the user's yes/u);
  assert.match(injected(turn(ws, env, 'lit ultracode tidy the docs', 10)), /run_workflow/u);
  turn(ws, env, 'yes, run it', 20);
  assert.equal(pre(ws, env, 'run_workflow', { Script: 'x' }).json?.decision, 'allow', 'the user agreed on a later prompt');
  const ci = injected(turn(ws, env, 'the CI workflow is broken, lit', 30));
  assert.doesNotMatch(ci, /run_workflow/u, 'a casual mention is an ordinary fix');
});

test('X23 session start names the newest valid plan, also from a nested folder; a symlink and a malformed plan are skipped', () => {
  const { env, ws } = project({ 'a.md': OPEN('alpha'), 'b.md': OPEN('beta'), 'bad.md': 'no rows here\n' });
  symlinkSync(join(ws.dir, 'plans', 'a.md'), join(ws.dir, 'plans', 'z.md'));
  const deep = join(ws.dir, 'src', 'deep');
  mkdirSync(deep, { recursive: true });
  const out = runHook('session-start', basePayload({ dir: deep, transcript: ws.transcript }), env);
  const text = out.json?.injectSteps?.map((s) => s.systemMessage?.systemMessage ?? '').join('\n') ?? '';
  assert.match(text, /newest plan here is `plans\/b\.md`/u);
  assert.doesNotMatch(text, /plans\/(?:z|bad)\.md/u);
  turn(ws, env, 'lit start plans/a.md', 0);
  const running = runHook('session-start', basePayload(ws), env);
  assert.doesNotMatch(running.json?.injectSteps?.map((s) => s.systemMessage?.systemMessage ?? '').join('\n') ?? '', /newest plan here/u, 'none while this conversation runs a plan');
});

// 9.427: `lit start order-page` names the open plan plans/<date>-order-page.md, as its path would.
test('a start that names an open plan by its name alone starts that plan; other words start as before', () => {
  const two = { 'a.md': OPEN('alpha'), '2027-01-01-order-page.md': OPEN('beta') };
  const start = (plans, prompt) => {
    const { env, ws } = project(plans);
    const text = injected(turn(ws, env, prompt, 0));
    const file = sessionPath(ws.dir, CONV, env);
    const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    return { text, run: state?.planPath ?? null, approved: state?.planApproved ?? null, state: state !== null };
  };
  for (const prompt of ['lit start plans/2027-01-01-order-page.md', 'lit start order-page', 'lit start order-page.md', 'lit start `2027-01-01-order-page`', 'lit start plans/2027-01-01-order-page']) {
    const { text, run, approved } = start(two, prompt);
    assert.match(text, /that typed start is the user's approval of plans\/2027-01-01-order-page\.md/u, prompt);
    assert.deepEqual([run, approved], ['plans/2027-01-01-order-page.md', 'plans/2027-01-01-order-page.md'], prompt);
  }
  assert.equal(start({ ...two, 'order-page.md': OPEN('gamma') }, 'lit start order-page').run, 'plans/order-page.md', 'the full name wins');
  const both = start({ ...two, '2027-01-02-order-page.md': OPEN('gamma') }, 'lit start order-page');
  assert.match(both.text, /more than one open plan is named `order-page`: `plans\/2027-01-02-order-page\.md`, `plans\/2027-01-01-order-page\.md`/u);
  assert.deepEqual([both.run, both.state], [null, false], 'nothing was started or written');
  // A task in words, or a word no open plan has for a name, is a task as before.
  for (const prompt of ['lit start order-page tests first', 'lit start checkout']) {
    const { text, run } = start(two, prompt);
    assert.doesNotMatch(text, /that typed start is the user's approval|more than one/u, prompt);
    assert.equal(run, null, prompt);
  }
});
