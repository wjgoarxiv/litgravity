import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, turn, runHook, basePayload, modelStep, writeTranscript, mkdirp } from './helpers.mjs';

// The pane file agy's chat in Tern gets its LIT card from: `<state>/tern/<TERN_PANE>.json`, written by the hook events a
// chat fires. A pane file never changes a hook's answer.

const HOUR = 60 * 60 * 1000;
const dirOf = (env) => join(env.XDG_STATE_HOME, 'litgravity', 'tern');
const paneFile = (env, pane = env.TERN_PANE) => join(dirOf(env), `${pane}.json`);
const read = (env, pane) => JSON.parse(readFileSync(paneFile(env, pane), 'utf8'));
const inPane = (env, pane) => ({ ...env, TERN_PANE: String(pane) });
const reply = (ws, step) => writeFileSync(ws.transcript, `${readFileSync(ws.transcript, 'utf8')}${step}\n`);
const stop = (ws, env, extra = {}) => runHook('stop', basePayload(ws, { terminationReason: 'NO_TOOL_CALL', ...extra }), env);
const start = (ws, env, extra = {}) => runHook('session-start', basePayload(ws, { hookEventName: 'SessionStart', ...extra }), env);
const plan = (ws, name, rows) => {
  mkdirp(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', name), `Status: approved\n${rows.join('\n')}\n`);
};

test('a chat is READY, then shows its running plan with the count, then its end', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  writeTranscript(ws, []);
  start(ws, env);
  const { version, session, look, state, title, tool, model, release } = read(env);
  assert.deepEqual([version, session, look, state, title, tool, model], [1, 'conv-test-0001', 'idle', 'READY', 'ready', null, 'GF3.8 medium']);
  assert.match(release, /^\d/);
  assert.ok(!read(env).lit, 'no workflow yet');
  assert.ok(Math.abs(Date.now() - read(env).at) < 60_000, 'at is the time in milliseconds');
  assert.equal(statSync(paneFile(env)).mode & 0o777, 0o600);

  plan(ws, 'csv-export.md', ['- [x] 1. Add the flag', '- [ ] 2. Test it']);
  turn(ws, env, 'lit start plans/csv-export.md', 1);
  const work = read(env);
  assert.deepEqual([work.state, work.title, work.done, work.total, work.skills, work.waiting, work.next], ['WORK', 'csv-export', 1, 2, ['start-work'], null, '2. Test it']);
  assert.deepEqual(work.stages.map((s) => `${s.name} ${s.state}`), ['interview done', 'plan done', 'work 1/2 now', 'review todo', 'done todo']);
  assert.equal(work.tool.name, 'thinking');
  assert.equal(work.lit.name, 'start-work');
  assert.ok(Math.abs(Date.now() / 1000 - work.lit.at) < 60, 'the workflow a prompt started, and when');
  assert.ok(!readFileSync(paneFile(env), 'utf8').includes(ws.dir), 'no full path');

  plan(ws, 'csv-export.md', ['- [x] 1. Add the flag', '- [x] 2. Test it']);
  runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  assert.deepEqual([read(env).state, read(env).look, read(env).done, read(env).total], ['DONE', 'done', 2, 2]);
  assert.deepEqual(readdirSync(dirOf(env)), ['7.json'], 'no temp file stays');
});

test('a turn that ends on a question is YOUR TURN and says what waits; the next prompt clears it', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  turn(ws, env, 'lit loop fix the export', 1);
  assert.equal(read(env).state, 'PIN');
  reply(ws, modelStep(2, 'Two formats are possible. Shall I use CSV?'));
  stop(ws, env);
  assert.deepEqual([read(env).state, read(env).look, read(env).waiting, read(env).tool], ['YOUR TURN', 'turn', 'it asked you a question', null]);
  turn(ws, env, 'yes', 3);
  assert.ok(!read(env).waiting);
});

test('a plan whose open rows are all blocked, with a step to approve, names the step count', () => {
  const env = inPane(sandbox({ autonomy: 'ask' }).env, 7);
  const ws = workspace();
  plan(ws, 'a.md', ['- [x] 1. Add the flag', '- [ ] 2. BLOCKED: needs the push']);
  turn(ws, env, 'lit start plans/a.md', 1);
  assert.deepEqual([read(env).state, read(env).waiting], ['YOUR TURN', 'it waits for your reply']);
  const sessions = join(env.XDG_STATE_HOME, 'litgravity', 'sessions');
  const run = join(sessions, readdirSync(sessions)[0], 'conv-test-0001.run.json');
  writeFileSync(run, JSON.stringify({ plan: 'plans/a.md', parked: [{ tier: 'B' }, { tier: 'X' }, { tier: 'X', held: 'a secret' }] }));
  runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  assert.deepEqual([read(env).state, read(env).waiting], ['YOUR TURN', '`lit approve` runs 2 steps · `lit deny` drops them']);
});

