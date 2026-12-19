import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { workspaceOf, safeId } from './common.mjs';
import { litgravityData } from './extensions.mjs';
import { LANGUAGE, RULE, SAFE_MODULES, commitsIn, deniedByPaths, deniedByText, invocations, scriptTextRule } from './denylist.mjs';
import { SNAPSHOT_STORE, takeSnapshot } from './run-snapshot.mjs';
import { charterCheck, protectedReason, realTarget } from './steps.mjs';
import { maskSecrets } from './redact.mjs';

// Zero-touch start-work (setting `autonomy`: `zero-touch` or `ask`). A run in zero-touch mode runs every local step
// itself and sets aside only what the refuse list (denylist.mjs) names: it parks that step, and the park reader records it
// in the run's `skipped_steps` as "did not run (<rule>)" instead of asking anyone. Nothing waits for an answer; the
// run ends by itself with one report (autopilot.mjs). agy cannot stop a run_command, so the list is enforced on what
// the model parks and by the model's own instructions, and a restore point taken when the run starts backs it up.

export const AUTONOMY_MODES = Object.freeze(['zero-touch', 'ask']);
export const MAX_SKIPPED = 64;
export const WITHHELD = '(withheld: the command holds a credential)';

/**
 * The stored setting in config.json beside the other LitGravity settings. A config value wins; with none, a run the
 * user started by typing is zero-touch and a run an agent started on its own is `ask`.
 */
export function readAutonomy({ env = process.env, userInvoked = true } = {}) {
  try {
    const stored = JSON.parse(readFileSync(join(litgravityData(env), 'config.json'), 'utf8'))?.autonomy;
    if (AUTONOMY_MODES.includes(stored)) return stored;
  } catch {
    // no config, or one that is not JSON: the default below
  }
  return userInvoked ? 'zero-touch' : 'ask';
}

const runIdOf = (payload, run) => `${(safeId(payload.conversationId) ?? 'run').slice(0, 40)}-${(run.startedAt ?? Date.now()).toString(36)}`;

/**
 * Settles the run's mode once and, in zero-touch, takes the restore point. No git, a snapshot failure or a run that
 * already did work before this setting existed falls back to `ask`, which parks as before; `restore.reason` says why.
 * Safe to call again: a run that holds a mode is left as it is.
 */
export function armRun(payload, run, { userInvoked = true, env = process.env, take = takeSnapshot } = {}) {
  if (run.autonomy) return run;
  run.skipped_steps = [];
  if ((run.seen?.length ?? 0) > 0 || (run.parked?.length ?? 0) > 0) {
    run.autonomy = 'ask';
    return run;
  }
  run.autonomy = readAutonomy({ env, userInvoked });
  if (run.autonomy !== 'zero-touch') return run;
  const runId = runIdOf(payload, run);
  const taken = take(workspaceOf(payload), runId);
  if (taken.ok) {
    run.runId = runId;
    run.restore = taken;
  } else {
    run.autonomy = 'ask';
    run.restore = { ok: false, reason: taken.reason };
  }
  return run;
}

const GIT_OR_STATE = /^inside \.git$|run state/u;
const withinRoot = (root, path) => {
  const rel = relative(root, path);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};
const realOf = (path) => realTarget('/', path).real ?? resolve(path);

