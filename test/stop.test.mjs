import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync, readdirSync, readFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, injected, modelStep, PLUGIN } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

const stop = (ws, env, extra = {}) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, ...extra }), env);
const held = (r) => r.json?.decision === 'continue';

// ---- A3 load-or-SKIP: a planned skill is read or skipped before the turn ends -----------------------------------
const CRUCIBLE = join(PLUGIN, 'skills', 'lit-crucible', 'SKILL.md');
const reply = (ws, step, text) => writeFileSync(ws.transcript, `${readFileSync(ws.transcript, 'utf8')}${modelStep(step, text)}\n`);
const readFile = (ws, env, path) => runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'read_file', args: { Path: path } } }), env);
const SKILL_GATE = /LitGravity skill plan:/;
function planned(prompt = 'lit redesign the sync architecture of the CLI') {
  const { env, home } = sandbox();
  const ws = workspace();
  assert.match(injected(turn(ws, env, prompt, 0)), /Skill plan: 1 /, prompt);
  return { env, home, ws };
}

test('A3 a turn that ends with a planned skill neither read nor skipped is held once and names it; the next Stop passes', () => {
  const { env, ws } = planned();
  reply(ws, 1, 'I changed the sync loop.');
  const first = stop(ws, env);
  assert.ok(held(first));
  assert.match(first.json.reason, SKILL_GATE);
  assert.match(first.json.reason, /lit-crucible/);
  assert.match(first.json.reason, /SKIP <id>: <reason>/);
  assert.ok(!held(stop(ws, env)), 'the same state is held at most once: no loop');
});

test('A3 a read of the planned SKILL.md or a `SKIP <id>: <reason>` line in the reply lets the turn end', () => {
  const read = planned();
  readFile(read.ws, read.env, CRUCIBLE);
  reply(read.ws, 1, 'Done.');
  assert.ok(!held(stop(read.ws, read.env)), 'read through read_file');
  const skipped = planned();
  reply(skipped.ws, 1, 'SKIP lit-crucible: the design was settled in the issue.\nDone.');
  assert.ok(!held(stop(skipped.ws, skipped.env)), 'skipped in the reply');
});

test('A3 a planned skill that is not installed is never asked for: it cannot be read', () => {
  const { env, ws } = planned('lit fix the parser and plot the benchmark results as a chart');
  const text = readFileSync(join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), 'utf8');
  assert.match(text, /lit-scientific-visualization/, 'the plan names the moved skill');
  reply(ws, 1, 'Fixed. Install the plot skill with the command above.');
  assert.ok(!held(stop(ws, env)), 'no hold asks the model to read a file that is not there');
});

test('A3 a turn that ends on a question passes, and the plan carries to the answer', () => {
  const { env, ws } = planned();
  reply(ws, 1, 'Should the sync keep the old queue, or move to the new store?');
  assert.ok(!held(stop(ws, env)), 'a question ends the turn');
  turn(ws, env, 'move to the new store', 2);
  reply(ws, 3, 'Moved it.');
  const answer = stop(ws, env);
  assert.ok(held(answer), 'the answer turn still owes the planned skill');
  assert.match(answer.json.reason, /lit-crucible/);
  assert.ok(!held(stop(ws, env)), 'held once in the answer turn too');
  turn(ws, env, 'what does the queue flag do', 4);
  reply(ws, 5, 'It sets the batch size.');
  assert.ok(!held(stop(ws, env)), 'the turn after the answer is not the plan\'s');
});

test('R4 a plan never holds an unrelated later turn: it is dropped at the first unheld Stop after its own turn', () => {
  const { env, ws } = planned();
  reply(ws, 1, 'I changed the sync loop.');
  assert.ok(held(stop(ws, env)));
  assert.ok(!held(stop(ws, env)));
  turn(ws, env, 'what time is it in Seoul', 2);
  reply(ws, 3, 'Noon.');
  assert.ok(!held(stop(ws, env)), 'an unrelated next turn is not held');
  const state = JSON.parse(readFileSync(readdirSync(join(env.XDG_STATE_HOME, 'litgravity', 'sessions'), { recursive: true }).map((f) => join(env.XDG_STATE_HOME, 'litgravity', 'sessions', String(f))).find((f) => f.endsWith('conv-test-0001.json')), 'utf8'));
  assert.equal(state.skillPlan, null, 'the plan is dropped');
  turn(ws, env, 'and in Lisbon', 4);
  reply(ws, 5, 'Early morning.');
  assert.ok(!held(stop(ws, env)));
});