test('a tool that came back is named without working the rest out again; a helper shows from its start to the end of the turn', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  const tool = (event, name, args = {}, extra = {}) => runHook(event, basePayload(ws, { toolCall: { name, args }, ...extra }), env);
  tool('post-tool-use', 'run_command');
  assert.ok(!existsSync(dirOf(env)), 'a tool alone starts no file');
  turn(ws, env, 'lit loop fix it', 1);
  const before = read(env);
  tool('post-tool-use', 'run_command', { CommandLine: 'cat /Users/me/secret.txt' });
  assert.deepEqual([read(env).tool.name, read(env).tool.running], ['run_command', false]);
  assert.deepEqual({ ...read(env), at: 0, tool: 0 }, { ...before, at: 0, tool: 0 });
  runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  assert.equal(read(env).tool.name, 'run_command', 'the last tool stays while the turn goes on');

  const answer = tool('pre-tool-use', 'invoke_subagent', { TypeName: 'lit-executor' });
  tool('pre-tool-use', 'invoke_subagent', { TypeName: 'qa-runner' });
  assert.deepEqual(answer.json, { decision: 'allow' });
  assert.deepEqual([read(env).tool.name, read(env).tool.running], ['invoke_subagent', true]);
  assert.deepEqual(read(env).helpers.map((h) => `${h.name} ${h.state}`), ['lit-executor running', 'qa-runner running']);
  tool('post-tool-use', 'invoke_subagent', { TypeName: 'lit-executor' });
  assert.deepEqual(read(env).helpers.map((h) => `${h.name} ${h.state}`), ['qa-runner running', 'lit-executor back']);
  tool('post-tool-use', 'run_command', {}, { conversationId: 'conv-other' });
  assert.equal(read(env).session, 'conv-test-0001', 'another conversation does not touch it');
});

test('the last request is kept in its first 120 characters, and no secret or full path reaches the file', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  plan(ws, 'a.md', ['- [ ] 1. Copy /Users/me/private/notes.md with API_KEY=abcdef0123456789 to ~/work/out.txt and add GET /api/users']);
  turn(ws, env, 'lit start plans/a.md with\n`API_TOKEN=abcdef0123456789` from /Users/me/private/notes.md', 1);
  const text = readFileSync(paneFile(env), 'utf8');
  assert.equal(read(env).next, '1. Copy …/notes.md with API_KEY=[secret] to …/out.txt and add GET /api/users');
  assert.equal(read(env).last, 'lit start plans/a.md with API_TOKEN=[secret] from …/notes.md');
  assert.doesNotMatch(text, /abcdef0123456789|\/Users/);
  reply(ws, modelStep(2, 'Done.'));
  stop(ws, env);
  assert.match(read(env).last, /^lit start/, 'it stays when the turn ends');
  turn(ws, env, `가${'나'.repeat(300)}`, 3);
  assert.equal(read(env).last, `가${'나'.repeat(119)}`);
});

test('a paused run is PAUSED once its turn ended, and names the word that goes on', () => {
  const env = inPane(sandbox({ autonomy: 'ask' }).env, 7);
  const ws = workspace();
  plan(ws, 'a.md', ['- [x] 1. One', '- [ ] 2. Two']);
  turn(ws, env, 'lit start plans/a.md', 1);
  turn(ws, env, 'lit pause', 3);
  assert.equal(read(env).look, 'work');
  reply(ws, modelStep(4, 'Paused after row 1.'));
  stop(ws, env);
  assert.deepEqual([read(env).look, read(env).state, read(env).waiting], ['paused', 'PAUSED', '`lit resume` goes on']);
});

test("the user's motion setting reaches the card", () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  const config = join(mkdirp(join(env.XDG_DATA_HOME, 'litgravity')), 'config.json');
  let step = 1;
  for (const [settings, motion] of [[{}, null], [{ motion: 'subtle' }, 'subtle'], [{ motion: 'off' }, 'off'], [{ look: 'still' }, 'off']]) {
    writeFileSync(config, JSON.stringify(settings));
    turn(ws, env, 'lit loop fix it', step);
    assert.equal(read(env).motion, motion);
    step += 2;
  }
});

