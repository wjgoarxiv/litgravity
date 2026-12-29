import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, runHook, basePayload, turn, PLUGIN } from './helpers.mjs';
import { shellReadOnly } from '../plugin/hooks/lib/policy.mjs';
import { addedNegationCluster, addedHedgeCluster } from '../plugin/hooks/lib/prose.mjs';
import { redact } from '../plugin/hooks/lib/redact.mjs';

function planning() {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit plan a tiny todo app', 0);
  return { env, ws };
}

const pre = (ws, env, name, args) => runHook('pre-tool-use', basePayload(ws, { toolCall: { name, args }, stepIdx: 4 }), env);
const denied = (r) => r.json?.decision === 'deny';
const PASS = { decision: 'allow' };

test('PreToolUse never answers with an empty object (agy reads that as a denial); with no route it passes the call through explicitly', () => {
  const { env } = sandbox();
  const ws = workspace();
  const r = pre(ws, env, 'run_command', { CommandLine: 'rm -rf build' });
  assert.deepEqual(r.json, PASS);
});

test('lit-plan: writes inside plans/ and .litgravity/ pass; everything else is denied with a reason', () => {
  const { env, ws } = planning();
  for (const tool of ['write_to_file', 'replace_file_content', 'multi_replace_file_content']) {
    assert.deepEqual(pre(ws, env, tool, { TargetFile: join(ws.dir, 'plans', 'todo.md'), CodeContent: 'x' }).json, PASS, tool);
    assert.deepEqual(pre(ws, env, tool, { TargetFile: join(ws.dir, '.litgravity', 'notes.md') }).json, PASS, tool);
    const out = pre(ws, env, tool, { TargetFile: join(ws.dir, 'src', 'app.js') });
    assert.ok(denied(out), tool);
    assert.match(out.json.reason, /planning turn/);
  }
  assert.ok(denied(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'plans', '..', 'src', 'x.js') })), 'dot-dot escape');
  assert.ok(denied(pre(ws, env, 'write_to_file', {})), 'unknown target is held');
});

test('lit-plan: a symlink inside plans/ cannot carry a write out of the workspace', () => {
  const { env, ws } = planning();
  mkdirSync(join(ws.dir, 'plans'));
  mkdirSync(join(ws.dir, 'outside'));
  symlinkSync(join(ws.dir, 'outside'), join(ws.dir, 'plans', 'link'));
  assert.ok(denied(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'plans', 'link', 'x.md') })));
});

test('lit-plan: shell is limited to plain read-only commands', () => {
  const { env, ws } = planning();
  for (const c of ['ls -la', 'git status --short', 'rg -n todo src', 'cat plans/todo.md', 'head -n 5 README.md']) {
    assert.deepEqual(pre(ws, env, 'run_command', { CommandLine: c }).json, PASS, c);
  }
  for (const c of ['rm -rf x', 'ls; rm x', 'cat a > b', 'git commit -m x', 'git push', 'echo $(id)', 'sed -i s/a/b/ f', 'curl http://x', 'npm test', 'ls | sh']) {
    assert.ok(denied(pre(ws, env, 'run_command', { CommandLine: c })), c);
  }
  assert.ok(denied(pre(ws, env, 'send_command_input', { Input: 'rm x\n' })));
});

test('lit-plan: lit-plan\'s own structural checker may run, any other node script may not', () => {
  const { env, ws } = planning();
  const checker = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'check-plan.mjs');
  assert.deepEqual(pre(ws, env, 'run_command', { CommandLine: `node "${checker}" --check plans/todo.md` }).json, PASS);
  assert.deepEqual(pre(ws, env, 'run_command', { CommandLine: `node ${checker} --complete plans/todo.md` }).json, PASS);
  assert.deepEqual(pre(ws, env, 'run_command', { CommandLine: `node "${checker}" --skeleton todo` }).json, PASS);
  for (const c of [`node "${checker}" --write plans/todo.md`, `node "${checker}" --check plans/a.md plans/b.md`, `node "${checker}"`, 'node scripts/other.mjs --check x', `node "${join(ws.dir, 'check-plan.mjs')}" --check x`, `node "${checker}" --check plans/a.md; rm x`]) {
    assert.ok(denied(pre(ws, env, 'run_command', { CommandLine: c })), c);
  }
});

