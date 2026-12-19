import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, walk, collect, runHook, basePayload, ROOT, PLUGIN } from './helpers.mjs';
import { install, update } from '../lib/install.mjs';
import { doctor } from '../lib/doctor.mjs';
import { officialBuild, readRunningPackage } from '../lib/official-build.mjs';
import { autoUpdate, readAutoReceipt, receiptPath } from '../plugin/hooks/lib/auto-update.mjs';
import { archiveIdleSessions } from '../plugin/hooks/lib/session-archive.mjs';
import { ensureStateIgnore } from '../plugin/hooks/lib/project-state.mjs';
import { detectRoute } from '../plugin/hooks/lib/routes.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

const CLI = join(ROOT, 'bin', 'litgravity.mjs');
const runCli = (env, cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], {
  env: { ...env, NO_COLOR: '1', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8', TERM: 'xterm-256color' },
  cwd, encoding: 'utf8',
});

test('X36 a mistyped --dry-run stops before install and a real dry run writes nothing', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const bad = runCli(env, ws.dir, 'install', '--dry-run=ture');
  assert.equal(bad.status, 64, bad.stderr);
  assert.match(bad.stdout, /not supported/u);
  assert.equal(existsSync(join(home, '.gemini', 'config', 'plugins')), false);

  const preview = runCli(env, ws.dir, 'install', '--dry-run');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /Dry run: no files written/u);
  assert.equal(existsSync(join(home, '.gemini', 'config', 'plugins')), false);

  const undo = runCli(env, ws.dir, '--dry-run=yes', 'uninstall');
  assert.equal(undo.status, 0, undo.stderr);
  assert.match(undo.stdout, /Dry run: nothing removed/u);
  assert.equal(existsSync(join(home, '.gemini', 'config', 'plugins')), false);

  const ext = runCli(env, ws.dir, 'extensions', 'install', 'lit-xlsx', '--dry-run', '--yes');
  assert.equal(ext.status, 0, ext.stderr);
  assert.match(ext.stdout, /Dry run/u);
  assert.equal(existsSync(join(home, '.gemini', 'config', 'skills')), false);

  const logBefore = existsSync(env.FAKE_AGY_LOG) ? readFileSync(env.FAKE_AGY_LOG, 'utf8') : '';
  const shown = runCli(env, ws.dir, '--dry-run', 'run', '--', '--version');
  assert.equal(shown.status, 0, shown.stderr);
  assert.match(shown.stdout, /^agy --version$/m);
  const logAfter = existsSync(env.FAKE_AGY_LOG) ? readFileSync(env.FAKE_AGY_LOG, 'utf8') : '';
  assert.equal(logAfter, logBefore);
});

test('X39 session start only records a newer release, the off switch skips it, and an unreachable registry changes nothing', async () => {
  const { env, home } = sandbox();
  const dest = join(home, '.gemini', 'config', 'plugins', 'litgravity');
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, 'plugin.json'), '{"version":"1.0.0"}\n');
  const recorded = await autoUpdate({ env, latest: '9.9.9' });
  assert.equal(recorded.status, 'available');
  assert.equal(recorded.version, '9.9.9');
  assert.match(recorded.fix, /npx @litfamily\/litgravity@latest install/u);
  // Recording touches no plugin folder.
  assert.equal(readFileSync(join(dest, 'plugin.json'), 'utf8'), '{"version":"1.0.0"}\n');
  assert.deepEqual(readdirSync(dest), ['plugin.json']);

  // The same record again is not rewritten.
  const firstBytes = readFileSync(receiptPath(env), 'utf8');
  const again = await autoUpdate({ env, latest: '9.9.9' });
  assert.equal(again.status, 'available');
  assert.equal(readFileSync(receiptPath(env), 'utf8'), firstBytes);

  const out = collect();
  await doctor({ env, print: out.print });
  assert.match(out.text(), /9\.9\.9 is recorded\./u);
  assert.match(out.text(), /npx @litfamily\/litgravity@latest install/u);

  const off = await autoUpdate({ env: { ...env, LITGRAVITY_NO_AUTO_UPDATE: '1' }, latest: '8.8.8' });
  assert.equal(off.status, 'off');
  assert.equal(readAutoReceipt(env).version, '9.9.9');

  // A version carrying control bytes is recorded without them, and never reaches a terminal raw.
  const dirty = sandbox();
  await autoUpdate({ env: dirty.env, latest: '7.7.7\u001b[31m' });
  assert.doesNotMatch(readAutoReceipt(dirty.env).version, /\u001b/u);
  const dirtyOut = collect();
  await doctor({ env: dirty.env, print: dirtyOut.print });
  assert.doesNotMatch(dirtyOut.text(), /\u001b/u);

  // A hand-written receipt with control bytes prints blanked in doctor.
  const hostile = sandbox();
  mkdirSync(join(hostile.env.XDG_DATA_HOME, 'litgravity'), { recursive: true });
  writeFileSync(receiptPath(hostile.env), JSON.stringify({ status: 'available', version: '6.6.6\u001b[31m', why: 'x\u001by', fix: 'z\u001bw' }));
  const hostileOut = collect();
  await doctor({ env: hostile.env, print: hostileOut.print });
  assert.doesNotMatch(hostileOut.text(), /\u001b/u);
  assert.match(hostileOut.text(), /6\.6\.6/u);

  // A linked receipt file is never followed.
  const linked = sandbox();
  const target = join(linked.home, 'elsewhere.json');
  writeFileSync(target, 'keep\n');
  mkdirSync(join(linked.env.XDG_DATA_HOME, 'litgravity'), { recursive: true });
  symlinkSync(target, receiptPath(linked.env));
  assert.equal((await autoUpdate({ env: linked.env, latest: '5.5.5' })).status, 'skipped');
  assert.equal(readFileSync(target, 'utf8'), 'keep\n');

  const fresh = sandbox();
  const ws = workspace();
  const quiet = collect();
  const code = await update({ env: fresh.env, cwd: ws.dir, flags: { yes: true }, print: quiet.print, latestOf: async () => ({ latest: null }) });
  assert.equal(code, 0, quiet.text());
  assert.match(quiet.text(), /could not reach the npm registry; installing this copy/u);
});

