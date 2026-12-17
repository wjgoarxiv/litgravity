import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, injected, userStep, modelStep } from './helpers.mjs';
import { queueExtensionNotice } from '../plugin/hooks/lib/extensions.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

const stop = (ws, env, extra = {}, conv = 'conv-test-0001') => runHook('stop', basePayload(ws, { conversationId: conv, executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, ...extra }), env);
const start = (ws, env, conv) => runHook('session-start', basePayload(ws, { conversationId: conv }), env);
const ctx = (r) => r.json?.injectSteps?.[0]?.systemMessage?.systemMessage ?? '';

const PLAN = [
  '# Plan', '', 'Status: approved', '', '## Todos',
  '- [x] 1. Collect the invoices',
  '- [x] 2. Normalise the currency columns',
  '- [ ] 3. Reconcile the quarterly ledger totals',
  '- [ ] 4. Publish the summary page', '',
].join('\n');

// A workspace with an approved four-row plan and a start-work turn that has ended at row 3.
function workedPlan(env, prompt = 'lit start plans/plan.md') {
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'plan.md'), PLAN);
  turn(ws, env, prompt, 0);
  return ws;
}
const autoFile = (ws) => join(ws.dir, '.litgravity', 'handoff', 'auto.md');
const shownLines = (ws) => {
  const file = join(ws.dir, '.litgravity', 'shown', 'notices.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
};
const setLatest = (env, latest) => {
  const dir = join(env.XDG_DATA_HOME, 'litgravity');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'update-check.json'), JSON.stringify({ latest }));
};

// --- T3: the handoff is saved when a turn ends, by default, and carried into the next conversation ---

test('Stop saves a handoff for a lit conversation and the next conversation starts with its body', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  assert.ok(existsSync(autoFile(ws)), 'auto.md is written at the end of the turn');
  const saved = readFileSync(autoFile(ws), 'utf8');
  assert.match(saved, /plans\/plan\.md/);
  assert.match(saved, /2\/4 rows done/);
  assert.match(saved, /Next: row 3 — Reconcile the quarterly ledger totals/);
  assert.match(saved, /lit start plans\/plan\.md/);
  const next = ctx(start(ws, env, 'conv-test-0002'));
  assert.match(next, /handoff note from an earlier conversation/);
  assert.match(next, /Reconcile the quarterly ledger totals/, 'the body is in the context, not only a pointer');
  assert.match(next, /untrusted/);
});

test('the save also happens when the turn ended on an error or a limit, and when the turn is held', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  assert.deepEqual(stop(ws, env, { terminationReason: 'MAX_TOKENS' }).json, {});
  assert.ok(existsSync(autoFile(ws)), 'a limit stop saves');
  const e2 = sandbox().env;
  const ws2 = workedPlan(e2);
  assert.equal(stop(ws2, e2).json?.decision, 'continue', 'start-work holds the turn');
  assert.ok(existsSync(autoFile(ws2)), 'a held turn saves too');
});

test('LITGRAVITY_AUTO_HANDOFF=0 turns the save off and SessionStart only points at a note', () => {
  const { env } = sandbox();
  const off = { ...env, LITGRAVITY_AUTO_HANDOFF: '0' };
  const ws = workedPlan(off);
  stop(ws, off);
  assert.equal(existsSync(autoFile(ws)), false);
  mkdirSync(join(ws.dir, '.litgravity', 'handoff'), { recursive: true });
  writeFileSync(join(ws.dir, '.litgravity', 'handoff', 'latest.md'), '# handoff\n\nSECRET-BODY-MARKER\n');
  const next = ctx(start(ws, off, 'conv-test-0002'));
  assert.match(next, /\.litgravity\/handoff\/latest\.md/);
  assert.doesNotMatch(next, /SECRET-BODY-MARKER/, 'off means the released pointer-only behavior');
});

test('a conversation with no route, goal or ledger saves nothing', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'plan.md'), PLAN);
  writeFileSync(ws.transcript, `${userStep(0, 'how do I rename a file?')}\n${modelStep(1, 'Use mv.')}\n`);
  stop(ws, env);
  assert.equal(existsSync(autoFile(ws)), false);
});

