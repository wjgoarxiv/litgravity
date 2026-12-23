import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sandbox, collect, workspace, runHook, basePayload, injected, PLUGIN } from './helpers.mjs';
import { install } from '../lib/install.mjs';
import { MOVED_SKILLS, EXTENSIONS_CLI } from '../plugin/hooks/lib/routes.mjs';
import { PACK_IDS, extensionNoticeTail, extensionNoticeForModel } from '../plugin/hooks/lib/extensions.mjs';
import { skillPlanLine } from '../plugin/hooks/lib/skill-plan.mjs';
import { activation } from '../plugin/hooks/lib/reentry.mjs';

// The agent session: every moved-skill stub, the next-session notice, the skill-plan hint, the route note and the rule
// file tell the agent to ask one y/N and, on a clear yes, to run the install command itself (see extension-yesno.test.mjs
// for the terminal side).

const IDS = Object.keys(MOVED_SKILLS);
const run = (env, flags, cwd, extra = {}) => {
  const out = collect();
  return install({ env, flags, cwd, print: out.print, ...extra }).then((code) => ({ code, text: out.text() }));
};
const person = (answers = []) => {
  const asked = [];
  return { asked, ask: async (q) => { asked.push(q); return /^y(es)?$/i.test(String(answers[asked.length - 1] ?? '').trim()); } };
};
function fakeShelf() {
  const root = mkdtempSync(join(tmpdir(), 'wjgoarxiv-skills-'));
  for (const id of PACK_IDS) {
    const dir = join(root, 'variants', 'litgravity', id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${id}\ndescription: "${id}"\n---\n`);
  }
  return root;
}

// ---- A: the agent session -------------------------------------------------------------------------------------------

const read = (id) => readFileSync(join(PLUGIN, 'skills', id, 'SKILL.md'), 'utf8');

test('every moved-skill stub tells the agent to ask one y/N and, on a yes, to run the install command itself', () => {
  for (const id of IDS) {
    const md = read(id);
    assert.match(md, /\[y\/N\]|y\/N/, `${id}: asks y/N`);
    assert.ok(md.includes(`extensions install ${id} --yes`), `${id}: runs the command itself on a yes`);
    assert.match(md, /ask_question/, `${id}: uses the host question tool`);
    assert.match(md, /user's language/, `${id}: in the user's language`);
    assert.match(md, /do not ask again/i, `${id}: no second ask`);
    assert.match(md, /ask once for all/i, `${id}: several missing, one question`);
    assert.match(md, /--allow-shadow/, `${id}: shadow rule`);
    assert.match(md, /never .*--allow-shadow.*without asking|--allow-shadow.*only .*yes/is, `${id}: no --allow-shadow unasked`);
    assert.match(md, /extension-backups/, `${id}: says an old copy moves aside`);
    assert.match(md, /\/skills reload/, `${id}: one reload line when the host cannot load it`);
    assert.match(md, /read_file/, `${id}: reads the installed SKILL.md`);
    assert.match(md, /agy -p/, `${id}: headless run asks nothing`);
    assert.doesNotMatch(md, /A headless run \(`agy -p`\) never copies the skill in itself: give the install lines and stop\./, `${id}: old stop line is gone`);
    assert.ok(md.indexOf('y/N') < md.indexOf('<path to your wjgoarxiv-skills clone>'), `${id}: the question comes before the by-hand lines`);
    assert.match(md, /By hand/i, `${id}: manual lines kept as a fallback`);
    assert.ok(md.includes('<path to your wjgoarxiv-skills clone>'), `${id}: the lines stay`);
  }
});

test('the next-session notice asks the user once and runs the command on a yes', () => {
  const lines = extensionNoticeForModel('/nonexistent-data').join('\n');
  assert.match(lines, /y\/N/);
  assert.match(lines, new RegExp(`${EXTENSIONS_CLI.replace(/[/]/g, '\\/')} install --all --yes`));
  assert.match(lines, /ask_question/);
  assert.match(lines, /do not ask again/i);
  assert.doesNotMatch(lines, /keep the commands as written/);
  assert.deepEqual(extensionNoticeTail('/nonexistent-data'), [], 'the terminal prints no by-hand lines');
});

test('the session start does not nag after a No remembered in the terminal', async () => {
  const s = { ...sandbox(), cwd: mkdtempSync(join(tmpdir(), 'litgravity-ws-')) };
  await run(s.env, { scope: 'user', from: fakeShelf() }, s.cwd, { interactive: true, ask: person(['y', 'y', '']).ask });
  const out = injected(runHook('session-start', basePayload(workspace()), s.env));
  assert.doesNotMatch(out, /wjgoarxiv-skills/);
});

test('the skill-plan hint for a missing extension says ask once, then the command', () => {
  const plan = { entries: [{ id: 'lit-loop' }, { id: 'lit-pptx', moved: true, installed: false, family: 'decks' }] };
  const line = skillPlanLine(plan);
  assert.match(line, /not installed/);
  assert.match(line, /ask the user y\/N once/);
  assert.ok(line.includes('extensions install lit-pptx --yes'));
  assert.doesNotMatch(line, /four lines|cp -R/);
});

test('the route note for a moved skill asks first and no longer pastes four lines', () => {
  const text = activation({ route: 'lit-pptx' }, 'conv-1');
  assert.doesNotMatch(text, /cp -R|printf '\{\\"id/, 'no paste block in the always-injected note');
  assert.match(text, /y\/N/);
});

test("the plugin's rule file carries the short rule", () => {
  const md = readFileSync(join(PLUGIN, 'rules', 'AGENTS.md'), 'utf8');
  assert.match(md, /extension/i);
  assert.match(md, /y\/N/);
  assert.ok(Buffer.byteLength(md) < 2400, 'always-on text stays short');
});
