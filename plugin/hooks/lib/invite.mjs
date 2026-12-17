// C05 `lit invite @<github-id>` / `litgravity invite`: the user records who invited them, and the card may show its
// club look (`config club on|off`). Honour system and cosmetic only: the record is invite.json in LitGravity's data
// folder on this machine and nothing is sent anywhere. The first inviter is kept. The data folder and the file must
// be real (a link at either is refused); the record is written to a fresh temp file and renamed into place.

import { closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { litgravityData } from './extensions.mjs';

export const DISCUSSIONS_URL = 'https://github.com/wjgoarxiv/litfamily/discussions';
const ID = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/u;
const PROMPT = /^lit[ \t]+invite(?:[ \t]+(\S+))?$/iu;

export const inviteFile = (env = process.env) => join(litgravityData(env), 'invite.json');
export const parseInviteId = (raw) => {
  const id = typeof raw === 'string' && raw.startsWith('@') ? raw.slice(1) : raw;
  return typeof id === 'string' && ID.test(id) ? id : null;
};
/** `{ id }` when the whole prompt is `lit invite [@id]`, else null. */
export const parseInvitePrompt = (prompt) => {
  if (typeof prompt !== 'string' || prompt.length > 256) return null;
  const m = PROMPT.exec(prompt.trim());
  return m ? { id: m[1] ?? null } : null;
};

export function readInvite(env = process.env) {
  try {
    const file = inviteFile(env);
    if (!lstatSync(file).isFile()) return null;
    const rec = JSON.parse(readFileSync(file, 'utf8'));
    return rec && typeof rec.invitedBy === 'string' && parseInviteId(rec.invitedBy) ? rec : null;
  } catch {
    return null;
  }
}

function writeRecord(env, record) {
  const file = inviteFile(env);
  const dir = dirname(file);
  for (const p of [dir, file]) {
    try { if (lstatSync(p).isSymbolicLink()) throw Object.assign(new Error(`${p} is a link`), { code: 'ELINK' }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
  try { writeSync(fd, `${JSON.stringify(record)}\n`); } finally { closeSync(fd); }
  try { renameSync(tmp, file); } catch (error) { rmSync(tmp, { force: true }); throw error; }
}

/** status: invalid | recorded | same | kept | failed. */
export function recordInvite(raw, { env = process.env, now = new Date() } = {}) {
  const id = parseInviteId(raw);
  if (!id) return { status: 'invalid' };
  const existing = readInvite(env);
  if (existing) return existing.invitedBy.toLowerCase() === id.toLowerCase() ? { status: 'same', record: existing } : { status: 'kept', record: existing, requested: id };
  const record = { version: 1, invitedBy: id, at: now.toISOString() };
  try { writeRecord(env, record); } catch (error) { return { status: 'failed', reason: error.code ?? error.message }; }
  return { status: 'recorded', record };
}

export const shareLine = () => `Invite a friend: ask them to install LitGravity and type \`lit invite @<your GitHub id>\` in agy (or run \`npx @litfamily/litgravity invite @<your GitHub id>\`). Say hi in ${DISCUSSIONS_URL}`;

export function inviteMessage(result) {
  switch (result?.status) {
    case 'recorded': return `Thanks for joining through @${result.record.invitedBy}. The club look is on for your card (off: litgravity config club off). Nothing was sent anywhere; if you like, post "invited by @${result.record.invitedBy}" in ${DISCUSSIONS_URL}`;
    case 'same': return `You were already invited by @${result.record.invitedBy}; nothing changed.`;
    case 'kept': return `You were already invited by @${result.record.invitedBy}, and the first invite stays; @${result.requested} was not recorded.`;
    case 'invalid': return 'That is not a GitHub id: letters, digits and single hyphens, up to 39 characters, not starting or ending with a hyphen (for example @octocat). Nothing was recorded.';
    default: return `The invite could not be saved (${result?.reason ?? 'unknown error'}): LitGravity's data folder or invite.json is not a plain, writable file. Nothing was recorded.`;
  }
}

export const inviteExit = (result) => (result.status === 'invalid' ? 2 : result.status === 'failed' ? 1 : 0);
