import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sandbox, collect } from './helpers.mjs';
import { install } from '../lib/install.mjs';
import { doctor } from '../lib/doctor.mjs';
import { paths } from '../lib/paths.mjs';
import { OWNER_FILE, packageVersion } from '../lib/bundle.mjs';

const cwdOf = () => mkdtempSync(join(tmpdir(), 'litgravity-proj-'));
async function installAt(env, scope, cwd) {
  const out = collect();
  const code = await install({ env, flags: { yes: true, scope }, cwd, print: out.print });
  assert.equal(code, 0, out.text());
}
async function check(env, cwd, flags = {}) {
  const out = collect();
  const code = await doctor({ env: { ...env, LITGRAVITY_SKIP_HOST_TOOLS: '1' }, flags, cwd, print: out.print });
  return { code, text: out.text(), json: flags.json ? JSON.parse(out.text()) : null };
}

test('doctor PASS after a user-scope install: agy version, validate result, skills, agents, hooks, hook smoke', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const r = await check(env, cwd);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /PASS agy — agy 1\.4\.3/);
  assert.match(r.text, /PASS plugin user — LitGravity 1\.1\.12 installed/);
  assert.match(r.text, /PASS validate user — agy plugin validate: 0 errors, 0 warnings/);
  assert.match(r.text, /PASS hooks — SessionStart, PreInvocation, PostInvocation, Stop, PreToolUse, PostToolUse/);
  assert.match(r.text, /PASS hook smoke/);
  assert.match(r.text, /PASS skills — \d+ shipped/);
  assert.match(r.text, /LitGravity: ready/);
});

test('B-STALL doctor names what agy cannot do for the auto handoff, and the off switch', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const on = await check(env, cwd);
  assert.match(on.text, /INFO auto handoff — on: Stop saves \.litgravity\/handoff\/auto\.md at every turn end/);
  assert.match(on.text, /agy has no compaction event and lets no plugin compact a conversation or type a prompt/);
  assert.match(on.text, /an open start-work run or goal goes on through the Stop hold in the same conversation/);
  const off = await check({ ...env, LITGRAVITY_AUTO_HANDOFF: '0' }, cwd);
  assert.match(off.text, /INFO auto handoff — off \(LITGRAVITY_AUTO_HANDOFF=0\)/);
});

test('doctor --json carries the same rows for agents', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'project', cwd);
  const r = await check(env, cwd, { json: true });
  assert.equal(r.code, 0);
  assert.ok(Array.isArray(r.json.checks));
  assert.ok(r.json.checks.every((c) => ['PASS', 'WARN', 'FAIL', 'INFO'].includes(c.status) && c.name && c.detail !== undefined));
  assert.equal(r.json.summary.fail, 0);
  assert.equal(r.json.skills.length, r.json.checks.find((c) => c.name === 'skills').detail.match(/\d+/)[0] * 1);
});

test('doctor fails and says how to install when nothing is installed', async () => {
  const { env } = sandbox();
  const r = await check(env, cwdOf());
  assert.equal(r.code, 1);
  assert.match(r.text, /FAIL install — LitGravity is not installed/);
  assert.match(r.text, /npx @litfamily\/litgravity@latest install/);
});

test('doctor fails when agy is missing and when the host validator reports an error', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const noAgy = await check({ ...env, LITGRAVITY_AGY_BIN: join(cwd, 'gone') }, cwd);
  assert.equal(noAgy.code, 1);
  assert.match(noAgy.text, /FAIL agy — not found on PATH/);
  const bad = await check({ ...env, FAKE_AGY_FINDINGS: JSON.stringify([{ severity: 'error', file: 'hooks.json', message: 'nested group' }]) }, cwd);
  assert.equal(bad.code, 1);
  assert.match(bad.text, /FAIL validate user — .*nested group/);
});

test('doctor warns on an old agy, an edited copy, a duplicate at both scopes and a disabled plugin', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  await installAt(env, 'project', cwd);
  const old = await check({ ...env, FAKE_AGY_VERSION: '1.3.4' }, cwd);
  assert.match(old.text, /WARN agy — agy 1\.3\.4/);
  assert.match(old.text, /WARN duplicate — .*one plugin per name/);
  writeFileSync(join(cwd, '.agents', 'plugins', 'litgravity', 'rules', 'AGENTS.md'), '# edited\n');
  const edited = await check(env, cwd);
  assert.match(edited.text, /WARN plugin project — .*edited/);
  const disabled = await check({ ...env, FAKE_AGY_PLUGINS: JSON.stringify([{ name: 'litgravity', enabled: false }]) }, cwd);
  assert.equal(disabled.code, 1);
  assert.match(disabled.text, /FAIL enabled — litgravity is disabled/);
});

