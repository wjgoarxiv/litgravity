import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  splitLines, firstLine, pathExtensions, resolveOnPath, quoteForCmd, spawnPlan, npmInvocation, describeSpawn, runSync,
} from '../plugin/lib/host-exec.mjs';
import { paths } from '../lib/paths.mjs';
import { hudCommand, isOurs } from '../lib/statusline.mjs';
import { hostToolOk, HOST_TOOLS } from '../lib/host-tools.mjs';
import { PLUGIN, ROOT, basePayload, injected, runHook, sandbox, turn } from './helpers.mjs';

// A fake Windows machine: only the listed files exist, whatever the real platform is.
const winFs = (...files) => {
  const have = new Set(files.map((f) => f.toLowerCase()));
  return (p) => have.has(p.toLowerCase());
};
const WIN = (extra = {}) => ({ platform: 'win32', env: { Path: 'C:\\bin;C:\\Program Files\\nodejs', PATHEXT: '.COM;.EXE;.BAT;.CMD' }, ...extra });

test('child output with CRLF line endings splits cleanly (where.exe prints CRLF)', () => {
  assert.deepEqual(splitLines('C:\\a\\ffmpeg.exe\r\nC:\\b\\ffmpeg.exe\r\n'), ['C:\\a\\ffmpeg.exe', 'C:\\b\\ffmpeg.exe', '']);
  assert.equal(firstLine('\r\nC:\\a\\ffmpeg.exe\r\nC:\\b\\ffmpeg.exe\r\n'), 'C:\\a\\ffmpeg.exe');
  assert.equal(firstLine(''), '');
  assert.equal(firstLine(undefined), '');
});

test('PATHEXT decides which extensions a bare name may carry on Windows', () => {
  assert.deepEqual(pathExtensions({ PATHEXT: '.COM;.EXE;.cmd' }, 'win32'), ['.com', '.exe', '.cmd']);
  assert.deepEqual(pathExtensions({}, 'win32'), ['.com', '.exe', '.bat', '.cmd']);
  assert.deepEqual(pathExtensions({ PATHEXT: '.EXE' }, 'linux'), ['']);
});

test('ffmpeg is found as ffmpeg.exe through PATHEXT, and the Path key is read whatever its case', () => {
  const ctx = WIN({ isFile: winFs('C:\\Program Files\\nodejs\\ffmpeg.exe') });
  assert.equal(resolveOnPath('ffmpeg', ctx), 'C:\\Program Files\\nodejs\\ffmpeg.exe');
  assert.equal(resolveOnPath('ffprobe', ctx), null);
  assert.equal(resolveOnPath('ffmpeg.exe', ctx), 'C:\\Program Files\\nodejs\\ffmpeg.exe');
});

test('on Windows a bare name without an extension is not an executable; on POSIX it is', () => {
  assert.equal(resolveOnPath('npm', WIN({ isFile: winFs('C:\\bin\\npm') })), null);
  assert.equal(resolveOnPath('npm', WIN({ isFile: winFs('C:\\bin\\npm', 'C:\\bin\\npm.cmd') })), 'C:\\bin\\npm.cmd');
  const posix = { platform: 'linux', env: { PATH: '/usr/bin:/opt/bin' }, isFile: (p) => p === '/opt/bin/rg' };
  assert.equal(resolveOnPath('rg', posix), '/opt/bin/rg');
});

test('spawning a .cmd or .bat goes through the shell with every argument quoted (CVE-2024-27980: EINVAL otherwise)', () => {
  const plan = spawnPlan('tsc', ['--noEmit', 'C:\\My Project\\a b.ts'], WIN({ isFile: winFs('C:\\bin\\tsc.cmd') }));
  assert.equal(plan.shell, true);
  assert.equal(plan.command, 'C:\\bin\\tsc.cmd');
  assert.deepEqual(plan.args, ['--noEmit', '"C:\\My Project\\a b.ts"']);
  const spaced = spawnPlan('npm', ['ci'], WIN({ isFile: winFs('C:\\Program Files\\nodejs\\npm.cmd') }));
  assert.equal(spaced.command, '"C:\\Program Files\\nodejs\\npm.cmd"');
});