// 9.157: the plugin's own goal-propose runs the plan's `## Done when` check once, so a turn lets it run only when that
// check is one the run's own check gate would run.
const PROPOSE = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs');
const GIT_PUSH = ['git', 'pu' + 'sh'].join(' ');

function planWithCheck(ws, check, name = 'p.md') {
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  const done = check === null ? '' : `\n## Done when\n\n- check: \`${check}\`\n`;
  writeFileSync(join(ws.dir, 'plans', name), `# p\n\n## Todos\n\n- [ ] 1. First row\n${done}`);
}

test('9.157 goal-propose is refused when the plan check is a push, holds ; or $, leaves the project or names the propose script itself', () => {
  const { env, ws } = planning();
  writeFileSync(join(ws.dir, 'check.mjs'), 'process.exit(0);\n');
  symlinkSync('/etc/hosts', join(ws.dir, 'out.mjs'));
  symlinkSync(join(ws.dir, '..', 'litgravity-missing-target.mjs'), join(ws.dir, 'dangling.mjs'));
  const call = () => pre(ws, env, 'run_command', { CommandLine: `node "${PROPOSE}" plans/p.md` });
  for (const check of [`${GIT_PUSH} origin HEAD`, 'node check.mjs; touch later.txt', 'node check.mjs $HOME', 'node check.mjs | sh', 'node ../outside.mjs', 'node /etc/hosts.mjs', 'touch later.txt', `node ${PROPOSE} plans/p.md`,
    'node out.mjs', 'node dangling.mjs', 'node --test --require ../x.cjs', 'node plans/evil.mjs', 'bash scripts/x.sh']) {
    planWithCheck(ws, check);
    const out = call();
    assert.ok(denied(out), `${check}: ${JSON.stringify(out.json)}`);
    assert.match(out.json.reason, /planning turn/);
  }
});

test('9.157 goal-propose runs when the plan check is a script inside the project, a test runner or absent', () => {
  const { env, ws } = planning();
  writeFileSync(join(ws.dir, 'check.mjs'), 'process.exit(0);\n');
  for (const check of ['node check.mjs', 'node --test test/a.test.mjs', 'npm test', 'node scripts/not-written-yet.mjs', null]) {
    planWithCheck(ws, check);
    assert.deepEqual(pre(ws, env, 'run_command', { CommandLine: `node "${PROPOSE}" plans/p.md` }).json, PASS, String(check));
  }
});

test('9.157 goal-propose is refused for a missing, unreadable or linked plan and for other argument shapes', () => {
  const { env, ws } = planning();
  planWithCheck(ws, 'node check.mjs');
  mkdirSync(join(ws.dir, 'plans', 'dir.md'));
  writeFileSync(join(ws.dir, 'real.md'), '# r\n\n## Done when\n\n- check: `node check.mjs`\n');
  symlinkSync(join(ws.dir, 'real.md'), join(ws.dir, 'plans', 'link.md'));
  for (const args of ['plans/missing.md', 'plans/dir.md', 'plans/link.md', 'plans/p.md plans/p.md', '--loop --check "node check.mjs" x', '../plans/p.md', 'p.md']) {
    assert.ok(denied(pre(ws, env, 'run_command', { CommandLine: `node "${PROPOSE}" ${args}` })), args);
  }
  assert.deepEqual(pre(ws, env, 'run_command', { CommandLine: `node "${PROPOSE}" plans/p.md` }).json, PASS, 'the plain shape still runs');
  assert.equal(shellReadOnly(`node "${PROPOSE}" plans/p.md`, { pluginRoot: PLUGIN }), false, 'without a workspace the plan cannot be read');
});

