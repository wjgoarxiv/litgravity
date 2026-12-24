import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

// The programs a script starts, each as the shell command it amounts to. A check or a test helper that runs `git status`
// is an ordinary step, so a script the run wrote may start a program when that same command, typed, would run. This file
// only reads (`startedCommands`); the refuse list judges what it finds. It knows JavaScript with node's child_process and
// Python with subprocess, `os.system` and `os.popen`.
//
// Nothing is guessed. A start it cannot follow gives null, and the script stays refused; a word it cannot know becomes
// `$UNKNOWN`, which the list reads like any other expansion.

const UNKNOWN = '$UNKNOWN';
const MAX_CODE = 300_000;
const MAX_COMMANDS = 60;
const MAX_CALLERS = 5;
const MAX_VALUE = 16;
// The hook has seconds, and one value may be looked up from many places. Past this many steps a script counts as unread;
// so does every script of one judged step past MAX_ALL characters.
const MAX_STEPS = 6_000_000;
const MAX_ALL = 800_000;

class Unread extends Error {}
const giveUp = () => { throw new Unread(); };
let steps = 0;
let charactersRead = 0;
const answers = new Map();
/** Starts a new judged step: what was read for the last one no longer counts. */
export function newStep() {
  charactersRead = 0;
  answers.clear();
}
const spend = (count = 1) => { if ((steps += count) > MAX_STEPS) giveUp(); };
const base = (word) => String(word ?? '').split('/').at(-1);

// ---- the code as tokens --------------------------------------------------------------------------------------------------
const BEFORE_REGEX = /^(?:return|typeof|case|in|of|do|else|void|delete|throw|new|await|yield)$/u;
const ESCAPED = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '`': '`', '/': '/', $: '$', '{': '{', '\n': '' };
const CODE_POINT = /^\\(?:x([\da-f]{2})|u([\da-f]{4})|u\{([\da-f]{1,6})\}|U([\da-f]{8}))/iu;
const JS_MARK = /^(?:=>|\.\.\.|[=!]==?|[<>]=|\*\*|[-+*/|&?]=|\?\?|\?\.(?!\d)|&&|\|\|)/u;
const PY_MARK = /^(?:\.\.\.|[=!]==?|[<>]=|\*\*|[-+*/|&?]=|\?\?|\?\.(?!\d)|&&|\|\|)/u;