test('a real executable is spawned directly, with no shell, on Windows and POSIX', () => {
  const exe = spawnPlan('ffmpeg', ['-version'], WIN({ isFile: winFs('C:\\bin\\ffmpeg.exe') }));
  assert.equal(exe.shell, false);
  assert.equal(exe.command, 'C:\\bin\\ffmpeg.exe');
  const posix = spawnPlan('npm', ['ci'], { platform: 'linux', env: { PATH: '/x' }, isFile: () => false });
  assert.deepEqual(posix, { command: 'npm', args: ['ci'], shell: false });
});

test('quoting refuses what cmd.exe would expand or split, and doubles a trailing backslash', () => {
  assert.equal(quoteForCmd('--no-audit'), '--no-audit');
  assert.equal(quoteForCmd('C:\\dir\\'), 'C:\\dir\\');
  assert.equal(quoteForCmd('C:\\a b\\'), '"C:\\a b\\\\"');
  assert.equal(quoteForCmd('a&b'), '"a&b"');
  for (const bad of ['say "hi"', '%PATH%', 'a\nb', 'a\0b']) assert.throws(() => quoteForCmd(bad), /UNSAFE_CMD_ARG/, JSON.stringify(bad));
});

test('npm on Windows runs npm-cli.js through node when npm_execpath names it', () => {
  const inv = npmInvocation(['ci'], { platform: 'win32', execPath: 'C:\\node\\node.exe', env: { npm_execpath: 'C:\\node\\node_modules\\npm\\bin\\npm-cli.js' }, isFile: () => false });
  assert.deepEqual(inv, { command: 'C:\\node\\node.exe', args: ['C:\\node\\node_modules\\npm\\bin\\npm-cli.js', 'ci'], shell: false });
});

test('npm on Windows ignores an npm_execpath that is not npm (yarn, pnpm) and finds npm-cli.js beside node', () => {
  const sibling = 'C:\\node\\node_modules\\npm\\bin\\npm-cli.js';
  const inv = npmInvocation(['ci'], { platform: 'win32', execPath: 'C:\\node\\node.exe', env: { npm_execpath: 'C:\\yarn\\yarn.js' }, isFile: winFs(sibling) });
  assert.deepEqual(inv.args, [sibling, 'ci']);
  assert.equal(inv.shell, false);
});

test('npm on Windows with no npm-cli.js falls back to npm.cmd through the shell, never a bare npm.cmd spawn', () => {
  const inv = npmInvocation(['ci', '--prefix', 'C:\\cache dir'], { platform: 'win32', execPath: 'C:\\node\\node.exe', env: { Path: 'C:\\node', PATHEXT: '.EXE;.CMD' }, isFile: winFs('C:\\node\\npm.cmd') });
  assert.equal(inv.shell, true);
  assert.equal(inv.command, 'C:\\node\\npm.cmd');
  assert.deepEqual(inv.args, ['ci', '--prefix', '"C:\\cache dir"']);
});

test('npm on POSIX stays a plain npm', () => {
  assert.deepEqual(npmInvocation(['ci'], { platform: 'darwin', execPath: '/usr/bin/node', env: {}, isFile: () => false }), { command: 'npm', args: ['ci'], shell: false });
});

test('a spawn failure shows the exit code, the error code and the stderr tail', () => {
  assert.equal(describeSpawn({ status: 1, stderr: 'x\nboom\n' }), 'exit 1: boom');
  assert.match(describeSpawn({ status: null, error: Object.assign(new Error('spawnSync npm.cmd EINVAL'), { code: 'EINVAL' }), stderr: '' }), /EINVAL.*spawnSync npm\.cmd EINVAL/);
  assert.match(describeSpawn({ status: null, signal: 'SIGTERM', stderr: '' }), /signal SIGTERM/);
});

