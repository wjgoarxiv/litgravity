import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, turn, injected, walk, ROOT, PLUGIN } from './helpers.mjs';
import { paths } from '../lib/paths.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { readStack } from '../plugin/hooks/lib/workflow-stack.mjs';
import { publicRead } from '../plugin/skills/litresearch/scripts/public-read.mjs';

// Part 1 of row 21: prune (C01), sessions (C04), invite (C05), attribution (C07), extensions prune-versions (C09),
// public-read (C11), workflow-check and workflow-stage (C12), permission modes at install (C14).

const CLI = join(ROOT, 'bin', 'litgravity.mjs');
const run = (env, cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { env: { ...env, NO_COLOR: '1' }, cwd, encoding: 'utf8' });
const hashes = (dir) => Object.fromEntries(walk(dir).filter((f) => f !== 'agy-calls.jsonl' && !lstatSync(join(dir, f)).isDirectory()).map((f) => [f, lstatSync(join(dir, f)).isSymbolicLink() ? `link:${readlinkSync(join(dir, f))}` : createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')]));

// ---- C01 prune ---------------------------------------------------------------------------------------------------

function pruneProject() {
  const { env, home } = sandbox();
  const ws = workspace();
  mkdirSync(join(ws.dir, 'src'));
  writeFileSync(join(ws.dir, 'src', 'parser.mjs'), 'export {};\n');
  const lines = ['# Project', '', '- `src/parser.mjs` holds the parser', 'The parser lives in src/parser.mjs and reads tabs.', ...Array.from({ length: 196 }, (_, i) => `Rule ${i}: keep it short.`)];
  writeFileSync(join(ws.dir, 'AGENTS.md'), `${lines.join('\n')}\n`);
  mkdirSync(join(home, '.gemini', 'config', 'rules'), { recursive: true });
  writeFileSync(join(home, '.gemini', 'config', 'rules', 'house.md'), '한국어 규칙\n');
  return { env, home, ws };
}

test('C01 prune lists each always-loaded file with a token estimate and flags list lines that restate the repo', () => {
  const { env, ws } = pruneProject();
  const r = run(env, ws.dir, 'prune');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /AGENTS\.md\s+~\d+ tokens/u);
  assert.match(r.stdout, /house\.md\s+~\d+ tokens/u);
  assert.match(r.stdout, /restates the repo: line 3/u);
  assert.doesNotMatch(r.stdout, /restates the repo: line 4/u, 'a path in running prose is not flagged');
  assert.match(r.stdout, /A\/B\/C/u);
  const json = JSON.parse(run(env, ws.dir, 'prune', '--json').stdout);
  assert.ok(json.files.some((f) => f.path.endsWith('AGENTS.md') && f.tokens > 0));
  assert.equal(json.files.find((f) => f.path.endsWith('house.md')).tokens, 5, 'one token per CJK character');
});

test('C01 must never: prune changes no file, and an unreadable memory file is listed and skipped', () => {
  const { env, home, ws } = pruneProject();
  symlinkSync(join(ws.dir, 'nowhere.md'), join(ws.dir, 'GEMINI.md'));
  const before = [hashes(ws.dir), hashes(home)];
  const r = run(env, ws.dir, 'prune');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /GEMINI\.md\s+unreadable/u);
  assert.deepEqual([hashes(ws.dir), hashes(home)], before);
});

test('C01 the whole prompt `lit prune` gets the report and an edit-nothing instruction; a sentence that mentions it does not', () => {
  const { env, ws } = pruneProject();
  const text = injected(turn(ws, env, 'lit prune', 0));
  assert.match(text, /LitGravity prune \(read-only\)/u);
  assert.match(text, /edit nothing/u);
  assert.match(text, /AGENTS\.md/u);
  assert.doesNotMatch(injected(turn(ws, env, 'please lit prune my notes', 10)), /LitGravity prune \(read-only\)/u);
});

// ---- C04 sessions ------------------------------------------------------------------------------------------------

test('C04 sessions lists live sessions of this folder newest first, with run and goal; ended ones are left out; nothing written', () => {
  const { env } = sandbox();
  const ws = workspace();
  const put = (id, state, ago, extra = {}) => {
    const base = sessionPath(ws.dir, id, env);
    mkdirSync(join(base, '..'), { recursive: true });
    writeFileSync(base, JSON.stringify({ route: 'lit-loop', activatedAt: Date.now() - ago, ...extra }));
    writeFileSync(base.replace(/\.json$/u, '.live.json'), JSON.stringify({ state, at: new Date(Date.now() - ago).toISOString() }));
  };
  put('conv-old', 'idle', 60_000, { goalPath: '.litgravity/goals/a.json' });
  put('conv-new', 'alive', 1_000, { route: 'start-work', planPath: 'plans/x.md' });
  writeFileSync(sessionPath(ws.dir, 'conv-new', env).replace(/\.json$/u, '.run.json'), JSON.stringify({ plan: 'plans/x.md' }));
  put('conv-gone', 'alive', 3 * 60 * 60_000);
  const dir = join(sessionPath(ws.dir, 'x', env), '..');
  const before = hashes(dir);
  const r = run(env, ws.dir, 'sessions');
  assert.equal(r.status, 0, r.stderr);
  const rows = r.stdout.split('\n').filter((l) => /^conv-/u.test(l));
  assert.deepEqual(rows.map((l) => l.split(/\s+/u)[0]), ['conv-new', 'conv-old']);
  assert.match(rows[0], /run plans\/x\.md/u);
  assert.match(rows[1], /goal \.litgravity\/goals\/a\.json/u);
  assert.deepEqual(hashes(dir), before);
  assert.equal(JSON.parse(run(env, ws.dir, 'sessions', '--json').stdout).sessions.length, 2);
});

// ---- C05 invite --------------------------------------------------------------------------------------------------

test('C05 invite records the first inviter only; bare invite prints the line to share', () => {
  const { env } = sandbox();
  const ws = workspace();
  const file = join(paths(env).data, 'invite.json');
  const first = run(env, ws.dir, 'invite', '@alice');
  assert.equal(first.status, 0);
  assert.match(first.stdout, /through @alice/u);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).invitedBy, 'alice');
  const bytes = readFileSync(file);
  const second = run(env, ws.dir, 'invite', '@bob');
  assert.match(second.stdout, /first invite stays/u);
  assert.deepEqual(readFileSync(file), bytes, 'must never: an existing inviter is kept byte for byte');
  assert.match(run(env, ws.dir, 'invite').stdout, /invite @<your GitHub id>/u);
  assert.match(run(env, ws.dir, 'config').stdout, /^club\s+on/mu);
});