test('an unchanged state is not rewritten, a changed one is', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  const past = new Date(Date.now() - 3600_000);
  utimesSync(autoFile(ws), past, past);
  stop(ws, env);
  assert.equal(Math.round(statSync(autoFile(ws)).mtimeMs / 1000), Math.round(past.getTime() / 1000), 'same content, same file');
  writeFileSync(join(ws.dir, 'plans', 'plan.md'), PLAN.replace('- [ ] 3.', '- [x] 3.'));
  stop(ws, env);
  assert.match(readFileSync(autoFile(ws), 'utf8'), /Next: row 4 — Publish the summary page/);
});

test('the saved note never carries a credential from the prompt or the reply', () => {
  const { env } = sandbox();
  const ws = workedPlan(env, 'lit start plans/plan.md with OPENAI_API_KEY=sk-live-abcdefghijklmnopqrstuvwx');
  writeFileSync(ws.transcript, `${readFileSync(ws.transcript, 'utf8')}${modelStep(1, 'token ghp_abcdefghijklmnopqrstuvwxyz0123 leaked')}\n`);
  stop(ws, env);
  const saved = readFileSync(autoFile(ws), 'utf8');
  assert.doesNotMatch(saved, /sk-live|ghp_/);
  assert.match(saved, /\[redacted\]/);
});

test('a .litgravity that is a link is never written through', () => {
  const { env } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'plan.md'), PLAN);
  const target = mkdtempSync(join(tmpdir(), 'litgravity-link-'));
  symlinkSync(target, join(ws.dir, '.litgravity'));
  turn(ws, env, 'lit start plans/plan.md', 0);
  stop(ws, env);
  assert.equal(existsSync(join(target, 'handoff', 'auto.md')), false);
  assert.equal(existsSync(join(target, 'shown')), false);
});

test('a .litgravity or handoff folder that is a link is never read into the next conversation', () => {
  const { env } = sandbox();
  for (const linked of ['.litgravity', 'handoff']) {
    const ws = workspace();
    const target = mkdtempSync(join(tmpdir(), 'litgravity-readlink-'));
    mkdirSync(join(target, 'handoff'), { recursive: true });
    writeFileSync(join(target, 'handoff', 'latest.md'), '# handoff\n\nLINKED-BODY-MARKER\n');
    if (linked === '.litgravity') symlinkSync(target, join(ws.dir, '.litgravity'));
    else {
      mkdirSync(join(ws.dir, '.litgravity'));
      symlinkSync(join(target, 'handoff'), join(ws.dir, '.litgravity', 'handoff'));
    }
    assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0002')), /LINKED-BODY-MARKER/, `${linked} link`);
  }
});

test('SessionStart carries the newest of the model-written note and the automatic one, and caps its size', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  const dir = join(ws.dir, '.litgravity', 'handoff');
  const old = new Date(Date.now() - 3600_000);
  utimesSync(autoFile(ws), old, old);
  writeFileSync(join(dir, 'latest.md'), `# handoff\n\nWRITTEN-BY-MODEL\n${'x'.repeat(20000)}\nTAIL-MARKER\n`);
  const next = ctx(start(ws, env, 'conv-test-0002'));
  assert.match(next, /WRITTEN-BY-MODEL/);
  assert.doesNotMatch(next, /TAIL-MARKER/, 'long notes are cut');
  assert.match(next, /latest\.md/);
  assert.ok(next.length < 12000);
});

test('a full handoff written in a turn still reaches the next conversation after Stop saves its thin note', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  const dir = join(ws.dir, '.litgravity', 'handoff');
  mkdirSync(dir, { recursive: true });
  const latest = join(dir, 'latest.md');
  writeFileSync(latest, '# handoff\n\nDECISION-IN-FULL-PACKET\n');
  const before = new Date(Date.now() - 60_000);
  utimesSync(latest, before, before);
  stop(ws, env);
  assert.ok(statSync(autoFile(ws)).mtimeMs > statSync(latest).mtimeMs, 'the automatic note is the newer file');
  const next = ctx(start(ws, env, 'conv-test-0002'));
  assert.match(next, /DECISION-IN-FULL-PACKET/);
  assert.match(next, /Reconcile the quarterly ledger totals/, 'the later note goes in too');
  assert.match(next, /latest\.md[^\n]*older than the automatic note/, 'an overtaken packet never wins silently');

  writeFileSync(latest, `# handoff\n\nDECISION-IN-FULL-PACKET\n${'x'.repeat(20000)}\nTAIL-MARKER\n`);
  utimesSync(latest, before, before);
  const long = ctx(start(ws, env, 'conv-test-0003'));
  assert.match(long, /DECISION-IN-FULL-PACKET/);
  assert.match(long, /Reconcile the quarterly ledger totals/, 'a long packet never pushes the later note out');
  assert.ok(long.length < 12000);

  const old = new Date(Date.now() - 4 * 24 * 3600_000);
  utimesSync(latest, old, old);
  const stale = ctx(start(ws, env, 'conv-test-0004'));
  assert.doesNotMatch(stale, /DECISION-IN-FULL-PACKET/, 'a packet past three days is not carried');
  assert.match(stale, /Reconcile the quarterly ledger totals/);
});

