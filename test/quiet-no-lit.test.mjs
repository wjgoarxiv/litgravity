import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, turn, injected, runHook, basePayload, PLUGIN } from './helpers.mjs';
import { suggestionNote } from '../plugin/hooks/lib/suggest.mjs';
import { PROSE_RULE } from '../plugin/hooks/lib/prose.mjs';

// A conversation where the user never typed `lit` stays quiet: no offer of a skill that is not installed, and no
// prose rule. With `lit` both still arrive.

const installCopy = (home, id) => {
  mkdirSync(join(home, '.gemini', 'config', 'skills', id), { recursive: true });
  writeFileSync(join(home, '.gemini', 'config', 'skills', id, 'SKILL.md'), `---\nname: ${id}\n---\n`);
};

test('S1 without `lit`, a fired rule for a moved skill that is not installed offers nothing', () => {
  const { env } = sandbox();
  assert.equal(suggestionNote('plot this csv', { env }), null);
  const ws = workspace();
  const result = turn(ws, env, 'plot this csv', 0);
  assert.doesNotMatch(injected(result), /LitGravity suggestion|lit-scientific-visualization|LitGravity skills \(/);
});

test('S1 without `lit`, a moved skill that is installed is offered from its installed copy', () => {
  const { home, env } = sandbox();
  installCopy(home, 'lit-scientific-visualization');
  const note = suggestionNote('plot this csv', { env });
  assert.match(note, /^LitGravity suggestion: these skills may fit this request\.\n- lit-scientific-visualization: /);
  assert.ok(note.includes(join(home, '.gemini', 'config', 'skills', 'lit-scientific-visualization', 'SKILL.md')), note);
});

test('R05 without `lit`, only installed extras are offered: a core skill such as debugging never is', () => {
  const { home, env } = sandbox();
  for (const prompt of ['fix the crash and debug the stack trace', 'why does the build fail with this traceback', 'fix the crash and debug the stack trace, then plot the benchmark results data']) {
    assert.equal(suggestionNote(prompt, { env }), null, prompt);
    assert.equal(injected(turn(workspace(), env, prompt, 0)).includes('debugging'), false, prompt);
  }
  installCopy(home, 'lit-scientific-visualization');
  const note = suggestionNote('fix the crash and debug the stack trace, then plot the benchmark results data', { env });
  assert.match(note, /- lit-scientific-visualization: /);
  assert.doesNotMatch(note, /- debugging: /);
  assert.match(injected(turn(workspace(), env, 'lit debug the crash in the parser', 0)), /LIT IGNITED · debugging/, 'with `lit` the route still runs');
});

test('S1 a prompt that fires no rule gets no line at all', () => {
  const { home, env } = sandbox();
  assert.equal(suggestionNote('thanks, that works', { env }), null);
  installCopy(home, 'lit-docx');
  assert.equal(suggestionNote('thanks, that works', { env }), null);
  assert.equal(injected(turn(workspace(), env, 'thanks, that works', 0)), '');
});

test('S1 with `lit`, the moved route still names its install lines', () => {
  const { env } = sandbox();
  const text = injected(turn(workspace(), env, 'lit plot this csv', 0));
  assert.match(text, /LIT IGNITED · lit-scientific-visualization/);
  assert.match(text, /extensions install|cp -R/);
});

test('S3 the always-on rules file carries no prose rule', () => {
  const rules = readFileSync(join(PLUGIN, 'rules', 'AGENTS.md'), 'utf8');
  assert.doesNotMatch(rules, /Writing prose|writer's facts/);
});

test('S3 without `lit`, neither SessionStart nor a plain prompt carries the prose rule', () => {
  const { env } = sandbox();
  const ws = workspace();
  const start = runHook('session-start', basePayload(ws), env);
  assert.ok(!start.stdout.includes(PROSE_RULE.split('\n')[1]), 'SessionStart');
  assert.ok(!injected(turn(ws, env, 'thanks, that works', 0)).includes("writer's facts"), 'plain prompt');
});

test('S3 the first `lit` prompt of a conversation carries the prose rule, once', () => {
  const { env } = sandbox();
  const ws = workspace();
  const first = injected(turn(ws, env, 'lit plan add a cache', 0));
  assert.ok(first.includes(PROSE_RULE), first);
  const again = injected(turn(ws, env, 'lit review work', 2));
  assert.ok(!again.includes("writer's facts"), 'the second lit prompt of the same conversation');
  const other = injected(turn(ws, env, 'lit review work', 4, { conversationId: 'conv-test-0002' }));
  assert.ok(other.includes(PROSE_RULE), 'a new conversation gets it again');
});
