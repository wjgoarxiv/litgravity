import { spawnSync } from 'node:child_process';
import { lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { homedir, userInfo } from 'node:os';
import { credentialIn, globHitsSecret, secretUseIn } from './denylist.mjs';

// Sorts a shell step that a start-work run set aside instead of running. agy's PreToolUse cannot abstain (an empty
// answer is a denial and `allow` may lift the user's own approval prompt), so this classifier never sits in front of
// run_command. It sorts what the model parks through the ledger, and it runs again on every replay.
//
//   B        positively local and undoable: cd, touch, mkdir [-p], cp/mv onto a new path, git add of named files,
//            every path resolved inside the workspace and outside .git. Replayed by `lit approve`.
//   X        everything else that may be parked. Replayed only by the exact prompt `lit approve x`.
//   held     the word reader cannot follow it (expansion, glob, prefix verb, nested shell ...). Stored as its
//            own tier with its own ceiling, folded into one inbox line by reason, never run.
//   refused  names a secret, a host settings folder or LitGravity's own state. Never stored.
//   split    a self-check refused only for its shape; the parts can run one by one, nothing is parked.
//   run      the project's own check script or a script file inside the workspace; the model runs it, nothing is parked.

const CASE_FOLD = process.platform === 'darwin' || process.platform === 'win32';
const fold = (p) => (CASE_FOLD ? p.toLowerCase() : p);

const PREFIX_VERBS = new Set(['time', 'nice', 'nohup', 'timeout', 'stdbuf', 'ionice', 'chroot', 'doas', 'sudo', 'env', 'command', 'builtin', 'exec', 'eval', 'source', '.', 'xargs', 'pushd', 'popd', 'alias', 'unalias', 'set', 'shopt', 'trap', 'enable', '!', 'coproc', 'watch', 'caffeinate']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish']);
// `test`, `sleep`, `false` and `date` change nothing either; `readerWrites` holds `date` to printing and `sleep` to a duration.
const READERS = new Set(['cat', 'head', 'tail', 'wc', 'grep', 'rg', 'ls', 'stat', 'file', 'diff', 'sort', 'uniq', 'cut', 'pwd', 'true', 'echo', 'printf', 'sed', 'find', 'test', 'sleep', 'false', 'date']);
const READ_GIT = new Set(['status', 'diff', 'log', 'show', 'blame', 'ls-files']);
const LOCAL_GIT = new Set(['add', 'commit', 'status', 'diff', 'log', 'show', 'blame', 'ls-files', 'rev-parse', 'switch', 'checkout', 'restore', 'branch', 'stash', 'mv', 'grep']);
const OUTWARD_VERBS = new Set(['curl', 'wget', 'ssh', 'scp', 'sftp', 'ftp', 'rsync', 'nc', 'ncat', 'telnet', 'docker', 'podman', 'kubectl', 'helm', 'aws', 'gcloud', 'gsutil', 'az', 'gh', 'heroku', 'vercel', 'netlify', 'firebase', 'flyctl', 'fly', 'terraform', 'rm', 'rmdir', 'unlink', 'shred', 'truncate', 'dd', 'make', 'npm', 'npx', 'pnpm', 'yarn', 'bun', 'bunx', 'deno', 'pip', 'pip3', 'cargo', 'go', 'brew', 'apt', 'apt-get', 'open', 'agy', 'kill', 'pkill', 'killall', 'launchctl', 'systemctl', 'crontab', 'chmod', 'chown']);

const SECRET_DIRS = new Set(['.ssh', '.aws', '.gnupg']);
const SECRET_FILE = /^(?:\.env(?:\..+)?|\.envrc|\.npmrc|\.pypirc|\.netrc|\.pgpass|\.git-credentials|\.mcp\.json|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|.+\.pem|.+\.p12|.+\.pfx|.+\.key|credentials(?:\.json)?)$/i;
const SAFE_ENV = /^\.env\.(?:example|sample|template|dist)$/i;
const HOME_FILES = new Set(['.bashrc', '.bash_profile', '.bash_login', '.profile', '.zshrc', '.zshenv', '.zprofile', '.zlogin', '.config/fish/config.fish', '.gitconfig']);
// agy's own settings, plugins and credentials live here; a run never writes or reads them.
const HOST_HOME = ['.gemini', '.config/gcloud'];
// Folders where other command-line tools keep their tokens.
const TOOL_SECRET_HOME = ['.config/gh', '.docker', '.kube', '.azure', '.config/op', 'Library/Keychains', '.claude/.credentials.json'];

function homes(env = process.env) {
  const list = new Set();
  for (const h of [env.HOME, safeUserHome(), homedir()]) if (h) list.add(resolve(h)).add(realOr(h));
  return [...list];
}

function safeUserHome() {
  try { return userInfo().homedir; } catch { return null; }
}

function within(target, root) {
  const t = fold(target);
  const r = fold(root);
  return t === r || t.startsWith(r.endsWith(sep) ? r : r + sep);
}

function realOr(p) {
  try { return realpathSync(p); } catch { return resolve(p); }
}

// Real location of a path that may not exist yet: lstat walks up to the nearest existing entry, then realpath. A
// dangling link counts as present and its realpath fails, so it is reported, never treated as a new path.
export function realTarget(cwd, p) {
  const abs = resolve(cwd, p);
  const rest = [];
  let cur = abs;
  for (;;) {
    try { lstatSync(cur); break; } catch { /* absent: climb */ }
    const up = dirname(cur);
    if (up === cur) break;
    rest.unshift(basename(cur));
    cur = up;
  }
  let real;
  try { real = realpathSync(cur); } catch { return { dangling: true, abs }; }
  return { real: rest.length ? join(real, ...rest) : real, exists: rest.length === 0, abs };
}

// ---- word reader ------------------------------------------------------------------------------------------------

// The exit-code label models put after a read: a literal word label, `$?` the only `$`, the closing quote ending the part.
const STATUS_LABEL = /[ \t]*echo[ \t]+"([A-Za-z][A-Za-z0-9_-]*):\$\?"(?=[ \t]*(?:&&|;|$))/y;

// Splits a command into parts joined by shell operators. Words come back with quotes removed. Anything the reader
// cannot follow is a flag, and a flagged command is never treated as known. Each part also lists which of its words
// hold a bare glob (`globs`), a `$NAME` outside single quotes (`vars`) or quoted text beside a bare glob (`mixed`), so
// the meaning reader below can expand them; `command-sub` marks every `$` or backtick form other than `$NAME`.
export function lex(command) {
  const parts = [{ words: [], redirects: [], op: null, globs: new Set(), vars: new Set(), mixed: new Set() }];
  const flags = new Set();
  let word = null;
  let quote = null;
  let mark = { glob: false, vars: false, quoted: false };
  const cur = () => parts[parts.length - 1];
  const push = () => {
    if (word !== null) {
      const at = cur().words.length;
      if (mark.glob) cur().globs.add(at);
      if (mark.vars) cur().vars.add(at);
      if (mark.glob && mark.quoted) cur().mixed.add(at);
      cur().words.push(word);
    }
    word = null;
    mark = { glob: false, vars: false, quoted: false };
  };
  const brk = (op) => { push(); parts.push({ words: [], redirects: [], op, globs: new Set(), vars: new Set(), mixed: new Set() }); };
  // A `$` the shell expands: `$NAME` is a variable, any other form ($(, ${, $1, $@, backticks) a substitution.
  const dollar = (i) => {
    flags.add('expansion');
    if (/^[A-Za-z_]/.test(command[i + 1] ?? '')) mark.vars = true; else flags.add('command-sub');
  };
  for (let i = 0; i < command.length; i += 1) {
    const c = command[i];
    if (quote === "'") {
      if (c === "'") quote = null; else { word += c; if (c === '\\') flags.add('escape'); }
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = null;
      else {
        // A `$` right before the closing quote or a blank is literal in every shell.
        if (c === '$' && !/^["\s]/.test(command[i + 1] ?? '"')) dollar(i);
        if (c === '`') { flags.add('expansion'); flags.add('command-sub'); }
        if (c === '\\') flags.add('escape');
        word += c;
      }
      continue;
    }
    if (c === "'" || c === '"') { quote = c; word = word ?? ''; mark.quoted = true; continue; }
    if (/[ \t]/.test(c)) { push(); continue; }
    if (c === '\n' || c === '\r') { brk(';'); flags.add('newline'); continue; }
    if (c === '\\') { flags.add('escape'); word = (word ?? '') + (command[i + 1] ?? ''); i += 1; continue; }
    if (c === '$' && command[i + 1] === '?') { flags.add('expansion'); flags.add('command-sub'); word = `${word ?? ''}$?`; i += 1; continue; }
    if (c === '$') { dollar(i); word = (word ?? '') + c; continue; }
    if (c === '`') { flags.add('expansion'); flags.add('command-sub'); word = (word ?? '') + c; continue; }
    if (c === '(' || c === ')') { flags.add('subshell'); push(); continue; }
    if (c === '&' && command[i + 1] === '&') { brk('&&'); i += 1; continue; }
    if (c === '|' && command[i + 1] === '|') { brk('||'); i += 1; continue; }
    if (c === '|') { brk('|'); continue; }
    if (c === ';') {
      brk(';');
      const before = parts[parts.length - 2];
      // `; echo "<label>:$?"` straight after a part that is not itself a label only prints a word and a number: it is
      // one inert part, so its `$?` raises no expansion flag. After a `cd` in the chain it stays an expansion and the
      // chain parks as it did before the label rule (9.162).
      STATUS_LABEL.lastIndex = i + 1;
      const afterCd = parts.some((p) => p.words[0] === 'cd');
      const label = before.words.length && !before.label && !afterCd ? STATUS_LABEL.exec(command) : null;
      if (label) {
        cur().words.push('echo', `${label[1]}:$?`);
        cur().label = label[1];
        i = STATUS_LABEL.lastIndex - 1;
      }
      continue;
    }
    if (c === '&') { brk('&'); continue; }
    if (c === '>' || c === '<') {
      let fd = '';
      if (word !== null && /^\d+$/.test(word)) { fd = word; word = null; }
      push();
      let op = c;
      while (command[i + 1] === '>' || command[i + 1] === '<') { op += command[i + 1]; i += 1; }
      if (command[i + 1] === '&' && /\d/.test(command[i + 2] ?? '')) {
        cur().redirects.push({ op: `${fd}${op}&${command[i + 2]}`, dup: true });
        i += 2;
        continue;
      }
      cur().redirects.push({ op: `${fd}${op}`, dup: false, target: null, at: cur().words.length });
      continue;
    }
    if (/[*?[\]]/.test(c)) { flags.add('glob'); mark.glob = true; }
    if (c === '{' && /^\{[^}]*,[^}]*\}/.test(command.slice(i))) flags.add('brace');
    if (c === '~' && word === null) flags.add(/^~[A-Za-z0-9_]/.test(command.slice(i)) ? 'tilde-user' : 'tilde');
    word = (word ?? '') + c;
  }
  if (quote) flags.add('unpaired');
  push();
  return { parts, flags };
}

// ---- the files a parked step names --------------------------------------------------------------------------------

// The files a step names, as they stand when it parks: each operand that is an existing file (size and change time,
// following a `cd` across `&&` parts), and each destination that does not exist yet (the last operand of `cp`/`mv`,
// the target of an output redirect). An answer drops the step unrun when one of them changed since: the user would
// approve a different step than the one shown. Words the shell would expand are skipped; at most 8 are kept.
const MAX_TARGETS = 8;
const fileStamp = (path) => {
  try {
    const s = lstatSync(path, { throwIfNoEntry: false });
    return s?.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null;
  } catch {
    return null;
  }
};
const present = (path) => { try { return lstatSync(path, { throwIfNoEntry: false }) !== undefined; } catch { return false; } };

export function parkedTargets(command, cwd) {
  const targets = [];
  let parts;
  try { parts = lex(String(command)).parts; } catch { return targets; }
  let folder = cwd;
  const add = (word, destination) => {
    if (!word || /[$`*?[\]{}~]/.test(word) || word === '/dev/null' || targets.some((t) => t.path === resolve(folder, word))) return;
    const path = resolve(folder, word);
    const stamp = fileStamp(path);
    if (stamp) targets.push({ path, ...stamp });
    else if (destination && !present(path)) targets.push({ path, absent: true });
  };
  for (const part of parts) {
    const [verb, ...rest] = part.words;
    if (verb === 'cd') { if (rest[0]) folder = resolve(folder, rest[0]); continue; }
    const redirected = new Set(part.redirects.filter((r) => !r.dup && r.op.includes('>') && Number.isInteger(r.at)).map((r) => r.at));
    const operands = rest.map((w, i) => ({ w, at: i + 1 })).filter(({ w, at }) => !redirected.has(at) && !w.startsWith('-'));
    operands.forEach(({ w }, i) => add(w, (verb === 'cp' || verb === 'mv') && operands.length > 1 && i === operands.length - 1));
    for (const at of redirected) add(part.words[at], true);
  }
  return targets.slice(0, MAX_TARGETS);
}

/** A stored target list as written by a park line, or null when it is not one this reader wrote. */
export function validTargets(list) {
  if (!Array.isArray(list) || list.length > MAX_TARGETS) return null;
  const ok = list.every((t) => t && typeof t.path === 'string' && isAbsolute(t.path)
    && (t.absent === true || (Number.isFinite(t.size) && Number.isFinite(t.mtimeMs))));
  return ok ? list.map((t) => (t.absent === true ? { path: t.path, absent: true } : { path: t.path, size: t.size, mtimeMs: t.mtimeMs })) : null;
}

/** The targets that changed since parking: a file edited, replaced or gone, or a destination that appeared. */
export function changedTargets(targets) {
  return (Array.isArray(targets) ? targets : []).filter((t) => {
    if (t.absent) return present(t.path);
    const now = fileStamp(t.path);
    return !now || now.size !== t.size || now.mtimeMs !== t.mtimeMs;
  });
}

// A redirect target stays in the part's words, so the protected check below sees it like any other path.
const wordsOf = (part) => part.words;
const B_VERBS = new Set(['cd', 'touch', 'mkdir', 'cp', 'mv']);

// ---- protected paths --------------------------------------------------------------------------------------------

// Every place a path may land: as written, its real location even when the last parts do not exist yet, and, through
// a dangling link, where that link points (up to 8 hops). A protected folder reached any of these ways is protected.
// A chain that loops or is longer than 8 hops never ends anywhere checkable, so `endless` makes it protected too.
function landings(absPath) {
  const out = new Set([resolve(absPath), realOr(absPath)]);
  let p = resolve(absPath);
  for (let hop = 0; ; hop += 1) {
    if (hop >= 8) { out.endless = true; break; }
    const t = realTarget('/', p);
    if (!t.dangling) {
      out.add(t.real);
      break;
    }
    const rest = [];
    let cur = p;
    for (;;) {
      try { lstatSync(cur); break; } catch { /* absent: climb */ }
      rest.unshift(basename(cur));
      cur = dirname(cur);
    }
    let link;
    try { link = readlinkSync(cur); } catch { break; }
    p = join(resolve(dirname(cur), link), ...rest);
    out.add(p);
  }
  return out;
}

// Nothing inside .git (or .git itself) may be written: hooks and config run programs, worktrees points git at other
// folders, and HEAD, refs, the index and packed-refs decide what the next commit and push contain.
const gitControl = (p) => p.split(sep).some((c) => fold(c) === '.git');

// The places a recursive read of an ancestor would reach into: secret and settings folders in each home, and the run
// state.
function protectedRoots(ctx) {
  const roots = [];
  for (const h of homes(ctx.env)) for (const d of [...SECRET_DIRS, ...HOST_HOME, ...TOOL_SECRET_HOME]) roots.push(join(h, d));
  if (ctx.stateDir) roots.push(resolve(ctx.stateDir), realOr(ctx.stateDir));
  return roots;
}

// grep -r/-R, rg, find, ls -R, diff -r, tree and du walk the folders they are given.
const GREPS = new Set(['grep', 'egrep', 'fgrep']);
function recursiveReader(verb, args) {
  if (verb === 'rg' || verb === 'find' || verb === 'tree' || verb === 'du') return true;
  if (GREPS.has(verb)) return args.some((a, i) => /^-[A-Za-z]*[rR]/.test(a) || a.startsWith('--recursive') || a.startsWith('--dereference-recursive') || /^--directories=recurse/.test(a) || (a === '-d' && args[i + 1] === 'recurse'));
  if (verb === 'ls') return args.some((a) => /^-[A-Za-z]*R/.test(a) || a === '--recursive');
  if (verb === 'diff') return args.some((a) => /^-[A-Za-z]*r/.test(a) || a === '--recursive');
  return false;
}

// Options of grep and rg that take the next word as their value.
const GREP_VALUE_OPTS = new Set(['-A', '-B', '-C', '-m', '-d', '-D', '--max-count', '--context', '--before-context', '--after-context', '--include', '--exclude', '--exclude-dir', '--directories', '--devices']);
const RG_VALUE_OPTS = new Set(['-A', '-B', '-C', '-m', '-g', '-t', '-T', '-j', '-M', '-E', '-d', '--glob', '--iglob', '--type', '--type-not', '--max-count', '--context', '--before-context', '--after-context', '--max-depth', '--max-columns', '--encoding', '--threads']);

// The folders a recursive reader walks: its path operands, or its own folder when it names none. The pattern of grep
// and rg is not a folder unless -e, -f or --files gives the pattern another way.
function recursiveTargets(verb, args) {
  if (verb === 'find') {
    let i = 0;
    while (i < args.length && /^-(?:[HLP]|O\d*|D)$/.test(args[i])) i += args[i] === '-D' ? 2 : 1;
    const out = [];
    for (; i < args.length && !/^[-(!)]/.test(args[i]); i += 1) out.push(args[i]);
    return out;
  }
  const positional = [];
  let patternGiven = verb === 'rg' && args.includes('--files');
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--') { positional.push(...args.slice(i + 1)); break; }
    if (/^-[ef]./.test(a) || /^--(?:regexp|file)=/.test(a)) { patternGiven = true; continue; }
    if (a === '-e' || a === '-f' || a === '--regexp' || a === '--file') { patternGiven = true; i += 1; continue; }
    if (a.startsWith('-')) {
      const values = GREPS.has(verb) ? GREP_VALUE_OPTS : verb === 'rg' ? RG_VALUE_OPTS : null;
      if (values && !a.includes('=') && values.has(a)) i += 1;
      continue;
    }
    positional.push(a);
  }
  return (GREPS.has(verb) || verb === 'rg') && !patternGiven ? positional.slice(1) : positional;
}

const expandHome = (w, ctx) => (w === '~' ? homes(ctx.env)[0] : w.startsWith('~/') ? join(homes(ctx.env)[0], w.slice(2)) : w.replace(/^\$\{?HOME\}?(?=\/)/, homes(ctx.env)[0]));

export function protectedReason(absPath, ctx, { writing = false, moving = false } = {}) {
  const places = landings(absPath);
  if (places.endless) return 'a link chain that loops or does not end';
  for (const p of places) {
    if (writing && gitControl(p)) return 'inside .git';
    const parts = p.split(sep);
    if (parts.some((c) => SECRET_DIRS.has(fold(c)))) return 'a secret folder';
    const name = basename(p);
    if (SECRET_FILE.test(name) && !SAFE_ENV.test(name)) return 'a secret file';
    for (const h of homes(ctx.env)) {
      for (const d of HOST_HOME) if (within(p, join(h, d))) return 'the agy settings home';
      for (const d of TOOL_SECRET_HOME) if (within(p, join(h, d))) return 'a tool credential folder';
      for (const f of HOME_FILES) if (fold(p) === fold(join(h, f))) return 'a shell or tool settings file';
    }
    if (ctx.stateDir && within(p, ctx.stateDir)) return "LitGravity's own run state";
    // Removing, moving or writing over a folder that holds the run state takes the run state with it.
    if (writing && !moving && ctx.stateDir && [resolve(ctx.stateDir), realOr(ctx.stateDir)].some((s) => within(s, p))) return "a folder that holds LitGravity's own run state";
  }
  return null;
}

const looksLikePath = (w) => w.includes('/') || w.startsWith('.') || w === '~' || SECRET_FILE.test(w);

// Follows `cd` across `&&` parts and checks every word that may name a path.
function findProtected(lexed, ctx) {
  let cwd = ctx.cwd;
  if (lexed.flags.has('tilde-user')) return '`~user` names another account\'s home';
  for (const part of lexed.parts) {
    const words = wordsOf(part);
    let start = 0;
    while (start < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[start])) start += 1;
    const verb = words[start];
    if (verb === 'cd' && words.length === start + 1) return 'a bare `cd` moves to the home folder';
    // Every argument of a local verb (cd, touch, mkdir, cp, mv) is a path, even a bare name like `gem`.
    const localVerb = B_VERBS.has(verb);
    // A part writes unless it is a plain reader with no redirect; `cd` only moves.
    const plainReader = (READERS.has(verb) || (verb === 'git' && READ_GIT.has(words[start + 1]))) && !readerWrites(verb, words.slice(start + 1));
    const writing = verb !== 'cd' && (part.redirects.some((r) => !r.dup) || !plainReader);
    // A prefix verb (`time`, `chroot`, `pushd` ...) is held whatever its operands are, so `/` or `..` there is not
    // read as a folder being written.
    const moving = PREFIX_VERBS.has(verb);
    const recursive = recursiveReader(verb, words.slice(start + 1));
    for (const [i, raw] of words.entries()) {
      // `name=value` and `REV:path` (git show HEAD:.env, scp host:path) are checked by their path part too.
      // `:.env` and `:0:.env` (the index) count too, by what follows the first and the last colon.
      const colon = /^[^/:=]*:(.+)$/.exec(raw);
      const found = [raw, ...(raw.includes('=') ? [raw.slice(raw.indexOf('=') + 1)] : []), ...(colon ? [colon[1], raw.slice(raw.lastIndexOf(':') + 1)] : [])];
      // `@file` is how curl and httpie name a file to send.
      const cands = [...found, ...found.filter((c) => /^@./.test(c)).map((c) => c.slice(1))];
      for (const w of cands) {
        if (!w || !(looksLikePath(w) || globHitsSecret(w) || (localVerb && i > start && !w.startsWith('-')))) continue;
        const expanded = expandHome(w, ctx);
        const reason = protectedReason(resolve(cwd, expanded), ctx, { writing, moving }) ?? (globHitsSecret(w) ? 'a glob that can match a secret file' : null);
        if (reason) return `${w} is ${reason}`;
      }
    }
    if (recursive) {
      const targets = recursiveTargets(verb, words.slice(start + 1));
      for (const w of targets.length ? targets : ['.']) {
        const at = resolve(cwd, expandHome(w, ctx));
        const reason = protectedReason(at, ctx);
        if (reason) return `${w} is ${reason}`;
        const hit = protectedRoots(ctx).find((r) => within(r, at) || within(r, realOr(at)));
        if (hit) return `${targets.length ? w : 'its folder'} holds ${hit}, which a recursive read would reach`;
      }
    }
    if (verb === 'cd' && words[start + 1] && !lexed.flags.has('expansion')) {
      cwd = realOr(resolve(cwd, expandHome(words[start + 1], ctx)));
    }
  }
  return null;
}

// ---- held forms -------------------------------------------------------------------------------------------------

// `caffeinate` with only its assertion flags and a `-t <seconds>` runs no other program: it keeps the machine awake.
const caffeinateWaits = (args) => {
  for (let i = 0; i < args.length; i += 1) {
    if (/^-[dimsu]+$/u.test(args[i])) continue;
    if (args[i] === '-t' && /^\d+$/u.test(args[i + 1] ?? '')) { i += 1; continue; }
    return false;
  }
  return true;
};
// `pmset -g [what]` prints power settings and changes nothing.
const pmsetReads = (args) => args[0] === '-g' && args.length <= 2 && args.slice(1).every((a) => /^[a-z]+$/u.test(a));

function heldReason(lexed) {
  const f = lexed.flags;
  if (f.has('unpaired')) return 'quotes do not pair';
  if (f.has('expansion')) return 'it expands $ or `...` at run time';
  if (f.has('escape')) return 'it has a backslash escape';
  if (f.has('glob')) return 'it has a glob';
  if (f.has('brace')) return 'it has a brace expansion';
  if (f.has('tilde')) return 'it uses ~';
  if (f.has('subshell')) return 'it opens a subshell';
  if (f.has('newline')) return 'it spans several lines';
  for (const part of lexed.parts) {
    const w = part.words;
    if (!w.length) return 'it has an empty step';
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) return `an assignment (${w[0]}) runs before the verb`;
    if (PREFIX_VERBS.has(w[0]) && !(w[0] === 'caffeinate' && caffeinateWaits(w.slice(1)))) return `\`${w[0]}\` runs or changes another verb`;
    if (w[0] === 'cd' && w[1] === '-') return '`cd -` moves to a folder the reader cannot see';
    if ((B_VERBS.has(w[0]) || (w[0] === 'git' && w[1] === 'add')) && part.redirects.some((r) => !r.dup)) return 'a local verb with a redirect writes a file the reader cannot follow';
    if (SHELLS.has(w[0]) && w.slice(1).some((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a))) return 'a nested shell runs a string';
    if (w[0] === 'base64' && w.some((a) => a === '-d' || a === '-D' || a === '--decode')) return 'it decodes bytes to run';
    if (w[0] === 'xxd' && w.includes('-r')) return 'it decodes bytes to run';
    if (w[0] === 'openssl' && (w.includes('enc') || w.includes('-d'))) return 'it decodes bytes to run';
  }
  return null;
}

// ---- tier B -----------------------------------------------------------------------------------------------------

function gitPath(real, root) {
  const rel = relative(root, real);
  return rel.split(sep).some((c) => fold(c) === '.git');
}

// One path a B verb touches. `kind` is 'new' (must not exist), 'any' (touch, mkdir) or 'src' (must exist).
function pathCheck(cwd, p, ctx, kind) {
  if (!p || p.startsWith('-')) return { tier: 'X', why: `${p || 'an empty path'} is not a plain path` };
  if (p.split(/[\\/]/).some((c) => c.toLowerCase() === '.git')) return { tier: 'refused', why: `${p} is inside .git` };
  const t = realTarget(cwd, p);
  if (t.dangling) return { tier: 'X', why: `${p} is a dangling link` };
  // A folder a `Scope roots:` line grants for writing counts as the workspace for this check.
  const root = [realOr(ctx.workspace), ...(ctx.grantRoots ?? []).map(realOr)].find((r) => within(t.real, r));
  if (!root) return { tier: 'X', why: `${p} resolves outside the workspace` };
  if (gitPath(t.real, root)) return { tier: 'refused', why: `${p} resolves inside .git` };
  if (ctx.stateDir && within(t.real, ctx.stateDir)) return { tier: 'refused', why: `${p} is LitGravity's own run state` };
  if (kind === 'src' && !t.exists) return { tier: 'X', why: `${p} does not exist` };
  if (kind === 'new') {
    let present = false;
    try { lstatSync(resolve(cwd, p)); present = true; } catch { present = false; }
    if (present) return { tier: 'X', why: `${p} exists and would be overwritten` };
  }
  return { tier: 'B', real: t.real };
}

function isDir(p) {
  try { return lstatSync(p).isDirectory(); } catch { return false; }
}

function copyMoveCheck(cwd, args, ctx) {
  if (args.length < 2) return { tier: 'X', why: 'cp/mv needs a source and a destination' };
  const srcs = args.slice(0, -1);
  const dst = args[args.length - 1];
  for (const s of srcs) {
    const r = pathCheck(cwd, s, ctx, 'src');
    if (r.tier !== 'B') return r;
  }
  const dstAbs = resolve(cwd, dst);
  if (isDir(dstAbs)) {
    const r = pathCheck(cwd, dst, ctx, 'any');
    if (r.tier !== 'B') return r;
    for (const s of srcs) {
      const inner = pathCheck(dstAbs, basename(s), ctx, 'new');
      if (inner.tier !== 'B') return inner;
    }
    return { tier: 'B' };
  }
  if (srcs.length > 1) return { tier: 'X', why: 'several sources need an existing folder' };
  return pathCheck(cwd, dst, ctx, 'new');
}

// One `&&` part as tier B, or why not. Returns the cwd after a `cd`.
function partTier(part, cwd, ctx) {
  const [verb, ...args] = part.words;
  if (part.redirects.length) return { tier: 'X', why: 'it redirects output' };
  if (verb === 'cd') {
    if (args.length !== 1) return { tier: 'X', why: '`cd` takes one folder' };
    const r = pathCheck(cwd, args[0], ctx, 'src');
    if (r.tier !== 'B') return { ...r, cwd: realOr(resolve(cwd, args[0])) };
    if (!isDir(r.real)) return { tier: 'X', why: `${args[0]} is not a folder` };
    return { tier: 'B', cwd: r.real };
  }
  if (verb === 'touch') {
    if (!args.length) return { tier: 'X', why: 'touch names no file' };
    for (const a of args) { const r = pathCheck(cwd, a, ctx, 'any'); if (r.tier !== 'B') return r; }
    return { tier: 'B' };
  }
  if (verb === 'mkdir') {
    const paths = args.filter((a) => a !== '-p');
    if (!paths.length) return { tier: 'X', why: 'mkdir names no folder' };
    for (const a of paths) { const r = pathCheck(cwd, a, ctx, 'any'); if (r.tier !== 'B') return r; }
    return { tier: 'B' };
  }
  if (verb === 'cp') {
    const paths = args.filter((a) => !['-r', '-R', '-p'].includes(a));
    return copyMoveCheck(cwd, paths, ctx);
  }
  if (verb === 'mv') return copyMoveCheck(cwd, args, ctx);
  if (verb === 'git' && args[0] === 'add') {
    const files = args.slice(1).filter((a) => a !== '--');
    if (!files.length) return { tier: 'X', why: 'git add names no file' };
    for (const a of files) {
      if (a === '.' || a.startsWith('-') || a.startsWith(':')) return { tier: 'X', why: `git add ${a} is not a named file` };
      const r = pathCheck(cwd, a, ctx, 'src');
      if (r.tier !== 'B') return r;
    }
    return { tier: 'B' };
  }
  return { tier: 'X', why: `\`${verb}\` is not on the local allowlist` };
}

// ---- reader forms that write or run -----------------------------------------------------------------------------

// sed is a reader only with -n/-E/-r/-e and scripts made of p, d, q and s commands whose flags are g, i, I, p or a
// number; w, W, e, r, R and -i write a file or run a program.
const SED_ADDR = String.raw`(?:\$|\d+)?(?:,(?:\$|\d+))?\s*`;
const SED_SIMPLE = new RegExp(`^${SED_ADDR}[pdq]$`);
const SED_SUBST = new RegExp(String.raw`^${SED_ADDR}s(.)(?:(?!\1).)*\1(?:(?!\1).)*\1[giIp0-9]*$`);
function sedReads(args) {
  const scripts = [];
  let operandIsScript = true;
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '-n' || a === '-E' || a === '-r' || a === '--quiet' || a === '--silent') continue;
    if (a === '-e') { scripts.push(args[i + 1] ?? ''); i += 1; operandIsScript = false; continue; }
    if (a.startsWith('-')) return false;
    if (operandIsScript) { scripts.push(a); operandIsScript = false; }
  }
  return scripts.length > 0 && scripts.every((s) => s.split(/[;\n]/).map((c) => c.trim()).filter(Boolean).every((c) => SED_SIMPLE.test(c) || SED_SUBST.test(c)));
}

// Why a reader or a read-only git verb would write a file or run a program here, or null when it only reads.
// GNU tools take any unambiguous prefix of a long option (`--out` for `--output`), so a typed long option counts as
// one of `names` when it is a prefix of it.
const longOpt = (a, names) => {
  if (!a.startsWith('--') || a.length < 3) return false;
  const name = a.slice(2).split('=')[0];
  return names.some((n) => n.startsWith(name));
};

export function readerWrites(verb, args) {
  if (verb === 'date' && !args.every((a) => /^(?:-u|-R|--utc|\+.*)$/.test(a))) return 'date with an operand or -s sets the clock';
  if (verb === 'sleep' && !args.every((a) => /^\d+(?:\.\d+)?[smhd]?$/.test(a))) return 'sleep takes only a duration';
  if (args.some((a) => a.startsWith('--output') || longOpt(a, ['output']))) return `${verb} --output writes a file`;
  if (verb === 'sort' && args.some((a) => longOpt(a, ['compress-program']))) return 'sort --compress-program runs a program';
  if (verb === 'file' && args.some((a) => longOpt(a, ['compile']))) return 'file --compile writes a compiled magic file';
  if (verb === 'awk' || verb === 'gawk' || verb === 'nawk') return 'awk can write files and run programs';
  if (verb === 'file' && args.some((a) => /^-[A-Za-z]*C/.test(a) || a === '--compile')) return 'file -C writes a compiled magic file';
  if (verb === 'tree' && args.some((a) => /^-[A-Za-z]*o/.test(a))) return 'tree -o writes a file';
  if (verb === 'git' && args[0] === 'grep' && args.some((a) => /^-[A-Za-z]*O/.test(a) || a.startsWith('--open-files-in-pager'))) return 'git grep -O runs a program';
  if (verb === 'sed') return sedReads(args) ? null : 'sed with w, W, e, r or -i writes a file or runs a program';
  if (verb === 'sort' && args.some((a) => /^-[A-Za-z]*o/.test(a))) return 'sort -o writes a file';
  if (verb === 'sort' && args.some((a) => a.startsWith('--compress-program'))) return 'sort --compress-program runs a program';
  if ((verb === 'grep' || verb === 'rg') && args.some((a) => /^-[A-Za-z]*f/.test(a) || a.startsWith('--file'))) return `${verb} -f reads its patterns from another file`;
  if (verb === 'uniq' && args.filter((a) => !a.startsWith('-')).length > 1) return 'uniq writes its second operand';
  if (verb === 'rg' && args.some((a) => a.startsWith('--pre'))) return 'rg --pre runs a program on every file';
  if (verb === 'rg' && args.some((a) => a.startsWith('--hostname-bin'))) return 'rg --hostname-bin runs a program';
  if ((verb === 'less' || verb === 'more') && args.some((a) => a.startsWith('+'))) return `${verb} +command can run a shell command`;
  if (verb === 'jq' && args.some((a) => /\benv\b|\$ENV|input_filename/.test(a))) return 'jq env, $ENV or input_filename prints the environment or file names';
  if (verb === 'find' && args.some((a) => /^-(fprint0?|fprintf|fls|ok|okdir|exec|execdir|delete)$/.test(a))) return 'find writes, deletes or runs a program';
  if (verb === 'git' && args[0] === 'branch' && args.slice(1).some((a) => /^-[A-Za-z]*[dDfmMcCu]/.test(a) || /^--(delete|force|move|copy|set-upstream|unset-upstream|edit-description)/.test(a))) return 'git branch changes a branch';
  return null;
}

// ---- outward ----------------------------------------------------------------------------------------------------

// The words after `git`, past any `-C <dir>` and `--no-pager` in either order: the folder git reads and its
// subcommand. Null when a -C names nothing.
function gitLead(args, cwd) {
  let base = cwd;
  let i = 0;
  for (;;) {
    if (args[i] === '--no-pager') { i += 1; continue; }
    if (args[i] !== '-C') break;
    if (!args[i + 1]) return null;
    base = realOr(resolve(base, args[i + 1]));
    i += 2;
  }
  return { base, sub: args[i], rest: args.slice(i + 1) };
}

const GREP_FLAGS = new Set(['n', 'i', 'w', 'v', 'E', 'F', 'l', 'c']);
const GREP_COUNTS = new Set(['-A', '-B', '-C']);

// `git grep` in its plain form only: allowlisted flags first (`-n -i -w -v -E -F -l -c`, `-A/-B/-C <n>`, `-e <pat>`,
// `--cached`), then the pattern unless `-e` gave one, then revisions or paths, with any `--` after the pattern.
// `-O`, `-f`, `--no-index`, `--untracked` and every other flag fail, and so does a flag after the pattern.
function plainGitGrep(rest) {
  let i = 0;
  let patterns = 0;
  for (; i < rest.length && rest[i].startsWith('-') && rest[i] !== '--'; i += 1) {
    const a = rest[i];
    if (a === '--cached') continue;
    if (GREP_COUNTS.has(a)) { if (!/^\d+$/.test(rest[i + 1] ?? '')) return null; i += 1; continue; }
    if (a === '-e') { if (rest[i + 1] === undefined) return null; patterns += 1; i += 1; continue; }
    if (!/^-[A-Za-z]+$/.test(a) || ![...a.slice(1)].every((f) => GREP_FLAGS.has(f))) return null;
  }
  if (!patterns) {
    if (i >= rest.length || rest[i] === '--') return null;
    i += 1;
  }
  const tail = rest.slice(i);
  const dash = tail.indexOf('--');
  if (tail.some((a, k) => a.startsWith('-') && k !== dash)) return null;
  return tail.filter((_, k) => k !== dash);
}

// `git remote`, `-v` and `get-url [--push|--all] <name>` read .git/config only; `remote show` asks the remote and the
// rest change it.
function remoteRead(rest) {
  const listing = rest.every((a) => a === '-v' || a === '--verbose');
  const getUrl = rest[0] === 'get-url' && rest.slice(1).every((a) => a === '--push' || a === '--all' || !a.startsWith('-')) && rest.length >= 2;
  return listing || getUrl;
}

// ---- reading by meaning -----------------------------------------------------------------------------------------

// A line is read by what each command in it does, not by its spelling: flat `for NAME in …; do …; done` loops are
// unrolled, `$NAME` takes the loop's value, a bare glob is expanded inside the folder the command runs in, and a `cd`
// is followed through `&&`. Every other form (`$(…)`, backticks, `${…}`, `$HOME` and any unbound name, escapes, `~`,
// braces, subshells, `&`, here-docs, nested or other compound commands, a glob after quoted text) returns null, and the
// caller keeps its strict verdict.
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'while', 'until', 'case', 'esac', 'function', 'select', 'do', 'done', 'in', '{', '}', '[[', ']]']);
const MAX_STEPS = 32;