test('C05 must never: a bad id or a linked data folder writes nothing; a quoted mention is no invite', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  assert.equal(run(env, ws.dir, 'invite', '@not a valid id!').status, 2);
  assert.equal(run(env, ws.dir, 'invite', '@-bad').status, 2);
  assert.equal(existsSync(join(paths(env).data, 'invite.json')), false);
  const real = join(home, 'elsewhere');
  mkdirSync(real);
  mkdirSync(join(home, '.local', 'share'), { recursive: true });
  symlinkSync(real, paths(env).data);
  const linked = run(env, ws.dir, 'invite', '@alice');
  assert.equal(linked.status, 1);
  assert.equal(existsSync(join(real, 'invite.json')), false);
  const { env: env2 } = sandbox();
  const quoted = injected(turn(ws, env2, 'my friend said "lit invite @carol"', 0));
  assert.doesNotMatch(quoted, /invited/iu);
  assert.equal(existsSync(join(paths(env2).data, 'invite.json')), false);
  const typed = injected(turn(workspace(), env2, 'lit invite @carol', 0));
  assert.match(typed, /through @carol/u);
});

// ---- C07 attribution ---------------------------------------------------------------------------------------------

test('C07 attribution is listed as unprobed and cannot be set; lit-commit keeps its no-trailer rule', () => {
  const { env } = sandbox();
  const ws = workspace();
  assert.match(run(env, ws.dir, 'config', 'attribution').stdout, /cannot be set here/u);
  assert.equal(run(env, ws.dir, 'config', 'attribution', 'off').status, 64);
  assert.match(readFileSync(join(PLUGIN, 'skills', 'lit-commit', 'SKILL.md'), 'utf8'), /Co-Authored-By|attribution/u);
});