test('A3 the gate never displaces the lit-plan file gate and never touches a start-work run', () => {
  const { env, ws } = planned('lit plan a 10-slide deck for the review');
  const first = stop(ws, env);
  assert.match(first.json.reason, /plans\/<slug>\.md/, 'the lit-plan file gate comes first');
  assert.doesNotMatch(first.json.reason, SKILL_GATE);
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'p.md'), '> Status: approved\n\n- [ ] 1. a\n');
  turn(ws, env, 'lit start plans/p.md', 2);
  reply(ws, 3, 'Working on row 1.');
  assert.doesNotMatch(stop(ws, env).json?.reason ?? '', SKILL_GATE, 'a start-work run is never held by the skill plan');
});

test('Stop does nothing without an active route', () => {
  const { env } = sandbox();
  const ws = workspace();
  assert.deepEqual(stop(ws, env).json, {});
});

test('lit-plan gate: holds once until plans/<slug>.md exists, then lets the turn end', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan x', 0);
  const first = stop(ws, env);
  assert.ok(held(first));
  assert.match(first.json.reason, /plans\/<slug>\.md/);
  assert.deepEqual(stop(ws, env).json, {}, 'the gate holds a turn at most once');

  const second = sandbox();
  const ws2 = workspace();
  turn(ws2, second.env, 'lit plan y', 0);
  mkdirSync(join(ws2.dir, 'plans'));
  writeFileSync(join(ws2.dir, 'plans', 'y.md'), '- [ ] 1. a\n');
  assert.deepEqual(stop(ws2, second.env).json, {}, 'plan written after activation');
});

test('lit-plan gate: a planning turn that ends on a question or a BLOCKED report passes with no plan file; the answer turn still owes one', () => {
  for (const text of ['Two ways fit. Should the export be CSV or JSON?', 'BLOCKED: the repository has no test command to plan around.']) {
    const { env } = sandbox();
    // agy keeps the transcript outside the workspace; a reply written inside it would read as a file this turn changed.
    const ws = { dir: workspace().dir, transcript: workspace().transcript };
    turn(ws, env, 'lit plan x', 0);
    reply(ws, 1, text);
    assert.deepEqual(stop(ws, env).json, {}, text);
    turn(ws, env, 'lit plan JSON', 2);
    reply(ws, 3, 'The plan is ready.');
    assert.match(stop(ws, env).json.reason ?? '', /has no plan file yet/, 'no question, no plan: held');
  }
});

test('a saved plan arms `go` in the same conversation for 2 hours; it starts start-work on that plan once', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan y', 0);
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'y.md'), '- [ ] 1. a\n');
  assert.deepEqual(stop(ws, env).json, {});
  const record = join(env.XDG_STATE_HOME, 'litgravity', 'adhd', 'next-conv-test-0001.json');
  const saved = JSON.parse(readFileSync(record, 'utf8'));
  assert.deepEqual(saved.target, { plan: 'plans/y.md' });
  writeFileSync(record, JSON.stringify({ ...saved, at: new Date(Date.now() - 90 * 60_000).toISOString() }));

  const text = injected(turn(ws, env, 'go', 10));
  assert.match(text, /LIT IGNITED · start-work/);
  assert.match(text, /plans\/y\.md/);
  assert.match(readFileSync(join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), 'utf8'), /"how":"go","plan":"plans\/y\.md"/);
  // Row 27: a spent record leaves `go` with nothing waiting: it starts nothing and names the plan to type.
  const spent = injected(turn(ws, env, 'go', 20));
  assert.doesNotMatch(spent, /LIT IGNITED/, 'the record is consumed once');
  assert.match(spent, /no plan approval was waiting, so the hook started nothing/);
});

test('lit-plan gate: a saved plan whose todo names an uncovered outside path is held once to ask for `Scope roots:`', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan y', 0);
  mkdirSync(join(ws.dir, 'plans'));
  const body = '## Todos\n- [ ] 1. a\n  - Files: `/srv/data/input.csv`\n\n## Final verification wave\n';
  writeFileSync(join(ws.dir, 'plans', 'y.md'), body);
  const first = stop(ws, env);
  assert.ok(held(first));
  assert.match(first.json.reason, /\/srv\/data\/input\.csv/);
  assert.match(first.json.reason, /Scope roots: <path> \(<actions>\)/);
  assert.deepEqual(stop(ws, env).json, {}, 'held at most once; the grant stays advisory');

  const ok = sandbox();
  const ws2 = workspace();
  turn(ws2, ok.env, 'lit plan y', 0);
  mkdirSync(join(ws2.dir, 'plans'));
  writeFileSync(join(ws2.dir, 'plans', 'y.md'), `Scope roots: /srv/data (read)\n\n${body}`);
  assert.deepEqual(stop(ws2, ok.env).json, {}, 'a covering Scope roots line lets the turn end');
});