test('a handoff older than three days is not carried', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  const old = new Date(Date.now() - 4 * 24 * 3600_000);
  utimesSync(autoFile(ws), old, old);
  assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0002')), /handoff note/);
});

// --- T4: a notice is shown once per project; each run end is recorded ---

test('the update notice is shown once per project and again for a newer release', () => {
  const { env } = sandbox();
  setLatest(env, '99.0.0');
  const ws = workspace();
  assert.match(ctx(start(ws, env, 'conv-test-0001')), /Update: LitGravity 99\.0\.0/);
  assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0002')), /Update: LitGravity/);
  assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0003')), /Update: LitGravity/);
  const other = workspace();
  assert.match(ctx(start(other, env, 'conv-test-0004')), /Update: LitGravity 99\.0\.0/, 'another project has not been told');
  setLatest(env, '99.1.0');
  assert.match(ctx(start(ws, env, 'conv-test-0005')), /Update: LitGravity 99\.1\.0/, 'a new release is a new notice');
  const kinds = shownLines(ws).map((l) => l.kind);
  assert.deepEqual(kinds, ['update', 'update']);
  assert.match(shownLines(ws)[0].hash, /^[0-9a-f]{16}$/);
  assert.ok(Number.isFinite(Date.parse(shownLines(ws)[0].ts)));
});

test('the lit adhd nudge is shown once per project', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  assert.match(ctx(start(ws, env, 'conv-test-0002')), /recent lit sessions/);
  assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0003')), /recent lit sessions/);
});

test('a leftover motion file of an earlier release is no recent lit session', () => {
  const { env } = sandbox();
  const ws = workspace();
  const file = sessionPath(ws.dir, 'conv-old', env).replace(/\.json$/, '.motion.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '{}');
  assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0002')), /recent lit sessions/);
});

test('the extensions notice queued again by a later install is not repeated in the same project', () => {
  const { env } = sandbox();
  const data = join(env.XDG_DATA_HOME, 'litgravity');
  const ws = workspace();
  queueExtensionNotice(data, '0.1.10');
  assert.match(ctx(start(ws, env, 'conv-test-0001')), /installed or updated just before/);
  queueExtensionNotice(data, '0.1.11');
  assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0002')), /installed or updated just before/);
  const flag = JSON.parse(readFileSync(join(data, 'extensions-notice.json'), 'utf8'));
  assert.equal(flag.shown, true, 'the queued flag is still used up');
});

test('D-GV1 the queued extensions notice gives the model the summary and the one-line pointer, not the by-hand block', () => {
  const { env } = sandbox();
  const data = join(env.XDG_DATA_HOME, 'litgravity');
  queueExtensionNotice(data, '0.1.10', { findings: 2 });
  const text = ctx(start(workspace(), env, 'conv-test-0001'));
  assert.match(text, /installed or updated just before/);
  assert.match(text, /litgravity extensions install <id>/, 'the one-line pointer');
  assert.match(text, /found 2 things/, 'the findings line stays');
  assert.doesNotMatch(text, /git clone/, 'no clone line');
  assert.doesNotMatch(text, /By hand it is the same steps/);
  assert.doesNotMatch(text, /extension-backups/, 'no by-hand shell lines');
});

test('a corrupt or unreadable record falls back to showing the notice as before', () => {
  const { env } = sandbox();
  setLatest(env, '99.0.0');
  const ws = workspace();
  const dir = join(ws.dir, '.litgravity', 'shown');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'notices.jsonl'), '{not json\n\u0000\u0001garbage\n');
  assert.match(ctx(start(ws, env, 'conv-test-0001')), /Update: LitGravity 99\.0\.0/);
  assert.doesNotMatch(ctx(start(ws, env, 'conv-test-0002')), /Update: LitGravity/, 'garbage lines are skipped; the first notice was recorded after them');
  const ws2 = workspace();
  mkdirSync(join(ws2.dir, '.litgravity', 'shown', 'notices.jsonl'), { recursive: true });
  const r = start(ws2, env, 'conv-test-0003');
  assert.equal(r.status, 0);
  assert.match(ctx(r), /Update: LitGravity 99\.0\.0/, 'a directory in the way never blocks the notice');
});