// ---- C09 prune-versions ------------------------------------------------------------------------------------------

test('C09 extensions prune-versions says why there is nothing to prune and removes nothing, even with --yes', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const before = hashes(home);
  for (const extra of [[], ['--yes']]) {
    const r = run(env, ws.dir, 'extensions', 'prune-versions', ...extra);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /one installed copy/u);
    assert.match(r.stdout, /nothing to prune/u);
  }
  assert.deepEqual(hashes(home), before);
  assert.match(run(env, ws.dir, 'extensions', 'help').stdout, /prune-versions/u);
});

// ---- C11 public-read ---------------------------------------------------------------------------------------------

const PUBLIC = '93.184.216.34';
const lookup = async () => [{ address: PUBLIC, family: 4 }];
function fake(answers, seen = []) {
  let n = 0;
  return (href, options, onResponse) => {
    const req = new EventEmitter();
    req.end = () => {
      seen.push({ href, headers: options.headers });
      const a = answers[Math.min(n, answers.length - 1)];
      n += 1;
      const res = Readable.from([Buffer.from(a.body ?? '')]);
      res.statusCode = a.status;
      res.headers = { 'content-type': 'text/html', ...(a.headers ?? {}) };
      onResponse(res);
    };
    return req;
  };
}
const read = (answers, seen) => publicRead('https://example.org/page', { request: fake(answers, seen), lookup });

test('C11 public-read passes a plain public page with its title and text, and sends no cookie or credential', async () => {
  const seen = [];
  const r = await read([{ status: 200, body: '<html><title>Hello</title><body><p>Plain public text about tabs.</p></body></html>' }], seen);
  assert.equal(r.verdict.status, 'strong');
  assert.match(r.lines.join('\n'), /^PUBLIC_READ_PASS: https:\/\/example\.org\/page\n# Hello\n.*Plain public text/mu);
  assert.equal(r.code, 0);
  for (const s of seen) assert.deepEqual(Object.keys(s.headers).map((h) => h.toLowerCase()).filter((h) => ['cookie', 'authorization'].includes(h)), []);
});

test('C11 must never: a login wall, a 404, a rate limit or a challenge page is a stop, with no page text', async () => {
  const cases = [
    [{ status: 401, body: 'secret' }, 'auth-required'],
    [{ status: 200, body: '<form><input type="password" name="p"></form><p>Sign in to continue</p>' }, 'auth-required'],
    [{ status: 404, body: 'gone' }, 'not-found'],
    [{ status: 429, body: 'slow' }, 'rate-limited'],
    [{ status: 200, body: '<title>Just a moment...</title><div id="challenge-form">checking your browser</div>' }, 'blocked'],
    [{ status: 200, body: '' }, 'fetch-error'],
  ];
  for (const [answer, status] of cases) {
    const r = await read([answer]);
    assert.equal(r.verdict.status, status, JSON.stringify(answer));
    assert.equal(r.code, 2);
    assert.match(r.lines[0], new RegExp(`^PUBLIC_READ_STOP: ${status} `, 'u'));
    assert.ok(!r.lines.join('\n').includes('Sign in to continue') && !r.lines.join('\n').includes('secret'));
  }
});

test('C11 the CLI refuses empty input with exit 64 and names public-read in help and the litresearch skill', () => {
  const { env } = sandbox();
  const r = run(env, ROOT, 'public-read');
  assert.equal(r.status, 64);
  assert.match(r.stdout, /requires an https URL/u);
  assert.match(run(env, ROOT, 'help').stdout, /public-read/u);
  assert.match(readFileSync(join(PLUGIN, 'skills', 'litresearch', 'SKILL.md'), 'utf8'), /public-read\.mjs/u);
});

// ---- C12 workflow-check, workflow-stage ---------------------------------------------------------------------------

test('C12 workflow-check reports each gate and changes nothing', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const before = hashes(home);
  const old = run({ ...env, FAKE_AGY_VERSION: '1.4.3' }, ws.dir, 'workflow-check');
  assert.equal(old.status, 1);
  assert.match(old.stdout, /^WORKFLOW_CHECK_FAIL/mu);
  assert.match(old.stdout, /run_workflow=fail/u);
  assert.match(old.stdout, /missing=.*run_workflow/u);
  const fresh = run({ ...env, FAKE_AGY_VERSION: '1.5.20' }, ws.dir, 'workflow-check', '--json');
  const report = JSON.parse(fresh.stdout);
  assert.equal(report.gates.find((g) => g.name === 'run_workflow').pass, true);
  assert.equal(report.gates.find((g) => g.name === 'plugin').pass, false, 'not installed in this sandbox');
  assert.deepEqual(hashes(home), before);
});

