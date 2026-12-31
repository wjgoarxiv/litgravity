import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveOnPath } from '../plugin/lib/host-exec.mjs';
import { install, update } from '../lib/install.mjs';
import { bundleHashes } from '../lib/bundle.mjs';
import { pluginVersion } from '../plugin/hooks/lib/common.mjs';
import { findTern, offerTern, ternBar, ternFiles, ternLeft } from '../lib/tern-bar.mjs';
import { ternForWindows } from '../lib/tern-windows.mjs';
import { uninstall } from '../lib/uninstall.mjs';
import { PLUGIN, ROOT, collect, mkdirp, sandbox } from './helpers.mjs';

// `litgravity tern install|remove|status`, the one question at the end of install and update, and what uninstall takes
// back. fake-tern.mjs stands in for Tern; the last test uses the real one in a throwaway settings folder.

const FAKE = join(ROOT, 'test', 'fixtures', 'fake-tern.mjs');
chmodSync(FAKE, 0o755);
const APP = '/Applications/Tern.app/Contents/MacOS/tern';
const REAL = resolveOnPath('tern') ?? (existsSync(APP) ? APP : null);

function desk(extra = {}) {
  const { home, env } = sandbox();
  const dir = join(home, 'tern-plugins');
  return { home, dir, ours: join(dir, 'litgravity'), phone: join(dir, 'litgravity-phone'), sheet: join(env.XDG_STATE_HOME, 'litgravity', 'tern', 'phone.css'), record: join(env.XDG_DATA_HOME, 'litgravity', 'tern-bar.json'), env: { ...env, LITGRAVITY_TERN_BIN: FAKE, FAKE_TERN_DIR: dir, FAKE_TERN_LOG: join(home, 'tern.log'), ...extra } };
}
const calls = (d) => (existsSync(d.env.FAKE_TERN_LOG) ? readFileSync(d.env.FAKE_TERN_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)[1]) : []);
const changes = (d) => calls(d).filter((verb) => verb !== 'dir');

function person(answer) {
  const asked = [];
  return { asked, ask: async (question, card) => { asked.push(card?.title ?? question); return card?.title === 'Tern' || !card ? answer : card.title !== 'Extensions'; } };
}

async function tern(d, args, flags = {}, extra = {}) {
  const out = collect();
  const code = await ternBar({ env: d.env, args, flags, print: out.print, ...extra });
  return { code, text: out.text() };
}
async function product(verb, d, p, flags = {}) {
  const out = collect();
  const code = await verb({ env: d.env, flags, interactive: Boolean(p), ask: p?.ask, cwd: d.home, print: out.print });
  return { code, text: out.text() };
}
const edit = (d) => appendFileSync(join(d.ours, 'card.luau'), '\n-- mine\n');

test('a yes installs the card with the folder the hooks write to; Enter and no terminal change nothing', async () => {
  const d = desk();
  const piped = await tern(d, ['install']);
  assert.equal(piped.code, 0);
  assert.match(piped.text, /--yes/);
  assert.ok(piped.text.includes(d.ours), 'the plan names the place');
  const no = person(false);
  assert.equal((await tern(d, ['install'], {}, { interactive: true, ask: no.ask })).code, 0);
  assert.deepEqual(no.asked.length, 1);
  assert.match(no.asked[0], /\[y\/N\] $/);
  await tern(d, ['install'], { dryRun: true, yes: true });
  assert.deepEqual(changes(d), []);
  assert.ok(!existsSync(d.record));

  const yes = await tern(d, ['install'], {}, { interactive: true, ask: person(true).ask });
  assert.equal(yes.code, 0, yes.text);
  assert.deepEqual(JSON.parse(readFileSync(join(d.ours, 'config.json'), 'utf8')), { dir: join(d.env.XDG_STATE_HOME, 'litgravity', 'tern'), release: pluginVersion(), phone: d.sheet, tern: FAKE });
  assert.match((await tern(d, ['status'])).text, /installed/);
  const again = await tern(d, ['install'], { yes: true });
  assert.match(again.text, /already/);
  assert.deepEqual(changes(d), ['install', 'install'], 'nothing to do the second time');
});