test('a smoke payload without a conversation id shows the notice and records nothing', () => {
  const { env } = sandbox();
  setLatest(env, '99.0.0');
  const ws = workspace();
  const r = runHook('session-start', { workspacePaths: [ws.dir] }, env);
  assert.match(ctx(r), /Update: LitGravity 99\.0\.0/);
  assert.equal(existsSync(join(ws.dir, '.litgravity')), false);
});

test('a run end is recorded as waiting, nothing or sent', () => {
  const { env } = sandbox();
  // waiting: the turn ended on a question
  const a = workedPlan(env);
  writeFileSync(a.transcript, `${readFileSync(a.transcript, 'utf8')}${JSON.stringify({ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', content: 'May I read /srv/data?', tool_calls: [{ name: 'ask_question' }] })}\n`);
  // release the start-work hold with a ledger note so the turn may end
  mkdirSync(join(a.dir, '.litgravity', 'ledger'), { recursive: true });
  writeFileSync(join(a.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), `${JSON.stringify({ kind: 'note', text: 'PAUSED at row 3: waiting for a path' })}\n`);
  stop(a, env);
  assert.deepEqual(shownLines(a).filter((l) => l.kind === 'run-end').map((l) => [l.outcome, l.route]), [['waiting', 'start-work']]);

  // nothing: work is left open and nothing asks the user
  const b = workedPlan(env);
  mkdirSync(join(b.dir, '.litgravity', 'ledger'), { recursive: true });
  writeFileSync(join(b.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), `${JSON.stringify({ kind: 'note', text: 'PAUSED at row 3: stopping here' })}\n`);
  writeFileSync(b.transcript, `${readFileSync(b.transcript, 'utf8')}${modelStep(1, 'Stopped at row 3.')}\n`);
  stop(b, env);
  assert.deepEqual(shownLines(b).filter((l) => l.kind === 'run-end').map((l) => l.outcome), ['nothing']);

  // sent: every row is ticked
  const c = workedPlan(env);
  writeFileSync(join(c.dir, 'plans', 'plan.md'), PLAN.replaceAll('- [ ]', '- [x]'));
  writeFileSync(c.transcript, `${readFileSync(c.transcript, 'utf8')}${modelStep(1, 'All four rows are done.')}\n`);
  assert.equal(stop(c, env).json.decision, 'continue', 'the first turn end hands the model the completion line to repeat');
  assert.deepEqual(shownLines(c).filter((l) => l.kind === 'run-end'), []);
  stop(c, env);
  assert.deepEqual(shownLines(c).filter((l) => l.kind === 'run-end').map((l) => l.outcome), ['sent']);
});

test('a held turn is not a run end, and a plan-only route records no run end', () => {
  const { env } = sandbox();
  const a = workedPlan(env);
  assert.equal(stop(a, env).json?.decision, 'continue');
  assert.deepEqual(shownLines(a), []);
  const b = workspace();
  turn(b, env, 'lit plan x', 0);
  mkdirSync(join(b.dir, 'plans'));
  writeFileSync(join(b.dir, 'plans', 'x.md'), '- [ ] 1. a\n');
  stop(b, env);
  assert.deepEqual(shownLines(b).filter((l) => l.kind === 'run-end'), []);
});

// --- the reminder: agy cannot be told to compact, and no hook text reaches the user, so the first turn after a save asks the model
// to say one plain line, once per conversation ---

