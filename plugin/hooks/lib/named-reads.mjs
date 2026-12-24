import { existsSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, relative, resolve } from 'node:path';
import { lex, protectedReason } from './steps.mjs';

// A run in ask mode sets a read outside the workspace aside. A file the user names by its full path in a prompt they
// typed is one the run may read, for as long as the run lasts (`run.namedReads`, the newest first): that file, never a
// folder or a secret.
const MAX_NAMED_READS = 8;
const NAMED_PATH = /(?<![^\s("'`=:,])(?:(["'`])((?:~\/|\/)[^"'`\n]+)\1|((?:~\/|\/)(?:\\.|[^\s\\"'`<>|])+))/gu;
const NOT_TO_READ = /\b(?:do|can|ca|may|must|should|need|wo)\s?n(?:o|['’])?t\b|\b(?:never|without|except|ignor\w*|avoid\w*|skip\w*|exclud\w*|omit\w*)\b|\b(?:all|every\w*|any\w*) but\b|지\s*(?:마|말)|(?:보|읽|열|건드리|쓰|하)지\s*않|안\s?(?:봐|보|읽|열)|말고|금지|빼고|제외|무시/iu;
// Names that say a file may hold a secret. Wider than the protected paths, which also stop commands: this only means the
// run asks before it reads one. So does everything under a hidden name of the home folder.
const MAY_BE_SECRET = /token|secret|passw|credential|cookie|history|wallet|vault|private|service[-_]?account|^id_|(?:^|[-_.])auth(?:[-_.]|$)|\.(?:env|pem|key|p12|pfx|jks|keystore|gpg|asc|kdbx?|ovpn|sqlite3?|db)$|^\.env/iu;
const PARTICLE = /[)\]}>.,;:!?"'`]*(?:을|를|은|는|이|가|의|와|과|도|만|로|으로|에|에서|에는|에도|부터|까지|랑|이랑|하고|이나|나|처럼|보고|읽고)[.,!?]*$/u;

const homesOf = () => [homedir()].flatMap((home) => { try { return [home, realpathSync.native(home)]; } catch { return [home]; } });
const secretFile = (path, ctx) => MAY_BE_SECRET.test(basename(path)) || protectedReason(path, ctx) !== null
  || homesOf().some((home) => relative(home, path).startsWith('.') && !relative(home, path).startsWith('..'));

function namedFile(written, ctx) {
  const typed = written.replace(/^~(?=\/)/u, homedir());
  // As written first, then without a line number, a closing mark or a Korean particle behind it.
  const plain = typed.replace(/[)\]}>.,;:!?]+$/u, '');
  for (const path of [typed, plain, plain.replace(/(?::\d+){1,2}$/u, ''), plain.replace(PARTICLE, '')]) {
    if (path.length < 2 || !existsSync(path)) continue;
    const target = realpathSync(path);
    return statSync(target).isFile() && ![resolve(path), target].some((file) => secretFile(file, ctx)) ? target : null;
  }
  return null;
}

/** The files a typed prompt opens for the run: none when the prompt forbids or leaves out something, or closes a paste early. */
export function namedFiles(prompt, ctx) {
  // A paste is not the user's own words, also one that is never closed. A closing mark left over means one closed early.
  const typed = String(prompt ?? '').replace(/<pasted_content\b[^>]*>[\s\S]*?(?:<\/pasted_content\b[^>]*>|$)/gu, ' ');
  if (/<\/?(?:pasted_content|USER_REQUEST|ADDITIONAL_METADATA|system-reminder|EPHEMERAL_MESSAGE)\b/iu.test(typed)) return [];
  // Which file a forbidding word means is not for a pattern to say, so it opens nothing, also when the word is part
  // of a path or stands right behind one.
  if (NOT_TO_READ.test(typed)) return [];
  return [...new Set([...typed.matchAll(NAMED_PATH)].slice(0, 64).map(([, , quoted, bare]) => namedFile(quoted ?? bare.replace(/\\(.)/gu, '$1'), ctx)).filter(Boolean))];
}
export const keepNamed = (run, files) => { run.namedReads = [...new Set([...files, ...(run.namedReads ?? [])])].slice(0, MAX_NAMED_READS); };

const FLAGS = { cat: /^-n$/u, nl: /^$/u, wc: /^-[clmw]+$/u, head: /^-(?:[nc]?\d+)$/u, tail: /^-(?:[nc]?\d+)$/u };
/** Whether the command only prints files the user named: one `cat`, `head`, `tail`, `wc`, `nl` or `sed -n <lines>p`. */
export function readsNamedFiles(command, cwd, run) {
  if (!run.namedReads?.length) return false;
  const { parts, flags } = lex(command);
  if (parts.length !== 1 || parts[0].redirects.length || [...flags].some((flag) => flag !== 'tilde')) return false;
  const [program, ...args] = parts[0].words;
  let files = args;
  if (program === 'sed') {
    if (args[0] !== '-n' || !/^\d+(?:,\d+)?p$/u.test(args[1] ?? '')) return false;
    files = args.slice(2);
  } else if (Object.hasOwn(FLAGS, program)) {
    // `head -n 5 file`: the number behind the flag is no file.
    const counts = (word) => /^(?:head|tail)$/u.test(program) && /^-[nc]$/u.test(word ?? '');
    files = args.filter((word, at) => !FLAGS[program].test(word) && !counts(word) && !(counts(args[at - 1]) && /^\d+$/u.test(word)));
  } else return false;
  return files.length > 0 && files.every((word) => {
    if (word.startsWith('-')) return false;
    try { return run.namedReads.includes(realpathSync(resolve(cwd, word.replace(/^~(?=\/)/u, homedir())))); } catch { return false; }
  });
}