test('--yes needs no person, and a failing tern leaves no record and a non-zero exit', async () => {
  const d = desk();
  assert.equal((await tern(d, ['install'], { yes: true })).code, 0);
  assert.ok(existsSync(join(d.ours, 'plugin.toml')));

  const bad = desk({ FAKE_TERN_FAIL: 'install' });
  const r = await tern(bad, ['install'], { yes: true });
  assert.equal(r.code, 1);
  assert.match(r.text, /install failed on purpose/);
  assert.ok(!existsSync(bad.record));

  const none = desk({ LITGRAVITY_TERN_BIN: '/no/such/tern' });
  assert.equal((await tern(none, ['install'], { yes: true })).code, 1);
  assert.equal((await tern(none, ['status'])).code, 0);
});

test('a plugin that is not ours, a linked one and an edited copy are never replaced or removed, and the place is named', async () => {
  const foreign = desk();
  mkdirp(foreign.ours);
  writeFileSync(join(foreign.ours, 'plugin.toml'), 'schema = 1\nid = "litgravity"\nname = "Mine"\nversion = "9"\nwindow = "w.luau"\n');
  const renamed = desk();
  mkdirp(join(renamed.dir, 'my-copy'));
  writeFileSync(join(renamed.dir, 'my-copy', 'plugin.toml'), "schema = 1\nid = 'litgravity' # mine\nname = \"Mine\"\n");
  const linked = desk();
  mkdirp(linked.dir);
  writeFileSync(join(linked.dir, 'litgravity.path'), `${linked.home}/src\n`);
  const symlinked = desk();
  mkdirp(symlinked.dir);
  cpSync(join(PLUGIN, 'tern'), join(symlinked.home, 'src'), { recursive: true });
  symlinkSync(join(symlinked.home, 'src'), symlinked.ours);
  const edited = desk();
  await tern(edited, ['install'], { yes: true });
  edit(edited);
  for (const [name, d, place] of [['foreign', foreign, foreign.ours], ['renamed', renamed, join(renamed.dir, 'my-copy')], ['linked', linked, join(linked.dir, 'litgravity.path')], ['symlinked', symlinked, symlinked.ours], ['edited', edited, edited.ours]]) {
    const before = changes(d).length;
    for (const verb of ['install', 'remove']) {
      const r = await tern(d, [verb], { yes: true });
      assert.equal(r.code, 1, `${name} ${verb}: ${r.text}`);
      assert.ok(r.text.includes(place), `${name} ${verb} names ${place}`);
    }
    assert.equal((await product(install, d, person(true))).code, 0, name);
    await product(uninstall, d, null, { yes: true });
    assert.equal(changes(d).length, before, `${name}: tern was asked to change nothing`);
  }
});

