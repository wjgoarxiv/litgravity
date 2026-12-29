import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveOnPath } from '../plugin/lib/host-exec.mjs';
import { PLUGIN, ROOT } from './helpers.mjs';

// The LIT line in a real, headless Tern (`tern plugin test`: no window, no daemon, no installed plugin), in the light and
// the dark theme. TERN_LINE_OUT=<dir> keeps the pictures.
const APP = '/Applications/Tern.app/Contents/MacOS/tern';
const TERN = resolveOnPath('tern') ?? (existsSync(APP) ? APP : null);
const FIXTURES = join(ROOT, 'test', 'fixtures', 'tern');

test('the line follows the focused pane, turns amber for the user, and leaves no gap when there is nothing to show', { skip: !TERN && 'no Tern here' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'lgt-'));
  const plugin = join(root, 'plugin');
  const state = join(root, 'state');
  const out = process.env.TERN_LINE_OUT || join(root, 'out');
  cpSync(join(PLUGIN, 'tern'), plugin, { recursive: true });
  appendFileSync(join(plugin, 'window.luau'), `\n${readFileSync(join(FIXTURES, 'seed.luau'), 'utf8')}`);
  mkdirSync(state);
  writeFileSync(join(plugin, 'config.json'), JSON.stringify({ dir: state }));
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const r = spawnSync(TERN, ['plugin', 'test', plugin, join(FIXTURES, 'line.txt'), '--out', out], {
    cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') },
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);

  for (const theme of ['', '-dark']) {
    const shot = (name) => {
      const { elements } = JSON.parse(readFileSync(join(out, 'line', `${name}${theme}.layout.json`), 'utf8'));
      const at = (end) => elements.find((e) => e.visible && e.path.includes('plugin-mount') && e.path.split('>').at(-1).startsWith(end));
      return { stage: elements.find((e) => e.path.split('>').at(-1).startsWith('div.tn-stage')).rect[3], bar: at('div.bar'), title: at('span.title'), skill: at('span.skill'), toast: elements.some((e) => e.visible && /toast/.test(e.path.split('>').at(-1))) };
    };
    const empty = shot('empty');
    for (const name of ['empty', 'other-empty', 'finished', 'broken', 'old']) {
      const s = shot(name);
      assert.equal(s.bar, undefined, `${name}${theme}: nothing drawn`);
      assert.equal(s.stage, empty.stage, `${name}${theme}: no gap`);
    }
    for (const name of ['plan', 'question', 'back', 'still-question', 'long']) assert.ok(shot(name).bar, `${name}${theme}: a line`);
    assert.ok(!shot('plan').bar.path.endsWith('.turn') && shot('question').bar.path.endsWith('.turn'), 'amber only when it waits');
    assert.deepEqual(shot('back').title.rect, shot('plan').title.rect, 'the first pane has its own line again');
    assert.equal(shot('question').skill, undefined, 'no chip that repeats the title');
    const { rect } = shot('long').skill;
    assert.ok(rect[0] + rect[2] <= 700, 'a long title gives way, the skill stays in the window');
    for (const name of ['broken', 'old', 'finished', 'long']) assert.equal(shot(name).toast, false, `${name}${theme}: no toast`);
  }
  assert.deepEqual(readdirSync(state), [], 'the host half removed the files of both panes');
});
