import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, basePayload } from './helpers.mjs';
import { HANDOFF_MAX_AGE_MS, handoffContext, saveAutoHandoff } from '../plugin/hooks/lib/auto-handoff.mjs';

// M02: the automatic note names the row the run can take next (not a row that waits on the user), and the note a new
// conversation opens with names a fresh root HANDOFF.md first.

const CONV = 'conv-test-0001';

function project(plan) {
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'plans', 'p.md'), plan);
  mkdirSync(join(ws.dir, '.litgravity', 'ledger'), { recursive: true });
  writeFileSync(join(ws.dir, '.litgravity', 'ledger', `${CONV}.jsonl`), `${JSON.stringify({ kind: 'note', text: 'working on plans/p.md' })}\n`);
  return ws;
}
const note = (ws) => readFileSync(join(ws.dir, '.litgravity', 'handoff', 'auto.md'), 'utf8');

test('M02 Next skips a BLOCKED or IMPOSSIBLE row and names it as waiting instead', () => {
  const { env } = sandbox();
  const ws = project('# Plan\n\n- [x] 1. one\n- [ ] 2. two\n  BLOCKED: needs the API key\n- [ ] 3. three\n  IMPOSSIBLE: the host has no such tool\n- [ ] 4. four\n');
  assert.equal(saveAutoHandoff(basePayload(ws), env), true);
  const text = note(ws);
  assert.match(text, /^Next: row 4 — four$/m);
  assert.match(text, /^Waiting: row 2 — two \(BLOCKED: needs the API key\)$/m);
  assert.match(text, /^Waiting: row 3 — three \(IMPOSSIBLE: the host has no such tool\)$/m);
  assert.doesNotMatch(text, /^Next: row 2/m);
});

test('M02 with every open row waiting, the note names no Next row', () => {
  const { env } = sandbox();
  const ws = project('# Plan\n\n- [x] 1. one\n- [ ] 2. two\n  BLOCKED: waiting on the user\n');
  saveAutoHandoff(basePayload(ws), env);
  const text = note(ws);
  assert.doesNotMatch(text, /^Next:/m);
  assert.match(text, /^Waiting: row 2 — two \(BLOCKED: waiting on the user\)$/m);
});

test('M02 a fresh root HANDOFF.md is named first in the note a new conversation opens with; a stale one is not', () => {
  const { env } = sandbox();
  const ws = project('# Plan\n\n- [ ] 1. one\n');
  saveAutoHandoff(basePayload(ws), env);
  assert.doesNotMatch(handoffContext(ws.dir), /HANDOFF\.md/u, 'no root handoff, none named');
  writeFileSync(join(ws.dir, 'HANDOFF.md'), '# Handoff\n\nnext: row 1\n');
  const fresh = handoffContext(ws.dir);
  assert.match(fresh.split('\n')[0], /^Read HANDOFF\.md at the project root first/u);
  const old = (Date.now() - HANDOFF_MAX_AGE_MS - 60_000) / 1000;
  utimesSync(join(ws.dir, 'HANDOFF.md'), old, old);
  assert.doesNotMatch(handoffContext(ws.dir), /HANDOFF\.md at the project root/u);
});