test('runSync returns the child result for a real executable (POSIX path, run for real)', () => {
  const r = runSync(process.execPath, ['-e', 'process.stdout.write("ok"); process.exit(3)'], { encoding: 'utf8' });
  assert.equal(r.status, 3);
  assert.equal(r.stdout, 'ok');
});

test('settings live under %USERPROFILE%\\.gemini on Windows, where HOME is not set', () => {
  const p = paths({ USERPROFILE: 'C:\\Users\\woojin' }, 'C:\\work', { platform: 'win32' });
  assert.equal(p.home, 'C:\\Users\\woojin');
  assert.match(p.agySettings.replaceAll('\\', '/'), /Users\/woojin\/\.gemini\/antigravity-cli\/settings\.json$/);
  assert.match(p.userPlugin.replaceAll('\\', '/'), /\.gemini\/config\/plugins\/litgravity$/);
});

test('the status-line command is recognised as ours whichever slash style the settings file carries', () => {
  const p = paths({ HOME: '/h' }, '/w');
  const cmd = hudCommand(p.userPlugin);
  assert.equal(isOurs({ command: cmd }), true);
  assert.equal(isOurs({ command: 'node "C:\\Users\\a\\.gemini\\config\\plugins\\litgravity\\hud\\statusline.mjs"' }), true);
  assert.equal(isOurs({ command: 'node "C:/Users/a/.gemini/config/plugins/litgravity/hud/statusline.mjs"' }), true);
  assert.equal(isOurs({ command: 'node other.mjs' }), false);
});

test('doctor host tools are found without sh on Windows: rg.exe through PATHEXT, Chrome in Program Files', () => {
  const rg = HOST_TOOLS.find((t) => t.label.startsWith('ripgrep'));
  const chrome = HOST_TOOLS.find((t) => t.label.startsWith('Chrome'));
  const win = (...files) => ({ platform: 'win32', env: { Path: 'C:\\bin', PATHEXT: '.EXE;.CMD', ProgramFiles: 'C:\\Program Files' }, isFile: winFs(...files) });
  assert.equal(hostToolOk(rg, win('C:\\bin\\rg.exe')), true);
  assert.equal(hostToolOk(rg, win()), false);
  assert.equal(hostToolOk(chrome, win('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')), true);
  assert.equal(hostToolOk(chrome, win()), false);
});

test('no skill script spawns npm, npx or a .cmd by bare name, and none parses child output with split("\\n") on a where/which probe', () => {
  const offenders = [];
  const roots = [join(PLUGIN, 'skills'), join(PLUGIN, 'lib'), join(ROOT, 'lib'), join(ROOT, 'scripts')];
  const out = spawnSync('grep', ['-rnE', '--include=*.mjs', '--include=*.js', '(spawn|spawnSync|execFile|execFileSync)\\(\\s*[\'"`](npm|npx|npm\\.cmd|npx\\.cmd|pnpm|yarn)[\'"`]|"where" : "which"', ...roots], { encoding: 'utf8' });
  for (const line of out.stdout.split('\n').filter(Boolean)) offenders.push(line);
  assert.deepEqual(offenders, []);
});