test('the phone\'s part reads its sheet through a link to a private file, and never stands in the way of the card', async () => {
  const d = desk();
  assert.doesNotMatch((await tern(d, ['install'], { yes: true })).text, /on this computer only/);
  assert.equal(readlinkSync(join(d.phone, 'phone.css')), d.sheet);
  assert.equal(lstatSync(d.sheet).mode & 0o777, 0o600);
  writeFileSync(d.sheet, '.card {}');
  assert.match((await tern(d, ['install'], { yes: true })).text, /already/, 'a card that was drawn is no change');
  rmSync(d.phone, { recursive: true });
  assert.equal((await tern(d, ['install'], { yes: true })).code, 0);
  assert.ok(lstatSync(join(d.phone, 'phone.css')).isSymbolicLink(), 'a lost one comes back');

  // A release before it had only the card: an update adds the phone's part without a question.
  const older = desk();
  await tern(older, ['install'], { yes: true });
  rmSync(older.phone, { recursive: true });
  writeFileSync(join(older.ours, 'config.json'), JSON.stringify({ dir: 'x' }));
  writeFileSync(older.record, JSON.stringify({ files: bundleHashes(older.ours) }));
  assert.equal((await product(update, older, person(false), {})).code, 0);
  assert.ok(existsSync(older.phone));

  const theirs = desk();
  mkdirp(theirs.phone);
  writeFileSync(join(theirs.phone, 'plugin.toml'), 'schema = 1\nid = "litgravity-phone"\n');
  assert.equal((await tern(theirs, ['install'], { yes: true })).code, 0);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(theirs.ours, 'config.json'), 'utf8'))), ['dir', 'release'], 'then nothing is drawn for a phone');
  assert.match((await tern(theirs, ['install'], { yes: true })).text, /already/);
  assert.equal((await tern(theirs, ['remove'], { yes: true })).code, 0);
  assert.ok(existsSync(theirs.phone) && !existsSync(theirs.ours));

  // Windows gives an ordinary account no right to make a link: the card here is whole without the phone's part.
  const noPhone = desk({ FAKE_TERN_FAIL: 'install litgravity-phone' });
  const put = await tern(noPhone, ['install'], { yes: true });
  assert.equal(put.code, 0);
  assert.match(put.text, /on this computer only/);
  assert.doesNotMatch((await tern(noPhone, ['status'])).text, /another release/);
  const tried = changes(noPhone).length;
  assert.doesNotMatch((await product(update, noPhone, null, { yes: true })).text, /renewed/);
  assert.equal(changes(noPhone).length, tried, 'an update of the same release does not try again');
  writeFileSync(join(noPhone.ours, 'config.json'), JSON.stringify({ dir: 'x' }));
  writeFileSync(noPhone.record, JSON.stringify({ files: bundleHashes(noPhone.ours), phone: null }));
  delete noPhone.env.FAKE_TERN_FAIL;
  assert.match((await product(update, noPhone, null, { yes: true })).text, /renewed/);
  assert.ok(existsSync(noPhone.phone), 'the next release does');

  const alone = desk({ FAKE_TERN_FAIL: 'install litgravity' });
  assert.equal((await tern(alone, ['install'], { yes: true })).code, 1);
  assert.ok(!existsSync(alone.phone), 'without the card it does not stay');
});

test('install asks once, --yes is no answer, a No is remembered, and a later tern install still works', async () => {
  const d = desk();
  const agent = await product(install, d, null, { yes: true });
  assert.match(agent.text, /litgravity(?:@latest)? tern install/);
  assert.deepEqual(changes(d), []);
  const no = person(false);
  await product(install, d, no, { yes: true });
  assert.deepEqual(no.asked.filter((t) => t === 'Tern'), ['Tern'], 'the product --yes does not answer it');
  const later = person(true);
  await product(update, d, later, {});
  assert.ok(!later.asked.includes('Tern'));
  assert.deepEqual(changes(d), []);
  assert.equal((await tern(d, ['install'], { yes: true })).code, 0);

  const yes = desk();
  const r = await product(install, yes, person(true));
  assert.equal(r.code, 0, r.text);
  assert.ok(existsSync(yes.record));
});

test('an update replaces an older copy of ours without a question; one the user took out in Tern stays out', async () => {
  const d = desk();
  await tern(d, ['install'], { yes: true });
  // An older release: other bytes, recorded as ours.
  writeFileSync(join(d.ours, 'card.luau'), '-- old\n');
  writeFileSync(d.record, JSON.stringify({ files: bundleHashes(d.ours) }));
  const p = person(false);
  assert.equal((await product(update, d, p, {})).code, 0);
  assert.ok(!p.asked.includes('Tern'));
  assert.equal(readFileSync(join(d.ours, 'card.luau'), 'utf8'), readFileSync(join(PLUGIN, 'tern', 'card.luau'), 'utf8'));

  spawnSync(FAKE, ['plugin', 'remove', 'litgravity'], { env: d.env });
  const after = person(true);
  await product(update, d, after, {});
  assert.ok(!after.asked.includes('Tern'));
  assert.ok(!existsSync(d.ours));
});