// Tokens of three types: `name`, `text` (a string: its value, `$UNKNOWN` for a part that is computed) and `mark`. The code
// inside a template or an f-string follows as statements of its own (`nested`). null when it does not read as the language.
function tokensOf(code, python, nested = false) {
  const tokens = [];
  const pieces = [];
  const heads = []; // for each open `(`: whether it is the head of an `if` or a loop, so a statement follows its `)`
  let behindHead = false;
  let at = 0;
  let line = 0;
  let lineStart = 0;
  const add = (type, value, start) => tokens.push({ type, value, line, column: start - lineStart, start, end: at, nested });
  const countLines = (from, to) => {
    for (let row = code.indexOf('\n', from); row >= 0 && row < to; row = code.indexOf('\n', row + 1)) {
      line += 1;
      lineStart = row + 1;
    }
  };
  const readBraces = () => {
    const start = at;
    spend(20);
    for (let depth = 1; at < code.length; at += 1) {
      const c = code[at];
      if (c === '{') depth += 1;
      else if (c === '}') {
        depth -= 1;
        if (depth) continue;
        pieces.push(code.slice(start, at));
        at += 1;
        return true;
      } else if (c === "'" || c === '"' || c === '`') {
        if (!readText(c, !python && c === '`', false, false)) return false;
        at -= 1;
      }
    }
    return false;
  };
  function readText(quote, fields, raw, keep) {
    const start = at;
    let value = '';
    at += quote.length;
    while (!code.startsWith(quote, at)) {
      if (at >= code.length || (quote.length === 1 && quote !== '`' && code[at] === '\n')) return false;
      const c = code[at];
      if (c === '\\') {
        const found = raw ? null : CODE_POINT.exec(code.slice(at, at + 12));
        const point = found ? Number.parseInt(found.slice(1).find(Boolean), 16) : Number.NaN;
        const written = found?.[0] ?? code.slice(at, at + 2);
        value += raw ? written : point <= 0x10ffff ? String.fromCodePoint(point) : ESCAPED[code[at + 1]] ?? UNKNOWN;
        at += written.length;
      } else if (fields && python && /^(?:\{\{|\}\})/u.test(code.slice(at, at + 2))) {
        value += c;
        at += 2;
      } else if (fields && (python ? c === '{' : code.startsWith('${', at))) {
        at += python ? 1 : 2;
        if (!readBraces()) return false;
        value += UNKNOWN;
      } else {
        value += c;
        at += 1;
      }
    }
    at += quote.length;
    if (!keep) return true;
    add('text', value, start);
    if (value.includes(UNKNOWN)) tokens.at(-1).raw = code.slice(start, at);
    countLines(start, at);
    return true;
  }
  spend(code.length);
  while (at < code.length) {
    const c = code[at];
    const start = at;
    if (c === '\n') {
      at += 1;
      line += 1;
      lineStart = at;
    } else if (/\s/u.test(c) || (c === '\\' && code[at + 1] === '\n')) at += 1;
    else if (python ? c === '#' : code.startsWith('//', at) || (at === 0 && code.startsWith('#!'))) {
      const stop = code.indexOf('\n', at);
      at = stop < 0 ? code.length : stop;
    } else if (!python && code.startsWith('/*', at)) {
      const stop = code.indexOf('*/', at);
      if (stop < 0) return null;
      countLines(at, stop);
      at = stop + 2;
    } else if (/[A-Za-z_$0-9]/u.test(c)) {
      const word = /^[\w$]+/u.exec(code.slice(at, at + 200))[0];
      const next = code[at + word.length];
      at += word.length;
      if (python && (next === "'" || next === '"') && /^(?:[rbuf]|[rbf]{2})$/iu.test(word)) {
        if (!readText(code.startsWith(next.repeat(3), at) ? next.repeat(3) : next, /f/iu.test(word), /r/iu.test(word), true)) return null;
      } else add('name', word, start);
    } else if (c === "'" || c === '"' || (c === '`' && !python)) {
      if (!readText(python && code.startsWith(c.repeat(3), at) ? c.repeat(3) : c, c === '`', false, true)) return null;
    } else if (c === '\\' && !python) return null;
    else if (c === '/' && !python) {
      // A division or a regular expression; where both could be, the text must read the same either way.
      const last = tokens.at(-1);
      if (last?.type === 'mark' && /^[-+]$/u.test(last.value) && tokens.at(-2)?.value === last.value) return null;
      const divides = Boolean(last) && (last.type === 'text' || (last.type === 'name' ? !BEFORE_REGEX.test(last.value) : /^[)\]}]$/u.test(last.value) && !(last.value === ')' && behindHead)));
      const regex = divides && last.value !== '}' ? null : /^\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/u.exec(code.slice(at, at + 2000));
      if (divides && regex && /["'`(]/u.test(regex[0])) return null;
      if (!divides && !regex) return null;
      at += divides ? 1 : regex[0].length;
      add('mark', divides ? '/' : '/x/', start);
    } else if (/[^\x21-\x7e]/u.test(c)) return null;
    else {
      at += (python ? PY_MARK : JS_MARK).exec(code.slice(at, at + 3))?.[0].length ?? 1;
      if (c === '(') heads.push(/^(?:if|while|for|with)$/u.test(tokens.at(-1)?.value));
      else if (c === ')') behindHead = heads.pop() ?? false;
      add('mark', code.slice(start, at), start);
    }
  }
  for (const piece of pieces) {
    const more = tokensOf(python ? piece.replace(/[!:][^'"()[\]{}]*$/u, '') : piece, python, true);
    if (more === null) return null;
    tokens.push({ type: 'mark', value: ';', line: line + 1, column: 0, nested: true }, ...more.map((token) => ({ ...token, line: token.line + line + 1 })));
    line = tokens.at(-1).line;
  }
  return tokens;
}

// ---- names the two languages use -------------------------------------------------------------------------------------------
const CLOSES = { '(': ')', '[': ']', '{': '}' };
const JS_STARTS = new Set(['exec', 'execSync', 'execFile', 'execFileSync', 'spawn', 'spawnSync', 'fork']);
const PY_STARTS = new Set(['run', 'call', 'check_call', 'check_output', 'Popen', 'getoutput', 'getstatusoutput']);
const PY_NAMES = new Set([...PY_STARTS, 'PIPE', 'DEVNULL', 'STDOUT', 'CalledProcessError', 'TimeoutExpired', 'CompletedProcess', 'SubprocessError']);
// Ways to start a program, or to find one at run time, that this file does not follow.
const JS_HIDES = /^(?:eval|Function|child_process|globalThis|global|mainModule|getBuiltinModule|execve|binding|dlopen|Reflect|Proxy|Bun|Deno|vm|Worker|createRequire|_load|rimraf(?:Sync)?)$/u;
const PY_HIDES = /^(?:system|popen\w*|exec(?:file|[lv]\w*)?|spawn\w*|posix_spawn\w*|fork\w*|eval|compile|subprocess|pty|getattr|setattr|vars|globals|locals|importlib|runpy|ctypes|builtins|multiprocessing|create_subprocess\w*|subprocess_\w+|webbrowser|removedirs|remove_tree|__\w+__)$/u;
const PY_STARTERS = /^(?:pexpect|ptyprocess|plumbum|sh|git|dulwich|pygit2|fabric|invoke|paramiko)$/u;
const JS_HIDING_MODULE = /^(?:node:)?(?:child_process|vm|worker_threads|module|cluster|repl|inspector)$|^(?:execa|shelljs|cross-spawn|zx)(?:\/|$)/u;
const CHANGES_LIST = /^(?:push|unshift|splice|pop|shift|reverse|sort|fill|copyWithin|append|extend|insert|remove|clear)$/u;
// Calls that give the same answer for the same words, and calls that only read a list they are handed.
const SAME_ANSWER = /^(?:join|resolve|String|str|Path|dirname|realpathSync|realpath|abspath|normalize|fileURLToPath|fspath|cwd|getcwd|tmpdir|gettempdir|mkdtempSync|mkdtemp|TemporaryDirectory)$/u;
const READS_LIST = /^(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork|run|call|check_call|check_output|Popen|log|error|warn|info|print|len|String|str|repr|stringify|dumps|join|isArray|list|tuple|set|sorted|Set|equal|deepEqual|strictEqual|deepStrictEqual|write|includes|test)$/u;
const MAKES_FOLDER = /^(?:mkdtempSync|mkdtemp|TemporaryDirectory)$/u;

// ---- the script: its brackets, functions, names and values -------------------------------------------------------------------
function readScript(code, python, { file, cwd }) {
  const tokens = tokensOf(code, python);
  if (!tokens) return null;
  const is = (at, value) => tokens[at]?.type === 'mark' && tokens[at].value === value;
  const named = (at, value) => tokens[at]?.type === 'name' && (value === undefined || tokens[at].value === value);
  const isDot = (at) => is(at, '.') || is(at, '?.');
  const sameLine = (a, b) => tokens[a]?.line === tokens[b]?.line;

  const partner = new Map(); // each bracket and the one that closes or opens it
  const parents = []; // the bracket around each token, -1 at the top
  const open = [];
  tokens.forEach(({ type, value }, at) => {
    if (type === 'mark' && /^[)\]}]$/u.test(value)) {
      const from = open.pop();
      if (from === undefined || CLOSES[tokens[from].value] !== value) giveUp();
      partner.set(from, at).set(at, from);
    }
    parents.push(open.at(-1) ?? -1);
    if (type === 'mark' && CLOSES[value]) open.push(at);
  });
  if (open.length) giveUp();
  const enclosing = (at) => parents[at] ?? -1;
  const past = (at) => (partner.get(at) > at ? partner.get(at) : at) + 1; // the next token on the same level

  // A range cut at a separator on its own level.
  const pieces = (from, to, separator = ',') => {
    const out = [];
    let start = from;
    for (let at = from; at < to; at = past(at)) {
      spend();
      if (!is(at, separator)) continue;
      out.push([start, at]);
      start = at + 1;
    }
    if (start < to) out.push([start, to]);
    return out;
  };
  // Where the expression that starts at `from` ends: a closing bracket, `;`, `,` or a line that does not go on.
  const goesOn = (at) => tokens[at]?.type === 'mark' && !/^(?:[)\]}`]|\/x\/)$/u.test(tokens[at].value);
  const endOf = (from) => {
    let at = from;
    while (at < tokens.length && !(tokens[at].type === 'mark' && /^[;)\]},]$/u.test(tokens[at].value))) {
      spend();
      if (at > from && !sameLine(at, at - 1) && !goesOn(at - 1) && !(goesOn(at) && !/^[([{]$/u.test(tokens[at].value))) break;
      at = past(at);
    }
    return at;
  };
  const bodyAt = (at) => [at, is(at, '{') ? partner.get(at) + 1 : endOf(at)];

  // The named functions: parameters, the range of the body, and whether something unseen may call them (`outside`).
  const functions = [];
  const paramsOf = (from, to) => pieces(from, to).map(([start, end]) => {
    const rest = is(start, '...') || is(start, '*');
    const at = rest || is(start, '**') ? start + 1 : start;
    const equals = pieces(start, end, '=')[0][1];
    const plain = named(at) && (at + 1 === equals || (python && is(at + 1, ':')));
    return { name: plain ? tokens[at].value : null, rest, named: is(start, '**'), preset: equals < end ? [equals + 1, end] : null };
  });
  const pythonFunction = (at) => {
    if (!named(at, 'def') || !named(at + 1) || !is(at + 2, '(')) return;
    const close = partner.get(at + 2);
    let colon = close + 1;
    while (colon < tokens.length && !is(colon, ':')) colon = past(colon);
    let end = colon + 1;
    while (end < tokens.length && (sameLine(end, end - 1) || tokens[end].column > tokens[at].column)) end = past(end);
    let above = at - 1; // the first token of the line above, `@` for a decorator
    while (above >= 0 && sameLine(above, at)) above -= 1;
    while (above > 0 && sameLine(above - 1, above)) above -= 1;
    const params = paramsOf(at + 3, close);
    functions.push({ name: tokens[at + 1].value, nameAt: at + 1, params, from: colon + 1, to: end, method: /^(?:self|cls)$/u.test(params[0]?.name ?? ''), outside: is(above, '@') });
  };
  const scriptFunction = (at) => {
    const declared = named(at, 'function') && named(at + 1) && is(at + 2, '(');
    const assigned = !declared && named(at) && is(at + 1, '=') && !is(at - 1, '.') ? at + (named(at + 2, 'async') ? 3 : 2) : null;
    if (!declared && assigned === null) return;
    const list = declared ? at + 2 : named(assigned, 'function') ? assigned + (named(assigned + 1) ? 2 : 1) : assigned;
    const single = !declared && named(list) && is(list + 1, '=>');
    if (!single && !is(list, '(')) return;
    const close = single ? list : partner.get(list);
    const arrow = is(close + 1, '=>');
    if (!arrow && (!is(close + 1, '{') || !(declared || named(assigned, 'function')))) return;
    const from = close + (arrow ? 2 : 1);
    // A named function inside an expression (`on('exit', function f() {})`) is handed to someone.
    const lead = named(at - 1, 'async') ? at - 2 : at - 1;
    const statement = lead < 0 || /^(?:[;{})]|export|default)$/u.test(tokens[lead].value) || (!sameLine(lead, at) && !goesOn(lead));
    functions.push({ name: tokens[declared ? at + 1 : at].value, nameAt: declared ? at + 1 : at, params: single ? [{ name: tokens[list].value, rest: false, named: false, preset: null }] : paramsOf(list + 1, close),
      from, to: bodyAt(from)[1], method: false, outside: declared && !statement });
  };
  for (let at = 0; at < tokens.length; at += 1) (python ? pythonFunction : scriptFunction)(at);
  const functionsAround = (at) => {
    spend(functions.length);
    return functions.filter(({ from, to }) => from <= at && at < to).sort((a, b) => b.from - a.from);
  };

  // Which declaration a name stands for at a place, and whether that keeps its value.
  const uses = new Map();
  tokens.forEach(({ type, value }, at) => {
    if (type !== 'name' || isDot(at - 1)) return;
    if (uses.has(value)) uses.get(value).push(at);
    else uses.set(value, [at]);
  });
  const behind = (at, words) => tokens[at - 1]?.type === 'name' && words.test(tokens[at - 1].value);
  // JavaScript: the range in which a name declared at this place holds; null when the place declares nothing.
  const holdsIn = (at) => {
    if (is(at + 1, '=>')) return bodyAt(at + 2);
    for (let place = at; place >= 0; place = enclosing(place)) {
      const around = enclosing(place);
      if (behind(place, /^(?:const|let|var|function|class)$/u)) {
        if (around < 0 || named(place - 1, 'var')) return [0, tokens.length];
        return [around, is(around, '(') ? bodyAt(partner.get(around) + 1)[1] : partner.get(around) + 1]; // `for (const x of …) …`
      }
      if (is(around, '(')) {
        const after = partner.get(around) + 1;
        if (is(after, '=>')) return bodyAt(after + 1);
        return is(after, '{') && !behind(around, /^(?:if|while|for|switch|with)$/u) ? bodyAt(after) : null;
      }
      if (is(around, '{') && (is(around - 1, ')') || is(around - 1, '=>'))) return null;
    }
    return null;
  };
  const stepsBy = (at) => (is(at, '+') && is(at + 1, '+')) || (is(at, '-') && is(at + 1, '-'));
  // Whether the name gets another value, or its list other items, at this place.
  const changesHere = (at) => {
    if (/^[-+*/|&?%^@<>]+=$/u.test(tokens[at + 1]?.value ?? '') || is(at + 1, '[') || (isDot(at + 1) && CHANGES_LIST.test(tokens[at + 2]?.value ?? ''))) return true;
    if (!python) {
      if (is(at + 1, '=') || stepsBy(at + 1) || stepsBy(at - 2)) return true;
      if (is(at - 1, '(') && named(at - 2, 'for') && /^(?:of|in)$/u.test(tokens[at + 1]?.value ?? '')) return true;
      // `[a, name] = …`, `({ name } = …)`
      for (let around = enclosing(at); is(around, '{') || (is(around, '[') && tokens[around - 1]?.type === 'mark' && !/^[)\]]$/u.test(tokens[around - 1].value)); around = enclosing(around)) if (is(partner.get(around) + 1, '=')) return true;
      return false;
    }
    if (is(at + 1, '=')) return !is(enclosing(at), '(');
    if (is(at + 1, ':') && (is(at + 2, '=') || !sameLine(at - 1, at))) return true;
    if (behind(at, /^(?:as|global|nonlocal|def|class|del)$/u)) return true;
    for (let from = at - 1; from >= 0 && sameLine(from, at) && !named(from, 'in') && !is(from, ':'); from -= 1) if (named(from, 'for') || named(from, 'lambda') || named(from, 'import')) return true;
    // `cmd, n = …`: an `=` outside every bracket.
    if (is(at + 1, ',') || is(at + 1, ')') || is(at - 1, ',')) for (let to = at + 1; sameLine(to, at); to += 1) if (is(to, '=') && enclosing(to) < 0) return true;
    return false;
  };
  const cache = new Map();
  const once = (key, make) => {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key);
  };
  const about = (name) => once(`about ${name}`, () => {
    const places = uses.get(name) ?? [];
    spend(places.length * 20);
    const regions = python ? [] : places.flatMap((at) => { const range = holdsIn(at); return range ? [{ at, from: range[0], to: range[1] }] : []; });
    const changed = places.filter(changesHere);
    return { places, regions, changed, homes: new Set(python ? changed.map((at) => functionsAround(at)[0] ?? null) : []), shared: python && places.some((at) => behind(at, /^(?:global|nonlocal)$/u)) };
  });
  // The place of the declaration (Python: of the function that holds the name); -1 for one that is not declared here
  // (Python: the module's own), UNSURE when two fit.
  const UNSURE = -2;
  const bindingOf = (name, at) => once(`binding ${name}:${at}`, () => {
    const { regions, homes, shared } = about(name);
    if (shared) return UNSURE;
    if (python) return functionsAround(at).find((fn) => fn.params.some((param) => param.name === name) || homes.has(fn))?.nameAt ?? -1;
    spend(regions.length);
    const fitting = regions.filter(({ from, to }) => from <= at && at < to);
    const start = Math.max(-1, ...fitting.map(({ from }) => from));
    const nearest = fitting.filter(({ from }) => from === start);
    return nearest.length > 1 ? UNSURE : nearest[0]?.at ?? -1;
  });
  const parameterOf = (name, binding) => functions.find((fn) => (python ? fn.nameAt === binding : fn.nameAt <= binding && binding < fn.from) && fn.params.some((param) => param.name === name)) ?? null;
  const changesOf = (name, binding) => once(`changes ${name}=${binding}`, () => about(name).changed.filter((at) => at !== binding && bindingOf(name, at) === binding));
  // Whether it gets one value at most, whatever that is.
  const keepsValue = (name, binding) => binding !== UNSURE && once(`keeps ${name}@${binding}`, () => {
    const given = python ? parameterOf(name, binding) !== null : binding >= 0 && !(behind(binding, /^(?:let|var)$/u) && !is(binding + 1, '='));
    return changesOf(name, binding).length + (given ? 1 : 0) <= 1;
  });
  // Whether something else may change the list a name holds: another name for it, or a call not known to only read it.
  const handsOver = (at) => {
    if (isDot(at + 1) || is(at - 1, '...') || is(at - 1, '*')) return false;
    if (is(at - 1, '=') || is(at - 1, ':') || named(at - 1, 'return')) return true;
    const from = enclosing(at);
    if (is(from, '[') || is(from, '{')) return is(at - 1, '[') || is(at - 1, '{') || is(at - 1, ',');
    if (!is(from, '(') || !(is(at - 1, '(') || is(at - 1, ','))) return false;
    if (tokens[from - 1]?.type !== 'name' || READS_LIST.test(tokens[from - 1].value)) return false;
    const fn = functions.find(({ name }) => name === tokens[from - 1].value);
    return !fn || fn.params.some(({ name }) => name !== null && about(name).changed.some((place) => fn.from <= place && place < fn.to));
  };

  // A folder's source text as something to compare: two pieces with one key are one folder. '' when that is not certain.
  const nameKey = (name, at, env) => {
    const binding = bindingOf(name, at);
    if (!keepsValue(name, binding)) return '';
    return env.has(name) && parameterOf(name, binding) ? folderKey(env.get(name)) : `${name}@${binding}`;
  };
  const rangeKey = (from, to, env) => {
    const parts = [];
    for (let at = from; at < to; at += 1) {
      spend();
      const { type, value } = tokens[at];
      const member = isDot(at - 1);
      const called = is(at + 1, '(');
      if (is(at, '[') || (type === 'text' && value.includes(UNKNOWN))) return '';
      if (type === 'text') parts.push(JSON.stringify(value));
      else if (type === 'mark') parts.push(value);
      else if (called && !SAME_ANSWER.test(value)) return '';
      else if (!called && member && tokens.filter((token, place) => token.value === value && is(place - 1, '.') && is(place + 1, '=')).length > 1) return '';
      else if (member || called) parts.push(value);
      else {
        const key = nameKey(value, at, env);
        if (!key) return '';
        parts.push(key);
      }
    }
    return parts.join(' ');
  };
  function folderKey(value) {
    if (!value) return '';
    if (value.word !== undefined && !value.word.includes(UNKNOWN)) return value.word;
    const template = value.word !== undefined && value.at?.length === 1 && tokens[value.at[0]].value === value.word ? tokens[value.at[0]].raw : null;
    if (!template) return value.key ?? (value.range ? rangeKey(...value.range) : '');
    let sure = true;
    const key = template.replace(/\$?\{([^}]*)\}/gu, (_, name) => {
      const part = /^[\w$]+$/u.test(name) ? nameKey(name, value.at[0], new Map()) : '';
      sure &&= Boolean(part);
      return part;
    });
    return sure ? key : '';
  }

  // Values: { word, at } (`at`: the strings it was made of), { list }, or { unknown, source, range }. `made` marks a folder
  // the script makes with mkdtemp. `env` holds the values of the parameters around the expression.
  const spelled = (from, to, gap) => {
    if (to - from > 40) return '';
    spend(Math.max(0, to - from));
    return tokens.slice(from, to).map(({ value }) => value).join(gap);
  };
  const unknown = (from, to, env = new Map()) => ({ unknown: true, source: spelled(from, to, ' '), range: [from, to, env] });
  const known = (value) => (value.word === undefined || value.word.includes(UNKNOWN) ? null : value);
  const whole = (from, to) => partner.get(from) === to - 1; // one bracket holds the range
  function nameValue(from, env, depth) {
    const { value: name } = tokens[from];
    if (/^(?:__file__|__filename)$/u.test(name) && file) return { word: file };
    if (name === '__dirname' && file) return { word: dirname(file) };
    const binding = bindingOf(name, from);
    if (binding === UNSURE) return unknown(from, from + 1, env);
    const changed = changesOf(name, binding);
    const parameter = parameterOf(name, binding);
    if (parameter) return env.has(name) && !changed.length ? env.get(name) : unknown(from, from + 1, env);
    // Python sets a name where it first gives it a value; that has to be the only place, at the start of its line.
    const place = python ? changed[0] : binding;
    if (python && changed.length === 1 && behind(place, /^as$/u) && is(place - 2, ')') && MAKES_FOLDER.test(tokens[partner.get(place - 2) - 1]?.value ?? '')) return { ...unknown(from, from + 1, env), made: true };
    const sure = python ? changed.length === 1 && (place === 0 || !sameLine(place - 1, place)) : !changed.length && place >= 0 && behind(place, /^(?:const|let|var)$/u);
    if (!sure || !is(place + 1, '=')) return unknown(from, from + 1, env);
    const home = functionsAround(place)[0] ?? null;
    const read = (values) => valueOf(place + 2, endOf(place + 2), values, depth + 1);
    const value = home ? read(home === (functionsAround(from)[0] ?? null) ? env : new Map()) : once(`value ${place}`, () => read(new Map()));
    if (value.list && about(name).places.some((use) => use !== place && handsOver(use) && bindingOf(name, use) === binding)) return unknown(from, from + 1, env);
    return value.made ? { ...unknown(from, from + 1, env), made: true } : value;
  }
  function valueOf(from, to, env, depth = 0) {
    if (from >= to || depth > MAX_VALUE) return unknown(from, to, env);
    if (is(from, '(') && whole(from, to) && pieces(from + 1, to - 1).length === 1) return valueOf(from + 1, to - 1, env, depth + 1);
    for (let at = from; at < to; at = past(at)) {
      const { type, value } = tokens[at];
      if (type === 'mark' ? /^(?:\?|\|\||&&|\?\?)$/u.test(value) : python && type === 'name' && /^(?:if|or|and)$/u.test(value)) return unknown(from, to, env);
    }
    const sums = pieces(from, to, '+');
    if (sums.length > 1) {
      const parts = sums.map(([start, end]) => valueOf(start, end, env, depth + 1));
      if (parts.some(({ list }) => list)) return { list: parts.flatMap((part) => part.list ?? [{ ...part, unknown: true, word: undefined, spread: true }]) };
      return parts.some(({ word }) => word !== undefined) ? { word: parts.map(({ word }) => word ?? UNKNOWN).join(''), at: parts.flatMap(({ at = [] }) => at) } : unknown(from, to, env);
    }
    if (to === from + 1) return tokens[from].type === 'text' ? { word: tokens[from].value, at: [from] } : tokens[from].type === 'name' ? nameValue(from, env, depth) : unknown(from, to, env);
    if (is(from, '{') && to === from + 2) return { unknown: true, missing: true };
    const comprehension = tokens.slice(from + 1, to - 1).some((token, step) => token.value === 'for' && enclosing(from + 1 + step) === from);
    if ((is(from, '[') || (python && is(from, '('))) && whole(from, to) && !comprehension) return { list: itemsOf(from + 1, to - 1, env, depth) };
    const text = spelled(from, to, '');
    if (text === 'process.execPath' && !python) return { word: 'node' };
    if (text === 'sys.executable' && python) return { word: 'python3' };
    if (python && /^(?:list|tuple)$/u.test(tokens[from].value) && is(from + 1, '(') && whole(from + 1, to)) return valueOf(from + 2, to - 1, env, depth + 1);
    return pathValue(from, to, env, depth) ?? unknown(from, to, env);
  }
  // A path put together from known pieces: `join(root, 'bin/x.js')`, `Path(__file__).parent / 'x.py'`.
  function pathValue(from, to, env, depth) {
    const read = (start, end) => known(valueOf(start, end, env, depth + 1));
    const put = (word, parts = []) => ({ word, at: parts.flatMap(({ at = [] }) => at) });
    const under = (path, word) => (isAbsolute(word) ? word : join(path, word)); // an absolute part starts over in Python
    const text = spelled(from, to, '');
    if (text === 'import.meta.dirname' && file) return put(dirname(file));
    if (/^import\.meta\.(?:url|filename)$/u.test(text) && file) return put(file);
    if (/^(?:(?:os\.)?homedir\(\)|Path\.home\(\)|process\.env\.HOME|os\.environ\[HOME\])$/u.test(text)) return put(homedir());
    if (/^(?:process\.cwd|os\.getcwd|Path\.cwd)\(\)$/u.test(text) && cwd) return put(cwd);
    const last = to - 1;
    if (python) {
      const parts = pieces(from, to, '/').map(([start, end]) => read(start, end));
      if (parts.length > 1) return parts.every(Boolean) ? put(parts.reduce((path, { word }) => under(path, word), ''), parts) : null;
      const inner = named(last, 'parent') && is(last - 1, '.') ? read(from, last - 1) : null;
      if (inner) return put(dirname(inner.word), [inner]);
    }
    const start = is(last, ')') ? partner.get(last) : from;
    if (start <= from || !named(start - 1)) return null;
    const name = tokens[start - 1].value;
    if (python && start === last - 1 && is(start - 2, '.') && /^(?:resolve|absolute)$/u.test(name)) return read(from, start - 2);
    const owner = spelled(from, start - 1, '');
    if (/^(?:fs\.|tempfile\.)?$/u.test(owner) && MAKES_FOLDER.test(name) && !uses.get(name)?.some((at) => functions.some(({ nameAt }) => nameAt === at))) return { ...unknown(from, to, env), made: true };
    if (!/^(?:new|(?:os\.)?path\.|fs\.)?$/u.test(owner)) return null;
    const args = pieces(start + 1, last).map(([one, end]) => read(one, end));
    if (!args.length || !args.every(Boolean)) return null;
    const words = args.map(({ word }) => word);
    if (name === 'URL') return owner === 'new' && words[1] === file ? put(resolve(dirname(file), words[0]), args) : null;
    if (name === 'join') return put(python ? words.reduce(under, '') : join(...words), args);
    if (name === 'resolve' && !python) return words.some(isAbsolute) ? put(resolve(...words), args) : cwd ? put(resolve(cwd, ...words), args) : null;
    if (words.length > 1) return null;
    if (name === 'dirname') return put(dirname(words[0]), args);
    return /^(?:fileURLToPath|realpathSync|String|str|Path|abspath|realpath|normalize|normpath)$/u.test(name) ? args[0] : null;
  }
  function itemsOf(from, to, env, depth = 0) {
    return pieces(from, to).flatMap(([start, end]) => {
      if (!is(start, '...') && !(python && is(start, '*'))) {
        const value = valueOf(start, end, env, depth + 1);
        return [value.list ? { unknown: true, source: '' } : value];
      }
      const spread = valueOf(start + 1, end, env, depth + 1);
      return spread.list ?? [{ ...spread, word: undefined, unknown: true, spread: true }];
    });
  }
  // The arguments of a call: their ranges and values by position, and those given by name.
  const argumentsOf = (openAt, env) => {
    const byName = new Map();
    const places = pieces(openAt + 1, partner.get(openAt)).filter(([start, end]) => {
      if (python && is(start, '**')) {
        const more = end === start + 2 ? env.get(tokens[start + 1].value)?.byName : null;
        for (const [name, value] of more ?? giveUp()) byName.set(name, value);
        return false;
      }
      if (!python || !named(start) || !is(start + 1, '=')) return true;
      byName.set(tokens[start].value, valueOf(start + 2, end, env));
      return false;
    });
    const values = places.flatMap(([start, end]) => (is(start, '...') || (python && is(start, '*')) ? itemsOf(start, end, env) : [valueOf(start, end, env)]));
    return { places, byName, values };
  };
  // The parameter values of each call of a function; null when a call cannot be followed.
  const callersOf = (fn, depth) => {
    if (depth > MAX_CALLERS) return null;
    const envs = [];
    for (const at of uses.get(fn.name) ?? []) {
      if (at === fn.nameAt || (!python && bindingOf(fn.name, at) !== fn.nameAt)) continue;
      if (!is(at + 1, '(')) return null;
      for (const env of envsAt(at, depth + 1)) {
        const { byName, values } = argumentsOf(at + 1, env);
        const given = new Map();
        fn.params.forEach(({ name, rest, named: allNamed, preset }, index) => {
          if (name === null) return;
          const unsure = values.slice(0, index + 1).some(({ spread }) => spread);
          if (allNamed) given.set(name, { byName: new Map([...byName].filter(([key]) => !fn.params.some((param) => param.name === key))) });
          else if (rest) given.set(name, { list: unsure ? [{ unknown: true, spread: true }] : values.slice(index) });
          else if (unsure) given.set(name, { unknown: true, source: name });
          else given.set(name, byName.get(name) ?? values[index] ?? (preset ? valueOf(...preset, new Map()) : { unknown: true, missing: true }));
        });
        envs.push(given);
        if (envs.length > MAX_COMMANDS) return null;
      }
    }
    return envs;
  };
  // The parameter values that can hold at a place: one empty map outside every function, unknown ones when nobody seen
  // calls it.
  function envsAt(at, depth = 0) {
    const [fn] = functionsAround(at);
    if (!fn) return [new Map()];
    const envs = fn.method || fn.outside ? null : callersOf(fn, depth);
    if (envs?.length) return envs;
    return [new Map(fn.params.filter(({ name }) => name !== null).map(({ name }) => [name, { unknown: true, source: name, key: `${name}@${fn.nameAt}` }]))];
  }
  // Whether a path lies in a folder the script makes with mkdtemp: the folder, or known parts below it.
  const inMade = (from, to, env) => {
    if (valueOf(from, to, env).made) return true;
    const below = (range) => { const word = known(valueOf(...range, env))?.word; return word !== undefined && !isAbsolute(word) && !word.split('/').includes('..'); };
    const parts = python ? pieces(from, to, '/') : [];
    const joins = !python || parts.length < 2;
    const start = joins && is(to - 1, ')') ? partner.get(to - 1) : null;
    if (joins && (start === null || !named(start - 1) || !/^(?:(?:os\.)?path\.)?(?:join|Path)$/u.test(spelled(from, start, '')))) return false;
    const [first, ...rest] = joins ? pieces(start + 1, to - 1) : parts;
    return Boolean(first) && valueOf(...first, env).made === true && rest.every(below);
  };
  return { tokens, python, is, named, isDot, sameLine, partner, enclosing, pieces, uses, valueOf, argumentsOf, envsAt, folderKey, inMade };
}

// ---- which calls start a program -----------------------------------------------------------------------------------------------
function startCalls(script) {
  const { tokens, python, is, named, isDot, sameLine, partner, pieces } = script;
  const starts = new Map(); // what the starting functions are called in this script
  const modules = new Set(); // what `subprocess` is called
  const read = new Set(); // names an import brought in, already accounted for
  const firstOfLine = (at) => at === 0 || !sameLine(at - 1, at);
  const lineEnd = (at) => { let to = at + 1; while (sameLine(to, at) && to < tokens.length) to += 1; return to; };
  tokens.forEach((token, at) => {
    if (python && token.type === 'name' && /^(?:import|from)$/u.test(token.value) && firstOfLine(at)) {
      if (PY_STARTERS.test(tokens[at + 1]?.value ?? '')) giveUp();
      if (token.value === 'import') {
        for (let next = at + 1; next < lineEnd(at); next += 1) {
          if (!named(next, 'subprocess') || is(next - 1, '.')) continue;
          const alias = named(next + 1, 'as') ? next + 2 : next;
          modules.add(tokens[alias].value);
          read.add(next).add(alias);
        }
      } else if (named(at + 1, 'subprocess') && named(at + 2, 'import')) {
        read.add(at + 1);
        const list = is(at + 3, '(');
        for (const [from, to] of pieces(at + (list ? 4 : 3), list ? partner.get(at + 3) : lineEnd(at))) {
          if (to !== from + 1 || !PY_NAMES.has(tokens[from].value)) giveUp();
          read.add(from);
          if (PY_STARTS.has(tokens[from].value)) starts.set(tokens[from].value, tokens[from].value);
        }
      }
    } else if (!python && token.type === 'text' && JS_HIDING_MODULE.test(token.value)) {
      // `import { spawnSync } from 'node:child_process'` or `const { spawnSync } = require('node:child_process')`.
      const required = named(at - 2, 'require') && is(at - 1, '(') && is(at + 1, ')') && !is(at + 2, '.') && is(at - 3, '=');
      const close = named(at - 1, 'from') ? at - 2 : required ? at - 4 : -1;
      if (!/child_process$/u.test(token.value) || !is(close, '}') || is(partner.get(close) - 1, ',')) giveUp();
      for (const [from, to] of pieces(partner.get(close) + 1, close)) {
        const renamed = to === from + 3 && (named(from + 1, 'as') || is(from + 1, ':'));
        if ((to !== from + 1 && !renamed) || !JS_STARTS.has(tokens[from].value)) giveUp();
        const alias = renamed ? from + 2 : from;
        starts.set(tokens[alias].value, tokens[from].value);
        read.add(from).add(alias);
      }
    }
  });

  // Functions of the project's other files, which may start what they are handed (`run('git', ['push'])`).
  const helpers = new Set();
  const addHelpers = (from, to) => {
    for (let at = from; at < to; at += 1) if (named(at) && !/^(?:import|from|as|default|const|let|var|await|require)$/u.test(tokens[at].value) && !starts.has(tokens[at].value) && !read.has(at)) helpers.add(tokens[at].value);
  };
  tokens.forEach((token, at) => {
    if (python) {
      let line = at;
      while (named(at, 'import') && !firstOfLine(line)) line -= 1;
      if (named(at, 'import') && named(line, 'from')) addHelpers(at + 1, is(at + 1, '(') ? partner.get(at + 1) : lineEnd(at));
    } else if (token.type === 'text' && /^[./]/u.test(token.value)) {
      const end = named(at - 1, 'from') ? at - 2 : named(at - 2, 'require') && is(at - 1, '(') && is(at - 3, '=') ? at - 4 : null;
      if (end !== null) addHelpers(is(end, '}') ? partner.get(end) : end, end + 1);
    }
  });

  // A module file named by its path (`import(pathToFileURL(file))`) is read no more than a static import is.
  const byPath = (from, to) => tokens.slice(from, to).some(({ type, value }) => (type === 'text' ? /\/|\.[cm]?js$/u.test(value) && !JS_HIDING_MODULE.test(value) && !/^(?:node|data):/u.test(value) : /^(?:pathToFileURL|href)$/u.test(value)));
  const plainUse = (at, name, member) => {
    if (!python) return is(at + 1, ':') || (name === 'globalThis' && is(at + 1, '.'));
    if (name === 'importlib') return /^(?:util|metadata|resources|machinery)$/u.test(tokens[is(at + 1, '.') ? at + 2 : at + 1]?.value ?? '') || (!sameLine(at, at + 1) && named(at - 1, 'import'));
    if (/^__(?:name|file|doc|version|init|main|future|class|dict|enter|exit)__$/u.test(name)) return !(name === '__dict__' && member && named(at - 2, 'os'));
    if (member) return (name === 'compile' && named(at - 2, 're')) || (name === 'system' && named(at - 2, 'platform'));
    // `getattr(args, 'name')` with the name written out.
    const [from, to] = (is(at + 1, '(') && /^[gs]etattr$/u.test(name) && pieces(at + 2, partner.get(at + 1))[1]) || [0, 0];
    return to === from + 1 && tokens[from].type === 'text' && /^\w+$/u.test(tokens[from].value) && !PY_HIDES.test(tokens[from].value);
  };
  const calls = [];
  tokens.forEach(({ type, value: name }, at) => {
    if (type !== 'name' || read.has(at)) return;
    const member = isDot(at - 1);
    const next = tokens[at + 2]?.value;
    if (python && modules.has(name) && !member) {
      if (!is(at + 1, '.') || !PY_NAMES.has(next)) giveUp();
      read.add(at + 2);
      if (PY_STARTS.has(next)) calls.push({ at, open: at + 3, what: next });
    } else if (python && name === 'os' && is(at + 1, '.') && /^(?:system|popen)$/u.test(next)) {
      read.add(at + 2);
      calls.push({ at, open: at + 3, what: 'getoutput' });
    } else if (!member && starts.has(name) && (python || !is(at + 1, ':'))) calls.push({ at, open: at + 1, what: starts.get(name) });
    else if (!python && !is(at + 1, ':') && !starts.has(name) && (/^(?:spawn|fork|spawnSync|execSync|execFile|execFileSync)$/u.test(name) || (name === 'exec' && !member && is(at + 1, '(')))) giveUp();
    else if (!python && !member && name === 'require' && !is(at + 1, '(') && !is(at + 1, '.') && !is(at + 1, ':')) giveUp();
    else if (!member && helpers.has(name) && (is(at + 1, '(') || (is(at + 1, '.') && is(at + 3, '(')))) calls.push({ at, open: is(at + 1, '(') ? at + 1 : at + 3, what: 'helper' });
    else if (plainUse(at, name, member)) return;
    else if ((python ? PY_HIDES : JS_HIDES).test(name)) giveUp();
    else if (python) return;
    else if (name === 'constructor' && member && (is(at + 1, '(') || is(at + 1, '.')) && next !== 'name') giveUp();
    else if (name === 'process' && is(at + 1, '[')) giveUp();
    // A module named at run time.
    else if (/^(?:require|import)$/u.test(name) && is(at + 1, '(') && !(tokens[at + 2]?.type === 'text' && !next.includes(UNKNOWN) && is(at + 3, ')')) && !(name === 'import' && byPath(at + 2, partner.get(at + 1)))) giveUp();
  });
  return calls;
}

// ---- the commands ----------------------------------------------------------------------------------------------------------------
const quote = (text) => (/^[\w./:=@%+,-]+$/u.test(text) ? text : `"${text.replace(/["\\`]|\$(?!UNKNOWN)/gu, '\\$&')}"`);
const shown = (item) => (item.word === undefined ? (item.spread ? UNKNOWN : `"${UNKNOWN}"`) : quote(item.word));
const inText = (parts) => parts.map(({ word }) => word ?? UNKNOWN).join(' ');
const placesIn = (parts) => parts.flatMap(({ at = [] }) => at);
// A git repository the script makes itself (`git init` in the same folder) may be set up and committed to.
const OWN_REPO = /^(?:add|commit|config|checkout|switch|branch|tag|merge|rm|mv|reset|update-ref|worktree|stash)$/u;
const OWN_SETTING = /^(?:user\.(?:name|email)|commit\.gpgsign|init\.defaultBranch|core\.autocrlf)=/iu;
const SHELL = /^(?:ba|z|da|k)?sh$/u;
const RUNNERS = /^(?:python[\d.]*|node|nodejs|bun|deno|tsx|ts-node|perl|ruby|php|lua\w*|osascript|(?:ba|z|da|k)?sh)$/u;
const MANAGERS = /^(?:npm|pnpm|yarn|bun|g?make)$/u;
// Programs that run what their arguments say, and flags whose value is code: an unknown word there is an unknown program.
const RUNS_ARGUMENTS = /^(?:ssh|osascript|g?make|just|npx|bunx|xargs|env|nohup|time|nice|parallel|watch|expect|script|docker|find|awk|gawk|sudo|exec|command|eval)$/u;
const CODE_UNKNOWN = /\s(?:-[A-Za-z]*[ce]|--eval|--print|--exec|--command)[\s=]+"?[^"]*\$UNKNOWN/u;
const PRINTS = /(?:^|[\n;|&(]\s*)(?:\S*\/)?(?:cat|tac|nl|head|tail|less|more|bat|[efrz]?grep|rg|sed|g?awk|cut|sort|uniq|jq|yq|diff|cp|mv|install|tar|zip|gzip|base64|xxd|od|hexdump|strings|openssl|curl|wget|scp|rsync|source|\.)\s/u;
const WRITES = /write|append|copy|^cp|rename|^mv|move|link|dump|save|extract|unpack|createWriteStream|chmod/iu;
const TOOL = /^(?:git|gh|npm|pnpm|yarn|npx|cargo|twine|docker|sudo)$/u;
const HANDED_ON = /^(?:git|gh|npm|pnpm|yarn|npx|cargo|twine|docker|sudo|doas|security|printenv|env|pass|op|aws|gcloud|vault|defaults|rm|curl|wget|scp|rsync|(?:ba|z|da|k)?sh)$/u;

// Whether a program runs the text on its input, which this file does not follow.
function runsInput([first, ...args]) {
  const program = base(first);
  const plain = args.filter((word) => !word.startsWith('-'));
  if (/^(?:ed|ex|red|psql|mysql|gdb|lldb|bc|m4)$/u.test(program)) return true;
  if (program === 'sqlite3') return plain.length < 2;
  if (/^g?make$/u.test(program)) return args.some((word, at) => /^(?:-[A-Za-z]*f-|--(?:make)?file=-)$/u.test(word) || (/^(?:-[A-Za-z]*f|--(?:make)?file)$/u.test(word) && args[at + 1] === '-'));
  if (program === 'ssh') return SHELL.test(base(plain.at(-1)));
  if (/^(?:docker|podman)$/u.test(program)) return args.some((word) => /^(?:-[a-z]*i[a-z]*|--interactive)$/u.test(word));
  if (SHELL.test(program)) return !args.some((word) => /^-[A-Za-z]*c/u.test(word)) && args.some((word) => /^-[A-Za-z]*[si][A-Za-z]*$/u.test(word));
  return /^(?:python[\d.]*|node|nodejs|bun|deno)$/u.test(program) && args.some((word) => /^(?:-[A-Za-z]*i|--interactive|-)$/u.test(word));
}

function gitParts(items) {
  let at = 1;
  let folder = null;
  for (; at < items.length; at += 2) {
    if (items[at].word === '-C' && items[at + 1] && !items[at + 1].spread) folder = items[at + 1];
    else if (!(items[at].word === '-c' && OWN_SETTING.test(items[at + 1]?.word ?? ''))) break;
  }
  return { folder, verb: items[at]?.word, rest: items.slice(at) };
}

// One starting call as { list } (its words) or { text } (shell text), with the folder it runs in: null for the script's
// own. The options may turn on a shell this file cannot see; the call then counts both ways.
function readStart(script, { open, what, env }, moved) {
  const { tokens, python, is, pieces, partner, valueOf, argumentsOf } = script;
  const elsewhere = { unknown: true, source: '' };
  const { places, byName, values } = argumentsOf(open, env);
  let folder = moved ? elsewhere : null;
  if (python) {
    if (places.length > 1 || byName.has('executable') || byName.has('preexec_fn')) giveUp();
    if (byName.has('cwd') && byName.get('cwd').source !== 'None') folder = byName.get('cwd');
    const first = byName.get('args') ?? values[0] ?? giveUp();
    const asText = /^get/u.test(what) || (byName.has('shell') && byName.get('shell').source !== 'False');
    const parts = first.list ?? [first];
    return [asText ? { text: inText(parts), at: placesIn(parts), folder } : { list: parts, folder }];
  }
  const second = places[1] ? values[1] : null;
  if (places.length > (second?.list ? 2 : 1)) {
    const [from, to] = places.at(-1);
    if (!is(from, '{')) folder = valueOf(from, to, env).missing ? folder : elsewhere;
    else {
      for (const [start, end] of pieces(from + 1, partner.get(from))) {
        if (tokens[start].value === 'cwd') folder = is(start + 1, ':') ? valueOf(start + 2, end, env) : valueOf(start, end, env);
        else if (is(start, '[') || (is(start, '...') && !valueOf(start + 1, end, env).missing)) folder = elsewhere;
      }
    }
  }
  const first = values[0] ?? giveUp();
  const shell = places.slice(1).some(([from, to]) => !is(from, '[') && tokens.slice(from, to).some(({ value }) => value === 'shell'));
  if (what === 'exec' || what === 'execSync') {
    if (shell) giveUp(); // another shell than the usual one
    const parts = first.list ?? [first];
    return [{ text: inText(parts), at: placesIn(parts), folder }];
  }
  // The second argument is a list or the options; an unknown one can be either.
  const more = second?.list ?? (second && !is(places[1][0], '{') && !second.missing ? [{ unknown: true, spread: true }] : []);
  const list = [...(what === 'fork' ? [{ word: 'node' }] : []), first, ...more];
  const text = { text: inText(list), at: placesIn(list), folder };
  if (shell && what !== 'fork') return [text];
  const seen = places.slice(1).every(([from, to]) => {
    const value = valueOf(from, to, env);
    return value.list || value.missing || (is(from, '{') && pieces(from + 1, to - 1).every(([start, end]) => !is(start, '[') && (!is(start, '...') || valueOf(start + 1, end, env).missing)));
  });
  return seen || what === 'fork' ? [{ list, folder }] : [text, { list, folder }];
}

// What a helper of another file is handed, when it reads as a command: `git(['push'])`, `run('npm', ['publish'])`,
// `run('git push')`, `runGit('push')`.
function handedOn(name, values) {
  const list = values.flatMap((value) => value.list ?? [value]);
  const first = list[0]?.word ?? '';
  const inName = name.split(/_|(?=[A-Z])/u).map((part) => part.toLowerCase()).find((part) => TOOL.test(part));
  if (HANDED_ON.test(name)) return [{ list: [{ word: name }, ...list], folder: null }];
  if (inName && /^-|^[a-z][a-z-]*$/u.test(first) && !HANDED_ON.test(first)) return [{ list: [{ word: inName }, ...list], folder: null }];
  if (!HANDED_ON.test(base(first.split(' ')[0]))) return [];
  return [first.includes(' ') ? { text: first, at: list[0].at, folder: null } : { list, folder: null }];
}

// An environment variable set to something that loads code or changes which programs run (`NODE_OPTIONS`, `PATH`), also
// under a name put together at run time.
function refuseLoaders({ tokens, python, is, pieces, partner, valueOf }, loads) {
  const blind = new Map();
  const computed = (from, to) => {
    const { word } = valueOf(from, to, blind);
    if (word === undefined || word.includes(UNKNOWN) || loads(word, UNKNOWN)) giveUp();
  };
  tokens.forEach(({ type, value: name }, at) => {
    if (type === 'mark') return;
    if (/^(?:env|environ)$/iu.test(name)) {
      if (is(at + 1, '[') && is(partner.get(at + 1) + 1, '=') && tokens[at + 2].type !== 'text') computed(at + 2, partner.get(at + 1));
      if ((is(at + 1, ':') || is(at + 1, '=')) && is(at + 2, '{')) {
        for (const [from] of pieces(at + 3, partner.get(at + 2))) {
          if (!python && is(from, '[') && is(partner.get(from) + 1, ':')) computed(from + 1, partner.get(from));
          else if (python && tokens[from].type === 'name' && is(from + 1, ':')) computed(from, from + 1);
        }
      }
    }
    if (!/^\w+$/u.test(name) || !loads(name, UNKNOWN)) return;
    const text = type === 'text';
    const argument = is(at - 1, '(') || is(at - 1, ',');
    const start = is(at + 1, ':') || (is(at + 1, '=') && (is(at - 1, '.') || (python && argument))) ? at + 2
      : text && is(at + 1, ']') && is(at + 2, '=') ? at + 3
        : text && is(at - 1, '(') && is(at + 1, ',') && !/^(?:get|getenv|pop|has)$/u.test(tokens[at - 2]?.value ?? '') ? at + 2 : null;
    if (start === null) return;
    let end = start;
    while (end < tokens.length && tokens[end].line === tokens[start].line && !(tokens[end].type === 'mark' && /^[;,)}\]]$/u.test(tokens[end].value))) end = (partner.get(end) > end ? partner.get(end) : end) + 1;
    const spelled = tokens.slice(start, end).map(({ value }) => value).join('');
    const { word } = valueOf(start, end, blind);
    // Handed on as it is, emptied, or switched off.
    const kept = /^(?:process\.env\.|os\.environ\[|os\.environ\.get\()(\w+)[\])]?$/u.exec(spelled)?.[1] === name || /^(?:undefined|None)$/u.test(spelled);
    if (!kept && word !== '' && word !== '/dev/null' && (word === undefined || word.includes(UNKNOWN) || loads(name, word))) giveUp();
  });
}