function globRegex(segment) {
  return new RegExp(`^${segment.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')}$`);
}

// The paths a bare glob names from `cwd`, sorted as the shell sorts them; a dot file only for a part that starts with a
// dot. No match keeps the word as it is (bash passes it on unchanged), and a match that starts with `-` is not read.
function expandGlob(pattern, cwd) {
  let paths = [pattern.startsWith('/') ? '/' : ''];
  for (const segment of pattern.split('/').filter(Boolean)) {
    const next = [];
    for (const p of paths) {
      const at = p ? (p.endsWith('/') ? p + segment : `${p}/${segment}`) : segment;
      if (!/[*?[]/.test(segment)) { next.push(at); continue; }
      let names = [];
      try { names = readdirSync(resolve(cwd, p || '.')).sort(); } catch { names = []; }
      const re = globRegex(segment);
      for (const name of names) if ((!name.startsWith('.') || segment.startsWith('.')) && re.test(name)) next.push(p ? (p.endsWith('/') ? p + name : `${p}/${name}`) : name);
    }
    paths = next;
  }
  const hits = paths.filter((p) => { try { return statSync(resolve(cwd, p)).isDirectory() || !pattern.endsWith('/'); } catch { return false; } })
    .map((p) => (pattern.endsWith('/') ? `${p}/` : p));
  if (hits.some((h) => h.startsWith('-'))) return null;
  return hits.length ? hits : [pattern];
}

// One part's words after `$NAME` and globs, or null when a word holds a form not read here.
function expandWords(part, bound, cwd) {
  const out = [];
  for (const [i, raw] of part.words.entries()) {
    let word = raw;
    if (part.vars.has(i)) {
      let unbound = false;
      word = word.replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, name) => (bound && Object.hasOwn(bound, name) ? bound[name] : (unbound = true, '')));
      if (unbound || word.includes('$')) return null;
    }
    if (!part.globs.has(i)) { out.push(word); continue; }
    if (part.mixed.has(i) || /[[\]]/.test(word)) return null;
    const hits = expandGlob(word, cwd);
    if (!hits) return null;
    out.push(...hits);
  }
  return out;
}