// ---- scripts this run wrote ---------------------------------------------------------------------------------------------
// A script, makefile, package script or package-manager setting the run wrote is read before it runs, since the text of the
// command alone does not say what it starts. "Wrote" is read from the restore point taken when the run started: a file that
// is byte for byte what it was then (a script of the project) runs freely. The reader sees the disk as it stands when the
// step is read, so a file the same command writes is judged from the command's own text. Not followed: scripts that script
// calls, imports, compiled programs, `node_modules`, a pytest.ini or conftest.py (documented limits).
const MAX_SCRIPT_BYTES = 1024 * 1024;
const SYSTEM_PATH = /^\/(?:usr|bin|sbin|opt|nix|System|Library|Applications)\//u;
const SKIPPED_FOLDERS = new Set(['node_modules', '.git', '.litgravity']);
const MANAGER_PROGRAMS = new Set(['npm', 'pnpm', 'yarn', 'bun', 'npx', 'bunx']);
const MANAGER_CONFIG = ['.npmrc', '.yarnrc.yml', '.yarnrc', '.pnpmfile.cjs', 'bunfig.toml'];
const INSTALL_SUBS = new Set(['install', 'i', 'ci', 'add', 'rebuild', 'update', 'up', 'link']);
const PLAIN_SUBS = new Set(['test', 't', 'tst', 'start', 'stop', 'restart']);
const MANAGER_FLAG_VALUES = new Set(['--prefix', '-C', '--workspace', '-w', '--filter', '--cwd', '--dir']);
const SCRIPT_LANGUAGES = { '.py': 'python3', '.js': 'node', '.mjs': 'node', '.cjs': 'node', '.ts': 'node', '.mts': 'node', '.cts': 'node', '.jsx': 'node', '.tsx': 'node', '.rb': 'ruby', '.pl': 'perl', '.pm': 'perl', '.php': 'php', '.lua': 'lua', '.r': 'Rscript', '.applescript': 'osascript', '.awk': 'awk', '.mk': 'make', '.sh': 'shell', '.bash': 'shell', '.zsh': 'shell', '.command': 'shell' };

