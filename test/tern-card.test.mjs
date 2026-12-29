import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveOnPath } from '../plugin/lib/host-exec.mjs';
import { PLUGIN, ROOT, basePayload, mkdirp, modelStep, runHook, sandbox, turn, workspace } from './helpers.mjs';

// The LIT card and the status line in a real, headless Tern (no window, no daemon, no installed plugin), in the light and the
// dark theme, from files the hooks wrote. TERN_CARD_OUT=<dir> keeps the pictures and the measured times.
const APP = '/Applications/Tern.app/Contents/MacOS/tern';
const TERN = resolveOnPath('tern') ?? (existsSync(APP) ? APP : null);
const FIXTURES = join(ROOT, 'test', 'fixtures', 'tern');
const skip = !TERN && 'no Tern here';

/** Pane files as the hooks write them for real conversations, by state. */
function hookFiles() {
  const out = {};
  const chat = (name, play) => {
    const env = { ...sandbox({ autonomy: 'ask' }).env, TERN_PANE: '7' };
    const ws = workspace();
    mkdirp(join(ws.dir, 'plans'));
    mkdirp(join(ws.dir, '.git'));
    writeFileSync(join(ws.dir, '.git', 'HEAD'), 'ref: refs/heads/feat/signup\n');
    const plan = (...rows) => writeFileSync(join(ws.dir, 'plans', 'signup-page.md'), `Status: approved\n${rows.join('\n')}\n`);
    const reply = (index, text) => writeFileSync(ws.transcript, `${readFileSync(ws.transcript, 'utf8')}${modelStep(index, text)}\n`);
    const hook = (event, extra = {}) => runHook(event, basePayload(ws, { terminationReason: 'NO_TOOL_CALL', invocationNum: 1, ...extra }), env);
    play({ env, ws, plan, reply, hook, say: (text, index = 1) => turn(ws, env, text, index) });
    out[name] = readFileSync(join(env.XDG_STATE_HOME, 'litgravity', 'tern', '7.json'), 'utf8');
  };
  const ROWS = ['- [x] 1. Add the form', '- [x] 2. Store the account', '- [ ] 3. Show a clear error under each field of the form, also for a screen reader', '- [ ] 4. Send the mail', '- [ ] 5. Write the guide'];
  chat('idle', ({ hook }) => hook('session-start'));
  chat('work', ({ plan, say, hook }) => { plan(...ROWS); say('lit start plans/signup-page.md'); hook('post-tool-use', { toolCall: { name: 'run_command', args: { CommandLine: 'ls' } } }); });
  chat('turn', ({ env, plan, say, hook }) => {
    plan(...ROWS.slice(0, 2), ...ROWS.slice(2).map((r) => r.replace('. ', '. BLOCKED: waits for the push. ')));
    say('lit start plans/signup-page.md');
    const sessions = join(env.XDG_STATE_HOME, 'litgravity', 'sessions');
    writeFileSync(join(sessions, readdirSync(sessions)[0], 'conv-test-0001.run.json'), JSON.stringify({ plan: 'plans/signup-page.md', parked: [{ tier: 'B' }, { tier: 'X' }] }));
    hook('stop');
  });
  chat('done', ({ plan, say, hook }) => { plan(...ROWS); say('lit start plans/signup-page.md'); plan(...ROWS.map((r) => r.replace('[ ]', '[x]'))); hook('stop'); });
  chat('paused', ({ plan, say, reply, hook }) => { plan(...ROWS); say('lit start plans/signup-page.md'); say('lit pause', 3); reply(4, 'Paused after row 2.'); hook('stop'); });
  chat('review', ({ ws, say, hook }) => {
    say('lit review work');
    const dir = mkdirp(join(ws.dir, '.litgravity', 'evidence', 'signup', 'review'));
    for (const [file, verdict] of [['lane-1-goal', 'PASS'], ['lane-2-qa', 'PASS'], ['lane-4-security', 'FAIL']]) writeFileSync(join(dir, `${file}.md`), `verdict: ${verdict}\n`);
    hook('post-invocation');
  });
  chat('helpers', ({ plan, say, hook }) => {
    plan(...ROWS);
    say('lit start plans/signup-page.md');
    for (const TypeName of ['lit-executor', 'qa-runner', 'lit-verifier', 'lit-reviewer']) hook('pre-tool-use', { toolCall: { name: 'invoke_subagent', args: { TypeName } } });
  });
  out.broken = '{ not json';
  out.odd = JSON.stringify({ ...JSON.parse(out.work), done: 'two', stages: 'none', next: { a: 1 }, tool: 5, helpers: [1, { name: 2 }], skills: { a: 1 }, foot: 1, git: [], look: 'pink' });
  out.old = out.work;
  out.quiet = out.helpers;
  return out;
}

