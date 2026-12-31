// The LIT card in Tern's agy chats (plugin/tern): `litgravity tern install|remove|status`, the one question at the end of
// `install` and `update`, and uninstall's part. Tern itself copies and deletes the plugin (`tern plugin install|remove`);
// LitGravity changes no Tern setting. The record in LitGravity's data folder holds the hashes of what Tern put in place,
// written only after Tern succeeded. A plugin of the same name that does not match them is someone else's or was edited:
// it is named and left alone, and so is a linked one.
//
// A phone connected to this computer runs no plugin of it, but Tern hands it their style files. So a second small plugin
// (plugin/tern-phone) goes in with the first and carries the cards there. Its style file is a link to the sheet
// plugin/tern/phone.luau writes, because Tern starts all plugins again when a file inside its plugin folder changes.

import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, posix, win32 } from 'node:path';
import { pluginVersion, stateRoot } from '../plugin/hooks/lib/common.mjs';
import { litgravityData } from '../plugin/hooks/lib/extensions.mjs';
import { describeSpawn, resolveOnPath, runSync } from '../plugin/lib/host-exec.mjs';
import { PLUGIN_DIR, bundleHashes } from './bundle.mjs';
import { paths } from './paths.mjs';
import { writeFileAtomic } from './safe-write.mjs';

const ID = 'litgravity';
const PHONE = 'litgravity-phone';
const SHEET = 'phone.css';
const SOURCE = { [ID]: 'tern', [PHONE]: 'tern-phone' };
const APP = '/Applications/Tern.app/Contents/MacOS/tern';
const CLI = 'npx @litfamily/litgravity tern';
const WHAT = "The LIT card and the status line stand inside each agy chat in Tern: state, stages, plan, helpers and skills above the input; model, context, limits, branch and your last request below it. A list below Tern's side tabs shows all agy chats and their helpers. A phone connected to this computer shows them too.";
/** WHAT speaks of a phone, so a card that went in without that part says so. */
const phoneNote = (env) => (readRecord(env).phone ? '' : ' Its part for a phone could not be added, so it shows on this computer only (Windows needs Developer Mode for that part).');
export const TERN_USAGE = `litgravity tern install|remove|status: ${WHAT} install and remove show their plan and ask y/N; without a terminal they change nothing until --yes.`;

const recordFile = (env) => join(litgravityData(env), 'tern-bar.json');
function readRecord(env) {
  try { return JSON.parse(readFileSync(recordFile(env), 'utf8')) ?? {}; } catch { return {}; }
}
const writeRecord = (env, record) => writeFileAtomic(recordFile(env), `${JSON.stringify(record)}\n`);

const callTern = (env, bin, args) => runSync(bin, ['plugin', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 90_000 });

/** Where Tern installs itself. In WSL these are the Linux places: the card is not put into Tern for Windows from there. */
function ternPlaces(env, platform) {
  const { home } = paths(env, undefined, { platform });
  if (platform === 'win32') return [win32.join(env.LOCALAPPDATA || win32.join(home, 'AppData', 'Local'), 'Programs', 'Tern', 'tern.exe')];
  if (platform === 'darwin') return [APP, posix.join(home, APP)];
  return [posix.join(home, '.local/bin/tern'), posix.join(home, '.local/share/tern/build/tern')];
}

/** The files that may be Tern, best first. It only looks at the disk, so the help can ask it too. */
export function ternFiles(env, { platform = process.platform, isFile } = {}) {
  const files = env.LITGRAVITY_TERN_BIN ? [env.LITGRAVITY_TERN_BIN] : [resolveOnPath('tern', { env, platform, isFile }), ...ternPlaces(env, platform)];
  return [...new Set(files)].filter((file) => file && (isFile ?? existsSync)(file));
}

/** `{ bin, dir }`: the first `tern` that names its plugin folder (another program may carry the name), or null. */
export function findTern(env, ctx) {
  for (const bin of ternFiles(env, ctx)) {
    const r = runSync(bin, ['plugin', 'dir', '--json'], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10_000 });
    try {
      const { dir } = JSON.parse(r.stdout);
      if (r.status === 0 && isAbsolute(dir)) return { bin, dir };
    } catch { /* not Tern */ }
  }
  return null;
}

function idOf(folder) {
  try { return /^\s*id\s*=\s*["']([^"']*)["']/mu.exec(readFileSync(join(folder, 'plugin.toml'), 'utf8'))?.[1] ?? null; } catch { return null; }
}

const same = (a, b) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
};

/** What sits in Tern's plugin folder under `id`: absent, owned (it has the recorded `files`), or linked, edited or foreign with where it is. */
function inspect(dir, files, id = ID) {
  let names = [];
  try { names = readdirSync(dir); } catch { /* no plugin yet */ }
  const found = [];
  for (const name of names) {
    const at = join(dir, name);
    if (name === `${id}.path`) found.push({ state: 'linked', at });
    else if (!name.startsWith('.') && (name === id || idOf(at) === id)) {
      if (!lstatSync(at).isDirectory()) found.push({ state: lstatSync(at).isSymbolicLink() ? 'linked' : 'foreign', at });
      else {
        const now = bundleHashes(at);
        found.push({ state: !files ? 'foreign' : same(files, now) ? 'owned' : 'edited', at, files: now });
      }
    }
  }
  return found.find((f) => f.state !== 'owned') ?? found[0] ?? { state: 'absent', at: join(dir, id) };
}