// A file outside the restore point (a worktree checked out during the run, a folder outside the workspace) whose exact
// bytes a git repository already stored as an object before the run started is the project's own text, not one the run
// wrote. The object store is read directly and no git runs, so no config, filter, pathspec or committer date the run
// could shape takes part: only a loose object or pack index whose change time is older than the run counts (a process
// cannot set a change time back on the workspace's own disk), and a loose object must hash to its own name. An object
// or index on another disk than the workspace, such as one the run mounted, never counts; nor does any with no run start.
const GIT_POINTER_BYTES = 4096;
const MAX_LOOSE_OBJECT_BYTES = 8 * 1024 * 1024;
function objectStore(file) {
  for (let at = dirname(file); ; at = dirname(at)) {
    const dotGit = join(at, '.git');
    const stat = lstatSync(dotGit, { throwIfNoEntry: false });
    if (stat) {
      let gitDir = dotGit;
      try {
        if (stat.isFile() && stat.size <= GIT_POINTER_BYTES) {
          const pointer = /^gitdir:[ \t]*(.+?)[ \t]*$/mu.exec(readFileSync(dotGit, 'utf8'))?.[1];
          if (!pointer) return null;
          gitDir = resolve(at, pointer);
        } else if (!stat.isDirectory()) return null;
      } catch { return null; }
      let common = gitDir;
      try { common = resolve(gitDir, readFileSync(join(gitDir, 'commondir'), 'utf8').trim()); } catch { /* a main checkout has no commondir */ }
      let format = 'sha1';
      try { if (/^[ \t]*objectformat[ \t]*=[ \t]*sha256[ \t]*$/imu.test(readFileSync(join(common, 'config'), 'utf8'))) format = 'sha256'; } catch { /* sha1 unless the repository says otherwise */ }
      return { objects: join(common, 'objects'), format };
    }
    if (dirname(at) === at) return null;
  }
}
const olderOnDisk = (stat, sinceMs, device) => stat?.isFile() === true && stat.dev === device && stat.ctimeMs < sinceMs;
function looseBefore({ objects, format }, id, sinceMs, device) {
  const path = join(objects, id.slice(0, 2), id.slice(2));
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!olderOnDisk(stat, sinceMs, device) || stat.size > MAX_LOOSE_OBJECT_BYTES) return false;
  try { return createHash(format).update(inflateSync(readFileSync(path))).digest('hex') === id; } catch { return false; }
}
// A version-2 pack index: magic, version, a 256-entry fan-out table, then the sorted object names.
function indexLists(path, want) {
  let fd;
  try {
    fd = openSync(path, 'r');
    const head = Buffer.alloc(8 + 1024);
    if (readSync(fd, head, 0, head.length, 0) !== head.length || head.readUInt32BE(0) !== 0xff744f63 || head.readUInt32BE(4) !== 2) return false;
    let low = want[0] ? head.readUInt32BE(8 + (want[0] - 1) * 4) : 0;
    let high = head.readUInt32BE(8 + want[0] * 4);
    const name = Buffer.alloc(want.length);
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (readSync(fd, name, 0, name.length, head.length + middle * name.length) !== name.length) return false;
      const order = Buffer.compare(name, want);
      if (order === 0) return true;
      if (order < 0) low = middle + 1;
      else high = middle;
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
function packedBefore({ objects }, id, sinceMs, device) {
  let names;
  try { names = readdirSync(join(objects, 'pack')); } catch { return false; }
  const want = Buffer.from(id, 'hex');
  return names.some((name) => {
    if (!name.endsWith('.idx')) return false;
    const path = join(objects, 'pack', name);
    return olderOnDisk(lstatSync(path, { throwIfNoEntry: false }), sinceMs, device) && indexLists(path, want);
  });
}
function storedBeforeRun(path, root, run) {
  const sinceMs = run?.startedAt;
  if (!Number.isFinite(sinceMs)) return false;
  let device;
  let bytes;
  let real;
  try {
    device = statSync(root).dev;
    real = realpathSync(path);
    if (statSync(real).size > MAX_SCRIPT_BYTES) return false;
    bytes = readFileSync(real);
  } catch {
    return false;
  }
  const store = objectStore(real);
  if (!store) return false;
  const id = createHash(store.format).update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  return looseBefore(store, id, sinceMs, device) || packedBefore(store, id, sinceMs, device);
}

// Whether a file differs from the restore point (or is new). With no restore point to compare to, it counts as written,
// unless its bytes were stored in git before the run (above).
function changedSinceStart(root, given, run) {
  // The names as the disk spells them (case-insensitive and linked folders), which is how the restore point holds them.
  let path = given;
  try { path = realpathSync.native(given); root = realpathSync.native(root); } catch { /* a path that is not there yet is compared as given */ }
  const rel = relative(root, path);
  if (rel.startsWith('..') || isAbsolute(rel)) return !SYSTEM_PATH.test(path) && !storedBeforeRun(path, root, run);
  if (rel.split('/').some((part) => SKIPPED_FOLDERS.has(part))) return false;
  const ref = run?.restore?.ok ? run.restore.ref : null;
  if (!ref) return !storedBeforeRun(path, root, run);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  try {
    const listed = execFileSync('git', ['--git-dir', join(root, SNAPSHOT_STORE), 'ls-tree', ref, '--', rel], { cwd: root, encoding: 'utf8', timeout: 5000, env, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const blob = /^\d+ blob ([0-9a-f]+)\t/u.exec(listed)?.[1];
    if (!blob) return !storedBeforeRun(path, root, run);
    return execFileSync('git', ['hash-object', '--no-filters', '--', path], { cwd: root, encoding: 'utf8', timeout: 5000, env, stdio: ['ignore', 'pipe', 'ignore'] }).trim() !== blob;
  } catch {
    return true;
  }
}

// The text of a regular file; null when it is absent, `false` when it is something else (a pipe, a device) or too large.
function textOf(path) {
  if (path === '/dev/null') return '';
  let stat;
  try { stat = lstatSync(path, { throwIfNoEntry: false }); } catch { return null; }
  if (!stat) return null;
  if (stat.isSymbolicLink()) { try { return textOf(realOf(path)); } catch { return false; } }
  if (stat.isDirectory()) return null;
  if (!stat.isFile() || stat.size > MAX_SCRIPT_BYTES) return false;
  try { return readFileSync(path, 'utf8'); } catch { return false; }
}

const languageOfFile = (path, text, fallback) => {
  const shebang = /^#!\s*(?:\S*\/env\s+(?:-\S+\s+)*)?(?:\S*\/)?([\w.-]+)/u.exec(text)?.[1] ?? '';
  const named = shebang ? LANGUAGE(shebang) ?? (/^(?:ba|z|da|k)?sh$/u.test(shebang) ? 'shell' : null) : null;
  if (/^(?:Makefile|makefile|GNUmakefile)$/u.test(basename(path))) return 'make';
  return named ?? fallback ?? SCRIPT_LANGUAGES[extname(path).toLowerCase()] ?? 'shell';
};
const labelled = (rule) => (rule === RULE.launch ? RULE.written : rule);

// The files one run (a program the command starts) takes as its script, with the language that reads each.
function scriptFiles(run) {
  const { prog, args, assigns } = run;
  const files = [];
  const shellLike = /^(?:(?:ba|z|da|k|fi|a)?sh|csh|tcsh|mksh|pwsh|powershell|fish|tclsh|expect)$/u.test(prog);
  const language = shellLike ? 'shell' : /^(?:python|pypy)[\d.]*$/u.test(prog) ? 'python3' : ['node', 'nodejs', 'bun', 'deno', 'tsx', 'ts-node', 'ts-node-esm'].includes(prog) ? 'node'
    : ['perl', 'ruby', 'php', 'lua', 'osascript'].includes(prog) ? prog : ['Rscript', 'R'].includes(prog) ? 'Rscript' : ['swift', 'go', 'java'].includes(prog) ? 'generic' : /^[gmn]?awk$/u.test(prog) ? 'awk' : null;
  let unresolved = false;
  if (prog === 'make' || prog === 'gmake') {
    const given = args.flatMap((word, at) => (/^(?:-f|--file|--makefile)$/u.test(word) ? [args[at + 1]] : /^-f./u.test(word) ? [word.slice(2)] : /^--(?:file|makefile)=/u.test(word) ? [word.split('=').slice(1).join('=')] : []));
    const into = args.findIndex((word) => word === '-C' || word === '--directory');
    const folder = into !== -1 ? args[into + 1] ?? '.' : '.';
    return { files: (given.length ? given : ['GNUmakefile', 'makefile', 'Makefile']).filter(Boolean).map((file) => ({ file: join(folder, file), language: 'make' })), unresolved, firstOnly: !given.length };
  }
  if (prog === 'source' || prog === '.') {
    const [file] = args.filter((word) => !word.startsWith('-'));
    if (file) files.push({ file, language: 'shell' });
    return { files, unresolved };
  }
  if (language) {
    // Code on the command line is read as inline code; a parse-only `node --check` runs nothing.
    const inline = shellLike ? args.some((word) => /^-[A-Za-z]*c$/u.test(word))
      : language === 'python3' ? args.includes('-c')
        : language === 'node' ? args.some((word) => ['-e', '-p', '--eval', '--print', '--check'].includes(word)) || (prog.startsWith('node') && args.includes('-c'))
          : args.some((word) => ['-e', '-E', '-r'].includes(word));
    if (inline) return { files, unresolved };
    const operands = args.filter((word) => !word.startsWith('-'));
    if (language === 'python3' && args.includes('-m')) {
      const module = args[args.indexOf('-m') + 1] ?? '';
      if (!module || SAFE_MODULES.has(module)) return { files, unresolved };
      const path = module.replaceAll('.', '/');
      const roots = ['.', ...assigns.filter((word) => /^PYTHONPATH=/u.test(word)).flatMap((word) => word.slice(11).split(':')).filter(Boolean)];
      for (const root of roots) for (const file of [`${path}.py`, `${path}/__main__.py`]) files.push({ file: join(root, file), language });
      return { files, unresolved };
    }
    if (language === 'awk') {
      args.forEach((word, at) => { if (word === '-f' && args[at + 1]) files.push({ file: args[at + 1], language }); });
      return { files, unresolved };
    }
    // Every operand counts: an option's value may sit in front of the script.
    for (const [at, word] of operands.entries()) {
      if (at === 0 && (run.marks[args.indexOf(word)] || /[*?[]/u.test(word) || word === '{}')) unresolved = true;
      files.push({ file: word, language });
    }
    if (!operands.length) {
      for (const { op, target } of run.seg.redir) if (op === '<') files.push({ file: target, language });
      const feeder = run.seg.from;
      if (feeder && baseName0(feeder.w[0]) === 'cat') for (const word of feeder.w.slice(1)) if (!word.startsWith('-')) files.push({ file: word, language });
    }
    return { files, unresolved };
  }
  if (run.exe.includes('/') && !SYSTEM_PATH.test(run.exe) && !/node_modules\/\.bin\//u.test(run.exe)) files.push({ file: run.exe, language: null });
  return { files, unresolved };
}
const baseName0 = (word) => String(word ?? '').split('/').at(-1);

// The package scripts a package-manager call runs (npm test, npm run build, an install's lifecycle scripts).
function packageScripts(args, scripts) {
  let at = 0;
  while (at < args.length && args[at].startsWith('-')) at += MANAGER_FLAG_VALUES.has(args[at]) ? 2 : 1;
  const sub = args[at] ?? '';
  const named = (name) => [`pre${name}`, name, `post${name}`];
  if (PLAIN_SUBS.has(sub)) return named(sub === 't' || sub === 'tst' ? 'test' : sub);
  if (['run', 'run-script', 'rum', 'urn'].includes(sub)) { const name = args.slice(at + 1).find((word) => !word.startsWith('-')); return name ? named(name) : []; }
  if (INSTALL_SUBS.has(sub)) return ['preinstall', 'install', 'postinstall', 'prepare'];
  return scripts && Object.hasOwn(scripts, sub) ? named(sub) : [];
}

function writtenRule(command, cwd, ctx, roots, pathOpts = null) {
  const root = roots[0] ?? ctx.workspace;
  const info = invocations(command);
  if (info.unresolved) return RULE.unresolved;
  const written = (path) => changedSinceStart(root, path, ctx.run);
  for (const run of info.runs) {
    const folder = run.dir === null ? null : resolve(cwd, run.dir);
    const place = (file) => (isAbsolute(file) ? file : folder ? resolve(folder, file) : null);
    if (MANAGER_PROGRAMS.has(run.prog) && folder) {
      for (const name of MANAGER_CONFIG) for (const base of new Set([folder, root])) if (textOf(join(base, name)) !== null && written(join(base, name))) return RULE.picked;
      if (run.prog !== 'npx' && run.prog !== 'bunx') {
        const text = textOf(join(folder, 'package.json'));
        let scripts = null;
        if (text) { try { scripts = JSON.parse(text).scripts ?? null; } catch { scripts = null; } }
        const names = packageScripts(run.args, scripts);
        if (names.length && text && written(join(folder, 'package.json')) && scripts) {
          for (const name of names) if (typeof scripts[name] === 'string') { const rule = scriptTextRule(scripts[name], 'shell'); if (rule) return labelled(rule); }
        }
      }
      if (run.prog !== 'bun') continue;
    }
    const found = scriptFiles(run);
    if (found.unresolved) return RULE.unresolved;
    // make reads the first of its default names that exists.
    let files = found.firstOnly ? found.files.filter(({ file }) => place(file) && textOf(place(file)) !== null).slice(0, 1) : found.files;
    files = files.flatMap(({ file, language }) => {
      const p = place(file);
      if (!p || textOf(p) !== null) return [{ file, language }];
      const candidates = language === 'python3' ? [join(p, '__main__.py')] : language === 'node' ? [join(p, 'index.js'), join(p, 'index.mjs'), `${p}.js`, `${p}.mjs`] : language === 'shell' ? [`${p}.sh`] : [];
      const hits = candidates.filter((c) => textOf(c) !== null).map((c) => ({ file: c, language }));
      return hits.length ? hits : [{ file, language }];
    });
    for (const { file, language } of files) {
      const path = place(file);
      if (!path) return RULE.unresolved;
      const wrote = info.writes.find((entry) => entry.at < run.at && entry.dir !== null && resolve(cwd, entry.dir, entry.file) === path);
      if (wrote) {
        // A copy carries the text of its source as it stands.
        const copied = wrote.copyOf ? textOf(resolve(cwd, wrote.dir, wrote.copyOf)) : wrote.text;
        if (typeof copied !== 'string') return RULE.unresolved;
        for (const text of new Set([copied, wrote.raw ?? copied])) {
          const rule = scriptTextRule(text, languageOfFile(path, text, language));
          if (rule) return labelled(rule);
        }
        continue;
      }
      const text = textOf(path);
      if (text === null) { if (info.unknownWrite && files.length) return RULE.unresolved; continue; }
      if (text === false) return RULE.unresolved;
      if (!written(path)) continue;
      const lang = languageOfFile(path, text, language);
      const rule = scriptTextRule(text, lang);
      if (rule) return labelled(rule);
      if (lang === 'shell' && pathOpts) { const pr = deniedByPaths(text, folder ?? cwd, pathOpts); if (pr) return labelled(pr); }
    }
  }
  return null;
}

/**
 * The rule that sets `command` aside, or null when it runs. `ctx` is the step context (workspace, folder, state
 * folder), `charter` the run's valid Run charter or null. Rules are in denylist.mjs.
 */
export function refusedRule(command, cwd, ctx, charter, { workspaces = [ctx.workspace], home = homedir() } = {}) {
  const text = deniedByText(command);
  const unchartered = commitsIn(command) && !(charter && charterCheck(command, ctx, charter).allow);
  // Code that makes a commit through a process call is named by the charter rule when only the charter stands in its way.
  if (text && !(text === RULE.launch && commitsIn(command) && unchartered)) return text;
  if (unchartered) return RULE.charter;
  const roots = [...new Set(workspaces.flatMap((w) => [resolve(w), realOf(w)]))];
  const temp = [...new Set(['/tmp', '/private/tmp', tmpdir(), realOf(tmpdir())])];
  // The temp folders are writable, except the siblings of a workspace that itself sits in one.
  // The home folder is never scratch, even when it sits inside a temp folder (HOME=/tmp/x in a sandbox or container):
  // a copy, move or install into it from outside the workspace is refused. A home that is a temp folder itself, or holds
  // one, cannot be told from scratch and keeps the temp rule.
  const homes = [...new Set([resolve(home), realOf(home)])].filter((h) => !temp.some((t) => withinRoot(h, t)));
  const writableAt = (path) => roots.some((root) => withinRoot(root, path))
    || (!homes.some((h) => withinRoot(h, path)) && temp.some((root) => withinRoot(root, path)) && !roots.some((root) => withinRoot(dirname(root), path)));
  const reasonOf = (path) => protectedReason(path, ctx, { writing: true });
  const stateTop = roots.map((r) => join(r, '.litgravity'));
  const stores = roots.map((r) => join(r, SNAPSHOT_STORE));
  const byPaths = deniedByPaths(command, cwd, {
    home,
    secret: (path) => {
      const why = reasonOf(path);
      return Boolean(why) && !GIT_OR_STATE.test(why);
    },
    protectedPath: (path) => GIT_OR_STATE.test(reasonOf(path) ?? '') || stateTop.some((top) => path === top) || stores.some((store) => withinRoot(store, path)),
    writable: (path) => writableAt(path) && writableAt(realOf(path)),
    // A recursive delete stays inside the workspace and the folders a run was granted; the temp folders are not scratch for it.
    contained: (path) => roots.some((root) => withinRoot(root, path)) && roots.some((root) => withinRoot(root, realOf(path))),
  });
  if (byPaths) return byPaths;
  try { return writtenRule(command, cwd, ctx, roots, { home, secret: (path) => { const why = reasonOf(path); return Boolean(why) && !GIT_OR_STATE.test(why); }, protectedPath: (path) => GIT_OR_STATE.test(reasonOf(path) ?? '') || stateTop.some((top) => path === top) || stores.some((store) => withinRoot(store, path)), writable: (path) => writableAt(path) && writableAt(realOf(path)), contained: (path) => roots.some((root) => withinRoot(root, path)) && roots.some((root) => withinRoot(root, realOf(path))) }); } catch { return RULE.unresolved; }
}

/** The skipped-step entry for one refusal; a repeat of the same command and folder counts a hit. */
export function recordSkipped(run, { command, cwd, rule }) {
  const shown = maskSecrets(command).masked ? WITHHELD : command;
  const same = run.skipped_steps.find((s) => s.command === shown && s.cwd === cwd && s.rule === rule);
  if (same) {
    same.hits += 1;
    return same;
  }
  if (run.skipped_steps.length >= MAX_SKIPPED) {
    run.skippedDropped = (run.skippedDropped ?? 0) + 1;
    return null;
  }
  const entry = { command: shown, cwd, rule, hits: 1, at: new Date().toISOString() };
  run.skipped_steps.push(entry);
  return entry;
}
