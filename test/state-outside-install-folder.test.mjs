import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, sandbox, walk, runHook, userStep, modelStep, collect } from './helpers.mjs';
import { install } from '../lib/install.mjs';
import { uninstall } from '../lib/uninstall.mjs';
import { destState } from '../lib/bundle.mjs';
import { insideInstallFolder, appendLedger } from '../plugin/hooks/lib/common.mjs';
import { writeGoalRecord } from '../plugin/hooks/lib/goal.mjs';
import { noticeOnce } from '../plugin/hooks/lib/shown.mjs';

// A session whose workspace is the plugin's own install folder must leave no `.litgravity` state there: the installer reads
// the extra folder as a hand edit and stops the next update. The same session in an ordinary project still keeps its state.
const LEDGER_APPEND = join(PLUGIN, 'skills', 'start-work', 'scripts', 'ledger-append.mjs');

const copyOfPlugin = (dest) => {
  cpSync(PLUGIN, dest, { recursive: true });
  return dest;
};

const userCopy = (home) => copyOfPlugin(join(home, '.gemini', 'config', 'plugins', 'litgravity'));
const projectCopy = () => copyOfPlugin(join(mkdtempSync(join(tmpdir(), 'lg-proj-')), '.agents', 'plugins', 'litgravity'));

// One lit-plan conversation: session start, a first turn, a tool call, and a turn end.
function converse(workspaceDir, env, { plugin = PLUGIN } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), 'lg-transcript-'));
  const transcriptPath = join(scratch, 'transcript_full.jsonl');
  writeFileSync(transcriptPath, `${userStep(1, 'lit plan write the notes')}\n${modelStep(2, 'Plan drafted.')}\n`);
  const payload = { conversationId: 'conv-install-0001', workspacePaths: [workspaceDir], transcriptPath, modelName: 'gemini-3.8-flash-medium' };
  runHook('session-start', payload, env, { plugin });
  runHook('pre-invocation', { ...payload, invocationNum: 0, initialNumSteps: 1 }, env, { plugin });
  runHook('post-tool-use', { ...payload, toolCall: { name: 'run_command', args: { CommandLine: 'ls' } } }, env, { plugin });
  runHook('post-invocation', { ...payload, invocationNum: 0 }, env, { plugin });
  runHook('stop', { ...payload, terminationReason: 'NO_TOOL_CALL' }, env, { plugin });
}

const added = (dir, before) => walk(dir).filter((entry) => !before.includes(entry));

const withHome =(home, fn) => {
  const before = process.env.HOME;
  process.env.HOME = home;
  try { return fn(); } finally { process.env.HOME = before; }
};

test('insideInstallFolder names the user copy, a project copy, the running plugin and what lies inside them', () => {
  const { home, env } = sandbox();
  const user = join(home, '.gemini', 'config', 'plugins', 'litgravity');
  const project = join(mkdtempSync(join(tmpdir(), 'lg-proj-')), '.agents', 'plugins', 'litgravity');
  for (const dir of [user, join(user, 'hooks'), project, join(project, 'skills', 'x'), PLUGIN, join(PLUGIN, 'hooks')]) {
    assert.equal(insideInstallFolder(dir, env), true, dir);
  }
  const ordinary = mkdtempSync(join(tmpdir(), 'lg-ordinary-'));
  for (const dir of [ordinary, join(home, '.gemini', 'config', 'plugins'), join(home, '.gemini', 'config', 'plugins', 'litgravity-other'), join(project, '..', 'litgravity-x'), join(project, '..'), home, '']) {
    assert.equal(insideInstallFolder(dir, env), false, dir || '(empty)');
  }
});

test('insideInstallFolder follows a link to the install folder', () => {
  const { home, env } = sandbox();
  const user = userCopy(home);
  const link = join(mkdtempSync(join(tmpdir(), 'lg-link-')), 'ws');
  symlinkSync(user, link);
  assert.equal(insideInstallFolder(link, env), true);
});