test('doctor fails when an installed copy lost a skill or a hook script', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const dest = join(env.HOME, '.gemini', 'config', 'plugins', 'litgravity');
  rmSync(join(dest, 'hooks', 'stop.mjs'));
  const r = await check(env, cwd);
  assert.equal(r.code, 1);
  assert.match(r.text, /FAIL hook smoke — .*stop/);
  rmSync(join(dest, 'skills', 'lit-plan'), { recursive: true, force: true });
  const r2 = await check(env, cwd);
  assert.match(r2.text, /FAIL skills — .*lit-plan/);
});

test('doctor names the moved skills and their install line, and lists no engine', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const r = await check(env, cwd);
  assert.match(r.text, /INFO moved skills — 10 are pointer stubs here/);
  assert.ok(r.text.includes('fix: npx @litfamily/litgravity extensions install <id>'), r.text);
  assert.ok(r.text.includes('\n          find .agents/skills _agents/skills ~/.gemini/config/skills ~/.gemini/skills'), r.text);
  assert.match(r.text, /PASS extensions — 0 of 10 installed with a receipt/);
  assert.ok(r.text.includes('\n          mkdir -p ~/.gemini/config/skills && [ ! -e ~/.gemini/config/skills/<id> ] && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" ~/.gemini/config/skills/<id>\n'), 'the four lines, indented under fix');
  assert.doesNotMatch(r.text, /engine |runtime install/);
});

test('doctor runs the hook smoke with the environment it was given, never the caller\'s own HOME', async () => {
  const { env, home } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const trace = join(home, 'hook-trace.jsonl');
  const r = await check({ ...env, LITGRAVITY_HOOK_TRACE: trace }, cwd);
  assert.match(r.text, /PASS hook smoke/);
  assert.ok(existsSync(trace) && readFileSync(trace, 'utf8').trim().split('\n').length >= 6, 'every smoked hook saw the sandbox env');
});

test('D-ALL1 every doctor fix runs the latest release, and the stale agent file row says the file is older than the latest release', async () => {
  const { env } = sandbox();
  const none = await check(env, cwdOf());
  assert.match(none.text, /npx @litfamily\/litgravity@latest install/);
  assert.doesNotMatch(none.text, /npx @litfamily\/litgravity (install|update|doctor)/, 'no unpinned form');
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const rule = paths(env, cwd).geminiRulesFile;
  writeFileSync(rule, readFileSync(rule, 'utf8').replace(/rule v=[\d.]+/, 'rule v=0.0.1'));
  const stale = await check(env, cwd);
  assert.match(stale.text, /WARN agent file.*stale v=0\.0\.1; the installed agent file is older than the latest release/);
  assert.match(stale.text, /npx @litfamily\/litgravity@latest install --yes/);
  assert.doesNotMatch(stale.text, /this package is/);
  assert.doesNotMatch(stale.text, /npx @litfamily\/litgravity (install|update|doctor)/, 'no unpinned form');
});

test('D-ALL1 no install or update line in the installer, the doctor, the READMEs or the references is the unpinned form', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  for (const f of ['lib/doctor.mjs', 'lib/install.mjs', 'README.md', 'README_ko-KR.md', 'docs/reference.md', 'docs/reference_ko-KR.md']) {
    const text = readFileSync(join(root, f), 'utf8');
    assert.doesNotMatch(text, /npx (--yes )?@litfamily\/litgravity (install|update|doctor)\b/, f);
  }
});

test('B12 the version mismatch row says which side is older and what to type', async () => {
  const { env } = sandbox();
  const cwd = cwdOf();
  await installAt(env, 'user', cwd);
  const owner = join(paths(env, cwd).userPlugin, OWNER_FILE);
  const v = packageVersion().replace(/\./g, '\\.');
  const setVersion = (version) => writeFileSync(owner, JSON.stringify({ ...JSON.parse(readFileSync(owner, 'utf8')), version }));
  setVersion('0.0.1');
  const old = await check(env, cwd);
  assert.match(old.text, new RegExp(`WARN plugin user.*the installed plugin \\(0\\.0\\.1\\) is older than this package \\(${v}\\)`));
  assert.match(old.text, /npx @litfamily\/litgravity@latest install/);
  setVersion('99.0.0');
  const ahead = await check(env, cwd);
  assert.match(ahead.text, new RegExp(`WARN plugin user.*this package \\(${v}\\) is older than the installed plugin \\(99\\.0\\.0\\)`));
  assert.match(ahead.text, /npx @litfamily\/litgravity@latest doctor/);
});
