import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, modelStep } from './helpers.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { addedCommentLines } from '../plugin/hooks/lib/quality.mjs';

// Q01 receipt gate, Q02 verify reminder, Q03 interface-probe gate, Q05 added-comment lines and X22 earned checks.
// agy's PostToolUse carries no command output, so a check's receipt rests on its `error` field.

const CONV = 'conv-test-0001';
const configFile = (env) => join(env.XDG_DATA_HOME, 'litgravity', 'config.json');
function setConfig(env, values) {
  mkdirSync(dirname(configFile(env)), { recursive: true });
  let old = {};
  try { old = JSON.parse(readFileSync(configFile(env), 'utf8')); } catch { old = {}; }
  writeFileSync(configFile(env), `${JSON.stringify({ ...old, ...values })}\n`);
}
const post = (ws, env, name, args, extra = {}) => runHook('post-tool-use', basePayload(ws, { toolCall: { name, args }, stepIdx: 3, ...extra }), env);
const stop = (ws, env, extra = {}) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true, ...extra }), env);
const postInvocation = (ws, env) => runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
const noteOf = (r) => r.json?.injectSteps?.map((s) => s.ephemeralMessage ?? '').join('\n') ?? '';
const edit = (ws, env, file, content) => post(ws, env, 'write_to_file', { TargetFile: join(ws.dir, file), CodeContent: content });
const receipts = (ws, env) => { const f = sessionPath(ws.dir, CONV, env).replace(/\.json$/u, '.receipts.jsonl'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };

function project(prompt = 'lit fix the parser') {
  const { env } = sandbox();
  const ws = workspace();
  writeFileSync(join(ws.dir, 'package.json'), `${JSON.stringify({ name: 'q', scripts: { test: 'node --test' } })}\n`);
  turn(ws, env, prompt, 0);
  return { env, ws };
}
const held = (r) => r.json?.decision === 'continue';

test('Q01 shadow (default): a code edit with no passing check since is logged at turn end naming the check; the turn ends', () => {
  const { env, ws } = project();
  edit(ws, env, 'src/a.ts', 'export const a = 1;\n');
  const r = stop(ws, env);
  assert.equal(held(r), false, r.json?.reason);
  assert.match(receipts(ws, env), /"mode":"shadow".*"check":"npm test"/u);
});

test('Q01 enforce: held naming the check; a passing check ends the turn; a check that keeps failing is held twice, never a third time', () => {
  const { env, ws } = project();
  setConfig(env, { receiptGate: 'enforce' });
  edit(ws, env, 'src/a.ts', 'export const a = 1;\n');
  const first = stop(ws, env);
  assert.equal(held(first), true);
  assert.match(first.json.reason, /Run `npm test`/u);
  post(ws, env, 'run_command', { CommandLine: 'npm test', Cwd: ws.dir });
  assert.equal(held(stop(ws, env)), false, 'a passing check is the receipt');

  const again = project();
  setConfig(again.env, { receiptGate: 'enforce' });
  edit(again.ws, again.env, 'src/a.ts', 'x\n');
  const fails = () => post(again.ws, again.env, 'run_command', { CommandLine: 'npm test', Cwd: again.ws.dir }, { error: 'exit status 1' });
  assert.equal(held(stop(again.ws, again.env)), true);
  fails();
  assert.equal(held(stop(again.ws, again.env)), true);
  fails();
  const third = stop(again.ws, again.env);
  assert.equal(held(third), false, 'never a third hold for one prompt');
  assert.match(receipts(again.ws, again.env), /"mode":"enforce-cap"/u);
});

test('Q01 a README-only edit, a project with no check, or a route outside lit-loop/litwork/start-work stays silent', () => {
  const doc = project();
  setConfig(doc.env, { receiptGate: 'enforce' });
  edit(doc.ws, doc.env, 'README.md', '# hi\n');
  const d = stop(doc.ws, doc.env);
  assert.equal(held(d), false, d.json?.reason);
  const { env } = sandbox();
  const bare = workspace();
  turn(bare, env, 'lit fix it', 0);
  setConfig(env, { receiptGate: 'enforce' });
  edit(bare, env, 'a.ts', 'x\n');
  assert.equal(held(stop(bare, env)), false, 'no check in the project');
  const plan = project('lit plan a cache');
  setConfig(plan.env, { receiptGate: 'enforce' });
  mkdirSync(join(plan.ws.dir, 'plans'), { recursive: true });
  writeFileSync(join(plan.ws.dir, 'plans', 'p.md'), '# p\n\n- [ ] 1. one\n');
  edit(plan.ws, plan.env, 'plans/p.md', '# p\n');
  const p = stop(plan.ws, plan.env);
  assert.equal(held(p), false, p.json?.reason);
});

test('Q01 must never: an unreadable gate state lets the stop through', () => {
  const { env, ws } = project();
  setConfig(env, { receiptGate: 'enforce' });
  edit(ws, env, 'src/a.ts', 'x\n');
  writeFileSync(sessionPath(ws.dir, CONV, env).replace(/\.json$/u, '.quality.json'), '{broken');
  assert.equal(held(stop(ws, env)), false);
});

test('Q02 verifyNudge on: a code edit with no check since is held once in any session; the same edit is not nudged again', () => {
  const { env } = sandbox();
  const ws = workspace();
  writeFileSync(join(ws.dir, 'package.json'), `${JSON.stringify({ name: 'q', scripts: { test: 'node --test' } })}\n`);
  writeFileSync(ws.transcript, `${modelStep(0)}\n`);
  setConfig(env, { verifyNudge: 'on' });
  edit(ws, env, 'src/a.js', 'x\n');
  const first = stop(ws, env);
  assert.equal(held(first), true);
  assert.match(first.json.reason, /no check ran after it/u);
  assert.equal(held(stop(ws, env)), false, 'the same edit is nudged once');
  edit(ws, env, 'src/b.js', 'y\n');
  assert.equal(held(stop(ws, env)), true, 'a later edit earns one more');
  setConfig(env, { verifyNudge: 'off' });
  edit(ws, env, 'src/c.js', 'z\n');
  assert.equal(held(stop(ws, env)), false, 'off by setting');
});

test('Q03 a lit-loop turn that edits an interface file is held for the probe; a clean probe or an Interface limitation line lets it end', () => {
  const { env, ws } = project('lit restyle the landing page');
  setConfig(env, { receiptGate: 'off' });
  edit(ws, env, 'index.html', '<h1>hi</h1>\n');
  const first = stop(ws, env);
  assert.equal(held(first), true);
  assert.match(first.json.reason, /interface probe/u);
  assert.match(first.json.reason, /Interface limitation: <why>/u);
  post(ws, env, 'run_command', { CommandLine: 'node .agents/skills/browser-drive/templates/drive.cjs http://localhost:3000', Cwd: ws.dir });
  assert.equal(held(stop(ws, env)), false, 'a clean probe after the edit');

  const lim = project('lit restyle the landing page');
  setConfig(lim.env, { receiptGate: 'off' });
  edit(lim.ws, lim.env, 'site/app.css', 'h1{}\n');
  writeFileSync(lim.ws.transcript, `${readFileSync(lim.ws.transcript, 'utf8')}${modelStep(5, 'Done.\nInterface limitation: no browser in this sandbox')}\n`);
  assert.equal(held(stop(lim.ws, lim.env)), false);
});

test('Q03 must never: a backend file under app/ is not held, and a failing probe is held at most twice', () => {
  const back = project('lit fix the api');
  setConfig(back.env, { receiptGate: 'off' });
  edit(back.ws, back.env, 'app/server/api.ts', 'export {}\n');
  const b = stop(back.ws, back.env);
  assert.equal(held(b), false, b.json?.reason);
  const { env, ws } = project('lit restyle the landing page');
  setConfig(env, { receiptGate: 'off' });
  edit(ws, env, 'index.html', '<p></p>\n');
  assert.equal(held(stop(ws, env)), true);
  assert.equal(held(stop(ws, env)), true);
  assert.equal(held(stop(ws, env)), false);
});

test('Q01 Q02 `litgravity config receiptGate|verifyNudge` shows the default, sets a value and refuses an unknown one', async () => {
  const { spawnSync } = await import('node:child_process');
  const { ROOT } = await import('./helpers.mjs');
  const { env } = sandbox();
  const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'bin', 'litgravity.mjs'), 'config', ...args], { env: { ...env, NO_COLOR: '1' }, encoding: 'utf8' });
  assert.match(cli('receiptGate').stdout, /receiptGate: shadow \(default\)/u);
  assert.match(cli('verifyNudge').stdout, /verifyNudge: off \(default\)/u);
  assert.equal(cli('receiptGate', 'enforce').status, 0);
  assert.equal(JSON.parse(readFileSync(configFile(env), 'utf8')).receiptGate, 'enforce');
  assert.match(cli('receiptGate').stdout, /receiptGate: enforce$/mu);
  assert.equal(cli('verifyNudge', 'maybe').status, 64);
});

