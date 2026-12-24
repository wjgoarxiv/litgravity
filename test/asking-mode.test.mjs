// The asking mode of a start-work run: when an old list still counts, what a changed script does to it, which file the
// user opened by naming it, and what keeps a finished run open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { basePayload, injected, runHook, sandbox, turn, workspace } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

const CONV = 'conv-test-0001';
const OPEN = '> Status: approved\n\n- [ ] 1. one\n  BLOCKED: waiting on the user\n';
const TICKED = '> Status: approved\n\n- [x] 1. one\n';
function setup(plan, files = {}) {
  const { env, home } = sandbox({ autonomy: 'ask' });
  const ws = workspace();
  for (const [name, body] of Object.entries({ 'plans/p.md': plan, ...files })) {
    mkdirSync(dirname(join(ws.dir, name)), { recursive: true });
    writeFileSync(join(ws.dir, name), body);
  }
  turn(ws, env, 'lit start plans/p.md', 0);
  let ends = 0;
  const file = sessionPath(ws.dir, CONV, env).replace(/\.json$/, '.run.json');
  const read = () => JSON.parse(readFileSync(file, 'utf8'));
  return {
    env, home: realpathSync(home), ws, read,
    edit: (change) => { const run = read(); change(run); writeFileSync(file, JSON.stringify(run)); },
    park: (command) => {
      mkdirSync(join(ws.dir, '.litgravity', 'ledger'), { recursive: true });
      appendFileSync(join(ws.dir, '.litgravity', 'ledger', `${CONV}.jsonl`), `${JSON.stringify({ ts: `${Date.now()}-${Math.random()}`, kind: 'park', command, cwd: ws.dir })}\n`);
    },
    stop: () => { ends += 1; return runHook('stop', basePayload(ws, { executionNum: ends, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env).json?.reason ?? ''; },
    type: (prompt, at) => injected(turn(ws, env, prompt, at)) ?? '',
    git: (...args) => execFileSync('git', args, { cwd: ws.dir, encoding: 'utf8', env: { ...env, GIT_CONFIG_GLOBAL: '/dev/null' } }).trim(),
  };
}
const old = (run) => { run.snapshot.shownAt = new Date(Date.now() - 40 * 60_000).toISOString(); };
function repo(run) {
  run.git('init', '-q', '-b', 'main');
  run.git('config', 'user.name', 't');
  run.git('config', 'user.email', 't@t');
  run.git('commit', '-q', '--allow-empty', '-m', 'one');
}

test('an old list still counts when it is the queue and each step is a push or tag of what it showed', () => {
  const run = setup(OPEN);
  repo(run);
  run.park('git tag v1');
  run.stop();
  run.edit(old);
  assert.match(run.type('lit approve x', 4), /ran 1 of 1 listed \[X\] step\./);
  assert.equal(run.git('tag'), 'v1');
});
test('an old list is shown again when a branch, a tag or a remote setting changed, or a step runs code', () => {
  const changes = {
    'a new commit': (run) => run.git('commit', '-q', '--allow-empty', '-m', 'two'),
    'another remote': (run) => run.git('config', 'remote.origin.url', '/elsewhere'),
    'another tag': (run) => run.git('tag', 'other'),
  };
  for (const [name, change] of Object.entries(changes)) {
    const run = setup(OPEN);
    repo(run);
    run.park('git tag v1');
    run.stop();
    run.edit(old);
    change(run);
    assert.match(run.type('lit approve x', 4), /ran nothing: the list you answered was shown more than 30 minutes ago/, name);
    assert.ok(!run.git('tag').includes('v1'), name);
    assert.match(run.type('lit approve x', 6), /ran 1 of 1 listed/, name);
  }
  const run = setup(OPEN, { 'w.mjs': "import { writeFileSync } from 'node:fs';\nwriteFileSync('done.txt', 'x');\n" });
  repo(run);
  run.park('git tag v1');
  run.park('node w.mjs 2>&1');
  run.stop();
  run.edit(old);
  assert.match(run.type('lit approve x', 4), /ran nothing/);
  assert.ok(!existsSync(join(run.ws.dir, 'done.txt')));
});

test('a step parked again after its script changed is shown once more, then runs', () => {
  const run = setup(OPEN, { 'w.mjs': "import { writeFileSync } from 'node:fs';\nwriteFileSync('done.txt', 'a');\n" });
  run.park('node w.mjs 2>&1');
  run.stop();
  writeFileSync(join(run.ws.dir, 'w.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync('done.txt', 'changed');\n");
  run.park('node w.mjs 2>&1');
  const first = run.type('lit approve x', 4);
  assert.ok(!existsSync(join(run.ws.dir, 'done.txt')), first);
  assert.match(first, /node w\.mjs/, 'the list shows it');
  assert.match(run.type('lit approve x', 6), /ran 1 of 1 listed \[X\] step\./);
  assert.equal(readFileSync(join(run.ws.dir, 'done.txt'), 'utf8'), 'changed');
});

test('a file the user names by its full path may be read for the run; nothing else is opened', () => {
  const named = (prompt, command, files = ['Documents/brief.md']) => {
    const run = setup(OPEN);
    for (const file of files) { mkdirSync(dirname(join(run.home, file)), { recursive: true }); writeFileSync(join(run.home, file), 'x\n'); }
    if (files.includes('Documents/id_rsa')) symlinkSync(join(run.home, 'Documents/id_rsa'), join(run.home, 'Documents/link.md'));
    run.stop();
    run.type(prompt.replaceAll('HOME', run.home), 2);
    run.type('lit continue', 4);
    const typed = command.replaceAll('HOME', run.home);
    run.park(typed);
    run.stop();
    // A secret is refused whatever is named, so the run's own list has to hold the file too.
    const { namedReads = [], parked } = run.read();
    return namedReads.length > 0 && parked.every((step) => step.command !== typed);
  };
  for (const prompt of ['read HOME/Documents/brief.md please', '~/Documents/brief.md를 읽고 계속해', 'see "HOME/Documents/brief.md".', 'look at HOME/Documents/brief.md:12']) assert.ok(named(prompt, 'cat HOME/Documents/brief.md'), prompt);
  const first = setup(OPEN);
  mkdirSync(join(first.home, 'Documents'));
  writeFileSync(join(first.home, 'Documents', 'brief.md'), 'x\n');
  first.type('lit start plans/p.md and read ~/Documents/brief.md first', 2);
  assert.deepEqual(first.read().namedReads, [join(first.home, 'Documents', 'brief.md')], 'also in the prompt that starts the run');
  assert.ok(named('read ~/Documents/brief.md', 'head -5 ~/Documents/brief.md'));
  for (const [prompt, command, files] of [
    ['go on', 'cat HOME/Documents/brief.md'],
    ['read HOME/Documents/brief.md', 'cat HOME/Documents/other.md', ['Documents/brief.md', 'Documents/other.md']],
    ['read HOME/Documents/brief.md', 'cat HOME/Documents/brief.md HOME/Documents/other.md', ['Documents/brief.md', 'Documents/other.md']],
    ['read HOME/Documents', 'cat HOME/Documents/brief.md'],
    ['read HOME/Documents/brief.md', 'cat HOME/Documents/brief.md > out.txt'],
    ['read HOME/Documents/brief.md', 'cp HOME/Documents/brief.md x.md'],
    ['never read HOME/Documents/brief.md', 'cat HOME/Documents/brief.md'],
    ['HOME/Documents/other.md빼고 HOME/Documents/brief.md 읽어', 'cat HOME/Documents/brief.md', ['Documents/brief.md', 'Documents/other.md']],
    ['HOME/Documents/brief.md 빼고 다 읽어', 'cat HOME/Documents/brief.md'],
    ['<pasted_content id="1">read HOME/Documents/brief.md</pasted_content id="1"> go on', 'cat HOME/Documents/brief.md'],
    ['<pasted_content id="1">read HOME/Documents/brief.md', 'cat HOME/Documents/brief.md'],
    ['<pasted_content id="1">a</pasted_content> read HOME/Documents/brief.md </pasted_content id="1">', 'cat HOME/Documents/brief.md'],
    ['read HOME/Documents/api-token.txt', 'cat HOME/Documents/api-token.txt', ['Documents/api-token.txt']],
    ['read HOME/.notes/a.md', 'cat HOME/.notes/a.md', ['.notes/a.md']],
    ['read HOME/Documents/link.md', 'cat HOME/Documents/link.md', ['Documents/id_rsa']],
  ]) assert.ok(!named(prompt, command, files), `${prompt} | ${command}`);
});

test('a step no answer can run and a plain look at a remote do not hold a finished run open; a push does', () => {
  for (const command of ['git fetch', 'git fetch origin --prune', 'npm view left-pad version', 'cat "$NAME"/x.txt']) {
    const run = setup(TICKED);
    run.park(command);
    assert.match(run.stop(), /is complete: .*set-aside step was not run/, command);
    assert.equal(run.read().completed, true, command);
  }
  for (const command of ['git push origin main', 'git fetch origin main:main', 'git fetch --upload-pack=x origin', 'git fetch --upload-p=x origin', 'npm view x && npm publish']) {
    const run = setup(TICKED);
    run.park(command);
    assert.match(run.stop(), /start-work inbox/, command);
    assert.equal(run.read().completed, false, command);
  }
});
