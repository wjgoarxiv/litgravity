import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { insideInstallFolder } from './common.mjs';

// The zero-touch restore point: when a run starts, the workspace's files are recorded in a private bare git store,
// `.litgravity/snapshots.git`, as the commit `refs/runs/<run id>`, through a private index, so the project's own git
// (index, refs, hooks) is never touched. `add -A --force` takes ignored files too (plans, handoffs, evidence). Left
// out: `.git`, `.litgravity`, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB. In a workspace
// over 500 MB or 50,000 files the largest folders are left out until the rest fits; the commit message and the run
// record name them, and the ref is `refs/partial/<run id>`, so a version that knows no left-out folders finds no
// restore point instead of removing them. The newest five of both kinds are kept. A folder that is a git repository of
// its own is not saved, not counted and never touched.
//
// A restore deletes nothing: what it writes over, and what `--exact` takes away, is first moved to
// `.litgravity/restored-over/<run id>-<time>/` under the same name.

export const SNAPSHOT_STORE = join('.litgravity', 'snapshots.git');
const MOVED_TO = '.litgravity/restored-over';
// agy gives PreInvocation 30 s, and this runs inside it before the model starts, so it stops at 15 s.
export const SNAPSHOT_LIMITS = Object.freeze({ fileBytes: 5 * 1024 * 1024, totalBytes: 500 * 1024 * 1024, files: 50_000, keep: 5, timeoutMs: 15_000 });
const RESTORE_MS = 10 * SNAPSHOT_LIMITS.timeoutMs;
const TOO_SLOW = 'the snapshot took longer than its time limit';
// More left-out folders than this are named by the folders that hold them.
const MAX_NAMED = 1000;
const SKIPPED_DIRS = new Set(['.git', '.litgravity', 'node_modules']);
const SECRET_NAME = /^\.env|\.pem$|\.key$|^id_/u;
const EXCLUDES = [':(exclude,glob).litgravity/**', ':(exclude,glob)**/node_modules/**', ':(exclude,glob)**/.env*', ':(exclude,glob)**/*.pem', ':(exclude,glob)**/*.key', ':(exclude,glob)**/id_*'];
const RUN_ID = /^[A-Za-z0-9._-]{1,80}$/u;
// Wins over the project's own .gitattributes, so files are saved and written back byte for byte.
const RAW_BYTES = '* -text -filter -ident -working-tree-encoding\n';

export class SnapshotError extends Error {}

const statAt = (path) => lstatSync(path, { throwIfNoEntry: false });
const parentOf = (rel) => (rel.includes('/') ? posix.dirname(rel) : '');
const total = (files) => files.reduce((sum, { size }) => sum + size, 0);

// What git takes for a repository. A folder whose `.git` is empty or leads nowhere (a copied submodule) is not one.
function isRepository(folder) {
  let store = join(folder, '.git');
  const stat = statAt(store);
  if (!stat) return false;
  if (stat.isFile()) {
    const target = /^gitdir:\s*(.+?)\s*$/mu.exec(readFileSync(store, 'utf8'))?.[1];
    if (!target) return false;
    store = resolve(folder, target);
  }
  return existsSync(join(store, 'HEAD')) && (existsSync(join(store, 'objects')) || existsSync(join(store, 'commondir')));
}