test('A5 lit-plan: the checker a planning turn may run fails a delegating plan with no ## Orchestration and names the part', () => {
  const { env, ws } = planning();
  const checker = join(PLUGIN, 'skills', 'lit-plan', 'scripts', 'check-plan.mjs');
  assert.deepEqual(pre(ws, env, 'run_command', { CommandLine: `node "${checker}" --check plans/todo.md` }).json, PASS);
  const skeleton = spawnSync(process.execPath, [checker, '--skeleton', 'todo'], { encoding: 'utf8' }).stdout;
  const row2 = '- [ ] 2. y\n  - What to do: y\n  - Files: `y`\n  - References: y\n  - Tests: y\n  - Acceptance: y\n  - QA scenario: none: data only\n  - Depends on: 1\n  - Commit: no\n  - TASK: port the parser. DELIVERABLE: a patch. SCOPE: src/. VERIFY: npm test.\n\n';
  const plan = skeleton.replace(/<fill[^>]*>/g, 'x').replace('Status: x', 'Status: approved').replace(/^Orchestration: single lane\n/m, '').replace('## Final verification wave', `${row2}## Final verification wave`);
  mkdirSync(join(ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(ws.dir, 'plans', 'todo.md'), plan);
  const r = spawnSync(process.execPath, [checker, '--check', 'plans/todo.md'], { cwd: ws.dir, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /FAIL row 2 hands work to a lane \(a TASK: brief\): missing the dependency matrix/);
  assert.match(r.stderr, /FAIL row 2 hands work to a lane \(a TASK: brief\): missing section: ## Orchestration with ### Executors/);
});

test('lit-plan: only read-only LitGravity agents may be started; side-effect tools wait', () => {
  const { env, ws } = planning();
  assert.deepEqual(pre(ws, env, 'invoke_subagent', { TypeName: 'lit-planner', Prompt: 'x', Role: 'r' }).json, PASS);
  assert.deepEqual(pre(ws, env, 'invoke_subagent', { TypeName: 'litgravity:librarian-researcher', Prompt: 'x', Role: 'r' }).json, PASS);
  assert.ok(denied(pre(ws, env, 'invoke_subagent', { TypeName: 'lit-executor', Prompt: 'x', Role: 'r' })));
  assert.ok(denied(pre(ws, env, 'invoke_subagent', { Prompt: 'x', Role: 'r' })), 'untyped child is general-purpose');
  assert.ok(denied(pre(ws, env, 'invoke_subagent', { Subagents: [{ TypeName: 'lit-planner' }, { TypeName: 'lit-executor' }] })));
  for (const tool of ['define_subagent', 'browser_subagent', 'generate_image', 'schedule']) assert.ok(denied(pre(ws, env, tool, {})), tool);
  for (const tool of ['view_file', 'list_dir', 'grep_search', 'find_by_name', 'ask_question', 'notify_user']) assert.deepEqual(pre(ws, env, tool, { AbsolutePath: join(ws.dir, 'a') }).json, PASS, tool);
});

test('route state under the state home is never a write target, even with no route active', () => {
  const { env } = sandbox();
  const ws = workspace();
  const target = join(env.XDG_STATE_HOME, 'litgravity', 'sessions', 'abc', 'conv.json');
  const out = pre(ws, env, 'write_to_file', { TargetFile: target, CodeContent: '{}' });
  assert.ok(denied(out));
  assert.match(out.json.reason, /route state/);
});

test('write guard: a Markdown write that adds stacked negations is denied, an unchanged paragraph is not', () => {
  const { env, ws } = planning();
  turn(ws, env, 'thanks', 10);
  turn(ws, env, 'lit fix the docs', 20);
  const stacked = 'We never log tokens. We do not store passwords. We cannot read your files. It will not phone home.';
  const out = pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'docs', 'privacy.md'), CodeContent: stacked });
  assert.ok(denied(out));
  assert.match(out.json.reason, /stacked negations/);
  assert.match(out.json.reason, /lit-humanizer/);
  assert.deepEqual(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'docs', 'privacy.md'), CodeContent: 'The tool logs nothing sensitive.' }).json, PASS);
  assert.deepEqual(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'src', 'a.js'), CodeContent: stacked }).json, PASS, 'code is not prose');

  const replace = pre(ws, env, 'replace_file_content', { TargetFile: join(ws.dir, 'README.md'), TargetContent: 'We never log tokens. We do not store passwords.', ReplacementContent: 'We never log tokens. We do not store passwords. We cannot read your files.' });
  assert.deepEqual(replace.json, PASS, 'sentences already in the file are the writer\'s');
  const multi = pre(ws, env, 'multi_replace_file_content', { TargetFile: join(ws.dir, 'README.md'), ReplacementChunks: [{ TargetContent: 'a', ReplacementContent: stacked }] });
  assert.ok(denied(multi));
});

