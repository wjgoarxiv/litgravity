import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXTENSIONS_CLI } from '../plugin/hooks/lib/routes.mjs';
import { EXTENSION_PACK, PACK_IDS, BLENDER_NOTE, packKinds } from '../plugin/hooks/lib/extensions.mjs';
import { destState, extensions, extensionPaths, sameNameSkills } from './extension-manager.mjs';

// The end of `install` and `update`: one y/N offer of the whole extension pack instead of a list of commands.
//   - Enter is No. A No is remembered in LitGravity's own data folder, so the next update does not ask again.
//   - The product's --yes is not consent to the pack: a person at a terminal is still asked; a run without a terminal
//     prints one line and asks nothing.
//   - A same-name copy of the person's own moves whole into ~/.gemini/extension-backups (nothing is deleted), and the
//     question says so. A same-name skill agy would load instead is left out of the offer, never overridden with
//     --allow-shadow.

const FILE = 'extensions-offer.json';
const SHELF = 'github.com/wjgoarxiv/wjgoarxiv-skills';
export const PACK_COMMAND = `${EXTENSIONS_CLI} install --all`;

const offerFile = (data) => join(data, FILE);

export function offerDeclined(data) {
  try {
    return JSON.parse(readFileSync(offerFile(data), 'utf8'))?.declined === true;
  } catch {
    return false;
  }
}

function rememberNo(data, version) {
  mkdirSync(data, { recursive: true });
  const tmp = `${offerFile(data)}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify({ declined: true, at: new Date().toISOString(), version })}\n`);
  renameSync(tmp, offerFile(data));
}

/** What the pack would do at user scope: the ids to add, which of them move an existing copy aside, which are left out. */
export function packPlan(ep) {
  const ids = [];
  const moves = [];
  const leftOut = [];
  for (const id of PACK_IDS) {
    const st = destState(ep, id, 'user');
    if (st.state === 'installed') continue;
    if (st.state === 'link' || st.state === 'not-a-folder') { leftOut.push(`${id} (${st.dest} is ${st.state === 'link' ? 'a symbolic link' : 'not a folder'})`); continue; }
    const other = sameNameSkills(ep, id).find((h) => h.path !== st.dest);
    if (other) { leftOut.push(`${id} (another skill with that name is at ${other.path})`); continue; }
    ids.push(id);
    if (st.state === 'user-managed') moves.push(id);
  }
  return { ids, moves, leftOut };
}

function question(plan) {
  const parts = [`Add the ${plan.ids.length} LitFamily extensions (${packKinds(plan.ids)}) from ${SHELF} to ~/.gemini/config/skills?`];
  if (plan.ids.some((id) => EXTENSION_PACK[id] === '3dscenes')) parts.push(BLENDER_NOTE);
  if (plan.moves.length) parts.push(`Your own copy of ${plan.moves.join(', ')} moves whole into ~/.gemini/extension-backups; nothing is deleted.`);
  if (plan.leftOut.length) parts.push(`Left out, because agy would load the other skill first: ${plan.leftOut.join('; ')}.`);
  return parts.join(' ');
}

/**
 * Decides, before the install writes its next-session notice, whether the terminal answers the question itself.
 * `asks`: a person will be asked at the end. `quiet`: the agent has nothing to add in its next session.
 */
export function offerStance({ env, cwd, interactive, ask, data }) {
  const plan = packPlan(extensionPaths(env, cwd));
  const declined = offerDeclined(data);
  const asks = Boolean(interactive && ask && !declined && plan.ids.length);
  return { plan, declined, asks, quiet: !plan.ids.length || declined || asks };
}

/** The end of install and update. Returns an exit code: 0, or 1 when the person said yes and the pack failed. */
export async function offerPack({ env, cwd, flags, ask, interactive, print, cards, data, version, stance }) {
  const { plan, declined } = stance;
  if (!plan.ids.length) return 0;
  const say = (line) => (cards ? cards.say(line) : print(line));
  if (!interactive || !ask) {
    say(`LitFamily extensions (${plan.ids.length} optional skills, not installed): ${PACK_COMMAND} shows the plan and adds them with --yes.`);
    return 0;
  }
  if (declined) return 0;
  const body = question(plan);
  const yes = await ask(`${body} [y/N] `, { tag: 'LIT EXT', title: 'Extensions', note: body, yes: 'add', no: 'skip' });
  if (!yes) {
    rememberNo(data, version);
    say(`Skipped. Add them any time with: ${PACK_COMMAND}`);
    return 0;
  }
  const lines = [];
  const code = await extensions({ env, cwd, args: ['install', ...plan.ids], flags: { yes: true, ...(flags.from ? { from: flags.from } : {}) }, print: (line) => lines.push(line) });
  for (const line of lines) say(line);
  if (code) say(`The extensions were not installed. LitGravity itself is installed and works on its own. Try again with: ${PACK_COMMAND} --yes`);
  return code ? 1 : 0;
}