const REFUSED = {
  linked: (at) => `a linked plugin named ${ID} is at ${at}`,
  foreign: (at) => `a plugin named ${ID} that LitGravity did not install is at ${at}`,
  edited: (at) => `the LIT card at ${at} was changed after it was installed`,
};
const refusal = ({ state, at }) => `LIT card for Tern: ${REFUSED[state](at)}. It is left as it is; to have LitGravity's own, take it out first with: tern plugin ${state === 'linked' ? 'unlink' : 'remove'} ${ID}`;

/** One of the packaged plugins, with `config` where it takes one, in a temp folder the caller's `use` gets. */
function staged(id, config, use) {
  const temp = mkdtempSync(join(tmpdir(), 'litgravity-tern-'));
  try {
    const dir = join(temp, id);
    cpSync(join(PLUGIN_DIR, SOURCE[id]), dir, { recursive: true });
    if (config) writeFileSync(join(dir, 'config.json'), `${JSON.stringify(config)}\n`);
    return use(dir, bundleHashes(dir));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const panes = (env) => join(stateRoot(env), 'tern');
const sheetFile = (env) => join(panes(env), SHEET);
/** What the first plugin reads: the hooks' folder and, with the second one in place, the sheet and the command that reloads it. */
const config = (env, bin, phone) => ({ dir: panes(env), release: pluginVersion(), ...(phone ? { phone: sheetFile(env), tern: bin } : {}) });

const linksTo = (path, target) => {
  try { return readlinkSync(path) === target; } catch { return false; }
};
/** Whether the phone's plugin is as this release puts it, or is one of the user's, which stays: then there is nothing to renew. */
function phoneSettled(env, dir, record) {
  const found = inspect(dir, record.phone, PHONE);
  if (found.state in REFUSED) return !record.phone;
  return found.state === 'owned' && linksTo(join(found.at, SHEET), sheetFile(env)) && staged(PHONE, null, (_dir, { [SHEET]: _sheet, ...files }) => same(files, found.files));
}
/** A null in the record: this release tried the phone's part and it cannot be here, as on a Windows account that may not make links. */
const phoneCannot = (dir, record) => record.phone === null && inspect(dir, null, PHONE).state === 'absent';
const isCurrent = (env, { bin, dir }, found, record) => (phoneCannot(dir, record) || phoneSettled(env, dir, record))
  && staged(ID, config(env, bin, record.phone), (_dir, files) => same(files, found.files));

const dropPhone = (env, bin, at) => { if (existsSync(at)) callTern(env, bin, ['remove', PHONE]); };

/** Puts the phone's plugin in. Its hashes (a link has none), or null where it cannot be: the card here goes in without it. */
function putPhone(env, { bin, dir }, record) {
  const found = inspect(dir, record.phone, PHONE);
  if (found.state in REFUSED) return null;
  if (phoneSettled(env, dir, record)) return record.phone;
  return staged(PHONE, null, (source, { [SHEET]: _sheet, ...files }) => {
    const at = join(dir, PHONE);
    const own = join(at, SHEET);
    try {
      if (callTern(env, bin, ['install', source, ...(found.state === 'owned' ? ['--force'] : [])]).status !== 0) throw new Error('refused');
      mkdirSync(panes(env), { recursive: true, mode: 0o700 });
      writeFileSync(sheetFile(env), readFileSync(own), { mode: 0o600 });
      rmSync(own);
      symlinkSync(sheetFile(env), own);
      return files;
    } catch {
      dropPhone(env, bin, at);
      return null;
    }
  });
}

// Looks again right before it acts, since a person may have answered in between. Null, or why it did not work.
function put(env, tern) {
  const { bin, dir } = tern;
  const record = readRecord(env);
  const found = inspect(dir, record.files);
  if (found.state in REFUSED) return refusal(found);
  const phone = putPhone(env, tern, record);
  return staged(ID, config(env, bin, phone), (source, files) => {
    const at = join(dir, ID);
    if (!same(files, found.files ?? {})) {
      const r = callTern(env, bin, ['install', source, ...(found.state === 'owned' ? ['--force'] : [])]);
      if (r.status !== 0) {
        if (phone && found.state === 'absent') dropPhone(env, bin, join(dir, PHONE));
        return `Tern did not install the LIT card: ${describeSpawn(r)}`;
      }
      if (!existsSync(at) || !same(files, bundleHashes(at))) return `Tern said it installed the LIT card, but ${at} does not hold it`;
    }
    writeRecord(env, { files, phone });
    return null;
  });
}

function takeOut(env, { bin, dir }) {
  const record = readRecord(env);
  const found = inspect(dir, record.files);
  if (found.state in REFUSED) return refusal(found);
  const ours = [];
  if (inspect(dir, record.phone, PHONE).state === 'owned') ours.push(PHONE);
  if (found.state === 'owned') ours.push(ID);
  for (const id of ours) {
    const r = callTern(env, bin, ['remove', id]);
    if (r.status !== 0) return `Tern did not remove the LIT card: ${describeSpawn(r)}`;
  }
  return null;
}

export async function ternBar({ env, args, flags = {}, print, interactive = false, ask }) {
  const verb = args[0] ?? 'status';
  if (!['install', 'remove', 'status'].includes(verb) || args.length > 1) {
    print(TERN_USAGE);
    return 2;
  }
  const tern = findTern(env);
  if (!tern) {
    print('LIT card for Tern: Tern was not found on PATH or in the folders it installs itself into.');
    return verb === 'status' ? 0 : 1;
  }
  const record = readRecord(env);
  const found = inspect(tern.dir, record.files);
  if (found.state in REFUSED) {
    print(refusal(found));
    return verb === 'status' ? 0 : 1;
  }
  const owned = found.state === 'owned';
  const current = owned && isCurrent(env, tern, found, record);
  if (verb === 'status') {
    print(`LIT card for Tern: ${!owned ? `not installed (add it: ${CLI} install)` : `installed at ${found.at}${current ? '' : ` from another release (renew it: ${CLI} install)`}`}`);
    return 0;
  }
  if (verb === 'install' ? current : !owned) {
    print(`LIT card for Tern: ${owned ? `already installed at ${found.at}` : 'not installed, nothing to remove'}.`);
    return 0;
  }
  print(verb === 'install' ? `${WHAT} Plan: ${tern.bin} plugin install puts it at ${found.at}, and the phone's part, ${PHONE}, beside it.` : `Plan: ${tern.bin} plugin remove ${ID} deletes ${found.at}, and the phone's part beside it goes too.`);
  if (flags.dryRun) return 0;
  if (!flags.yes) {
    if (!interactive || !ask) {
      print('Nothing changed: this shell has no terminal. Rerun with --yes.');
      return 0;
    }
    if (!(await ask(verb === 'install' ? 'Install now? [y/N] ' : 'Remove now? [y/N] '))) {
      print('Nothing changed.');
      return 0;
    }
  }
  const problem = verb === 'install' ? put(env, tern) : takeOut(env, tern);
  if (problem) {
    print(problem);
    return 1;
  }
  // Taking it out is a No to the question at the end of the next update.
  if (verb === 'remove') writeRecord(env, { declined: true });
  print(verb === 'install' ? `Installed. Open an agy chat in Tern to see it; take it out with: ${CLI} remove.${phoneNote(env)}` : 'Removed.');
  return 0;
}

/**
 * The end of install and update. With Tern here: renews our own copy without a question, asks once when there is none,
 * remembers a No. The product's --yes is no answer. Returns 1 only when the person said yes and it failed.
 */
export async function offerTern({ env, interactive, ask, say }) {
  const tern = findTern(env);
  if (!tern) return 0;
  const record = readRecord(env);
  const found = inspect(tern.dir, record.files);
  if (found.state in REFUSED) {
    say(refusal(found));
    return 0;
  }
  if (found.state === 'owned') {
    if (isCurrent(env, tern, found, record)) return 0;
    say(put(env, tern) ?? `LIT card for Tern: renewed at ${found.at}.`);
    return 0;
  }
  // A record without its copy: the person took it out in Tern.
  if (record.declined || record.files) return 0;
  if (!interactive || !ask) {
    say(`LIT card for agy chats in Tern (optional, not installed): ${CLI} install shows the plan and adds it with --yes.`);
    return 0;
  }
  const body = `Add the LIT card to Tern? ${WHAT} Tern copies it to ${found.at}.`;
  if (!(await ask(`${body} [y/N] `, { tag: 'LIT TERN', title: 'Tern', note: body, yes: 'add', no: 'skip' }))) {
    writeRecord(env, { declined: true });
    say(`Skipped. Add it any time with: ${CLI} install`);
    return 0;
  }
  const problem = put(env, tern);
  say(problem ? `${problem}. LitGravity itself is installed. Try again with: ${CLI} install` : `The LIT card is in Tern. Take it out with: ${CLI} remove.${phoneNote(env)}`);
  return problem ? 1 : 0;
}

/** For uninstall: null when LitGravity never put the card in Tern, else its plan row and `remove()`, null or a problem. */
export function ternLeft(env) {
  if (!readRecord(env).files) return null;
  const tern = findTern(env);
  const found = tern && inspect(tern.dir, readRecord(env).files);
  const ours = found?.state === 'owned';
  return {
    ours,
    line: !tern ? 'kept: Tern was not found' : ours ? `remove ${found.at}` : found.state === 'absent' ? 'absent' : `keep ${found.at} (${found.state})`,
    remove() {
      const problem = ours ? takeOut(env, tern) : null;
      if (!problem && (ours || found?.state === 'absent')) rmSync(recordFile(env), { force: true });
      return problem;
    },
  };
}
