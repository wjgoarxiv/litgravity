import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { paths } from '../lib/paths.mjs';
import { FIRE_WORDS } from '../plugin/hooks/lib/fire-words.mjs';
import { writeTernPane } from '../plugin/hooks/lib/tern-pane.mjs';
import { PLUGIN, sandbox, workspace, turn, runHook, basePayload, modelStep, writeTranscript, mkdirp } from './helpers.mjs';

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
  assert.ok(FIRE_WORDS.includes(work.tool.name), 'a fire word until the first tool');
  assert.equal(work.lit.name, 'start-work');
  assert.ok(Math.abs(Date.now() / 1000 - work.lit.at) < 60, 'the workflow a prompt started, and when');
  assert.ok(!readFileSync(paneFile(env), 'utf8').includes(ws.dir), 'no full path');

  plan(ws, 'csv-export.md', ['- [x] 1. Add the flag', '- [x] 2. Test it']);
  runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  assert.deepEqual([read(env).state, read(env).look, read(env).done, read(env).total], ['DONE', 'done', 2, 2]);
  assert.deepEqual(readdirSync(dirOf(env)), ['7.json'], 'no temp file stays');
});

test('one fire word goes through a turn, the chat beside has another, and `config spinner off` says thinking', async () => {
  const { env } = sandbox();
  const ws = workspace();
  writeTranscript(ws, []);
  const now = Date.now();
  const word = async (pane, at, invocationNum = 1) => {
    await writeTernPane(basePayload(ws, { invocationNum }), { live: true, env: inPane(env, pane), now: at });
    return read(env, pane).tool.name;
  };
  const first = await word(7, now, 0);
  assert.ok(FIRE_WORDS.includes(first), first);
  assert.equal(await word(7, now + 25_000), first, 'the same through the turn');
  assert.notEqual(await word(7, now + 30_000, 0), first, 'the next turn, half a minute later, has another');
  assert.notEqual(await word(8, now, 0), first);
  mkdirp(dirname(paths(env).litgravityConfig));
  writeFileSync(paths(env).litgravityConfig, '{"spinner":"off"}');
  assert.equal(await word(7, now + 60_000), 'thinking');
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

test('a plan whose open rows all carry their mark on the line below is YOUR TURN; one row to work on keeps it at work', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  const tick = () => runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  plan(ws, 'a.md', ['- [x] 1. One', '- [ ] 2. Two', '  BLOCKED: needs the push', '- [ ] 3. Three']);
  turn(ws, env, 'lit start plans/a.md', 1);
  assert.deepEqual([read(env).state, read(env).look, read(env).waiting, read(env).blocked], ['WORK', 'work', null, 1]);
  plan(ws, 'a.md', ['- [x] 1. One', '- [ ] 2. Two', '  BLOCKED: needs the push', '- [ ] 3. Three', '  - IMPOSSIBLE: the board is gone']);
  tick();
  assert.deepEqual([read(env).state, read(env).look, read(env).waiting, read(env).blocked, read(env).next], ['YOUR TURN', 'turn', 'it waits for your reply', 2, null]);
  plan(ws, 'a.md', ['- [x] 1. One', '- [x] 2. Two', '  BLOCKED: needed the push', '- [x] 3. Three']);
  tick();
  assert.deepEqual([read(env).state, read(env).look, read(env).waiting], ['DONE', 'done', null]);
});

test('the count comes with the number of open rows that are marked BLOCKED or IMPOSSIBLE, and no reason', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  const tick = () => runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
  plan(ws, 'a.md', ['- [x] 1. One', '  BLOCKED: it was', '- [ ] 2. Two', '- [ ] 3. Three', '  BLOCKED: needs the word from Mallory', '- [ ] 4. Four', '  IMPOSSIBLE: the board is gone']);
  turn(ws, env, 'lit start plans/a.md', 1);
  assert.deepEqual([read(env).done, read(env).total, read(env).blocked], [1, 4, 2]);
  assert.doesNotMatch(readFileSync(paneFile(env), 'utf8'), /Mallory|the board/);
  plan(ws, 'a.md', ['- [x] 1. One', '- [ ] 2. Two']);
  tick();
  assert.deepEqual([read(env).done, read(env).total, read(env).blocked], [1, 2, null]);
  plan(ws, 'a.md', ['Nothing to tick.']);
  tick();
  assert.deepEqual([read(env).total, read(env).blocked], [null, null]);
});