test('C12 workflow-stage moves this session\'s map stage; an unknown stage lists the valid ones; no path or prompt is stored', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit fix the parser', 0);
  const ok = run(env, ws.dir, 'workflow-stage', 'loop', 'RED', '--session', 'conv-test-0001', '--n', '2', '--total', '5');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const top = readStack(ws.dir, 'conv-test-0001', env).frames.at(-1);
  assert.deepEqual([top.stage, top.n, top.total], ['RED', 2, 5]);
  const bad = run(env, ws.dir, 'workflow-stage', 'loop', 'NOPE', '--session', 'conv-test-0001');
  assert.equal(bad.status, 64);
  assert.match(bad.stdout, /PIN, RED, GREEN, VERIFY, REVIEW, RECORD/u);
  const raw = readFileSync(join(sessionPath(ws.dir, 'conv-test-0001', env), '..', 'conv-test-0001.stack.json'), 'utf8');
  assert.doesNotMatch(raw, /fix the parser|\/Users\/|\/tmp\//u);
});

// ---- C14 permission modes ----------------------------------------------------------------------------------------

test('C14 install --permission-mode stores the mode, prints what it means and writes no agy setting; a re-install keeps it', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const settings = join(home, '.gemini', 'antigravity-cli', 'settings.json');
  mkdirSync(join(settings, '..'), { recursive: true });
  writeFileSync(settings, '{"permissions":{"allow":["mine"]}}\n');
  const bytes = readFileSync(settings);
  const plain = run(env, ws.dir, 'install', '--yes');
  assert.equal(plain.status, 0, plain.stdout);
  assert.match(plain.stdout, /permission mode: safe/u);
  const balanced = run(env, ws.dir, 'install', '--yes', '--permission-mode', 'balanced');
  assert.match(balanced.stdout, /permission mode: balanced/u);
  assert.equal(JSON.parse(readFileSync(paths(env).litgravityConfig, 'utf8')).permissionMode, 'balanced');
  assert.match(run(env, ws.dir, 'install', '--yes').stdout, /permission mode: balanced/u, 'a re-install keeps the pick');
  assert.equal(run(env, ws.dir, 'install', '--yes', '--permission-mode', 'turbo').status, 2);
  assert.match(run(env, ws.dir, 'install', '--yes', '--yolo').stdout, /dangerously-skip-permissions/u);
  assert.deepEqual(readFileSync(settings), bytes, 'must never: agy permission settings untouched');
  assert.match(run({ ...env, LITGRAVITY_SKIP_HOST_TOOLS: '1' }, ws.dir, 'doctor').stdout, /permission mode.*yolo/u);
  const fresh = sandbox();
  run(fresh.env, ws.dir, 'install', '--yes');
  const freshCfg = paths(fresh.env).litgravityConfig;
  assert.ok(!existsSync(freshCfg) || JSON.parse(readFileSync(freshCfg, 'utf8')).permissionMode === undefined, '--yes alone picks nothing');
  void utimesSync;
});
