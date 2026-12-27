import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';

// What the refuse list reads a second time when it stops a command as typed. The list reads text, so words that are
// only written somewhere (a Python here-doc that puts `git push` into a document) and names that stand for a plain word
// (`for p in a b; do git -C lanes/$p log; done`) looked like the real thing. `plainForms` gives the same command without
// the text that is only data, once per value of its names; the step runs only when the list lets every form through.
//
// Nothing here decides. A command this small shell reader does not follow (a substitution, a here-string, an open quote)
// comes back as typed, and so stays refused. The report always lists the command as typed.

const LEADERS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{', '}', 'done', 'fi', 'time']);
const MAX_FORMS = 16;
const base = (word) => String(word ?? '').split('/').at(-1);
const replaced = (text, edits) => [...edits].sort((a, b) => b.start - a.start).reduce((out, { start, end, text: put }) => out.slice(0, start) + put + out.slice(end), text);
const cutOut = ({ start, end }) => ({ start, end, text: '' });

// ---- the shell reader -------------------------------------------------------------------------------------------------
/**
 * The command as the shell splits it, or null for one this reader does not follow:
 *   segments  `words`, the operators `before` and `after`, `depth` (open parentheses) and `low` (the fewest that were
 *             open since the segment before it)
 *   bodies    the here-docs: `words` of their segment, `marker`, `quoted`, and the range from `start` over `end` to `after`
 *   uses      each `$NAME` with its range; `odd` when zsh would read on past the name
 * A word has its range, its `text` without quotes, how many `quotes` it has, and whether some of it is `bare` or `expands`.
 */