test('X39 session start records a newer cached release and the off switch writes no receipt', () => {
  const { env } = sandbox();
  const dir = join(env.XDG_DATA_HOME, 'litgravity');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'update-check.json'), JSON.stringify({ latest: '99.0.0' }));
  const ws = workspace();
  const on = runHook('session-start', basePayload(ws), env);
  assert.equal(on.status, 0, on.stderr);
  assert.equal(readAutoReceipt(env).status, 'available');
  assert.equal(readAutoReceipt(env).version, '99.0.0');
  assert.equal(existsSync(join(env.HOME, '.gemini', 'config', 'plugins')), false);

  const held = sandbox();
  mkdirSync(join(held.env.XDG_DATA_HOME, 'litgravity'), { recursive: true });
  writeFileSync(join(held.env.XDG_DATA_HOME, 'litgravity', 'update-check.json'), JSON.stringify({ latest: '99.0.0' }));
  const off = runHook('session-start', basePayload(workspace()), { ...held.env, LITGRAVITY_NO_AUTO_UPDATE: '1' });
  assert.equal(off.status, 0, off.stderr);
  assert.equal(readAutoReceipt(held.env), null);
});

test('X40 doctor prints OFFICIAL_BUILD and warns when the name or repository differ', async () => {
  const pkg = readRunningPackage();
  const official = officialBuild(pkg);
  assert.match(official.line, /^OFFICIAL_BUILD: @litfamily\/litgravity from github.com\/wjgoarxiv\/litgravity /u);
  assert.deepEqual(official.warnings, []);
  assert.match(officialBuild({ ...pkg, name: 'my-fork' }).warnings.join('\n'), /package name is my-fork/u);
  assert.match(officialBuild({ ...pkg, repository: { url: 'git+https://github.com/other/fork.git' } }).warnings.join('\n'), /repository is other\/fork/u);
  assert.match(officialBuild({ ...pkg, repository: undefined }).warnings.join('\n'), /repository is unknown/u);
  assert.deepEqual(officialBuild({ ...pkg, repository: 'wjgoarxiv/litgravity' }).warnings, []);
  assert.deepEqual(officialBuild({ ...pkg, repository: 'github:wjgoarxiv/litgravity' }).warnings, []);
  assert.deepEqual(officialBuild({ ...pkg, repository: { url: 'git@github.com:wjgoarxiv/litgravity.git' } }).warnings, []);
  const { env } = sandbox();
  const out = collect();
  await doctor({ env, print: out.print });
  assert.match(out.text(), /OFFICIAL_BUILD: @litfamily\/litgravity from github.com\/wjgoarxiv\/litgravity/u);
  assert.doesNotMatch(out.text(), /OFFICIAL_BUILD_WARNING/u);
});

