/** Every option the CLI takes. `value`: it takes the next word, and this names it; `one`: that word is one of these. */
export const FLAGS = Object.freeze({
  '--agent': { key: 'agent' },
  '--dry-run': { key: 'dryRun' },
  '--no-agent-file': { key: 'noAgentFile' },
  '--yes': { key: 'yes' },
  '-y': { key: 'yes' },
  '--json': { key: 'json' },
  '--offline': { key: 'offline' },
  '--status-line': { key: 'statusLine' },
  '--replace-status-line': { key: 'replaceStatusLine' },
  '--round': { key: 'round' }, // the old font flag: still parsed, the install adds the font anyway
  '--glyphs': { key: 'glyphs', value: 'auto', one: ['auto'] }, // accepted and quiet: auto is the only choice
  '--discard-modified': { key: 'discardModified' },
  '--scope': { key: 'scope', value: 'user or project', one: ['user', 'project'] },
  '--project': { key: 'project' },
  '--all': { key: 'all' },
  '--allow-shadow': { key: 'allowShadow' },
  '--allow-downgrade': { key: 'allowDowngrade' },
  '--from': { key: 'from', value: 'a path' },
  '--family': { key: 'family', value: 'a name' },
  '--older-than': { key: 'olderThan', value: 'a number of days' },
  '--root': { key: 'root', value: 'a folder' },
  '--session': { key: 'session', value: 'a conversation id' },
  '--n': { key: 'n', value: 'a number' },
  '--total': { key: 'total', value: 'a number' },
  '--auto-handoff': { key: 'autoHandoff', value: 'a percent from 1 to 99, or off', one: ['off', ...Array.from({ length: 99 }, (_, i) => String(i + 1))] },
  '--permission-mode': { key: 'permissionMode', value: 'safe, balanced or yolo', one: ['safe', 'balanced', 'yolo'] },
  '--yolo': { key: 'yolo' },
  '--help': { key: 'help' },
  '-h': { key: 'help' },
  '--version': { key: 'version' },
  '-v': { key: 'version' },
});

/** `{command, args, flags}`, with `error` when a word that starts with a dash is no option or an option's value is wrong. */
export function parse(argv) {
  const flags = {};
  const rest = [];
  let error;
  let code;
  for (let i = 0; i < argv.length; i += 1) {
    const word = argv[i];
    if (word === '--') {
      rest.push(...argv.slice(i + 1));
      break;
    }
    if (word.startsWith('--dry-run=')) {
      const value = word.slice('--dry-run='.length);
      if (['true', '1', 'yes'].includes(value)) flags.dryRun = true;
      else { error ??= `--dry-run=${value || '(empty)'} is not supported`; code = 64; }
      continue;
    }
    const spec = Object.hasOwn(FLAGS, word) ? FLAGS[word] : null;
    if (spec && !spec.value) {
      flags[spec.key] = true;
    } else if (spec) {
      const value = argv[i + 1];
      const missing = value === undefined || value.startsWith('--');
      if (missing || (spec.one && !spec.one.includes(value))) error ??= `${word} takes ${spec.value}`;
      else flags[spec.key] = value;
      if (!missing) i += 1;
    } else if (word === '--dir' && rest[0] === 'agent-file') {
      rest.push(word); // agent-file reads its own option
    } else if (word.startsWith('-') && word !== '-') {
      error ??= `Unknown option: ${word}`;
    } else {
      rest.push(word);
    }
  }
  return { command: rest[0] ?? 'help', args: rest.slice(1), flags, ...(error ? { error, ...(code ? { code } : {}) } : {}) };
}