test('two chats in one folder each keep their own card', () => {
  const { env } = sandbox();
  const ws = workspace();
  plan(ws, 'a.md', ['- [x] 1. One', '- [ ] 2. Two']);
  turn(ws, inPane(env, 1), 'lit start plans/a.md', 1);
  runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'run_command', args: {} } }), inPane(env, 1));
  turn(ws, inPane(env, 2), 'lit plan a tiny todo app', 3, { conversationId: 'conv-test-0002' });
  assert.deepEqual([read(env, 1).session, read(env, 1).title, read(env, 1).state], ['conv-test-0001', 'a', 'WORK']);
  assert.deepEqual([read(env, 2).session, read(env, 2).title, read(env, 2).state], ['conv-test-0002', 'lit-plan', 'PLAN']);
  assert.equal(read(env, 2).others, '+1 running', 'the other chat is counted');
});

test('no file outside a Tern pane, for a pane that is no number, or for a helper conversation', () => {
  for (const pane of [undefined, '', '../x', '1/2', '1.5', '-1', '07', '9'.repeat(40)]) {
    const { env } = sandbox();
    const ws = workspace();
    turn(ws, pane === undefined ? env : { ...env, TERN_PANE: pane }, 'lit loop x', 1);
    assert.ok(!existsSync(dirOf(env)), `TERN_PANE=${pane}`);
  }
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  turn(ws, env, 'lit loop x', 1, { rootConversationId: 'conv-parent' });
  assert.ok(!existsSync(dirOf(env)), 'a helper writes nothing');
  turn(ws, env, 'lit loop x', 3, { rootConversationId: 'conv-test-0001' });
  assert.ok(existsSync(paneFile(env)), 'the main conversation is its own root');
});

test('a pane file that cannot be written changes neither the answer nor the exit code, and no link is followed', () => {
  const plain = sandbox().env;
  const first = workspace();
  const want = turn(first, plain, 'lit loop fix it', 1);

  const linked = inPane(sandbox().env, 7);
  const away = mkdirp(join(linked.HOME, 'away'));
  mkdirp(join(linked.XDG_STATE_HOME, 'litgravity'));
  symlinkSync(away, dirOf(linked));
  const file = inPane(sandbox().env, 7);
  mkdirp(join(file.XDG_STATE_HOME, 'litgravity'));
  writeFileSync(dirOf(file), 'not a folder');
  const target = inPane(sandbox().env, 7);
  mkdirp(dirOf(target));
  const other = join(target.HOME, 'other.json');
  writeFileSync(other, 'keep');
  symlinkSync(other, paneFile(target));
  for (const env of [linked, file, target]) {
    // Each home starts fresh, so the same prompt gets the same answer once the temp paths are taken out.
    const ws = workspace();
    const r = turn(ws, env, 'lit loop fix it', 1);
    const same = (text, e, w) => text.replaceAll(w.dir, '<ws>').replaceAll(e.HOME, '<home>');
    assert.equal(r.status, 0);
    assert.equal(r.stderr, '');
    assert.equal(same(r.stdout, env, ws), same(want.stdout, plain, first));
  }
  assert.deepEqual(readdirSync(away), []);
  assert.equal(readFileSync(other, 'utf8'), 'keep');
});

test('an unchanged state is not written again until the file is an hour old', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  turn(ws, env, 'lit loop fix it', 1);
  const at = read(env).at;
  runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  assert.equal(read(env).at, at);
  writeFileSync(paneFile(env), JSON.stringify({ ...read(env), at: at - 2 * HOUR }));
  runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  assert.ok(read(env).at >= at, 'a chat still at work does not go stale');
});

test('a new conversation removes pane files older than a day and leaves the rest', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  writeTranscript(ws, []);
  mkdirSync(dirOf(env), { recursive: true });
  const old = new Date(Date.now() - 25 * HOUR);
  for (const name of ['1.json', '2.json', 'notes.json']) writeFileSync(join(dirOf(env), name), '{}');
  utimesSync(join(dirOf(env), '1.json'), old, old);
  utimesSync(join(dirOf(env), 'notes.json'), old, old);
  start(ws, env);
  assert.deepEqual(readdirSync(dirOf(env)).sort(), ['2.json', '7.json', 'notes.json']);
});