// What the script itself does to a file whose name it holds, as the shell command for it. A name that is not known is most
// often a file the script made, so it is left out, except for a delete: that has to be in a folder from mkdtemp.
const JS_OWN = [[/^(?:rm|rmdir|unlink)(?:Sync)?$/u, 'rm -rf'], [/^(?:readFile(?:Sync)?|createReadStream|open(?:Sync)?)$/u, 'cat'], [/^(?:(?:write|append)File(?:Sync)?|createWriteStream)$/u, 'tee'],
  [/^rename(?:Sync)?$/u, 'mv'], [/^(?:cp|copyFile)(?:Sync)?$/u, 'cp -r']];
const PY_OWN = [[/^(?:rmtree|remove|unlink|rmdir)$/u, 'rm -rf'], [/^(?:open|read_text|read_bytes)$/u, 'cat'], [/^write_(?:text|bytes)$/u, 'tee'], [/^(?:move|rename)$/u, 'mv'], [/^(?:copy2?|copyfile|copytree)$/u, 'cp -r']];
function ownWork({ tokens, python, is, named, partner, valueOf, envsAt, pieces, inMade }) {
  return tokens.flatMap(({ type, value: name }, at) => {
    const does = type === 'name' && is(at + 1, '(') ? (python ? PY_OWN : JS_OWN).find(([names]) => names.test(name))?.[1] : null;
    if (!does || (name === 'remove' && !named(at - 2, 'os')) || (python && named(at - 1, 'def'))) return [];
    const args = pieces(at + 2, partner.get(at + 1)).filter(([from]) => !is(from + 1, '='));
    // `Path('.env').read_text()`: the file stands before the dot.
    const before = python && is(at - 1, '.') && /^(?:unlink|rmdir|(?:read|write)_\w+|open)$/u.test(name) && !/^(?:os|io)$/u.test(tokens[at - 2]?.value ?? '');
    const from = is(at - 2, ')') ? partner.get(at - 2) - 1 : at - 2;
    const files = before ? [[from, at - 1]] : args.slice(0, does === 'mv' || does === 'cp -r' ? 2 : 1);
    const writes = python && name === 'open' && tokens.slice(at + 2, partner.get(at + 1)).some(({ type: kind, value }) => kind === 'text' && /^[rbt+]*[wax][bt+]*$/u.test(value));
    return envsAt(at).flatMap((env) => {
      const words = files.map(([start, end]) => valueOf(start, end, env).word);
      if (words.length && words.every((word) => word !== undefined && !word.includes(UNKNOWN))) return [`${writes ? 'tee' : does} ${words.map(quote).join(' ')}`];
      if (does === 'rm -rf' && !files.every(([start, end]) => inMade(start, end, env))) giveUp();
      return [];
    });
  });
}