test('`go` after a saved plan does nothing in another conversation or after 2 hours', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan y', 0);
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'y.md'), '- [ ] 1. a\n');
  stop(ws, env);
  const otherWs = { dir: ws.dir, transcript: join(ws.dir, 'other.jsonl') };
  // Row 27: with nothing waiting, `go` starts nothing and hands one line naming the plan to type.
  const nothing = (r) => { const t = injected(r); return !/LIT IGNITED/.test(t) && /type `lit start plans\/y\.md`/.test(t); };
  assert.ok(nothing(turn(otherWs, env, 'go', 0, { conversationId: 'conv-test-0002' })), 'another conversation has no record');

  turn(ws, env, 'hello', 5); // the once-per-conversation handoff line goes out on this turn, so the `go` below shows only what `go` does
  const record = join(env.XDG_STATE_HOME, 'litgravity', 'adhd', 'next-conv-test-0001.json');
  const stale = JSON.parse(readFileSync(record, 'utf8'));
  writeFileSync(record, JSON.stringify({ ...stale, at: new Date(Date.now() - 121 * 60_000).toISOString() }));
  assert.ok(nothing(turn(ws, env, 'go', 10)), 'a 121-minute-old record is ignored');
});

test('Stop holds only a normal end of turn: errors, cancels and limits end it', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan x', 0);
  for (const reason of ['ERROR', 'USER_CANCELED', 'MAX_INVOCATIONS', 'MAX_FORCED_INVOCATIONS', 'MAX_TOKEN_BUDGET_EXCEEDED']) {
    assert.deepEqual(stop(ws, env, { terminationReason: reason }).json, {}, reason);
  }
});

// D-J: a limit or an error cannot be held, and no hook text reaches the person, so the open run or goal is left as one
// plain ledger line that the resume reads.
const openNotes = (ws) => {
  try {
    return readFileSync(join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.kind === 'note' && /^OPEN at turn end/.test(e.text ?? ''));
  } catch {
    return [];
  }
};

test('D-J a start-work turn cut off by a limit leaves one OPEN ledger line with the way to resume, once', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'todo.md'), '> Status: approved\n\n- [x] 1. scaffold\n- [ ] 2. add tags\n- [ ] 3. docs\n');
  turn(ws, env, 'lit start plans/todo.md', 0);
  assert.deepEqual(stop(ws, env, { terminationReason: 'MAX_INVOCATIONS' }).json, {}, 'the turn still ends');
  const notes = openNotes(ws);
  assert.equal(notes.length, 1);
  assert.match(notes[0].text, /MAX_INVOCATIONS/);
  assert.match(notes[0].text, /plans\/todo\.md has 2 open rows/);
  assert.match(notes[0].text, /resume with `lit continue`/);
  stop(ws, env, { terminationReason: 'MAX_INVOCATIONS' });
  assert.equal(openNotes(ws).length, 1, 'the same end is not noted twice');
});

test('D-J a litgoal turn cut off by an error notes the open goal record; a finished or normal end notes nothing', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit goal ship', 0);
  mkdirSync(join(ws.dir, '.litgravity', 'goals'), { recursive: true });
  const file = join(ws.dir, '.litgravity', 'goals', 'a.json');
  writeFileSync(file, JSON.stringify({ status: 'active', conversation_id: 'conv-test-0001', criteria: [{ id: 'c1', text: 't', status: 'open' }] }));
  assert.deepEqual(stop(ws, env, { terminationReason: 'ERROR' }).json, {});
  const notes = openNotes(ws);
  assert.equal(notes.length, 1);
  assert.match(notes[0].text, /\.litgravity\/goals\/a\.json/);
  writeFileSync(file, JSON.stringify({ status: 'active', conversation_id: 'conv-test-0001', criteria: [{ id: 'c1', text: 't', status: 'pass' }] }));
  stop(ws, env, { terminationReason: 'USER_CANCELED' });
  assert.equal(openNotes(ws).length, 1, 'nothing open, nothing noted');
  const quiet = workspace();
  turn(quiet, env, 'lit plan x', 0);
  stop(quiet, env, { terminationReason: 'ERROR' });
  assert.equal(openNotes(quiet).length, 0, 'a planning route has no run or goal to resume');
});

