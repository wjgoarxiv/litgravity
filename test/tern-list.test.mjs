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

const RUN = { title: 'signup-page', done: 3, total: 22, skills: ['start-work'], stages: [{ name: 'plan', state: 'done' }, { name: 'work 3/22', state: 'now' }, { name: 'review', state: 'todo' }], next: '4. Show a clear error under each field of the form' };

test('the card says the blocked rows beside the count, and first of all leaves them out where there is no room', { skip, timeout: 120_000 }, (t) => {
  const tool = { name: 'run_command', at: Math.floor(Date.now() / 1000), running: true };
  const states = {
    none: RUN, zero: { ...RUN, blocked: 0 }, null: { ...RUN, blocked: null }, odd: { ...RUN, blocked: 'two' },
    some: { ...RUN, blocked: 18 }, tool: { ...RUN, blocked: 18, tool },
    typed: { ...RUN, blocked: 18, next: null, look: 'turn', waiting: '`lit approve` runs 2 steps · `lit deny` drops them' },
    long: { ...RUN, blocked: 18, next: null, look: 'turn', waiting: 'x'.repeat(70) },
    empty: { title: 'signup-page', done: null, total: null, blocked: 18, next: null },
  };
  const at = Date.now();
  const root = play(t, 'size 1000 700\nready\nplugins run plugin.litgravity.try\nwait 500\n', Object.fromEntries(Object.entries(states).map(([name, over]) => [name, file({ at, ...over })])), { more: `
tern.command({ id = "try", title = "Try", run = function()
	local dir = string.gsub(panes.file(0), "[^/]+$", "")
	local usual = measure.set({ get = function() return nil end })
	-- One sheet at a time: Tern stops a function that draws for too long, which all of them together do on a busy computer.
	for k, name in tern.fs.list(dir) do
		for kind, box in { desk = usual, phone = false } do
			tern.timer(k, function()
				local model = facts.view(facts.read(tern.fs.read(dir .. name)), {}, 0)
				model.box, model.phone = box or nil, not box or nil
				tern.fs.write(dir .. kind .. "-" .. string.gsub(name, "%.json$", ".css"), (card.sheet(":scope", model, "x", {})))
			end)
		end
	end
end })
` });
  const sheets = Object.fromEntries(['desk', 'phone'].flatMap((kind) => Object.keys(states).map((name) => [`${kind}-${name}`, readFileSync(join(root, 'state', `${kind}-${name}.css`), 'utf8')])));
  // The letters of the card's left side: in a wide pane, and in one narrower than the width given with it.
  const said = (name) => {
    const css = sheets[name];
    const letters = (n) => [...new RegExp(`--litgravity-p${n}: url\\("(.*?)"\\);`).exec(css)[1].matchAll(/>([^<>]+)<\/text>/g)].map(([, some]) => some).join(' ');
    const [first, narrow] = [/(?<!\) \{ ):scope \.sf-dock \{ --litgravity-words: var\(--litgravity-p(\d+)\)/, /@container litgravity \(width < (\d+)px\) \{ :scope \.sf-dock \{ --litgravity-words: var\(--litgravity-p(\d+)\)/].map((mark) => mark.exec(css));
    return { wide: letters(first[1]), below: narrow && Number(narrow[1]), narrow: narrow && letters(narrow[2]) };
  };
  for (const name of ['zero', 'null', 'odd']) for (const kind of ['desk', 'phone']) assert.equal(sheets[`${kind}-${name}`], sheets[`${kind}-none`], `${kind}: without blocked rows the card is as before`);
  const { wide: before } = said('desk-none');
  assert.match(before, /4\.Showaclearerr/);
  for (const name of ['some', 'tool']) {
    const { wide, below, narrow } = said(`desk-${name}`);
    assert.match(wide, /18blocked4\.Showaclearerr/, name);
    assert.doesNotMatch(narrow, /blocked/, name);
    assert.match(narrow, /4\.Showaclearerr/, name);
    assert.ok(below > 480 && below <= 772, `${name}: ${below}`);
  }
  assert.equal(said('desk-some').narrow, before);
  assert.match(said('desk-typed').wide, /18blocked/);
  for (const name of ['desk-long', 'desk-empty', 'phone-some', 'phone-typed']) assert.doesNotMatch(sheets[name], /blocked/, name);
});

test('the list says the blocked rows behind the count, and leaves them out before it cuts the name of a chat', { skip, timeout: 120_000 }, (t) => {
  const chat = 'agent-command "FAKE_CHAT"\nblock agent\nplugins expect "Ask"\n';
  const root = play(t, `size 1200 780\nready\ntabs vertical\n${chat}wait 2500\nshot list\nplugins run plugin.litgravity.try\nwait 1500\nshot long\n`, { 4: file({ ...RUN, blocked: 18 }) }, {
    more: `
local own, called = roster.chat, "shop"
roster.chat = function(...)
	local one = own(...)
	one.name = called
	return one
end
tern.command({ id = "try", title = "Try", run = function()
	called = "a chat with a very long name that needs all of the room"
end })
` });
  const row = (shot) => {
    const { elements } = JSON.parse(readFileSync(join(root, 'out', 'scene', `${shot}.layout.json`), 'utf8'));
    return Object.fromEntries(['name', 'count', 'stuck', 'words'].map((part) => [part, elements.find(({ path }) => new RegExp(`>span\\.${part}[^>]*$`).test(path)).rect]));
  };
  const [list, long] = [row('list'), row('long')];
  assert.ok(list.stuck[0] >= list.count[0] + list.count[2] - 1 && list.stuck[2] > 50, `it stands behind the count: ${JSON.stringify(list)}`);
  assert.ok(Math.abs(list.words[1] - list.count[1]) < 1, 'on the same line');
  assert.ok(long.stuck[2] < 1 || long.words[1] >= long.stuck[1] + 17, `it is out of sight: ${JSON.stringify(long)}`);
  assert.ok(long.name[2] > list.name[2]);
});