test('X41 postinstall prints the install line and writes nothing', () => {
  for (const extra of [{}, { CI: 'true' }]) {
    const { env, home } = sandbox();
    const r = spawnSync('npm', ['run', 'postinstall'], {
      cwd: ROOT,
      env: { ...env, ...extra, PATH: process.env.PATH },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /npx @litfamily\/litgravity@latest install/u);
    assert.equal(existsSync(join(home, '.gemini')), false);
    // npm itself keeps a debug log and update-notifier stamp under ~/.npm; the postinstall script writes nothing anywhere.
    const files = walk(home).filter((rel) => !rel.startsWith('.npm/') && !rel.startsWith('.npm\\')).filter((rel) => { try { return lstatSync(join(home, rel)).isFile(); } catch { return false; } });
    assert.deepEqual(files, [], 'postinstall wrote no file under HOME outside npm\'s own log folder');
  }
});

test('X42 and D06 the installer is the only route and app surfaces stay untested', async () => {
  const readme = readFileSync(join(ROOT, 'docs', 'reference.md'), 'utf8'); // the install detail moved off the README
  assert.match(readme, /agy has no plugin marketplace/u);
  assert.match(readme, /installer is the only route/u);
  assert.match(readme, /hooks twice/u);
  assert.match(readme, /untested/u);
  assert.doesNotMatch(readme, /remote-control \(web or mobile\) and the Antigravity editor are supported/u);
  assert.match(readFileSync(join(ROOT, 'README.md'), 'utf8'), /has not been tested in the Antigravity editor, on the web or on a phone/u);
  const { env } = sandbox();
  const out = collect();
  await doctor({ env, print: out.print });
  assert.match(out.text(), /agy has no plugin marketplace; the installer is the only route/u);
  assert.match(out.text(), /app surfaces — untested/u);
});

test('X44 a session unused for 8 days is archived and the current one stays', () => {
  const { env } = sandbox();
  const ws = workspace();
  const oldFile = sessionPath(ws.dir, 'old-session', env);
  const nowFile = sessionPath(ws.dir, 'now-session', env);
  mkdirSync(join(oldFile, '..'), { recursive: true });
  writeFileSync(oldFile, '{"route":"lit-loop"}\n');
  writeFileSync(oldFile.replace(/\.json$/u, '.run.json'), '{"plan":"plans/a.md"}\n');
  writeFileSync(nowFile, '{"route":"lit-plan"}\n');
  const ago = new Date(Date.now() - 8 * 24 * 3600_000);
  utimesSync(oldFile, ago, ago);
  utimesSync(nowFile, ago, ago);
  const before = readdirSync(join(oldFile, '..')).length;
  const result = archiveIdleSessions({ cwd: ws.dir, env, currentId: 'now-session' });
  assert.deepEqual(result.moved, ['old-session']);
  assert.equal(existsSync(nowFile), true);
  assert.equal(existsSync(oldFile), false);
  assert.equal(readFileSync(join(result.archive, 'old-session.json'), 'utf8'), '{"route":"lit-loop"}\n');
  assert.equal(readFileSync(join(result.archive, 'old-session.run.json'), 'utf8'), '{"plan":"plans/a.md"}\n');
  assert.equal(readdirSync(join(oldFile, '..')).length, before - 2, 'exactly the two old files moved');
  assert.deepEqual(readdirSync(result.archive).sort(), ['old-session.json', 'old-session.run.json']);

  // An archived name already taken is never overwritten: the session stays put.
  const dupe = sessionPath(ws.dir, 'old-session', env);
  writeFileSync(dupe, '{"route":"again"}\n');
  utimesSync(dupe, ago, ago);
  const second = archiveIdleSessions({ cwd: ws.dir, env, currentId: 'now-session' });
  assert.deepEqual(second.moved, []);
  assert.equal(readFileSync(dupe, 'utf8'), '{"route":"again"}\n');
  assert.equal(readFileSync(join(result.archive, 'old-session.json'), 'utf8'), '{"route":"lit-loop"}\n');

  // A linked session file is left alone, target included.
  const linkTarget = join(ws.dir, 'link-target.json');
  writeFileSync(linkTarget, '{"route":"linked"}\n');
  utimesSync(linkTarget, ago, ago);
  const linked = sessionPath(ws.dir, 'link-session', env);
  symlinkSync(linkTarget, linked);
  const third = archiveIdleSessions({ cwd: ws.dir, env, currentId: 'now-session' });
  assert.deepEqual(third.moved, []);
  assert.equal(lstatSync(linked).isSymbolicLink(), true);
  assert.equal(readFileSync(linkTarget, 'utf8'), '{"route":"linked"}\n');
});

test('X45 the state folder ignores itself and leaves the user gitignore alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'litgravity-git-'));
  spawnSync('git', ['init'], { cwd: root, encoding: 'utf8' });
  writeFileSync(join(root, '.gitignore'), 'notes\n');
  const before = readFileSync(join(root, '.gitignore'));
  const nested = join(root, 'pkg');
  mkdirSync(nested);
  const made = ensureStateIgnore(nested);
  assert.equal(made.root, root);
  assert.equal(made.status, 'written');
  assert.equal(readFileSync(join(root, '.litgravity', '.gitignore'), 'utf8'), '*\n');
  assert.equal(readFileSync(join(root, '.gitignore')).equals(before), true);
  writeFileSync(join(root, '.litgravity', 'note'), 'x\n');
  const status = spawnSync('git', ['status', '--short'], { cwd: root, encoding: 'utf8' });
  assert.doesNotMatch(status.stdout, /litgravity/u);

  writeFileSync(join(root, '.litgravity', '.gitignore'), 'keep-me\n');
  assert.equal(ensureStateIgnore(root).status, 'left');
  assert.equal(readFileSync(join(root, '.litgravity', '.gitignore'), 'utf8'), 'keep-me\n');

  const linked = mkdtempSync(join(tmpdir(), 'litgravity-link-'));
  spawnSync('git', ['init'], { cwd: linked, encoding: 'utf8' });
  const real = mkdtempSync(join(tmpdir(), 'litgravity-real-'));
  symlinkSync(real, join(linked, '.litgravity'));
  assert.equal(ensureStateIgnore(linked).status, 'refused-symlink');
  assert.equal(existsSync(join(real, '.gitignore')), false);
});

