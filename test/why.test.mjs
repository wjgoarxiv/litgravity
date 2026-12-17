import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, sandbox, walk } from './helpers.mjs';

// R12: `litgravity why "<prompt>"` shows which route a prompt takes and why, over the hooks' own router, with no state
// written and at most 80 characters of the prompt shown.

const CLI = join(ROOT, 'bin', 'litgravity.mjs');
function why(prompt, env = sandbox().env, cwd = mkdtempSync(join(tmpdir(), 'litgravity-why-'))) {
  const args = prompt === undefined ? ['why'] : ['why', prompt];
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env: { ...env, NO_COLOR: '1' }, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

test('R12 a lit prompt names its route, the rule that chose it, a runner-up and the skill plan', () => {
  const r = why('lit fix the flaky test');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^Prompt: lit fix the flaky test$/mu);
  assert.match(r.out, /^Route: lit-loop$/mu);
  assert.match(r.out, /^Rule: `lit` with no route word starts the base loop$/mu);
  assert.match(r.out, /^Runner-up: /mu);
  assert.match(r.out, /^Skill plan: lit-loop/mu);
  const named = why('lit plan add a cache');
  assert.match(named.out, /^Route: lit-plan$/mu);
  assert.match(named.out, /^Rule: route word `plan` after `lit`$/mu);
});

test('R12 a prompt without lit takes no route; the suggestion rule shows as the runner-up', () => {
  const r = why('make a slide deck from this data');
  assert.match(r.out, /^Route: none \(no `lit`; the prompt hook only offers suggestions\)$/mu);
  assert.match(r.out, /^Runner-up: suggestion lit-pptx$/mu);
  assert.match(why('PPT 말고 보고서로 정리해줘').out, /^Runner-up: (?!suggestion lit-pptx)/mu, 'a refused deliverable is not offered');
});

test('R12 shows at most 80 characters of a long prompt, with control characters blanked', () => {
  const long = `lit ${'x'.repeat(300)}`;
  const shown = /^Prompt: (.*)$/mu.exec(why(long).out)[1];
  assert.equal(shown.length, 80);
  assert.doesNotMatch(why('lit a\u001b[31mred').out, /\u001b/u);
});

test('R12 must never: the state folder and the workspace are unchanged after why', () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-why-'));
  const snap = () => [...walk(env.XDG_DATA_HOME), ...walk(env.HOME), ...walk(cwd)].map((p) => `${p}:${statSync(p).mtimeMs}`).sort().join('\n');
  const before = snap();
  why('lit start plans/p.md', env, cwd);
  assert.equal(snap(), before);
});

test('R12 an empty prompt is a usage error with a non-zero exit', () => {
  for (const prompt of ['', '   ', undefined]) {
    const r = why(prompt);
    assert.notEqual(r.status, 0);
    assert.match(r.out, /Usage: litgravity why "<prompt>"/u);
  }
});
