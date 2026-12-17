import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, rmSync, rmdirSync, mkdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { insideInstallFolder } from './common.mjs';

// The zero-touch restore point: when a run starts, the workspace's files are recorded in a private bare git store,
// `.litgravity/snapshots.git`, as the commit `refs/runs/<run id>`, through a private index, so the project's own git
// (index, refs, hooks) is never touched. `add -A --force` takes ignored files too (plans, handoffs, evidence). Left
// out: `.git`, `.litgravity`, `node_modules`, `.env*`, `*.pem`, `*.key`, `id_*` and any file over 5 MB. A workspace
// over 500 MB or 50,000 files gets none. The newest five run refs are kept. A folder holding its own `.git` is
// recorded by git as a link, so it is not counted and `--exact` never removes anything inside it. Nothing here throws.

export const SNAPSHOT_STORE = join('.litgravity', 'snapshots.git');
// agy gives PreInvocation 30 s, and this runs inside it before the model starts, so it stops at 15 s.
export const SNAPSHOT_LIMITS = Object.freeze({ fileBytes: 5 * 1024 * 1024, totalBytes: 500 * 1024 * 1024, files: 50_000, keep: 5, timeoutMs: 15_000 });
const SKIPPED_DIRS = new Set(['.git', '.litgravity', 'node_modules']);
const SECRET_NAME = /^\.env|\.pem$|\.key$|^id_/u;
const EXCLUDES = [':(exclude,glob).litgravity/**', ':(exclude,glob)**/node_modules/**', ':(exclude,glob)**/.env*', ':(exclude,glob)**/*.pem', ':(exclude,glob)**/*.key', ':(exclude,glob)**/id_*'];
const RUN_ID = /^[A-Za-z0-9._-]{1,80}$/u;

export class SnapshotError extends Error {}

// The files the policy covers, with sizes; null once a limit is passed. Links are not followed.
function projectFiles(root, limits) {
  const files = [];
  let bytes = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIPPED_DIRS.has(entry.name) || existsSync(join(path, '.git'))) continue;
        if (walk(path) === null) return null;
        continue;
      }
      if (SECRET_NAME.test(entry.name)) continue;
      const size = entry.isFile() ? lstatSync(path).size : 0;
      files.push({ rel: relative(root, path).split(sep).join('/'), size });
      bytes += size;
      if (files.length > limits.files || bytes > limits.totalBytes) return null;
    }
    return true;
  };
  return walk(root) === null ? null : { files, bytes };
}

// `init` takes the store as its argument; every other call names the store and the workspace as work tree.
const gitRunner = (root, store, index, deadline) => (args, input) => {
  const left = deadline - Date.now();
  if (left <= 0) throw new SnapshotError('the snapshot took longer than its time limit');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const scope = args[0] === 'init' ? [] : ['--git-dir', store, '--work-tree', root];
  return execFileSync('git', [...scope, '-c', 'core.autocrlf=false', '-c', 'core.fsmonitor=false', ...args], {
    cwd: root, encoding: 'utf8', input, timeout: left, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...env, GIT_INDEX_FILE: index, GIT_AUTHOR_NAME: 'LitGravity', GIT_AUTHOR_EMAIL: 'snapshot@litgravity.invalid', GIT_COMMITTER_NAME: 'LitGravity', GIT_COMMITTER_EMAIL: 'snapshot@litgravity.invalid' },
  }).trim();
};

function failure(error) {
  if (error?.code === 'ENOENT') return 'git is not installed';
  if (error?.code === 'ETIMEDOUT' || error?.signal === 'SIGTERM') return 'the snapshot took longer than its time limit';
  return error instanceof SnapshotError ? error.message : `git failed: ${String(error?.stderr || error?.message || error).trim().split('\n')[0].slice(0, 160)}`;
}

// The state folder and the store must be real folders: a link there would send the writes somewhere else.
function realFolder(path) {
  try { return lstatSync(path).isDirectory(); } catch { return true; }
}

// Keeps the newest `keep` run refs (by the time in their message) and drops the rest.
function pruneRuns(git, keep) {
  const listed = git(['for-each-ref', '--format=%(refname) %(contents:subject)', 'refs/runs/']).split('\n').filter(Boolean);
  const runs = listed.map((line) => {
    const [ref, ...subject] = line.split(' ');
    return { ref, at: Number(/at (\d+)/u.exec(subject.join(' '))?.[1] ?? 0) };
  }).sort((a, b) => b.at - a.at);
  for (const { ref } of runs.slice(keep)) git(['update-ref', '-d', ref]);
}