const ROW = 20;
const GAPS = 14 + 6 - 16;

test('each chat has its own card and status line, and one without a good file stays as Tern draws it', { skip, timeout: 180_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'lgt-'));
  const [state, plugin, scenes] = ['state', 'plugin', 'scenes'].map((name) => join(root, name));
  const out = process.env.TERN_CARD_OUT || join(root, 'out');
  cpSync(join(PLUGIN, 'tern'), plugin, { recursive: true });
  appendFileSync(join(plugin, 'window.luau'), `\n${readFileSync(join(FIXTURES, 'seed.luau'), 'utf8')}`);
  writeFileSync(join(plugin, 'config.json'), JSON.stringify({ dir: state }));
  mkdirSync(join(state, 'seeds'), { recursive: true });
  mkdirSync(scenes);
  const files = hookFiles();
  for (const [name, body] of Object.entries(files)) writeFileSync(join(state, 'seeds', `${name}.json`), body);
  const states = Object.keys(files).map((name) => `palette "Seed litgravity ${name}"\nkey Enter\nwait 2500\nshot ${name}\n${['work', 'quiet'].includes(name) ? `wait 1300\nshot ${name}-later\n` : ''}`).join('');
  for (const name of ['card.txt', 'column.txt']) {
    writeFileSync(join(scenes, name), readFileSync(join(FIXTURES, name), 'utf8').replace('FAKE_CHAT', join(FIXTURES, 'fake-chat.sh'))
      .replace('STATES\n', `${states}palette "Seed litgravity helpers"\nkey Enter\nwait 2500\n`));
  }
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const r = spawnSync(TERN, ['plugin', 'test', plugin, scenes, '--out', out], { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);

  // How high the input's part of each chat stands, from left to right and top to bottom.
  const inputs = (name, scene = 'card') => JSON.parse(readFileSync(join(out, scene, `${name}.layout.json`), 'utf8')).elements
    .filter((e) => e.visible && /\.sf-dock[^>]*$/.test(e.path))
    .sort((a, b) => a.rect[0] - b.rect[0] || a.rect[1] - b.rect[1]).map((e) => Math.round(e.rect[3]));
  for (const theme of ['', '-dark']) {
    const [bare] = inputs(`empty${theme}`);
    // The rows of the card and of the status line with the gaps around them, less the room Tern left above.
    const drawn = (rows, below) => bare + (rows + below) * ROW + GAPS;
    for (const name of ['broken', 'old']) assert.deepEqual(inputs(`${name}${theme}`), [bare], `${name}${theme}: nothing drawn`);
    assert.deepEqual(inputs(`idle${theme}`), [drawn(5, 1)], `idle${theme}`);
    for (const name of ['work', 'turn', 'done', 'paused', 'review', 'odd']) assert.deepEqual(inputs(`${name}${theme}`), [drawn(5, 2)], `${name}${theme}`);
    const moves = (name) => !readFileSync(join(out, 'card', `${name}${theme}.png`)).equals(readFileSync(join(out, 'card', `${name}-later${theme}.png`)));
    assert.deepEqual([moves('work'), moves('quiet')], [true, false], 'the card moves while agy works, and holds still after half an hour without news');
    assert.deepEqual(inputs(`quiet${theme}`), [drawn(8, 2)], 'its facts stay');
    assert.deepEqual(inputs(`helpers${theme}`), [drawn(8, 2)], 'three helper rows, the rest is counted');
    assert.deepEqual(inputs(`second${theme}`), [drawn(8, 2), bare], 'a chat without a file has no card, and the other keeps its own');
    const two = [drawn(8, 2), drawn(5, 2)];
    for (const name of ['two', 'from-the-first', 'from-the-shell']) assert.deepEqual(inputs(`${name}${theme}`), two, `${name}${theme}: the focus moves nothing`);
    assert.deepEqual(inputs(`low${theme}`), [drawn(1, 1), drawn(1, 1)], 'a low chat keeps one row above and one below');
    assert.deepEqual(inputs(`column${theme}`, 'column'), [bare, bare, drawn(5, 2)], 'chats nothing tells apart have no card');
  }
  const took = JSON.parse(readFileSync(join(state, 'measured.txt'), 'utf8'));
  if (process.env.TERN_CARD_OUT) writeFileSync(join(out, 'measured.json'), JSON.stringify(took));
  assert.ok(took.same.median > 0 && took.same.median < 5 && took.changed.median < 25, `one look stays below Tern's 50 ms: ${JSON.stringify(took)}`);
});