// The workspace as a tree: per folder its files, its files over the size limit (never saved, so never counted), its
// subfolders, and the count and bytes of all it holds. Links are not followed and the folders in `skip` not entered.
function folderTree(root, { fileBytes, deadline = Number.POSITIVE_INFINITY, skip = new Set() }) {
  const repositories = [];
  const walk = (dir) => {
    if (Date.now() > deadline) throw new SnapshotError(TOO_SLOW);
    const folder = { rel: relative(root, dir).split(sep).join('/'), files: [], large: [], folders: [], count: 0, bytes: 0 };
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const rel = folder.rel ? `${folder.rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIPPED_DIRS.has(entry.name) || skip.has(rel)) continue;
        if (isRepository(path)) repositories.push(rel);
        else folder.folders.push(walk(path));
      } else if (entry.name !== '.git' && !SECRET_NAME.test(entry.name)) { // in a git worktree `.git` is a file
        const size = entry.isFile() ? lstatSync(path).size : 0;
        (size > fileBytes ? folder.large : folder.files).push({ rel, size });
      }
    }
    folder.count = folder.files.length + folder.folders.reduce((sum, { count }) => sum + count, 0);
    folder.bytes = total(folder.files) + folder.folders.reduce((sum, { bytes }) => sum + bytes, 0);
    return folder;
  };
  return { top: walk(root), repositories };
}
const allIn = (folder, kind) => [...folder[kind], ...folder.folders.flatMap((sub) => allIn(sub, kind))];
const heldBy = (rel, folders) => {
  for (let at = parentOf(rel); at; at = parentOf(at)) if (folders.has(at)) return true;
  return false;
};

// The folders to leave out so that the rest fits. A folder that fits what is left is kept whole. Of one that does not,
// its own files are kept first, then its subfolders from the smallest up; the first that does not fit is opened the
// same way, and the larger ones after it are left out whole.
function tooMuch(top, limits) {
  const room = { count: limits.files, bytes: limits.totalBytes };
  const keep = ({ count, bytes }) => {
    if (count > room.count || bytes > room.bytes) return false;
    room.count -= count;
    room.bytes -= bytes;
    return true;
  };
  const weight = ({ count, bytes }) => Math.max(count / limits.files, bytes / limits.totalBytes);
  const out = [];
  const open = (folder) => {
    if (!keep({ count: folder.files.length, bytes: total(folder.files) })) { out.push(folder.rel); return; }
    let opened = false;
    for (const sub of [...folder.folders].sort((a, b) => weight(a) - weight(b))) {
      if (keep(sub)) continue;
      if (opened) out.push(sub.rel);
      else open(sub);
      opened = true;
    }
  };
  if (!keep(top)) open(top);
  return out;
}

function namedShort(folders) {
  let list = folders;
  while (list.length > MAX_NAMED) {
    const up = new Set(list.map((rel) => parentOf(rel) || rel));
    if ([...up].every((rel) => !rel.includes('/')) && up.size === list.length) throw new SnapshotError(`more than ${MAX_NAMED} folders would have to be left out`);
    list = [...up].filter((rel) => !heldBy(rel, up));
  }
  return list.sort();
}

// `init` takes the store as its argument; every other call names the store and the workspace as work tree. Names go in
// on stdin, since thousands do not fit a command line; only the line end is cut off the answer, as a name may end in a space.
const gitRunner = (root, store, index, deadline) => (args, input) => {
  const left = deadline - Date.now();
  if (left <= 0) throw new SnapshotError(TOO_SLOW);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const scope = args[0] === 'init' ? [] : ['--git-dir', store, '--work-tree', root];
  return execFileSync('git', [...scope, '-c', 'core.autocrlf=false', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: root, encoding: 'utf8', input, timeout: left, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...env, GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: 'LitGravity', GIT_AUTHOR_EMAIL: 'snapshot@litgravity.invalid', GIT_COMMITTER_NAME: 'LitGravity', GIT_COMMITTER_EMAIL: 'snapshot@litgravity.invalid' },
  }).replace(/\n+$/u, '');
};

function failure(error) {
  if (error instanceof SnapshotError) return error.message;
  if (error?.code === 'ENOENT' && String(error?.syscall).startsWith('spawn')) return 'git is not installed';
  if (error?.code === 'ETIMEDOUT' || error?.signal === 'SIGTERM') return TOO_SLOW;
  return `git failed: ${String(error?.stderr || error?.message || error).trim().split('\n')[0].slice(0, 160)}`;
}

// The state folder and the store must be real folders: a link there would send the writes somewhere else.
const realFolder = (path) => statAt(path)?.isDirectory() ?? true;

function keepRawBytes(store, raw) {
  const file = join(store, 'info', 'attributes');
  if (!raw) { rmSync(file, { force: true }); return; }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, RAW_BYTES);
}

// A git that was stopped leaves its lock behind; past the time a restore may take, nobody holds it.
function dropOldLock(index) {
  const lock = statAt(`${index}.lock`);
  if (lock && Date.now() - lock.mtimeMs > RESTORE_MS) rmSync(`${index}.lock`, { force: true });
}

// Keeps the newest `keep` run refs (by the time in their message) and drops the rest.
// The clock may have run ahead when an older one was taken. One dated after the newest (`newest`) is counted separately,
// or the restore point just taken would be the first to go.
function pruneRuns(git, keep, newest) {
  const listed = git(['for-each-ref', '--format=%(refname) %(contents:subject)', 'refs/runs/', 'refs/partial/']).split('\n').filter(Boolean);
  const runs = listed.map((line) => {
    const [ref, ...subject] = line.split(' ');
    return { ref, at: Number(/at (\d+)/u.exec(subject.join(' '))?.[1] ?? 0) };
  }).sort((a, b) => b.at - a.at);
  const early = runs.filter(({ at }) => at > newest).length;
  runs.forEach(({ ref }, place) => {
    if ((place < early ? place : place - early) >= keep) git(['update-ref', '-d', ref]);
  });
}

// ASCII only: git may hand a message back in another Unicode form or encoding than the names on disk.
const asciiJson = (value) => JSON.stringify(value).replace(/[^\x20-\x7e]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * Records `root` for the run. Returns `{ ok, ref, commit, files, bytes, leftOut, largeIn, takenAt }` or
 * `{ ok: false, reason }`. `leftOut` names the folders that did not fit; `largeIn` the folders of files over the size
 * limit, when only leaving those files out made the workspace fit. Never throws.
 */
export function takeSnapshot(root, runId, limits = SNAPSHOT_LIMITS) {
  if (!RUN_ID.test(String(runId))) return { ok: false, reason: 'invalid run id' };
  if (typeof root !== 'string' || !root || insideInstallFolder(root)) return { ok: false, reason: 'the workspace is missing or is the plugin\'s own install folder' };
  const deadline = Date.now() + limits.timeoutMs;
  const store = join(root, SNAPSHOT_STORE);
  const index = join(store, `index-${runId}`);
  try {
    const { top, repositories } = folderTree(root, { fileBytes: limits.fileBytes, deadline });
    const leftOut = namedShort(tooMuch(top, limits));
    if (leftOut.includes('')) return { ok: false, reason: `the files directly in the workspace folder are over ${limits.totalBytes / 1024 / 1024} MB or ${limits.files} files` };
    if (!realFolder(join(root, '.litgravity')) || !realFolder(store)) return { ok: false, reason: 'the state folder is a link or not a folder' };
    mkdirSync(store, { recursive: true });
    const git = gitRunner(root, store, index, deadline);
    if (!existsSync(join(store, 'HEAD'))) git(['init', '--bare', '-q', store]);
    keepRawBytes(store, true);
    dropOldLock(index);
    const without = new Set(leftOut);
    const files = allIn(top, 'files').filter(({ rel }) => !heldBy(rel, without));
    const large = allIn(top, 'large').filter(({ rel }) => !heldBy(rel, without));
    const excluded = [...leftOut, ...repositories, ...large.map(({ rel }) => rel)].map((rel) => `:(exclude,literal)${rel}`);
    git(['add', '-A', '--force', '--pathspec-from-file=-', '--pathspec-file-nul'], ['.', ...EXCLUDES, ...excluded].join('\0'));
    const tree = git(['write-tree']);
    const at = Date.now();
    const about = asciiJson({ leftOut, large: large.map(({ rel }) => rel), raw: true });
    const commit = git(['commit-tree', tree, '-F', '-'], `litgravity snapshot ${runId} at ${at}\n\n${about}\n`);
    const [kind, other] = leftOut.length ? ['partial', 'runs'] : ['runs', 'partial'];
    const ref = `refs/${kind}/${runId}`;
    git(['update-ref', ref, commit]);
    git(['update-ref', '-d', `refs/${other}/${runId}`]);
    pruneRuns(git, limits.keep, at);
    const bytes = total(files);
    const largeIn = bytes + total(large) > limits.totalBytes ? [...new Set(large.map(({ rel }) => parentOf(rel)))].sort().slice(0, MAX_NAMED) : [];
    return { ok: true, ref, commit, files: files.length, bytes, leftOut, largeIn, takenAt: new Date(at).toISOString() };
  } catch (error) {
    return { ok: false, reason: failure(error) };
  } finally {
    rmSync(index, { force: true });
  }
}

/**
 * Writes the files of the run's restore point back into `root` where they differ. `exact` also takes away the files
 * made since then (outside what the restore point leaves out). Returns `{ ok, runId, restored, overwritten, removed,
 * keptOlder, leftOut, savedIn }`: `overwritten` and `removed` were moved to the folder `savedIn` (null when nothing was);
 * `keptOlder` are files the restore point does not hold though they are older than it, which stay. Throws SnapshotError.
 */
export function restoreSnapshot(root, runId, { exact = false } = {}) {
  if (!RUN_ID.test(String(runId))) throw new SnapshotError('invalid run id');
  const store = join(root, SNAPSHOT_STORE);
  if (!existsSync(join(store, 'HEAD'))) throw new SnapshotError(`no snapshot store in ${root}`);
  const index = join(store, `index-restore-${runId}`);
  const git = gitRunner(root, store, index, Date.now() + RESTORE_MS);
  const onDisk = (rel) => join(root, ...rel.split('/'));
  const holds = (ref) => { try { git(['rev-parse', '--verify', '-q', `${ref}^{commit}`]); return true; } catch { return false; } };

  const movedTo = `${MOVED_TO}/${runId}-${Date.now()}`;
  let moved = false;
  // A rename, so the bytes, the mode and the dates stay as they are.
  const moveAway = (rel) => {
    if (!['.litgravity', MOVED_TO, movedTo].every((folder) => realFolder(onDisk(folder)))) throw new SnapshotError(`${MOVED_TO} is a link or not a folder`);
    const target = onDisk(`${movedTo}/${rel}`);
    mkdirSync(dirname(target), { recursive: true });
    renameSync(onDisk(rel), target);
    moved = true;
  };
  // What stands where a saved file goes: the file itself, or the first thing on the way there that is not a folder.
  const inTheWay = (rel) => {
    const parts = rel.split('/');
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const here = parts.slice(0, depth).join('/');
      const stat = statAt(onDisk(here));
      if (!stat) return null;
      if (depth === parts.length || !stat.isDirectory()) return here;
    }
    return null;
  };

  try {
    const ref = [`refs/runs/${runId}`, `refs/partial/${runId}`].find(holds);
    if (!ref) throw new SnapshotError(`no snapshot for ${runId}; the last ${SNAPSHOT_LIMITS.keep} runs are kept`);
    // One without a body is from before these facts were recorded: it left no folder out and went through the filters.
    const about = { leftOut: [], large: [], raw: false, ...JSON.parse(git(['show', '-s', '--format=%b', ref]) || '{}') };
    keepRawBytes(store, about.raw);
    dropOldLock(index);
    git(['read-tree', ref]);
    const files = [];
    const links = [];
    for (const line of git(['ls-files', '-s', '-z']).split('\0').filter(Boolean)) (line.startsWith('160000 ') ? links : files).push(line.slice(line.indexOf('\t') + 1));
    // Older restore points name the repositories inside the workspace; whatever stands there now stays.
    if (links.length) git(['update-index', '-z', '--index-info'], links.map((rel) => `0 ${'0'.repeat(40)}\t${rel}\0`).join(''));
    // Status 1 says that some files differ, which is what is asked. A file that does not is not written again.
    try { git(['update-index', '-q', '--refresh']); } catch (error) { if (error?.status !== 1) throw error; }
    const known = new Set(files);
    const overwritten = [];
    for (const rel of git(['diff-files', '--name-only', '-z']).split('\0')) {
      const there = known.has(rel) ? inTheWay(rel) : null;
      if (!there) continue;
      moveAway(there);
      overwritten.push(there);
    }
    // Without `-f`: a file that appeared meanwhile is somebody's new work, so it stays and git names it in the error.
    git(['checkout-index', '-a']);

    const removed = [];
    const keptOlder = [];
    if (exact) {
      const names = new Set(files.map((rel) => rel.normalize('NFC')));
      // A folder renamed only in case holds the saved files under another spelling.
      const idOf = (stat) => (stat ? `${stat.dev}:${stat.ino}` : null);
      const ids = new Set(files.map((rel) => idOf(statAt(onDisk(rel)))));
      const large = new Set(about.large);
      const takenAt = Number(/ at (\d+)$/u.exec(git(['show', '-s', '--format=%s', ref]))?.[1] ?? 0);
      const { top } = folderTree(root, { fileBytes: SNAPSHOT_LIMITS.fileBytes, skip: new Set(about.leftOut) });
      for (const { rel } of allIn(top, 'files')) {
        const stat = statAt(onDisk(rel));
        if (!stat || names.has(rel.normalize('NFC')) || ids.has(idOf(stat))) continue;
        if (large.has(rel) || stat.birthtimeMs < takenAt) { keptOlder.push(rel); continue; }
        moveAway(rel);
        removed.push(rel);
      }
      for (const rel of removed) {
        for (let at = parentOf(rel); at; at = parentOf(at)) {
          try { rmdirSync(onDisk(at)); } catch { break; }
        }
      }
    }
    return { ok: true, runId, restored: files.length, overwritten, removed, keptOlder, leftOut: about.leftOut, savedIn: moved ? movedTo : null };
  } catch (error) {
    throw new SnapshotError(moved ? `${failure(error)}; the files moved so far are in ${movedTo}` : failure(error));
  } finally {
    rmSync(index, { force: true });
  }
}
