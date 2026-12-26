// The restore point of a zero-touch run: what it saves of a large workspace, and what a restore may touch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLUGIN } from './helpers.mjs';
import { autonomyLine } from '../plugin/hooks/lib/autopilot.mjs';
import { RULE } from '../plugin/hooks/lib/denylist.mjs';
import { restoreSnapshot, takeSnapshot } from '../plugin/hooks/lib/run-snapshot.mjs';
import { stepContext } from '../plugin/hooks/lib/steps.mjs';
import { armRun, refusedRule } from '../plugin/hooks/lib/zero-touch.mjs';

const LIMITS = { fileBytes: 5 * 1024 * 1024, totalBytes: 500 * 1024 * 1024, files: 50_000, keep: 5, timeoutMs: 20_000 };
const skip = spawnSync('git', ['--version']).status !== 0;

// One case: a throwaway workspace with a plan, a doc and a source file.
const point = (name, body) => test(name, { skip }, () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-point-')));
  try {
    for (const dir of ['plans', 'src', 'docs']) mkdirSync(join(root, dir));
    writeFileSync(join(root, 'plans', 'p.md'), '- [ ] 1. First\n');
    writeFileSync(join(root, 'docs', 'a.md'), '# A\n');
    writeFileSync(join(root, 'src', 'app.py'), 'x = 1\n');
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
const pile = (root, name, count) => {
  mkdirSync(join(root, name), { recursive: true });
  for (let at = 0; at < count; at += 1) writeFileSync(join(root, name, `${at}.txt`), 'x\n');
};
const storeOf = (root) => join(root, '.litgravity', 'snapshots.git');
const saved = (root, ref) => execFileSync('git', ['--git-dir', storeOf(root), 'ls-tree', '-r', '--name-only', ref], { encoding: 'utf8' }).trim().split('\n');
const textIn = (root, ...parts) => readFileSync(join(root, ...parts), 'utf8');

point('a workspace over the limits leaves its largest folders out and still gets a restore point', (root) => {
  pile(root, 'plans/old/raw', 40);
  pile(root, 'plans/small', 3);
  const taken = takeSnapshot(root, 'big', { ...LIMITS, files: 30 });
  assert.equal(taken.ok, true, taken.reason);
  assert.deepEqual(taken.leftOut, ['plans/old/raw']);
  assert.equal(taken.ref, 'refs/partial/big');
  const files = saved(root, taken.ref);
  for (const name of ['plans/p.md', 'plans/small/0.txt', 'src/app.py']) assert.ok(files.includes(name), name);
  assert.ok(!files.some((name) => name.startsWith('plans/old/')));
  writeFileSync(join(root, 'later.txt'), 'new\n');
  const done = restoreSnapshot(root, 'big', { exact: true });
  assert.deepEqual(done.removed, ['later.txt'], 'a left-out folder is not taken for files the run made');
  assert.deepEqual(done.leftOut, ['plans/old/raw']);
  assert.equal(readdirSync(join(root, 'plans', 'old', 'raw')).length, 40);
});

point('restore points taken while the clock ran ahead do not take the place of those taken after it was put right', (root) => {
  const refs = (kind) => execFileSync('git', ['--git-dir', storeOf(root), 'for-each-ref', '--format=%(refname:lstrip=2)'], { encoding: 'utf8' }).split('\n').filter((id) => id.startsWith(kind));
  const take = (kind, from, to) => { for (let at = from; at <= to; at += 1) assert.equal(takeSnapshot(root, `${kind}${at}`, LIMITS).ok, true); };
  const now = Date.now;
  try {
    Date.now = () => now() + 86_400_000;
    take('ahead', 1, 5);
  } finally {
    Date.now = now;
  }
  take('right', 1, 2);
  assert.deepEqual(refs('ahead'), ['ahead1', 'ahead2', 'ahead3', 'ahead4', 'ahead5']);
  assert.deepEqual(refs('right'), ['right1', 'right2']);
  assert.equal(restoreSnapshot(root, 'right1').ok, true);
  take('right', 3, 6);
  assert.deepEqual(refs('right'), ['right2', 'right3', 'right4', 'right5', 'right6']);
});

point('a file over the size limit does not count, and its folder is named only when that made the workspace fit', (root) => {
  mkdirSync(join(root, 'results'));
  for (const name of ['a', 'b']) writeFileSync(join(root, 'results', `${name}.bin`), Buffer.alloc(4096));
  const limits = { ...LIMITS, fileBytes: 2048, totalBytes: 4096 };
  const taken = takeSnapshot(root, 'large', limits);
  assert.equal(taken.ok, true, taken.reason);
  assert.deepEqual([taken.leftOut, taken.largeIn], [[], ['results']]);
  assert.ok(!saved(root, taken.ref).includes('results/a.bin'));
  assert.deepEqual(takeSnapshot(root, 'roomy', { ...limits, totalBytes: 100_000 }).largeIn, []);
});

point('thousands of folders to leave out are named by the folders that hold them', (root) => {
  for (let at = 0; at < 1200; at += 1) pile(root, `plans/runs/g${at % 3}/r${at}`, 1);
  const { ok, reason, leftOut } = takeSnapshot(root, 'many', { ...LIMITS, files: 20 });
  assert.equal(ok, true, reason);
  assert.ok(leftOut.length > 0 && leftOut.length <= 1000, `${leftOut.length} folders`);
  assert.ok(leftOut.every((dir) => dir.startsWith('plans/runs')));
});

for (const form of ['NFC', 'NFD']) {
  point(`Korean folder names survive --exact, spelled ${form}`, (root) => {
    pile(root, '실험 자료'.normalize(form), 40);
    pile(root, '보고서'.normalize(form), 2);
    const taken = takeSnapshot(root, 'ko', { ...LIMITS, files: 30 });
    assert.deepEqual(taken.leftOut.map((dir) => dir.normalize('NFC')), ['실험 자료']);
    assert.deepEqual(restoreSnapshot(root, 'ko', { exact: true }).removed, []);
    assert.equal(readdirSync(join(root, '실험 자료'.normalize(form))).length, 40);
    assert.equal(readdirSync(join(root, '보고서'.normalize(form))).length, 2);
  });
}

point('--exact leaves files older than the restore point alone and names them', (root) => {
  pile(root, 'plans/old', 40);
  writeFileSync(join(root, ' lead.txt'), 'x\n');
  writeFileSync(join(root, 'docs', 'big.bin'), Buffer.alloc(4096));
  assert.equal(takeSnapshot(root, 'older', { ...LIMITS, files: 30, fileBytes: 2048 }).ok, true);
  renameSync(join(root, 'plans', 'old'), join(root, 'plans', 'renamed'));
  writeFileSync(join(root, 'docs', 'big.bin'), 'cut short\n');
  writeFileSync(join(root, 'later.txt'), 'new\n');
  const done = restoreSnapshot(root, 'older', { exact: true });
  assert.deepEqual(done.removed, ['later.txt']);
  assert.equal(done.keptOlder.length, 41);
  assert.equal(readdirSync(join(root, 'plans', 'renamed')).length, 40);
  assert.ok(existsSync(join(root, ' lead.txt')), 'a name that starts with a space is known as saved');
});

point('--exact keeps a large file that was saved again small, and a folder renamed only in case', (root) => {
  writeFileSync(join(root, 'docs', 'big.csv'), Buffer.alloc(4096));
  pile(root, 'Notes', 1);
  assert.equal(takeSnapshot(root, 'case', { ...LIMITS, fileBytes: 2048 }).ok, true);
  writeFileSync(join(root, 'docs', 'tmp'), 'trimmed\n');
  renameSync(join(root, 'docs', 'tmp'), join(root, 'docs', 'big.csv'));
  renameSync(join(root, 'Notes'), join(root, 'notes'));
  const done = restoreSnapshot(root, 'case', { exact: true });
  assert.deepEqual(done.removed, []);
  assert.ok(done.keptOlder.includes('docs/big.csv'));
  assert.equal(textIn(root, 'docs', 'big.csv'), 'trimmed\n');
  assert.equal(textIn(root, 'Notes', '0.txt'), 'x\n');
});

point('--exact never takes the .git file of a git worktree away', (root) => {
  const real = join(root, 'elsewhere.git');
  execFileSync('git', ['init', '-q', '--separate-git-dir', real, root]);
  assert.equal(takeSnapshot(root, 'tree').ok, true);
  assert.deepEqual(restoreSnapshot(root, 'tree', { exact: true }).removed, []);
  assert.ok(lstatSync(join(root, '.git')).isFile());
});

point('the same bytes come back, whatever .gitattributes says', (root) => {
  writeFileSync(join(root, '.gitattributes'), '* text=auto\n*.txt text eol=lf ident\n');
  writeFileSync(join(root, 'crlf.txt'), 'a\r\n$Id$\r\n');
  assert.equal(takeSnapshot(root, 'bytes').ok, true);
  rmSync(join(root, 'crlf.txt'));
  restoreSnapshot(root, 'bytes');
  assert.equal(textIn(root, 'crlf.txt'), 'a\r\n$Id$\r\n');
});

// A commit as the version before raw bytes wrote it: no body, the project's own attributes applied.
const oldPoint = (root, id, change) => {
  const store = storeOf(root);
  const env = { ...process.env, GIT_INDEX_FILE: join(store, 'index-by-hand'), GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t.invalid' };
  const git = (...args) => execFileSync('git', ['--git-dir', store, '--work-tree', root, '-c', 'core.autocrlf=false', ...args], { cwd: root, encoding: 'utf8', env }).trim();
  change(git);
  git('update-ref', `refs/runs/${id}`, git('commit-tree', git('write-tree'), '-m', `litgravity snapshot ${id} at ${Date.now()}`));
};

point('a restore point an older version took goes back through the filters it came in by', (root) => {
  writeFileSync(join(root, '.gitattributes'), '*.txt text eol=crlf\n');
  writeFileSync(join(root, 'crlf.txt'), 'a\r\nb\r\n');
  assert.equal(takeSnapshot(root, 'now').ok, true);
  rmSync(join(storeOf(root), 'info', 'attributes'));
  oldPoint(root, 'before', (git) => git('add', '--force', '--', '.gitattributes', 'crlf.txt'));
  for (const id of ['before', 'now']) {
    rmSync(join(root, 'crlf.txt'));
    restoreSnapshot(root, id);
    assert.equal(textIn(root, 'crlf.txt'), 'a\r\nb\r\n', id);
  }
});

point('an older restore point that names a nested repository leaves what stands there now', (root) => {
  assert.equal(takeSnapshot(root, 'first').ok, true);
  oldPoint(root, 'nested', (git) => {
    const head = git('rev-parse', 'refs/runs/first');
    git('read-tree', head);
    for (const name of ['sub', 'a/inner']) git('update-index', '--add', '--cacheinfo', `160000,${head},${name}`);
  });
  writeFileSync(join(root, 'sub'), 'a file now\n');
  writeFileSync(join(root, 'a'), 'a file too\n');
  assert.equal(restoreSnapshot(root, 'nested').ok, true);
  assert.equal(textIn(root, 'sub'), 'a file now\n');
  assert.equal(textIn(root, 'a'), 'a file too\n');
});

point('a restore keeps what it writes over, in a folder it names', (root) => {
  pile(root, 'docs/deep', 1);
  writeFileSync(join(root, 'note.txt'), 'saved\n');
  assert.equal(takeSnapshot(root, 'over').ok, true);
  writeFileSync(join(root, 'src', 'app.py'), 'newer\n');
  rmSync(join(root, 'note.txt'));
  mkdirSync(join(root, 'note.txt'));
  writeFileSync(join(root, 'note.txt', 'mine.txt'), 'mine\n');
  rmSync(join(root, 'docs', 'deep'), { recursive: true });
  writeFileSync(join(root, 'docs', 'deep'), 'a file now\n');
  const done = restoreSnapshot(root, 'over');
  assert.deepEqual([...done.overwritten].sort(), ['docs/deep', 'note.txt', 'src/app.py']);
  assert.match(done.savedIn, /^\.litgravity\/restored-over\/over-\d+$/u);
  assert.equal(textIn(root, 'src', 'app.py'), 'x = 1\n');
  assert.equal(textIn(root, 'note.txt'), 'saved\n');
  assert.equal(textIn(root, 'docs', 'deep', '0.txt'), 'x\n');
  assert.equal(textIn(root, done.savedIn, 'src', 'app.py'), 'newer\n');
  assert.equal(textIn(root, done.savedIn, 'note.txt', 'mine.txt'), 'mine\n');
  assert.equal(textIn(root, done.savedIn, 'docs', 'deep'), 'a file now\n');
  const again = restoreSnapshot(root, 'over');
  assert.deepEqual([again.overwritten, again.savedIn], [[], null], 'nothing differed');
});

point('--exact moves the files it takes away into the same folder', (root) => {
  assert.equal(takeSnapshot(root, 'moved').ok, true);
  pile(root, 'made', 1);
  const done = restoreSnapshot(root, 'moved', { exact: true });
  assert.deepEqual(done.removed, ['made/0.txt']);
  assert.equal(existsSync(join(root, 'made')), false);
  assert.equal(textIn(root, done.savedIn, 'made', '0.txt'), 'x\n');
});

point('a restore writes only the files that changed', (root) => {
  chmodSync(join(root, 'docs', 'a.md'), 0o600);
  assert.equal(takeSnapshot(root, 'same').ok, true);
  const before = lstatSync(join(root, 'docs', 'a.md'));
  rmSync(join(root, 'src', 'app.py'));
  restoreSnapshot(root, 'same');
  const after = lstatSync(join(root, 'docs', 'a.md'));
  assert.deepEqual([after.mode, after.ino], [before.mode, before.ino]);
  assert.ok(existsSync(join(root, 'src', 'app.py')));
});

point('a repository inside the workspace is left alone, also one without a commit', (root) => {
  mkdirSync(join(root, 'inner'));
  execFileSync('git', ['init', '-q', join(root, 'inner')]);
  writeFileSync(join(root, 'inner', 'a.txt'), 'a\n');
  const taken = takeSnapshot(root, 'inner');
  assert.equal(taken.ok, true, taken.reason);
  writeFileSync(join(root, 'inner', 'a.txt'), 'newer\n');
  assert.deepEqual(restoreSnapshot(root, 'inner', { exact: true }).removed, []);
  assert.equal(textIn(root, 'inner', 'a.txt'), 'newer\n');
});

point('a folder with an empty or broken .git is an ordinary folder', (root) => {
  for (const name of ['copied', 'empty']) pile(root, name, 1);
  writeFileSync(join(root, 'copied', '.git'), 'gitdir: ../nowhere/x\n');
  mkdirSync(join(root, 'empty', '.git'));
  assert.equal(takeSnapshot(root, 'broken').ok, true);
  for (const name of ['copied', 'empty']) rmSync(join(root, name), { recursive: true });
  restoreSnapshot(root, 'broken');
  for (const name of ['copied', 'empty']) assert.equal(textIn(root, name, '0.txt'), 'x\n');
});

point('one id has one restore point, and the newest five of both kinds are kept', (root) => {
  pile(root, 'plans/old', 40);
  assert.equal(takeSnapshot(root, 'one').ref, 'refs/runs/one');
  writeFileSync(join(root, 'src', 'app.py'), 'second\n');
  assert.equal(takeSnapshot(root, 'one', { ...LIMITS, files: 30 }).ref, 'refs/partial/one');
  rmSync(join(root, 'src', 'app.py'));
  restoreSnapshot(root, 'one');
  assert.equal(textIn(root, 'src', 'app.py'), 'second\n');
  for (const id of ['r2', 'r3', 'r4', 'r5', 'r6']) assert.equal(takeSnapshot(root, id, id === 'r4' ? { ...LIMITS, files: 30 } : LIMITS).ok, true);
  const refs = execFileSync('git', ['--git-dir', storeOf(root), 'for-each-ref', '--format=%(refname)'], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(refs.sort(), ['refs/partial/r4', 'refs/runs/r2', 'refs/runs/r3', 'refs/runs/r5', 'refs/runs/r6']);
});

point('a file saved while the restore runs is not written over, and the error names it', (root) => {
  writeFileSync(join(root, 'n.txt'), 'old\n');
  assert.equal(takeSnapshot(root, 'race').ok, true);
  writeFileSync(join(root, 'n.txt'), 'changed\n');
  const bin = mkdtempSync(join(tmpdir(), 'litgravity-git-'));
  const path = process.env.PATH;
  try {
    const git = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    writeFileSync(join(bin, 'git'), `#!/bin/sh\ncase " $* " in *" checkout-index "*) echo mine > ${JSON.stringify(join(root, 'n.txt'))};; esac\nexec ${JSON.stringify(git)} "$@"\n`, { mode: 0o755 });
    process.env.PATH = `${bin}:${path}`;
    assert.throws(() => restoreSnapshot(root, 'race'), /n\.txt.*\.litgravity\/restored-over\/race-/su);
    assert.equal(textIn(root, 'n.txt'), 'mine\n');
  } finally {
    process.env.PATH = path;
    rmSync(bin, { recursive: true, force: true });
  }
});

point('a lock left by a stopped restore does not block the next one for good', (root) => {
  assert.equal(takeSnapshot(root, 'lock').ok, true);
  const lock = join(storeOf(root), 'index-restore-lock.lock');
  writeFileSync(lock, '');
  assert.throws(() => restoreSnapshot(root, 'lock'), /git failed/u);
  utimesSync(lock, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000));
  assert.equal(restoreSnapshot(root, 'lock').ok, true);
});

point('a project hook never runs for the private store, and a link is not followed for the moved files', (root) => {
  assert.equal(takeSnapshot(root, 'link').ok, true);
  const elsewhere = mkdtempSync(join(tmpdir(), 'litgravity-elsewhere-'));
  execFileSync('ln', ['-s', elsewhere, join(root, '.litgravity', 'restored-over')]);
  writeFileSync(join(root, 'src', 'app.py'), 'newer\n');
  assert.throws(() => restoreSnapshot(root, 'link'), /link/u);
  assert.deepEqual(readdirSync(elsewhere), []);
  assert.equal(textIn(root, 'src', 'app.py'), 'newer\n');
  rmSync(elsewhere, { recursive: true });
});

point('the restore script names the folder that holds what it moved, and what was never saved', (root) => {
  pile(root, 'plans/old', 40);
  assert.equal(takeSnapshot(root, 'cli', { ...LIMITS, files: 30 }).ok, true);
  writeFileSync(join(root, 'src', 'app.py'), 'newer\n');
  writeFileSync(join(root, 'later.txt'), 'new\n');
  const script = join(PLUGIN, 'hooks', 'lib', 'restore.mjs');
  const ran = spawnSync(process.execPath, [script, 'cli', '--exact', '--workspace', root], { encoding: 'utf8' });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /\.litgravity\/restored-over\/cli-\d+/u);
  for (const name of ['src/app.py', 'later.txt', 'plans/old']) assert.ok(ran.stdout.includes(name), `${name}: ${ran.stdout}`);
  const usage = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.match(usage.stderr, /deletes nothing/u);
});

// A run whose restore point leaves `plans/old` out, and `results/raw` for its large files only.
const partialRun = (root) => {
  pile(root, 'plans/old', 40);
  pile(root, 'plans/old/raw', 3);
  pile(root, 'plans/small', 3);
  mkdirSync(join(root, 'results', 'raw'), { recursive: true });
  const run = { plan: 'plans/p.md', startedAt: Date.now() + 5, parked: [], seen: [] };
  const payload = { conversationId: 'conv-point', workspacePaths: [root] };
  armRun(payload, run, { take: (dir, id) => ({ ...takeSnapshot(dir, id, { ...LIMITS, files: 30 }), largeIn: ['results/raw'] }), env: { ...process.env, XDG_DATA_HOME: join(root, 'none') } });
  assert.equal(run.restore?.ok, true, run.restore?.reason);
  assert.deepEqual(run.restore.leftOut, ['plans/old']);
  while (Date.now() <= run.startedAt) { /* a folder made from here on is the run's own */ }
  return { run, payload, rule: (command) => refusedRule(command, root, stepContext(root, root, { run }), null) };
};
point('the start note names the folders the restore point leaves out', (root) => {
  const { run, payload } = partialRun(root);
  assert.match(autonomyLine(payload, run), /leaves out `plans\/old`, files over 5 MB in `results\/raw`: a change or a delete in there cannot be undone/);
  run.restore = { ...run.restore, leftOut: Array.from({ length: 9 }, (_, at) => `d${at}`), largeIn: [] };
  assert.match(autonomyLine(payload, run), /`d4` and 4 more \(named in the run file\)/);
  run.restore.leftOut = [];
  assert.doesNotMatch(autonomyLine(payload, run), /leaves out/);
});
point('a run may not delete a left-out folder, one that holds it, or what was in it before', (root) => {
  const { rule } = partialRun(root);
  for (const command of ['rm -rf plans/old', 'rm -rf plans', 'rm -r plans/old/', 'rm -rf plans/old/raw', "find plans/old -name '*.txt' -delete", 'cd plans && rm -rf old', '(cd plans; rm -rf old)',
    'rm -rf plans/old/*', 'rm -rf plans/*', 'rm -rf pla*', 'find plans/old -type f -exec rm {} +', 'rm -rf plans/{old,x}', 'rm -rf -- plans/old', 'rm -rf results', "bash -c 'rm -rf plans/old'",
    ...(existsSync(join(root, 'Plans')) ? ['rm -rf Plans/Old'] : [])]) assert.equal(rule(command), RULE.uncovered, command);
  mkdirSync(join(root, 'plans', 'old', 'made'));
  for (const command of ['rm -rf docs', 'rm plans/old/0.txt', 'rm -rf plans/old/made', 'rm -rf plans/small* docs/*.md', 'ls plans/old']) assert.equal(rule(command), null, command);
});
point('a script the run wrote may not delete a left-out folder either', (root) => {
  const { rule } = partialRun(root);
  writeFileSync(join(root, 'a.sh'), 'rm -rf plans/old\n');
  writeFileSync(join(root, 'a.py'), "import subprocess\nsubprocess.run(['rm', '-rf', 'plans/old'])\n");
  assert.equal(rule('bash a.sh'), RULE.uncovered);
  assert.equal(rule('python3 a.py'), RULE.uncovered);
});