test('Q05 the extractor hands over only new whole-line comments', () => {
  assert.deepEqual(addedCommentLines('a.js', 'const a = 1;\n// sets x\nconst x = 2;\n', 'const a = 1;\n'), ['// sets x']);
  assert.deepEqual(addedCommentLines('a.js', 'const x = 1; // sets x\n', ''), []);
  assert.deepEqual(addedCommentLines('a.js', '// old\nconst y = 1;\n', '// old\n'), []);
  assert.deepEqual(addedCommentLines('a.py', 'x = 1\n# note\n', 'x = 1\n'), ['# note']);
  assert.deepEqual(addedCommentLines('a.md', '# Heading\n', ''), [], 'a Markdown heading is no comment');
});

test('X22 + Q05: after an edit the model hears only the checks it earned; README earns none; the note has no verdict words', () => {
  const { env, ws } = project();
  edit(ws, env, 'src/a.ts', 'export const a = 1;\n');
  const code = noteOf(postInvocation(ws, env));
  assert.match(code, /code check \(`npm test`\)/u);
  assert.doesNotMatch(code, /interface probe|comment check/u);
  edit(ws, env, 'index.html', '<p></p>\n');
  assert.match(noteOf(postInvocation(ws, env)), /interface probe/u);
  edit(ws, env, 'src/b.js', 'const b = 1;\n// TODO remove this hack\n');
  const comments = noteOf(postInvocation(ws, env));
  assert.match(comments, /comment check/u);
  assert.match(comments, /\/\/ TODO remove this hack/u);
  assert.match(comments, /whole-line comments only; a comment after code on the same line is not listed/u);
  assert.doesNotMatch(comments, /\b(?:bad|good|unnecessary|redundant)\b/iu);
  edit(ws, env, 'README.md', '# hi\n');
  assert.equal(noteOf(postInvocation(ws, env)), '', 'a README earns no check');
  const big = Array.from({ length: 400 }, (_, i) => `// comment number ${i} with some words`).join('\n');
  edit(ws, env, 'src/big.js', big);
  assert.match(noteOf(postInvocation(ws, env)), /omitted: .* comment lines/u);
});
