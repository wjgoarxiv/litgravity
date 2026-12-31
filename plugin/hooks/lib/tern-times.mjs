// How long the user's own work took on this computer, for the `usually 4–8 min` of the LIT card in Tern: the newest seconds
// of each workflow, and of a plan's row, in `<state>/tern/times.json`. Names and seconds only.

import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { withFileLock } from './file-lock.mjs';
import { assertWritableTarget, writeFileAtomic } from '../../lib/safe-write.mjs';

const NEWEST = 20;
const ENOUGH = 5; // fewer say nothing about the next one
const SHORT_S = 10; // so quick an answer needs no forecast
const LONG_S = 6 * 60 * 60; // a chat that was left alone in between
const KIND = /^[a-z][a-z0-9-]{0,40}$/;

const fileIn = (dir) => join(dir, 'times.json');

function kindsIn(dir) {
  try {
    const { kinds } = lstatSync(fileIn(dir)).isFile() ? JSON.parse(readFileSync(fileIn(dir), 'utf8')) : {};
    return Object.fromEntries(Object.entries(kinds).filter(([kind, all]) => KIND.test(kind) && Array.isArray(all) && all.every(Number.isFinite)));
  } catch {
    return {};
  }
}

export function noteTime(dir, kind, seconds) {
  if (!KIND.test(kind) || !(seconds >= SHORT_S && seconds <= LONG_S) || !existsSync(dir)) return;
  const file = fileIn(dir);
  assertWritableTarget(file);
  withFileLock(file, () => {
    const kinds = kindsIn(dir);
    kinds[kind] = [...(kinds[kind] ?? []), Math.round(seconds)].slice(-NEWEST);
    writeFileAtomic(file, `${JSON.stringify({ version: 1, kinds })}\n`, { mode: 0o600 });
  });
}

/** `[from, to]` in seconds: the middle half of the known times, or null while there are too few. */
export function usualTime(dir, kind) {
  const all = [...(kindsIn(dir)[kind] ?? [])].sort((a, b) => a - b);
  return all.length < ENOUGH ? null : [all[Math.floor((all.length - 1) / 4)], all[Math.ceil(((all.length - 1) * 3) / 4)]];
}
