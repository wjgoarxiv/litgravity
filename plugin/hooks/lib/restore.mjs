#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { SnapshotError, restoreSnapshot } from './run-snapshot.mjs';

// `node restore.mjs <run id> [--exact] [--workspace <folder>]`: puts the files of a zero-touch run's restore point back.
// Files newer than the restore point stay; `--exact` also removes the files the run created. The end report prints this
// line with the run id and the workspace filled in.
const args = process.argv.slice(2);
const exact = args.includes('--exact');
const at = args.indexOf('--workspace');
const valueAt = at >= 0 ? at + 1 : -1;
const [runId] = args.filter((a, i) => a !== '--exact' && i !== at && i !== valueAt);
let root = process.cwd();
if (at >= 0) root = resolve(args[valueAt] ?? '');
try { root = realpathSync(root); } catch { /* the error below names the folder */ }

if (!runId) {
  process.stderr.write('usage: node restore.mjs <run id> [--exact] [--workspace <folder>]\n');
  process.exitCode = 2;
} else {
  try {
    const done = restoreSnapshot(root, runId, { exact });
    process.stdout.write(`Restored ${done.restored} files of run ${runId} into ${root}${exact ? `; removed ${done.removed.length} files the run created` : ''}.\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof SnapshotError ? error.message : `restore failed: ${error.message}`}\n`);
    process.exitCode = 1;
  }
}