// A string that names a secret file may stand in a list that is only looked through, in a comparison, or in the path of a
// file in a folder from mkdtemp. Anywhere else the script may read the file.
const ONLY_COMPARES = /^(?:log|error|warn|info|print|includes|has|indexOf|startsWith|endsWith|startswith|endswith|equal|strictEqual|deepEqual|deepStrictEqual|Set|set|len)$/u;
function refuseSecretNames({ tokens, python, is, named, isDot, partner, enclosing, uses, envsAt, inMade }, secret) {
  const compares = (at) => {
    if (/^[=!]==?$/u.test(tokens[at - 1]?.value ?? '') || /^[=!]==?$/u.test(tokens[at + 1]?.value ?? '')) return true;
    const call = enclosing(at);
    return is(call, '(') && named(call - 1) && ONLY_COMPARES.test(tokens[call - 1].value);
  };
  tokens.forEach(({ type, value }, at) => {
    if (type !== 'text' || value.length > 4096 || !secret(value) || compares(at)) return;
    let list = enclosing(at);
    if (is(list, '(') && named(list - 1, 'join') && envsAt(at).every((env) => inMade(/^(?:os|path)$/u.test(tokens[list - 3]?.value ?? '') ? list - 3 : list - 1, partner.get(list) + 1, env))) return;
    if (!is(list, '[')) giveUp();
    if (compares(list)) return;
    const name = is(list - 1, '=') && named(list - 2) && !isDot(list - 3) ? list - 2 : giveUp();
    const looked = (use) => use === name || compares(use) || (isDot(use + 1) && /^(?:includes|indexOf|length|has|join)$/u.test(tokens[use + 2]?.value ?? '')) || (python && named(use - 1, 'in') && !tokens.some((token, place) => token.value === 'for' && token.line === tokens[use].line && place < use));
    if (!(uses.get(tokens[name].value) ?? []).every(looked)) giveUp();
  });
}

