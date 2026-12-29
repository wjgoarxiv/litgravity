import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveOnPath } from '../plugin/lib/host-exec.mjs';
import { PLUGIN, ROOT, basePayload, mkdirp, modelStep, runHook, sandbox, turn, workspace } from './helpers.mjs';

// The LIT card in a real, headless Tern (no window, no daemon, no installed plugin), in the light and the dark theme, from
// files the hooks wrote. TERN_CARD_OUT=<dir> keeps the pictures and the measured times.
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
  return out;
}

function plugin(to, state, id) {
  cpSync(join(PLUGIN, 'tern'), to, { recursive: true });
  if (id) for (const name of ['plugin.toml', 'window.luau', 'card.css']) writeFileSync(join(to, name), readFileSync(join(to, name), 'utf8').replaceAll('litgravity', id));
  appendFileSync(join(to, 'window.luau'), `\n${readFileSync(join(FIXTURES, 'seed.luau'), 'utf8')}`);
  mkdirSync(join(state, 'seeds'), { recursive: true });
  writeFileSync(join(to, 'config.json'), JSON.stringify({ dir: state }));
}

function shots(root, args) {
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const r = spawnSync(TERN, args, { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
}

function read(out, scene, name) {
  const { elements } = JSON.parse(readFileSync(join(out, scene, `${name}.layout.json`), 'utf8'));
  const last = (e) => e.path.split('>').at(-1);
  const seen = elements.filter((e) => e.visible);
  const mounts = seen.filter((e) => last(e).startsWith('div.plugin-mount'));
  const inCard = seen.filter((e) => e.path.includes('plugin-mount'));
  return {
    stage: seen.find((e) => last(e).startsWith('div.tn-stage')).rect,
    mounts: mounts.length,
    panes: seen.filter((e) => last(e).startsWith('section.tn-pane')).map((e) => e.rect).sort((a, b) => a[0] - b[0]),
    card: inCard.find((e) => last(e).startsWith('div.card'))?.rect,
    all: (cls) => inCard.filter((e) => last(e).split('.').slice(1).includes(cls)).map((e) => e.rect),
    toast: seen.some((e) => /toast/.test(last(e))),
  };
}

test('the card follows the focused pane through every state and leaves nothing behind', { skip }, () => {
  const root = mkdtempSync(join(tmpdir(), 'lgt-'));
  const state = join(root, 'state');
  const out = process.env.TERN_CARD_OUT || join(root, 'out');
  plugin(join(root, 'plugin'), state);
  for (const [name, body] of Object.entries(hookFiles())) writeFileSync(join(state, 'seeds', `${name}.json`), body);
  shots(root, ['plugin', 'test', join(root, 'plugin'), join(FIXTURES, 'card.txt'), '--out', out]);

  for (const theme of ['', '-dark']) {
    const shot = (name) => read(out, 'card', `${name}${theme}`);
    const empty = shot('empty');
    for (const name of ['empty', 'other-chat', 'finished', 'broken', 'old']) {
      assert.equal(shot(name).mounts, 0, `${name}${theme}: nothing drawn`);
      assert.deepEqual(shot(name).stage, empty.stage, `${name}${theme}: no gap`);
    }
    const heights = { idle: 100, work: 100, done: 100, paused: 100, review: 100, helpers: 160, beside: 160, turn: 100, split: 160, back: 100, odd: 100, folded: 20, low: 20 };
    for (const [name, height] of Object.entries(heights)) {
      const s = shot(name);
      assert.equal(s.card?.[3], height, `${name}${theme}: the card's height`);
      assert.ok(s.stage[1] + s.stage[3] <= s.card[1] + 9, `${name}${theme}: the card stands under the chat`);
      assert.equal(s.toast, false, `${name}${theme}: no toast`);
    }
    assert.equal(shot('helpers').all('helper').filter((r) => r[3] === 20).length, 3, 'three helper rows, the rest is counted');
    const { card, panes } = shot('beside');
    const middle = ([x, , width]) => x + width / 2;
    assert.equal(panes.length, 2);
    assert.ok(Math.abs(middle(card) - middle(panes[0])) <= 2, `beside${theme}: from the shell the card stays under the chat's own pane: ${card} under ${panes[0]}`);
    assert.equal(shot('review').all('lane').length, 5);
    assert.equal(shot('work').all('spin').length, 0, 'the last tool has no turning ring');
    assert.equal(shot('helpers').all('spin').length, 1);
  }
  const took = JSON.parse(readFileSync(join(state, 'measured.txt'), 'utf8'));
  if (process.env.TERN_CARD_OUT) writeFileSync(join(out, 'measured.json'), JSON.stringify(took));
  assert.ok(took.same.median > 0 && took.same.median < 5 && took.changed.median < 10, `one look stays far below Tern's 50 ms: ${JSON.stringify(took)}`);
  assert.deepEqual(readdirSync(state).sort(), ['measured.txt', 'seeds'], 'the host half removed the files of both panes');
});

test('beside another product the pane decides whose card shows, and the chat is never raised twice', { skip }, () => {
  const root = mkdtempSync(join(tmpdir(), 'lgt-'));
  const out = process.env.TERN_CARD_OUT || join(root, 'out');
  const files = hookFiles();
  for (const [folder, id] of [['litgravity', null], ['other', 'other']]) {
    const state = join(root, `state-${folder}`);
    mkdirSync(join(root, 'two'), { recursive: true });
    plugin(join(root, 'two', folder), state, id);
    for (const name of ['work', 'helpers', 'broken']) writeFileSync(join(state, 'seeds', `${name}.json`), files[name]);
  }
  mkdirSync(join(root, 'scenes'));
  cpSync(join(FIXTURES, 'two.txt'), join(root, 'scenes', 'two.txt'));
  shots(root, ['shot', join(root, 'scenes', 'two.txt'), '--theme', 'both', '--out', out]);
  for (const theme of ['', '-dark']) {
    const shot = (name) => read(out, 'two', `${name}${theme}`);
    const [none, ours, theirs, again, gone] = ['none', 'ours', 'theirs', 'ours-again', 'none-again'].map(shot);
    assert.deepEqual([none, ours, theirs, again, gone].map((s) => s.mounts), [0, 1, 1, 1, 0]);
    assert.deepEqual([ours, theirs, again].map((s) => s.card[3]), [160, 100, 160]);
    assert.equal(theirs.stage[3] - ours.stage[3], 60, 'the stage is as high as the one card leaves it');
    assert.equal(again.stage[3], ours.stage[3]);
    assert.deepEqual(gone.stage, none.stage);
  }
});