test('remove asks, takes ours out and counts as a No; uninstall takes it out too, but not at project scope', async () => {
  const d = desk();
  await tern(d, ['install'], { yes: true });
  await tern(d, ['remove']);
  await tern(d, ['remove'], {}, { interactive: true, ask: person(false).ask });
  assert.ok(existsSync(d.ours));
  assert.equal((await tern(d, ['remove'], {}, { interactive: true, ask: person(true).ask })).code, 0);
  assert.ok(!existsSync(d.ours));
  const p = person(true);
  await product(install, d, p);
  assert.ok(!p.asked.includes('Tern'));

  await tern(d, ['install'], { yes: true });
  await product(uninstall, d, null, { yes: true, scope: 'project' });
  assert.ok(existsSync(d.ours));
  assert.match((await product(uninstall, d, null, { dryRun: true })).text, /tern card/);
  assert.ok(existsSync(d.ours));
  await product(uninstall, d, null, { yes: true });
  assert.ok(!existsSync(d.ours) && !existsSync(d.phone) && !existsSync(d.record));
});

test('Tern is looked for on PATH and then where it installs itself on this system; the override alone counts when it is set', () => {
  const all = (env, platform, ...files) => ternFiles(env, { platform, isFile: (file) => !files.length || files.includes(file) });
  assert.deepEqual(all({ HOME: '/Users/me', PATH: '/bin' }, 'darwin'), ['/bin/tern', APP, '/Users/me/Applications/Tern.app/Contents/MacOS/tern']);
  assert.deepEqual(all({ HOME: '/home/me', PATH: '/bin' }, 'linux'), ['/bin/tern', '/home/me/.local/bin/tern', '/home/me/.local/share/tern/build/tern']);
  assert.deepEqual(all({ HOME: '/home/me', PATH: '/home/me/.local/bin' }, 'linux', '/home/me/.local/bin/tern'), ['/home/me/.local/bin/tern'], 'a file in both places is asked once');
  const at = 'C:\\Users\\me\\AppData\\Local\\Programs\\Tern';
  const windows = { USERPROFILE: 'C:\\Users\\me', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local', Path: `C:\\bin;${at}` };
  assert.deepEqual(all(windows, 'win32', `${at}\\tern.com`, `${at}\\tern.exe`), [`${at}\\tern.com`, `${at}\\tern.exe`]);
  assert.deepEqual(all(windows, 'win32', `${at}\\tern.exe`), [`${at}\\tern.exe`]);
  assert.deepEqual(all({ USERPROFILE: 'C:\\Users\\me' }, 'win32', `${at}\\tern.exe`), [`${at}\\tern.exe`], 'without LOCALAPPDATA and off PATH');
  assert.deepEqual(all(windows, 'win32', 'C:\\bin\\tern'), [], 'a plain tern is no program there');
  assert.deepEqual(all({ HOME: '/home/me', PATH: '/mnt/c/Tern' }, 'linux', '/mnt/c/Tern/tern.exe'), [], "WSL leaves the Windows one alone");
  assert.deepEqual(all({ HOME: '/Users/me', PATH: '/bin', LITGRAVITY_TERN_BIN: '/my/tern' }, 'darwin'), ['/my/tern']);
});

test('another program called tern on PATH does not hide the Tern in its own place', { skip: process.platform === 'win32' && 'needs a script that starts by its first line' }, () => {
  const d = desk({ LITGRAVITY_TERN_BIN: '' });
  const path = mkdirp(join(d.home, 'path'));
  symlinkSync(process.execPath, join(path, 'node'));
  writeFileSync(join(path, 'tern'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const env = { ...d.env, PATH: path };
  assert.equal(findTern(env, { platform: 'linux' }), null);
  const own = join(mkdirp(join(d.home, '.local', 'bin')), 'tern');
  symlinkSync(FAKE, own);
  assert.deepEqual(findTern(env, { platform: 'linux' }), { bin: own, dir: d.dir });
});

test('without Tern nothing speaks of it but the tern command itself; with it the help names the command and starts no program', async () => {
  const none = desk({ LITGRAVITY_TERN_BIN: '/no/such/tern' });
  const cli = (d, ...args) => spawnSync(process.execPath, [join(ROOT, 'bin', 'litgravity.mjs'), ...args], { env: d.env, cwd: d.home, encoding: 'utf8' }).stdout;
  assert.match(cli(none, 'help'), /\n  extensions .*\n(?: {15}.*\n)+  config /, 'no gap where the line was');
  for (const args of [['help'], ['--help'], ['no-such-command'], ['install', '--yes'], ['update', '--yes'], ['doctor']]) assert.doesNotMatch(cli(none, ...args), /\btern\b/i, args.join(' '));
  assert.doesNotMatch((await product(install, none, person(true))).text, /\btern\b/i);
  assert.match(cli(none, 'tern', 'status'), /Tern was not found on PATH or in the folders it installs itself into/);

  const here = desk();
  for (const args of [['help'], ['no-such-command']]) assert.match(cli(here, ...args), /\n  tern  /);
  assert.deepEqual(calls(here), []);
});

test('an unknown verb ends with 2', async () => {
  assert.equal((await tern(desk(), ['instal'])).code, 2);
});

test('the real tern installs and removes the card in a throwaway settings folder', { skip: !REAL && 'no Tern here' }, () => {
  const { home, env } = sandbox();
  const own = { ...env, LITGRAVITY_TERN_BIN: REAL, TERN_CONFIG_DIR: join(home, 'c'), TERN_DAEMON_SOCKET: join(home, 'd.sock') };
  mkdirSync(own.TERN_CONFIG_DIR);
  const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'bin', 'litgravity.mjs'), 'tern', ...args], { env: own, cwd: home, encoding: 'utf8' });
  const plugins = join(own.TERN_CONFIG_DIR, 'plugins');
  const put = cli('install', '--yes');
  assert.equal(put.status, 0, put.stdout + put.stderr);
  assert.ok(existsSync(join(plugins, 'litgravity', 'config.json')));
  const list = spawnSync(REAL, ['plugin', 'list', '--json'], { env: own, encoding: 'utf8' }).stdout;
  assert.match(list, /"litgravity"/);
  assert.match(list, /"litgravity-phone"/);
  assert.match(list, /"ready"/);
  assert.equal(cli('remove', '--yes').status, 0);
  assert.deepEqual(readdirSync(plugins), []);
});