test('D-J a session file lost with only its journal left is never saved back as a real state by the cut-off note', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit goal ship', 0);
  mkdirSync(join(ws.dir, '.litgravity', 'goals'), { recursive: true });
  writeFileSync(join(ws.dir, '.litgravity', 'goals', 'a.json'), JSON.stringify({ status: 'active', conversation_id: 'conv-test-0001', criteria: [{ id: 'c1', text: 't', status: 'open' }] }));
  const file = sessionPath(ws.dir, 'conv-test-0001', env);
  rmSync(file);
  assert.deepEqual(stop(ws, env, { terminationReason: 'ERROR' }).json, {});
  assert.equal(existsSync(file), false, 'the journal-only state was not written back as a session file');
  assert.equal(openNotes(ws).length, 0);
});

test('start-work: open rows of an approved plan hold the turn twice, then the inbox once, then silence until progress', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  const plan = join(ws.dir, 'plans', 'todo.md');
  writeFileSync(plan, '> Status: approved\n\n- [x] 1. scaffold\n- [ ] 2. add tags\n- [ ] 3. docs\n');
  turn(ws, env, 'lit start plans/todo.md', 0);
  for (let i = 0; i < 2; i += 1) {
    const r = stop(ws, env);
    assert.ok(held(r), `hold ${i + 1}`);
    assert.match(r.json.reason, /plans\/todo\.md has 2 open rows \(next: row 2\)/);
  }
  const inbox = stop(ws, env);
  assert.ok(held(inbox), 'the inbox is handed to the model once');
  assert.match(inbox.json.reason, /start-work inbox/);
  assert.deepEqual(stop(ws, env).json, {}, 'silent after the inbox with no progress');

  writeFileSync(plan, '> Status: approved\n\n- [x] 1. scaffold\n- [x] 2. add tags\n- [ ] 3. docs\n');
  const progress = stop(ws, env);
  assert.ok(held(progress), 'progress re-arms the hold');
  assert.match(progress.json.reason, /1 open row \(next: row 3\)/);
});

test('start-work: an unapproved plan, a pause word and a BLOCKED ledger note all release the hold', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  const plan = join(ws.dir, 'plans', 'todo.md');
  writeFileSync(plan, '> Status: draft\n\n- [ ] 1. scaffold\n');
  turn(ws, env, 'lit start plans/todo.md', 0);
  assert.deepEqual(stop(ws, env).json, {}, 'draft plan');
  writeFileSync(plan, '> Status: approved\n\n- [ ] 1. scaffold\n');
  assert.ok(held(stop(ws, env)));
  const note = JSON.stringify({ ts: 'x', kind: 'note', text: 'BLOCKED at row 1: missing credential' });
  writeFileSync(join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), `${note}\n`, { flag: 'a' });
  assert.deepEqual(stop(ws, env).json, {}, 'BLOCKED note');

  const paused = sandbox();
  const ws2 = workspace();
  mkdirSync(join(ws2.dir, 'plans'));
  writeFileSync(join(ws2.dir, 'plans', 'todo.md'), '> Status: approved\n\n- [ ] 1. scaffold\n');
  turn(ws2, paused.env, 'lit start plans/todo.md', 0);
  turn(ws2, paused.env, 'lit continue, but pause for now', 10);
  assert.deepEqual(stop(ws2, paused.env).json, {}, 'pause word');
});

