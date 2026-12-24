#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { SnapshotError, restoreSnapshot } from './run-snapshot.mjs';

// `node restore.mjs <run id> [--exact] [--workspace <folder>]`: puts the files of a zero-touch run's restore point back
// where they differ. Files newer than the restore point stay; `--exact` takes away the files made since. Nothing is
// deleted: what is written over or taken away is moved to a folder the answer names. The end report prints this line
// with the run id and the workspace filled in.
const args = process.argv.slice(2);
const exact = args.includes('--exact');
const at = args.indexOf('--workspace');
const valueAt = at >= 0 ? at + 1 : -1;
const [runId] = args.filter((a, i) => a !== '--exact' && i !== at && i !== valueAt);
let root = process.cwd();
if (at >= 0) root = resolve(args[valueAt] ?? '');
try { root = realpathSync(root); } catch { /* the error below names the folder */ }

const shown = (names) => `${names.slice(0, 20).join(', ')}${names.length > 20 ? ` and ${names.length - 20} more` : ''}`;

if (!runId) {
  process.stderr.write('usage: node restore.mjs <run id> [--exact] [--workspace <folder>]\nIt deletes nothing: what it writes over, and with --exact the files made since, is moved to .litgravity/restored-over/.\n');
  process.exitCode = 2;
} else {
  try {
    const done = restoreSnapshot(root, runId, { exact });
    const said = [`Restored ${done.restored} files of run ${runId} into ${root}${exact ? `; took away ${done.removed.length} files made since` : ''}.`];
    if (done.savedIn) said.push(`Moved, not deleted: ${done.savedIn} holds ${shown([...done.overwritten, ...done.removed])}.`);
    if (done.keptOlder.length) said.push(`Left alone, older than the restore point but not in it: ${shown(done.keptOlder)}.`);
    if (done.leftOut.length) said.push(`Not in the restore point, so not put back: ${shown(done.leftOut)}.`);
    process.stdout.write(`${said.join('\n')}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof SnapshotError ? error.message : `restore failed: ${error.message}`}\n`);
    process.exitCode = 1;
  }
}