// In WSL the chats show in the window of Tern for Windows. Its tern.exe and wslpath are stand-ins here: they take and give
// Windows paths only, as the real ones do.
const wslSkip = process.platform === 'win32' ? 'the stand-ins are shell scripts' : false;
function wslDesk() {
  const d = desk();
  const bin = join(d.home, 'win-bin');
  const there = join(d.home, 'win-plugins');
  mkdirSync(bin);
  const script = (name, body) => { writeFileSync(join(bin, name), `#!/bin/sh\necho used >> '${d.home}/windows.log'\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  script('wslpath', `case "$1" in -w) printf '%s\\n' "//wsl.localhost/Test$2" | tr / '\\\\' ;; -u) printf '%s\\n' "$2" ;; esac`);
  script('tern.exe', `for x in "$@"; do case "$x" in //wsl.localhost/Test/*) x="\${x#//wsl.localhost/Test}" ;; /*) echo 'no such folder in Windows' >&2; exit 1 ;; esac; set -- "$@" "$x"; shift; done
FAKE_TERN_DIR='${there}' exec '${process.execPath}' '${FAKE}' "$@"`);
  const env = { ...d.env, PATH: `${bin}:${process.env.PATH}` };
  const windows = { wsl: true };
  const offer = async (extra = {}) => { const out = collect(); const code = await offerTern({ env, say: out.print, windows, ...extra }); return { code, text: out.text() }; };
  return { ...d, env, windows, offer, there: join(there, 'litgravity'), touched: () => existsSync(join(d.home, 'windows.log')) };
}
const settings = (at) => JSON.parse(readFileSync(join(at, 'config.json'), 'utf8'));

test('in WSL the card also goes into Tern for Windows, which reads the same folder over the network path', { skip: wslSkip }, async () => {
  const d = wslDesk();
  const { windows } = d;
  assert.ok((await tern(d, ['install'], {}, { windows })).text.includes(d.there), 'the plan names both places');
  assert.ok(!existsSync(d.there));
  const yes = await tern(d, ['install'], { yes: true }, { windows });
  assert.equal(yes.code, 0, yes.text);
  assert.match(yes.text, /Tern for Windows: installed at/);
  assert.deepEqual(settings(d.there), { dir: `//wsl.localhost/Test${join(d.env.XDG_STATE_HOME, 'litgravity', 'tern')}`, release: pluginVersion(), wsl: true });
  assert.equal(settings(d.ours).wsl, undefined);
  assert.match((await tern(d, ['status'], {}, { windows })).text, /Tern for Windows: installed/);
  assert.deepEqual(await d.offer(), { code: 0, text: '' });
  assert.match((await tern(d, ['remove'], { yes: true }, { windows })).text, /Tern for Windows: removed/);
  assert.ok(!existsSync(d.there) && !existsSync(d.ours));
});