// The Done-when check as Windows runs it. On Windows this is the real thing. Elsewhere the check and its runner are told
// they are on win32, and `taskkill`, `cmd.exe` and `npm` are small stand-ins that log their words; the `taskkill` one
// ends the tree under the pid it is given, as the real one does.
const REAL_WINDOWS = process.platform === 'win32';
const STAND_INS = {
  taskkill: 'end() { for c in $(pgrep -P "$1"); do end "$c"; done; kill -9 "$1" 2>/dev/null; }\nend "$2"',
  'cmd.exe': 'exec sh -c "$4"',
  npm: 'node suite.mjs\nexit $?',
};
function windowsCheck(files, check, ms = 1_500) {
  const dir = mkdtempSync(join(tmpdir(), 'lgv-check-'));
  const project = join(dir, 'my project');
  const bin = join(dir, 'bin');
  const log = join(dir, 'calls.log');
  mkdirSync(project);
  mkdirSync(bin);
  writeFileSync(join(project, 'package.json'), JSON.stringify({ scripts: { test: 'node suite.mjs' } }));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(project, name), body);
  const env = { ...process.env, LITGRAVITY_DONE_CHECK_TIMEOUT_MS: String(ms) };
  delete env.NODE_TEST_CONTEXT;
  if (!REAL_WINDOWS) {
    for (const [name, body] of Object.entries(STAND_INS)) {
      writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    }
    env.PATH = [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter);
    env.NODE_OPTIONS = '--import=data:text/javascript,Object.defineProperty(process,%22platform%22,{value:%22win32%22})';
  }
  const lib = pathToFileURL(join(PLUGIN, 'hooks', 'lib', 'autopilot.mjs')).href;
  const code = `const { runCheck } = await import(${JSON.stringify(lib)}); console.log(JSON.stringify(runCheck(${JSON.stringify(project)}, ${JSON.stringify(check)})));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: project, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return { result: JSON.parse(r.stdout), project, calls: existsSync(log) ? readFileSync(log, 'utf8') : '' };
}
// A program that starts a second one, which writes late.txt 3 s after it began; `after` is what the first one then does.
const starts = (after) => `import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
spawn(process.execPath, ['-e', "require('fs').writeFileSync('began.txt', 'x'); setTimeout(() => require('fs').writeFileSync('late.txt', 'x'), 3000)"], { stdio: 'ignore', detached: true }).unref();
${after}
`;
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

for (const check of ['node suite.mjs', 'npm test']) {
  test(`on Windows a check over its limit ends with everything it started: ${check}`, async () => {
    const { result, project, calls } = windowsCheck({ 'suite.mjs': starts('setTimeout(() => {}, 20_000);') }, check);
    assert.equal(result.timedOut, true);
    assert.match(result.text, /timed out after 2 s, so the run is not proven done/);
    assert.equal(existsSync(join(project, 'began.txt')), true, 'the second program was running');
    await pause(4_000);
    assert.equal(existsSync(join(project, 'late.txt')), false, 'the second program went on after the limit');
    if (REAL_WINDOWS) return;
    assert.match(calls, /^taskkill \/pid \d+ \/t \/f$/mu);
    if (check === 'npm test') assert.match(calls, /^cmd\.exe \/d \/s \/c npm test$/mu);
  });
}

test('on Windows a check that ends in time keeps its own answer, and nothing is killed', async () => {
  const passed = windowsCheck({ 'suite.mjs': starts('setTimeout(() => {}, 500);') }, 'node suite.mjs', 10_000);
  assert.deepEqual(passed.result, { ok: true });
  assert.doesNotMatch(passed.calls, /taskkill/u);
  await pause(4_000);
  assert.equal(existsSync(join(passed.project, 'late.txt')), true, 'what it left running goes on: there is no group to end');
  for (const check of ['node suite.mjs', 'npm test']) {
    const failed = windowsCheck({ 'suite.mjs': 'process.exit(3);\n' }, check, 10_000);
    assert.deepEqual(failed.result, { ok: false, text: `\`${check}\` exited 3` });
    assert.doesNotMatch(failed.calls, /taskkill/u);
  }
});