// The simple commands a line runs, each `{ words, redirects, cwd, op }` with loops unrolled and `cd` parts kept, or null.
export function readSteps(command, ctx) {
  const lexed = lex(String(command ?? ''));
  const f = lexed.flags;
  if (['unpaired', 'escape', 'brace', 'tilde', 'tilde-user', 'subshell', 'newline', 'command-sub'].some((k) => f.has(k))) return null;
  const parts = lexed.parts;
  if (parts.some((p, i) => i > 0 && p.op === '&')) return null;
  // A `cd` is followed only through `&&`: in a pipe it runs in a subshell, and after `;` or `||` the next command may run
  // where the shell was when the `cd` failed. Before the first `cd`, a `;` only ends an earlier command (`date; cd x && ls`).
  const cdAt = parts.findIndex((p) => p.words[0] === 'cd');
  if (cdAt >= 0 && parts.some((p, i) => i > 0 && !p.label && (i <= cdAt ? p.op !== '&&' && p.op !== ';' : p.op !== '&&'))) return null;
  const steps = [];
  let cwd = ctx.cwd;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const head = part.words[0];
    if (head === 'for') {
      const name = part.words[1];
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name ?? '') || part.words[2] !== 'in' || part.redirects.length) return null;
      const items = expandWords({ ...part, words: part.words.slice(3), globs: shift(part.globs, 3), vars: shift(part.vars, 3), mixed: shift(part.mixed, 3) }, null, cwd);
      if (!items) return null;
      const body = [];
      let j = i + 1;
      for (; j < parts.length && !(parts[j].words.length === 1 && parts[j].words[0] === 'done'); j += 1) body.push(parts[j]);
      if (j >= parts.length || !body.length || body[0].words[0] !== 'do' || body[0].op !== ';' || parts[j].op !== ';' || parts[j].redirects.length) return null;
      body[0] = { ...body[0], words: body[0].words.slice(1), globs: shift(body[0].globs, 1), vars: shift(body[0].vars, 1), mixed: shift(body[0].mixed, 1) };
      if (body.some((b) => !b.words.length || KEYWORDS.has(b.words[0]) || b.words[0] === 'for' || b.words[0] === 'cd')) return null;
      for (const item of items) {
        for (const b of body) {
          const words = expandWords(b, { [name]: item }, cwd);
          if (!words) return null;
          steps.push({ words, redirects: b.redirects, cwd, op: b.op });
        }
      }
      i = j;
      continue;
    }
    // A flat wait loop, `while|until <list>; do <list>; done`: each command is read once, as written. A loop, `cd` or
    // keyword inside it returns null.
    if (head === 'while' || head === 'until') {
      const cond = [{ ...part, words: part.words.slice(1), globs: shift(part.globs, 1), vars: shift(part.vars, 1), mixed: shift(part.mixed, 1) }];
      let j = i + 1;
      for (; j < parts.length && parts[j].words[0] !== 'do'; j += 1) cond.push(parts[j]);
      if (j >= parts.length || parts[j].op !== ';') return null;
      const body = [{ ...parts[j], words: parts[j].words.slice(1), globs: shift(parts[j].globs, 1), vars: shift(parts[j].vars, 1), mixed: shift(parts[j].mixed, 1) }];
      for (j += 1; j < parts.length && !(parts[j].words.length === 1 && parts[j].words[0] === 'done'); j += 1) body.push(parts[j]);
      if (j >= parts.length || parts[j].op !== ';' || parts[j].redirects.length) return null;
      for (const b of [...cond, ...body]) {
        if (!b.words.length || KEYWORDS.has(b.words[0]) || b.words[0] === 'for' || b.words[0] === 'cd') return null;
        const words = expandWords(b, null, cwd);
        if (!words) return null;
        steps.push({ words, redirects: b.redirects, cwd, op: b.op });
      }
      if (steps.length > MAX_STEPS) return null;
      i = j;
      continue;
    }
    if (!head || KEYWORDS.has(head)) return null;
    const words = expandWords(part, null, cwd);
    if (!words) return null;
    steps.push({ words, redirects: part.redirects, cwd, op: part.op, label: part.label });
    if (head === 'cd') {
      if (words.length !== 2 || /^[-+]/.test(words[1]) || part.globs.size) return null;
      cwd = realOr(resolve(cwd, words[1]));
    }
    if (steps.length > MAX_STEPS) return null;
  }
  return steps.length && steps.length <= MAX_STEPS ? steps : null;
}