function commandsOf(script, { loads, secret, cwd }) {
  const { tokens, python, is, named, sameLine, enclosing, argumentsOf, envsAt, folderKey } = script;
  const calls = startCalls(script);
  if (calls.some(({ what }) => what !== 'helper')) refuseLoaders(script, loads);
  refuseSecretNames(script, secret);
  const moved = tokens.some(({ type, value }) => type === 'name' && /^f?chdir$/u.test(value));
  const started = [];
  for (const call of calls) {
    if (!is(call.open, '(')) giveUp();
    for (const env of envsAt(call.at)) {
      started.push(...(call.what === 'helper' ? handedOn(tokens[call.open - 1].value, argumentsOf(call.open, env).values) : readStart(script, { ...call, env }, moved)));
      if (started.length > MAX_COMMANDS * 4) giveUp();
    }
  }
  const repos = new Set();
  for (const { list, folder } of started) {
    if (!list || base(list[0].word) !== 'git') continue;
    const git = gitParts(list);
    const made = git.rest.slice(1).filter(({ word }) => !word?.startsWith('-')).at(-1) ?? git.folder ?? folder;
    if (git.verb === 'init' && !(made?.word && existsSync(join(resolve(cwd ?? '/', made.word), '.git')))) repos.add(folderKey(made));
  }
  const found = new Set();
  const runs = new Map(); // each file some call runs, with the strings that name it there
  let runsMore = false;
  for (const { list, text, at, folder } of started) {
    let where = folder;
    let command = text ?? list.map(shown).join(' ');
    if (list && base(list[0].word) === 'git') {
      const git = gitParts(list);
      where = git.folder ?? folder;
      const key = folderKey(where);
      if (git.verb === 'init' || (OWN_REPO.test(git.verb ?? '') && key && repos.has(key))) continue;
      if (git.folder) command = [list[0], ...git.rest].map(shown).join(' ');
    }
    // Unknown words in the middle may be options or nothing at all (`['cargo', *flags, 'publish']`).
    if (list?.some(({ spread }, index) => spread && index < list.length - 1)) found.add(list.filter(({ spread }) => !spread).map(shown).join(' '));
    const words = list ?? text.split(/\s+/u).filter(Boolean).map((word) => ({ word, at }));
    const program = base(words[0]?.word);
    const operands = words.slice(1).filter(({ word }) => !word?.startsWith('-'));
    if (/[\0\r]/u.test(command) || CODE_UNKNOWN.test(command) || (RUNS_ARGUMENTS.test(program) && command.includes(UNKNOWN))) giveUp();
    // A shell or an interpreter without a file runs what it is fed, and so does xargs.
    if (/^(?:xargs|parallel|crontab|at|batch)$/u.test(program) || (program === 'ssh' && operands.length < 2)) giveUp();
    const lines = list ? [words.map(({ word }) => word ?? UNKNOWN)] : text.split(/&&|\|\||[;\n]/u).map((part) => part.split('|')[0].trim().split(/\s+/u));
    if (lines.some(runsInput)) giveUp();
    const hasCode = words.some(({ word }) => /^-(?:c|e|p|-eval|-print|m|-version)$/u.test(word ?? ''));
    if (RUNNERS.test(program) && !hasCode && !operands.length) giveUp();
    // Where a recursive delete lands has to be known.
    if (where && where.word === undefined && /\brm\s(?:.*\s)?-(?:-recursive|\w*[rR])|\s-delete\b/u.test(command)) giveUp();
    if (RUNNERS.test(program) || MANAGERS.test(program) || words[0]?.word?.includes('/')) {
      const files = RUNNERS.test(program) ? operands.filter(({ word }, index) => index === 0 || /[./]/u.test(word ?? '')) : [words[0]];
      if (MANAGERS.test(program)) files.push({ word: /make$/u.test(program) ? 'akefile' : 'package.json' });
      for (const { word, at: places = [] } of files) if (word && !word.includes(UNKNOWN) && base(word)) runs.set(base(word), [...(runs.get(base(word)) ?? []), ...places]);
    } else runsMore = true;
    found.add(`${where ? `cd ${shown(where)}\n` : ''}${command}`);
    if (found.size > MAX_COMMANDS) giveUp();
  }

  // The script may not write a file and then run it: neither through the same name (`p.write_text(…)`, then `bash p`)
  // nor by naming the file anywhere else.
  const writtenByName = (at) => {
    let name = at;
    while (name > 0 && sameLine(name - 1, at)) name -= 1;
    if (/^(?:const|let|var)$/u.test(tokens[name].value)) name += 1;
    return is(name + 1, '=') && tokens.some((token, use) => token.type === 'name' && token.value === tokens[name].value && use !== name
      && ((is(use + 1, '.') && WRITES.test(tokens[use + 2]?.value ?? '')) || (enclosing(use) > 0 && /^open$|write|append|copy|^cp|rename|link/iu.test(tokens[enclosing(use) - 1].value))));
  };
  if ([...runs.values()].some((places) => places.some(writtenByName))) giveUp();
  const writes = runsMore || tokens.some(({ type, value }) => (type === 'name' ? WRITES.test(value) : python && type === 'text' && /^[rbt+]*[wax][bt+]*$/u.test(value)));
  const namesFile = (text, name) => text.split(/[\s/'"=<>;&|()]+/u).some((piece) => piece === name || (name === 'akefile' && /^(?:GNU)?makefile$/iu.test(piece)));
  if (writes && tokens.some(({ type, value }, at) => type === 'text' && [...runs].some(([name, places]) => !places.includes(at) && namesFile(value, name)))) giveUp();
  // An unknown word may be any secret file the script names.
  const secrets = tokens.some(({ type, value }) => type === 'text' && secret(value));
  if (secrets && [...found].some((command) => PRINTS.test(command) && command.includes(UNKNOWN))) giveUp();
  for (const command of ownWork(script)) found.add(command);
  return [...found];
}

/**
 * The shell commands a script starts, and what it does itself to files it names, each to be judged as if typed; or null
 * when one cannot be read. `runner` is the program that runs the script, `file` where the script stands, `cwd` where it
 * runs; `loads(name, value)` says whether an environment variable makes a program run something else, `secret(text)`
 * whether a string names a secret file.
 */
export function startedCommands(code, runner, { file = null, cwd = null, loads = () => false, secret = () => false } = {}) {
  const python = /^python[\d.]*$/u.test(runner);
  if ((!python && !/^(?:node|nodejs|bun|tsx|ts-node|deno)$/u.test(runner)) || code.length > MAX_CODE) return null;
  const key = [runner, file, cwd, code].join('\0');
  if (!answers.has(key)) {
    charactersRead += code.length;
    steps = 0;
    let found = null;
    try {
      const script = charactersRead > MAX_ALL ? null : readScript(code, python, { file, cwd });
      found = script && commandsOf(script, { loads, secret, cwd });
    } catch (error) {
      if (!(error instanceof Unread || error instanceof RangeError)) throw error;
    }
    answers.set(key, found);
  }
  return answers.get(key);
}

/**
 * The code without the environment a script hands on to a program it starts (`env: { ...process.env }`,
 * `env={**os.environ}`), so that the rule on printed environments reads only the rest; as given when it does not read.
 */
export function withoutHandedEnvironment(code, runner) {
  const python = /^python[\d.]*$/u.test(runner);
  steps = 0;
  let tokens;
  try { tokens = tokensOf(code, python); } catch { return code; }
  if (!tokens) return code;
  const spelled = (at, words) => words.every((word, step) => tokens[at + step]?.value === word && !tokens[at + step].nested);
  const cuts = [];
  const open = [];
  tokens.forEach(({ value, type }, at) => {
    const head = open.at(-1) ?? -1;
    if (type === 'mark' && /^[)\]}]$/u.test(value)) open.pop();
    const handed = head >= 0 && tokens[head].value === '{' && spelled(head - 2, python ? ['env', '='] : ['env', ':']);
    if (handed && spelled(at, python ? ['**', 'os', '.', 'environ'] : ['...', 'process', '.', 'env']) && /^[,}]$/u.test(tokens[at + 4]?.value ?? '')) cuts.push([tokens[at].start, tokens[at + 3].end]);
    if (type === 'mark' && CLOSES[value]) open.push(at);
  });
  return cuts.reverse().reduce((out, [from, to]) => out.slice(0, from) + out.slice(to), code);
}