test('the end of a tree on Windows: the program first, then every process that carries its mark, until none is left', async () => {
  const { endTree, markedEnv } = await import('../plugin/hooks/lib/windows-tree.mjs');
  const env = markedEnv();
  assert.notEqual(env.LITGRAVITY_TREE, markedEnv().LITGRAVITY_TREE, 'each program has a mark of its own');
  const calls = (shell, lists) => {
    const seen = [];
    endTree(10, env, { shell, run: (file, args) => { seen.push([file, ...args].join(' ')); return file === 'taskkill' ? {} : { stdout: lists.shift() }; } });
    return seen.map((line) => (line.startsWith('taskkill') ? line : `list ${line.split(' ').at(-1)}`));
  };
  const list = `list LITGRAVITY_TREE=${env.LITGRAVITY_TREE}`;
  assert.deepEqual(calls('sh.exe', ['21\r\n22\r\n', '23\n', '']), ['taskkill /pid 10 /t /f', list, 'taskkill /pid 21 /pid 22 /t /f', list, 'taskkill /pid 23 /t /f', list]);
  assert.deepEqual(calls('sh.exe', ['']), ['taskkill /pid 10 /t /f', list]);
  assert.deepEqual(calls('sh.exe', [undefined]), ['taskkill /pid 10 /t /f', list], 'a list that failed names nothing');
  assert.equal(calls('sh.exe', Array(20).fill('21\n')).length, 7, 'a process that cannot be ended does not hold the answer');
  assert.deepEqual(calls(null, []), ['taskkill /pid 10 /t /f'], 'without Git for Windows');
});

// Git's sh hands over to bash and npm in a way that leaves their children without a parent, which only Windows shows.
const onlyWindows = REAL_WINDOWS ? false : 'needs Windows and Git for Windows';
const LATE = "import { writeFileSync } from 'node:fs';\nwriteFileSync('began.txt', 'x');\nsetTimeout(() => writeFileSync('late.txt', 'x'), 5_000);\n";

for (const command of ['touch a.txt && npm test', 'npm test & npm test & wait', 'touch a.txt && bash x.sh', 'touch a.txt && node late.mjs']) {
  test(`on Windows an approved step over its limit ends with everything it started: ${command}`, { skip: onlyWindows }, async () => {
    const { env: own, home } = sandbox();
    const env = { ...process.env, ...own, USERPROFILE: home };
    const dir = join(home, 'my project');
    const ws = { dir, transcript: join(home, 'transcript.jsonl') };
    mkdirSync(join(dir, 'plans'), { recursive: true });
    mkdirSync(join(dir, '.litgravity', 'ledger'), { recursive: true });
    writeFileSync(join(dir, 'plans', 'p.md'), '> Status: approved\n\n- [ ] 1. one\n  BLOCKED: waiting\n');
    writeFileSync(join(dir, 'late.mjs'), LATE);
    writeFileSync(join(dir, 'x.sh'), 'npm test\necho done\n');
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node late.mjs' } }));
    turn(ws, env, 'lit start plans/p.md', 0);
    writeFileSync(join(dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), `${JSON.stringify({ ts: String(Date.now()), kind: 'park', command, cwd: dir })}\n`, { flag: 'a' });
    runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
    const said = injected(turn(ws, { ...env, LITGRAVITY_REPLAY_BUDGET_MS: '2500' }, 'lit approve x', 30));
    assert.match(said, /timed out and stays parked/u);
    assert.equal(existsSync(join(dir, 'began.txt')), true, 'the step was running');
    await pause(6_000);
    assert.equal(existsSync(join(dir, 'late.txt')), false, 'what the step started went on after the limit');
  });
}

test("on Windows a check that goes through Git's bash ends with everything it started", { skip: onlyWindows }, async () => {
  const { approvedShell } = await import('../plugin/hooks/lib/windows-tree.mjs');
  const suite = `import { spawnSync } from 'node:child_process';\nspawnSync(${JSON.stringify(approvedShell())}, ['-c', "bash -c 'node late.mjs & wait' & wait"], { stdio: 'ignore' });\n`;
  const { result, project } = windowsCheck({ 'suite.mjs': suite, 'late.mjs': LATE }, 'node suite.mjs', 2_500);
  assert.equal(result.timedOut, true);
  assert.equal(existsSync(join(project, 'began.txt')), true);
  await pause(6_000);
  assert.equal(existsSync(join(project, 'late.txt')), false, 'what the check started went on after the limit');
});