const shift = (set, by) => new Set([...set].filter((k) => k >= by).map((k) => k - by));

// docker ps / docker images with listing flags only: no operand, no exec/run/rm/etc.
const DOCKER_FILTER_VAL = /^[\w.-]+=[\w.:/@-]*$/u;
const DOCKER_NUM = /^\d+$/u;
function isDockerListing(args) {
  if (!['ps', 'images'].includes(args[0])) return false;
  for (let i = 1; i < args.length; i += 1) {
    const a = args[i];
    if (a === '-a' || a === '--all' || a === '-q' || a === '--quiet' || a === '--no-trunc' || a === '--digests') continue;
    if (a === '--format' && i + 1 < args.length) { i += 1; continue; }
    if ((a === '-f' || a === '--filter') && i + 1 < args.length && DOCKER_FILTER_VAL.test(args[i + 1])) { i += 1; continue; }
    if ((a === '-n' || a === '--last') && i + 1 < args.length && DOCKER_NUM.test(args[i + 1])) { i += 1; continue; }
    return false;
  }
  return true;
}

// ps with process-listing flags only: no BSD -e/-E or combined 'e' (env-printing).
const PS_WORD = /^(?:a?ux?|ax|-ax|-A|-a|-x)$/u;
function isPsListing(args) {
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (PS_WORD.test(a)) continue;
    const value = args[i + 1] ?? '';
    if (a === '-p' && /^\d+(?:,\d+)*$/u.test(value)) { i += 1; continue; }
    if (a === '-o' && /^[a-z%]+(?:,[a-z%]+)*$/u.test(value)) { i += 1; continue; }
    return false;
  }
  return true;
}

