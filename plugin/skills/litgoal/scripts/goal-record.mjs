#!/usr/bin/env node
// goal-record.mjs: the writer for a litgoal record, so the model never hand-edits the JSON for these three things.
//
//   node goal-record.mjs unknown add <record.json> --text "<question>" [--critical]
//   node goal-record.mjs unknown resolve <record.json> <uN> --answer "<text>"
//   node goal-record.mjs evidence <record.json> <cN> <file> [--inputs a,b] [--root <dir>]
//   node goal-record.mjs check <record.json> [--root <dir>]
//   node goal-record.mjs native-worker "<condition>" [--bg --name <n>] [--run]
//
// unknown: the record's unknown register. An open critical unknown blocks completion (check-goal.mjs reports it and
// canClose stays false); a minor one is listed only. evidence: adds a file to a criterion and, with --inputs, pins the
// SHA-256 of each input file under the root; check reopens a passed criterion whose input changed since (status open,
// stale true, attempt + 1) and exits 1. native-worker: prints the /goal line to paste; a dry run by default. agy offers
// no probed way to start a goal from a script, so --run starts nothing, prints the line to paste and exits 3.
// Exit codes: 0 done, 1 check found stale criteria, 2 usage or record error, 3 --run not available, 64 refused.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withFileLock } from '../../../hooks/lib/file-lock.mjs';

const SECRET = /\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|xox[abposr]-[A-Za-z0-9-]{10,})|-----BEGIN [A-Z ]*PRIVATE KEY|\b(?:password|passwd|token|secret|api[_-]?key)\s*[=:]\s*\S+/iu;
const flag = (argv, name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const positional = (argv) => argv.filter((a, i) => !a.startsWith('--') && !['--text', '--answer', '--inputs', '--root', '--name'].includes(argv[i - 1]));

const fail = (code, message, err = process.stderr) => { err.write(`${message}\n`); return code; };

function load(file) {
  const rec = JSON.parse(readFileSync(resolve(file), 'utf8'));
  if (!rec || typeof rec !== 'object' || !Array.isArray(rec.criteria)) throw new Error('not a goal record (no criteria array)');
  return rec;
}
function save(file, rec) {
  const tmp = `${resolve(file)}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ ...rec, updated: new Date().toISOString() }, null, 2)}\n`);
  renameSync(tmp, resolve(file));
}

// Lanes add evidence to one record at the same time. Each read, change and save is one turn under the record's lock, so
// no save writes over another one. A missing record is reported by its own read, with no lock made.
const onRecord = (file, change) => (file && existsSync(resolve(file)) ? withFileLock(resolve(file), change, { waitMs: 4500 }) : change());

/** The pinned hash of one input, or null when it is outside the root or unreadable. */
export function inputHash(root, path) {
  const abs = resolve(root, path);
  const rel = relative(root, abs);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
  try { return `sha256:${createHash('sha256').update(readFileSync(abs)).digest('hex')}`; } catch { return null; }
}

/** The inputs of a criterion whose bytes changed since they were pinned. */
export function staleInputs(c, root) {
  const pinned = c && typeof c.inputs === 'object' && c.inputs ? Object.entries(c.inputs) : [];
  return pinned.filter(([path, hash]) => inputHash(root, path) !== hash).map(([path]) => path);
}

