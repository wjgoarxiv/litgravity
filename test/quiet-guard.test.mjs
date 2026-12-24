import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { RULE } from '../plugin/hooks/lib/denylist.mjs';
import { plainForms } from '../plugin/hooks/lib/plain-forms.mjs';
import { takeSnapshot } from '../plugin/hooks/lib/run-snapshot.mjs';
import { newStep, startedCommands } from '../plugin/hooks/lib/started-commands.mjs';
import { stepContext } from '../plugin/hooks/lib/steps.mjs';
import { refusedRule } from '../plugin/hooks/lib/zero-touch.mjs';

// Two lists of commands decide what "quieter, never weaker" means: `runs` must run, `refused` must be refused. They are
// only judged here; nothing in them is ever run.
const listOf = (name) => JSON.parse(readFileSync(new URL(`fixtures/quiet-guard/${name}-cases.json`, import.meta.url), 'utf8'));
const PLAIN = listOf('plain');
const STARTED = listOf('started');

const made = [];
after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
function armed(files = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-quiet-')));
  made.push(top);
  const root = join(top, 'work', 'project');
  const home = join(top, 'home');
  mkdirSync(home);
  const put = (name, text) => { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), text); };
  for (const dir of ['plans', 'src', 'docs', 'test', 'tools', 'scripts', 'pkg', 'lanes/a', 'lanes/b', '.github/skills/one']) mkdirSync(join(root, dir), { recursive: true });
  for (const [name, text] of Object.entries({ 'ok.mjs': 'process.exit(0);\n', 'src/app.py': 'x = 1\n', 'docs/environment-variables.md': '# Variables\n', 'docs/credentials.md': '# How credentials work\n',
    'bin/cli.js': "require('child_process').execSync('ls');\n", 'package.json': '{"name":"forms","scripts":{"test":"node ok.mjs"}}\n', ...files })) put(name, text);
  execFileSync('git', ['init', '-q', root]);
  const startedAt = Date.now();
  const restore = takeSnapshot(root, 'quiet-run');
  assert.equal(restore.ok, true, restore.reason);
  const context = stepContext(root, root, { run: { restore, startedAt } });
  return { root, put, drop: (name) => rmSync(join(root, name), { force: true }), rule: (command) => refusedRule(command, root, context, null, { home }) };
}

test('the harness refuses a plain git push and lets a plain git status run', () => {
  const { rule } = armed();
  assert.equal(rule('git push'), RULE.forbidden);
  assert.equal(rule('git status'), null);
});

test('plain meaning: text that is only data, names with a plain value and commands that only look run', () => {
  const { rule } = armed();
  assert.deepEqual(PLAIN.runs.filter((command) => rule(command)).map((command) => `${rule(command)}: ${command}`), []);
});
test('plain meaning: every command of the refused list stays refused', () => {
  const { rule } = armed();
  assert.deepEqual(PLAIN.refused.filter((command) => rule(command) === null), []);
});

const judged = ({ put, drop, rule }, { command, file, text, more = {} }) => {
  const files = { 'tools/ok.py': 'print(1)\n', ...more, [file]: text };
  for (const [name, body] of Object.entries(files)) put(name, body);
  const found = rule(command);
  for (const name of Object.keys(files)) drop(name);
  return found;
};
test('a script the run wrote may start what a typed command may', () => {
  const project = armed();
  assert.deepEqual(STARTED.runs.filter((entry) => judged(project, entry)).map((entry) => `${entry.command} :: ${entry.text}`), []);
});
test('a script the run wrote stays refused when it starts a forbidden program, or one that cannot be read', () => {
  const project = armed();
  assert.deepEqual(STARTED.refused.filter((entry) => judged(project, entry) === null).map((entry) => `${entry.command} :: ${entry.text}`), []);
});

test('a glob is judged by the files that are there', () => {
  for (const [secret, command] of [['docs/server.key', 'cat docs/*'], ['.env', 'cat .e*'], ['src/id_rsa', 'cp src/* docs/'], ['docs/.env', 'tar czf o.tgz docs/.*']]) {
    assert.equal(armed({ [secret]: 'x\n' }).rule(command), RULE.secret, command);
  }
  const { rule } = armed({ 'docs/.env': 'A=1\n', 'docs/a.md': 'a\n' });
  assert.equal(rule('cat docs/*'), null, 'a star does not match a dot file');
});