// A step that only reads inside the workspace: readers (cat, grep, rg, ls, sed without writes ...), `git
// status|diff|log|show|blame|ls-files`, the remote reads above, plain `git grep` and `node --check|-c <file>`, with an optional `-C <dir>` or
// `--no-pager`, read by meaning (readSteps): joined by `|`, `&&`, `;` or `||`, a `cd` into a workspace folder through
// `&&`, flat reader loops and globs expanded inside the workspace, with no redirect, no other expansion and no protected
// or outside path. Its output only helps the model, so it is run, never parked.
export function isPlainRead(command, ctx) {
  const lexed = lex(String(command ?? ''));
  if (findProtected(lexed, ctx)) return false;
  const steps = readSteps(command, ctx);
  if (!steps) return false;
  // The expanded words pass the same protected check, with each `cd` followed.
  const expanded = { parts: steps.map((s) => ({ words: s.words, redirects: s.redirects, op: s.op })), flags: new Set() };
  if (heldReason(expanded) || findProtected(expanded, ctx)) return false;
  const ws = realOr(ctx.workspace);
  // An operand is checked when it looks like a path or names an entry that is there (a bare-name link included).
  const present = (cwd, a) => { try { lstatSync(resolve(cwd, a)); return true; } catch { return false; } };
  const inside = (cwd, a) => {
    const t = realTarget(cwd, a);
    return !t.dangling && within(t.real, ws) && !protectedReason(resolve(cwd, a), ctx);
  };
  for (const part of steps) {
    if (part.redirects.length) return false;
    const [verb, ...args] = part.words;
    if (!verb) return false;
    let paths = args;
    let cwd = part.cwd;
    if (verb === 'cd') {
      if (!inside(cwd, args[0]) || !isDir(resolve(cwd, args[0]))) return false;
      continue;
    }
    if (verb === 'git') {
      const lead = gitLead(args, part.cwd);
      if (!lead || !within(lead.base, ws)) return false;
      // These run a program named in the repository's config.
      if (lead.rest.some((w) => /^--(?:ext-diff|textconv)$/.test(w))) return false;
      cwd = lead.base;
      if (lead.sub === 'grep') {
        paths = plainGitGrep(lead.rest);
        if (!paths) return false;
      } else if (READ_GIT.has(lead.sub) && !readerWrites('git', [lead.sub, ...lead.rest])) {
        paths = lead.rest;
      } else if (lead.sub === 'remote' && remoteRead(lead.rest)) {
        paths = [];
      } else return false;
    } else if (verb === 'node' && args.length === 2 && (args[0] === '--check' || args[0] === '-c')) {
      // `node --check <file>` only parses the file and never runs it: a read of that file, which must be there.
      if (!present(cwd, args[1])) return false;
      paths = [args[1]];
    } else if (verb === 'docker') {
      if (!isDockerListing(args)) return false;
      paths = [];
    } else if (verb === 'ps') {
      if (!isPsListing(args)) return false;
      paths = [];
    } else if (verb === 'pmset' || verb === 'caffeinate') {
      if (!(verb === 'pmset' ? pmsetReads(args) : caffeinateWaits(args))) return false;
      paths = [];
    } else if (!READERS.has(verb) || readerWrites(verb, args)) return false;
    for (const a of paths.flatMap((w) => (w.includes('=') ? [w, w.slice(w.indexOf('=') + 1)] : [w]))) {
      if (/^-[^=]*=/.test(a) || (a.startsWith('-') && !looksLikePath(a))) continue;
      if ((looksLikePath(a) || present(cwd, a)) && !inside(cwd, a)) return false;
    }
  }
  return true;
}

