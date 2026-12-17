import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import { readSetting } from './settings.mjs';

function dataDir(env) {
  const home = env.HOME || homedir();
  const dataHome = isAbsolute(env.XDG_DATA_HOME ?? '') ? env.XDG_DATA_HOME : join(home, '.local', 'share');
  return join(dataHome, 'litgravity');
}

export const receiptPath = (env) => join(dataDir(env), 'auto-update.json');

export function readAutoReceipt(env = process.env) {
  try {
    const value = JSON.parse(readFileSync(receiptPath(env), 'utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/gu;

function isLink(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

// Records that a newer release exists. This process never downloads a tarball and never
// replaces the plugin; the user updates with the existing install command. An unchanged
// record is not rewritten, and a linked data folder or receipt file is never followed.
function writeReceipt(env, body) {
  const dir = dataDir(env);
  const file = receiptPath(env);
  if (isLink(dir) || isLink(file)) return null;
  const existing = readAutoReceipt(env);
  if (existing && existing.status === body.status && existing.version === body.version) return existing;
  mkdirSync(dir, { recursive: true });
  if (isLink(dir) || isLink(file) || isLink(dirname(file))) return null;
  const record = { ...body, at: new Date().toISOString() };
  writeFileSync(file, `${JSON.stringify(record)}\n`);
  return record;
}

export async function autoUpdate({ env = process.env, latest } = {}) {
  if (env.LITGRAVITY_NO_AUTO_UPDATE || readSetting('autoUpdate', env) === 'off') return { status: 'off' };
  const version = typeof latest === 'string' ? latest.replace(CONTROL, '').trim().slice(0, 64) : '';
  if (!version) return { status: 'skipped' };
  const record = writeReceipt(env, { status: 'available', version, why: 'a newer release is recorded; this process does not download it', fix: 'npx @litfamily/litgravity@latest install' });
  return record ?? { status: 'skipped' };
}