test('write detection is name-agnostic: write_file with Path and Content is a write, read_file is not', () => {
  const { env, ws } = planning();
  const bad = pre(ws, env, 'write_file', { Path: join(ws.dir, 'src', 'x.js'), Content: 'x', Overwrite: true });
  assert.ok(denied(bad));
  assert.deepEqual(pre(ws, env, 'write_file', { Path: join(ws.dir, 'plans', 'x.md'), Content: 'x', Overwrite: true }).json, PASS);
  assert.deepEqual(pre(ws, env, 'read_file', { Path: join(ws.dir, 'src', 'x.js') }).json, PASS);
  assert.ok(denied(pre(ws, env, 'some_future_tool', { TargetFile: join(ws.dir, 'src', 'x.js'), ReplacementContent: 'y' })), 'unknown tool name, but path plus content');
});

test('write guard: stacked hedges in a deliverable are denied; plans are exempt; the humanizer route is exempt', () => {
  const { env, ws } = planning();
  turn(ws, env, 'lit fix the docs', 10);
  const hedged = 'This could possibly help. It might perhaps work, and it likely helps somewhat in some cases.';
  assert.ok(denied(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'docs', 'a.md'), CodeContent: hedged })));
  assert.deepEqual(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'plans', 'a.md'), CodeContent: hedged }).json, PASS);
  turn(ws, env, 'lit humanize this paragraph', 20);
  assert.deepEqual(pre(ws, env, 'write_to_file', { TargetFile: join(ws.dir, 'docs', 'a.md'), CodeContent: hedged }).json, PASS);
});

test('prose helpers count what a write adds, not what the file already said', () => {
  assert.equal(addedNegationCluster('We never a. We do not b. We cannot c.', 'We never a. We do not b. We cannot c.'), null);
  assert.ok(addedNegationCluster('우리는 저장하지 않습니다. 우리는 읽지 않습니다.'));
  assert.equal(addedHedgeCluster('The build is green.'), null);
});

test('shellReadOnly refuses compound, redirected and unknown commands', () => {
  assert.equal(shellReadOnly('ls'), true);
  assert.equal(shellReadOnly('git log --oneline -n 5'), true);
  assert.equal(shellReadOnly('git log --output=x'), false);
  assert.equal(shellReadOnly('rg -n a b && rm c'), false);
  assert.equal(shellReadOnly(''), false);
  assert.equal(shellReadOnly(undefined), false);
});