test('X46 path and run', async () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const missing = runCli(env, ws.dir, 'path');
  assert.notEqual(missing.status, 0);
  assert.match(missing.stdout, /npx @litfamily\/litgravity@latest install/u);

  const stopped = runCli(env, ws.dir, 'run', '--', '--version');
  assert.notEqual(stopped.status, 0);
  assert.match(stopped.stdout, /npx @litfamily\/litgravity@latest install/u);
  assert.equal(existsSync(env.FAKE_AGY_LOG), false);

  // A foreign folder at the plugin destination is not an install.
  const dest = join(home, '.gemini', 'config', 'plugins', 'litgravity');
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, 'plugin.json'), '{"name":"litgravity"}\n');
  const foreign = runCli(env, ws.dir, 'path');
  assert.notEqual(foreign.status, 0);
  assert.match(foreign.stdout, /not installed/u);
  const foreignRun = runCli(env, ws.dir, 'run', '--', '--version');
  assert.notEqual(foreignRun.status, 0);
  assert.equal(existsSync(env.FAKE_AGY_LOG), false);

  rmSync(dest, { recursive: true, force: true });
  const out = collect();
  assert.equal(await install({ env, flags: { yes: true }, cwd: ws.dir, print: out.print }), 0, out.text());
  const found = runCli(env, ws.dir, 'path');
  assert.equal(found.status, 0, found.stderr);
  assert.equal(found.stdout.trim(), dest);

  // Only the parser's `--` separator is dropped; a later `--` reaches agy, and a spaced argument is quoted in preview.
  const shown = runCli(env, ws.dir, '--dry-run', 'run', '--', '--', 'a b');
  assert.equal(shown.status, 0, shown.stderr);
  assert.match(shown.stdout, /^agy -- "a b"$/m);

  const gone = runCli({ ...env, PATH: '/usr/bin:/bin', LITGRAVITY_AGY_BIN: '' }, ws.dir, 'run', '--', '--version');
  assert.notEqual(gone.status, 0);
  assert.match(gone.stdout, /failed to start agy/u);
});

test('K01 the lit-xlsx stub carries the install line', () => {
  const md = readFileSync(join(PLUGIN, 'skills', 'lit-xlsx', 'SKILL.md'), 'utf8');
  assert.match(md, /^---\nname: lit-xlsx\n/u);
  assert.match(md, /extensions install lit-xlsx/u);
});

test('K03 init-deep, korean-ai-slop-remover and lit-korean open their skills', () => {
  assert.equal(detectRoute('lit init-deep the repo').route, 'lit-init');
  assert.equal(detectRoute('/litgravity:korean-ai-slop-remover').route, 'lit-humanizer');
  assert.equal(detectRoute('lit lit-korean the draft').route, 'lit-humanizer');
});

test('help names path and run', () => {
  const { env } = sandbox();
  const r = runCli(env, ROOT, 'help');
  assert.match(r.stdout, /^  path /m);
  assert.match(r.stdout, /^  run /m);
});