test('a tool that came back is named without working the rest out again', () => {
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
  assert.deepEqual(answer.json, { decision: 'allow' });
  assert.deepEqual([read(env).tool.name, read(env).tool.running], ['invoke_subagent', true]);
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
  assert.ok(!existsSync(dirOf(env)), 'a helper starts no file');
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

// What agy 1.6 writes when it has started a helper, and when a command goes on without the chat.
const started = (...ids) => ids.map((id) => `Created the following subagent:\n${JSON.stringify({ conversationId: id, logAbsoluteUri: `file:///Users/me/brain/${id}/transcript.jsonl` }, null, 2)}`).join('\n');
const backgrounded = (task) => `Tool is running as a background task with task id: conv-test-0001/${task}\nTask Description: node secret-command.mjs\nTask logs are available at: file:///Users/me/${task}.log`;
const told = (index, content, extra = {}) => JSON.stringify({ step_index: index, source: 'SYSTEM', type: 'SYSTEM_MESSAGE', status: 'DONE', content, ...extra });

/** A chat in pane 7 with a running lit-loop, and its hooks; `helper` fires one of a helper's own hooks. */
function chatAtWork() {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  turn(ws, env, 'lit loop fix it', 1);
  const tool = (name, args = {}, extra = {}) => runHook('post-tool-use', basePayload(ws, { toolCall: { name, args }, ...extra }), env);
  const helper = (id, event, extra = {}) => runHook(event, basePayload(ws, { conversationId: id, rootConversationId: 'conv-test-0001', ...extra }), env);
  const helpers = () => read(env).helpers.map((h) => [h.name, h.task, h.state, h.tool].join(' | '));
  return { env, ws, tool, helper, helpers };
}

test('a helper is named when agy started it, told by its own hooks, and back when its own turn ended', () => {
  const { env, ws, tool, helper, helpers } = chatAtWork();
  tool('invoke_subagent', { TypeName: 'qa-runner', Role: 'Check the form\non a phone', Prompt: 'secret-word' }, { result: started('h-1') });
  assert.deepEqual(helpers(), ['qa-runner | Check the form on a phone | running | '], 'the call returns at once; the helper goes on');
  helper('h-1', 'pre-invocation', { invocationNum: 0 });
  helper('h-1', 'post-tool-use', { toolCall: { name: 'read_file', args: { Path: '/etc/hosts' } } });
  assert.deepEqual(helpers(), ['qa-runner | Check the form on a phone | running | read_file']);
  assert.equal(read(env).tool.name, 'invoke_subagent', 'the chat has its own tool');
  assert.doesNotMatch(readFileSync(paneFile(env), 'utf8'), /secret-word|hosts|\/Users/);
  helper('h-1', 'stop', { terminationReason: 'NO_TOOL_CALL', fullyIdle: false });
  assert.match(helpers()[0], /running/, 'a command of its own still runs');
  helper('h-1', 'stop', { terminationReason: 'NO_TOOL_CALL', fullyIdle: true });
  assert.deepEqual(helpers(), ['qa-runner | Check the form on a phone | back | ']);
  helper('h-1', 'pre-invocation', { invocationNum: 0 });
  assert.match(helpers()[0], /running/, 'a message woke it');

  tool('invoke_subagent', { Subagents: [{ TypeName: 'research', Role: 'Read the docs' }, { TypeName: 'self', Role: 'Try it' }] }, { result: started('h-2', 'h-3') });
  helper('h-9', 'post-tool-use', { toolCall: { name: 'read_file', args: {} } });
  assert.deepEqual(helpers().slice(1), ['research | Read the docs | running | ', 'self | Try it | running | ', 'helper |  | running | read_file'], 'one nobody named is only a helper');
  tool('invoke_subagent', { TypeName: 'lit-executor' }, { error: 'no such agent' });
  tool('invoke_subagent', { TypeName: 'lit-executor' });
  assert.equal(helpers().length, 4, 'without an id nothing is claimed');
  tool('manage_subagents', { Action: 'kill', ConversationIds: ['h-2'] });
  helper('h-2', 'stop', { terminationReason: 'USER_CANCELED', fullyIdle: true });
  assert.match(helpers()[1], /gone/, 'one that was ended is not back');
  stop(ws, env, { fullyIdle: true });
  assert.deepEqual(read(env).helpers.map((h) => h.state), ['back', 'gone', 'back', 'back'], 'agy says that nothing runs any more');
  turn(ws, env, 'and now the mail', 5);
  assert.deepEqual(read(env).helpers.map((h) => h.state), ['gone', 'gone', 'gone', 'gone'], 'a new request begins without them');
  helper('h-1', 'pre-invocation', { invocationNum: 0 });
  assert.equal(helpers()[0], 'qa-runner | Check the form on a phone | running | ', 'one that is woken keeps its name');
});

test('helpers that report at the same moment lose nothing', async () => {
  const { env, ws, tool, helpers } = chatAtWork();
  const ids = Array.from({ length: 8 }, (_, k) => `h-${k}`);
  tool('invoke_subagent', { Subagents: ids.map((id) => ({ TypeName: id })) }, { result: started(...ids) });
  await Promise.all(ids.map((id) => new Promise((done) => {
    const hook = spawn(process.execPath, [join(PLUGIN, 'hooks', 'post-tool-use.mjs')], { cwd: PLUGIN, env, stdio: ['pipe', 'ignore', 'ignore'] });
    hook.on('close', done);
    hook.stdin.end(JSON.stringify(basePayload(ws, { conversationId: id, rootConversationId: 'conv-test-0001', toolCall: { name: `tool-${id}`, args: {} } })));
  })));
  assert.deepEqual(helpers(), ids.map((id) => `${id} |  | running | tool-${id}`));
  assert.deepEqual(readdirSync(dirOf(env)), ['7.json'], 'no lock stays');
});

test('what still runs after a turn is told only as far as agy told it', () => {
  const { env, ws, tool } = chatAtWork();
  const rest = (extra) => { stop(ws, env, extra); const { idle, runs } = read(env); return { idle, runs }; };
  assert.deepEqual([read(env).idle, read(env).runs], [null, []]);
  assert.deepEqual(rest({}), { idle: null, runs: [] }, 'an older agy says nothing');
  tool('run_command', { CommandLine: 'node old.mjs', toolSummary: 'An old one' }, { result: backgrounded('task-2') });
  assert.deepEqual(rest({ fullyIdle: false }), { idle: false, runs: [] }, 'its start is too far back in the transcript to be read, so it may be over');
  tool('run_command', { CommandLine: 'node secret-command.mjs', toolSummary: 'Run the release gate' }, { result: backgrounded('task-4') });
  tool('run_command', { CommandLine: 'node secret-command.mjs' }, { result: backgrounded('task-6') });
  tool('run_command', { CommandLine: 'cat log', toolSummary: 'Look at the log' }, { result: `Command output:\n${backgrounded('task-8')}` });
  for (const [k, task] of ['task-4', 'task-6'].entries()) reply(ws, JSON.stringify({ step_index: 2 + k, source: 'MODEL', type: 'GENERIC', content: `Created At: now\n${backgrounded(task)}` }));
  assert.deepEqual(rest({ fullyIdle: false }), { idle: false, runs: ['Run the release gate'] }, 'a command without a short name has none');
  assert.doesNotMatch(readFileSync(paneFile(env), 'utf8'), /secret-command|log|task-8/);
  reply(ws, told(6, '[Message] sender=conv-test-0001/task-4 content=Task id "conv-test-0001/task-4" finished with result: ok'));
  assert.deepEqual(rest({ fullyIdle: false }), { idle: false, runs: [] });
  assert.deepEqual(rest({ fullyIdle: true }), { idle: true, runs: [] });
  assert.deepEqual(read(env).tasks, []);
});

test('a plain chat that ends on a question waits for the user too', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  turn(ws, env, 'which format is best?', 1);
  reply(ws, modelStep(2, 'CSV is simple, JSON keeps the types. Shall I use CSV?'));
  stop(ws, env, { fullyIdle: true });
  assert.deepEqual([read(env).look, read(env).state, read(env).waiting], ['turn', 'YOUR TURN', 'it asked you a question']);
  turn(ws, env, 'yes', 3);
  assert.deepEqual([read(env).look, read(env).waiting ?? null], ['idle', null]);
});

test('the usual time of a workflow is learned from the fifth time on, from work that came to its end', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  const times = join(dirOf(env), 'times.json');
  let step = -1;
  const ask = (prompt, seconds, extra = {}) => {
    turn(ws, env, prompt, step += 2);
    const { usual } = read(env);
    const record = read(env);
    writeFileSync(paneFile(env), JSON.stringify({ ...record, asked: { ...record.asked, at: record.asked.at - seconds } }));
    stop(ws, env, { fullyIdle: true, ...extra });
    return usual;
  };
  assert.equal(ask('lit loop fix it', 3), null);
  ask('lit loop fix it', 7 * 60 * 60);
  ask('lit loop fix it', 300, { terminationReason: 'USER_CANCELED' });
  ask('lit loop fix it', 300, { fullyIdle: undefined });
  assert.ok(!existsSync(times), 'too short, too long, broken off, or nobody knows whether it is over');
  ask('lit loop fix it', 300, { fullyIdle: false });
  assert.ok(!existsSync(times), 'it goes on in the background');
  turn(ws, env, 'x', step); // the same request again: a helper's answer woke the chat
  assert.ok(read(env).asked.at < Date.now() / 1000 - 290, 'the time goes on from the request');
  stop(ws, env, { fullyIdle: true });
  for (const minutes of [2, 4, 8, 30]) assert.equal(ask('lit loop fix it', minutes * 60), null);
  assert.deepEqual(ask('lit loop fix it', 60).map((s) => Math.round(s / 60)), [4, 8], 'the middle half');
  assert.equal(ask('lit research the market', 60), null, 'each workflow has its own');
  assert.equal(ask('lit now', 60), null);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(times, 'utf8')).kinds), ['lit-loop', 'litresearch', 'lit-now']);
  assert.equal(statSync(times).mode & 0o777, 0o600);
  assert.doesNotMatch(readFileSync(times, 'utf8'), /market|fix/);
  writeFileSync(times, '{ broken');
  assert.equal(ask('lit loop fix it', 60), null, 'a broken file is an empty one');
});

test('a plan tells how long its open rows may take', () => {
  const env = inPane(sandbox().env, 7);
  const ws = workspace();
  const rows = (done) => plan(ws, 'a.md', Array.from({ length: 10 }, (_, k) => `- [${k < done ? 'x' : ' '}] ${k + 1}. ${k === 9 ? 'BLOCKED: needs the push' : k === 8 ? 'Do it\n  BLOCKED: needs the key' : 'Do it'}`));
  rows(0);
  turn(ws, env, 'lit start plans/a.md', 1);
  for (let done = 1; done <= 5; done += 1) {
    assert.equal(read(env).left, null);
    const record = read(env);
    writeFileSync(paneFile(env), JSON.stringify({ ...record, row: { ...record.row, at: record.row.at - done * 60 } }));
    rows(done);
    runHook('post-invocation', basePayload(ws, { invocationNum: done }), env);
  }
  const { left, usual } = read(env);
  assert.equal(usual, null, 'the rest of the plan says more than the workflow');
  assert.deepEqual(left.map((s) => Math.round(s / 60)), [6, 12], 'three rows of 2 to 4 minutes; the two blocked ones are not agy\'s');
});
