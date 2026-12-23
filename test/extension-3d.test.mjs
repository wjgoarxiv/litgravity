import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, collect, PLUGIN } from './helpers.mjs';
import { extensions, EXTENSION_HELP, RECEIPT } from '../lib/extension-manager.mjs';
import { install } from '../lib/install.mjs';
import { doctor } from '../lib/doctor.mjs';
import { MOVED_SKILLS, SKILL_IDS, KEYWORD_ROUTES } from '../plugin/hooks/lib/routes.mjs';
import { EXTENSION_PACK, extensionNoticeForModel } from '../plugin/hooks/lib/extensions.mjs';

// The pack grew a seventh family, 3dscenes: seven skills that were never in LitGravity and have no same-name stub. The
// pack (EXTENSION_PACK) and the moved stubs (MOVED_SKILLS) are two lists; these tests keep them apart.

const THREE_D = ['3d-director', '3d-build', '3d-lookdev', '3d-assets', '3d-web', '3d-review', '3d-plant'];
const MOVED = Object.keys(MOVED_SKILLS);
const PACK = Object.keys(EXTENSION_PACK);

function fakeShelf(marker = 'v1', ids = PACK) {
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

async function ext(s, args, flags = {}, extra = {}) {
  const out = collect();
  const code = await extensions({ env: s.env, args, flags, cwd: s.cwd, print: out.print, ...extra });
  return { code, text: out.text() };
}

const person = (answers = []) => {
  const asked = [];
  return { asked, ask: async (q) => { asked.push(q); return /^y(es)?$/i.test(String(answers[asked.length - 1] ?? '').trim()); } };
};
const installed = (s, id) => existsSync(join(s.user, id, RECEIPT));
const run = async (env, flags, cwd, extra = {}) => {
  const out = collect();
  const code = await install({ env, flags, cwd, print: out.print, ...extra });
  return { code, text: out.text() };
};
const packAsks = (p) => p.asked.filter((q) => /extension/i.test(q));

test('the pack is the ten moved skills plus seven 3D skills in order; only the ten are stubs', () => {
  assert.deepEqual(PACK.slice(0, 10), MOVED);
  assert.deepEqual(PACK.slice(10), THREE_D);
  assert.equal(PACK.length, 17);
  for (const id of THREE_D) assert.equal(EXTENSION_PACK[id], '3dscenes', id);
  assert.equal(new Set(Object.values(EXTENSION_PACK)).size, 7);
  assert.equal(MOVED.length, 10, 'MOVED_SKILLS stays the list of stubs');
  for (const id of THREE_D) {
    assert.ok(!(id in MOVED_SKILLS), `${id} is no moved stub`);
    assert.ok(!SKILL_IDS.has(id), `${id} is no route`);
    assert.ok(!existsSync(join(PLUGIN, 'skills', id)), `${id} has no stub folder`);
    assert.ok(!Object.hasOwn(KEYWORD_ROUTES, id) && !Object.values(KEYWORD_ROUTES).includes(id), `${id} has no route word`);
  }
});

test('list shows 17 with the 3D family, in text and JSON', async () => {
  const s = setup();
  const text = (await ext(s, ['list'])).text;
  assert.match(text, /^LitGravity extensions \(17, from /);
  for (const id of THREE_D) assert.match(text, new RegExp(`^${id} \\[3dscenes\\]\\n {2}user +not installed`, 'm'), id);
  const rows = JSON.parse((await ext(s, ['list'], { json: true })).text).extensions;
  assert.deepEqual(rows.map((r) => r.id), PACK);
  assert.equal(rows.filter((r) => r.family === '3dscenes').length, 7);
});

test('one 3D id installs, updates to current, shows changes, removes cleanly, and no stub is involved', async () => {
  const s = setup();
  const v1 = fakeShelf('v1');
  const r = await ext(s, ['install', '3d-web'], { from: v1, yes: true });
  assert.equal(r.code, 0, r.text);
  assert.ok(installed(s, '3d-web'));
  assert.deepEqual(readdirSync(s.user), ['3d-web']);
  assert.equal(JSON.parse(readFileSync(join(s.user, '3d-web', RECEIPT), 'utf8')).variant, 'litgravity');
  const row = JSON.parse((await ext(s, ['list'], { json: true })).text).extensions.find((x) => x.id === '3d-web');
  assert.equal(row.user.state, 'installed');

  const same = await ext(s, ['update'], { from: v1, yes: true });
  assert.equal(same.code, 0, same.text);
  assert.match(same.text, /3d-web: current/);
  const v2 = fakeShelf('v2');
  const up = await ext(s, ['update'], { from: v2, yes: true });
  assert.equal(up.code, 0, up.text);
  assert.match(readFileSync(join(s.user, '3d-web', 'references', 'guide.md'), 'utf8'), /v2/);

  const chk = await ext(s, ['check']);
  assert.equal(chk.code, 0, chk.text);
  const gone = await ext(s, ['remove', '3d-web'], { yes: true });
  assert.equal(gone.code, 0, gone.text);
  assert.ok(!existsSync(join(s.user, '3d-web')), 'moved out of the skill folder');
  assert.ok(!existsSync(join(PLUGIN, 'skills', '3d-web')), 'no stub was written or restored');
  assert.ok(readdirSync(s.backups).length >= 1, 'the copy is in the backups, nothing deleted');
});

test('--family 3dscenes installs the seven and --all installs 17; an unknown family names the seven families', async () => {
  const s = setup();
  const fam = await ext(s, ['install'], { from: fakeShelf(), yes: true, family: '3dscenes' });
  assert.equal(fam.code, 0, fam.text);
  assert.deepEqual(readdirSync(s.user).sort(), [...THREE_D].sort());
  const all = await ext(s, ['install'], { from: fakeShelf(), yes: true, all: true });
  assert.equal(all.code, 0, all.text);
  assert.deepEqual(readdirSync(s.user).sort(), [...PACK].sort());
  const bad = await ext(s, ['install'], { family: 'nope' });
  assert.equal(bad.code, 2);
  assert.match(bad.text, /3dscenes/);
  const nope = await ext(s, ['install', '3d-nope']);
  assert.equal(nope.code, 2);
  assert.match(nope.text, /3d-director/);
});

test('check reads a 3D copy without a receipt as an action and a clean one as fine', async () => {
  const s = setup();
  mkdirSync(join(s.user, '3d-build'), { recursive: true });
  writeFileSync(join(s.user, '3d-build', 'SKILL.md'), '---\nname: 3d-build\ndescription: "mine"\n---\n');
  const chk = await ext(s, ['check']);
  assert.equal(chk.code, 1, chk.text);
  assert.match(chk.text, /ACTION 3d-build: .* has no receipt/);
});

test('help names the pack size, the 3D family and Blender', () => {
  assert.match(EXTENSION_HELP, /17 skills/);
  assert.match(EXTENSION_HELP, /3D scenes/);
  assert.match(EXTENSION_HELP, /Blender/);
});

test('doctor counts the pack, not the stubs', async () => {
  const s = setup();
  const out = collect();
  await doctor({ env: { ...s.env, LITGRAVITY_SKIP_HOST_TOOLS: '1' }, flags: { offline: true }, cwd: s.cwd, print: out.print });
  assert.match(out.text(), /extensions — 0 of 17 installed with a receipt/);
  assert.match(out.text(), /moved skills — 10 are pointer stubs/);
});

test('the notice for the agent counts 17 and names 3D scenes', () => {
  const lines = extensionNoticeForModel('/nonexistent-data').join('\n');
  assert.match(lines, /The 17 skills/);
  assert.match(lines, /3D scenes/);
  assert.doesNotMatch(lines, /\blit 3d\b/i);
});

test('the end of install offers the pack once, naming 3D scenes, and Enter installs nothing', async () => {
  const s = setup();
  const p = person(['y', 'y', '']);
  const r = await run(s.env, { scope: 'user', from: fakeShelf() }, s.cwd, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.equal(packAsks(p).length, 1, p.asked.join('\n'));
  assert.match(packAsks(p)[0], /Add the 17 LitFamily extensions/);
  assert.match(packAsks(p)[0], /3D scenes/);
  assert.match(packAsks(p)[0], /Blender/);
  for (const id of PACK) assert.ok(!installed(s, id), id);
});

test('a person with the ten and no earlier No is offered only the missing seven', async () => {
  const s = setup();
  const shelf = fakeShelf();
  assert.equal((await ext(s, ['install', ...MOVED], { from: shelf, yes: true })).code, 0);
  const p = person(['y', 'y', 'y']);
  const r = await run(s.env, { scope: 'user', from: shelf }, s.cwd, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.equal(packAsks(p).length, 1, p.asked.join('\n'));
  assert.match(packAsks(p)[0], /Add the 7 LitFamily extensions \(3D scenes\)/);
  assert.doesNotMatch(packAsks(p)[0], /decks/);
  for (const id of PACK) assert.ok(installed(s, id), id);
  assert.deepEqual(existsSync(s.backups) ? readdirSync(s.backups) : [], [], 'the ten were not touched or moved');
});

test('a person who said No before is not asked again, even with the ten installed', async () => {
  const s = setup();
  const shelf = fakeShelf();
  const first = person(['y', 'y', '']);
  await run(s.env, { scope: 'user', from: shelf }, s.cwd, { interactive: true, ask: first.ask });
  assert.equal(packAsks(first).length, 1);
  assert.equal((await ext(s, ['install', ...MOVED], { from: shelf, yes: true })).code, 0);
  const second = person(['y', 'y', 'y']);
  const r = await run(s.env, { scope: 'user', from: shelf }, s.cwd, { interactive: true, ask: second.ask });
  assert.equal(r.code, 0, r.text);
  assert.equal(packAsks(second).length, 0);
  for (const id of THREE_D) assert.ok(!installed(s, id), id);
});

// ---- the cached shelf ---------------------------------------------------------------------------------------------

const gitOk = spawnSync('git', ['--version']).status === 0;
const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const g = (shelf, ...a) => assert.equal(spawnSync('git', ['-C', shelf, ...a], { env: gitEnv }).status, 0, a.join(' '));

function staleSetup() {
  const s = setup();
  const shelf = fakeShelf('v1', MOVED);
  g(shelf, 'init', '-q', '-b', 'main');
  g(shelf, 'add', '-A');
  g(shelf, 'commit', '-q', '-m', 'ten');
  return { ...s, shelf, env: { ...s.env, LITGRAVITY_EXTENSIONS_REPO: `file://${shelf}` } };
}
function addThreeD(shelf) {
  for (const id of THREE_D) {
    const dir = join(shelf, 'variants', 'litgravity', id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${id}\ndescription: "${id}"\n---\n`);
  }
  g(shelf, 'add', '-A');
  g(shelf, 'commit', '-q', '-m', 'seven');
}

test('a real install --yes fetches a cached clone that is older than the 3D editions; a dry run does not', { skip: !gitOk }, async () => {
  const s = staleSetup();
  assert.equal((await ext(s, ['install', 'lit-pptx'], { yes: true })).code, 0, 'first install clones the ten');
  addThreeD(s.shelf);
  const dry = await ext(s, ['install', '3d-director'], {});
  assert.match(dry.text, /STOP .*the source has no 3d-director/, 'a dry run compares with the cached copy');
  assert.ok(!installed(s, '3d-director'));
  const r = await ext(s, ['install', '3d-director'], { yes: true });
  assert.equal(r.code, 0, r.text);
  assert.ok(installed(s, '3d-director'));
  const all = await ext(s, ['install'], { yes: true, all: true });
  assert.equal(all.code, 0, all.text);
  for (const id of PACK) assert.ok(installed(s, id), id);
});

test('an interactive install shows the plan from a fetched copy when the cached clone is old', { skip: !gitOk }, async () => {
  const s = staleSetup();
  assert.equal((await ext(s, ['install', 'lit-pptx'], { yes: true })).code, 0);
  addThreeD(s.shelf);
  const p = person(['y']);
  const r = await ext(s, ['install', '3d-plant'], {}, { interactive: true, ask: p.ask });
  assert.equal(r.code, 0, r.text);
  assert.doesNotMatch(r.text, /STOP/);
  assert.ok(installed(s, '3d-plant'));
});

test('update with a real --yes fetches first, so an older cache still finds the 3D editions', { skip: !gitOk }, async () => {
  const s = staleSetup();
  assert.equal((await ext(s, ['install', 'lit-pptx'], { yes: true })).code, 0);
  addThreeD(s.shelf);
  assert.equal((await ext(s, ['install', '3d-review'], { yes: true })).code, 0);
  const u = await ext(s, ['update'], { yes: true });
  assert.equal(u.code, 0, u.text);
  assert.match(u.text, /3d-review: current/);
  assert.doesNotMatch(u.text, /the source has no/);
});