/** Records `root` as `refs/runs/<runId>`. Returns `{ ok, ref, files, bytes }` or `{ ok: false, reason }`. */
export function takeSnapshot(root, runId, limits = SNAPSHOT_LIMITS) {
  if (!RUN_ID.test(String(runId))) return { ok: false, reason: 'invalid run id' };
  if (typeof root !== 'string' || !root || insideInstallFolder(root)) return { ok: false, reason: 'the workspace is missing or is the plugin\'s own install folder' };
  const deadline = Date.now() + limits.timeoutMs;
  const store = join(root, SNAPSHOT_STORE);
  const index = join(store, `index-${runId}`);
  try {
    const listed = projectFiles(root, limits);
    if (!listed) return { ok: false, reason: `the workspace is over ${limits.totalBytes / 1024 / 1024} MB or ${limits.files} files` };
    if (!realFolder(join(root, '.litgravity')) || !realFolder(store)) return { ok: false, reason: 'the state folder is a link or not a folder' };
    mkdirSync(store, { recursive: true });
    const git = gitRunner(root, store, index, deadline);
    if (!existsSync(join(store, 'HEAD'))) git(['init', '--bare', '-q', store]);
    const large = listed.files.filter(({ size }) => size > limits.fileBytes).map(({ rel }) => `:(exclude,literal)${rel}`);
    git(['add', '-A', '--force', '--', '.', ...EXCLUDES, ...large]);
    const tree = git(['write-tree']);
    const at = Date.now();
    const commit = git(['commit-tree', tree, '-m', `litgravity snapshot ${runId} at ${at}`]);
    const ref = `refs/runs/${runId}`;
    git(['update-ref', ref, commit]);
    pruneRuns(git, limits.keep);
    const kept = listed.files.filter(({ size }) => size <= limits.fileBytes);
    return { ok: true, ref, commit, files: kept.length, bytes: kept.reduce((sum, { size }) => sum + size, 0), takenAt: new Date(at).toISOString() };
  } catch (error) {
    return { ok: false, reason: failure(error) };
  } finally {
    rmSync(index, { force: true });
  }
}

/**
 * Writes the files of `refs/runs/<runId>` back into `root`, leaving newer files alone; `exact` also removes the files
 * the snapshot did not have (outside its own exclusions). Throws SnapshotError.
 */
export function restoreSnapshot(root, runId, { exact = false } = {}) {
  if (!RUN_ID.test(String(runId))) throw new SnapshotError('invalid run id');
  const store = join(root, SNAPSHOT_STORE);
  if (!existsSync(join(store, 'HEAD'))) throw new SnapshotError(`no snapshot store in ${root}`);
  const index = join(store, `index-restore-${runId}`);
  const git = gitRunner(root, store, index, Date.now() + 10 * SNAPSHOT_LIMITS.timeoutMs);
  const ref = `refs/runs/${runId}`;
  try {
    try {
      git(['rev-parse', '--verify', '-q', `${ref}^{commit}`]);
    } catch {
      throw new SnapshotError(`no snapshot for ${runId}; the last ${SNAPSHOT_LIMITS.keep} runs are kept`);
    }
    git(['read-tree', ref]);
    git(['checkout-index', '-a', '-f']);
    const kept = new Set(git(['ls-files', '-z']).split('\0').filter(Boolean));
    const removed = [];
    if (exact) {
      const listed = projectFiles(root, { ...SNAPSHOT_LIMITS, files: Number.POSITIVE_INFINITY, totalBytes: Number.POSITIVE_INFINITY });
      for (const { rel, size } of listed.files) {
        if (kept.has(rel) || size > SNAPSHOT_LIMITS.fileBytes) continue;
        rmSync(join(root, ...rel.split('/')), { force: true });
        removed.push(rel);
      }
      for (const rel of removed) {
        const parts = rel.split('/');
        for (let depth = parts.length - 1; depth > 0; depth -= 1) {
          try { rmdirSync(join(root, ...parts.slice(0, depth))); } catch { break; }
        }
      }
    }
    return { ok: true, runId, restored: kept.size, removed };
  } catch (error) {
    if (error instanceof SnapshotError) throw error;
    throw new SnapshotError(failure(error));
  } finally {
    rmSync(index, { force: true });
  }
}