function nativeWorker(argv, out) {
  const [condition] = positional(argv);
  if (typeof condition !== 'string' || !condition.trim()) return fail(2, 'usage: goal-record.mjs native-worker "<condition>" [--bg --name <n>] [--run]');
  if (/[\r\n]/u.test(condition)) return fail(64, 'refused: the condition must be one line');
  if (/^\s*\//u.test(condition) || /\s\/[a-z][\w-]*(?=\s|$)/u.test(condition)) return fail(64, 'refused: the condition may not carry a slash command');
  if (SECRET.test(condition)) return fail(64, 'refused: the condition looks like it carries a secret');
  const bg = argv.includes('--bg');
  const name = flag(argv, '--name');
  if (bg && !(typeof name === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/u.test(name))) return fail(64, 'refused: --bg needs --name <lowercase-name>');
  const line = `/goal ${condition.trim()}`;
  if (argv.includes('--run')) {
    out.write(`not started: agy has no probed way to start a goal from a script. Paste this line into agy yourself:\n${line}\n`);
    return 3;
  }
  out.write(`dry run (nothing started)${bg ? `, name: ${name}` : ''}. Paste this line into agy to arm the goal:\n${line}\n`);
  return 0;
}

export function run(argv = process.argv.slice(2), out = process.stdout) {
  const [verb, sub] = argv;
  if (verb === 'native-worker') return nativeWorker(argv.slice(1), out);
  const [file] = positional(argv.slice(verb === 'unknown' ? 2 : 1));
  try {
    return onRecord(file, () => change(argv, out));
  } catch (error) {
    return fail(2, `FAIL RECORD: ${error.message}`);
  }
}

function change(argv, out) {
  const [verb, sub] = argv;
  const root = resolve(flag(argv, '--root') ?? process.cwd());
  try {
    if (verb === 'unknown' && (sub === 'add' || sub === 'resolve')) {
      const [file, id] = positional(argv.slice(2));
      const rec = load(file);
      const unknowns = Array.isArray(rec.unknowns) ? rec.unknowns : [];
      if (sub === 'add') {
        const text = flag(argv, '--text');
        if (!text?.trim()) return fail(2, 'usage: unknown add <record.json> --text "<question>" [--critical]');
        const next = { id: `u${unknowns.length + 1}`, text: text.trim(), critical: argv.includes('--critical'), resolved: false };
        save(file, { ...rec, unknowns: [...unknowns, next] });
        out.write(`added ${next.id}${next.critical ? ' (critical: blocks completion until resolved)' : ''}\n`);
        return 0;
      }
      const answer = flag(argv, '--answer');
      const hit = unknowns.find((u) => u?.id === id);
      if (!hit || !answer?.trim()) return fail(2, `usage: unknown resolve <record.json> <uN> --answer "<text>" (no unknown ${id ?? ''})`);
      save(file, { ...rec, unknowns: unknowns.map((u) => (u === hit ? { ...u, resolved: true, answer: answer.trim() } : u)) });
      out.write(`resolved ${id}\n`);
      return 0;
    }
    if (verb === 'evidence') {
      const [file, cid, evidence] = positional(argv.slice(1));
      const rec = load(file);
      const c = rec.criteria.find((x) => x?.id === cid);
      if (!c || !evidence) return fail(2, 'usage: evidence <record.json> <cN> <file> [--inputs a,b] [--root <dir>]');
      const inputs = { ...(c.inputs ?? {}) };
      for (const path of String(flag(argv, '--inputs') ?? '').split(',').map((p) => p.trim()).filter(Boolean)) {
        const hash = inputHash(root, path);
        if (!hash) return fail(2, `input ${path} is outside ${root} or cannot be read`);
        inputs[path] = hash;
      }
      const list = Array.isArray(c.evidence) ? c.evidence : [];
      const next = { ...c, evidence: list.includes(evidence) ? list : [...list, evidence], ...(Object.keys(inputs).length ? { inputs } : {}), stale: false };
      save(file, { ...rec, criteria: rec.criteria.map((x) => (x === c ? next : x)) });
      out.write(`evidence added to ${cid}${Object.keys(inputs).length ? `; ${Object.keys(inputs).length} input(s) pinned` : ''}\n`);
      return 0;
    }
    if (verb === 'check') {
      const [file] = positional(argv.slice(1));
      const rec = load(file);
      const reopened = [];
      const criteria = rec.criteria.map((c) => {
        const changed = c?.status === 'pass' ? staleInputs(c, root) : [];
        if (!changed.length) return c;
        reopened.push(`${c.id} (${changed.join(', ')})`);
        return { ...c, status: 'open', stale: true, attempt: (Number.isInteger(c.attempt) ? c.attempt : 1) + 1 };
      });
      if (!reopened.length) { out.write('no stale criteria\n'); return 0; }
      save(file, { ...rec, criteria });
      out.write(`reopened as stale: ${reopened.join('; ')}\n`);
      return 1;
    }
  } catch (error) {
    return fail(2, `FAIL RECORD: ${error.message}`);
  }
  return fail(2, 'usage: goal-record.mjs unknown add|resolve | evidence | check | native-worker (see the header)');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = run();