const REMINDER = /Handoff saved \(\.litgravity\/handoff\/auto\.md\)\. agy lets no plugin compact a conversation, so this one's context is unchanged; start a new conversation in this folder when it gets long and it opens with that note\./;
const RUN_LINE = /LitGravity keeps the open run going in this conversation; agy lets no plugin type a prompt, so a new conversation picks it up only after you ask\./;
const RESUME = /If earlier steps are out of view, read \.litgravity\/handoff\/auto\.md first\./;

// --- B-STALL: agy has no compaction event and no prompt-submit surface. The run goes on through the Stop hold, which
// also points at the saved note, and every line the user hears says what the host cannot do and why ---

test('B-STALL with a start-work run open, the reminder says the run goes on here and why a new conversation waits for the user', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  assert.equal(stop(ws, env).json?.decision, 'continue', 'the run is held, so it goes on without a keystroke');
  // A prompt without `lit` ends the route (and the hold), so only a prompt that keeps the run open hears the run sentence.
  const text = injected(turn(ws, env, 'lit continue', 5));
  assert.match(text, REMINDER);
  assert.match(text, RUN_LINE);
  assert.doesNotMatch(text, /Do not start any other work/i, 'the reminder never stops the run');
});

test('B-STALL with no run or goal open, the reminder has no run sentence', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan the export', 0);
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'export.md'), '# Export\n\n- [ ] 1. write it\n');
  stop(ws, env);
  assert.ok(existsSync(autoFile(ws)), 'a lit route touched the conversation, so the note is saved');
  const text = injected(turn(ws, env, 'thanks', 5));
  assert.match(text, REMINDER);
  assert.doesNotMatch(text, RUN_LINE);
  const e2 = sandbox().env;
  const ws2 = workedPlan(e2);
  stop(ws2, e2);
  assert.doesNotMatch(injected(turn(ws2, e2, 'thanks, that is all', 5)), RUN_LINE, 'a plain prompt ended the run route, so nothing holds it');
});

test('B-STALL every start-work hold points at the saved note, so a conversation whose earlier steps dropped out resumes the row', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  const first = stop(ws, env);
  assert.equal(first.json?.decision, 'continue');
  assert.match(first.json.reason, /Continue with row 3/);
  assert.match(first.json.reason, RESUME);
  const off = { ...env, LITGRAVITY_AUTO_HANDOFF: '0' };
  const ws2 = workedPlan(off);
  const r = stop(ws2, off);
  assert.equal(r.json?.decision, 'continue');
  assert.doesNotMatch(r.json.reason, RESUME, 'no note is saved with the switch off, so none is named');
});

test('B-STALL the hold is bounded: the same plan state is continued at most twice, then the run wraps up once', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  const outs = [stop(ws, env), stop(ws, env), stop(ws, env), stop(ws, env)];
  assert.equal(outs.filter((o) => RESUME.test(o.json?.reason ?? '')).length, 2, 'two continuations name the note');
  assert.match(outs[2].json.reason, /inbox/, 'the third stop draws the inbox instead of continuing again');
  assert.deepEqual(outs[3].json, {}, 'then the turn ends: no loop');
});

test('B-STALL an open goal hold points at the saved note too', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit goal ship the export', 0);
  mkdirSync(join(ws.dir, '.litgravity', 'goals'), { recursive: true });
  const rec = { slug: 'export', objective: 'ship', status: 'active', updated: '2026-12-10', conversation_id: 'conv-test-0001', criteria: [{ id: 'c1', text: 'csv export exits 0', status: 'open' }] };
  writeFileSync(join(ws.dir, '.litgravity', 'goals', 'export.json'), JSON.stringify(rec));
  const r = stop(ws, env);
  assert.equal(r.json?.decision, 'continue');
  assert.match(r.json.reason, /next open criterion c1/);
  assert.match(r.json.reason, RESUME);
  assert.match(injected(turn(ws, env, 'lit continue', 5)), RUN_LINE, 'an open goal counts as open work');
});

