import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, workspace, runHook, basePayload, turn, PLUGIN } from './helpers.mjs';
import { globRulesFor, globMatch } from '../plugin/hooks/lib/glob-rules.mjs';

// X20: a glob rule reaches the model only after an edit that matches it, once per conversation. X21: the Windows Git
// Bash rule loads only on win32.

const post = (ws, env, file) => runHook('post-tool-use', basePayload(ws, { toolCall: { name: 'write_to_file', args: { TargetFile: join(ws.dir, file), CodeContent: 'x\n' } } }), env);
const note = (ws, env) => runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env).json?.injectSteps?.map((s) => s.ephemeralMessage ?? '').join('\n') ?? '';

test('X20 the glob matcher reads ** and * the usual way', () => {
  assert.ok(globMatch('**/*.test.*', 'src/a/parser.test.mjs'));
  assert.ok(globMatch('**/*.test.*', 'parser.test.js'));
  assert.ok(globMatch('test/**', 'test/x/y.mjs'));
  assert.ok(!globMatch('**/*.test.*', 'src/parser.mjs'));
  assert.ok(!globMatch('*.sh', 'scripts/run.sh'), 'a bare * stays inside one folder');
});

test('X20 a matching edit brings the rule into the next note once; a non-matching edit brings nothing', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit fix the parser', 0);
  post(ws, env, 'README.md');
  assert.doesNotMatch(note(ws, env), /Rule for/u);
  post(ws, env, 'src/parser.test.mjs');
  const first = note(ws, env);
  assert.match(first, /Rule for test files \(matched src\/parser\.test\.mjs\)/u);
  post(ws, env, 'src/other.test.mjs');
  assert.doesNotMatch(note(ws, env), /Rule for test files/u, 'once per conversation');
});

test('X21 must never: the Windows Git Bash rule is not loaded off win32', () => {
  assert.ok(globRulesFor(['scripts/run.sh'], 'win32').some((r) => r.id === 'windows-git-bash'));
  assert.ok(!globRulesFor(['scripts/run.sh'], 'darwin').some((r) => r.id === 'windows-git-bash'));
  assert.ok(!globRulesFor(['scripts/run.sh'], 'linux').some((r) => r.id === 'windows-git-bash'));
  const shipped = readdirSync(join(PLUGIN, 'references', 'glob-rules')).sort();
  assert.deepEqual(shipped, ['test-files.md', 'windows-git-bash.md']);
});