test('start-work: a plan the user started by name or with `go` is driven though its Status was never rewritten, also on return', () => {
  const draft = (status) => {
    const { env } = sandbox();
    const ws = workspace();
    mkdirSync(join(ws.dir, 'plans'));
    writeFileSync(join(ws.dir, 'plans', 'todo.md'), `${status}- [ ] 1. scaffold\n- [ ] 2. docs\n`);
    return { env, ws };
  };
  const open = /plans\/todo\.md has 2 open rows/;
  for (const status of ['', '> Status: assumptions unconfirmed\n\n']) {
    const { env, ws } = draft(status);
    turn(ws, env, 'lit start plans/todo.md', 0);
    assert.match(stop(ws, env).json.reason ?? '', open, `typed start, ${JSON.stringify(status)}`);
    turn(ws, env, 'what does row 1 touch', 10);
    turn(ws, env, 'lit', 20);
    assert.match(stop(ws, env).json.reason ?? '', open, 'the same conversation comes back');
    // S15: another conversation resumes it only once the owner sat idle 2 hours.
    const old = new Date(Date.now() - 125 * 60_000);
    const sessions = join(sessionPath(ws.dir, 'conv-test-0001', env), '..');
    for (const name of readdirSync(sessions).filter((n) => n.startsWith('conv-test-0001.'))) utimesSync(join(sessions, name), old, old);
    const ledger = join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl');
    if (existsSync(ledger)) utimesSync(ledger, old, old);
    const other = { dir: ws.dir, transcript: join(ws.dir, 'other.jsonl') };
    turn(other, env, 'lit', 0, { conversationId: 'conv-test-0002' });
    assert.match(stop(other, env, { conversationId: 'conv-test-0002' }).json.reason ?? '', open, 'another conversation resumes it');
  }
  const go = draft('');
  turn(go.ws, go.env, 'lit plan y', 0);
  writeFileSync(join(go.ws.dir, 'plans', 'todo.md'), '- [ ] 1. scaffold\n- [ ] 2. docs\n');
  stop(go.ws, go.env);
  turn(go.ws, go.env, 'go', 10);
  assert.match(stop(go.ws, go.env).json.reason ?? '', open, '`go` starts the plan too');
});

test('start-work: a resume never approves a plan nobody started', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'a.md'), '> Status: approved\n\n- [x] 1. a\n');
  turn(ws, env, 'lit start plans/a.md', 0);
  stop(ws, env);
  turn(ws, env, 'thanks', 5);
  writeFileSync(join(ws.dir, 'plans', 'b.md'), '> Status: draft\n\n- [ ] 1. b\n');
  turn(ws, env, 'lit', 10);
  assert.deepEqual(stop(ws, env).json, {}, 'the draft stays unapproved');
});

test('start-work: a pause word inside a task is no pause; only a request to pause releases the hold', () => {
  const run = (prompt) => {
    const { env } = sandbox();
    const ws = workspace();
    mkdirSync(join(ws.dir, 'plans'));
    writeFileSync(join(ws.dir, 'plans', 'todo.md'), '> Status: approved\n\n- [ ] 1. scaffold\n');
    turn(ws, env, 'lit start plans/todo.md', 0);
    turn(ws, env, prompt, 10);
    return held(stop(ws, env));
  };
  for (const prompt of ["lit continue and don't stop until done", 'lit continue, row 1 is the cancel button', 'lit start plans/todo.md 취소 버튼부터', 'lit start plans/todo.md 중단하지 말고 끝까지']) assert.ok(run(prompt), prompt);
  for (const prompt of ['lit stop', 'lit continue, but pause for now', 'lit start plans/todo.md, 지금은 멈춰줘']) assert.ok(!run(prompt), prompt);
});

test('litgoal: an open criterion of a goal record this conversation touched holds the turn', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit goal ship the export', 0);
  mkdirSync(join(ws.dir, '.litgravity', 'goals'), { recursive: true });
  const rec = { slug: 'export', objective: 'ship', status: 'active', updated: '2026-10-20', criteria: [{ id: 'c1', text: 'csv export exits 0', status: 'pass' }, { id: 'c2', text: 'header row matches', status: 'open' }] };
  const file = join(ws.dir, '.litgravity', 'goals', 'export.json');
  writeFileSync(file, JSON.stringify(rec));
  assert.deepEqual(stop(ws, env).json, {}, 'a record nobody touched is not this conversation\'s');

  runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'write_to_file', args: { TargetFile: file } } }), env);
  const r = stop(ws, env);
  assert.ok(held(r));
  assert.match(r.json.reason, /export\.json is 1\/2 passed; next open criterion c2: header row matches/);

  rec.criteria[1].status = 'pass';
  writeFileSync(file, JSON.stringify(rec));
  assert.deepEqual(stop(ws, env).json, {}, 'all criteria pass');
});

test('litgoal: a record that names the conversation is enough, and LITGRAVITY_GOAL_HOLD=0 turns the hold off', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit goal ship', 0);
  mkdirSync(join(ws.dir, '.litgravity', 'goals'), { recursive: true });
  writeFileSync(join(ws.dir, '.litgravity', 'goals', 'a.json'), JSON.stringify({ status: 'active', conversation_id: 'conv-test-0001', criteria: [{ id: 'c1', text: 't', status: 'fail' }] }));
  assert.ok(held(stop(ws, env)));
  const off = runHook('stop', basePayload(ws, { terminationReason: 'NO_TOOL_CALL' }), { ...env, LITGRAVITY_GOAL_HOLD: '0' });
  assert.deepEqual(off.json, {});
});