test('control: the same conversation in an ordinary project keeps its state', () => {
  const { env } = sandbox();
  const project = mkdtempSync(join(tmpdir(), 'lg-ordinary-'));
  converse(project, env);
  assert.ok(existsSync(join(project, '.litgravity')), 'the conversation should have written .litgravity in a normal project');
});

for (const [name, make] of [['user-scope copy', (home) => userCopy(home)], ['project-scope copy', () => projectCopy()]]) {
  test(`hooks add no file when the workspace is the ${name}`, () => {
    const { home, env } = sandbox();
    const install = make(home);
    const nested = join(install, 'skills');
    const before = walk(install);
    converse(install, env);
    converse(nested, env);
    assert.deepEqual(added(install, before), []);
  });
}

test('hooks add no file when the workspace is the running plugin root', () => {
  const { env } = sandbox();
  const running = copyOfPlugin(join(mkdtempSync(join(tmpdir(), 'lg-running-')), 'plugin'));
  const before = walk(running);
  converse(running, env, { plugin: running });
  assert.deepEqual(added(running, before), []);
});

test('the state writers refuse the install folder and still write elsewhere', () => {
  const { home } = sandbox();
  const install = userCopy(home);
  const before = walk(install);
  const ordinary = mkdtempSync(join(tmpdir(), 'lg-ordinary-'));
  withHome(home, () => {
    const inside = { conversationId: 'conv-install-0002', workspacePaths: [install] };
    appendLedger(inside, { kind: 'note', text: 'x' });
    noticeOnce(inside, 'update', 'a notice');
    assert.equal(writeGoalRecord(install, 'consent', { condition: 'x' }), false);
    assert.deepEqual(added(install, before), []);

    const outside = { conversationId: 'conv-install-0002', workspacePaths: [ordinary] };
    appendLedger(outside, { kind: 'note', text: 'x' });
    assert.equal(writeGoalRecord(ordinary, 'consent', { condition: 'x' }), true);
  });
  assert.ok(existsSync(join(ordinary, '.litgravity', 'ledger', 'conv-install-0002.jsonl')));
  assert.ok(existsSync(join(ordinary, '.litgravity', 'goal', 'consent.json')));
});

const run = (fn, env, flags, cwd) => {
  const out = collect();
  return fn({ env, flags, interactive: false, cwd, print: out.print }).then((code) => ({ code, text: out.text() }));
};

const leaveRunState = (dest) => {
  mkdirSync(join(dest, '.litgravity', 'ledger'), { recursive: true });
  mkdirSync(join(dest, '.litgravity', 'handoff'), { recursive: true });
  writeFileSync(join(dest, '.litgravity', 'ledger', 'conv-1.jsonl'), '{"kind":"note"}\n');
  writeFileSync(join(dest, '.litgravity', 'handoff', 'auto.md'), 'note\n');
};

test('a copy holding only LitGravity run state is still owned, and install and uninstall go through', async () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'lg-proj-'));
  const dest = join(cwd, '.agents', 'plugins', 'litgravity');
  assert.equal((await run(install, env, { yes: true, scope: 'project' }, cwd)).code, 0);
  leaveRunState(dest);
  assert.equal(destState(dest).state, 'owned');
  const again = await run(install, env, { yes: true, scope: 'project' }, cwd);
  assert.equal(again.code, 0, again.text);
  assert.ok(!existsSync(join(dest, '.litgravity')), 'the reinstall replaced the copy whole');

  leaveRunState(dest);
  assert.equal((await run(uninstall, env, { yes: true, scope: 'project' }, cwd)).code, 0);
  assert.ok(!existsSync(dest));
});

test('anything else beside or inside the run state still marks the copy as touched', async () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'lg-proj-'));
  const dest = join(cwd, '.agents', 'plugins', 'litgravity');
  assert.equal((await run(install, env, { yes: true, scope: 'project' }, cwd)).code, 0);

  writeFileSync(join(dest, 'notes.txt'), 'mine\n');
  leaveRunState(dest);
  assert.equal(destState(dest).state, 'modified');
  const stopped = await run(install, env, { yes: true, scope: 'project' }, cwd);
  assert.equal(stopped.code, 1);
  assert.ok(existsSync(join(dest, 'notes.txt')));
  rmSync(join(dest, 'notes.txt'));
  rmSync(join(dest, '.litgravity'), { recursive: true });

  const outside = mkdtempSync(join(tmpdir(), 'lg-outside-'));
  mkdirSync(join(dest, '.litgravity'));
  symlinkSync(outside, join(dest, '.litgravity', 'link'));
  assert.equal(destState(dest).state, 'symlinked');
  rmSync(join(dest, '.litgravity'), { recursive: true });

  writeFileSync(join(dest, '.litgravity'), 'a file\n');
  assert.equal(destState(dest).state, 'modified');
});