test('PostToolUse writes one ledger line per call while a route is active and none otherwise', () => {
  const { env, ws } = planning();
  const post = (name, args, extra = {}) => runHook('post-tool-use', basePayload(ws, { toolCall: { name, args }, stepIdx: 5, ...extra }), env);
  assert.deepEqual(post('write_to_file', { TargetFile: join(ws.dir, 'plans', 'todo.md') }).json, {});
  post('run_command', { CommandLine: 'ls -la OPENAI_API_KEY=sk-abcdefghijklmnop1234' }, { error: 'exit status 1' });
  const ledger = join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl');
  const lines = readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const tools = lines.filter((l) => l.kind === 'tool');
  assert.equal(tools.length, 2);
  assert.match(tools[0].path, /plans\/todo\.md$/);
  assert.equal(tools[1].error, 'exit status 1');
  assert.doesNotMatch(readFileSync(ledger, 'utf8'), /sk-abcdefghijklmnop1234/);
  assert.ok(lines.some((l) => l.kind === 'route' && l.route === 'lit-plan' && l.how === 'ignite'));

  const quiet = sandbox();
  const ws2 = workspace();
  runHook('post-tool-use', basePayload(ws2, { toolCall: { name: 'view_file', args: {} } }), quiet.env);
  assert.ok(!existsSync(join(ws2.dir, '.litgravity')));
});

test('M1 the PostToolUse tool line of a park masks the secrets the park line masks', () => {
  const { env, ws } = planning();
  // The script path is relative on purpose: the tool line is cut at 240 characters, so an absolute path in a deep checkout would push
  // the step (and the masked value this test looks for) past the cut. The ledger keeps what a hook sees, whatever the folder.
  const park = (step) => `node ./skills/start-work/scripts/ledger-append.mjs --kind park --command "${step}"`;
  const steps = [
    ['curl -u alice:hunter2 https://api.example.com', 'hunter2'],
    ['gh api --token sesame42 /user', 'sesame42'],
    ['git clone https://bob:opensesame@git.example.com/r.git', 'opensesame'],
    ['curl -H Authorization: Basic opaquevalue9 https://api.example.com', 'opaquevalue9'],
    ['curl -H Authorization: Bearer short1 https://api.example.com', 'short1'],
  ];
  for (const [step] of steps) runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'run_command', args: { CommandLine: park(step) } }, stepIdx: 5 }), env);
  const ledger = readFileSync(join(ws.dir, '.litgravity', 'ledger', 'conv-test-0001.jsonl'), 'utf8');
  const tools = ledger.trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.kind === 'tool');
  assert.equal(tools.length, steps.length);
  for (const [, value] of steps) assert.ok(!ledger.includes(value), `the tool line keeps no ${value}`);
  assert.match(tools[0].command, /-u alice:\[secret\] https:\/\/api\.example\.com/);
  assert.match(tools[2].command, /https:\/\/bob:\[secret\]@git\.example\.com/);
});

test('redact strips key shapes', () => {
  assert.equal(redact('token ghp_abcdefghijklmnopqrstuvwxyz0123 end'), 'token [redacted] end');
  assert.equal(redact('NPM_TOKEN=abc123'), '[redacted]');
  assert.equal(redact('TOKEN=abc123 then PASSWORD="two words" and SECRETS=x'), '[redacted] then [redacted] and [redacted]');
  assert.equal(redact('KEY=5 MAX=3'), 'KEY=5 MAX=3');
});

test('a .litgravity directory that is a symlink gets no ledger writes', () => {
  const { env } = sandbox();
  const ws = workspace();
  const target = join(ws.dir, 'elsewhere');
  mkdirSync(target);
  symlinkSync(target, join(ws.dir, '.litgravity'));
  turn(ws, env, 'lit plan x', 0);
  runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'view_file', args: {} } }), env);
  assert.ok(!existsSync(join(target, 'ledger')));
});

test('lit-plan: a writer child agent with a very long prompt is still refused', () => {
  const { env, ws } = planning();
  assert.ok(denied(pre(ws, env, 'invoke_subagent', { TypeName: 'lit-executor', Prompt: 'x'.repeat(600 * 1024), Role: 'r' })));
});