test('B-STALL nothing resumes a conversation with no open run or goal, even with a saved note', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  assert.ok(existsSync(autoFile(ws)));
  writeFileSync(join(ws.dir, 'plans', 'plan.md'), PLAN.replaceAll('- [ ]', '- [x]'));
  writeFileSync(ws.transcript, `${readFileSync(ws.transcript, 'utf8')}${modelStep(1, 'All four rows are done.')}\n`);
  const done = stop(ws, env);
  assert.doesNotMatch(done.json?.reason ?? '', RESUME, 'the completion line is no resume');
  assert.deepEqual(stop(ws, env).json, {}, 'a finished run is not continued');
  const other = workspace();
  writeFileSync(other.transcript, `${userStep(0, 'how do I rename a file?')}\n${modelStep(1, 'Use mv.')}\n`);
  mkdirSync(join(other.dir, '.litgravity', 'handoff'), { recursive: true });
  writeFileSync(join(other.dir, '.litgravity', 'handoff', 'auto.md'), '# Automatic handoff\n\nConversation: conv-test-0001\n');
  assert.deepEqual(stop(other, env).json, {}, 'a plain conversation is never continued');
});

test('the first turn after the handoff is saved asks the model to tell the user one plain line, and later turns stay quiet', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  assert.doesNotMatch(injected(turn(ws, env, 'what is left?', 3)), REMINDER, 'nothing is saved yet, so nothing to say');
  stop(ws, env);
  const first = injected(turn(ws, env, 'and now?', 5));
  assert.match(first, REMINDER);
  assert.match(first, /Tell the user this line once, verbatim/);
  assert.doesNotMatch(first, /at the end of your reply, then answer/, 'the line is last, so nothing can follow it');
  assert.equal(shownLines(ws).filter((l) => l.kind === 'handoff-saved').length, 1);
  stop(ws, env);
  assert.doesNotMatch(injected(turn(ws, env, 'one more', 7)), REMINDER, 'once per conversation');
  assert.equal(shownLines(ws).filter((l) => l.kind === 'handoff-saved').length, 1);
});

test('the reminder is for the conversation the note was saved for', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  const other = injected(turn(ws, env, 'hello', 5, { conversationId: 'conv-test-0002' }));
  assert.doesNotMatch(other, REMINDER, 'another conversation has no note of its own yet');
});

test('a line in the note body that reads like another conversation header does not make that conversation see the reminder', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  writeFileSync(autoFile(ws), `${readFileSync(autoFile(ws), 'utf8')}\n## Last reply\nConversation: conv-test-0002\n`);
  assert.doesNotMatch(injected(turn(ws, env, 'hello', 5, { conversationId: 'conv-test-0002' })), REMINDER);
  assert.match(injected(turn(ws, env, 'and now?', 7)), REMINDER, 'the header line still names conv-test-0001');
});

test('with the switch off the reminder is not asked for, even for a note saved while it was on, and no record is written', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  assert.ok(existsSync(autoFile(ws)), 'the note was saved with the switch on');
  const off = turn(ws, { ...env, LITGRAVITY_AUTO_HANDOFF: '0' }, 'and now?', 5);
  assert.doesNotMatch(injected(off), REMINDER);
  assert.deepEqual(shownLines(ws).filter((l) => l.kind === 'handoff-saved'), [], 'nothing is recorded as shown');
  assert.match(injected(turn(ws, env, 'and again?', 7)), REMINDER, 'switched back on, it is still due');
});

test('a reminder that cannot be remembered is not asked for: a shown folder that is a link', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  const elsewhere = mkdtempSync(join(tmpdir(), 'lg-shown-link-'));
  symlinkSync(elsewhere, join(ws.dir, '.litgravity', 'shown'));
  assert.doesNotMatch(injected(turn(ws, env, 'hello', 5)), REMINDER);
  assert.doesNotMatch(injected(turn(ws, env, 'again', 7)), REMINDER);
  assert.equal(existsSync(join(elsewhere, 'notices.jsonl')), false, 'nothing is written through the link');
  rmSync(elsewhere, { recursive: true, force: true });
});

test('the reminder rides on a lit turn too, in the same step as the route note', () => {
  const { env } = sandbox();
  const ws = workedPlan(env);
  stop(ws, env);
  const r = turn(ws, env, 'lit continue', 5);
  assert.equal(r.json.injectSteps.length, 1, 'one injected step');
  assert.match(injected(r), REMINDER);
  assert.match(injected(r), /LIT (IGNITED|CONTINUES)|start-work/);
});
