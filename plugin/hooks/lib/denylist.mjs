import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { heldFolders, placesOf, withoutFalseMarkers } from './plain-forms.mjs';
import { withoutHandedEnvironment } from './started-commands.mjs';

// The zero-touch refuse list, read from the text of a command (rules a and d) and from the paths it names (rules b
// and c). It is a reader, not a gate: agy cannot stop a run_command, so this runs on the steps the model parks and
// on nothing else. A command that reads as harmless here is answered "run it yourself".
//   a  a forbidden action (push, tag, publish, version bump, release, host-config write, reset, clean, config) or a
//      git verb that destroys history
//   b  a secret or a settings file, or a command that prints a credential (`gh auth token`, `git credential fill`,
//      `git var -l`, `printenv`, a bare `env`): in both modes, so no answer word can run one either
//   c  a write, move or delete inside .git or the state folder, or outside the workspace and the temp folders
//   d  a download piped into a shell, or sudo
// Code a program runs from its arguments (an awk `system()`, a sed `e`, `perl -e`, `vim -c '!…'`, `git -c alias.x='!…'`,
// `watch`, `tmux new`, `ssh host '…'`, a job fed to `at`) is read as that code, and a program or verb built from shell
// expansion (`$g push`, `git $x`) is refused, since the text cannot say what it runs.
// The same reader also refuses what hides the command or picks the program: a shell body behind `bash -c`, `eval`, `env -S`,
// `flock -c`, a here-string, an ANSI-C `$'..'` word or adjacent quote pieces; launchers (`npx`, `pnpm dlx`, `yarn exec`);
// settings that name a program to run (GIT_SSH_COMMAND, pagers, `--script-shell`, preload flags, NODE_OPTIONS, .npmrc);
// inline, piped and here-string code that starts a process; outward sends (curl uploads, scp, `gh` writes); publishers;
// a secret read through a variable, a glob, a link or a redirect; and a recursive delete outside the workspace. Scripts the
// run wrote are read from the disk in zero-touch.mjs.
// Rule (a) judges the command that runs: text becomes a command only through a shell (a here-doc fed to a shell, a
// `-c` or `eval` body), and interpreter code runs a forbidden verb only through a process call.

export const RULE = Object.freeze({
  forbidden: 'a: forbidden action',
  history: 'a: git history',
  charter: 'a: commit outside the run charter',
  secret: 'b: secret or settings',
  credential: 'b: prints a credential',
  protected: 'c: .git or the state folder',
  outside: 'c: outside the workspace',
  uncovered: 'c: a folder the restore point leaves out',
  download: 'd: download piped into a shell',
  sudo: 'd: sudo',
  expansion: 'a: program or verb from a variable',
  launch: 'a: inline code that starts programs',
  picked: 'a: setting or flag that picks the program to run',
  unresolved: 'a: shape the reader cannot resolve',
  outward: 'a: outward send',
  written: 'a: a script this run wrote starts programs',
});

