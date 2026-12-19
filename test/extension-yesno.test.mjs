import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, collect } from './helpers.mjs';
import { extensions, RECEIPT } from '../lib/extension-manager.mjs';
import { install, update } from '../lib/install.mjs';
import { MOVED_SKILLS } from '../plugin/hooks/lib/routes.mjs';

// One y/N answer installs an extension. Terminal verbs (`extensions install|update|remove`) show their plan and ask
// `Install now? [y/N]` in an interactive terminal; the end of `install` and `update` offers the whole pack once; the
// stubs, the notice and the skill-plan hint tell the agent to ask one question and to run the command itself on a yes.
// --yes, --dry-run, --json, CI and a shell without a terminal never wait.

const IDS = Object.keys(MOVED_SKILLS);

function fakeShelf(marker = 'v1', ids = IDS) {
  const root = mkdtempSync(join(tmpdir(), 'wjgoarxiv-skills-'));
  for (const id of ids) {
    const dir = join(root, 'variants', 'litgravity', id);
    mkdirSync(join(dir, 'references'), { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${id}\ndescription: "${id} ${marker}"\n---\n\n# ${id}\n`);
    writeFileSync(join(dir, 'references', 'guide.md'), `guide ${marker}\n`);
  }
  return root;
}

function setup() {
  const { home, env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'litgravity-ws-'));
  return { home, env, cwd, user: join(home, '.gemini', 'config', 'skills'), backups: join(home, '.gemini', 'extension-backups') };
}

// A scripted person: `answers` is what they type at each question, in order; a missing answer is Enter (No).
function person(answers = []) {
  const asked = [];
  const ask = async (question) => {
    asked.push(question);
    const said = answers[asked.length - 1] ?? '';
    return /^y(es)?$/i.test(String(said).trim());
  };
  return { ask, asked };
}

async function ext(s, args, flags = {}, extra = {}) {
  const out = collect();
  const code = await extensions({ env: s.env, args, flags, cwd: s.cwd, print: out.print, ...extra });
  return { code, text: out.text() };
}

const installed = (s, id) => existsSync(join(s.user, id, RECEIPT));

// ---- B: the terminal verbs ------------------------------------------------------------------------------------------

test('install in a terminal shows the plan, asks "Install now? [y/N]" and a y installs with no second command', async () => {
  const s = setup();
  const shelf = fakeShelf();
  const p = person(['y']);
  const r = await ext(s, ['install', 'lit-pptx'], { from: shelf }, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(p.asked, ['Install now? [y/N] ']);
  assert.match(r.text, /copy +.*variants\/litgravity\/lit-pptx -> ~\/\.gemini\/config\/skills\/lit-pptx/, 'the plan is shown before the question');
  assert.match(r.text, /Done: lit-pptx at user scope/);
  assert.ok(installed(s, 'lit-pptx'));
});

test('a n, an empty answer or Ctrl-D installs nothing and says so', async () => {
  for (const said of ['n', '', 'no', 'maybe']) {
    const s = setup();
    const p = person([said]);
    const r = await ext(s, ['install', 'lit-pptx'], { from: fakeShelf() }, { interactive: true, ask: p.ask });
    assert.equal(r.code, 0, r.text);
    assert.equal(p.asked.length, 1);
    assert.match(r.text, /Nothing installed\./);
    assert.ok(!existsSync(s.user), `"${said}" wrote nothing`);
  }
});

test('without a terminal, with --dry-run, --json or --yes, the question is never asked', async () => {
  const cases = [
    ['no terminal', { from: true }, { interactive: false }],
    ['--dry-run', { from: true, dryRun: true }, { interactive: true }],
    ['--json', { from: true, json: true }, { interactive: true }],
    ['--yes', { from: true, yes: true }, { interactive: true }],
  ];
  for (const [name, flags, extra] of cases) {
    const s = setup();
    const p = person(['y', 'y']);
    const shelf = fakeShelf();
    const r = await ext(s, ['install', 'lit-pptx'], { ...flags, from: shelf }, { ...extra, ask: p.ask });
    assert.equal(r.code, 0, `${name}: ${r.text}`);
    assert.deepEqual(p.asked, [], `${name} never waits`);
    assert.equal(installed(s, 'lit-pptx'), name === '--yes', `${name}: ${r.text}`);
  }
});

test('a plan that stops (another same-name skill) asks nothing and writes nothing', async () => {
  const s = setup();
  const other = join(s.cwd, '.agents', 'skills', 'lit-pptx');
  mkdirSync(other, { recursive: true });
  writeFileSync(join(other, 'SKILL.md'), '---\nname: lit-pptx\ndescription: "mine"\n---\n');
  const p = person(['y']);
  const r = await ext(s, ['install', 'lit-pptx'], { from: fakeShelf() }, { interactive: true, ask: p.ask });
  assert.equal(r.code, 1, r.text);
  assert.match(r.text, /STOP/);
  assert.deepEqual(p.asked, []);
  assert.ok(!installed(s, 'lit-pptx'));
  assert.ok(existsSync(join(other, 'SKILL.md')), 'the other skill stays');
});

test('a failed install after a y shows the real error and never says installed', async () => {
  const s = setup();
  const env = { ...s.env, LITGRAVITY_EXTENSIONS_REPO: `file://${join(s.home, 'no-such-repo')}` };
  const p = person(['y']);
  const r = await ext({ ...s, env }, ['install', 'lit-pptx'], {}, { interactive: true, ask: p.ask });
  assert.equal(r.code, 1, r.text);
  assert.match(r.text, /could not fetch the extension source/);
  assert.match(r.text, /--from <path to your wjgoarxiv-skills clone>/, 'one way forward');
  assert.doesNotMatch(r.text, /Done:|installed lit-pptx/i);
  assert.ok(!installed(s, 'lit-pptx'));
});

const gitOk = spawnSync('git', ['--version']).status === 0;
test('with no clone yet the plan lists the git steps, the y clones and installs', { skip: !gitOk }, async () => {
  const s = setup();
  const shelf = fakeShelf('v1', ['lit-pptx']);
  const g = (...a) => assert.equal(spawnSync('git', ['-C', shelf, ...a], { env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).status, 0, a.join(' '));
  g('init', '-q', '-b', 'main');
  g('add', '-A');
  g('commit', '-q', '-m', 'v1');
  const env = { ...s.env, LITGRAVITY_EXTENSIONS_REPO: `file://${shelf}` };
  const p = person(['y']);
  const r = await ext({ ...s, env }, ['install', 'lit-pptx'], {}, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(p.asked, ['Install now? [y/N] ']);
  assert.match(r.text, /git clone --depth 1/, 'the plan names the clone before the question');
  assert.ok(installed(s, 'lit-pptx'));
  const no = person(['n']);
  const s2 = setup();
  const r2 = await ext({ ...s2, env: { ...s2.env, LITGRAVITY_EXTENSIONS_REPO: `file://${shelf}` } }, ['install', 'lit-docx'], {}, { interactive: true, ask: no.ask });
  assert.equal(r2.code, 0, r2.text);
  assert.ok(!existsSync(join(s2.home, '.cache', 'litgravity', 'extensions-src')), 'a No clones nothing');
});

test('update asks "Update now? [y/N]" and remove asks "Remove now? [y/N]"; each acts only on a y', async () => {
  const s = setup();
  const v1 = fakeShelf('v1');
  assert.equal((await ext(s, ['install', 'lit-pptx'], { from: v1, yes: true })).code, 0);
  const v2 = fakeShelf('v2');

  const no = person(['n']);
  const keep = await ext(s, ['update'], { from: v2 }, { interactive: true, ask: no.ask });
  assert.deepEqual(no.asked, ['Update now? [y/N] ']);
  assert.match(keep.text, /Nothing updated\./);
  assert.match(readFileSync(join(s.user, 'lit-pptx', 'references', 'guide.md'), 'utf8'), /v1/);

  const yes = person(['y']);
  const up = await ext(s, ['update'], { from: v2 }, { interactive: true, ask: yes.ask });
  assert.equal(up.code, 0, up.text);
  assert.match(readFileSync(join(s.user, 'lit-pptx', 'references', 'guide.md'), 'utf8'), /v2/);

  const nope = person(['']);
  const stay = await ext(s, ['remove', 'lit-pptx'], {}, { interactive: true, ask: nope.ask });
  assert.deepEqual(nope.asked, ['Remove now? [y/N] ']);
  assert.match(stay.text, /Nothing moved\./);
  assert.ok(installed(s, 'lit-pptx'));

  const go = person(['yes']);
  const gone = await ext(s, ['remove', 'lit-pptx'], {}, { interactive: true, ask: go.ask });
  assert.equal(gone.code, 0, gone.text);
  assert.ok(!existsSync(join(s.user, 'lit-pptx')));
});

test('update with nothing to change asks nothing', async () => {
  const s = setup();
  const shelf = fakeShelf();
  await ext(s, ['install', 'lit-pptx'], { from: shelf, yes: true });
  const p = person(['y']);
  const r = await ext(s, ['update'], { from: shelf }, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(p.asked, []);
});

// ---- C: the end of install and update -------------------------------------------------------------------------------

const cwdOf = () => mkdtempSync(join(tmpdir(), 'litgravity-proj-'));
async function run(env, flags, cwd, extra = {}) {
  const out = collect();
  const code = await install({ env, flags, cwd, print: out.print, ...extra });
  return { code, text: out.text() };
}
const packAsks = (p) => p.asked.filter((q) => /extension/i.test(q));
const dataOf = (env) => join(env.XDG_DATA_HOME, 'litgravity');

test('the end of an interactive install offers the pack with one y/N, and a y installs it', async () => {
  const s = setup();
  const shelf = fakeShelf();
  const p = person(['y', 'y', 'y']);
  const r = await run(s.env, { scope: 'user', from: shelf }, s.cwd, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.equal(packAsks(p).length, 1, p.asked.join('\n'));
  assert.match(packAsks(p)[0], /\[y\/N\] $/);
  assert.match(packAsks(p)[0], new RegExp(`${IDS.length} LitFamily extensions`));
  assert.match(packAsks(p)[0], /wjgoarxiv-skills/);
  for (const id of IDS) assert.ok(installed(s, id), id);
  assert.doesNotMatch(r.text, /git clone https/, 'the command list is gone from the first screen');
  assert.doesNotMatch(r.text, /cp -R/);
});

test('Enter at the offer installs no extension and is remembered, so the next update does not ask again', async () => {
  const s = setup();
  const shelf = fakeShelf();
  const first = person(['y', 'y', '']);
  const r = await run(s.env, { scope: 'user', from: shelf }, s.cwd, { interactive: true, ask: first.ask });
  assert.equal(r.code, 0, r.text);
  assert.equal(packAsks(first).length, 1);
  for (const id of IDS) assert.ok(!installed(s, id), id);
  assert.match(r.text, /extensions install --all/, 'one line on how to add them later');
  const note = JSON.parse(readFileSync(join(dataOf(s.env), 'extensions-offer.json'), 'utf8'));
  assert.equal(note.declined, true);

  const second = person(['y', 'y', 'y']);
  const again = await run(s.env, { scope: 'user', from: shelf }, s.cwd, { interactive: true, ask: second.ask });
  assert.equal(again.code, 0, again.text);
  assert.equal(packAsks(second).length, 0, 'the next run does not ask');
  for (const id of IDS) assert.ok(!installed(s, id), id);
});

test('the product --yes is not consent: an interactive install --yes still asks, and an empty answer installs nothing', async () => {
  const s = setup();
  const shelf = fakeShelf();
  const p = person(['']);
  const r = await run(s.env, { scope: 'user', yes: true, from: shelf }, s.cwd, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.equal(packAsks(p).length, 1, p.asked.join('\n'));
  assert.equal(p.asked.length, 1, 'no other question under --yes');
  for (const id of IDS) assert.ok(!installed(s, id), id);
});

test('without a terminal the install prints one line and asks nothing', async () => {
  const s = setup();
  const p = person(['y']);
  const r = await run(s.env, { scope: 'user', yes: true }, s.cwd, { interactive: false, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(p.asked, []);
  const tail = r.text.slice(r.text.indexOf('Status:'));
  assert.match(tail, /extensions install --all/);
  assert.doesNotMatch(tail, /git clone https|cp -R|printf '\{"id"/, 'no four-line paste block');
  const lines = tail.split('\n').filter((l) => /extension/i.test(l));
  assert.ok(lines.length <= 2, lines.join('\n'));
  for (const id of IDS) assert.ok(!installed(s, id));
});

test('a dry run offers nothing', async () => {
  const s = setup();
  const p = person(['y']);
  const r = await run(s.env, { scope: 'user', dryRun: true }, s.cwd, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(p.asked, []);
});

test('a failed pack install shows the real error and never says installed', async () => {
  const s = setup();
  const env = { ...s.env, LITGRAVITY_EXTENSIONS_REPO: `file://${join(s.home, 'no-such-repo')}` };
  const p = person(['y', 'y', 'y']);
  const r = await run(env, { scope: 'user' }, s.cwd, { interactive: true, ask: p.ask });
  assert.equal(packAsks(p).length, 1);
  assert.match(r.text, /could not fetch the extension source/);
  assert.doesNotMatch(r.text, /Done: lit-/);
  for (const id of IDS) assert.ok(!installed({ ...s, user: s.user }, id));
});

test('the offer says when an existing same-name copy would move aside, and leaves out one agy would shadow', async () => {
  const s = setup();
  mkdirSync(join(s.user, 'lit-pptx'), { recursive: true });
  writeFileSync(join(s.user, 'lit-pptx', 'SKILL.md'), '---\nname: lit-pptx\ndescription: "mine"\n---\n');
  const elsewhere = join(s.cwd, '.agents', 'skills', 'lit-docx');
  mkdirSync(elsewhere, { recursive: true });
  writeFileSync(join(elsewhere, 'SKILL.md'), '---\nname: lit-docx\ndescription: "other"\n---\n');
  const p = person(['y', 'y', 'y']);
  const r = await run(s.env, { scope: 'user', from: fakeShelf() }, s.cwd, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  const q = packAsks(p)[0];
  assert.match(q, /lit-pptx/, 'names the copy that moves');
  assert.match(q, /moves? .*extension-backups/i);
  assert.match(q, /nothing is deleted/i);
  assert.match(q, /left out.*lit-docx/i);
  assert.ok(installed(s, 'lit-pptx'));
  assert.ok(!installed(s, 'lit-docx'));
  assert.ok(existsSync(join(elsewhere, 'SKILL.md')), 'the other skill stays, and --allow-shadow was not added');
  assert.ok(existsSync(join(s.backups)), 'the old copy is in the backups');
});

test('update ends with the same offer', async () => {
  const s = setup();
  const p = person(['y', 'y', 'y']);
  const out = collect();
  const code = await update({ env: s.env, flags: { scope: 'user', offline: true, from: fakeShelf() }, cwd: s.cwd, print: out.print, interactive: true, ask: p.ask });
  assert.equal(code, 0, out.text());
  assert.equal(packAsks(p).length, 1, p.asked.join('\n'));
  for (const id of IDS) assert.ok(installed(s, id), id);
});

test('an answered offer queues no next-session notice; an unanswered shell leaves one for the agent', async () => {
  const a = setup();
  await run(a.env, { scope: 'user', from: fakeShelf() }, a.cwd, { interactive: true, ask: person(['y', 'y', 'n']).ask });
  assert.ok(!existsSync(join(dataOf(a.env), 'extensions-notice.json')), 'answered in the terminal');
  const b = setup();
  await run(b.env, { scope: 'user', yes: true }, b.cwd, { interactive: false });
  assert.ok(existsSync(join(dataOf(b.env), 'extensions-notice.json')), 'left for the first agent session');
});
