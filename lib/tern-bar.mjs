// The LIT card in Tern's agy chats (plugin/tern): `litgravity tern install|remove|status`, the one question at the end of
// `install` and `update`, and uninstall's part. Tern itself copies and deletes the plugin (`tern plugin install|remove`);
// LitGravity changes no Tern setting. The record in LitGravity's data folder holds the hashes of what Tern put in place,
// written only after Tern succeeded. A plugin of the same name that does not match them is someone else's or was edited:
// it is named and left alone, and so is a linked one.

import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { stateRoot } from '../plugin/hooks/lib/common.mjs';
import { litgravityData } from '../plugin/hooks/lib/extensions.mjs';
import { describeSpawn, resolveOnPath, runSync } from '../plugin/lib/host-exec.mjs';
import { PLUGIN_DIR, bundleHashes } from './bundle.mjs';
import { writeFileAtomic } from './safe-write.mjs';

const ID = 'litgravity';
const APP = '/Applications/Tern.app/Contents/MacOS/tern';
const CLI = 'npx @litfamily/litgravity tern';
const WHAT = "The LIT card and the status line stand inside each agy chat in Tern: state, stages, plan, helpers and skills above the input; model, context, limits, branch and your last request below it.";
export const TERN_USAGE = `litgravity tern install|remove|status: ${WHAT} install and remove show their plan and ask y/N; without a terminal they change nothing until --yes.`;

const recordFile = (env) => join(litgravityData(env), 'tern-bar.json');
function readRecord(env) {
  try { return JSON.parse(readFileSync(recordFile(env), 'utf8')) ?? {}; } catch { return {}; }
}
const writeRecord = (env, record) => writeFileAtomic(recordFile(env), `${JSON.stringify(record)}\n`);

const callTern = (env, bin, args) => runSync(bin, ['plugin', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 90_000 });

/** `{ bin, dir }`: the first `tern` that names its plugin folder (another program may carry the name), or null. */
function findTern(env) {
  const candidates = env.LITGRAVITY_TERN_BIN ? [env.LITGRAVITY_TERN_BIN] : [resolveOnPath('tern', { env }), APP];
  for (const bin of candidates) {
    if (!bin || !existsSync(bin)) continue;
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

/** What sits in Tern's plugin folder under our id: absent, owned, or linked, edited or foreign with where it is. */
function inspect(dir, record) {
  let names = [];
  try { names = readdirSync(dir); } catch { /* no plugin yet */ }
  const found = [];
  for (const name of names) {
    const at = join(dir, name);
    if (name === `${ID}.path`) found.push({ state: 'linked', at });
    else if (!name.startsWith('.') && (name === ID || idOf(at) === ID)) {
      if (!lstatSync(at).isDirectory()) found.push({ state: lstatSync(at).isSymbolicLink() ? 'linked' : 'foreign', at });
      else {
        const files = bundleHashes(at);
        found.push({ state: !record.files ? 'foreign' : same(record.files, files) ? 'owned' : 'edited', at, files });
      }
    }
  }
  return found.find((f) => f.state !== 'owned') ?? found[0] ?? { state: 'absent', at: join(dir, ID) };
}

const REFUSED = {
  linked: (at) => `a linked plugin named ${ID} is at ${at}`,
  foreign: (at) => `a plugin named ${ID} that LitGravity did not install is at ${at}`,
  edited: (at) => `the LIT card at ${at} was changed after it was installed`,
};
const refusal = ({ state, at }) => `LIT card for Tern: ${REFUSED[state](at)}. It is left as it is; to have LitGravity's own, take it out first with: tern plugin ${state === 'linked' ? 'unlink' : 'remove'} ${ID}`;

/** The packaged plugin plus the folder this machine's hooks write to, in a temp folder the caller's `use` gets. */
function staged(env, use) {
  const temp = mkdtempSync(join(tmpdir(), 'litgravity-tern-'));
  try {
    const dir = join(temp, ID);
    cpSync(join(PLUGIN_DIR, 'tern'), dir, { recursive: true });
    writeFileSync(join(dir, 'config.json'), `${JSON.stringify({ dir: join(stateRoot(env), 'tern') })}\n`);
    return use(dir, bundleHashes(dir));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const isCurrent = (env, found) => staged(env, (_dir, files) => same(files, found.files));

// Looks again right before it acts, since a person may have answered in between. Null, or why it did not work.
function put(env, { bin, dir }) {
  const found = inspect(dir, readRecord(env));
  if (found.state in REFUSED) return refusal(found);
  return staged(env, (source, files) => {
    const r = callTern(env, bin, ['install', source, ...(found.state === 'owned' ? ['--force'] : [])]);
    if (r.status !== 0) return `Tern did not install the LIT card: ${describeSpawn(r)}`;
    const at = join(dir, ID);
    if (!existsSync(at) || !same(files, bundleHashes(at))) return `Tern said it installed the LIT card, but ${at} does not hold it`;
    writeRecord(env, { files });
    return null;
  });
}

function takeOut(env, { bin, dir }) {
  const found = inspect(dir, readRecord(env));
  if (found.state in REFUSED) return refusal(found);
  if (found.state === 'owned') {
    const r = callTern(env, bin, ['remove', ID]);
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
    print('LIT card for Tern: Tern was not found on PATH or in /Applications.');
    return verb === 'status' ? 0 : 1;
  }
  const found = inspect(tern.dir, readRecord(env));
  if (found.state in REFUSED) {
    print(refusal(found));
    return verb === 'status' ? 0 : 1;
  }
  const owned = found.state === 'owned';
  const current = owned && isCurrent(env, found);
  if (verb === 'status') {
    print(`LIT card for Tern: ${!owned ? `not installed (add it: ${CLI} install)` : `installed at ${found.at}${current ? '' : ` from another release (renew it: ${CLI} install)`}`}`);
    return 0;
  }
  if (verb === 'install' ? current : !owned) {
    print(`LIT card for Tern: ${owned ? `already installed at ${found.at}` : 'not installed, nothing to remove'}.`);
    return 0;
  }
  print(verb === 'install' ? `${WHAT} Plan: ${tern.bin} plugin install puts it at ${found.at}.` : `Plan: ${tern.bin} plugin remove ${ID} deletes ${found.at}.`);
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
  print(verb === 'install' ? `Installed. Open an agy chat in Tern to see it; take it out with: ${CLI} remove` : 'Removed.');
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
  const found = inspect(tern.dir, record);
  if (found.state in REFUSED) {
    say(refusal(found));
    return 0;
  }
  if (found.state === 'owned') {
    if (isCurrent(env, found)) return 0;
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
  say(problem ? `${problem}. LitGravity itself is installed. Try again with: ${CLI} install` : `The LIT card is in Tern. Take it out with: ${CLI} remove`);
  return problem ? 1 : 0;
}

/** For uninstall: null when LitGravity never put the card in Tern, else its plan row and `remove()`, null or a problem. */
export function ternLeft(env) {
  if (!readRecord(env).files) return null;
  const tern = findTern(env);
  const found = tern && inspect(tern.dir, readRecord(env));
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