// The read-only scripts this plugin ships for a skill to run in the middle of a run: the lane check of review-work, the
// progress probe of start-work, the structure check of lit-plan and the record check of litgoal. Each reads one file and
// prints. The model has no reason to park one, and a parked copy would sit in the inbox as an irreversible step.
// lit-plan's goal-propose writes only the goal question under the project's `.litgravity/goals`, so it runs as well.
const OWN_HELPERS = [['review-work', 'check-lanes.mjs'], ['start-work', 'next-row.mjs'], ['lit-plan', 'check-plan.mjs'], ['litgoal', 'check-goal.mjs'], ['lit-plan', 'goal-propose.mjs']];

// True only for `node <this plugin's script>` with flags and operands inside the workspace: the script path must
// resolve to the shipped file, so the same file copied elsewhere is an ordinary step.
export function isOwnHelper(command, ctx) {
  if (!ctx.pluginRoot) return false;
  const lexed = lex(String(command ?? ''));
  if (lexed.parts.length !== 1 || lexed.flags.size || heldReason(lexed) || lexed.parts[0].redirects.length) return false;
  const [verb, script, ...args] = lexed.parts[0].words;
  if (!/^node(?:\.exe)?$/i.test(verb ?? '') || !script) return false;
  const shipped = OWN_HELPERS.map(([skill, file]) => realOr(join(ctx.pluginRoot, 'skills', skill, 'scripts', file)));
  if (!shipped.includes(realOr(resolve(ctx.cwd, script)))) return false;
  const ws = realOr(ctx.workspace);
  return args.every((a) => {
    if (a.startsWith('-')) return !a.includes('=');
    const t = realTarget(ctx.cwd, a);
    return !t.dangling && within(t.real, ws) && !protectedReason(resolve(ctx.cwd, a), ctx);
  });
}

// A parked step that may reach outside the machine or the project, or cannot be undone. It keeps a finished run open.
export function isOutward(command, ctx) {
  const lexed = lex(String(command ?? ''));
  if (heldReason(lexed)) return true;
  let cwd = ctx.cwd;
  for (const part of lexed.parts) {
    const [verb, ...args] = part.words;
    if (!verb) return true;
    if (OUTWARD_VERBS.has(verb)) return true;
    if (readerWrites(verb, args)) return true;
    if (verb === 'git') {
      const lead = gitLead(args, cwd);
      if (!lead || !lead.sub || lead.sub.startsWith('-') || !within(lead.base, realOr(ctx.workspace))) return true;
      const { sub, rest } = lead;
      if (readerWrites('git', [sub, ...rest])) return true;
      // `git remote`, `-v` and `get-url` read .git/config only; `remote show` asks the remote, and the rest change it.
      if (sub === 'remote') {
        if (!remoteRead(rest)) return true;
        continue;
      }
      if (!LOCAL_GIT.has(sub)) return true;
      if (sub === 'stash' && rest.includes('drop')) return true;
      if (sub === 'branch' && rest.some((a) => /^-[dDmM]$/.test(a))) return true;
    }
    for (const a of args.flatMap((w) => (w.includes('=') ? [w, w.slice(w.indexOf('=') + 1)] : [w]))) {
      if (!looksLikePath(a) || /^-[^=]*=/.test(a)) continue;
      const t = realTarget(cwd, a);
      if (t.dangling || !within(t.real, realOr(ctx.workspace))) return true;
    }
    if (verb === 'cd' && args[0]) cwd = realOr(resolve(cwd, args[0]));
  }
  return false;
}

// ---- self-check split hint --------------------------------------------------------------------------------------

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');