test('a folder holding only run state and no owner file reads absent, and install replaces it', async () => {
  const { env } = sandbox();
  const cwd = mkdtempSync(join(tmpdir(), 'lg-proj-'));
  const dest = join(cwd, '.agents', 'plugins', 'litgravity');
  leaveRunState(dest);
  assert.equal(destState(dest).state, 'absent', 'residue and nothing else');

  const done = await run(install, env, { yes: true, scope: 'project' }, cwd);
  assert.equal(done.code, 0, done.text);
  assert.equal(destState(dest).state, 'owned');
  assert.ok(!existsSync(join(dest, '.litgravity')), 'the residue went with the replaced folder');
});

const SKILLS = join(PLUGIN, 'skills');
const WORKING_FOLDER_SCRIPTS = [
  ['lit-team init', process.execPath, [join(SKILLS, 'lit-team', 'scripts', 'team.mjs'), 'init', '--name', 'probe']],
  ['wikify config', process.execPath, [join(SKILLS, 'wikify', 'scripts', 'wikify-knowledge.mjs'), 'config', '--capture', 'on']],
  ['autoresearch scaffold', 'python3', [join(SKILLS, 'autoresearch', 'scripts', 'init_research.py'), '--goal', 'probe goal', '--metric', 'm', '--direction', 'minimize', '--yes']],
  ['autoconference scaffold', 'python3', [join(SKILLS, 'autoconference', 'scripts', 'init_conference.py'), '--goal', 'probe goal', '--mode', 'qualitative', '--criteria', 'one named gap', '--researchers', '1', '--slug', 'probe']],
];

for (const [name, command, args] of WORKING_FOLDER_SCRIPTS) {
  test(`${name} keeps its state out of the install folder and still writes in a project`, () => {
    const { home, env } = sandbox();
    const install = userCopy(home);
    const before = walk(install);
    const inside = spawnSync(command, args, { cwd: install, env, encoding: 'utf8' });
    assert.notEqual(inside.status, 0, `${inside.stdout}${inside.stderr}`);
    assert.match(inside.stderr, /install folder/);
    assert.deepEqual(added(install, before), []);

    const project = mkdtempSync(join(tmpdir(), 'lg-ordinary-'));
    const outside = spawnSync(command, args, { cwd: project, env, encoding: 'utf8' });
    assert.equal(outside.status, 0, `${outside.stdout}${outside.stderr}`);
    assert.ok(existsSync(join(project, '.litgravity')), 'a normal project keeps its state');
  });
}

test('ledger-append refuses to write into the install folder', () => {
  const { home, env } = sandbox();
  const install = userCopy(home);
  const before = walk(install);
  const args = [LEDGER_APPEND, '--conversation', 'c1', '--kind', 'note', '--text', 'hi'];
  const named = spawnSync(process.execPath, [...args, '--workspace', install], { cwd: tmpdir(), env, encoding: 'utf8' });
  assert.equal(named.status, 2, named.stderr);
  assert.match(named.stderr, /install folder/);
  const fromInside = spawnSync(process.execPath, args, { cwd: install, env, encoding: 'utf8' });
  assert.equal(fromInside.status, 2, fromInside.stderr);
  assert.deepEqual(added(install, before), []);

  const ordinary = mkdtempSync(join(tmpdir(), 'lg-ordinary-'));
  mkdirSync(ordinary, { recursive: true });
  const ok = spawnSync(process.execPath, [...args, '--workspace', ordinary], { cwd: tmpdir(), env, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
});