test('an update in WSL brings that copy to those who have the card, once', { skip: wslSkip }, async () => {
  const d = wslDesk();
  await d.offer();
  assert.ok(!existsSync(d.there), 'nobody said yes yet');
  await tern(d, ['install'], { yes: true }, { windows: { wsl: false } });
  assert.match((await d.offer()).text, /Tern for Windows: installed/);
  rmSync(d.there, { recursive: true });
  assert.equal((await d.offer()).text, '');
  assert.ok(!existsSync(d.there), 'taken out in Tern: it stays out');
  await tern(d, ['install'], { yes: true }, { windows: d.windows });
  assert.ok(existsSync(d.there));
  const left = ternLeft(d.env, d.windows);
  assert.ok(left.line.includes(d.there));
  assert.equal(left.remove(), null);
  assert.ok(!existsSync(d.there) && !existsSync(d.ours));
});

test('a plugin of that name in Tern for Windows that is not ours stays, and the card here goes in all the same', { skip: wslSkip }, async () => {
  const d = wslDesk();
  mkdirSync(d.there, { recursive: true });
  writeFileSync(join(d.there, 'plugin.toml'), 'id = "litgravity"\n');
  const { code, text } = await tern(d, ['install'], { yes: true }, { windows: d.windows });
  assert.equal(code, 0, text);
  assert.match(text, /Tern for Windows: a plugin named litgravity that LitGravity did not install/);
  assert.deepEqual(readdirSync(d.there), ['plugin.toml']);
  assert.ok(existsSync(d.ours));
});

test('outside WSL nothing of Windows is looked at, said or recorded', { skip: wslSkip }, async () => {
  const d = wslDesk();
  const windows = { wsl: false };
  const text = (await tern(d, ['install'], { yes: true }, { windows })).text + (await tern(d, ['status'], {}, { windows })).text + (await d.offer({ windows })).text;
  assert.doesNotMatch(text, /for Windows/);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(d.record, 'utf8'))), ['files', 'phone']);
  if (process.platform !== 'linux') assert.equal(ternForWindows(d.env), null);
  assert.ok(!d.touched());
});