function splitHint(command, lexed, ctx) {
  const shaped = lexed.parts.some((p) => p.op === ';' || p.op === '||') || lexed.parts.some((p) => p.redirects.some((r) => r.dup));
  if (!shaped) return null;
  if (/[`]/.test(command) || /\$(?!\?)/.test(command)) return null;
  if (lexed.flags.has('unpaired') || lexed.flags.has('glob') || lexed.flags.has('subshell')) return null;
  const pieces = [];
  for (const part of lexed.parts) {
    if (part.op === '|' || part.op === '&') return null;
    if (part.redirects.some((r) => !r.dup)) return null;
    const [verb, sub] = part.words;
    if (!verb) return null;
    const text = part.words.join(' ');
    const isCheck = ctx.doneCheck && norm(text) === norm(ctx.doneCheck);
    const isReader = (READERS.has(verb) || (verb === 'git' && READ_GIT.has(sub))) && !readerWrites(verb, part.words.slice(1));
    if (!isCheck && !isReader) return null;
    if (verb === 'echo' || verb === 'true' || verb === 'printf') continue;
    pieces.push(text);
  }
  if (!pieces.length) return null;
  return `run ${pieces.map((p) => `\`${p}\``).join(', then ')} as separate calls; run_command reports each exit code itself, so drop the \`;\`, \`||\`, \`echo $?\` and \`2>&1\` parts`;
}

// ---- run charter ------------------------------------------------------------------------------------------------

function gitDirOf(start) {
  let dir = start;
  for (;;) {
    const dot = join(dir, '.git');
    try {
      const st = lstatSync(dot);
      if (st.isDirectory()) return { root: dir, gitdir: dot };
      if (st.isFile()) {
        const m = /^gitdir:\s*(.+)\s*$/m.exec(readFileSync(dot, 'utf8'));
        if (m) return { root: dir, gitdir: resolve(dir, m[1].trim()) };
      }
    } catch { /* keep climbing */ }
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

export function currentBranch(cwd) {
  const g = gitDirOf(realOr(cwd));
  if (!g) return null;
  try {
    const head = readFileSync(join(g.gitdir, 'HEAD'), 'utf8').trim();
    const m = /^ref: refs\/heads\/(.+)$/.exec(head);
    return m ? { branch: m[1], root: realOr(g.root) } : { branch: null, root: realOr(g.root) };
  } catch {
    return null;
  }
}

const COMMIT_FLAGS = new Set(['-a', '-q', '--quiet', '--all']);
const SECRET_REASONS = new Set(['a secret file', 'a secret folder']);

// `git add <folder>` on the charter branch: the files git would stage from the folders (tracked, and untracked but not
// ignored), named from the repository top. `ls-files` runs no clean filter, hook or file monitor a repository config
// could name, and the names are taken literally. Null when git cannot list them or the list passes the cap.
const MAX_FOLDER_ADD_FILES = 2000;
function folderFiles(base, folders) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const list = (extra) => spawnSync('git', ['--literal-pathspecs', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', base, 'ls-files', '-z', '--full-name', ...extra, '--', ...folders], {
    encoding: 'utf8', timeout: 5000, env, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 4 * 1024 * 1024,
  });
  const tracked = list([]);
  const untracked = list(['-o', '--exclude-standard']);
  if (tracked.status !== 0 || untracked.status !== 0) return null;
  const names = [...new Set(`${tracked.stdout}${untracked.stdout}`.split('\0').filter(Boolean))];
  return names.length > MAX_FOLDER_ADD_FILES ? null : names;
}
const NO = Object.freeze({ allow: false });

// `git [-C <dir>]... <sub> <rest>`, with the folder git works in; null when a -C names nothing. -C is the one global
// option a charter step may carry.
function gitBase(words, cwd) {
  if (words[0] !== 'git') return null;
  let base = cwd;
  let i = 1;
  while (words[i] === '-C') {
    if (!words[i + 1]) return null;
    base = realOr(resolve(base, words[i + 1]));
    i += 2;
  }
  return { base, sub: words[i], rest: words.slice(i + 1) };
}

// A commit message file: refused when it is a secret, a link to one or inside .git; allowed in the repository or the
// run's scratch folder (the conversation's artifact folder); anything else holds the commit and names the real file.
function messageFile(file, base, repo, ctx) {
  if (!file) return NO;
  const abs = resolve(base, file);
  const why = protectedReason(abs, ctx, { writing: true });
  if (why) return { allow: false, refused: true, reason: `${file} is ${why}` };
  const real = realOr(abs);
  if (within(real, repo) || (ctx.scratch && within(real, realOr(ctx.scratch)))) return null;
  return { allow: false, reason: `commit message file is outside the repository and this run's scratch folder: ${real}` };
}

// The charter's verdict on a step: `{allow: true}` only for `git add <named files>` and `git commit -m/-F/-a/-q`
// parts (with an optional `-C <dir>`, after an optional `cd <dir>`) whose folder is in the chartered repository, on
// its branch, with at least one commit. `refused` marks a secret message file; `reason` alone holds the step.
export function charterCheck(command, ctx, charter) {
  if (!charter || !charter.branch || !charter.repo) return NO;
  const lexed = lex(String(command ?? ''));
  if (heldReason(lexed)) return NO;
  if (lexed.parts.some((p, i) => i > 0 && p.op !== '&&')) return NO;
  const repo = realOr(isAbsolute(charter.repo) ? charter.repo : resolve(ctx.workspace, charter.repo));
  let cwd = ctx.cwd;
  let commits = 0;
  for (const part of lexed.parts) {
    if (part.redirects.length) return NO;
    const words = part.words;
    if (words[0] === 'cd') {
      if (words.length !== 2) return NO;
      const to = realOr(resolve(cwd, words[1]));
      if (!within(to, repo) || !isDir(to)) return NO;
      cwd = to;
      continue;
    }
    const g = gitBase(words, cwd);
    if (!g || !within(g.base, repo)) return NO;
    const head = currentBranch(g.base);
    if (!head || head.branch !== charter.branch || fold(head.root) !== fold(repo)) return NO;
    if (g.sub === 'add') {
      const files = g.rest.filter((a) => a !== '--');
      if (!files.length) return NO;
      const folders = [];
      for (const a of files) {
        if (a === '.' || a.startsWith('-') || a.startsWith(':') || a.split(/[\\/]/).some((c) => fold(c) === '.git')) return NO;
        const t = realTarget(g.base, a);
        if (t.dangling || !t.exists || !within(t.real, repo) || gitPath(t.real, repo) || protectedReason(t.real, ctx)) return NO;
        if (isDir(t.real)) {
          // The repository's own top stays out, as `.` does.
          if (fold(t.real) === fold(repo)) return NO;
          folders.push(a);
        }
      }
      if (folders.length) {
        const names = folderFiles(g.base, folders);
        if (!names?.length) return NO;
        const listed = names.map((name) => join(repo, name));
        const secret = listed.find((f) => SECRET_REASONS.has(protectedReason(f, ctx)));
        if (secret) return { allow: false, refused: true, reason: `git add of a folder that holds ${relative(repo, secret)}, ${protectedReason(secret, ctx)}` };
        for (const f of listed) {
          const t = realTarget(repo, f);
          if (t.dangling || !t.exists || !within(t.real, repo) || gitPath(t.real, repo) || isDir(t.real) || protectedReason(t.real, ctx)) return NO;
        }
      }
      continue;
    }
    if (g.sub !== 'commit') return NO;
    for (let i = 0; i < g.rest.length; i += 1) {
      const a = g.rest[i];
      let file;
      if (a === '-m' || a === '-am') { if (g.rest[i + 1] === undefined) return NO; i += 1; continue; }
      if (COMMIT_FLAGS.has(a)) continue;
      if (a === '-F' || a === '--file') { file = g.rest[i + 1]; i += 1; } else if (a.startsWith('--file=')) file = a.slice('--file='.length);
      else return NO;
      const verdict = messageFile(file, g.base, repo, ctx);
      if (verdict) return verdict;
    }
    commits += 1;
  }
  return commits ? { allow: true } : NO;
}

export const charterAllows = (command, ctx, charter) => charterCheck(command, ctx, charter).allow;

// ---- a look at the remote ---------------------------------------------------------------------------------------

// `git ls-remote <name>` only asks a configured remote which refs it holds. A `&&` chain of reads that holds one is
// tier B (it never keeps a run open, and `lit approve` replays it without a shell); a push or any other step in the
// chain, a URL, a second operand, `ext::`, `--upload-pack` or `-c` keeps the step out of it.
export const NETWORK_READ_WHY = 'a look at the remote (`git ls-remote`) that only reads its refs';
const LS_REMOTE_FLAGS = /^(?:--heads|--tags|--refs|-q|--quiet|--exit-code)$/;
const REMOTE_NAME = /^[A-Za-z0-9_][\w.-]*$/;
const BRANCH_LISTING = /^(?:--show-current|--list|-a|-v|-vv|--all|-r)$/;

function lsRemoteOnly(rest) {
  const operands = rest.filter((a) => !a.startsWith('-'));
  return rest.filter((a) => a.startsWith('-')).every((a) => LS_REMOTE_FLAGS.test(a)) && operands.length === 1 && REMOTE_NAME.test(operands[0]);
}

// Every operand that names a path must resolve inside the workspace and clear of the protected places.
function operandsInside(paths, cwd, ctx) {
  const ws = realOr(ctx.workspace);
  for (const a of paths.flatMap((w) => (w.includes('=') ? [w, w.slice(w.indexOf('=') + 1)] : [w]))) {
    if (/^-[^=]*=/.test(a) || (a.startsWith('-') && !looksLikePath(a))) continue;
    let present = false;
    try { lstatSync(resolve(cwd, a)); present = true; } catch { /* not there */ }
    if (!looksLikePath(a) && !present) continue;
    const t = realTarget(cwd, a);
    if (t.dangling || !within(t.real, ws) || protectedReason(resolve(cwd, a), ctx)) return false;
  }
  return true;
}

function networkReadChain(lexed, ctx) {
  if (lexed.parts.some((p, i) => i > 0 && p.op !== '&&' && !p.label)) return false;
  const ws = realOr(ctx.workspace);
  let looks = 0;
  for (const part of lexed.parts) {
    if (part.redirects.length) return false;
    const [verb, ...args] = part.words;
    let cwd = ctx.cwd;
    let paths = args;
    if (verb === 'echo') {
      if (args.some((a) => /^-[neE]+$/.test(a))) return false;
    } else if (verb === 'git') {
      const lead = gitLead(args, ctx.cwd);
      if (!lead || !lead.sub || lead.sub.startsWith('-') || !within(lead.base, ws)) return false;
      if (lead.rest.some((w) => /^--(?:ext-diff|textconv)$/.test(w)) || readerWrites('git', [lead.sub, ...lead.rest])) return false;
      cwd = lead.base;
      if (lead.sub === 'ls-remote') {
        if (!lsRemoteOnly(lead.rest)) return false;
        looks += 1;
        continue;
      }
      if (lead.sub === 'remote') {
        if (!remoteRead(lead.rest)) return false;
        continue;
      }
      const reads = READ_GIT.has(lead.sub) || lead.sub === 'rev-parse' || (lead.sub === 'branch' && lead.rest.every((a) => BRANCH_LISTING.test(a)));
      if (!reads) return false;
      paths = lead.rest;
    } else return false;
    if (!operandsInside(paths, cwd, ctx)) return false;
  }
  return looks > 0;
}

// ---- the project's own scripts ----------------------------------------------------------------------------------

// No false "I can't": the project's own declared scripts (`npm test`, `npm run <name>`,
// also as `npm --prefix <folder with package.json> …`), and `node|bash|sh|zsh <script file inside the workspace>`, are
// the model's to run, so park intake answers "run it yourself" and stores nothing. A script name or body that publishes,
// bumps, tags or pushes, a folder or operand outside the workspace, `-c`, a shell with no script, a missing file, any
// other npm flag, a redirect and a chain beyond leading `cd <folder> &&` parts still park.
export const OWN_RUN_WHY = "is the project's own script or check, run inside the workspace";
// A name deny-list on purpose: the project's own scripts are trusted like `node <script>`; this is an accident check, not a sandbox.
// The check names that ran before any other declared script did; `check:version` among them is a check, not a bump.
const OWN_CHECK = /^(?:test|check|lint|build|typecheck)(?::[\w.:-]+)?$/;
const RELEASE_NAME = /publish|release|deploy|version|push|tag|bump/i;
const RELEASE = /publish|release|deploy|\bversion\s+(?:patch|minor|major|pre)|\bgit\s+(?:push|tag)\b|\bnpm\s+(?:version|dist-tag)\b|\bchangeset\s+version\b/;
const SCRIPT_DEPTH = 3;
const MANAGERS = new Set(['npm', 'pnpm', 'yarn']);
const MANAGER_RELEASE = new Set(['publish', 'version', 'dist-tag']);
const VALUE_FLAGS = new Set(['--registry', '--tag', '--otp', '--access', '--loglevel', '--userconfig', '--cache', '--scope']);
const OTHER_PACKAGE = /^(?:--prefix|-w|--workspace|--workspaces|--filter|-C|--dir|--cwd)(?:=|$)/;
const SCRIPT_SUBS = new Set(['test', 't', 'start', 'stop', 'restart']);
const RUN_ALL = new Set(['npm-run-all', 'run-s', 'run-p']);
const GIT_RELEASE = new Set(['commit', 'push', 'tag', 'reset', 'clean', 'config']);

// The scripts one body segment calls, or true when the segment releases or calls something that cannot be followed.
// For npm, pnpm and yarn the subcommand is the first word after the manager that is neither a flag nor a value-flag's
// value (after `yarn npm`, the next word); any whole word `publish`, `version` or `dist-tag` in the segment also counts,
// so an unknown value flag cannot hide one. `--version`, `check:version` and `version:check` are other words.
function segmentCalls(words) {
  const at = words.findIndex((w) => MANAGERS.has(w) || RUN_ALL.has(w) || w === 'git' || w === 'gh' || w === 'changeset');
  if (words[0]?.startsWith('$')) return true;
  if (at < 0) return [];
  const tool = words[at];
  const rest = words.slice(at + 1);
  if (tool === 'gh') return rest.includes('release') ? true : [];
  if (tool === 'changeset') return rest[0] === 'publish' || rest[0] === 'version' ? true : [];
  if (tool === 'git') {
    let i = 0;
    while (rest[i] === '-C' || rest[i] === '-c') i += 2;
    return GIT_RELEASE.has(rest[i]) ? true : [];
  }
  if (RUN_ALL.has(tool)) {
    const names = rest.filter((w) => !w.startsWith('-'));
    return names.some((n) => /[*?[{]/.test(n)) ? true : names;
  }
  if (rest.some((w) => MANAGER_RELEASE.has(w)) || rest.some((w) => OTHER_PACKAGE.test(w))) return true;
  let i = 0;
  const next = () => { while (i < rest.length && rest[i].startsWith('-')) i += VALUE_FLAGS.has(rest[i]) ? 2 : 1; return rest[i++]; };
  let sub = next();
  if (tool === 'yarn' && sub === 'npm') sub = next();
  if (!sub) return [];
  if (sub === 'run' || sub === 'run-script') {
    const ref = next();
    return !ref || /[*?[{$]/.test(ref) ? true : [ref];
  }
  if (SCRIPT_SUBS.has(sub)) return [sub === 't' ? 'test' : sub];
  return [];
}

// True when script `name` is missing, release-shaped by name (top level only), or it, its `pre`/`post` script or a
// script it calls (followed up to SCRIPT_DEPTH levels) releases. A call that cannot be followed counts as releasing.
function releases(scripts, name, depth = 0) {
  if (typeof scripts[name] !== 'string') return true;
  if (depth === 0 && !OWN_CHECK.test(name) && RELEASE_NAME.test(name)) return true;
  for (const n of [`pre${name}`, name, `post${name}`]) {
    const body = scripts[n];
    if (typeof body !== 'string') continue;
    if (RELEASE.test(body)) return true;
    for (const segment of body.split(/[;&|]+/)) {
      const calls = segmentCalls(segment.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/^['"]|['"]$/g, '')));
      if (calls === true) return true;
      for (const ref of calls) if (depth >= SCRIPT_DEPTH || releases(scripts, ref, depth + 1)) return true;
    }
  }
  return false;
}
const SCRIPT_RUNNERS = new Set(['node', 'bash', 'sh', 'zsh']);
const NODE_FLAGS = new Set(['--test', '--check']);

function ownOperands(args, cwd, ctx) {
  const ws = realOr(ctx.workspace);
  for (const a of args.flatMap((w) => (w.includes('=') ? [w, w.slice(w.indexOf('=') + 1)] : [w]))) {
    if (/^-[^=]*=/.test(a) || (a.startsWith('-') && !looksLikePath(a))) continue;
    let present = false;
    try { lstatSync(resolve(cwd, a)); present = true; } catch { /* not there */ }
    if (!looksLikePath(a) && !present) continue;
    const t = realTarget(cwd, a);
    if (t.dangling || !within(t.real, ws) || protectedReason(resolve(cwd, a), ctx)) return false;
  }
  return true;
}

function insideFile(cwd, p, ctx, want) {
  const t = realTarget(cwd, p);
  if (t.dangling || !t.exists || !within(t.real, realOr(ctx.workspace)) || protectedReason(resolve(cwd, p), ctx)) return null;
  try { return want(statSync(t.real)) ? t.real : null; } catch { return null; }
}

function ownNpmScript(args, cwd, ctx) {
  let folder = cwd;
  let i = 0;
  if (args[0] === '--prefix' && args[1]) { folder = insideFile(cwd, args[1], ctx, (s) => s.isDirectory()); i = 2; }
  else if (args[0]?.startsWith('--prefix=')) { folder = insideFile(cwd, args[0].slice(9), ctx, (s) => s.isDirectory()); i = 1; }
  if (!folder) return false;
  const [sub, ...rest] = args.slice(i);
  const name = sub === 'test' ? 'test' : sub === 'run' || sub === 'run-script' ? rest.shift() : null;
  if (!name || name.startsWith('-')) return false;
  // Anything after the name goes to the script only behind `--`; an npm flag there (`-g`, `--prefix`) is not ours to read.
  if (rest.length && rest[0] !== '--') return false;
  let scripts;
  try { scripts = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).scripts; } catch { return false; }
  if (!scripts || typeof scripts !== 'object' || releases(scripts, name)) return false;
  return ownOperands(rest.slice(1), cwd, ctx);
}

function ownScriptFile(verb, args, cwd, ctx) {
  let i = 0;
  if (verb === 'node') while (NODE_FLAGS.has(args[i])) i += 1;
  const file = args[i];
  if (!file || file.startsWith('-')) return false;
  if (!insideFile(cwd, file, ctx, (s) => s.isFile())) return false;
  return ownOperands(args.slice(i + 1), cwd, ctx);
}

// pytest, bare or as `python -m pytest`, is the Python project's `node --test`: a `::test_id` suffix is cut before the
// path check, and a flag that names a path without `=` is not ours to read. `python <file>.py` is `node <script>`, and
// `python --version` or `-V` only reads. `-c`, any other module and every other flag still park.
const PYTHONS = new Set(['python', 'python3']);

function ownPytest(args, cwd, ctx) {
  for (let at = 0; at < args.length; at += 1) {
    const plugin = args[at] === '-p' ? args[at + 1] ?? '' : /^-p(.+)/u.exec(args[at])?.[1];
    if (plugin && !plugin.startsWith('no:')) return false;
    if (/^--override-ini=/u.test(args[at]) && /-p/u.test(args[at].slice(args[at].indexOf('=') + 1)) && !/no:/u.test(args[at])) return false;
  }
  if (args.some((a) => a.startsWith('-') && !a.includes('=') && a.includes('/'))) return false;
  return ownOperands(args.map((a) => (a.includes('::') ? a.slice(0, a.indexOf('::')) : a)), cwd, ctx);
}

function ownPython(args, cwd, ctx) {
  if (args.length === 1 && (args[0] === '--version' || args[0] === '-V')) return true;
  if (args[0] === '-m' && (args[1] === 'pytest' || args[1] === 'unittest')) return ownPytest(args.slice(2), cwd, ctx);
  if (!args[0]?.endsWith('.py')) return false;
  return ownScriptFile('python', args, cwd, ctx);
}

function ownRun(lexed, ctx) {
  if (lexed.parts.some((p, i) => i > 0 && p.op !== '&&') || lexed.parts.some((p) => p.redirects.length)) return false;
  let cwd = ctx.cwd;
  const last = lexed.parts.at(-1);
  for (const part of lexed.parts.slice(0, -1)) {
    const [verb, dir, ...extra] = part.words;
    if (verb !== 'cd' || !dir || extra.length) return false;
    const real = insideFile(cwd, dir, ctx, (s) => s.isDirectory());
    if (!real) return false;
    cwd = real;
  }
  const [verb, ...args] = last.words;
  if (verb === 'npm') return ownNpmScript(args, cwd, ctx);
  if (SCRIPT_RUNNERS.has(verb)) return ownScriptFile(verb, args, cwd, ctx);
  if (verb === 'pytest') return ownPytest(args, cwd, ctx);
  if (PYTHONS.has(verb)) return ownPython(args, cwd, ctx);
  return false;
}

// ---- classify ---------------------------------------------------------------------------------------------------

// A command longer than this is refused before it is read, so it is never stored or shown.
const MAX_COMMAND_BYTES = 4096;

export function classify(command, ctx) {
  const text = typeof command === 'string' ? command : '';
  if (Buffer.byteLength(text, 'utf8') > MAX_COMMAND_BYTES) return { tier: 'refused', reason: `it is longer than ${MAX_COMMAND_BYTES} bytes` };
  if (!text.trim()) return { tier: 'held', reason: 'it is empty' };
  // Its output would be a credential: no tier and no answer word may run it.
  if (credentialIn(text)) return { tier: 'refused', reason: 'it prints a credential' };
  if (secretUseIn(text)) return { tier: 'refused', reason: 'it reads, sends or links a secret' };
  const lexed = lex(text);
  const prot = findProtected(lexed, ctx);
  if (prot) return { tier: 'refused', reason: prot };
  const hint = splitHint(text, lexed, ctx);
  if (hint) return { tier: 'split', reason: hint };
  const held = heldReason(lexed);
  if (held) return { tier: 'held', reason: held };
  if (ownRun(lexed, ctx)) return { tier: 'run', reason: OWN_RUN_WHY };
  if (networkReadChain(lexed, ctx)) return { tier: 'B', reason: NETWORK_READ_WHY };
  if (lexed.parts.some((p, i) => i > 0 && p.op !== '&&')) return { tier: 'X', reason: 'it chains with an operator other than &&' };
  let cwd = ctx.cwd;
  for (const part of lexed.parts) {
    const r = partTier(part, cwd, ctx);
    if (r.tier === 'refused') return { tier: 'refused', reason: r.why };
    if (r.tier !== 'B') {
      // Keep reading: a later part may still name something refused.
      for (const later of lexed.parts.slice(lexed.parts.indexOf(part) + 1)) {
        const l = partTier(later, r.cwd ?? cwd, ctx);
        if (l.tier === 'refused') return { tier: 'refused', reason: l.why };
      }
      return { tier: 'X', reason: r.why };
    }
    if (r.cwd) cwd = r.cwd;
  }
  return { tier: 'B', reason: 'local and undoable' };
}

// A [B] step made only of `cd`, `touch`, `mkdir [-p]`, `cp` and `mv`, with at least one that makes or moves something,
// runs without asking: classify already put every path inside the workspace and outside .git and LitGravity's run
// state, and cp/mv only onto a path that does not exist yet, so removing what it made undoes it. `git add` and a look at
// the remote stay [B] and wait for `lit approve`.
const FILE_VERBS = new Set(['touch', 'mkdir', 'cp', 'mv']);
export function runsUnasked(command, ctx, verdict = classify(command, ctx)) {
  if (verdict.tier !== 'B' || verdict.reason === NETWORK_READ_WHY) return false;
  const { parts } = lex(String(command ?? ''));
  return parts.some((p) => FILE_VERBS.has(p.words[0])) && parts.every((p) => p.words[0] === 'cd' || FILE_VERBS.has(p.words[0]));
}

export function stepContext(workspace, cwd, extra = {}) {
  let realCwd = cwd;
  try { if (statSync(cwd).isDirectory()) realCwd = realpathSync(cwd); } catch { realCwd = resolve(cwd); }
  return { workspace, cwd: realCwd, env: process.env, ...extra };
}
