#!/usr/bin/env node
// Appends one well-formed line to the conversation ledger, so shell quoting cannot corrupt the JSON.
// Dependency-free Node ESM. Touches nothing else.
//
//   node ledger-append.mjs --conversation <id> --kind note|evidence|decision --text "<text>" [--path <path>] [--workspace <root>]
//   node ledger-append.mjs --conversation <id> --kind park --command "<shell step>" [--cwd <dir>] [--row <id>] [--text "<why>"] [--workspace <root>]
//
// A park line may add `--row N` (a plan row id such as 3 or F1): the row the step was set aside from; without it, or when
// the plan has no open row with that id, the hook files the step under the first workable row.
//
// The line is {"ts","kind","text","path"?} appended to .litgravity/ledger/<id>.jsonl in the workspace root: the
// --workspace folder, else the nearest folder at or above this one that holds the ledger. A park line sets a step aside instead of running it:
// {"ts","kind":"park","command","cwd","targets","row"?,"text"?}, with cwd made absolute and targets the files the step names
// as they stand at park time; the Stop hook sorts it into the run's inbox at
// the next turn end. Refuses a symlinked .litgravity or ledger folder, and a workspace inside the plugin's own install folder. Exit 0 prints the file written, exit 2 is a
// usage error.

import { appendFileSync, existsSync, lstatSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { insideInstallFolder } from '../../../hooks/lib/common.mjs';
import { maskSecrets } from '../../../hooks/lib/redact.mjs';
import { parkedTargets } from '../../../hooks/lib/steps.mjs';

const KINDS = new Set(['note', 'evidence', 'decision', 'park']);
const flags = new Map();
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  if (!argv[i].startsWith('--') || argv[i + 1] === undefined) {
    process.stderr.write(`bad argument near ${argv[i]}\n`);
    process.exit(2);
  }
  flags.set(argv[i].slice(2), argv[i + 1]);
}

const conversation = flags.get('conversation') ?? flags.get('session');
const kind = flags.get('kind');
const text = flags.get('text');
const command = flags.get('command');
if (!conversation || !/^[A-Za-z0-9._-]{1,128}$/u.test(conversation) || conversation.startsWith('.')) {
  process.stderr.write('--conversation must be a plain id (letters, digits, dot, dash, underscore)\n');
  process.exit(2);
}
if (!KINDS.has(kind)) {
  process.stderr.write('--kind must be note, evidence, decision or park\n');
  process.exit(2);
}
if (kind === 'park' && (!command || command.length > 4000)) {
  process.stderr.write('--command is required for a park line and at most 4000 characters\n');
  process.exit(2);
}
if (flags.has('row') && (kind !== 'park' || !/^(\d+|F\d+)$/.test(flags.get('row')))) {
  process.stderr.write('--row is a plan row id such as 3 or F1, and only a park line takes it\n');
  process.exit(2);
}
if (kind !== 'park' && (!text || text.length > 4000)) {
  process.stderr.write('--text is required and at most 4000 characters\n');
  process.exit(2);
}

// A secret in a parked step never reaches the ledger file: it is written masked, and the Stop hook holds a masked step.
// `targets` are the files the step names as they stand now; an answer drops the step if one changed before it runs.
const parkCwd = resolve(flags.get('cwd') ?? process.cwd());
const entry = kind === 'park'
  ? { ts: new Date().toISOString(), kind, command: maskSecrets(command).text, cwd: parkCwd, targets: parkedTargets(command, parkCwd), ...(flags.has('row') ? { row: flags.get('row') } : {}), ...(text ? { text: text.slice(0, 4000) } : {}) }
  : { ts: new Date().toISOString(), kind, text };
if (flags.has('path')) entry.path = flags.get('path');

// The ledger the hooks read sits in the workspace root. `--workspace <root>` names it; without it the nearest folder at
// or above the current one that already holds this conversation's ledger wins, then the nearest with a `.litgravity`
// folder, then the current folder. A park line typed from a nested folder so reaches the run.
function workspaceRoot() {
  if (flags.has('workspace')) {
    const root = resolve(flags.get('workspace'));
    if (!existsSync(root) || !statSync(root).isDirectory()) {
      process.stderr.write(`--workspace is not a folder: ${root}\n`);
      process.exit(2);
    }
    return root;
  }
  const chain = [];
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    chain.push(dir);
    if (dirname(dir) === dir) break;
  }
  return chain.find((d) => existsSync(join(d, '.litgravity', 'ledger', `${conversation}.jsonl`)))
    ?? chain.find((d) => existsSync(join(d, '.litgravity')))
    ?? process.cwd();
}

const root = workspaceRoot();
if (insideInstallFolder(root)) {
  process.stderr.write(`refusing to keep state inside the plugin's own install folder: ${root}\n`);
  process.exit(2);
}
const state = join(root, '.litgravity');
const dir = join(state, 'ledger');
for (const folder of [state, dir]) {
  try {
    if (lstatSync(folder).isSymbolicLink()) {
      process.stderr.write(`refusing a symlinked folder: ${folder}\n`);
      process.exit(2);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
mkdirSync(dir, { recursive: true });
const file = join(dir, `${conversation}.jsonl`);
appendFileSync(file, `${JSON.stringify(entry)}\n`);
process.stdout.write(`${file}\n`);