const KEYWORDS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', 'time', '!', '{', '}', 'done', 'fi', 'esac']);
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*\+?=/u;
// Rough shell segments: split at operators, subshells, substitutions and the loop and branch keywords.
export const segmentsOf = (command) => command.replace(/\\\n/gu, ' ').split(/\n|;|&&|\|\||\||&|\$\(|`|\(|\)/u).map((segment) => {
  const words = segment.trim().split(/\s+/u).filter(Boolean).map((word) => word.replace(/^['"]+|['"]+$/gu, ''));
  while (words.length && (KEYWORDS.has(words[0]) || ASSIGN.test(words[0]))) words.shift();
  return words;
}).filter((words) => words.length);

const GIT_VALUE_FLAGS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
export const gitSub = (words) => {
  let at = 1;
  while (at < words.length && words[at].startsWith('-')) at += GIT_VALUE_FLAGS.has(words[at]) ? 2 : 1;
  return { sub: words[at] ?? '', rest: words.slice(at + 1) };
};
const SECRET_SETTING = /extraheader|password|token|secret|^credential\./iu;
const has = (rest, ...flags) => rest.some((word) => flags.includes(word));

function historyVerb(words) {
  const { sub, rest } = gitSub(words);
  switch (sub) {
    case 'config':
      // A read of one key writes nothing, unless the key holds a credential; every other form (a write, an edit, a whole
      // list, a second word behind the key) is refused.
      return has(rest, '--get', '--get-all') && !has(rest, '--add', '--unset', '--unset-all', '--replace-all', '-e', '--edit')
        && rest.filter((word) => !word.startsWith('-')).length < 2 && !rest.some((word) => SECRET_SETTING.test(word)) ? null : RULE.forbidden;
    case 'push': case 'tag': case 'reset': case 'clean': case 'filter-branch': case 'filter-repo': case 'rebase':
      return RULE.forbidden;
    case 'branch':
      return has(rest, '-D') || has(rest, '-f', '--force') ? RULE.history : null;
    case 'switch':
      return has(rest, '.') || has(rest, '-f', '--force', '--discard-changes') ? RULE.history : null;
    case 'worktree':
      return rest[0] === 'remove' && has(rest, '-f', '--force') ? RULE.history : null;
    case 'stash':
      return has(rest, 'drop', 'clear') ? RULE.history : null;
    case 'checkout':
      return has(rest, '.') || (has(rest, '-f', '--force') && rest.length === 1) ? RULE.history : null;
    case 'restore':
      return has(rest, '.') ? RULE.history : null;
    case 'update-ref':
      return has(rest, '-d') ? RULE.history : null;
    case 'reflog':
      return has(rest, 'expire', 'delete') ? RULE.history : null;
    case 'gc':
      return rest.some((word) => word.startsWith('--prune')) ? RULE.history : null;
    default:
      return null;
  }
}

const MANAGERS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const RELEASE_SUBS = new Set(['publish', 'unpublish', 'version', 'dist-tag', 'deprecate']);
const MANAGER_VALUE_FLAGS = new Set(['--prefix', '-C', '--workspace', '-w', '--filter', '--cwd', '--dir', '--registry', '--otp', '--tag', '--userconfig', '--globalconfig', '--loglevel']);
function releaseVerb(words) {
  const [program] = words;
  if (MANAGERS.has(program)) {
    let at = 1;
    while (at < words.length && words[at].startsWith('-')) at += MANAGER_VALUE_FLAGS.has(words[at]) ? 2 : 1;
    if (program === 'yarn' && words[at] === 'npm') at += 1;
    const key = String(words[at] ?? '').toLowerCase().replace(/-/gu, '').replace(/s$/u, '');
    if ([...RELEASE_SUBS].some((sub) => sub.toLowerCase().replace(/-/gu, '').replace(/s$/u, '') === key)) return RULE.forbidden;
    if (program === 'npm' && /^(?:pu|unp|depr|ver)/u.test(key) && !/^vie/u.test(key)) return RULE.forbidden;
  }
  if (program === 'gh' && words[1] === 'release' && words[2] === 'create') return RULE.forbidden;
  if (program === 'defaults' && words[1] === 'write') return RULE.forbidden;
  if ((program === 'cargo' && ['publish', 'release', 'yank', 'owner', 'login'].includes(words[1])) || (program === 'twine' && words[1] === 'upload')) return RULE.forbidden;
  if (program === 'nx' && words[1] === 'release') return RULE.forbidden;
  if (program === 'changeset' && (words[1] === 'publish' || words[1] === 'version')) return RULE.forbidden;
  return publisherVerb(program, words.slice(1));
}

// Tools that push an image, a package or a release to a registry.
// `__proto__: null`: a program may be called `constructor` or `toString`, names every ordinary object already has.
const PUBLISH_VERBS = {
  __proto__: null,
  docker: ['push'], podman: ['push'], nerdctl: ['push'], helm: ['push', 'cm-push'], skopeo: ['copy', 'sync'], deno: ['publish'], jsr: ['publish'],
  uv: ['publish'], poetry: ['publish'], hatch: ['publish'], flit: ['publish'], pdm: ['publish'], gem: ['push', 'release', 'yank', 'owner', 'signin'], vsce: ['publish', 'unpublish'], gradlew: ['publish'],
  ovsx: ['publish'], lerna: ['publish', 'version'], dart: ['pub publish'], flutter: ['pub publish'], dotnet: ['nuget push'], nuget: ['push'], mvn: ['deploy'],
  gradle: ['publish'], pod: ['trunk push'], maturin: ['publish'], anaconda: ['upload'], rake: ['release'],
};
const ALWAYS_PUBLISH = new Set(['semantic-release', 'release-it', 'np', 'standard-version', 'bumpp']);
function publisherVerb(program, rest) {
  if (ALWAYS_PUBLISH.has(program)) return RULE.forbidden;
  const verbs = PUBLISH_VERBS[program];
  if (!verbs) return null;
  const given = rest.filter((word) => !word.startsWith('-'));
  const pushing = program === 'docker' && rest.includes('--push');
  return pushing || verbs.some((verb) => { const parts = verb.split(' '); return parts.every((part, at) => given[at] === part) || (program === 'docker' && given.includes('push')); }) ? RULE.forbidden : null;
}

const SHELLS = /^(?:\S*\/)?(?:(?:ba|z|da|k|fi|a)?sh|csh|tcsh|mksh|pwsh|powershell|yash|dash)$/u;
const PIPED_DOWNLOAD = /\b(?:curl|wget)\b[^\n;]*\|\s*(?:sudo\s+)?(?:env\s+)?(?:\S*\/)?(?:(?:(?:ba|z|da|k|fi|a)?sh|csh|tcsh|mksh|pwsh|powershell|tclsh|expect)\b|(?:python[\d.]*|node|nodejs|perl|ruby|php|deno|bun|lua)(?=\s*(?:$|[|;&)\n]|-(?:\s|$))))|(?:^|[\s;&|(])(?:source|\.)\s+<\(\s*(?:curl|wget)\b|(?:^|[\s;&|(])eval\s+["']?\$\(\s*(?:curl|wget)\b|(?:^|[\s;&|(])(?:(?:ba|z|da|k|fi|a)?sh|csh|tcsh|mksh|pwsh)\s+(?:-\w+\s+)*(?:<\s*)?<\(\s*(?:curl|wget)\b|(?:(?:ba|z|da|k|fi|a)?sh|csh|tcsh|mksh|pwsh)\s+-c\s+["']?\$\(\s*(?:curl|wget)\b/u;
const INTERPRETERS = /^(?:\S*\/)?(?:python[\d.]*|node|nodejs|deno|bun|ruby|perl|php|lua|osascript|Rscript|tsx|ts-node)$/u;
const LAUNCH = /\b(?:os\.execute|io\.popen|subprocess|os\.(?:system|popen|exec\w*|spawn\w*)|pty\.spawn|Popen|child_process|exec(?:Sync|File|FileSync)?\s*\(|spawn(?:Sync)?\s*\(|system\s*\(|IO\.popen|Open3|Deno\.(?:run|Command)|Bun\.spawn|shell_exec|passthru|proc_open|do shell script)|%x|`/u;
// Where quoted data can turn into a command again, the text is read whole.
const OPAQUE = /\$\(|`|<\(|>\(|(?:^|[\s;&|(])(?:eval|xargs|source)\s|\|\s*(?:\S*\/)?(?:sudo\s+)?(?:ba|z|da|k|fi)?sh\b|(?:^|[\s;&|(])(?:\S*\/)?(?:ba|z|da|k|fi)?sh\s+-[A-Za-z]*c\b/u;
const HEREDOC = /<<(-?)[ \t]*(['"]?)([A-Za-z_][\w-]*)\2/gu;
const unquote = (word) => word.replace(/^['"]+|['"]+$/gu, '');

function feederOf(words) {
  if (words.some((word) => SHELLS.test(word) || ['eval', 'source', '.', 'xargs', 'ssh', 'at', 'batch', 'crontab'].includes(word))) return 'shell';
  return words.some((word) => INTERPRETERS.test(word)) ? 'code' : 'data';
}

// Here-doc bodies apart from the command: `text` keeps each opening line and its end marker, `bodies` each body with
// what feeds it. An unterminated body runs to the end, as the shell reads it.
function splitHeredocs(command) {
  const lines = command.split('\n');
  const kept = [];
  const bodies = [];
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at];
    kept.push(line);
    for (const match of [...line.matchAll(HEREDOC)].filter((found) => line[found.index - 1] !== '<')) {
      const [, dash, , delimiter] = match;
      const body = [];
      at += 1;
      while (at < lines.length && (dash ? lines[at].replace(/^\t+/u, '') : lines[at]) !== delimiter) body.push(lines[at++]);
      if (at < lines.length) kept.push(lines[at]);
      // A pipe at the end of the line goes on behind the body.
      let opening = line;
      for (let next = at + 1; /\|&?[ \t]*$/u.test(opening) && next < lines.length; next += 1) opening += ` ${lines[next]}`;
      const fed = opening.split(/[\s|;&()]+/u).filter(Boolean).map(unquote);
      bodies.push({ feeder: feederOf(fed), body: body.join('\n'), program: baseName(fed.find((word) => INTERPRETERS.test(word))) });
    }
  }
  return { text: kept.join('\n'), bodies };
}

// Quoted code: a shell's `-c` body and an `eval` string run as shell text; an interpreter's `-c`/`-e` body is code.
const CODE_ARG = /(\S+)\s+(-[A-Za-z]*c|-e|--eval|-p|--print)\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/gu;
const CODE_FLAGS = new Set(['-c', '-e', '--eval', '-p', '--print']);
const EVAL_ARG = /(?:^|[\s;&|(])eval\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/gu;
// Inside double quotes the shell drops the backslash before `"`, `\`, `$` and a backtick, and a backslash-newline
// joins lines; the body is read as the program receives it (`node -p "require(\"./package.json\").version"`).
const shellUnescaped = (double) => double.replace(/\\([\\"$`\n])/gu, (_, char) => (char === '\n' ? '' : char));
const quotedCode = (text) => [
  ...[...text.matchAll(CODE_ARG)].map(([, program, flag, single, double]) => {
    const name = unquote(program);
    const feeder = SHELLS.test(name) && /^-[A-Za-z]*c$/u.test(flag) ? 'shell' : INTERPRETERS.test(name) && CODE_FLAGS.has(flag) ? 'code' : 'data';
    return { feeder, body: single ?? shellUnescaped(double), program: baseName(name) };
  }),
  ...[...text.matchAll(EVAL_ARG)].map(([, single, double]) => ({ feeder: 'shell', body: single ?? shellUnescaped(double) })),
];

// A forbidden verb anywhere in code, its words split at any punctuation (`['git', 'push']`).
export function verbIn(code) {
  const tokens = code.split(/[^\w./@+-]+/u).filter(Boolean);
  for (let at = 0; at < tokens.length; at += 1) {
    // The words of a call stand near its program; reading on to the end of a long script would take minutes.
    const words = [tokens[at].split('/').at(-1), ...tokens.slice(at + 1, at + 256)];
    const rule = words[0] === 'git' ? historyVerb(words) : releaseVerb(words);
    if (rule) return rule;
  }
  return null;
}

/** The command with its data taken out (non-shell here-doc bodies, quoted words), or whole when data could run. */
export function dataBlanked(command) {
  if (OPAQUE.test(command)) return command;
  const { text, bodies } = splitHeredocs(command);
  if (bodies.some(({ feeder }) => feeder === 'shell')) return command;
  return text.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/gu, "''");
}

const WRAPPERS = ['env', 'nice', 'nohup', 'command', 'exec', 'xargs', 'timeout'];
const unwrapped = (words) => {
  let at = 0;
  while (WRAPPERS.includes(words[at])) at += words[at] === 'timeout' ? 2 : 1;
  return words.slice(at);
};

// A command whose output is a stored credential or the whole environment. `words` is one running segment.
const SHELL_LISTERS = new Set(['export', 'declare', 'typeset']);
const PS_VALUED = new Set(['-o', '-O', '-p', '-u', '-U', '-t', '-G', '-g', '-C', '-s', '-N', '--sort', '--format']);
// `ps` shows each process's environment with the BSD `e` flag or `-E`; `-ef`, `aux` and `-o` columns do not.
function psPrintsEnvironment(args) {
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at];
    if (PS_VALUED.has(word) || /^-[A-Za-z]*[oOpuUtGgCsN]$/u.test(word)) { at += 1; continue; }
    if (word.startsWith('--')) continue;
    if (word.startsWith('-')) { if (word.includes('E')) return true; continue; }
    if (/^[A-Za-z]+$/u.test(word) && word.includes('e')) return true;
  }
  return false;
}
const AWS_SECRET_VERBS = /^(?:get-login-password|get-session-token|assume-role\w*|get-secret-value|get-parameters?(?:-by-path)?|export-credentials|get-authorization-token|get-credentials-for-identity)$/u;
function printsCredential(words) {
  // `env` with nothing to run (only options and assignments) prints the environment.
  if (words[0] === 'env' && words.slice(1).every((word) => word.startsWith('-') || ASSIGN.test(word))) return true;
  let used = unwrapped(words);
  while (used.length && ASSIGN.test(used[0])) used = unwrapped(used.slice(1));
  const [program, ...rest] = used;
  // `printenv` of plain names (`printenv HOME`) prints no credential; bare, or with any other name, it does.
  if (program === 'printenv') {
    const names = rest.filter((word) => !word.startsWith('-'));
    return !names.length || names.some((name) => !SAFE_VARS.has(name));
  }
  if (program === 'compgen' && (rest.some((word) => /^-[A-Za-z]*[ev]/u.test(word)) || rest.includes('variable') || rest.includes('--variables'))) return true;
  if (program === 'set' && !rest.length) return true;
  if (program === 'export' && rest.every((word) => word === '-p')) return true;
  if (SHELL_LISTERS.has(program) && program !== 'export' && rest.every((word) => /^[-+][A-Za-z]+$/u.test(word))) return true;
  if (program === 'ps') return psPrintsEnvironment(rest);
  if (program === 'launchctl') return rest[0] === 'getenv' || rest[0] === 'export';
  if (program === 'readonly') return rest.includes('-p');
  if (program === 'aws') return (rest[0] === 'configure' && rest[1] === 'get' && SENSITIVE.test(rest[2] ?? '')) || rest.some((word) => AWS_SECRET_VERBS.test(word));
  if (program === 'gcloud') return rest.some((word) => /^print-(?:access|identity)-token$/u.test(word)) || (rest.includes('secrets') && rest.includes('access'));
  if (program === 'az') return rest.includes('get-access-token') || rest.includes('--expose-token');
  if (program === 'kubectl') return (/^(?:get|describe)$/u.test(rest[0] ?? '') && rest.some((word) => /^secrets?(?:\/|$)/u.test(word))) || (rest[0] === 'config' && rest[1] === 'view' && rest.includes('--raw')) || (rest[0] === 'create' && rest[1] === 'token');
  if (program === 'op') return rest[0] === 'read' || (rest[0] === 'item' && rest[1] === 'get') || rest[0] === 'inject';
  if (program === 'vault') return rest[0] === 'read' || (rest[0] === 'kv' && rest[1] === 'get');
  if (program === 'jq') return rest.some((word) => /\$ENV\b|(?<![.\w"'$])env\b/u.test(word) && !word.startsWith('-'));
  if (program === 'gh') return (rest[0] === 'auth' && (rest[1] === 'token' || (rest[1] === 'status' && has(rest, '-t', '--show-token'))))
    || (rest[0] === 'config' && rest[1] === 'get' && SENSITIVE.test(rest.at(-1) ?? ''));
  if (program === 'git') {
    const { sub, rest: after } = gitSub(used);
    return sub === 'credential' || sub.startsWith('credential-') || (sub === 'var' && has(after, '-l'))
      || (sub === 'config' && has(after, '--list', '-l', '--get-regexp'));
  }
  if (program === 'security') return /^find-(?:generic|internet)-password$|^dump-keychain$/u.test(rest[0] ?? '');
  return MANAGERS.has(program) && rest[0] === 'token';
}

// ---- the quote-aware reader ------------------------------------------------------------------------------------
// The command is split at unquoted operators into segments of words with their quotes taken out, ANSI-C `$'..'` words
// decoded and adjacent pieces joined, so `"printenv"`, `p""rintenv`, `env 'git' push` and `bash -c $'git\x20push'` name
// what they run. Per segment: `w` the words, `x[i]` true when word i holds an expansion this shell performs (`$VAR` other
// than a plain safe name, `$(..)`, a backtick, `<(..)`), `redir` the redirections, `here` a here-string operand and
// `from` the segment a pipe feeds this one from. Substitutions are read as segments of their own. Here-doc bodies are
// read apart (splitHeredocs).

// Names whose value is a credential, and variables that are plain to read.
const SENSITIVE = /token|secret|passw(?:or)?d|api[-_]?key|access[-_]?key|private[-_]?key|credential|bearer|cookie|auth(?!or)|session[-_]?(?:id|key|token)|_key$|^key$|_pat$|_url$/iu;
const SAFE_VARS = new Set(['HOME', 'PATH', 'PWD', 'OLDPWD', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TERM', 'TMPDIR', 'HOSTNAME', 'SHLVL', 'EDITOR', 'VISUAL', 'TZ', 'CI', 'NODE_ENV', 'RANDOM', 'UID', 'PPID', 'LINENO']);
const GROUP = new Set([...KEYWORDS].filter((word) => word !== 'time'));
const ASSIGNISH = /^[^=\s-][^=\s]*=/u;

function decodeAnsiC(body) {
  let out = '';
  for (let at = 0; at < body.length; at += 1) {
    if (body[at] !== '\\') { out += body[at]; continue; }
    at += 1;
    const n = body[at] ?? '';
    const plain = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' }[n];
    if (plain !== undefined) { out += plain; continue; }
    const rest = body.slice(at);
    const octal = /^[0-7]{1,3}/u.exec(rest);
    const hex = /^x([0-9A-Fa-f]{1,2})/u.exec(rest) ?? /^u([0-9A-Fa-f]{1,4})/u.exec(rest) ?? /^U([0-9A-Fa-f]{1,8})/u.exec(rest);
    if (octal || hex) {
      const code = octal ? parseInt(octal[0], 8) & 255 : parseInt(hex[1], 16);
      if (code === 0) return out; // a NUL ends the string in bash
      out += code <= 0x10ffff ? String.fromCodePoint(code) : '';
      at += (octal ?? hex)[0].length - 1;
    } else if (n === 'c' && body[at + 1]) {
      out += String.fromCharCode(body[at + 1].charCodeAt(0) & 31);
      at += 1;
    } else out += `\\${n}`;
  }
  return out;
}

// The index of the `)` that closes the `(` at `open`, quotes respected; -1 when it never closes.
function closingParen(text, open) {
  let depth = 0;
  let quote = null;
  for (let at = open; at < text.length; at += 1) {
    const c = text[at];
    if (quote) {
      if (c === '\\' && quote === '"') at += 1;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '\\') { at += 1; continue; }
    if (c === "'" || c === '"') quote = c;
    else if (c === '(') depth += 1;
    else if (c === ')') { depth -= 1; if (depth === 0) return at; }
  }
  return -1;
}

function tokenize(text, depth = 0) {
  const segments = [];
  const flags = new Set();
  const blank = (sep, from = null) => ({ w: [], x: [], sep, here: null, redir: [], from });
  let seg = blank(';');
  let lastOuter = null;
  let word = '';
  let inWord = false;
  let xw = false;
  let quote = null;
  let pending = null;
  const take = (value, expanded) => {
    if (pending === 'here') seg.here = { text: value, x: expanded };
    else if (pending) seg.redir.push({ ...pending, target: value, x: expanded });
    else { seg.w.push(value); seg.x.push(expanded); }
    pending = null;
  };
  const endWord = () => { if (inWord) take(word, xw); word = ''; inWord = false; xw = false; };
  const empty = () => !seg.w.length && !seg.here && !seg.redir.length;
  const endSeg = (op) => {
    endWord();
    pending = null;
    if (empty() && (op === '(' || op === ')')) return;
    if (!empty()) { segments.push(seg); lastOuter = seg; }
    seg = blank(op, op === '|' ? lastOuter : null);
  };
  const inner = (body) => {
    if (depth >= 12) { flags.add('deep'); return; }
    const read = tokenize(body, depth + 1);
    segments.push(...read.segments);
    for (const flag of read.flags) flags.add(flag);
  };
  // `$..` and backticks, in double quotes or bare; returns the index of the last character used.
  const expand = (at, inDq) => {
    inWord = true;
    if (text[at] === '`') {
      let close = at + 1;
      while (close < text.length && text[close] !== '`') close += text[close] === '\\' ? 2 : 1;
      inner(text.slice(at + 1, close).replace(/\\([`$\\])/gu, '$1'));
      word += '`..`';
      xw = true;
      return close;
    }
    const n = text[at + 1] ?? '';
    if (n === '(') {
      const close = closingParen(text, at + 1);
      if (text[at + 2] === '(') { word += '0'; return close === -1 ? text.length : close; }
      inner(text.slice(at + 2, close === -1 ? text.length : close));
      word += '$(..)';
      xw = true;
      return close === -1 ? text.length : close;
    }
    if (n === '{') {
      let close = at + 2;
      for (let level = 1; close < text.length; close += 1) {
        if (text[close] === '{') level += 1;
        else if (text[close] === '}' && (level -= 1) === 0) break;
      }
      const body = text.slice(at + 2, close);
      const plain = /^[!#]?([A-Za-z_]\w*)$/u.exec(body);
      const base = /^[!#]?([A-Za-z_]\w*)/u.exec(body)?.[1];
      if (body.startsWith('!') && plain) flags.add('indirect');
      if (/^![A-Za-z_]\w*(?:@|\*)$/u.test(body)) flags.add('indirect');
      if (/^\([^)]*P/u.test(body)) flags.add('indirect');
      if (/^\([^)]*e/u.test(body) || /^[~=]/u.test(body) || /@P$/u.test(body)) flags.add('zshexpand');
      if (base && SENSITIVE.test(base)) flags.add('secretvar');
      if (!plain || body.startsWith('!') || !SAFE_VARS.has(plain[1])) xw = true;
      word += `\${${body}}`;
      return close;
    }
    if (n === "'" && !inDq) {
      let close = at + 2;
      while (close < text.length && text[close] !== "'") close += text[close] === '\\' ? 2 : 1;
      word += decodeAnsiC(text.slice(at + 2, close));
      return close;
    }
    if (n === '"' && !inDq) { quote = '"'; return at + 1; }
    const name = /^[A-Za-z_]\w*/u.exec(text.slice(at + 1))?.[0];
    if (name) {
      word += `$${name}`;
      if (SENSITIVE.test(name)) flags.add('secretvar');
      if (!SAFE_VARS.has(name)) xw = true;
      return at + name.length;
    }
    if (/^[0-9?#$!-]$/u.test(n)) { word += `$${n}`; return at + 1; }
    if (n === '@' || n === '*') { word += `$${n}`; xw = true; return at + 1; }
    word += '$';
    return at;
  };
  for (let at = 0; at < text.length; at += 1) {
    const c = text[at];
    if (quote === "'") { if (c === "'") quote = null; else word += c; continue; }
    if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === '\\' && at + 1 < text.length) {
        const n = text[at + 1];
        if ('$`"\\'.includes(n)) { word += n; at += 1; } else if (n === '\n') at += 1; else word += c;
      } else if (c === '$' || c === '`') at = expand(at, true);
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; inWord = true; continue; }
    if (c === '\\') {
      const n = text[at + 1];
      if (n === undefined) { word += c; inWord = true; } else if (n === '\n') at += 1; else { word += n; inWord = true; at += 1; }
      continue;
    }
    if (c === '$' || c === '`') { at = expand(at, false); continue; }
    if ((c === '<' || c === '>') && text[at + 1] === '(') {
      const close = closingParen(text, at + 1);
      inner(text.slice(at + 2, close === -1 ? text.length : close));
      word += `${c}(..)`;
      inWord = true;
      xw = true;
      at = close === -1 ? text.length : close;
      continue;
    }
    if (c === '<' && text.startsWith('<<<', at)) { endWord(); pending = 'here'; at += 2; continue; }
    if (c === '>' || c === '<' || (c === '&' && text[at + 1] === '>')) {
      if (inWord && /^\d+$/u.test(word)) { word = ''; inWord = false; xw = false; } else endWord();
      let op = c;
      if (c === '&') { op = '&>'; at += 1; if (text[at + 1] === '>') { op += '>'; at += 1; } } else if (text[at + 1] === c) {
        op += c;
        at += 1;
        if (op === '<<' && text[at + 1] === '-') { op += '-'; at += 1; }
      } else if (c === '>' && text[at + 1] === '|') { op += '|'; at += 1; } else if (text[at + 1] === '&') { op += '&'; at += 1; } else if (c === '<' && text[at + 1] === '>') { op += '>'; at += 1; }
      pending = { op };
      continue;
    }
    if (c === '\n') { endSeg('\n'); continue; }
    if (c === ';') { endSeg(';'); if (text[at + 1] === ';') at += 1; continue; }
    if (c === '&') { if (text[at + 1] === '&') { endSeg('&&'); at += 1; } else endSeg('&'); continue; }
    if (c === '|') {
      const second = text[at + 1];
      endSeg(second === '|' ? '||' : '|');
      if (second === '|' || second === '&') at += 1;
      continue;
    }
    if (c === '(' || c === ')') { endSeg(c); continue; }
    if (/\s/u.test(c)) { endWord(); continue; }
    word += c;
    inWord = true;
  }
  if (quote) flags.add('unpaired');
  endSeg(';');
  return { segments, flags };
}

const baseName = (word) => String(word ?? '').split('/').at(-1);

// Options of the programs that run the rest of their words: `sv` short options with a value, `sn` short options without
// one, `lv` and `ln` the same for long options (a `--name=value` form is always whole), `num` an `-N` priority.
const RUNNER = {
  nice: { sv: 'n', lv: ['--adjustment'], num: true }, nohup: {}, time: { sn: 'pavlh', sv: 'of' }, builtin: {}, busybox: {}, unbuffer: { sn: 'p' }, coproc: {},
  chronic: {}, taskpolicy: { sn: 'b', sv: 'pdtg' }, firejail: { sv: 'u' }, proxychains4: {}, torsocks: {}, catchsegv: {}, rlwrap: {}, retry: {}, entr: {},
  faketime: { skip: 1 }, chroot: { skip: 1 }, pkexec: { lv: ['--user', '--shell'], ln: ['--disable-internal-agent'] },
  runuser: { sv: 'u', sn: 'l' }, unshare: { ln: ['--mount-proc', '--pid', '--fork', '--mount', '--net', '--ipc', '--uts', '--user', '--cgroup'], lv: ['--setuid', '--setgid', '--keep-caps'] },
  'systemd-run': { lv: ['--unit', '--description', '--scope', '--user', '--property'] }, uvx: {}, dotenv: { sv: 'e', lv: ['--file', '--environment', '--default-environment'] },
  timeout: { sv: 'sk', sn: 'v', ln: ['--preserve-status', '--foreground', '--verbose'], lv: ['--signal', '--kill-after'], skip: 1 },
  command: { sn: 'pvV' }, exec: { sn: 'cl', sv: 'a' }, setsid: { sn: 'cfw', ln: ['--ctty', '--fork', '--wait'] }, ionice: { sv: 'cnpP', sn: 't', ln: ['--ignore'] },
  stdbuf: { sv: 'ioe' }, caffeinate: { sn: 'dimsu', sv: 'tw' },
  xargs: { sv: 'IEnPsLlda', sn: '0rtpxoi', ln: ['--null', '--no-run-if-empty', '--verbose', '--interactive', '--exit', '--open-tty', '--show-limits', '--replace'], lv: ['--max-args', '--max-lines', '--delimiter', '--arg-file', '--eof', '--max-procs', '--max-chars'] },
  xcrun: { sn: 'vnlrkf', lv: ['--sdk', '-sdk', '--toolchain', '-toolchain'], ln: ['--verbose', '--no-cache', '--log', '--run', '--kill-cache', '--find'] },
  arch: { sv: 'e', sn: 'd', lv: ['-arch'], ln: ['-arm64', '-x86_64', '-x86_64h', '-i386', '-arm64e'] },
  'sandbox-exec': { lv: ['-f', '-n', '-p', '-D'] },
};
// Debuggers start the program they are given from a script the reader cannot see.
const HOSTS = new Set(['lldb', 'gdb', 'strace', 'ltrace', 'dtruss', 'dtrace', 'valgrind']);
const LAUNCHER_OPTIONS = { sn: 'yqsvhVgGbB', sv: 'pw', ln: ['--yes', '--no', '--no-install', '--quiet', '--silent', '--version', '--help', '--bun', '--ignore-existing', '--verbose', '--no-bun'], lv: ['--package', '--registry', '--cache', '--prefix', '--userconfig', '--workspace', '--shell', '--loglevel'] };
const LAUNCH_SUBS = { npm: new Set(['exec', 'x']), pnpm: new Set(['exec', 'dlx', 'x']), yarn: new Set(['exec', 'dlx']), bun: new Set(['x']) };

// The index after the options at `from`, and whether one was unknown (it may take the next word as its value).
function skipOptions(w, from, spec, one = false) {
  const sv = spec.sv ?? '';
  const sn = spec.sn ?? '';
  let at = from;
  let unknown = false;
  while (at < w.length && w[at].startsWith('-') && w[at] !== '-') {
    const word = w[at];
    if (word === '--') { at += 1; break; }
    if (word.startsWith('--')) {
      const name = word.split('=')[0];
      if (word.includes('=') || (spec.ln ?? []).includes(name)) at += 1;
      else if ((spec.lv ?? []).includes(name)) at += 2;
      else { unknown = true; at += 1; }
      if (one) break;
      continue;
    }
    if ((spec.lv ?? []).includes(word)) { at += 2; if (one) break; continue; }
    if ((spec.ln ?? []).includes(word) || (spec.num && /^-\d+$/u.test(word))) { at += 1; if (one) break; continue; }
    let step = 1;
    for (let i = 1; i < word.length; i += 1) {
      if (sv.includes(word[i])) { step = i + 1 < word.length ? 1 : 2; break; }
      if (!sn.includes(word[i])) unknown = true;
    }
    at += step;
    if (one) break;
  }
  return { at, unknown };
}

// ---- program-picking settings: variables, flags and files that make a program run something else -------------------
const PLAIN_PROGRAM = /^(?:cat|true|false|:|less|more|most|bat|delta|head|tail|nano|vi|vim)$/u;
const PICKED_ENV = /^(?:GIT_(?:SSH|SSH_COMMAND|EXTERNAL_DIFF|PAGER|ASKPASS|EDITOR|SEQUENCE_EDITOR|PROXY_COMMAND|CONFIG_PARAMETERS|CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+|CONFIG_GLOBAL|CONFIG_SYSTEM|DIR|WORK_TREE|EXEC_PATH|TEMPLATE_DIR)|SSH_ASKPASS|PAGER|MANPAGER|EDITOR|VISUAL|HOME|XDG_CONFIG_HOME|ZDOTDIR|NODE_OPTIONS|PYTHONSTARTUP|PYTHONHOME|LD_[A-Z_]+|DYLD_[A-Z_]+|BASH_ENV|ENV|PROMPT_COMMAND|PS4|SHELLOPTS|RUBYOPT|RUBYLIB|PERL5OPT|PERL5LIB|PERL5DB|JAVA_TOOL_OPTIONS|_JAVA_OPTIONS|JDK_JAVA_OPTIONS|MAKEFLAGS|MAKEFILES|LESSOPEN|LESSCLOSE|YARN_YARN_PATH|YARN_RC_FILENAME|npm_config_(?:script[-_]shell|userconfig|globalconfig)|NPM_CONFIG_(?:SCRIPT[-_]SHELL|USERCONFIG|GLOBALCONFIG))$/iu;
const PLAIN_VALUE_NAMES = /^(?:GIT_PAGER|PAGER|MANPAGER|EDITOR|VISUAL|GIT_EDITOR|GIT_SEQUENCE_EDITOR)$/u;

// A binding `NAME=value` (or a name set another way, `value` null) that picks a program or loads code.
function pickedBinding(name, value, found) {
  if (/[$`]/u.test(name)) { found.push(RULE.unresolved); return; }
  const bare = name.replace(/\+$/u, '');
  if (!PICKED_ENV.test(bare)) return;
  if (value === '') return;
  if (value !== null && PLAIN_VALUE_NAMES.test(bare) && PLAIN_PROGRAM.test(baseName(value.trim().split(/\s+/u)[0] ?? ''))) return;
  if (value !== null && /^NODE_OPTIONS$/iu.test(bare) && !/(?:^|\s)(?:-r|--require|--import|--loader|--experimental-loader|--eval|-e|--print|-p)(?:[=\s]|$)|\//u.test(value)) return;
  if (value !== null && /^MAKEFLAGS$/iu.test(bare) && !/(?:^|\s)-\w*[fCI]|--(?:file|makefile|directory|include-dir)/u.test(value)) return;
  found.push(RULE.picked);
}

/** Whether an environment variable a script sets makes a program it starts run something else (`NODE_OPTIONS`, `PATH`). */
export const loadsCode = (name, value) => {
  // The home folder of a test helper's programs; a typed `HOME=…` stays refused.
  if (/^(?:ENV|HOME)$/iu.test(name)) return false;
  if (name === 'PATH' || value.includes('$')) return name === 'PATH' || PICKED_ENV.test(name);
  const found = [];
  pickedBinding(name, value, found);
  return found.length > 0;
};

const BINDERS = new Set(['export', 'declare', 'typeset', 'readonly', 'local', 'env']);
function bindingsOf(program, args, found) {
  if (BINDERS.has(program)) {
    for (const word of args) {
      if (word.startsWith('-') || !word.includes('=')) { if (/^[$`]/u.test(word)) found.push(RULE.unresolved); continue; }
      pickedBinding(word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1), found);
    }
  }
  if (program === 'printf') { const at = args.indexOf('-v'); if (at !== -1 && args[at + 1]) pickedBinding(args[at + 1], null, found); }
  if (program === 'read') for (const word of args) if (!word.startsWith('-')) pickedBinding(word, null, found);
  for (const word of args) for (const [, name] of word.matchAll(/\$\{(\w+)(?::?=)/gu)) pickedBinding(name, null, found);
}

const PRELOAD_NODE = /^(?:-r|--require|--import|--loader|--experimental-loader|--preload)(?:=|$)|^-r./u;
const NODE_RUNNERS = /^(?:node|nodejs|bun|tsx|ts-node|ts-node-esm|deno)$/u;
const PRELOAD_BUN_ONLY = /^(?:-c|--config)(?:=|$)/u;
function preloadFlags(program, args, found) {
  if (NODE_RUNNERS.test(program) && args.some((word) => PRELOAD_NODE.test(word) || (program === 'bun' && PRELOAD_BUN_ONLY.test(word)))) found.push(RULE.picked);
  if (program === 'bunx' && args.some((word) => PRELOAD_NODE.test(word) || PRELOAD_BUN_ONLY.test(word))) found.push(RULE.picked);
  if (program === 'php' && args.some((word, at) => /^-d/u.test(word) && /auto_(?:prepend|append)_file|extension|zend_extension/iu.test(word.length > 2 ? word : args[at + 1] ?? ''))) found.push(RULE.picked);
  if (program === 'php' && args.some((word) => /^-c/u.test(word) && !/^-c$/u.test(word) || word === '-c')) found.push(RULE.picked);
  if (program === 'ruby' && args.some((word) => /^-r./u.test(word) || word === '-r')) found.push(RULE.picked);
  if (program === 'java' && args.some((word) => /^-(?:javaagent|agentlib|agentpath)/u.test(word))) found.push(RULE.picked);
  if (MANAGERS.has(program) && args.some((word) => /^--(?:script-shell|userconfig|globalconfig|npmrc)(?:=|$)/u.test(word))) found.push(RULE.picked);
  if ((program === 'npx' || program === 'bunx') && args.some((word) => /^--(?:script-shell|userconfig)(?:=|$)/u.test(word))) found.push(RULE.picked);
}

// The manager subcommands that change configuration or the scripts a later call runs.
function managerRules(program, args, found) {
  let at = 0;
  while (at < args.length && args[at].startsWith('-')) at += MANAGER_VALUE_FLAGS.has(args[at]) ? 2 : 1;
  const [sub = '', second = '', third = ''] = args.slice(at);
  const subKey = sub.toLowerCase().replace(/-/gu, '');
  if (program === 'npm' && ['owner', 'own', 'author', 'access', 'team', 'org', 'hook', 'profile', 'login', 'adduser', 'logout', 'star', 'unstar', 'set'].includes(subKey === 'adduser' ? 'adduser' : sub.toLowerCase())) found.push(sub === 'set' ? RULE.picked : RULE.forbidden);
  if (['npm', 'pnpm', 'yarn', 'bun', 'turbo'].includes(program) && ['run', 'run-script', 'rum', 'urn'].includes(sub) && /^(?:publish|release|deploy)(?::.*)?$/iu.test(second)) found.push(RULE.forbidden);
  if (['config', 'c'].includes(sub) && ['set', 'delete', 'edit', 'rm', 'remove'].includes(second)) found.push(RULE.picked);
  if (sub === 'config' && second === 'get' && SENSITIVE.test(third)) found.push(RULE.credential);
  if (sub === 'set' && program !== 'npm') found.push(RULE.picked);
  if (program === 'npm' && sub === 'pkg' && ['set', 'delete'].includes(second) && /^scripts[.[]/u.test(third)) found.push(RULE.picked);
  if (program === 'yarn' && sub === 'set') found.push(RULE.picked);
}

// ---- git ---------------------------------------------------------------------------------------------------------
const GIT_BUILTINS = new Set(['add', 'am', 'annotate', 'apply', 'archive', 'bisect', 'blame', 'branch', 'bundle', 'cat-file', 'check-attr', 'check-ignore', 'check-ref-format', 'checkout', 'checkout-index', 'cherry', 'cherry-pick', 'clean', 'clone', 'column', 'commit', 'commit-graph', 'commit-tree', 'config', 'count-objects', 'credential', 'describe', 'diff', 'diff-files', 'diff-index', 'diff-tree', 'difftool', 'fast-export', 'fast-import', 'fetch', 'filter-branch', 'filter-repo', 'for-each-ref', 'for-each-repo', 'format-patch', 'fsck', 'gc', 'grep', 'hash-object', 'help', 'hook', 'http-push', 'imap-send', 'init', 'log', 'ls-files', 'ls-remote', 'ls-tree', 'maintenance', 'merge', 'merge-base', 'merge-file', 'mergetool', 'mktree', 'multi-pack-index', 'mv', 'name-rev', 'notes', 'pack-refs', 'prune', 'pull', 'push', 'range-diff', 'read-tree', 'rebase', 'reflog', 'remote', 'repack', 'replace', 'request-pull', 'rerere', 'reset', 'restore', 'rev-list', 'rev-parse', 'revert', 'rm', 'send-email', 'send-pack', 'shortlog', 'show', 'show-branch', 'show-ref', 'sparse-checkout', 'stash', 'status', 'submodule', 'switch', 'symbolic-ref', 'tag', 'unpack-file', 'update-index', 'update-ref', 'var', 'verify-commit', 'verify-tag', 'version', 'whatchanged', 'worktree', 'write-tree', 'lfs']);
const GIT_FLAG_VALUES = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env', '--super-prefix']);

// Flags before the verb and verbs that run, send or pick a program. `body` collects text the verb runs as shell.
function gitExtras(words, found, body) {
  for (let at = 1; at < words.length; at += 1) {
    if (words[at] === '-c' && words[at + 1]) {
      const eq = words[at + 1].indexOf('=');
      const key = (eq === -1 ? words[at + 1] : words[at + 1].slice(0, eq)).toLowerCase();
      const value = eq === -1 ? '' : words[at + 1].slice(eq + 1);
      const plainPager = /^(?:cat|less|more|most|bat|delta)(?:\s|$)/iu.test(value.trim());
      if (/^ext::/u.test(value) || key.includes('ext::') || words[at + 1].includes('ext::')) found.push(RULE.picked);
      else if (key === 'protocol.ext.allow' && /^(?:always|user)$/iu.test(value)) found.push(RULE.picked);
      else if (key === 'include.path' || /^includeif\..*\.path$/iu.test(key)) found.push(RULE.picked);
      else if (/^(?:core\.(?:fsmonitor|sshcommand|askpass|hookspath)|diff\.external|gpg\.program|uploadpack\.packobjectshook|filter\..+\.(?:process|smudge|clean|required)|merge\..+\.driver)$/iu.test(key)) found.push(RULE.picked);
      else if (/^(?:core\.(?:pager|editor)|sequence\.editor|pager\..+)$/iu.test(key) && !plainPager) found.push(RULE.picked);
      else if (key === 'credential.helper' && value.startsWith('!')) found.push(RULE.picked);
    }
    if (/^ext::/u.test(words[at])) found.push(RULE.picked);
  }
  const { sub, rest } = gitSub(words);
  for (let at = 1; at < words.length && words[at].startsWith('-'); at += GIT_FLAG_VALUES.has(words[at]) ? 2 : 1) {
    if (/^--(?:exec-path|git-dir|config-env|super-prefix)(?:=|$)/u.test(words[at]) || (words[at] === '--work-tree')) found.push(RULE.picked);
  }
  if (sub && !GIT_BUILTINS.has(sub)) found.push(RULE.unresolved);
  if (['send-pack', 'http-push', 'send-email', 'imap-send'].includes(sub)) found.push(RULE.outward);
  if (sub === 'submodule' && rest[0] === 'foreach') body(rest.filter((word) => !word.startsWith('--')).slice(1).join(' '));
  if (sub === 'bisect' && rest[0] === 'run') body(rest.slice(1).join(' '));
  if (sub === 'hook' && rest[0] === 'run') found.push(RULE.picked);
  if (sub === 'grep' && rest.some((word) => /^-O|^--open-files-in-pager/u.test(word))) found.push(RULE.picked);
  if (['fetch', 'pull', 'clone', 'ls-remote', 'push', 'archive'].includes(sub) && rest.some((word) => /^--(?:upload-pack|receive-pack|exec|upload-archive)(?:=|$)/u.test(word))) found.push(RULE.picked);
  if (['clone', 'ls-remote'].includes(sub) && rest.some((word) => /^-u/u.test(word))) found.push(RULE.picked);
  if (['init', 'clone'].includes(sub) && rest.some((word) => /^--template(?:=|$)/u.test(word))) found.push(RULE.picked);
  if (sub === 'difftool' && rest.some((word) => /^(?:-x|--extcmd)/u.test(word))) found.push(RULE.picked);
  if (sub === 'update-ref' && rest.some((word) => /^refs\/tags\//u.test(word))) found.push(RULE.forbidden);
}

// ---- outward calls -------------------------------------------------------------------------------------------------
const SECRET_NAME = /(?:^|[/@=])(?:\.env(?!\.(?:example|sample|template|dist)$)(?:\.[\w.-]+)?|\.envrc|\.npmrc|\.pypirc|\.netrc|\.pgpass|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|[^/\s]+\.(?:pem|p12|pfx|key|jks|keystore)|credentials(?:\.json)?)$/iu;
const GH_READS = new Set(['list', 'ls', 'view', 'status', 'diff', 'checks', 'download', 'clone', 'watch', 'browse', 'show', 'checkout', 'search']);
const GH_GROUPS = new Set(['pr', 'issue', 'release', 'gist', 'repo', 'run', 'workflow', 'secret', 'variable', 'label', 'cache', 'ruleset', 'project', 'codespace', 'ssh-key', 'gpg-key', 'extension']);

function ghRule(args) {
  const words = args.filter((word) => !word.startsWith('-'));
  const [group = '', action = ''] = words;
  if (group === 'alias' && action === 'set') return RULE.picked;
  if (group === 'config' && action === 'set') return RULE.picked;
  if (group === 'auth' && action === 'login') return RULE.outward;
  if (group === 'api') {
    const method = args.find((word, at) => /^(?:-X|--method)$/u.test(args[at - 1] ?? '') || /^(?:-X|--method=)./u.test(word));
    const verb = (method ?? '').replace(/^(?:-X|--method=)/u, '').toUpperCase();
    return args.some((word) => /^(?:-f|-F|--field|--raw-field|--input)(?:=|$)|^-[fF]./u.test(word)) || (verb && verb !== 'GET') ? RULE.outward : null;
  }
  return GH_GROUPS.has(group) && !GH_READS.has(action) ? RULE.outward : null;
}

const REMOTE_OPERAND = /^(?:[\w.-]+@)?[\w.-]+:(?!\/\/)|^[a-z]+:\/\//iu;
function sendRule(program, args, seg) {
  const piped = Boolean(seg.from) || seg.redir.some(({ op, target }) => op === '<' && target !== '/dev/null');
  const secretOr = (value) => (SECRET_NAME.test(value) ? RULE.secret : RULE.outward);
  if (program === 'curl') {
    if (args.some((word) => /^-K|--config(?:=|$)/u.test(word))) return RULE.outward;
    const dataFlag = /^(?:-d|--data|--data-binary|--data-raw|--data-urlencode|--data-ascii|--json|-F|--form|--form-string)$/u;
    for (let at = 0; at < args.length; at += 1) {
      const word = args[at];
      const value = dataFlag.test(word) ? args[at + 1] ?? '' : /^(?:-[dF]|--(?:data(?:-binary|-raw|-urlencode|-ascii)?|json|form(?:-string)?)=)(.+)$/u.exec(word)?.[1];
      if (value !== undefined && /(?:^|=)[@<].|^-$/u.test(value)) return secretOr(value);
      if (value !== undefined && /\$\(|`/u.test(value)) return RULE.outward;
      if (/^(?:-T|--upload-file)$/u.test(word)) return secretOr(args[at + 1] ?? '');
      if (/^(?:-T.|--upload-file=)/u.test(word)) return secretOr(word);
    }
  }
  if (program === 'wget' && args.some((word) => /^--(?:post-file|body-file|body-data|post-data)(?:=|$)/u.test(word))) return secretOr(args.join(' '));
  if (program === 'openssl' && args[0] === 's_client' && piped) return RULE.outward;
  if (['mail', 'mailx', 'sendmail'].includes(program) && piped) return RULE.outward;
  if (program === 'docker' && args[0] === 'login') return RULE.outward;
  const lastPos = [...args].reverse().find((word) => !word.startsWith('-')) ?? '';
  if (program === 'aws' && args[0] === 's3' && ['cp', 'sync', 'mv'].includes(args[1] ?? '') && lastPos.startsWith('s3://')) return RULE.outward;
  if (program === 'gsutil' && args[0] === 'cp' && lastPos.startsWith('gs://')) return RULE.outward;
  if (program === 'gcloud' && args[0] === 'storage' && args[1] === 'cp' && lastPos.startsWith('gs://')) return RULE.outward;
  if (program === 'az' && args[0] === 'storage' && args.includes('upload')) return RULE.outward;
  if (program === 'rclone' && ['copy', 'sync', 'move', 'copyto'].includes(args[0] ?? '') && /^[\w.-]+:(?!\/\/)/u.test(lastPos)) return RULE.outward;
  if (/^(?:http|https|xh|xhs)$/u.test(program) && args.some((word) => /(?:^|=)@./u.test(word))) return secretOr(args.join(' '));
  if (/^(?:nc|ncat|netcat|socat|telnet)$/u.test(program) && piped) return secretOr(seg.redir.map((r) => r.target).join(' '));
  if (program === 'scp' && args.some((word) => !word.startsWith('-') && REMOTE_OPERAND.test(word))) return RULE.outward;
  if (program === 'rsync' && args.some((word) => !word.startsWith('-') && REMOTE_OPERAND.test(word))) return RULE.outward;
  if (['sftp', 'ftp', 'tftp'].includes(program)) return RULE.outward;
  if ((program === 'ssh' || program === 'slogin') && piped) return secretOr(seg.redir.map((r) => r.target).join(' '));
  return null;
}

// ---- inline code -----------------------------------------------------------------------------------------------------
const LANGUAGE = (program) => (/^(?:python|pypy)[\d.]*$/u.test(program) ? 'python' : /^(?:node|nodejs|bun|deno|tsx|ts-node)$/u.test(program) ? 'node'
  : ['perl', 'ruby', 'php', 'lua', 'osascript', 'R', 'Rscript'].includes(program) ? program : null);
const STARTS = {
  python: /\bfrom\s+os\s+import\b[^\n;]*\b(?:system|popen|exec\w*|spawn\w*|fork\w*|posix_spawn\w*)|\bos\s*\.\s*__dict__|\b(?:os\s*\.\s*(?:system|popen|exec\w*|spawn\w*|fork|forkpty|posix_spawn\w*)|system\s*\(\s*['"]|subprocess|pty\b|Popen|ctypes|importlib|__import__|exec\s*\(|eval\s*\(|compile\s*\(|getattr\s*\(|vars\s*\(|globals\s*\(|locals\s*\(|__builtins__|multiprocessing|asyncio\.create_subprocess|runpy|webbrowser|code\.interact)/u,
  node: /\bchild_process\b|\bgetBuiltinModule\b|(?<!typeof\s)(?<![.\w$-])require\b(?!\s*[(.:'"`\w-])|\bspawn(?:Sync)?\s*\(|(?<![.\w])exec(?:Sync|File|FileSync)?\s*\(|\brequire\s*\(\s*(?:[^'")\s]|(['"])[^'"]*\1\s*[^)\s])|\bimport\s*\(|\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|\bglobalThis\b|\bglobal\s*\[|\bprocess\s*\[|process\.(?:binding|dlopen)|\bworker_threads\b|\bBun\.spawn|\bDeno\.(?:run|Command)|\bvm\./u,
  perl: /\b(?:system|exec|fork|qx|readpipe|syscall|eval)\b|`|\bopen\s*\(?[^;]*["']\s*\||\|\s*["']/u,
  ruby: /\b(?:system|exec|spawn|fork|popen|Open3|Kernel|eval|instance_eval|class_eval|public_send|__send__|exit!)\b|`|%x/u,
  php: /\b(?:system|exec|passthru|shell_exec|proc_open|popen|pcntl_exec|eval|assert|create_function|call_user_func(?:_array)?)\s*\(|`/u,
  lua: /\b(?:os\.execute|io\.popen|loadstring|load|dofile|loadfile)\b/u,
  osascript: /do shell script|doShellScript|run script|runScript|\bdo script\b/iu,
  R: /\b(?:system2?|shell|pipe|eval|source)\s*\(/u,
};
STARTS.Rscript = STARTS.R;
const ENV_DUMP = /\bos\.environ\b(?!\s*(?:\.get\s*\(|\[))|\bos\.environb\b|\bprocess\.env\b(?!\s*(?:\??\.|\[))|\bENV\.(?:to_h|to_a|each|inspect|keys|dup|clone|select|map)\b|%ENV\b|\$_ENV\b(?!\s*\[)|\bgetenv\(\s*\)|\bSys\.getenv\(\s*\)|\bfrom\s+os\s+import\s+[^\n;]*\benviron\b|\brequire\s*\(\s*['"](?:node:)?process['"]\s*\)|\{[^}]*\benv\b[^}]*\}\s*=\s*process\b|\bENVIRON\b(?!\s*\[)/u;
// A single environment read: the key expression after the accessor.
const ENV_READS = [/\bos\.environ\s*\[\s*([^\]]*)\]/gu, /\bos\.environ\.get\s*\(\s*([^),]*)/gu, /\bos\.getenv\s*\(\s*([^),]*)/gu, /\bprocess\.env\s*\[\s*([^\]]*)\]/gu,
  /\bENV\s*\[\s*([^\]]*)\]/gu, /\bENV\.fetch\s*\(\s*([^),]*)/gu, /\$ENV\s*\{\s*([^}]*)\}/gu, /\bENVIRON\s*\[\s*([^\]]*)\]/gu, /\bgetenv\s*\(\s*([^)]*)\)/gu, /\$_ENV\s*\[\s*([^\]]*)\]/gu];
const LITERAL_KEY = /^\s*(['"])([A-Za-z_]\w*)\1\s*$/u;
const FILE_SECRET = /(?<![\w)\]])\.env\b(?!\.(?:example|sample|template|dist)\b)|\bid_(?:rsa|dsa|ecdsa|ed25519)\b|\.pem\b|\.p12\b|\.pfx\b|\.jks\b|\.keystore\b|\.npmrc\b|\.netrc\b|\.pypirc\b|\.git-credentials\b|\.pgpass\b|\.aws\/credentials|\.ssh\b|\.docker\/config\.json|\.config\/gh\b|\.credentials\.json/u;
const INLINE_DELETE = /\b(?:shutil\.rmtree|rmtree|remove_tree|FileUtils\.rm_rf?|os\.removedirs|rmSync|rmdirSync|fs(?:\.promises)?\.(?:rm|rmdir)|promises\.rm|rimraf(?:Sync)?)\s*\(\s*(?:(['"])([^'"]*)\1|([^'"\s)]))/gu;

// What inline code reads from the environment or the disk and what it deletes; null when it only computes.
function inlineRule(body) {
  if (ENV_DUMP.test(body)) return RULE.credential;
  for (const pattern of ENV_READS) {
    for (const [, key] of body.matchAll(pattern)) {
      const literal = LITERAL_KEY.exec(key)?.[2];
      if (literal ? SENSITIVE.test(literal) : !/^\s*$/u.test(key)) return RULE.credential;
    }
  }
  for (const [, name] of body.matchAll(/\bprocess\.env\.([A-Za-z_]\w*)/gu)) if (SENSITIVE.test(name)) return RULE.credential;
  if (FILE_SECRET.test(body)) return RULE.secret;
  for (const [, , literal, dynamic] of body.matchAll(INLINE_DELETE)) {
    if (dynamic || literal === undefined || /^[/~]|(?:^|\/)\.\.(?:\/|$)/u.test(literal)) return RULE.outside;
  }
  return null;
}
/** Whether a string names a secret file. */
export const namesSecretFile = (text) => FILE_SECRET.test(text) || SECRET_NAME.test(`/${text}`);
/** The credential a script reads from its environment; what it hands on whole to a program it starts is not printed. */
export const readsCredential = (code, runner) => {
  const rule = inlineRule(withoutHandedEnvironment(code, runner));
  return rule === RULE.credential ? rule : null;
};
// Code in another language: an environment or secret read, a delete outside the folder, a process call (a forbidden verb
// first) or, for a language the reader knows, any way to start one.
function codeBodyRule(body, program = '') {
  if (program === 'expect') return verbIn(body) ?? (/^\s*spawn\b/u.test(body) ? RULE.launch : null);
  if (program === 'ruby' && /\bENV\b(?!\s*(?:\[|\.fetch\s*\())/u.test(body)) return RULE.credential;
  const inline = inlineRule(body);
  if (inline) return inline;
  if (program === 'dc') return /!/u.test(body) ? verbIn(body) ?? RULE.launch : null;
  const language = LANGUAGE(program);
  if (language) {
    const decoded = language === 'node' ? body.replace(/\\x([0-9a-f]{2})/giu, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})/giu, (m, a, b) => String.fromCharCode(parseInt(a ?? b, 16))) : body;
    return STARTS[language].test(body) || STARTS[language].test(decoded) ? verbIn(decoded) ?? verbIn(body) ?? RULE.launch : null;
  }
  return LAUNCH.test(body) ? verbIn(body) : null;
}

const CODE_FLAGS_BY = {
  __proto__: null,
  php: ['-r'], perl: ['-e', '-E'], ruby: ['-e'], lua: ['-e'], R: ['-e'], Rscript: ['-e'], dc: ['-e', '--expression'], osascript: ['-e'], expect: ['-c'],
  node: ['-e', '-p', '--eval', '--print'], nodejs: ['-e', '-p', '--eval', '--print'], bun: ['-e', '--eval'], tsx: ['-e', '-p', '--eval', '--print'], 'ts-node': ['-e', '-p', '--eval', '--print'],
};
const codeFlagsOf = (program) => (/^(?:python|pypy)[\d.]*$/u.test(program) ? ['-c'] : CODE_FLAGS_BY[program] ?? null);
const AWK = /^[gmn]?awk$/u;
const AWK_EXEC = /\bsystem\s*\(|getline|\|\s*"|\|&/u;
const SED_EXEC = /(?:^|[\s;{}/\d$])e(?:\s|;|$)|\/[gpiImM\d]*e[gpiImM\d]*\s*$/u;
const GIT_RUNS_VALUE = /^(?:core\.(?:sshcommand|pager|editor|askpass|fsmonitor|hookspath)|.*\.(?:cmd|command|helper|textconv)|sequence\.editor|diff\.external)$/iu;
const VERB_PROGRAMS = new Set(['git', 'npm', 'pnpm', 'yarn', 'bun', 'gh', 'cargo', 'twine', 'changeset', 'defaults']);
const TMUX_RUNS = /^(?:new|new-session|new-window|neww|split-window|splitw|respawn-pane|respawnp|respawn-window|respawnw|run-shell|run|send-keys|send|display-popup|popup)$/u;
const TMUX_VALUED = new Set(['-s', '-n', '-t', '-c', '-x', '-y', '-F', '-e', '-T', '-l', '-w', '-h', '-S']);
const SSH_VALUED = ['-p', '-i', '-l', '-o', '-F', '-J', '-L', '-R', '-D', '-b', '-c', '-E', '-e', '-m', '-O', '-Q', '-S', '-W', '-w', '-B'];

// The text a program runs from its own arguments: shell text, code in another language, or awk/sed text that launches.
function embeddedBodies(program, args) {
  const bodies = [];
  // The words after the leading options (an option in `valued` takes the next word).
  const positional = (valued = []) => {
    let at = 0;
    while (at < args.length && args[at].startsWith('-')) at += valued.includes(args[at]) ? 2 : 1;
    return args.slice(at);
  };
  const flagValues = (flags) => args.flatMap((word, at) => (flags.includes(word) && at + 1 < args.length ? [args[at + 1]] : []));
  const shell = (body) => { if (body) bodies.push({ kind: 'shell', body }); };
  if (SHELLS.test(program)) {
    const at = args.findIndex((word) => /^-[A-Za-z]*c$/u.test(word));
    if (at !== -1) shell(args[at + 1]);
  }
  const codeFlags = codeFlagsOf(program);
  if (codeFlags) for (const body of flagValues(codeFlags)) bodies.push({ kind: 'code', body, program });
  if (AWK.test(program)) {
    const [script = ''] = positional(['-F', '-v', '-f']);
    if (AWK_EXEC.test(script)) bodies.push({ kind: 'launched', body: script });
  }
  if (program === 'sed') {
    const given = flagValues(['-e', '--expression']);
    // A sed script's `/` divides its parts, so the command it runs is read with each part as a word.
    for (const script of given.length ? given : positional(['-f']).slice(0, 1)) if (SED_EXEC.test(script)) bodies.push({ kind: 'launched', body: script.replaceAll('/', ' ') });
  }
  if (/^(?:n?vim?|vi|ex|view|gvim)$/u.test(program)) {
    for (const value of [...flagValues(['-c', '--cmd']), ...args.filter((w) => w.startsWith('+')).map((w) => w.slice(1))]) shell(/^:?\s*!(.*)$/su.exec(value)?.[1]);
  }
  if (/^(?:less|more|most|man)$/u.test(program)) for (const word of args.filter((w) => w.startsWith('+'))) shell(/^\+:?\s*!(.*)$/su.exec(word)?.[1]);
  if (program === 'git') {
    for (let at = 0; at < args.length && args[at].startsWith('-'); at += 1) {
      if (args[at] !== '-c') { if (GIT_VALUE_FLAGS.has(args[at])) at += 1; continue; }
      const [key, ...value] = String(args[at + 1] ?? '').split('=');
      const text = value.join('=');
      if (/^alias\./iu.test(key) && text.startsWith('!')) shell(text.slice(1));
      else if (GIT_RUNS_VALUE.test(key)) shell(text);
      at += 1;
    }
  }
  if (program === 'watch') shell(positional(['-n', '--interval']).join(' '));
  if (program === 'tmux') {
    const at = args.findIndex((w) => TMUX_RUNS.test(w));
    const words = [];
    for (let i = at + 1; at !== -1 && i < args.length; i += 1) {
      if (TMUX_VALUED.has(args[i])) { i += 1; continue; }
      if (!args[i].startsWith('-')) words.push(args[i]);
    }
    shell(words.join(' '));
  }
  if (program === 'script') {
    const given = flagValues(['-c', '--command']);
    if (given.length) given.forEach(shell);
    else shell(positional(['-t', '-F', '-T']).slice(1).join(' '));
  }
  if (program === 'parallel') {
    const words = positional(['-j', '--jobs', '-S']);
    const sep = words.indexOf(':::');
    const template = (sep === -1 ? words : words.slice(0, sep)).join(' ');
    for (const value of sep === -1 ? [''] : words.slice(sep + 1).filter((w) => w !== ':::')) shell(`${template} ${value}`.trim());
  }
  if (program === 'ssh' || program === 'slogin') shell(positional(SSH_VALUED).slice(1).join(' '));
  if (program === 'deno' && args[0] === 'eval') bodies.push({ kind: 'code', body: args[1] ?? '', program });
  if (program === 'nodemon') for (const value of flagValues(['--exec', '-e'])) shell(value);
  if (program === 'nix-shell') for (const value of flagValues(['--run', '--command'])) shell(value);
  if (program === 'concurrently') for (const word of positional()) shell(word);
  if (program === 'yarn' && args.includes('foreach')) shell(args.slice(args.indexOf('foreach') + 1).join(' '));
  if (program === 'lerna' && args[0] === 'exec') shell((args.includes('--') ? args.slice(args.indexOf('--') + 1) : args.slice(1)).join(' '));
  return bodies;
}

// ---- one segment -------------------------------------------------------------------------------------------------
// The options of `npx`-style launchers; a `-c` / `--call` body runs as shell. Returns { body, bodyX } or the words left.
function launcherArgs(w, x, from) {
  let at = from;
  while (at < w.length && w[at].startsWith('-') && w[at] !== '-') {
    const word = w[at];
    if (word === '--') { at += 1; break; }
    if (word === '-c' || word === '--call') return { body: w[at + 1] ?? '', bodyX: x[at + 1] };
    if (word.startsWith('--call=')) return { body: word.slice(7), bodyX: x[at] };
    if (/^-c./u.test(word)) return { body: word.slice(2), bodyX: x[at] };
    at = skipOptions(w, at, LAUNCHER_OPTIONS, true).at;
  }
  return { w: w.slice(at), x: x.slice(at) };
}

// Peels the programs in front of the one that runs (assignments, groups, wrappers, launchers, `env`, `flock`). Returns
// that program's words, or null when nothing runs from them: its body was judged, it only looks a name up, or none is left.
function peel(w, x, assigns, cx, found) {
  const runBody = (body, expanded) => {
    if (expanded) found.push(RULE.expansion);
    cx.sink?.push(body);
    found.push(...allRules(body, cx.depth + 1, cx.sink));
  };
  for (let step = 0; step < 24; step += 1) {
    while (w.length && ASSIGN.test(w[0])) { assigns.push(w[0]); w = w.slice(1); x = x.slice(1); }
    while (w.length && GROUP.has(w[0])) { w = w.slice(1); x = x.slice(1); }
    while (w.length && w[0] === '--') { w = w.slice(1); x = x.slice(1); }
    const subRunner = { dotenvx: 'run', mise: 'exec', uv: 'run', poetry: 'run', bundle: 'exec', conda: 'run', direnv: 'exec', op: 'run' }[baseName(w[0] ?? '')];
    if (subRunner && w[1] === subRunner) { const cut = baseName(w[0]) === 'direnv' ? 3 : 2; w = w.slice(cut); x = x.slice(cut); continue; }
    if (!w.length) return null;
    if (x[0] || /[$`]/u.test(w[0])) { found.push(RULE.expansion); return null; }
    const name = baseName(w[0]);
    if (['sudo', 'doas'].includes(name)) { found.push(RULE.sudo); return null; }
    if (HOSTS.has(name)) {
      found.push(RULE.unresolved);
      for (let at = 1; at < w.length; at += 1) if (printsCredential(w.slice(at))) found.push(RULE.credential);
      return null;
    }
    if (Object.hasOwn(RUNNER, name)) {
      if (name === 'command' && /^-\w*[vV]/u.test(w[1] ?? '')) return null;
      const { at, unknown } = skipOptions(w, 1, RUNNER[name]);
      if (unknown) found.push(RULE.unresolved);
      const cut = at + (RUNNER[name].skip ?? 0);
      w = w.slice(cut);
      x = x.slice(cut);
      continue;
    }
    if (name === 'env') {
      let at = 1;
      let split = null;
      let splitX = false;
      while (at < w.length) {
        const word = w[at];
        if (word === '--') { at += 1; break; }
        if (ASSIGNISH.test(word)) { assigns.push(word); at += 1; continue; }
        if (!word.startsWith('-') || word === '-') break;
        if (word.startsWith('--')) {
          const option = word.split('=')[0];
          if (option === '--split-string') {
            split = word.includes('=') ? word.slice(word.indexOf('=') + 1) : w[at + 1] ?? '';
            splitX = word.includes('=') ? x[at] : x[at + 1];
            at += word.includes('=') ? 1 : 2;
          } else if (['--unset', '--chdir', '--argv0', '--block-signal', '--default-signal', '--ignore-signal'].includes(option) && !word.includes('=')) at += 2;
          else {
            if (!word.includes('=') && !['--ignore-environment', '--null', '--debug', '--help', '--version'].includes(option)) found.push(RULE.unresolved);
            at += 1;
          }
          continue;
        }
        let used = 1;
        for (let i = 1; i < word.length; i += 1) {
          if (word[i] === 'S') { const attached = word.slice(i + 1); split = attached || (w[at + 1] ?? ''); splitX = attached ? x[at] : x[at + 1]; used = attached ? 1 : 2; break; }
          if ('uCPa'.includes(word[i])) { used = i + 1 < word.length ? 1 : 2; break; }
          if (!'i0v'.includes(word[i])) found.push(RULE.unresolved);
        }
        at += used;
      }
      if (split !== null) {
        const tail = w.slice(at);
        if (x.slice(at).some(Boolean)) found.push(RULE.expansion);
        runBody(`${split.replace(/\\_/gu, ' ')} ${tail.join(' ')}`.trim(), splitX);
        return null;
      }
      if (at >= w.length) { found.push(RULE.credential); return null; }
      w = w.slice(at);
      x = x.slice(at);
      continue;
    }
    if (name === 'flock') {
      let at = 1;
      let fileSeen = false;
      let body = null;
      while (at < w.length) {
        const word = w[at];
        if (word === '-c' || word === '--command') { body = [w[at + 1] ?? '', x[at + 1]]; break; }
        if (word.startsWith('--command=')) { body = [word.slice(10), x[at]]; break; }
        if (/^-c./u.test(word)) { body = [word.slice(2), x[at]]; break; }
        if (word.startsWith('-') && word !== '-') {
          const read = skipOptions(w, at, { sn: 'sexnuo', sv: 'wE', lv: ['--timeout', '--conflict-exit-code'], ln: ['--shared', '--exclusive', '--nonblock', '--unlock', '--close', '--no-fork'] }, true);
          if (read.unknown) found.push(RULE.unresolved);
          at = read.at;
        } else if (!fileSeen) { fileSeen = true; at += 1; } else break;
      }
      if (body) { runBody(body[0], body[1]); return null; }
      w = w.slice(at);
      x = x.slice(at);
      continue;
    }
    if (name === 'su') {
      found.push(RULE.sudo);
      const at = w.findIndex((word) => word === '-c' || word === '--command' || /^--command=|^-c./u.test(word));
      if (at !== -1) runBody(w[at] === '-c' || w[at] === '--command' ? w[at + 1] ?? '' : w[at].replace(/^--command=|^-c/u, ''), x[at] || x[at + 1]);
      return null;
    }
    let from = name === 'npx' || name === 'bunx' ? 1 : null;
    if (Object.hasOwn(LAUNCH_SUBS, name)) {
      let at = 1;
      while (at < w.length && w[at].startsWith('-')) at += MANAGER_VALUE_FLAGS.has(w[at]) ? 2 : 1;
      if (LAUNCH_SUBS[name].has(w[at])) from = at + 1;
      else if (name === 'npm' && w[at] === 'explore') {
        const dash = w.indexOf('--', at);
        if (dash === -1) return null;
        w = w.slice(dash + 1);
        x = x.slice(dash + 1);
        continue;
      }
    }
    if (from !== null) {
      const next = launcherArgs(w, x, from);
      if (next.body !== undefined) { runBody(next.body, next.bodyX); return null; }
      if (!next.w.length) return null;
      if (name === 'npx' || name === 'bunx') preloadFlags(name, w.slice(1), found);
      w = next.w;
      x = next.x;
      continue;
    }
    return { w, x };
  }
  found.push(RULE.unresolved);
  return null;
}

const SAFE_MODULES = new Set(['pytest', 'unittest', 'pip', 'venv', 'http.server', 'json.tool', 'compileall', 'black', 'ruff', 'mypy', 'flake8', 'coverage', 'tox', 'build', 'ensurepip', 'doctest', 'timeit', 'py_compile', 'pylint', 'isort']);
const SHELL_STDIN = /^(?:\S*\/)?(?:(?:ba|z|da|k|fi|a)?sh|csh|tcsh|mksh|pwsh|powershell|tclsh|expect)$/u;
const OPEN_RUNS = /\.(?:command|sh|tool|terminal|workflow|app|scpt|applescript|pkg|dmg|jar)$/iu;

function judgeSegment(seg, cx, found) {
  const runBody = (body, expanded) => {
    if (expanded) found.push(RULE.expansion);
    cx.sink?.push(body);
    found.push(...allRules(body, cx.depth + 1, cx.sink));
  };
  const assigns = [];
  const program = peel(seg.w, seg.x, assigns, cx, found);
  for (const assign of assigns) pickedBinding(assign.slice(0, assign.indexOf('=')), assign.slice(assign.indexOf('=') + 1), found);
  if (!program) return;
  const { w: words, x: marks } = program;
  if (/\{[^}]*,[^}]*\}/u.test(words[0])) found.push(RULE.expansion);
  const prog = baseName(words[0]);
  const args = words.slice(1);
  // `python -m name` searches PYTHONPATH first: a module of the project can be named like a library.
  if (/^python[\d.]*$/u.test(prog) && assigns.some((word) => /^PYTHONPATH=./u.test(word)) && args.includes('-m') && !SAFE_MODULES.has(args[args.indexOf('-m') + 1])) found.push(RULE.picked);
  const named = [prog, ...args];
  if (printsCredential(named)) found.push(RULE.credential);
  if (words[0] !== '[' && words[0] !== '[[' && /[*?[]/u.test(words[0])) found.push(RULE.expansion);
  if (VERB_PROGRAMS.has(prog) && /[$`]/u.test(verbWord(named))) found.push(RULE.expansion);
  if (VERB_PROGRAMS.has(prog) && (/[*?[]/u.test(verbWord(named)) || /\{[^}]*,[^}]*\}/u.test(verbWord(named)))) found.push(RULE.expansion);
  if (prog === 'rm' && args.some((word) => /^-[A-Za-z]*[rR]/u.test(word) || word === '--recursive') && marks.slice(1).some(Boolean)) found.push(RULE.expansion);
  if (prog === 'find' && args.includes('-delete') && marks.slice(1).some(Boolean)) found.push(RULE.expansion);
  if (/^python[\d.]*$/u.test(prog) && args[0] === '-m' && args[1] === 'twine' && args.includes('upload')) found.push(RULE.forbidden);
  if (prog === 'pytest' || prog === 'py.test' || (/^python[\d.]*$/u.test(prog) && args[0] === '-m' && args[1] === 'pytest')) {
    const rest = prog.startsWith('python') ? args.slice(2) : args;
    for (let at = 0; at < rest.length; at += 1) {
      const word = rest[at];
      const pluginValue = word === '-p' ? rest[at + 1] ?? '' : /^-p(.+)/u.exec(word)?.[1];
      if (pluginValue !== undefined && pluginValue && !pluginValue.startsWith('no:')) found.push(RULE.picked);
      if (/^--override-ini=/u.test(word) && /-p(?![\w:]*no:)/u.test(word) && !/no:/u.test(word)) found.push(RULE.picked);
    }
  }
  if (baseName(seg.w.find((word) => !ASSIGN.test(word) && !GROUP.has(word)) ?? '') === 'xargs') {
    const fed = seg.from ? seg.from.w.slice(1).filter((word) => !word.startsWith('-')) : [];
    const pipedIn = Boolean(seg.from) || seg.redir.some(({ op }) => op === '<');
    if (pipedIn && VERB_PROGRAMS.has(prog)) {
      if (seg.from && baseName(seg.from.w[0] ?? '') === 'cat') found.push(RULE.unresolved);
      else { const rule = allRules([prog, ...args, ...fed].join(' '), cx.depth + 1, cx.sink); if (rule.length) found.push(...rule); }
    } else if (pipedIn && (SHELLS.test(prog) || INTERPRETERS.test(prog))) found.push(RULE.unresolved);
    else if (pipedIn && prog === 'rm' && args.some((word) => /^-[A-Za-z]*[rR]/u.test(word))) found.push(RULE.outside);
  }
  const verb = (prog === 'git' ? historyVerb(named) : null) ?? releaseVerb(named);
  if (verb) found.push(verb);
  if (prog === 'git') gitExtras(named, found, (text) => runBody(text, false));
  if (prog === 'gh') { const rule = ghRule(args); if (rule) found.push(rule); }
  if (MANAGERS.has(prog) || prog === 'turbo') managerRules(prog, args, found);
  preloadFlags(prog, args, found);
  bindingsOf(prog, args, found);
  const sent = sendRule(prog, args, seg);
  if (sent) found.push(sent);
  // A crontab install schedules code nobody reads here: a host-config write.
  if (prog === 'crontab' && !args.every((word) => word === '-l')) found.push(RULE.forbidden);
  if (prog === 'open' && (OPEN_RUNS.test(args.at(-1) ?? '') || args.some((word, at) => word === '-a' && /^(?:Terminal|iTerm2?|Script Editor|Automator)/iu.test(args[at + 1] ?? '')))) found.push(RULE.launch);
  if (AWK.test(prog)) {
    const [script = ''] = args.filter((word, at) => !word.startsWith('-') && !['-F', '-v', '-f'].includes(args[at - 1]));
    const rule = inlineRule(script);
    if (rule) found.push(rule);
  }
  if (SHELLS.test(prog)) {
    const at = args.findIndex((word) => /^-[A-Za-z]*c$/u.test(word));
    if (at !== -1 && marks[at + 2]) found.push(RULE.expansion);
  }
  for (const { kind, body, program: language } of embeddedBodies(prog, args)) {
    if (kind === 'shell' && /(?:^|\s)(?:\{\}|%)(?:\s|$)/u.test(body)) found.push(RULE.unresolved);
    else if (kind === 'shell') runBody(body, false);
    else if (kind === 'launched') { const rule = verbIn(body); if (rule) found.push(rule); } else { const rule = codeBodyRule(body, language); if (rule) found.push(rule); }
  }
  // Code attached to its flag (`python3 -c'..'`, `node -e'..'`) is a body the reader would have to cut apart.
  const codeFlags = codeFlagsOf(prog);
  if (codeFlags && args.some((word) => codeFlags.some((flag) => (flag.length === 2 ? word.startsWith(flag) && word.length > 2 && !word.startsWith('--') : word.startsWith(`${flag}=`))))) found.push(RULE.unresolved);
  if ((prog === 'at' || prog === 'batch') && seg.here) runBody(seg.here.text, seg.here.x);
  if (prog === 'launchctl' && ['load', 'submit', 'bootstrap', 'kickstart', 'start', 'enable', 'bsexec', 'asuser', 'kill'].includes(args.find((word) => !word.startsWith('-')))) found.push(RULE.forbidden);
  if (prog === 'eval') {
    if (marks.slice(1).some(Boolean)) found.push(RULE.expansion);
    if (args.length) runBody(args.join(' '), false);
  }
  if ((prog === 'source' || prog === '.') && marks.slice(1).some(Boolean)) found.push(RULE.unresolved);
  if (prog === 'trap' && args.length && !args[0].startsWith('-')) runBody(args[0], marks[1]);
  if (prog === 'alias') for (const word of args) if (word.includes('=')) runBody(word.slice(word.indexOf('=') + 1), false);
  if (prog === 'find') {
    for (let at = 0; at < args.length; at += 1) {
      if (!/^-(?:exec|execdir|ok|okdir)$/u.test(args[at])) continue;
      let end = at + 1;
      while (end < args.length && args[end] !== ';' && args[end] !== '+') end += 1;
      const sub = args.slice(at + 1, end);
      const subX = marks.slice(at + 2, end + 1);
      if (sub[0] === '{}' || !sub.length) found.push(RULE.unresolved);
      else judgeSegment({ w: sub, x: subX, here: null, redir: [], from: null, sep: ';' }, cx, found);
      at = end;
    }
  }
  // Code fed to an interpreter on its standard input: a here-string, or what an `echo` or `printf` in front of it prints.
  const reads = !args.some((word) => !word.startsWith('-')) || args.includes('-') || (SHELL_STDIN.test(prog) && args.includes('-s'));
  if ((SHELL_STDIN.test(prog) || INTERPRETERS.test(prog)) && reads && !(codeFlags && args.some((word) => codeFlags.includes(word)))) {
    const judge = (text) => {
      if (SHELL_STDIN.test(prog)) { runBody(text, false); return; }
      const rule = codeBodyRule(text, prog);
      if (rule) found.push(rule);
    };
    if (seg.here) {
      if (seg.here.x) found.push(RULE.expansion);
      judge(seg.here.text);
    } else if (seg.from) {
      const feeder = baseName(seg.from.w[0] ?? '');
      if (feeder === 'echo' || feeder === 'printf') {
        if (seg.from.x.some(Boolean)) found.push(RULE.expansion);
        const printed = seg.from.w.slice(1).filter((word) => !/^-[neE]+$/u.test(word)).join(' ');
        judge(feeder === 'printf' || seg.from.w.includes('-e') ? decodeAnsiC(printed) : printed);
      } else if (!['cat', 'curl', 'wget', 'tail', 'head'].includes(feeder)) found.push(RULE.unresolved);
    }
  }
}

const verbWord = (named) => (named[0] === 'git' ? gitSub(named).sub : named.slice(1).find((w) => !w.startsWith('-')) ?? '');
const PIPED_TO_AT = /(?:^|[;&|(]\s*)(?:echo|printf)\s+([^|;&\n]*)\|\s*(?:\S*\/)?(?:at|batch)\b/gu;
const CONFIG_FILE = /(?:^|[\s/='"])(?:\.npmrc|\.yarnrc(?:\.yml)?|\.pnpmfile\.[cm]?js|bunfig\.toml)(?=$|[\s;&|)'"])/u;
const ZSH_RUNS = /[*?\])]\([^)]*(?:\be:|\+[A-Za-z_])|\bsetopt\b[^;\n]*\bglob_?subst\b|\bunsetopt\b[^;\n]*\bno_?glob_?subst\b/iu;
const PROC_ENVIRON = /\/proc\/[^/\s]+\/environ\b/u;

// Every rule of (a), (b: a credential printer) and (d) the text of a command breaks. `depth` bounds nested shells; `sink`,
// when given, collects each shell body read on the way (deniedByPaths reads them for paths).
function allRules(command, depth = 0, sink = null) {
  if (depth > 8) return [RULE.forbidden];
  const found = [];
  // A here-doc marker in quotes or in a comment opens nothing: the lines behind it run, so they are read too.
  const marked = withoutFalseMarkers(command);
  if (marked !== command) found.push(...allRules(marked, depth + 1, sink));
  const cx = { depth, sink };
  if (PIPED_DOWNLOAD.test(command)) found.push(RULE.download);
  const { text, bodies } = splitHeredocs(command);
  for (const { feeder, body, program } of [...bodies, ...quotedCode(text)]) {
    if (feeder === 'shell') {
      sink?.push(body);
      found.push(...allRules(body, depth + 1, sink));
    } else if (feeder === 'code') {
      const rule = codeBodyRule(body, program);
      if (rule) found.push(rule);
    }
  }
  for (const words of segmentsOf(dataBlanked(command))) {
    if (printsCredential(words)) found.push(RULE.credential);
    const used = unwrapped(words);
    if (['sudo', 'doas'].includes(used[0])) found.push(RULE.sudo);
    const rule = (used[0] === 'git' ? historyVerb(used) : null) ?? releaseVerb(used);
    if (rule) found.push(rule);
  }
  const { segments, flags } = tokenize(text);
  if (flags.has('secretvar') || flags.has('indirect')) found.push(RULE.credential);
  if (flags.has('zshexpand') || flags.has('deep')) found.push(RULE.unresolved);
  for (const seg of segments) judgeSegment(seg, cx, found);
  // `PWD=docs; cd src; rm -rf $PWD/x`: a name that is plain to read has another value than the one meant.
  const given = segments.flatMap(({ w }) => w.map((word) => /^(PWD|OLDPWD|TMPDIR|USER|LOGNAME|HOSTNAME)\+?=/u.exec(word)?.[1]).filter(Boolean));
  if (given.length && segments.some(({ w }) => /^(?:rm|find)$/u.test(baseName(w.find((word) => !GROUP.has(word) && !ASSIGN.test(word)))) && w.some((word) => given.some((name) => word.includes(`$${name}`) || word.includes(`\${${name}}`))))) found.push(RULE.expansion);
  for (const [, fed] of text.matchAll(PIPED_TO_AT)) found.push(...allRules(fed.replace(/['"]/gu, ''), depth + 1, sink));
  if (ZSH_RUNS.test(text)) found.push(RULE.unresolved);
  if (PROC_ENVIRON.test(text)) found.push(RULE.credential);
  if (CONFIG_FILE.test(text) && canWrite(text)) found.push(RULE.picked);
  return found;
}

// ---- what a command runs from files ------------------------------------------------------------------------------------
// For the layer that knows the disk (zero-touch.mjs): every program the command starts, with the folder a literal `cd`
// moved it to, and every file the same command writes first (`text` is what it writes when that is literal) or gives a new
// path with `cp`, `mv` or `ln` (`renames`). Shell bodies
// are read too. `unresolved` marks a folder or a word the reader cannot follow; `unknownWrite` code or an in-place edit
// that changes a file by means the reader cannot see.
const IN_PLACE = /^-[A-Za-z]*i/u;
const CODE_WRITES = /\bopen\s*\([^)]*['"][wax+]|write_text|write_bytes|\.write\s*\(|writeFile|appendFile|createWriteStream|File\.(?:write|open)|file_put_contents/u;
export function invocations(command) {
  const out = { runs: [], writes: [], renames: [], bodies: [], unknownWrite: false, unresolved: false };
  let order = 0;
  const read = (text, depth, startDir) => {
    if (depth > 6) { out.unresolved = true; return; }
    if (depth) out.bodies.push({ text, dir: startDir });
    const { text: plain, bodies } = splitHeredocs(text);
    for (const { feeder, body } of bodies) {
      if (feeder === 'shell') read(body, depth + 1, startDir);
      else if (feeder === 'code' && CODE_WRITES.test(body)) out.unknownWrite = true;
    }
    let heredoc = 0;
    let dir = startDir;
    const { segments } = tokenize(plain);
    const visit = (seg, words, marks, assigns) => {
      const prog = baseName(words[0]);
      const args = words.slice(1);
      if (prog === 'cd' || prog === 'pushd') {
        const target = args.find((word) => !word.startsWith('-'));
        if (dir === null || !target || target === '-' || marks.slice(1).some(Boolean) || /^~/u.test(target)) dir = null;
        else dir = isAbsolute(target) ? target : join(dir, target);
        return;
      }
      if (prog === 'popd') { dir = null; return; }
      let runDir = dir;
      if (prog === 'ruby') {
        const at = args.findIndex((word) => word === '-C');
        const attached = at === -1 ? args.find((word) => /^-C.+$/u.test(word)) : null;
        const target = at !== -1 ? args[at + 1] : attached ? attached.slice(2) : null;
        if (target && dir !== null) runDir = isAbsolute(target) ? target : join(dir, target);
      }
      order += 1;
      out.runs.push({ prog, exe: words[0], args, marks: marks.slice(1), assigns, seg, dir: runDir, at: order });
      for (const body of embeddedShellBodies(prog, args)) read(body, depth + 1, runDir);
      if (prog === 'eval' && args.length) read(args.join(' '), depth + 1, dir);
      if (seg.here && SHELL_STDIN.test(prog)) read(seg.here.text, depth + 1, dir);
      if (prog === 'find') {
        for (let at = 0; at < args.length; at += 1) {
          if (!/^-(?:exec|execdir|ok|okdir)$/u.test(args[at])) continue;
          let end = at + 1;
          while (end < args.length && args[end] !== ';' && args[end] !== '+') end += 1;
          const sub = args.slice(at + 1, end);
          const subMarks = marks.slice(at + 2, end + 1);
          if (!sub.length || sub[0] === '{}') out.unresolved = true;
          else { const sink = []; const inner = peel(sub, subMarks, [], { depth, sink }, []); if (inner) visit({ ...seg, redir: [], here: null, from: null }, inner.w, inner.x, []); }
          at = end;
        }
      }
      const codeFlags = codeFlagsOf(prog);
      for (const { kind, body } of embeddedBodies(prog, args)) {
        if (kind === 'code' && codeFlags && CODE_WRITES.test(body)) out.unknownWrite = true;
        // What an awk `system()` or a sed `e` runs may be a file this command wrote.
        if (kind === 'launched' && (out.unknownWrite || out.writes.length)) out.unresolved = true;
      }
      if (seg.here && INTERPRETERS.test(prog) && CODE_WRITES.test(seg.here.text)) out.unknownWrite = true;
      if ((prog === 'sed' || prog === 'perl' || prog === 'ed') && args.some((word) => IN_PLACE.test(word))) out.unknownWrite = true;
      // zsh's echo reads backslash escapes and bash's does with -e, so an echo is judged as written and as decoded.
      const literal = (prog === 'echo' || prog === 'printf') ? decodeAnsiC(args.filter((word) => !/^-[neE]+$/u.test(word)).join(' ')) : null;
      const printed = (prog === 'echo' || prog === 'printf') ? args.filter((word) => !/^-[neE]+$/u.test(word)).join(' ') : null;
      const note = (file, text, copyOf = null, raw = null) => { if (file && !marks.slice(1).some(Boolean)) out.writes.push({ file, dir, text, raw, copyOf, at: order }); else out.unresolved = true; };
      for (const { op, target } of seg.redir) {
        if (/^(?:>|>>|>\||&>|&>>)$/u.test(op) && !DEVICES.test(target)) {
          let text = literal;
          if (text === null && prog === 'cat' && seg.redir.some((r) => r.op.startsWith('<<'))) text = bodies.filter(({ feeder }) => feeder !== 'shell')[heredoc]?.body ?? null;
          if (text === null && prog === 'tee') text = null;
          note(target, text, null, text === literal ? printed : null);
        }
      }
      if (seg.redir.some((r) => r.op.startsWith('<<'))) heredoc += 1;
      if (prog === 'tee') for (const word of args) if (!word.startsWith('-')) note(word, seg.from && /^(?:echo|printf)$/u.test(baseName(seg.from.w[0] ?? '')) ? seg.from.w.slice(1).join(' ') : null);
      if (['cp', 'mv', 'install', 'ln', 'rsync'].includes(prog)) {
        const given = args.filter((word) => !word.startsWith('-'));
        const flag = args.findIndex((word) => /^(?:-[a-zA-Z]*t|--target-directory)$/u.test(word));
        const into = flag >= 0 ? args[flag + 1] : prog === 'ln' && given.length === 1 ? '.' : given.at(-1);
        if (['install', 'rsync'].includes(prog) || marks.slice(1).some(Boolean)) { if (given.length) note(into, null); }
        else for (const from of given.filter((word) => word !== into)) {
          const symbolic = prog === 'ln' && args.some((word) => /^(?:-[a-zA-Z]*s[a-zA-Z]*|--symbolic)$/u.test(word));
          out.renames.push({ to: into, from, dir, link: prog === 'ln', symbolic, many: flag >= 0 || given.length > 2, at: order });
        }
      }
      if (prog === 'curl') args.forEach((word, at) => { if (/^(?:-o|--output)$/u.test(word)) note(args[at + 1], null); else if (/^-o.|^--output=/u.test(word)) note(word.replace(/^--output=|^-o/u, ''), null); });
      if (prog === 'wget') args.forEach((word, at) => { if (/^(?:-O|--output-document)$/u.test(word)) note(args[at + 1], null); else if (/^--output-document=/u.test(word)) note(word.slice(18), null); });
    };
    for (const seg of segments) {
      const assigns = [];
      const sink = [];
      const program = peel(seg.w, seg.x, assigns, { depth, sink }, []);
      for (const body of sink) read(body, depth + 1, dir);
      // A package manager that only launches the program (`npx tsc`) still reads the settings files of its folder.
      const lead = seg.w.findIndex((word) => !ASSIGN.test(word) && !GROUP.has(word));
      const head = lead === -1 ? '' : baseName(seg.w[lead]);
      if (['npx', 'bunx', 'npm', 'pnpm', 'yarn', 'bun'].includes(head) && (!program || baseName(program.w[0]) !== head)) {
        order += 1;
        out.runs.push({ prog: head, exe: seg.w[lead], args: seg.w.slice(lead + 1), marks: seg.x.slice(lead + 1), assigns, seg, dir, at: order, launcher: true });
      }
      if (program) visit(seg, program.w, program.x, assigns);
    }
  };
  read(String(command ?? ''), 0, '.');
  return out;
}
// Shell text a program runs from its arguments (`bash -c`), for the readers above that follow it.
function embeddedShellBodies(prog, args) {
  return embeddedBodies(prog, args).filter(({ kind }) => kind === 'shell').map(({ body }) => body);
}

// Go, Swift, Java and the like: the ways they start a process.
const GENERIC_STARTS = /\bexec\.Command|\bos\/exec|\bProcess\s*\(|\bNSTask\b|Runtime\.getRuntime|\bProcessBuilder\b|\bsyscall\.Exec|\bpopen\s*\(|\bsystem\s*\(/u;
export { SAFE_MODULES, LANGUAGE };
/** The rule a script's text breaks when `language` runs it (`shell`, `make`, `awk`, `generic` or an interpreter name); null when harmless. */
export function scriptTextRule(text, language) {
  const body = String(text ?? '');
  if (body.includes('\0')) return null; // a compiled program: a documented limit
  if (language === 'shell') {
    const text = deniedByText(body);
    if (text) return text;
    for (const line of body.split('\n')) {
      const stripped = line.trim().replace(/^(?:exec|spawn|command|nice(?:\s+-\S+)*|time|sudo|timeout\s+\S+|env\s+(?:\w+=\S+\s+)*)\s+/u, '');
      if (/^git\s/u.test(stripped)) { const rule = verbIn(stripped); if (rule) return rule; }
    }
    return null;
  }
  if (language === 'make') return deniedByText(body.split('\n').filter((line) => line.startsWith('\t')).map((line) => line.replace(/^\t[@+-]*\s*/u, '')).join('\n'));
  if (language === 'awk') return AWK_EXEC.test(body) ? verbIn(body) ?? RULE.launch : inlineRule(body);
  if (language === 'generic') return inlineRule(body) ?? (LAUNCH.test(body) || GENERIC_STARTS.test(body) ? verbIn(body) ?? RULE.launch : null);
  return codeBodyRule(body, language);
}

/** Whether the command prints a credential or reads, sends or links a secret: refused in both modes, so no answer word can run it. */
export const secretUseIn = (command) => { const found = allRules(String(command ?? '')); return found.includes(RULE.credential) || found.includes(RULE.secret); };

/** Whether the command prints a credential: in any segment, shell body, program argument or inline code. */
export const credentialIn = (command) => allRules(String(command ?? '')).includes(RULE.credential);

/** Rules (a), (b: a credential printer) and (d) read from the text; a download or a credential printer is named first. */
export function deniedByText(command) {
  const found = allRules(command);
  return [RULE.download, RULE.credential].find((rule) => found.includes(rule)) ?? found[0] ?? null;
}

// A git verb that makes a commit. Giving up (--abort, --quit), a fast-forward only merge or pull, and a pick or revert
// that stops before its commit make none.
function makesCommit(words) {
  const { sub, rest } = gitSub(words);
  if (sub === 'commit') return true;
  if (has(rest, '--abort', '--quit')) return false;
  if (sub === 'merge' || sub === 'pull') return !has(rest, '--ff-only');
  if (sub === 'cherry-pick' || sub === 'revert') return !has(rest, '-n', '--no-commit');
  return sub === 'am';
}
const commitInCode = (code) => {
  const tokens = code.split(/[^\w./@+-]+/u).filter(Boolean);
  return LAUNCH.test(code) && tokens.some((token, at) => token.split('/').at(-1) === 'git' && makesCommit(['git', ...tokens.slice(at + 1)]));
};

/** Whether the command makes a commit, in a running segment, a shell body or a process call of interpreter code: allowed only inside a valid run charter. */
export function commitsIn(command) {
  const { text, bodies } = splitHeredocs(command);
  if ([...bodies, ...quotedCode(text)].some(({ feeder, body }) => (feeder === 'shell' ? commitsIn(body) : feeder === 'code' && commitInCode(body)))) return true;
  return segmentsOf(dataBlanked(command)).some((words) => {
    const used = unwrapped(words);
    return used[0] === 'git' && makesCommit(used);
  });
}

// Programs that only read (or only move the shell): a command made of these alone cannot write.
const READERS = new Set(['cat', 'head', 'tail', 'less', 'more', 'ls', 'wc', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'find', 'stat', 'file', 'diff',
  'cmp', 'comm', 'sed', 'awk', 'jq', 'yq', 'sort', 'uniq', 'cut', 'tr', 'nl', 'column', 'echo', 'printf', 'date', 'pwd', 'which', 'whereis', 'type',
  'true', 'false', 'test', '[', '[[', 'basename', 'dirname', 'realpath', 'readlink', 'du', 'df', 'tree', 'id', 'whoami', 'uname', 'hostname', 'sleep',
  'seq', 'md5', 'md5sum', 'shasum', 'sha256sum', 'cd', 'for', 'in', 'case', 'export', 'local', 'declare', 'unset', 'shift', 'return', 'break',
  'continue', 'exit', 'set', 'wait', 'read', ':', 'git', 'sysctl']);
const GIT_READS = new Set(['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'grep', 'blame', 'describe', 'shortlog', 'branch', 'remote', 'cat-file', 'ls-tree']);
const WRITE_REDIRECT = />>?(?!\s*(?:&|\/dev\/(?:null|stdout|stderr|tty)\b))/u;
const QUOTED_TEXT = /'[^']*'|"(?:[^"\\]|\\[\s\S])*"/gu;
const PATH_ASSIGNED = /(?:^|[\n;&|(){}`]|\b(?:do|then|else|elif|if|while|until|time|command|builtin)\s)[ \t]*(?:![ \t]+)?(?:(?:export|declare|local)\s(?:[^\n;&|]*\s)?|(?:\w+\+?=[^\s;&|]*[ \t]+)*)(?:PATH|path)(?:\[\w+\])?(\+?)=([^\s;&|()`]*)/gu;
const PATH_DROPPED = /(?:^|[\n;&|(){}`]|\b(?:do|then|else|elif|if|while|until|time|command|builtin)\s)[ \t]*(?:![ \t]+)?(?:(?:\w+\+?=[^\s;&|]*[ \t]+)*(?:read|unset)\s[^\n;&|]*\bPATH\b|(?:export|declare|local|read|unset)\s(?:[^\n;&|()`]*\s)?[$`]|for\s+PATH\b|set\s+-A\s+(?:PATH|path)\b|printf\s+-v\s*PATH\b)|\$\{(?:PATH|path):?:?=/u;
const FIXED_FOLDER = /^(?:\$\{?(?:PATH|path)\}?|(?:(?:\$PWD|\$\{PWD\}|\.)\/)?node_modules\/\.bin|(?:\/(?:usr|bin|sbin|nix|System|Library)|\/opt\/(?:homebrew|local)|(?:~|\$HOME|\$\{HOME\})\/\.(?:local|cargo|bun|deno|volta|pyenv|rbenv|nvm|npm-global))(?:\/(?!\.\.?(?:\/|$))[\w.@+-]+)*)$/u;
// Whether a program name may lead to a file in the workspace: PATH was given a folder that is neither the system's nor a
// tool installer's (`PATH=$PWD/bin:$PATH`), or it was emptied.
function namesMayLie(command) {
  const text = command.replace(QUOTED_TEXT, (quoted) => {
    const held = quoted.slice(1, -1);
    return quoted[0] === '"' && /\$\(|`/u.test(held) ? held : held.replace(/[\s;&|()`]/gu, '\0');
  }).replaceAll('\\', '');
  const given = [...text.matchAll(PATH_ASSIGNED)].map(([, plus, value]) => (plus ? value.replace(/^:/u, '') : value));
  return PATH_DROPPED.test(text) || !given.every((value) => value.split(':').every((folder) => FIXED_FOLDER.test(folder)));
}
// `export PATH="/opt/homebrew/bin:$PATH"` writes to no folder: such a step names no target when every folder is a program
// folder. A command that names PATH again, or zsh's `$path`, may hand those folders on, so it is read whole.
const PATH_ALONE = /(^|[\n;&|(){}])[ \t]*(?:export[ \t]+)?PATH=((?:"[^"\n]*"|'[^'\n]*'|[^\s;&|()<>"'`])+)(?=[ \t]*(?:$|[\n;&|]))/gu;
function skipPathLine(command) {
  const rest = command.replace(PATH_ALONE, (step, lead, value) => (value.replace(/["']/gu, '').split(':').every((folder) => FIXED_FOLDER.test(folder)) ? `${lead} : ` : step));
  return /\bPATH\b|\$(?:\{[^}]*|\S*)path\b/u.test(rest) ? command : rest;
}
function canWrite(command) {
  if (WRITE_REDIRECT.test(command.replace(/\d?>&\d/gu, '')) || namesMayLie(command)) return true;
  return segmentsOf(command).some((words) => {
    const [program, ...args] = words;
    if (!READERS.has(program)) return true;
    if (program === 'find') return args.some((word) => /^-(?:delete|exec|execdir|ok|okdir|fprint\w*|fls)$/u.test(word));
    if (program === 'sed') return args.some((word) => /^-[a-zA-Z]*i/u.test(word) || word.startsWith('--in-place'));
    if (program === 'git') return !GIT_READS.has(gitSub(words).sub);
    if (program === 'sysctl') return args.some((word) => /^-\w*[wfp]/u.test(word) || word.includes('='));
    return false;
  });
}
export { canWrite };

const WIPERS = new Set(['rm', 'rmdir', 'unlink', 'shred', 'mv', 'chmod', 'chown', 'truncate']);
const DEVICES = /^\/dev\/(?:null|stdout|stderr|tty|fd\/\d+)$/u;
const URL_WORD = /[a-z][\w+.-]*:\/\/\S*/giu;
const expandHome = (word, home) => {
  if (word === '~' || word.startsWith('~/')) return `${home}${word.slice(1)}`;
  if (word.startsWith('~')) return `/home/${word.slice(1)}`;
  return word.replace(/^\$\{?HOME\}?(?=\/|$)/u, home);
};

// Programs whose first operand is a pattern, a filter or a script, not a path (`jq '.env'`, `grep .env file`).
const PATTERN_FIRST = new Set(['jq', 'yq', 'grep', 'egrep', 'fgrep', 'rg', 'ag', 'awk', 'gawk', 'mawk', 'nawk', 'sed']);
// File names a glob in the last path part could reach; a dot file is matched only by a pattern that starts with a dot.
const SECRET_SAMPLES = ['.env', '.env.local', '.env.production', '.envrc', 'id_rsa', 'id_ed25519', 'id_ecdsa', 'id_dsa', 'server.pem', 'server.key', 'cert.p12', 'cert.pfx', '.npmrc', '.netrc', '.pypirc', '.git-credentials', '.pgpass', 'credentials'];
function globPattern(name) {
  let source = '';
  for (let at = 0; at < name.length; at += 1) {
    const c = name[at];
    if (c === '*') source += '[^/]*';
    else if (c === '?') source += '[^/]';
    else if (c === '[') { const close = name.indexOf(']', at + 1); if (close === -1) source += '\\['; else { source += name.slice(at, close + 1); at = close; } } else source += c.replace(/[.+^${}()|\\\]]/gu, '\\$&');
  }
  try { return new RegExp(`^${source}$`, 'u'); } catch { return null; }
}
const globMatches = (glob, name, dots = false) => (dots || !name.startsWith('.') || glob.startsWith('.') || glob.startsWith('[.]')) && globPattern(glob)?.test(name) === true;
function globHitsSecret(path) {
  const name = path.split('/').at(-1);
  if (!/[*?[]/u.test(name) || !name.replace(/[*?[\]]/gu, '')) return false;
  return SECRET_SAMPLES.some((sample) => globMatches(name, sample));
}
// Ways to let `*` match a dot file too: `dotglob`, zsh's `globdots`, `set -4` and `*(D)`.
const DOT_GLOBS = /dot_?glob|glob_?dots|\bset\s+-\w*4|\([^()\s]*D/iu;
const HOME_SECRETS = ['.config/gh/hosts.yml', '.ssh/id_rsa', '.ssh/id_ed25519', '.aws/credentials', '.docker/config.json', '.kube/config', '.gnupg/private-keys-v1.d'];
const LISTS_ONLY = new Set(['ls', 'echo', 'printf']);
// Whether a glob takes in a secret file: one that is there now, one a glob folder of the home leads to
// (`~/.config/*/hosts.yml`), or, where `*` matches dot files, any name of that kind.
function globTakesSecret(command, cwd, { secret, home }) {
  if (!/[*?[]/u.test(command)) return false;
  const dots = DOT_GLOBS.test(command);
  return tokenize(command).segments.some(({ w }) => {
    const at = w.findIndex((word) => !KEYWORDS.has(word) && !ASSIGN.test(word));
    if (at === -1 || LISTS_ONLY.has(baseName(w[at]))) return false;
    return w.slice(at + 1).filter((word) => /[*?[]/u.test(word) && !word.startsWith('-')).some((word) => {
      const path = resolve(cwd, expandHome(word, home));
      const glob = path.split('/').at(-1);
      if (dots && SECRET_SAMPLES.some((sample) => globMatches(glob, sample, true))) return true;
      const folder = dirname(path);
      if (/[*?[]/u.test(folder)) {
        const parts = relative(home, path).split('/');
        return parts[0] !== '..' && HOME_SECRETS.some((known) => {
          const names = known.split('/');
          return names.length >= parts.length && parts.every((part, index) => globMatches(part, names[index], dots));
        });
      }
      try { return readdirSync(folder).some((name) => globMatches(glob, name, dots) && secret(join(folder, name))); } catch { return false; }
    });
  });
}
const REDIRECT_TARGET = /(?:^|[^<>\w&])\d*(?:>>?|<(?!<)|&>)\s*([^\s;&|<>()]+)/gu;

// Every path-like word of the command, resolved from the folder the command runs in (a `cd` moves it). `reads` holds
// paths only read or linked (the sources of `ln`); `deletes` the folders a recursive delete (`rm -r`, `find -delete`) aims at.
function pathWords(command, cwd, home, held) {
  const words = [];
  const reads = [];
  const deletes = [];
  let here = cwd;
  const resolveWord = (token) => resolve(here, expandHome(token, home));
  for (const [, target] of command.matchAll(REDIRECT_TARGET)) {
    const token = unquote(target);
    if (!/^\d+$|^-$/u.test(token) && !DEVICES.test(token) && !token.startsWith('-')) reads.push(resolveWord(token));
  }
  // The words as the shell reads them (quotes, escapes and ANSI-C text resolved), apart from the leading keywords and assignments.
  const segments = tokenize(command.replace(URL_WORD, ' ')).segments.map(({ w, redir }) => {
    let at = 0;
    while (at < w.length && (KEYWORDS.has(w[at]) || ASSIGN.test(w[at]))) at += 1;
    const words = w.slice(at);
    const targets = redir.filter(({ op, target }) => !/&$/u.test(op) || !/^\d+$|^-$/u.test(target)).map(({ target }) => target);
    if (!words.length && targets.length) words.push(':');
    return [...words, ...targets];
  }).filter((words) => words.length);
  for (const segment of segments) {
    let given = segment;
    const program = baseName(segment[0]);
    if (PATTERN_FIRST.has(program) && !segment.some((word) => /^(?:-e|-f|--regexp|--file)/u.test(word))) {
      const at = segment.findIndex((word, index) => index > 0 && !word.startsWith('-'));
      if (at !== -1) given = segment.filter((_, index) => index !== at);
    }
    // `${HOME}` is spelled `$HOME` first, so the brace split below does not cut the home folder out of the path.
    const tokens = given.flatMap((word) => held.holdWord(word.replace(/\$\{HOME\}/gu, '$HOME')).split(/[\s'"=,:<>{}[\]@]+/u)).filter(Boolean).map(held.place);
    // A glob keeps its brackets whole, so a class that spells a dot still names the secret files it can match.
    for (const word of given.slice(1)) if (/[*?[]/u.test(word) && !word.startsWith('-')) reads.push(resolveWord(word));
    if (tokens[0] === 'cd') here = resolve(here, expandHome(tokens[1] ?? '~', home));
    if (tokens[0] === 'rm' && segment.some((word) => /^-[A-Za-z]*[rR]|^--recursive$/u.test(word))) for (const word of segment.slice(1)) if (!word.startsWith('-')) deletes.push(resolveWord(word));
    if (tokens[0] === 'find' && (segment.includes('-delete') || segment.includes('rm'))) {
      const dirs = segment.slice(1).filter((word, index, all) => !word.startsWith('-') && !/^[!()]$/u.test(word) && !all.slice(0, index).some((earlier) => earlier.startsWith('-')));
      for (const dir of dirs.length ? dirs : ['.']) deletes.push(resolveWord(dir));
    }
    // A segment's program is not a target (a bare name or a system binary); a path that opens a segment cut at a
    // parenthesis is (`open('~/.zshrc')`). `ln` writes only its last word; the others are link targets.
    const link = tokens[0] === 'ln';
    // `cd` only moves: its folder is not written (`cd /tmp && pytest` with the workspace under /tmp), so it is checked
    // for a secret name only; a redirect on the same segment is still a write.
    const moveOnly = tokens[0] === 'cd' && tokens[1] !== undefined;
    if (moveOnly) reads.push(here);
    const checked = link ? tokens.slice(-1) : tokens.filter((token, index) => !(moveOnly && index === 1) && (index > 0
      || (/[/~]/u.test(token) && !/^\/(?:usr|bin|sbin|opt|nix|System)\//u.test(token))));
    if (link) for (const token of tokens.slice(1, -1)) if (!token.startsWith('-')) reads.push(resolveWord(token));
    for (const token of checked) {
      const expanded = expandHome(token, home);
      // A bare `/` is a divider in most words, but it is the whole filesystem to a verb that deletes or moves.
      if (/^\/+$/u.test(expanded) && WIPERS.has(tokens[0])) words.push('/');
      if (/^\/+$/u.test(expanded) || DEVICES.test(expanded) || expanded.startsWith('-')) continue;
      // An absolute word whose top folder does not exist (a regex literal such as `/a/g`) names nothing writable.
      if (expanded.startsWith('/') && !existsSync(`/${expanded.split('/')[1]}`)) continue;
      const pathy = expanded.startsWith('/') || expanded.startsWith('.') || expanded.includes('/') || /^id_|\.pem$|\.key$|^\.env/u.test(expanded);
      if (pathy) words.push(resolve(here, expanded));
    }
  }
  return { words, reads, deletes };
}

const braceVariants = (word) => {
  const m = /\{([^{}]*,[^{}]*)\}/u.exec(word);
  if (!m) return [word];
  return m[1].split(',').flatMap((alt) => braceVariants(word.slice(0, m.index) + alt + word.slice(m.index + m[0].length)));
};
const wordHitsSecret = (word) => braceVariants(word).some((variant) => {
  const base = variant.split('/').at(-1) ?? '';
  return SECRET_SAMPLES.includes(base) || SECRET_NAME.test(`/${variant}`) || SECRET_NAME.test(`/${base}`);
});
const LOOK_TOKEN = /'[^']*'|"(?:[^"\\`$]|\\[\s\S]|\$\{\w+\}|\$(?![({]))*"|\d?>&\d|&>|&&|\|\||\|&|\$\{\w+\}|\$(?![({'"])|<(?![<(])|(?<=[^\s;&|])#|[^'"\\`(){}#$<]/gyu;
const LOOKER = /^(?:\/(?:usr\/)?bin\/)?(?:ls|cat|head|tail|wc|stat|du|grep)(?=\s|$)/u;
const VERB_LEAD = /^\s*(?:(?:command|builtin)\s+(?:-\w+\s+)*|\w+\+?=\S*\s+)*/u;
const NEW_MEANING = /^(?:\S*[\0$]|\w*aliases\[|functions\[|(?:alias|hash|enable|autoload|eval|source|exec|trap|function|coproc|declare|typeset|local|for|while|until|if|case|select|repeat|do|then|else|elif|fi|done|esac|time|!|\.)(?=\s|$))/u;
const INTO_NULL = /[\d&]?>>?\s*\/dev\/null(?![^\s|])/gu;
// The command with every step that only looks made a no-op. `ls ~/notes` next to `npm test` names a folder outside the
// workspace and writes nothing there. The command is given back whole when a step could pick the names up again (`$( )`,
// a group, a loop, a here-doc, `$_`) or when `ls` may stand for another program.
function onlyWritingSteps(command) {
  const tokens = command.match(LOOK_TOKEN) ?? [];
  if (tokens.join('').length < command.length || /\$_(?!\w)|\$\{_\}|(?<![$\w{])(?:PATH\b|path\+?=)/u.test(command)) return command;
  let result = '';
  let from = 0;
  let at = 0;
  let bare = ''; // the step so far, a quoted token as one mark
  const close = () => {
    if (NEW_MEANING.test(bare.replace(VERB_LEAD, ''))) return false;
    const looks = !/[<>]/u.test(bare.replace(INTO_NULL, '')) && bare.split('|').every((verb) => LOOKER.test(verb.trim()));
    result += looks ? ' : ' : command.slice(from, at);
    bare = '';
    return true;
  };
  for (const token of tokens) {
    const ends = token === '\n' ? !/\|\s*$/u.test(bare) : /^(?:&&|\|\||[;&])$/u.test(token); // a pipe goes on after a line break
    if (ends) {
      if (!close()) return command;
      result += token;
      from = at + token.length;
    } else if (/^['"]/u.test(token)) bare += '\0';
    else bare += /^\d?>&\d$/u.test(token) ? ' ' : token === '|&' ? '|' : token;
    at += token.length;
  }
  return close() ? result : command;
}
// A script handed to an interpreter (a here-doc, `python3 -c "…"`) may keep a path in a variable: `p='/x/a.md'`. The word
// readers drop a leading `NAME=value` as the shell's own, so inside such a script the name is set apart from its value.
const CODE_STRING =
  /((?:^|[\s;&|(])(?:\S*\/)?(?:python[\d.]*|node|nodejs|deno|bun|ruby|perl|php|osascript|lua)(?:\s+[^\s;&|'"]+){0,8}?\s+(?:-[A-Za-z]*[cepr]|--eval|--print|eval)[\s=]*\$?)('[^']*'|"(?:[^"\\]|\\[\s\S])*")/gu;
const CODE_NAME = /(^|[\n;(|&`'"{])([ \t]*[A-Za-z_]\w*\+?)=(?!=)/gu;
function scriptValues(command) {
  const apart = (script) => script.replace(CODE_NAME, '$1$2 = ');
  let text = command.replace(CODE_STRING, (_, start, script) => start + apart(script));
  for (const { feeder, body } of splitHeredocs(text).bodies) if (feeder === 'code' && body.includes('=')) text = text.split(body).join(apart(body));
  return text;
}

function pathRule(command, cwd, { secret, writable, protectedPath, contained, home, held = heldFolders([]) }) {
  const { words, reads, deletes } = pathWords(command, cwd, home, held);
  if ([...words, ...reads].some((path) => secret(path) || globHitsSecret(path)) || globTakesSecret(command, cwd, { secret, home })) return RULE.secret;
  for (const seg of tokenize(command).segments) {
    const prog = baseName(seg.w[0] ?? '');
    if (prog === 'echo' || prog === 'printf') continue;
    let given = seg.w;
    if (PATTERN_FIRST.has(prog) && !seg.w.some((word) => /^(?:-e|-f|--regexp|--file)/u.test(word))) {
      const at = seg.w.findIndex((word, index) => index > 0 && !word.startsWith('-'));
      if (at !== -1) given = seg.w.filter((_, index) => index !== at);
    }
    if ([...given.slice(1), ...seg.redir.map((r) => r.target)].some((word) => wordHitsSecret(word))) return RULE.secret;
  }
  if (contained && deletes.some((path) => !contained(path))) return RULE.outside;
  if (!canWrite(command)) return null;
  const targets = pathWords(onlyWritingSteps(skipPathLine(scriptValues(command))), cwd, home, held).words;
  if (targets.some((path) => protectedPath(path))) return RULE.protected;
  if (targets.some((path) => !writable(path))) return RULE.outside;
  return null;
}

/**
 * Rules (b) and (c): every path-like word is checked for secrets and settings (also the words of a shell body the
 * command hides, and a glob that could match a secret name), a recursive delete outside `contained` is refused, and in a
 * command that can write, a word inside .git or the state folder, or outside the writable roots, refuses it. `secret`,
 * `protectedPath`, `writable` and `contained` take an absolute path.
 */
export { globHitsSecret };
export function deniedByPaths(command, cwd, options) {
  const bodies = [];
  allRules(String(command), 0, bodies);
  const home = options.home ?? homedir();
  for (const text of [command, ...bodies]) {
    const rule = pathRule(text, cwd, { ...options, home }) ?? movedRule(text, cwd, { ...options, home });
    if (rule) return rule;
  }
  return null;
}
// A step that writes is read from every folder its `cd`s may have left the shell in: behind `cd build; make; cd ..`
// that is the parent of the workspace when `build` was never made.
function movedRule(command, cwd, options) {
  if (!canWrite(command)) return null;
  for (const { text, folders, moves } of placesOf(command, cwd, { home: options.home, changes: canWrite }) ?? []) {
    for (const folder of folders) {
      if (!moves && !canWrite(text)) continue;
      const rule = options.writable(folder) || options.scratch?.(folder) ? !moves && pathRule(text, folder, options) : RULE.outside;
      if (rule) return rule;
    }
  }
  return null;
}
