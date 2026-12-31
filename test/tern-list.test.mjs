import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveOnPath } from '../plugin/lib/host-exec.mjs';
import { PLUGIN, ROOT } from './helpers.mjs';

// What the list in Tern's sidebar says, asked of its own code in a real, headless Tern (no window, no daemon, no installed plugin).
const APP = '/Applications/Tern.app/Contents/MacOS/tern';
const TERN = resolveOnPath('tern') ?? (existsSync(APP) ? APP : null);
const skip = !TERN && 'no Tern here';

const file = (over = {}) => ({ version: 1, at: Date.now(), look: 'work', state: 'WORK', title: 'signup-page', done: 1, total: 3, ...over });

/** Plays a scene with a copy of the plugin whose window half goes on with `more`. Answers with the test's folder. */
function play(t, scene, states, { before = '', more = '' }) {
  const root = mkdtempSync(join(tmpdir(), 'lgs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [state, plugin] = ['state', 'plugin'].map((name) => join(root, name));
  cpSync(join(PLUGIN, 'tern'), plugin, { recursive: true });
  writeFileSync(join(plugin, 'config.json'), JSON.stringify({ dir: state }));
  mkdirSync(state);
  for (const [name, body] of Object.entries(states)) writeFileSync(join(state, `${name}.json`), JSON.stringify(body));
  const code = join(plugin, 'window.luau');
  const first = 'local tern = require("tern")\n';
  const text = readFileSync(code, 'utf8');
  assert.ok(text.includes(first));
  writeFileSync(code, text.replace(first, `${first}${before}`));
  appendFileSync(code, more);
  const played = join(root, 'scene.txt');
  writeFileSync(played, scene.replaceAll('FAKE_CHAT', join(ROOT, 'test', 'fixtures', 'tern', 'fake-chat.sh')));
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const r = spawnSync(TERN, ['plugin', 'test', plugin, played, '--out', join(root, 'out')], { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return root;
}

test('while a turn goes on the list says what agy waits for now, not the question an earlier answer closed with', { skip, timeout: 120_000 }, (t) => {
  const tool = { name: 'run_command', at: Math.floor(Date.now() / 1000), running: true };
  const root = play(t, 'size 1000 700\nready\nplugins run plugin.litgravity.try\nwait 500\n', {
    permission: file({ tool }),
    blocked: file({ tool, look: 'turn', waiting: 'the work is blocked' }),
    over: file({ look: 'turn', waiting: 'it asked you a question' }),
    typed: file({ look: 'turn', waiting: '`lit approve` runs 2 steps' }),
  }, { more: `
tern.command({ id = "try", title = "Try", run = function()
	local dir, out = string.gsub(panes.file(0), "[^/]+$", ""), {}
	for _, name in { "permission", "blocked", "over", "typed" } do
		local from = facts.read(tern.fs.read(dir .. name .. ".json"))
		local one = roster.chat({ pane = 1, title = "", cwd = "/work/shop" }, from, { state = "waiting_input", answer = "The parser is ready. Shall I use CSV?" }, os.time())
		out[name] = one.mood .. ": " .. one.says
	end
	tern.fs.write(dir .. "said.json", tern.json.encode(out))
end })
` });
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'state', 'said.json'), 'utf8')), {
    permission: 'ask: it asks you something',
    blocked: 'ask: the work is blocked',
    over: 'ask: Shall I use CSV?',
    typed: 'ask: lit approve runs 2 steps',
  });
});

test('with a store that Tern cannot read the card and the list still draw, and the list folds', { skip, timeout: 120_000 }, (t) => {
  const root = play(t, `size 1200 780
ready
tabs vertical
agent-command "FAKE_CHAT"
block agent
plugins expect "Ask"
wait 2500
shot open
plugins run plugin.litgravity.try
wait 500
click ".head"
wait 1500
shot folded
`, { 4: file({ look: 'turn', waiting: 'it asked you a question' }) }, {
    before: 'tern.fs.write(tern.plugin.data .. "/kv.json", "{ half")\n',
    more: `
tern.command({ id = "try", title = "Try", run = function()
	tern.fs.write((string.gsub(panes.file(0), "[^/]+$", "sheet.css")), sheet)
end })
`,
  });
  const chats = (shot) => JSON.parse(readFileSync(join(root, 'out', 'scene', `${shot}.layout.json`), 'utf8')).elements
    .filter(({ path, visible }) => visible && />div\.chat[^>]*$/.test(path)).length;
  assert.deepEqual([chats('open'), chats('folded')], [1, 0]);
  assert.match(readFileSync(join(root, 'state', 'sheet.css'), 'utf8'), /data:image\/svg/, 'the card is there');
});