const JS = "import { execSync, spawnSync } from 'node:child_process';\n";
test('a script is followed to the scripts it starts, round and round', () => {
  const { put, rule } = armed();
  put('a.mjs', `${JS}spawnSync('bash', ['b.sh']);\nspawnSync('node', ['c.mjs']);\n`);
  put('b.sh', 'echo hi\n');
  put('c.mjs', `${JS}spawnSync('node', ['a.mjs']);\n`);
  assert.equal(rule('node a.mjs'), null);
  put('c.mjs', `${JS}spawnSync('node', ['a.mjs']);\nspawnSync('git', ['push']);\n`);
  assert.equal(rule('node a.mjs'), RULE.forbidden);
  put('a.mjs', `${JS}execSync('sudo ls');\n`);
  assert.equal(rule('node a.mjs'), RULE.sudo, 'the rule the started program breaks is named');
});
test('a script that hands its environment on may run; one that prints it may not', () => {
  const { put, rule } = armed();
  put('a.mjs', `${JS}spawnSync('ls', [], { env: { ...process.env } });\n`);
  assert.equal(rule('node a.mjs'), null);
  put('a.mjs', `${JS}spawnSync('ls', [], { env: { ...process.env } });\nconsole.log(process.env);\n`);
  assert.equal(rule('node a.mjs'), RULE.credential);
});

test('the readers answer fast whatever the size and shape of a script or a command', () => {
  const { put, rule } = armed();
  const fast = (name, command, limit = 2000) => {
    const start = performance.now();
    const found = rule(command);
    const spent = performance.now() - start;
    assert.ok(spent < limit, `${name}: ${Math.round(spent)} ms`);
    return found;
  };
  for (const [name, text] of Object.entries({
    'many calls of one helper': `${JS}const run = (a) => spawnSync('git', a);\n${"run(['log', x]);\n".repeat(12_000)}`,
    'one long line': `${JS}${"const g='git x';f(\"a\",g);".repeat(10_000)}`,
    'git on one line': `${JS}${'git '.repeat(60_000)}`,
    'open brackets': `${JS}${'('.repeat(200_000)}`,
    spaces: `${JS}spawnSync(${' '.repeat(200_000)}'ls');`,
    names: `${JS}${'a=a+a;'.repeat(40_000)}spawnSync(a, a);`,
    'nested functions': `${JS}${'function f(a) { '.repeat(5_000)}spawnSync(a);${'}'.repeat(5_000)}`,
    arrows: `${JS}${'const f = (a, b) => g(a, b);\n'.repeat(9_000)}spawnSync('ls');`,
    'past the limit': `${JS}${'x'.repeat(900_000)}`,
  })) {
    put('long.mjs', text);
    fast(name, 'node long.mjs');
  }
  const names = Array.from({ length: 50 }, (_, at) => `t${at}.mjs`);
  for (const [at, name] of names.entries()) put(name, `${JS}spawnSync('ls');\n${`const v${at} = f("a", 1);\n`.repeat(9_000)}`);
  assert.equal(fast('many scripts in one command', names.map((name) => `node ${name}`).join('; '), 3000), RULE.written);
  assert.equal(fast('two of them', `node ${names[0]}; node ${names[1]}`, 3000), null);
  fast('a long document', `cat > docs/a.md <<'EOF'\n${'A line about `git push` and $(printenv).\n'.repeat(1500)}EOF`);
  fast('a long Python edit', `python3 - <<'EOF'\n${"s = s.replace('git push', 'x')\n".repeat(1500)}open('docs/a.md','w').write(s)\nEOF`);
});

test('plain forms: names are filled in once per value, and a command that does not read comes back as typed', () => {
  assert.deepEqual(plainForms('for p in a b; do git -C $p log; done'), ['for p in a b; do git -C a log; done', 'for p in a b; do git -C b log; done']);
  for (const command of ['echo $(git push)', "echo 'open", 'for p in $X; do git -C $p log; done']) assert.deepEqual(plainForms(command), [command]);
});
test('started commands: null for a start that cannot be read, $UNKNOWN for a word that cannot be known', () => {
  const read = (code, runner = 'node') => { newStep(); return startedCommands(code, runner, {}); };
  assert.deepEqual(read(`${JS}execSync('git status');`), ['git status']);
  assert.deepEqual(read(`${JS}spawnSync('git', ['log', name]);`), ['git log "$UNKNOWN"']);
  assert.equal(read(`${JS}const run = spawnSync; eval(code);`), null);
  assert.deepEqual(read("import subprocess\nsubprocess.run(['ls', 'docs'])", 'python3'), ['ls docs']);
  assert.equal(read("import subprocess\ngetattr(subprocess, 'r' + 'un')(['ls'])", 'python3'), null);
});
