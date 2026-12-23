import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { homedir } from 'node:os';
import { MOVED_SKILLS, EXTENSIONS_CLI } from './routes.mjs';

// The file-making skills are LitFamily extensions on the wjgoarxiv-skills shelf. At the end of an interactive install
// or update the terminal asks one y/N (lib/extension-offer.mjs). When nobody was asked there (no terminal, or --yes
// in a script), the installer leaves a flag; the next real SessionStart hands the model this notice once and clears the
// flag, and the model asks the same one y/N.
export const EXTENSION_SHELF = 'https://github.com/wjgoarxiv/wjgoarxiv-skills';

// The extension pack is the ten moved skills (each has a same-name stub in this plugin: MOVED_SKILLS) plus the 3D
// family, which was never in LitGravity and has no stub, route word or suggestion. Anything that lists, installs or
// counts the pack reads this table; only the stub and route code reads MOVED_SKILLS.
const THREE_D = ['3d-director', '3d-build', '3d-lookdev', '3d-assets', '3d-web', '3d-review', '3d-plant'];
export const EXTENSION_PACK = Object.freeze({ ...MOVED_SKILLS, ...Object.fromEntries(THREE_D.map((id) => [id, '3dscenes'])) });
export const PACK_IDS = Object.freeze(Object.keys(EXTENSION_PACK));
const FAMILY_WORDS = { decks: 'decks', documents: 'documents', sheets: 'sheets', figures: 'figures', design: 'design', 'video-covers': 'video covers', '3dscenes': '3D scenes' };
/** Reader words for the families of some ids, in pack order: "decks, documents, ... video covers, 3D scenes". */
export const packKinds = (ids = PACK_IDS) => [...new Set(ids.map((id) => FAMILY_WORDS[EXTENSION_PACK[id]]))].join(', ');
export const BLENDER_NOTE = 'Rendering 3D scenes needs Blender, which the pack does not install.';

export function litgravityData(env = process.env) {
  return join(isAbsolute(env.XDG_DATA_HOME ?? '') ? env.XDG_DATA_HOME : join(env.HOME || homedir(), '.local', 'share'), 'litgravity');
}

// Releases up to 0.1.8 cached their engines here. Nothing reads it now; the extensions keep their own cache.
export const oldRuntimeDir = (data) => join(data, 'runtime');
const flagFile = (data) => join(data, 'extensions-notice.json');

/** `findings`: how many things `extensions check` asked to act on when the notice was queued (0 or absent: none). */
function noticeParts(data, { findings = 0 } = {}) {
  const head = [
    'LitGravity is the LitFamily core for agy. It is complete and works on its own.',
    `The ${PACK_IDS.length} skills (${packKinds()}) are optional LitFamily extensions, kept on the extension shelf at ${EXTENSION_SHELF}. ${BLENDER_NOTE}`,
    `Once, in your first reply and after answering the user, ask one short y/N question in the user's language (the ask_question tool, or a plain typed y/N if it is missing): add the extensions now? Say what they add, that they are copied from the shelf into ~/.gemini/config/skills, and that a same-name skill of theirs is moved aside, never deleted. On an explicit yes run \`${EXTENSIONS_CLI} install --all --yes\` yourself (one skill: \`${EXTENSIONS_CLI} install <id> --yes\`; never add --allow-shadow without asking) and show its real output; on a failure say so and never call it installed. On no, or any answer that is not a clear yes, install nothing and do not ask again.`,
  ];
  const tail = [];
  if (findings > 0) {
    tail.push(`\`${EXTENSIONS_CLI} check\` found ${findings} thing${findings === 1 ? '' : 's'} to look at among the extension copies already on this machine (a duplicate, or a copy without a receipt). Nothing was changed; run it to see each one with its fix.`);
  }
  const runtime = oldRuntimeDir(data);
  if (existsSync(runtime)) {
    tail.push(`Earlier releases left their engines in ${runtime}. Nothing reads that folder now and the extensions keep their own, so you can delete it: rm -rf "${runtime}"`);
  }
  return { head, tail };
}

/** What the installer prints besides the offer: only the findings and leftovers. The by-hand lines live in docs/reference.md and the stubs. */
export function extensionNoticeTail(data, options) {
  return noticeParts(data, options).tail;
}

/** What SessionStart gives the model: the three summary lines (the last one is the y/N it asks) and the pointers. */
export function extensionNoticeForModel(data, options) {
  const { head, tail } = noticeParts(data, options);
  return [...head, ...tail];
}

export function queueExtensionNotice(data, version, { findings = 0 } = {}) {
  mkdirSync(data, { recursive: true });
  const tmp = `${flagFile(data)}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify({ version, queuedAt: new Date().toISOString(), shown: false, findings })}\n`);
  renameSync(tmp, flagFile(data));
  return flagFile(data);
}

/** The queued notice's options once per queued notice (the first caller marks it shown), otherwise false. */
export function takeExtensionNotice(data) {
  try {
    const flag = JSON.parse(readFileSync(flagFile(data), 'utf8'));
    if (!flag || flag.shown !== false) return false;
    writeFileSync(flagFile(data), `${JSON.stringify({ ...flag, shown: true, shownAt: new Date().toISOString() })}\n`);
    return { findings: Number(flag.findings) || 0 };
  } catch {
    return false;
  }
}