export function readShell(command) {
  const out = { segments: [], bodies: [], uses: [] };
  let at = 0;
  let words = [];
  let word = null;
  let before = '';
  let depth = 0;
  let low = 0;
  let waiting = [];
  const grow = () => (word ??= { start: at, end: at, text: '', quotes: 0, bare: false, expands: false });
  const endWord = () => {
    if (!word) return;
    word.end = at;
    words.push(word);
    word = null;
  };
  const endSegment = (operator) => {
    endWord();
    if (words.length) {
      out.segments.push({ words, before, after: operator, depth, low });
      low = depth;
    }
    // A newline behind `&&` or `|` does not replace the operator that joins the two commands.
    if (words.length || operator !== '\n' || before === '') before = operator;
    words = [];
  };
  // A `$` outside single quotes. `$?` and `$1` are only text here; a substitution ends the reading.
  const expansion = () => {
    const rest = command.slice(at, at + 200);
    const found = /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})/u.exec(rest);
    if (!found && /^\$[({'"[]/u.test(rest)) return false;
    const text = found?.[0] ?? '$';
    grow().text += text;
    word.expands = true;
    if (found) out.uses.push({ start: at, end: at + text.length, name: found[1] ?? found[2], odd: /^(?::[A-Za-z]|\[)/u.test(command.slice(at + text.length, at + text.length + 2)) });
    at += text.length;
    return true;
  };
  const doubleQuoted = () => {
    grow().quotes += 1;
    at += 1;
    while (command[at] !== '"') {
      const c = command[at];
      if (c === undefined || c === '`' || (c === '\n' && waiting.length)) return false;
      if (c === '$') {
        if (!expansion()) return false;
      } else if (c === '\\' && /[$`"\\\n]/u.test(command[at + 1] ?? '')) {
        if (command[at + 1] !== '\n') word.text += command[at + 1];
        at += 2;
      } else {
        word.text += c;
        at += 1;
      }
    }
    at += 1;
    return true;
  };
  const readBodies = () => {
    for (const doc of waiting) {
      const start = at;
      for (;;) {
        if (at >= command.length) return false;
        const stop = command.indexOf('\n', at);
        const line = command.slice(at, stop < 0 ? command.length : stop);
        const end = at;
        at += line.length + 1;
        if ((doc.dash ? line.replace(/^\t+/u, '') : line) !== doc.delimiter) continue;
        at = Math.min(command.length, at);
        out.bodies.push({ ...doc, start, end, after: at });
        break;
      }
    }
    waiting = [];
    return true;
  };
  while (at < command.length) {
    const c = command[at];
    const next = command[at + 1];
    if (c === '\0' || c === '\r' || c === '`') return null;
    if (c === '\\') {
      if (next === undefined) return null;
      if (next !== '\n') { grow().text += next; word.bare = true; }
      at += 2;
    } else if (c === "'") {
      const close = command.indexOf("'", at + 1);
      if (close < 0) return null;
      const inner = command.slice(at + 1, close);
      if (waiting.length && inner.includes('\n')) return null;
      grow().text += inner;
      word.quotes += 1;
      at = close + 1;
    } else if (c === '"') {
      if (!doubleQuoted()) return null;
    } else if (c === '$') {
      if (!expansion()) return null;
      word.bare = true;
    } else if (c === '#' && !word) {
      const stop = command.indexOf('\n', at);
      const comment = command.slice(at, stop < 0 ? command.length : stop);
      // Where the shell has comments off, a quote or an operator in one would count.
      if (/['"\\<$`;&|()]/u.test(comment)) return null;
      at += comment.length;
    } else if (c === '<' && next === '<') {
      const open = /^<<(-?)[ \t]*(?:(['"])([A-Za-z_]\w*)\2|([A-Za-z_]\w*))(?=[\s;&|)>]|$)/u.exec(command.slice(at, at + 200));
      if (!open || (word && !/^\d*$/u.test(word.text))) return null;
      endWord();
      const marker = grow();
      marker.text = '<<';
      at += open[0].length;
      endWord();
      waiting.push({ dash: Boolean(open[1]), quoted: Boolean(open[2]), delimiter: open[3] ?? open[4], words, marker });
    } else if ((c === '<' || c === '>') && next === '(') {
      return null;
    } else if (c === '<' || c === '>' || (c === '&' && (next === '>' || /[<>]/u.test(command[at - 1] ?? ''))) || (c === '|' && command[at - 1] === '>')) {
      grow().text += c;
      word.bare = true;
      at += 1;
    } else if (c === '\n') {
      endSegment('\n');
      at += 1;
      if (!readBodies()) return null;
    } else if (/[;&|()]/u.test(c)) {
      if (c === '(' && (next === '(' || word)) return null;
      const operator = next === c && c !== '(' && c !== ')' ? c + next : c;
      endSegment(operator);
      if (c === '(') depth += 1;
      if (c === ')') depth -= 1;
      low = Math.min(low, depth);
      at += operator.length;
    } else if (/\s/u.test(c)) {
      endWord();
      at += 1;
    } else {
      grow().text += c;
      word.bare = true;
      at += 1;
    }
  }
  if (waiting.length || depth < 0) return null;
  endSegment('');
  return out;
}

const ASSIGNS = /^([A-Za-z_]\w*)(\+?)=([\s\S]*)$/u;
const afterLeaders = (words) => {
  const at = words.findIndex(({ text }) => !LEADERS.has(text));
  return at < 0 ? [] : words.slice(at);
};
// The words of a command without its redirects and their targets.
const operandsOf = (words) => words.filter(({ text }, at) => !/^(?:\d*|&)[<>]/u.test(text) && !/^(?:(?:\d*|&)(?:<|>>?|>\||<>|[<>]&))$/u.test(words[at - 1]?.text ?? ''));

// ---- where each command runs -------------------------------------------------------------------------------------------
const OPENS = new Set(['if', 'while', 'until', 'case', 'for', '{']);
const CLOSES = new Set(['fi', 'done', 'esac', '}']);
const isFolder = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };
const MAX_FOLDERS = 40;

/**
 * Each command with every folder the shell may stand in when it runs, or null when none of them moves the shell (or the
 * reader does not follow). A `cd` moves it for sure only when its folder is there, no earlier step can have taken that
 * away (`changes(text)`), and nothing decides whether it runs. Behind `cd build; make; cd ..` the shell stands in the
 * parent folder when `build` was never made.
 */
export function placesOf(command, cwd, { home, changes }) {
  const shell = /\b(?:cd|chdir|pushd|popd)\b/u.test(command) ? readShell(command) : null;
  if (!shell) return null;
  const join = (...sets) => new Set(sets.flatMap((set) => [...set]).slice(0, MAX_FOLDERS));
  const seen = new Set([cwd]);
  const walk = (first) => {
    const places = [];
    const groups = [];
    let here = first;
    let leads = cwd; // where the shell stands when every `cd` so far worked and lasted
    let failed = new Set(); // where the shell stands when a step of the `&&` chain so far failed
    let blocks = 0;
    let loops = 0;
    let looped = false; // whether some `cd` stands in a loop
    let changed = false;
    for (const { words: all, before, after, depth, low } of shell.segments) {
      while (groups.length > low) ({ here, failed } = groups.pop());
      while (groups.length < depth) { groups.push({ here, failed }); here = join(here, failed); failed = new Set(); }
      if (before !== '&&' && before !== '|') {
        here = join(here, failed);
        if (before !== '||') failed = new Set();
      }
      let at = 0;
      let inBlock = blocks > 0;
      for (; at < all.length && (LEADERS.has(all[at].text) || OPENS.has(all[at].text) || CLOSES.has(all[at].text)); at += 1) {
        const { text } = all[at];
        if (OPENS.has(text)) blocks += 1;
        if (CLOSES.has(text)) blocks -= 1;
        if (['while', 'until', 'for'].includes(text)) loops += 1;
        if (text === 'done') loops -= 1;
        if (text !== 'time') inBlock = true;
      }
      while (at < all.length && (ASSIGNS.test(all[at].text) || /^(?:command|builtin)$/u.test(all[at].text))) at += 1;
      const words = operandsOf(all.slice(at));
      const text = command.slice(all[0].start, all.at(-1).end);
      const program = words[0]?.text;
      if (!['cd', 'chdir', 'pushd', 'popd'].includes(program)) {
        places.push({ text, folders: [...here], moves: false });
        failed = join(failed, here);
        changed ||= changes(text);
        continue;
      }
      looped ||= loops > 0;
      const targets = words.slice(1).filter(({ text: word }) => word === '-' || !word.startsWith('-'));
      const [target] = targets;
      const to = target?.text.replace(/^~(?=\/|$)/u, home) ?? home;
      const back = program === 'popd' || to === '-';
      const moved = back ? new Set(seen) : new Set([...here].map((folder) => resolve(folder, to)));
      const climbs = /^\.\.(?:\/\.\.)*\/?$/u.test(to);
      const sure = !back && targets.length < 2 && !target?.expands && before !== '||' && (climbs || (!changed && [...moved].every(isFolder)));
      if (inBlock || before === '|' || after === '|' || after === '&' || targets.length > 1) here = join(here, moved);
      else {
        if (!sure) failed = join(failed, here);
        here = moved;
      }
      for (const folder of here) seen.add(folder);
      leads = back || leads === null ? null : resolve(leads, to);
      places.push({ text, folders: [...moved], moves: true, leads });
    }
    return { places, looped };
  };
  const { places, looped } = walk(new Set([cwd]));
  if (!places.some(({ moves }) => moves)) return null;
  if (!looped) return places;
  // A loop goes round: what stands before its `cd` runs again where that left the shell, and a `cd ..` climbs on.
  for (let round = 0; round < 4; round += 1) walk(new Set(seen));
  return walk(new Set(seen)).places;
}

// ---- Python that only works on data and files ------------------------------------------------------------------------------
// Modules that hold data and files. Every other one could start a program or look a name up at run time.
const DATA_MODULES = new Set(['re', 'json', 'sys', 'os', 'os.path', 'pathlib', 'glob', 'fnmatch', 'io', 'datetime', 'time', 'math', 'collections',
  'itertools', 'functools', 'textwrap', 'difflib', 'hashlib', 'shutil', 'tempfile', 'csv', 'statistics', 'string', 'random', 'unicodedata', 'struct',
  'zlib', 'base64', 'enum', 'dataclasses', 'decimal', 'fractions', 'bisect', 'heapq', 'copy', 'pprint', 'html', 'numpy', 'PIL']);
// A way to a program, a secret or a hidden name, anywhere outside the strings: the code is then read as typed.
const MORE_THAN_DATA = /system|popen|exec|spawn|fork|startfile|environ|getenv|putenv|eval|compile|import_|getattr|setattr|delattr|globals|locals|\bvars\b|modules|builtins|breakpoint|pickle|type_hints|dispatch|\bhelp\b|\.show\b|\binput\b|__(?!name__|file__|init__|version__)\w+__/iu;
// The part of a string the path rules have to see. A text in which some word is no path is prose, unless all of it is
// one path with spaces in it.
const PATHY = /^[~.]|\/|^id_|\.(?:pem|key|p12|pfx|keystore|jks)$|credentials/iu;
const ENDS_SECRET = /(?:^|\/)(?:\.env[\w.-]*|id_\w+|\.netrc|[^/]*\.(?:pem|key|p12|pfx|keystore|jks))$/iu;
const SECRET_PIECE = /\.(?:env|netrc|npmrc|ssh|aws|pem|key|p12|pfx|jks)(?![A-Za-z])|id_(?:rsa|dsa|ecdsa|ed25519)/giu;
const homeAsTilde = (text) => text.replace(/\$(?:HOME\b|\{HOME\})(?=\/)/gu, '~');
const allPaths = (text) => homeAsTilde(text).split(/[^\w./~@+*%:-]+/u).filter((piece) => PATHY.test(piece)).join(' ');
// For a string the code itself takes apart (`"a.md ../b".split()`, `json.loads("…")`): a path may end at any character.
const allPieces = (text) => [allPaths(text.replace(/\\./gu, ' ').replaceAll(':', ' ')), ...(text.match(SECRET_PIECE) ?? [])].join(' ').trim();
function pathsKept(typed) {
  const text = homeAsTilde(typed);
  const trimmed = text.trim();
  if (!text.includes('\n') && (ENDS_SECRET.test(trimmed) || /(?:^|\/)\.\.\//u.test(text))) return allPaths(text);
  const words = text.replace(/["'\\`$]/gu, '').split(/\s+/u).filter(Boolean);
  const onePath = !trimmed.includes('\n') && /^(?:~|\.{0,2})\/[\w.~]/u.test(trimmed);
  if (!onePath && !words.every((word) => PATHY.test(word))) return '';
  return words.flatMap((word) => word.split(/[^\w./~@+*%:-]+/u)).filter((piece) => onePath || PATHY.test(piece)).join(' ').trim();
}

// The code without comments, each string replaced by what `keep` leaves of it; the braces of an f-string are read as
// code. `listed` names variables whose text is taken apart later. null when the code does not read as Python this plain.
function withStrings(code, keep, listed = new Set()) {
  let at = 0;
  let out = '';
  let level = 0;
  const readString = (prefix) => {
    const quote = code.startsWith(code[at].repeat(3), at) ? code[at].repeat(3) : code[at];
    const fields = /[ft]/iu.test(prefix);
    const inBraces = [];
    let text = '';
    at += quote.length;
    while (!code.startsWith(quote, at)) {
      if (at >= code.length || (quote.length === 1 && code[at] === '\n')) return false;
      if (code[at] === '\\') {
        text += code.slice(at, at + 2);
        at += 2;
      } else if (fields && /^(?:\{\{|\}\})/u.test(code.slice(at, at + 2))) at += 2;
      else if (fields && code[at] === '{') {
        at += 1;
        const field = readCode('}');
        if (field === null) return false;
        inBraces.push(field);
      } else {
        text += code[at];
        at += 1;
      }
    }
    at += quote.length;
    // The name this string goes to, while its line or the brackets of its statement are open.
    const [, name, value] = /(?:^|\n)[ \t]*(\w+)[ \t]*\+?=(?!=)([^\n]*|[^\n]*[([{][\s\S]*)$/u.exec(out.slice(-2000)) ?? [];
    const apart = /^\s*\)*\s*\.\s*(?:r?split|splitlines|r?partition)\b/u.test(code.slice(at, at + 40)) || /\bloads\s*\(\s*$/u.test(out.slice(-20)) || (value !== undefined && listed.has(name));
    const kept = JSON.stringify(apart ? allPieces(text) : keep(text));
    out += inBraces.length ? `(${[kept, ...inBraces].join(', ')})` : kept;
    return true;
  };
  // Code up to `until` (the closing brace of a field) or the end.
  function readCode(until) {
    if (level > 8) return null;
    level += 1;
    const outer = out;
    out = '';
    let brackets = 0;
    let format = false;
    for (;;) {
      const c = code[at];
      if (c === undefined) {
        if (until) return null;
        break;
      }
      if (until && brackets === 0 && c === until) { at += 1; break; }
      if (format) { // the characters behind the `:` of a field; a quote is only a quote there
        at += 1;
        if (c === '\n') return null;
        if (c === '{') {
          const field = readCode('}');
          if (field === null) return null;
          out += ` ${field} `;
        }
      } else if (until && brackets === 0 && c === ':') {
        format = true;
        at += 1;
      } else if (c === "'" || c === '"') {
        const prefix = /(?<![A-Za-z0-9_])[A-Za-z]{1,2}$/u.exec(out.slice(-3))?.[0] ?? '';
        if (prefix && !/^(?:[rbuft]|[rbft]{2})$/iu.test(prefix)) return null;
        out = out.slice(0, out.length - prefix.length);
        if (!readString(prefix)) return null;
      } else if (c === '#') {
        if (until) return null;
        const stop = code.indexOf('\n', at);
        at = stop < 0 ? code.length : stop;
      } else {
        if ('([{'.includes(c)) brackets += 1;
        if (')]}'.includes(c)) brackets -= 1;
        if (brackets < 0) return null;
        out += c;
        at += 1;
      }
    }
    const read = out;
    out = outer;
    level -= 1;
    return read;
  }
  return readCode(null);
}

// Whether the code (its strings blank) opens a file whose name is neither one string nor a name set to one.
const opensUnknown = (blank) => [...blank.matchAll(/(?:\bopen|\bPath)\(\s*([^,()]*)|\b(\w+)\.(?:write_text|write_bytes|open)\(/gu)].some(([, first, owner]) => {
  const name = (first ?? owner).trim();
  return name !== '""' && !(/^\w+$/u.test(name) && new RegExp(`(?:^|\\n|;)[ \\t]*${name}[ \\t]*=[ \\t]*(?:""|(?:pathlib\\.)?Path\\(\\s*""\\s*\\))[ \\t]*(?:\\n|;|$)`, 'u').test(blank));
});
// Whether the code (its strings blank) changes no file: no word that writes, `open` without a mode, only the looking
// parts of `os`, and `replace` only on text (two arguments).
const PY_WRITES = /writ|unlink|remove|rename|mkdir|rmdir|makedirs|rmtree|copy|move|dump\b|save|truncate|touch|chmod|chown|link|utime|tofile|memmap|fileio|fdopen|extract|shutil|tempfile|\bos[ \t]+as\b|\bfrom[ \t]+os[ \t]+import|\bos\.(?!path\b|walk\b|listdir\b|scandir\b|stat\b|getcwd\b|sep\b)|(?<!\.)\breplace\(|\.replace\((?![^()]*(?:\([^()]*\)[^()]*)*,\s*[^)\s])/iu;
const onlyLooks = (blank) => !PY_WRITES.test(blank) && [...blank.matchAll(/(\bImage)?(\.?)\bopen\b(\(?)([^()]*(?:\([^()]*\)[^()]*)*)/gu)].every(([, image, dot, call, args]) => {
  const [, ...more] = args.split(',');
  return call && !args.includes('*') && (image || !dot || !args.trim()) && more.every((arg) => /^\s*(?:encoding|errors|newline)\s*=\s*""\s*$/u.test(arg));
});

/**
 * Python that only works on data and files, or null: `text` its plain form, `reads` the paths it names when it changes
 * no file (to be judged as `cat` of them), `finds` whether it may write files that are named nowhere in it.
 */
function plainPython(code) {
  // Python would read other code than this does behind a carriage return, a coding line or a letter outside ASCII.
  if (/[\r\0\f]/u.test(code) || /^(?:[^\n]*\n)?[ \t]*#[^\n]*coding[:=]/u.test(code)) return null;
  const blank = withStrings(code, () => '');
  if (blank === null || /[^\t\n\x20-\x7e]|\\/u.test(blank) || MORE_THAN_DATA.test(blank.replace(/\bre\.compile\b/gu, 're')) || /\bimport[ \t]*\*/u.test(blank)) return null;
  const imports = [...blank.matchAll(/(?:\bfrom[ \t]+([\w.]+)[ \t]+)?\bimport\b[ \t]*([\w., \t]*|\([\w., \t\n]*\))/gu)]
    .flatMap(([, from, names]) => (from ? [from] : names.split(',').map((name) => name.trim().split(/\s+/u)[0])));
  if (!imports.every((name) => DATA_MODULES.has(name) || DATA_MODULES.has(name.split('.')[0]))) return null;
  const listed = new Set([...blank.matchAll(/\b(\w+)\s*\.\s*(?:r?split|splitlines|r?partition)\b|\bloads\s*\(\s*(\w+)/gu)].map(([, split, loaded]) => split ?? loaded));
  let reads = null;
  if (onlyLooks(blank)) {
    const named = [...withStrings(code, allPaths).matchAll(/"([^"]*)"/gu)].flatMap(([, text]) => text.split(' ')).filter((word) => word && !word.startsWith('-'));
    if (named.every((word) => /^[\w./~@+:-]+$/u.test(word))) reads = named.join(' ');
  }
  return {
    text: withStrings(code, pathsKept, listed).split('\n').filter((line) => line.trim()).join('\n'),
    reads,
    finds: /\b(?:r?glob|iterdir|walk|listdir|scandir|fnmatch)\b/u.test(blank)
      || (/\b(?:loads?|reader|readlines?|argv|stdin)\b|\bin[ \t]+open\(|\.read\(\)\s*\.\s*split/u.test(blank) && opensUnknown(blank)),
  };
}

// ---- text that is only written ---------------------------------------------------------------------------------------------
const PYTHON = /^python[\d.]*$/u;
// Programs that take another's output, or stand beside a here-doc, without running any of its text.
const PIPE_READERS = new Set(['grep', 'egrep', 'fgrep', 'head', 'tail', 'wc', 'cut', 'sort', 'uniq', 'tr', 'cat', 'nl', 'column']);
const RUN_NO_FILE = new Set([...PIPE_READERS, 'cd', 'mkdir', 'echo', 'printf', 'ls', 'diff', 'cmp', 'touch', 'true', 'test', '[', 'rm', 'cp', 'mv', 'for', 'stat', 'sleep', 'date']);
// git verbs that start nothing a here-doc could have written (hooks live in `.git`, which no run writes).
const GIT_RUN_NO_FILE = new Set(['status', 'diff', 'log', 'show', 'add', 'commit', 'ls-files', 'rev-parse', 'branch', 'checkout', 'switch', 'restore',
  'grep', 'blame', 'fetch', 'config', 'merge-base', 'remote', 'describe', 'mv', 'rm', 'init', 'apply', 'worktree', 'stash', 'shortlog', 'cat-file', 'ls-tree']);
const SED_PRINTS = /^(?:(?:\d+|\$|\/[^/]*\/)(?:,(?:\+?\d+|\$|\/[^/]*\/))?p[;\s]*)+$/u;
function runsNoFile(words) {
  const [first, ...args] = operandsOf(words).map(({ text }) => text);
  if (first === undefined) return true;
  const name = base(first);
  if (RUN_NO_FILE.has(name)) return true;
  if (name === 'git') return GIT_RUN_NO_FILE.has(args[args[0] === '-C' ? 2 : 0]);
  if (name === 'sed') return /^-n?E?$|^-En$/u.test(args[0]) && SED_PRINTS.test(args[1]) && args.slice(2).every((arg) => !arg.startsWith('-'));
  if (name === 'awk') return !args.some((arg) => /^-(?![Fv])/u.test(arg) || /system|getline|\||@/u.test(arg));
  if (name === 'node') return args[0] === '--check' && args.slice(1).every((arg) => !arg.startsWith('-'));
  return /^(?:ba|z)?sh$/u.test(name) && args[0] === '-n' && args.slice(1).every((arg) => !/^[-+]/u.test(arg));
}

// The command without the text it only writes: a quoted here-doc for `cat`, the strings of Python that edits files.
function withoutData(command) {
  const shell = readShell(command);
  if (!shell) return command;
  const { segments, bodies } = shell;
  // What a command prints goes to the user or to a reader, never into a shell.
  const printsToReader = (index) => {
    for (let at = index; segments[at].after === '|'; at += 1) if (!segments[at + 1] || !PIPE_READERS.has(base(afterLeaders(segments[at + 1].words)[0]?.text))) return false;
    return segments[index].depth === 0;
  };
  // A program that does run files runs none this text could have gone to: it names each in full, and no such name, nor a
  // project file it reads by itself, stands anywhere else in the command.
  const runsOthersOnly = ({ words: all }) => {
    const rest = command.slice(0, all[0].start) + command.slice(all.at(-1).end);
    if (/package\.json|makefile|justfile|\.npmrc|\.config\.|conftest/iu.test(rest)) return false;
    const words = afterLeaders(all);
    const [program, script] = words.filter(({ text }) => !text.startsWith('-'));
    return words.every((word) => {
      const text = word.text.replace(/^(?:\d*|&)[<>]+[&|]?/u, '').replace(/\/+$/u, '');
      if (word.expands || /[*?[\]{}]/u.test(text)) return false;
      if (!text || text.startsWith('-') || (word === program && !text.includes('/'))) return true;
      if (program.text === 'npm' && /^[\w:-]+$/u.test(text)) return true; // a script name
      if (/^(?:node|python[\d.]*)$/u.test(program.text) && word !== script && /\.(?:md|txt|json|csv|html|css|svg|png)$/iu.test(text)) return true; // a document the script reads
      // A quoted word can hold a whole command (`bash -c "bash run.sh"`), so each piece of it counts.
      return text.split(/[\s;&|()<>'"=,]+/u).every((piece) => !piece || !rest.includes(base(piece)));
    });
  };
  const withoutBody = ({ marker, start, after }) => [cutOut(marker), { start, end: after, text: '' }];
  const edits = [];
  const runners = [];
  let finds = false;
  for (const [index, segment] of segments.entries()) {
    const words = afterLeaders(segment.words);
    const [program, ...args] = words;
    const name = base(program?.text);
    const fed = bodies.filter((body) => body.words === segment.words);
    if (name === 'cat' && printsToReader(index)) edits.push(...fed.filter(({ quoted }) => quoted).flatMap(withoutBody));
    if (runsNoFile(words) || segment.words.every(({ text }) => ASSIGNS.test(text))) continue;
    if (PYTHON.test(name) && printsToReader(index)) {
      const given = args.slice(Math.max(0, args.findIndex(({ text }) => !/^-[uBIsSE]+$/u.test(text))));
      const [first, code] = given;
      const inline = first?.text === '-c' && code?.quotes === 1 && !code.bare && !code.expands;
      const fromBody = !inline && fed.length === 1 && fed[0].quoted && (first?.text === '-' || operandsOf(given).length === 0);
      const plain = inline ? plainPython(code.text) : fromBody ? plainPython(command.slice(fed[0].start, fed[0].end)) : null;
      if (plain) {
        finds ||= plain.finds;
        const looks = plain.reads !== null;
        if (inline) edits.push(...(looks ? [{ ...program, text: 'cat' }, { start: first.start, end: code.end, text: plain.reads }] : [{ start: code.start, end: code.end, text: `'${plain.text.replaceAll("'", '')}'` }]));
        else edits.push(...(looks ? [{ ...program, text: `cat ${plain.reads}` }, ...withoutBody(fed[0])] : [{ start: fed[0].start, end: fed[0].end, text: plain.text && `${plain.text}\n` }]));
        continue;
      }
    }
    runners.push(segment);
  }
  return runners.length <= MAX_FORMS && !(finds && runners.length) && runners.every(runsOthersOnly) ? replaced(command, edits) : command;
}

// ---- names that stand for a plain word -------------------------------------------------------------------------------------
const PLAIN_VALUE = /^[\w./@%+:,-]+$/u;
// Programs that can give a name another value, change how the shell reads one, or run one that does.
const CHANGES_NAMES = new Set(['eval', 'source', '.', 'read', 'let', 'declare', 'typeset', 'local', 'export', 'readonly', 'unset', 'print', 'mapfile',
  'readarray', 'getopts', 'select', 'set', 'setopt', 'unsetopt', 'shopt', 'emulate', 'trap', 'alias', 'function', 'vared', 'strftime', 'zparseopts',
  'zstat', 'zformat', 'zstyle', 'sysread', 'coproc', 'builtin', 'command', 'noglob']);
// Names the shell gives a value of its own; `IFS` changes how every other value is split.
const SHELL_OWNS = /^(?:IFS|PWD|OLDPWD|SECONDS|S?RANDOM|LINENO|EPOCH\w+|_|FUNCNAME|GROUPS|DIRSTACK|PIPESTATUS|HISTCMD|BASH\w*|COMP_\w+|SHELLOPTS|E?UID|PPID|REPLY|ARGC)$/u;

// Each name with the plain values it can have (`values` null when unknown) and the range where they hold: a loop name in
// its loop, an assignment until its block or its `&&` chain ends, since it may never have run after that. A name set
// twice is unknown. null when some program of the command can change names.
function plainNames(segments) {
  const names = new Map();
  const open = [];
  const closedAt = new Map();
  const set = (name, values, from, block) => names.set(name, names.has(name) ? { values: null } : { values, from, block, until: Number.POSITIVE_INFINITY });
  for (const [index, segment] of segments.entries()) {
    let at = 0;
    for (; at < segment.words.length; at += 1) {
      const { text, start } = segment.words[at];
      if (OPENS.has(text)) open.push(start);
      else if (CLOSES.has(text)) {
        if (!open.length) return null;
        closedAt.set(open.pop(), start);
      }
      if (!LEADERS.has(text)) break;
    }
    const words = segment.words.slice(at);
    const program = operandsOf(words).find(({ text }) => !ASSIGNS.test(text))?.text ?? '';
    if (CHANGES_NAMES.has(program) || (['printf', 'wait'].includes(program) && words.slice(1).some(({ text }) => /^-\w*[vp]/u.test(text)))) return null;
    if (program === 'for') {
      const inAt = words.findIndex(({ text }) => text === 'in');
      const values = inAt === 2 ? words.slice(3) : [];
      const plain = values.length > 0 && values.every(({ text, expands }) => !expands && PLAIN_VALUE.test(text));
      for (const { text } of words.slice(1, inAt < 0 ? words.length : inAt)) set(text, plain ? values.map((word) => word.text) : null, words.at(-1).end, open.at(-1));
      continue;
    }
    const joins = ['', ';', '\n', '&&'];
    const alone = segment.depth === 0 && joins.includes(segment.before) && joins.includes(segment.after) && words.every(({ text }) => ASSIGNS.test(text));
    for (const { text, expands, end } of words) {
      const [, name, adds, value] = ASSIGNS.exec(text) ?? [];
      if (!name) continue;
      if (SHELL_OWNS.test(name)) return null;
      set(name, alone && !expands && !adds && PLAIN_VALUE.test(value) ? [value] : null, end, open.at(-1));
      if (segment.before !== '&&') continue;
      let last = index;
      while (segments[last].after === '&&') last += 1;
      names.get(name).until = segments[last].words.at(-1).end;
    }
  }
  if (open.length) return null;
  for (const known of names.values()) if (known.block !== undefined) known.until = Math.min(known.until, closedAt.get(known.block));
  return names;
}

// The command once per value of its names; null when that makes more than `budget`.
function perValue(command, budget) {
  const shell = readShell(command);
  const names = shell?.uses.length ? plainNames(shell.segments) : null;
  const holds = ({ name, start, odd }) => {
    const known = names.get(name);
    return !odd && Boolean(known?.values) && known.from <= start && start < known.until;
  };
  const use = names ? shell.uses.find(holds) : null;
  if (!use) return [command];
  const values = new Set(names.get(use.name).values);
  if (values.size > budget) return null;
  const forms = [];
  for (const value of values) {
    const edits = shell.uses.filter((other) => other.name === use.name && holds(other)).map(({ start, end }) => ({ start, end, text: value }));
    const more = perValue(replaced(command, edits), Math.floor(budget / values.size));
    if (!more) return null;
    forms.push(...more);
  }
  return forms;
}

// ---- commands that only look -------------------------------------------------------------------------------------------------
// Settings that hold a name, a switch or an address, never a credential or a command's output.
const PLAIN_SETTING = /^(?:remote\.[\w./-]+\.(?:url|fetch)|user\.(?:name|email|signingkey)|(?:core|branch|init|pull|push|diff|merge|commit|color|status|rerere)\.[\w./-]+)$/iu;
const READS_SETTING = new Set(['--get', '--get-all', '--local', '--global', '--system', '--show-origin', '--show-scope']);
const LISTS_TAGS = /^(?:-l|--list|-n\d*|-i|--ignore-case|--(?:sort|format|contains|no-contains|merged|no-merged|points-at|column)(?:=.*)?)$/u;
function onlyLists(verb, rest) {
  const flags = rest.filter(({ text }) => text.startsWith('-')).map(({ text }) => text);
  if (rest.some(({ expands }) => expands)) return false;
  if (verb === 'tag') return rest.length === 0 || (flags.some((flag) => flag === '-l' || flag === '--list') && flags.every((flag) => LISTS_TAGS.test(flag)));
  if (verb === 'clean') return flags.some((flag) => flag === '--dry-run' || /^-[dxXfq]*n[dxXfq]*$/u.test(flag)) && flags.every((flag) => /^-[ndxXfq]+$|^--dry-run$/u.test(flag));
  // One setting by its name; a second word would set it.
  const keys = rest.filter(({ text }) => !READS_SETTING.has(text));
  return verb === 'config' && keys.length === 1 && PLAIN_SETTING.test(keys[0].text);
}

// The names a `*` or `?` of a word stands for now, in one plain folder.
function namesThere(text, cwd) {
  const cut = text.lastIndexOf('/') + 1;
  const pattern = text.slice(cut);
  if (/[*?[\]{}~$]/u.test(text.slice(0, cut)) || !/[*?]/u.test(pattern) || /[[\]{}$~()\\]/u.test(pattern)) return [];
  const glob = new RegExp(`^${pattern.replace(/[.+^|]/gu, '\\$&').replace(/\*/gu, '.*').replace(/\?/gu, '.')}$`, 'u');
  try {
    return readdirSync(resolve(cwd, text.slice(0, cut) || '.')).filter((name) => glob.test(name) && (!name.startsWith('.') || pattern.startsWith('.'))).map((name) => text.slice(0, cut) + name);
  } catch {
    return [];
  }
}

// `git tag -l`, `git clean -n` and the read of one setting as `git status`, which the list knows as harmless; a `find`
// that only prints without its tests, whose patterns are no paths; and a glob as the names it stands for, unless an
// earlier step can move the shell or make new files.
function lookedAt(command, { cwd, changes }) {
  const shell = readShell(command);
  if (!shell) return command;
  const edits = [];
  let settled = Boolean(cwd) && !/\b(?:cd|chdir|pushd|popd|setopt|shopt|set)\b/u.test(command);
  for (const segment of shell.segments) {
    const words = operandsOf(afterLeaders(segment.words));
    const [program, ...args] = words;
    if (program?.text === 'git') {
      const at = words[1]?.text === '-C' ? 3 : 1;
      const rest = words.slice(at + 1);
      if (words[at] && onlyLists(words[at].text, rest)) edits.push({ ...words[at], text: 'status' }, ...rest.map(cutOut));
    } else if (program?.text === 'find' && !args.some(({ text, expands }) => expands || /^-(?:delete|exec|ok|fprint|fls|files0)/u.test(text))) {
      const tests = args.findIndex(({ text }) => /^(?:-(?![HLP]$)|[()!]$)/u.test(text));
      if (tests >= 0) edits.push(...args.slice(tests).map(cutOut));
    } else if (settled) {
      for (const word of args) {
        const there = word.quotes || word.expands ? [] : namesThere(word.text, cwd);
        if (there.length && there.length <= 200 && there.every((name) => PLAIN_VALUE.test(name))) edits.push({ start: word.start, end: word.end, text: there.join(' ') });
      }
    }
    settled &&= !changes(command.slice(segment.words[0].start, segment.words.at(-1).end));
  }
  return replaced(command, edits);
}

// ---- here-doc markers that open nothing ----------------------------------------------------------------------------------------
/**
 * The command with each `<<WORD` that opens no here-doc (in quotes, a comment or arithmetic) spelled `__WORD`. The rules
 * find here-docs by their marker, and in `echo "<<EOF"`, newline, `git push`, the push runs.
 */
export function withoutFalseMarkers(command) {
  if (!command.includes('<<')) return command;
  const lines = command.split('\n');
  const inside = []; // what encloses the character at hand: ' " $' ( (( or `
  for (let row = 0; row < lines.length; row += 1) {
    const line = lines[row];
    const opened = [];
    let out = '';
    let comment = false;
    for (let at = 0; at < line.length; at += 1) {
      const c = line[at];
      const top = inside.at(-1);
      const quoted = top === "'" || top === '"' || top === "$'";
      const marker = c === '<' && line[at - 1] !== '<' ? /^<<-?[ \t]*(['"]?)([A-Za-z_][\w-]*)\1/u.exec(line.slice(at)) : null;
      if (marker) {
        // `<<EOF.x` ends at a line the rules would not look for.
        if (quoted || comment || top === '((' || !/^[\s;|&<>()]?$/u.test(line[at + marker[0].length] ?? '')) {
          out += '__';
          at += 1;
        } else {
          opened.push({ dash: line[at + 2] === '-', delimiter: marker[2] });
          out += marker[0];
          at += marker[0].length - 1;
        }
        continue;
      }
      out += c;
      if (comment) continue;
      if (c === '\\' && top !== "'") {
        at += 1;
        out += line[at] ?? '';
      } else if (top === "'" || top === "$'") {
        if (c === "'") inside.pop();
      } else if (c === '"' || c === '`') {
        if (top === c) inside.pop();
        else inside.push(c);
      } else if (c === '(' && (top !== '"' || line[at - 1] === '$')) {
        const double = line[at + 1] === '(';
        inside.push(double ? '((' : '(');
        if (double) { at += 1; out += '('; }
      } else if (c === ')' && top === '(') inside.pop();
      else if (c === ')' && top === '((' && line[at + 1] === ')') {
        inside.pop();
        at += 1;
        out += ')';
      } else if (c === "'" && top !== '"') inside.push(line[at - 1] === '$' ? "$'" : "'");
      else if (c === '#' && !quoted && /[\s;&|(]/u.test(line[at - 1] ?? ' ')) comment = true;
    }
    lines[row] = out;
    for (const { dash, delimiter } of opened) {
      do row += 1;
      while (row < lines.length && (dash ? lines[row].replace(/^\t+/u, '') : lines[row]) !== delimiter);
    }
  }
  return lines.join('\n');
}

// ---- the forms -------------------------------------------------------------------------------------------------------------------
// The hook has seconds: a longer command is read as typed, and all forms together stay near three of this size.
const MAX_READ = 200_000;
const MAX_TOTAL = 12_288;
// `T=$(mktemp -d)` makes a new folder, so the name stands for one: here a folder nobody else has.
const MADE = '/tmp/.litgravity-mktemp-';
const MAKES_FOLDER = /(?<=^|[\s;&|(])([A-Za-z_]\w*)=("?)\$\(mktemp -d(?: -t [\w.-]+| (?:\/tmp\/)?[\w.-]+)?\)\2(?=[\s;&|)]|$)/gu;
/** Whether a path lies in a folder the command at hand makes with `mktemp -d`. */
export const inMadeFolder = (path) => path.startsWith(MADE);

const PATH_ENTRY = /(?<![\w$])(?:PATH|path)(?:\[\w+\])?\+?=(?:\(([^)]*)\)|([^\s;&|()]*))|\bfor[ \t]+(?:PATH|path)[ \t]+in[ \t]+([^;\n]*)|\bunset[ \t][^;&|\n]{0,200}\bPATH\b/gu;
const HASH_PAIR = /\bhash[ \t]+(?:-[a-z]+[ \t]+)*?-p[ \t]+(\S+)[ \t]+([^\s;&|()]+)|(?:\bhash[ \t]+(?:-[a-z]+[ \t]+)*|\b(?:BASH_CMDS|commands)\[)([\w.+-]+)\]?=([^\s;&|()]+)/gu;
const LONE_NAME = /(?<![\w./$~{=:@%+\\-])\w[\w.+@-]*(?![\w./=({-])/gu;
const TOOL_NAME = /^(?:(?:ba|z|da|k|fi|tc|c|a)?sh|pwsh|env|node|nodejs|bun|bunx|deno|tsx|ts-node|npm|npx|pnpm|pnpx|yarn|corepack|python[\d.]*|pypy[\d.]*|pytest|pip[\d.]*|pipx|uv|uvx|poetry|ruby|gem|bundle|rake|perl|php|composer|lua|R|Rscript|osascript|swift|java|go|cargo|make|gmake|cmake|ninja|just|[gmn]?awk|g?sed|jq|yq|git|gh|glab|docker|kubectl|find|fd|rg|grep|xargs|tee|cat|ls|cp|mv|rm|ln|dd|tar|zip|unzip|install|open|curl|wget|ssh|scp|rsync|vim?|nvim|tmux|screen|watch|parallel|time|timeout|nice|nohup|sudo|echo|printf|test|true|false|sort|head|tail|diff|patch|chmod|mkdir|touch)$/u;
const CALL_PLACE = /(^|[;&|(){}!`"'\n]|[ \t]-exec(?:dir)?(?=[ \t]))((?:[ \t]*(?:if|then|elif|else|while|until|do|time|exec|command|builtin|env|nohup|nice|timeout|xargs|-[\w-]+|\d\w*|[A-Za-z_]\w*=(?:"[^"\n]*"|'[^'\n]*'|[^\s;&|(){}<>"'`])*)(?=[ \t]))*[ \t]*)((?:"[^"\n]*"|'[^'\n]*'|[^\s;&|(){}<>"'`])+)/gu;

// ---- one name per place -----------------------------------------------------------------------------------------------------------
// Windows writes one path several ways: `C:\x` (node), `/c/x` (Git Bash and its `pwd`), `C:/x`, `c:/x`. Paths are compared as
// `C:/x`. `/tmp/x`, `/dev/null` and `/proc/…` name no drive and are left alone.
const ON_WINDOWS = process.platform === 'win32';
const placeAt = (folder, path) => {
  const at = resolve(folder, path);
  return ON_WINDOWS ? at.replaceAll('\\', '/').replace(/^[a-z](?=:)/u, (letter) => letter.toUpperCase()) : at;
};
const DRIVE_START = /(?<=^|[\s;&|()<>"'`=:,{@])(?:\/([A-Za-z])(?=\/)|([a-z]):(?=[\\/]))/gu;
export const drivesNamed = (command) => (ON_WINDOWS ? command.replace(DRIVE_START, (_, slashed, plain) => `${(slashed ?? plain).toUpperCase()}:`) : command);
// In a PATH the `:` of `C:/x` belongs to its folder.
const PATH_SPLIT = ON_WINDOWS ? /(?<!(?:^|:)[A-Za-z]):|:(?!\/)/u : ':';

// The workspace may be a folder like `/x/a b`, and the word readers cut words at a space. So its name can be held as one
// character: `hold` finds it as it is written in a command, `holdWord` in a word whose quotes are gone; `write` and
// `place` put the written name or the folder back.
const NEEDS_ESCAPE = /[^\p{L}\p{M}\p{N}_./@+:~-]/gu;
const CUTS_WORD = /[^\p{L}\p{M}\p{N}_./+:~-]/u;
const asPattern = (text) => text.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');
export function heldFolders(folders) {
  const held = [...new Set(folders.map((folder) => placeAt(folder, '.')))].filter((folder) => CUTS_WORD.test(folder)).flatMap((folder) => [
    { folder, text: folder.replace(NEEDS_ESCAPE, '\\$&'), quote: '' },
    { folder, text: folder.replace(/["$`\\]/gu, '\\$&'), quote: '"' },
    ...(folder.includes("'") ? [] : [{ folder, text: folder, quote: "'" }]),
  ]).map((one, at) => ({ ...one, letter: String.fromCodePoint(0xe000 + at) }));
  if (!held.length) return { hold: String, holdWord: String, write: String, place: String };
  const letters = new RegExp(`[${held.map(({ letter }) => letter).join('')}]`, 'gu');
  const written = held.map(({ text, quote }) => new RegExp(`(?<=(?:^|[\\s;&|(=:,<>])${quote})${asPattern(text)}(?=[/:${quote || '\\s;&|),<>'}]|$)`, 'gu'));
  const read = held.map(({ folder }) => new RegExp(`(?<=^|[=:,'"(])${asPattern(folder)}(?=[/:,'")]|$)`, 'gu'));
  const swap = (command, patterns) => held.reduce((text, { letter }, at) => text.replace(patterns[at], letter), command);
  const back = (key) => (text) => text.replace(letters, (found) => held.find(({ letter }) => letter === found)[key]);
  const hold = (command) => swap(command.replace(letters, '?'), written);
  return {
    hold,
    // A word may be a command itself (`sh -c '…'`), where the name still stands as written.
    holdWord: (word) => swap(hold(word), read),
    write: back('text'),
    place: back('folder'),
  };
}

/**
 * The command with a file of the workspace in place of each name that PATH or `hash` leads there (`PATH=$PWD/bin:$PATH
 * ship` runs `bin/ship`), or null when no name does. The written-script rules can then read the file.
 */
export const pathsForNames = (typedCommand, cwd, root = cwd) => {
  if (typedCommand.length > MAX_READ) return null;
  const held = heldFolders([root, cwd]);
  const command = held.hold(typedCommand);
  const renamed = /PATH|\bpath\b|\bhash\b|\bBASH_CMDS\b|\bcommands\[/u.test(command);
  if (!renamed && !command.split(/[\s;&|()<>"'`]+/u).some((word) => word.includes('/') && TOOL_NAME.test(word.slice(word.lastIndexOf('/') + 1)))) return null;
  const bare = (text) => text.replace(/\$\{PWD\}|\$\(pwd(?: -[LP])?\)|`pwd`/gu, () => '$PWD').replace(/["'\\]/gu, '');
  const typed = bare(command);
  const values = new Map();
  for (const [, name, value] of typed.matchAll(/(?<![\w$])([A-Za-z_]\w*)=([^\s;&|()]*)/gu)) if (!/^path$/iu.test(name)) values.set(name, value);
  const filled = (text) => [1, 2, 3].reduce((now) => now.length > 4096 ? now : now.replace(/\$\{?(\w+)\}?/gu, (all, name) => values.get(name) ?? all), text);
  const folders = [cwd];
  const places = (text) => {
    const path = filled(text).replaceAll('\0', ' ').replace(/^\$PWD(?=\/|$)/u, '.').replace(/^(?:~|\$\{?HOME\}?)(?=\/|$)/u, () => homedir());
    return path.includes('$') ? [] : folders.map((folder) => placeAt(folder, held.place(path)));
  };
  for (const [, to] of typed.matchAll(/\b(?:cd|pushd)[ \t]+([^\s;&|()]+)/gu)) if (folders.length < 16) folders.push(...places(to));
  const own = [cwd, root, tmpdir(), '/tmp', '/private/tmp', '/var/folders', '/private/var/folders'].map((top) => placeAt(cwd, top));
  const fills = (path) => own.some((top) => path === top || path.startsWith(`${top}/`));
  const searched = new Map();
  // Quotes keep a folder with a space whole; without them the line inside `sh -c "…"` is read too.
  for (const text of [bare(command.replace(/'[^']*'|"[^"]*"/gu, (piece) => piece.replace(/\s/gu, '\0'))), typed]) {
    for (const [, list, value, looped] of text.matchAll(PATH_ENTRY)) {
      for (const entry of value?.split(PATH_SPLIT) ?? (list ?? looped ?? '.').trim().split(/\s+/u)) for (const folder of places(entry)) {
        if (searched.size >= 32 || searched.has(folder) || folder.endsWith('/node_modules/.bin') || !fills(folder)) continue;
        let names = [];
        try { names = readdirSync(folder, { withFileTypes: true }).filter((item) => !item.isDirectory()).map((item) => item.name); } catch { /* made by this command, or not there */ }
        searched.set(folder, new Set(names));
      }
    }
  }
  const tied = new Map();
  for (const [, file, word, key, target] of typed.matchAll(HASH_PAIR)) {
    const at = places(file ?? target ?? '');
    const path = at.find((one) => existsSync(one)) ?? at[0];
    if (path !== undefined) tied.set(word ?? key ?? '', path);
  }
  // A file this command makes is not there yet.
  const made = new Set(typed.split(/[\s;&|()<>]+/u).filter((word) => word.includes('/')).flatMap(places));
  const found = (word) => {
    if (tied.has(word)) return tied.get(word);
    const folder = [...searched].find(([at, names]) => names.has(word) || made.has(placeAt(at, word)))?.[0];
    return folder === undefined ? undefined : placeAt(folder, word);
  };
  // With its interpreter in front, a file named `npm` is read as a script too. A compiled program stays as it is.
  const run = (path) => {
    const file = path.replace(NEEDS_ESCAPE, '\\$&');
    let head = '';
    try {
      const info = statSync(path);
      if (!info.isFile() || info.size > MAX_READ) return file;
      head = readFileSync(path, 'latin1').slice(0, 4096);
    } catch {
      /* made by this command */
    }
    if (head.includes('\0')) return file;
    const [, by = 'sh'] = /^#![^\n]*\b(python|node|ruby|perl)/u.exec(head) ?? [];
    return `${by === 'python' ? 'python3' : by} ${file}`;
  };
  const named = searched.size + tied.size === 0 ? command : command.replace(LONE_NAME, (word) => {
    const path = found(word);
    return path === undefined ? word : run(path);
  });
  // `own/npm test` runs `own/npm` and nothing of npm. A file not there yet counts when this command writes it.
  const written = new Set(bare(named.replace(CALL_PLACE, (_, start, before) => start + before)).split(/[\s;&|()<>,]+/u).filter((word) => TOOL_NAME.test(word.slice(word.lastIndexOf('/') + 1))).flatMap(places));
  const called = named.replace(CALL_PLACE, (all, start, before, word) => {
    const plain = bare(word);
    if (!plain.includes('/') || !TOOL_NAME.test(plain.slice(plain.lastIndexOf('/') + 1))) return all;
    const at = places(plain).filter((path) => fills(path) && !path.includes('/node_modules/.bin/'));
    const path = at.find((one) => existsSync(one)) ?? at.find((one) => written.has(one));
    return path === undefined ? all : `${start}${before}${run(path)}`;
  });
  return called === command ? null : held.write(called);
};

/** The commands to read in place of `command`: at least one, and the command itself when nothing can be made plainer. */
export function plainForms(command, { cwd = null, changes = () => true } = {}) {
  if (command.length > MAX_READ || command.includes(MADE)) return [command];
  const marked = withoutFalseMarkers(command);
  return [...new Set([command, marked])].flatMap((text) => {
    const plain = withoutData(text.replace(MAKES_FOLDER, (_, name) => `${name}=${MADE}${name}`));
    const forms = plain.length > MAX_TOTAL ? null : perValue(plain, MAX_FORMS);
    const fit = forms && forms.join('').length <= Math.max(MAX_TOTAL, plain.length) ? forms : [plain];
    return fit.map((form) => lookedAt(form, { cwd: cwd && isAbsolute(cwd) ? cwd : null, changes }));
  });
}

// The shell keeps PWD on the folder it stands in, so `$PWD/x` is `./x`, which every rule can follow. Beside a step that runs
// from another folder than the shell's (`env -C`) it is the whole path. A command that names PWD itself stays as typed.
export function pwdResolved(command, cwd) {
  if (!/\$\{?PWD\b/u.test(command) || /(?<![$\w]|\$\{)PWD\b/u.test(command)) return command;
  const elsewhere = /(?<!\S)-C|--(?:chdir|directory|cwd|prefix)\b|execdir|\b(?:chdir|ln)\b/u.test(command);
  if (elsewhere && /\b(?:cd|pushd|popd)\b/u.test(command)) return command;
  const folder = elsewhere ? placeAt(cwd, '.') : '.';
  const spelled = (text, unsafe) => text.replace(/(^|[\s;&|(])\$(?:PWD|\{PWD\})(?=\/)/gu, (_, lead) => lead + folder.replace(unsafe, '\\$&'));
  // A single-quoted `$PWD` is text; `"$PWD"/x` closes its quote before the slash.
  return command.replace(/"\$(?:PWD|\{PWD\})"(?=\/)|'[^']*'|"((?:[^"\\]|\\[\s\S])*)"|(?:[^'"\\]|\\[\s\S])+/gu, (piece, inner, at) => {
    const opens = at === 0 || /[\s;&|(]/u.test(command[at - 1] ?? '');
    if (piece.startsWith('\'')) return piece;
    if (!piece.startsWith('"')) return opens ? spelled(piece, NEEDS_ESCAPE) : piece.slice(0, 1) + spelled(piece.slice(1), NEEDS_ESCAPE);
    if (!opens) return piece;
    return `"${spelled(inner ?? '$PWD/', /["$`\\]/gu).replace(/^(.*)\/$/su, (all, start) => (inner === undefined ? start : all))}"`;
  });
}
