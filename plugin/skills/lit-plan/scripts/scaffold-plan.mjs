#!/usr/bin/env node
// scaffold-plan.mjs: write plans/<slug>.md from this skill's templates/plan.md, in the current directory.
//
//   node scaffold-plan.mjs <slug> [--check]             a new plan; an existing one is left alone (exit 1)
//   node scaffold-plan.mjs <slug> --reset [--check]     replace a scaffold nobody has edited since it was written
//   node scaffold-plan.mjs <slug> --reset --force       replace it even when it was hand-edited (the user asked)
//
// The SHA-256 of what it wrote is kept in .litgravity/scaffold/<slug>.sha256; a plan whose bytes differ, or that this
// script never wrote, counts as hand-edited. plans/.<slug>.lock (created exclusively) keeps two sessions from writing
// the same plan; a lock older than 2 minutes is taken over. Writes only under plans/ and .litgravity/.
// Exit 0 written, 1 refused (exists or hand-edited), 2 usage, 75 another session holds the lock.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLUG_PATTERN, checkPlan } from './check-plan.mjs';

const LOCK_STALE_MS = 2 * 60 * 1000;
const sha = (text) => createHash('sha256').update(text).digest('hex');
const fail = (code, message) => { process.stderr.write(`${message}\n`); return code; };

function takeLock(lock) {
  try {
    writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' });
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    try { if (Date.now() - statSync(lock).mtimeMs < LOCK_STALE_MS) return false; } catch { return false; }
    rmSync(lock, { force: true });
    try { writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' }); return true; } catch { return false; }
  }
}

export function run(argv = process.argv.slice(2), root = process.cwd()) {
  const flags = argv.filter((a) => a.startsWith('--'));
  const [slug, ...extra] = argv.filter((a) => !a.startsWith('--'));
  const reset = flags.includes('--reset');
  const force = flags.includes('--force');
  if (extra.length || flags.some((f) => !['--reset', '--force', '--check'].includes(f)) || (force && !reset)) {
    return fail(2, 'usage: scaffold-plan.mjs <slug> [--reset [--force]] [--check]');
  }
  if (typeof slug !== 'string' || slug.length > 40 || !SLUG_PATTERN.test(slug)) return fail(2, 'refused: slug must be lowercase kebab-case, at most 40 characters');
  const template = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'plan.md');
  const text = readFileSync(template, 'utf8').replaceAll('{{slug}}', slug);
  const plans = join(root, 'plans');
  const file = join(plans, `${slug}.md`);
  const record = join(root, '.litgravity', 'scaffold', `${slug}.sha256`);
  mkdirSync(plans, { recursive: true });
  const lock = join(plans, `.${slug}.lock`);
  if (!takeLock(lock)) return fail(75, `refused: another session is writing plans/${slug}.md (${lock}); try again when it is done`);
  try {
    if (existsSync(file)) {
      if (!reset) return fail(1, `refused: plans/${slug}.md exists; edit it, or use --reset to replace an untouched scaffold`);
      let pinned = null;
      try { pinned = readFileSync(record, 'utf8').trim(); } catch { pinned = null; }
      if (!force && pinned !== sha(readFileSync(file, 'utf8'))) {
        return fail(1, `refused: plans/${slug}.md was hand-edited since it was scaffolded (or was never scaffolded); --reset --force replaces it, only when the user asked for that`);
      }
    }
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, text);
    renameSync(tmp, file);
    mkdirSync(dirname(record), { recursive: true });
    writeFileSync(record, `${sha(text)}\n`);
    process.stdout.write(`wrote plans/${slug}.md${reset ? ' (reset)' : ''}\n`);
    if (flags.includes('--check')) {
      const result = checkPlan(text, { root });
      process.stdout.write(`check: ${result.problems.length} finding(s) to fill in before handoff\n`);
    }
    return 0;
  } finally {
    rmSync(lock, { force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = run();
  } catch (error) {
    process.exitCode = fail(2, `FAIL: ${error instanceof Error ? error.message : String(error)}`);
  }
}
