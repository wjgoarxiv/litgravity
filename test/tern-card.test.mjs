import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { resolveOnPath } from '../plugin/lib/host-exec.mjs';
import { PLUGIN, ROOT, basePayload, mkdirp, modelStep, runHook, sandbox, turn, workspace } from './helpers.mjs';

// The LIT card and the status line in a real, headless Tern (no window, no daemon, no installed plugin), in the light and the
// dark theme, from files the hooks wrote. TERN_CARD_OUT=<dir> keeps the pictures and the measured times.
const APP = '/Applications/Tern.app/Contents/MacOS/tern';
const TERN = resolveOnPath('tern') ?? (existsSync(APP) ? APP : null);
const FIXTURES = join(ROOT, 'test', 'fixtures', 'tern');
const skip = !TERN && 'no Tern here';

/** The call that started these helpers, as agy hands it to PostToolUse. */
const starts = (...names) => ({
  toolCall: { name: 'invoke_subagent', args: { Subagents: names.map((TypeName) => ({ TypeName, Role: `Task of ${TypeName}` })) } },
  result: names.map((name) => `Created the following subagent:\n${JSON.stringify({ conversationId: `h-${name}` })}`).join('\n'),
});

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
  const knowsRows = (env) => writeFileSync(join(mkdirp(join(env.XDG_STATE_HOME, 'litgravity', 'tern')), 'times.json'), JSON.stringify({ version: 1, kinds: { row: [200, 260, 300, 380, 420] } }));
  chat('helpers', ({ env, plan, say, hook }) => {
    knowsRows(env);
    plan(...ROWS);
    say('lit start plans/signup-page.md');
    hook('post-tool-use', starts('lit-executor', 'qa-runner', 'lit-verifier', 'lit-reviewer'));
  });
  chat('asks', ({ say, reply, hook }) => { say('which format is best?'); reply(2, 'Shall I use CSV?'); hook('stop', { fullyIdle: true }); });
  chat('rest', ({ say, reply, hook }) => { say('lit loop fix it'); reply(2, 'Done.'); hook('stop', { fullyIdle: true }); });
  chat('crew', ({ env, ws, plan, say, hook }) => {
    knowsRows(env);
    plan(...ROWS);
    say('lit start plans/signup-page.md');
    hook('post-tool-use', starts('one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'));
    const helper = (id, event, extra = {}) => runHook(event, basePayload(ws, { conversationId: `h-${id}`, rootConversationId: 'conv-test-0001', ...extra }), env);
    helper('one', 'stop', { fullyIdle: true });
    helper('two', 'post-tool-use', { toolCall: { name: 'read_file', args: {} } });
  });
  // Their prompts were a while ago, so the picture a `lit` prompt shows is gone.
  for (const [name, body] of Object.entries(out)) out[name] = body.replace(/("lit":\{"name":"[^"]+","at":)\d+/, (_, lit) => `${lit}60`);
  out.broken = '{ not json';
  out.odd = JSON.stringify({ ...JSON.parse(out.work), done: 'two', stages: 'none', next: { a: 1 }, tool: 5, helpers: [1, { name: 2 }], skills: { a: 1 }, foot: 1, git: [], look: 'pink' });
  out.old = out.work;
  out.quiet = out.helpers;
  return out;
}

/** The columns of row `y` in a picture where something other than the plain ground is drawn: the first and the last. */
function inked(file, y, from, to) {
  const png = readFileSync(file);
  const width = png.readUInt32BE(16);
  const n = png[25] === 6 ? 4 : 3; // bytes a pixel
  const chunks = [];
  for (let at = 8, size; at < png.length; at += size + 12) {
    size = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') chunks.push(png.subarray(at + 8, at + 8 + size));
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const span = width * n;
  let row = new Uint8Array(span);
  for (let k = 0; k <= y; k++) {
    const [filter, up] = [raw[k * (span + 1)], row];
    row = Uint8Array.from(raw.subarray(k * (span + 1) + 1, (k + 1) * (span + 1)));
    for (let i = 0; i < span; i++) {
      const [left, corner] = i < n ? [0, 0] : [row[i - n], up[i - n]];
      const guess = left + up[i] - corner;
      const [a, b, c] = [left, up[i], corner].map((v) => Math.abs(guess - v));
      row[i] += [0, left, up[i], (left + up[i]) >> 1, a <= b && a <= c ? left : b <= c ? up[i] : corner][filter];
    }
  }
  const drawn = (x) => [0, 1, 2].some((c) => Math.abs(row[x * n + c] - row[from * n + c]) > 12);
  let [first, last] = [from, to];
  while (first < to && !drawn(first)) first++;
  while (last > first && !drawn(last)) last--;
  return [first, last + 1];
}

const ROW = 16.5; // px: the rows touch, as in a terminal; Tern writes a height without its half px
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
  const states = Object.keys(files).filter((name) => !['asks', 'crew'].includes(name)).map((name) => `palette "Seed litgravity ${name}"\nkey Enter\nwait 2500\nshot ${name}\n${['work', 'quiet'].includes(name) ? `wait 1300\nshot ${name}-later\n` : ''}`).join('');
  for (const name of ['card.txt', 'column.txt', 'console.txt']) {
    writeFileSync(join(scenes, name), readFileSync(join(FIXTURES, name), 'utf8').replace('FAKE_CHAT', join(FIXTURES, name === 'console.txt' ? 'console-chat.sh' : 'fake-chat.sh'))
      .replace('STATES\n', `${states}palette "Seed litgravity helpers"\nkey Enter\nwait 2500\n`));
  }
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const show = (dir, from) => {
    const r = spawnSync(TERN, ['plugin', 'test', dir, from, '--out', out], { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  };
  show(plugin, scenes);

  // How high the input's part of each chat stands, from left to right and top to bottom.
  const inputs = (name, scene = 'card') => JSON.parse(readFileSync(join(out, scene, `${name}.layout.json`), 'utf8')).elements
    .filter((e) => e.visible && /\.sf-dock[^>]*$/.test(e.path))
    .sort((a, b) => a.rect[0] - b.rect[0] || a.rect[1] - b.rect[1]).map((e) => Math.round(e.rect[3]));
  for (const theme of ['', '-dark']) {
    const [bare] = inputs(`empty${theme}`);
    // The rows of the card and of the status line with the gaps around them, less the room Tern left above.
    const drawn = (rows, below) => Math.floor(bare + (rows + below) * ROW + GAPS);
    for (const name of ['broken', 'old']) assert.deepEqual(inputs(`${name}${theme}`), [bare], `${name}${theme}: nothing drawn`);
    assert.deepEqual(inputs(`idle${theme}`), [drawn(5, 2)], `idle${theme}`);
    assert.deepEqual(inputs(`rest${theme}`), [drawn(5, 3)], `rest${theme}`);
    assert.deepEqual(inputs(`odd${theme}`), [drawn(5, 2)], `odd${theme}`);
    for (const name of ['work', 'turn', 'done', 'paused', 'review']) assert.deepEqual(inputs(`${name}${theme}`), [drawn(5, 3)], `${name}${theme}`);
    const moves = (name) => !readFileSync(join(out, 'card', `${name}${theme}.png`)).equals(readFileSync(join(out, 'card', `${name}-later${theme}.png`)));
    assert.deepEqual([moves('work'), moves('quiet')], [true, false], 'the card moves while agy works, and holds still after half an hour without news');
    assert.deepEqual(inputs(`quiet${theme}`), [drawn(8, 3)], 'its facts stay');
    assert.deepEqual(inputs(`helpers${theme}`), [drawn(8, 3)], 'three helper rows, the rest is counted');
    assert.deepEqual(inputs(`second${theme}`), [drawn(8, 3), bare], 'a chat without a file has no card, and the other keeps its own');
    const two = [drawn(8, 3), drawn(5, 3)];
    for (const name of ['two', 'from-the-first', 'from-the-shell']) assert.deepEqual(inputs(`${name}${theme}`), two, `${name}${theme}: the focus moves nothing`);
    assert.deepEqual(inputs(`low${theme}`), [drawn(1, 1), drawn(1, 1)], 'a low chat keeps one row above and one below');
    const [usual, large] = ['usual', 'large'].map((name) => inputs(`${name}${theme}`));
    assert.ok(usual.every((high, k) => Math.abs(large[k] - (high * 15) / 13) <= 2), `${theme}: the card grows with the font like the input, but ${usual} became ${large}`);
    assert.deepEqual(inputs(`column${theme}`, 'column'), [bare, bare, drawn(5, 3)], 'chats nothing tells apart have no card');
    for (const name of ['wide', 'narrow', 'large']) {
      const picture = join(out, 'console', `${name}${theme}.png`);
      const { elements, viewport } = JSON.parse(readFileSync(join(out, 'console', `${name}${theme}.layout.json`), 'utf8'));
      const rect = (path) => elements.find((e) => e.visible && path.test(e.path)).rect;
      const [[x, y, wide], input] = [rect(/\.sf-dock[^>]*$/), rect(/\.sf-dock[^>]*>.*div\.sf\.sf-row[^>]*$/)];
      const by = readFileSync(picture).readUInt32BE(16) / viewport.width;
      const card = inked(picture, Math.round((y + 50) * by), Math.round((x + 1) * by), Math.round((x + wide + 2) * by)).map((edge) => edge / by);
      const want = [input[0], input[0] + input[2]];
      assert.ok(card.every((edge, k) => Math.abs(edge - want[k]) <= 3), `${name}${theme}: in Console the card runs from ${card} but the input from ${want}`);
    }
  }

  // A chat without a prompt has the LIT picture above its card, before any hook ran; a lit prompt shows it for a moment.
  const [first, panesNew, sheetNew] = ['first', 'panes-new', 'new.css'].map((name) => join(root, name));
  cpSync(join(PLUGIN, 'tern'), first, { recursive: true });
  mkdirSync(panesNew);
  const asks = join(root, 'who-new');
  // It keeps the last sheet with a chat without a prompt in it.
  writeFileSync(asks, `#!/bin/sh\ngrep -q '>litgravityv9.9.9<' '${sheetNew}' && cp '${sheetNew}' '${sheetNew}.kept'\necho '{"clients":[{"kind":"remote","identity":{"hops":[{"method":"local"}]}}]}'\n`);
  chmodSync(asks, 0o755);
  spawnSync(asks); // macOS checks a new program for up to a second when it first starts, and a scene's clock runs faster than that
  writeFileSync(join(first, 'config.json'), JSON.stringify({ dir: panesNew, release: '9.9.9', phone: sheetNew, tern: asks }));
  const lit = JSON.parse(files.work);
  writeFileSync(join(root, 'began.json'), JSON.stringify({ ...lit, at: 'NOW000', lit: { ...lit.lit, at: 'NOW' } }).replaceAll(/"(NOW0*)"/g, '$1'));
  writeFileSync(join(root, 'began.sh'), `[ -n "$1" ] || exec rm '${panesNew}/4.json'\nsed "s/NOW/$(($(date +%s) - $1))/g" '${root}/began.json' > '${panesNew}/4.json'\n`);
  const step = (dir, name) => {
    const scene = join(root, `${name}.txt`);
    writeFileSync(scene, readFileSync(join(FIXTURES, `${name}.txt`), 'utf8').replaceAll('FAKE_CHAT', join(FIXTURES, 'fake-chat.sh')).replaceAll('BEGAN', join(root, 'began.sh')));
    show(dir, scene);
  };
  step(first, 'new');
  const PICTURE = { start: 14 * 8 + 2 * ROW + 8, began: 12 * 8 + Math.ceil(ROW) + 8 }; // rows of pixels, the words under them, the gap
  for (const theme of ['', '-dark']) {
    const [bare] = inputs(`empty${theme}`);
    const drawn = (rows, below) => Math.floor(bare + (rows + below) * ROW + GAPS);
    const high = (name) => inputs(`${name}${theme}`, 'new').at(-1) - PICTURE.start;
    assert.deepEqual([high('new'), high('new-narrow'), high('new-low') + PICTURE.start], [drawn(5, 2), drawn(5, 2), drawn(5, 2)], `${theme}: a low window has no room for the picture`);
    assert.deepEqual([high('began') + PICTURE.start - PICTURE.began, high('after') + PICTURE.start], [drawn(5, 3), drawn(5, 3)], `${theme}: it stays for a moment`);
    assert.equal(high('other') + PICTURE.start, bare - 24, 'the empty chat of another program is left alone; Tern leaves no room above its input');
  }

  // The phone. First this computer writes the sheet for its two chats; `who` stands in for the command the plugin asks who
  // is connected, and says a phone is. Then a phone shows them from that sheet and nothing else.
  const [desk, panes, who, sheet] = ['desk', 'panes', 'who', 'phone.css'].map((name) => join(root, name));
  cpSync(join(PLUGIN, 'tern'), desk, { recursive: true });
  mkdirSync(panes);
  for (const [pane, name] of [[4, 'helpers'], [6, 'work'], [8, 'broken']]) writeFileSync(join(panes, `${pane}.json`), files[name]);
  writeFileSync(who, `#!/bin/sh\necho "$@" >> '${who}.log'\necho '{"clients":[{"kind":"remote","identity":{"hops":[{"method":"local"}]}}]}'\n`);
  chmodSync(who, 0o755);
  spawnSync(who);
  writeFileSync(join(desk, 'config.json'), JSON.stringify({ dir: panes, phone: sheet, tern: who }));
  const play = (dir, name) => {
    const scene = join(root, `${name}.txt`);
    writeFileSync(scene, readFileSync(join(FIXTURES, `${name}.txt`), 'utf8').replace('FAKE_CHAT', join(FIXTURES, 'fake-chat.sh')));
    show(dir, scene);
  };
  play(desk, 'phone-sheet');
  assert.ok(readFileSync(`${who}.log`, 'utf8').split('plugin reload litgravity-phone\n').length > 2, 'each change goes out at once, and only the small plugin starts again');
  const css = readFileSync(sheet, 'utf8');
  assert.ok(css.length < 60 * 1024, `the sheet goes over the phone's line, so it stays small: ${css.length}`);
  assert.match(css, /26%/, 'the context comes from the chat\'s own input');
  assert.match(css, /2h10m[^]*3d6h/, 'and so does the time until each limit starts anew');
  const phone = join(root, 'phone');
  cpSync(join(PLUGIN, 'tern-phone'), phone, { recursive: true });
  cpSync(sheet, join(phone, 'phone.css'));
  play(phone, 'phone');
  for (const theme of ['', '-dark']) {
    const [none] = inputs(`none${theme}`, 'phone');
    // The stages and the status line have a row more there, and Tern leaves 8 px that a wide window does not.
    const drawn = (rows, below) => [Math.floor(none + (rows + below) * ROW + 14 + 6 + 8)];
    assert.deepEqual(inputs(`phone${theme}`, 'phone'), drawn(10, 4), `phone${theme}: the chat in front has its card, with a row for the time that is left`);
    assert.deepEqual(inputs(`typing${theme}`, 'phone'), drawn(1, 1), `typing${theme}: over the keyboard one row of each is left`);
    assert.deepEqual(inputs(`second${theme}`, 'phone'), drawn(6, 4), `second${theme}: the next chat has its own`);
  }

  cpSync(`${sheetNew}.kept`, join(phone, 'phone.css'));
  step(phone, 'phone-new');
  assert.ok(inputs('new', 'phone-new')[0] > PICTURE.start + 7 * ROW, 'a phone shows the picture of a new chat');

  const took = JSON.parse(readFileSync(join(state, 'measured.txt'), 'utf8'));
  if (process.env.TERN_CARD_OUT) writeFileSync(join(out, 'measured.json'), JSON.stringify(took));
  assert.ok(took.same.median > 0 && took.same.median < 5 && took.changed.median < 25, `one look stays below Tern's 50 ms: ${JSON.stringify(took)}`);
});

test('the status line stands below the input, with a tray too, and is one row about the input\'s middle where the pane has room', { skip, timeout: 180_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'lgl-'));
  const [state, plugin] = ['state', 'plugin'].map((name) => join(root, name));
  const out = process.env.TERN_CARD_OUT || join(root, 'out');
  cpSync(join(PLUGIN, 'tern'), plugin, { recursive: true });
  mkdirSync(state);
  writeFileSync(join(plugin, 'config.json'), JSON.stringify({ dir: state, release: '9.9.9' }));
  // The last fact ends with a wide letter, so the end of the ink is the end of the row.
  writeFileSync(join(state, '4.json'), JSON.stringify({ version: 1, at: Date.now(), look: 'paused', state: 'PAUSED', title: 'signup-page', done: 1, total: 3, next: '3. Show an error', last: 'lit start plans/signup-page.md', model: 'Gemini 3.8 Flash thinking hi', git: 'feat/signup-page-with-a-form', release: '9.9.9', stages: [{ name: 'plan', state: 'done' }, { name: 'work 1/3', state: 'now' }], skills: ['start-work'] }));
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const play = (name, from, words) => {
    const scene = join(root, `${name}.txt`);
    writeFileSync(scene, Object.entries(words).reduce((text, [word, value]) => text.replace(word, value), readFileSync(join(FIXTURES, from), 'utf8')));
    const r = spawnSync(TERN, ['plugin', 'test', plugin, scene, '--out', out], { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  };
  /** Where things stand in a shot: so many `rows` below the input, and the two ends of what is drawn in the `card`, the `facts` and the `last` request. */
  const look = (scene, shot, zoom = 1) => {
    const picture = join(out, scene, `${shot}.png`);
    const { elements, viewport } = JSON.parse(readFileSync(join(out, scene, `${shot}.layout.json`), 'utf8'));
    const rect = (path) => elements.find((e) => e.visible && path.test(e.path)).rect;
    // In Console the input's box is the row inside of its part, which is as wide as the pane.
    const [pane, dock, part, line] = [/>div\.tn-body$/, /\.sf-dock[^>]*$/, /\.sf-dock[^>]*>div\.sf\.sf-col[^>]*>div\.sf\.sf-col[^>]*$/, /\.sf-dock[^>]*>div\.sf\.sf-col[^>]*>div\.sf\.sf-col[^>]*>div\.sf\.sf-row[^>]*$/].map(rect);
    const input = part[2] < dock[2] ? part : line;
    const by = readFileSync(picture).readUInt32BE(16) / viewport.width;
    const ends = (y) => inked(picture, Math.round(y * by), Math.round((pane[0] + 4) * by), Math.round((pane[0] + pane[2] - 4) * by)).map((x) => x / by);
    // Under the rows Tern leaves up to 10 px, and over them there are 10 of gaps.
    const rows = Math.max(0, Math.round(((dock[1] + dock[3] - input[1] - input[3]) / zoom - 16) / ROW));
    const top = dock[1] + dock[3] - rows * ROW * zoom;
    return { pane: [pane[0], pane[0] + pane[2]], middle: input[0] + input[2] / 2, rows, facts: () => ends(top + 9 * zoom), last: () => ends(top + ((rows - 1) * ROW + 8.5) * zoom), card: () => ends(dock[1] + 60 * zoom) };
  };
  const middle = ([from, to]) => (from + to) / 2;
  const chat = join(FIXTURES, 'tray-chat.sh');
  play('tray', 'line.txt', { FAKE_CHAT: chat });
  play('bare', 'line.txt', { FAKE_CHAT: `${chat} bare` });
  const all = ['tray', 'bare'].flatMap((scene) => ['', '-dark'].map((theme) => [scene, theme]));
  const shots = [['wide', 2], ['narrow', 3], ['low', 1], ['console', 2], ['large', 2, 18 / 13]];
  const rows = shots.flatMap(([shot, want, zoom]) => all.map(([scene, theme]) => [`${scene} ${shot}${theme}`, look(scene, `${shot}${theme}`, zoom).rows, want]));
  assert.deepEqual(rows.map(([name, high]) => `${name} ${high}`), rows.map(([name, , want]) => `${name} ${want}`), 'so many rows stand below the input');
  let long = 0;
  for (const [shot, zoom] of [['wide', 1], ['console', 1], ['large', 18 / 13]]) {
    for (const scene of ['tray', 'bare']) {
      const [name, seen] = [`${scene} ${shot}`, look(scene, shot, zoom)];
      const [{ pane, middle: input }, facts, last] = [seen, seen.facts(), seen.last()];
      assert.ok(Math.abs(middle(facts) - input) <= 2, `${name}: the facts run from ${facts}, but the input's middle is ${input}`);
      assert.ok(facts[0] - pane[0] >= 16 * zoom - 1 && pane[1] - facts[1] >= 16 * zoom - 1, `${name}: ${facts} in ${pane}`);
      assert.ok(last[0] >= facts[0] - 1 && last[0] - facts[0] <= 8 * zoom, `${name}: the last request begins at ${last[0]}, the facts at ${facts[0]}`);
      if (shot === 'wide') long = facts[1] - facts[0];
    }
  }
  assert.ok(long > 1040, `they need more than any input is wide: ${long}`);
  const narrow = look('tray', 'narrow');
  const [card, facts] = [narrow.card(), narrow.facts()];
  assert.ok(Math.abs(facts[0] - card[0]) <= 1, `two rows begin at ${facts[0]}, the card at ${card[0]}`);

  // Beside the pane there are 2 px of the window.
  const least = Math.ceil(long) + 2 * 16 + 2;
  play('edge', 'line-edge.txt', { FAKE_CHAT: chat, ROOM: least + 2, LESS: least - 4 });
  const [room, less] = ['room', 'less'].map((shot) => look('edge', shot));
  assert.deepEqual([room.rows, less.rows], [2, 3], 'one row from the pane on that leaves 16 px free at both ends');
  const [from, to] = room.facts();
  assert.ok(Math.abs(to - from - long) <= 1, `and no letter of it is cut or faded: ${from} to ${to}`);
});

/** Every picture of a sheet as the SVG a browser reads. */
const picturesOf = (sheet) => [...sheet.matchAll(/url\("data:image\/svg\+xml,([^"]*)"\)/g)].map(([, svg]) => decodeURIComponent(svg));
/** Wrong when a tag is left open or a name of a font got out of its quotes. */
function wellFormed(svg) {
  const open = [];
  const rest = svg.replace(/<(\/?)([a-zA-Z]+)((?:\s[\w:-]+='[^'<]*')*)(\/?)>/g, (_, end, name, __, alone) => {
    if (end) assert.equal(open.pop(), name);
    else if (!alone) open.push(name);
    return '';
  });
  assert.deepEqual([open, /[<>]|&(?!(?:amp|lt|gt|quot);)/.test(rest)], [[], false], svg.slice(0, 300));
}

test('the card and the status line take the font of the user\'s terminal, and each letter stands on its cell in every font', { skip, timeout: 120_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'lgf-'));
  const [state, plugin, out] = ['state', 'plugin', 'out'].map((name) => join(root, name));
  cpSync(join(PLUGIN, 'tern'), plugin, { recursive: true });
  mkdirSync(state);
  writeFileSync(join(plugin, 'config.json'), JSON.stringify({ dir: state, release: '9.9.9' }));
  const words = '3. 각 칸 a->b ⚡🔥 오';
  const at = Date.now();
  writeFileSync(join(state, '4.json'), JSON.stringify({ version: 1, at, look: 'paused', state: 'PAUSED', title: 'signup-page', done: 1, total: 3, next: words, last: '오류 고치기', model: 'M', git: 'main', stages: [{ name: 'plan', state: 'done' }, { name: 'work 1/3', state: 'now' }, { name: 'done', state: 'todo' }], skills: ['start-work'] }));
  // The sheets as Tern gets them, by the font that is set.
  const ODD = 'No "such" <font> & \'x\' (1), \\) #%, Courier New';
  const window = join(plugin, 'window.luau');
  writeFileSync(window, `${readFileSync(window, 'utf8').replaceAll('tern.css(', 'kept(').replace('local tern = require("tern")\n', `local tern = require("tern")
local now = "none"
local function kept(name: string, css: string)
	tern.fs.write(string.format("${state}/%s-%s.css", now, name), css)
	tern.css(name, css)
end
`)}\n${Object.entries({ one: 'Menlo', two: 'Courier New', odd: ODD }).map(([id, font]) => `tern.command({ id = "font-${id}", title = "Font ${id}", run = function(cx)
	now = "${id}"
	cx.settings:set_many({ font_family = ${JSON.stringify(font)} })
end })`).join('\n')}\n`);
  const scene = join(root, 'font.txt');
  writeFileSync(scene, readFileSync(join(FIXTURES, 'font.txt'), 'utf8').replace('FAKE_CHAT', join(FIXTURES, 'fake-chat.sh')));
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const r = spawnSync(TERN, ['plugin', 'test', plugin, scene, '--out', out], { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout + r.stderr, /style sheet has errors/);

  const sheet = (font, name = 'litgravity-chats') => readFileSync(join(state, `${font}-${name}.css`), 'utf8');
  const faces = { one: '&quot;Menlo&quot;, ', two: '&quot;Courier New&quot;, ', odd: '&quot;No such &lt;font&gt; &amp; x (1)&quot;, &quot;) #%&quot;, &quot;Courier New&quot;, ' };
  for (const [font, face] of Object.entries(faces)) {
    for (const name of ['chats', 'dark-warm-still', 'light-warm-still']) {
      const pictures = picturesOf(sheet(font, `litgravity-${name}`));
      assert.ok(pictures.length > 0 && pictures.every((svg) => svg.includes(` font-family='${face}Ioskeley Mono Term, `)), `${font} ${name}: every picture is in the font that is set`);
      pictures.forEach(wellFormed);
    }
  }
  // Live text over a chat has the terminal's font from Tern itself. The sidebar has no such font there, so it is told.
  const text = (name) => readFileSync(join(PLUGIN, 'tern', name), 'utf8');
  for (const name of readdirSync(join(PLUGIN, 'tern'))) assert.doesNotMatch(text(name).replace('--litgravity-font: "%s", var(--mono);', '').replaceAll(name === 'crew.css' ? 'var(--litgravity-font, var(--mono))' : 'var(--tv-font, var(--mono))', ''), /var\(--(mono|tv-font)\b/, name);
  assert.deepEqual(['one', 'two', 'odd'].map((font) => sheet(font, 'litgravity-font')), ['"Menlo"', '"Courier New"', '"No such <font> & x (1)", ") #%", "Courier New"'].map((face) => `html { --litgravity-font: ${face}, var(--mono); }`));
  const listed = (font) => JSON.parse(readFileSync(join(out, 'font', `${font}.layout.json`), 'utf8')).elements.find(({ path }) => /^aside#sidebar.*>span\.lit$/.test(path)).fontFamily;
  assert.deepEqual(['one', 'two'].map((font) => listed(font).split(',')[0].replaceAll('"', '')), ['Menlo', 'Courier New'], 'the list in the sidebar is in that font too');
  const png = (name) => readFileSync(join(out, 'font', `${name}.png`));
  assert.equal(png('two').equals(png('one')), false, 'another font is another picture');
  assert.ok(png('odd').equals(png('two')), 'of a list the first font that is there is taken, whatever stands before it');

  // The words of the next task, letter by letter: Hangul and an emoji are two cells wide, and no two letters become one.
  const [cells] = picturesOf(sheet('one')).flatMap((svg) => [...svg.matchAll(/<text y='[^']+' x='([\d ]+)' [^>]*>([^<]+)<\/text>/g)])
    .map(([, x, letters]) => [x.split(' ').map(Number), [...letters.replaceAll('&gt;', '>')]]).filter(([, letters]) => letters.join('').startsWith('3.각'));
  const from = cells[0][0];
  const want = [];
  let cell = 0;
  for (const letter of words) {
    if (letter !== ' ') want.push([letter, cell]);
    cell += /[가-힣⚡🔥]/u.test(letter) ? 2 : 1;
  }
  assert.deepEqual(cells[1].map((letter, k) => [letter, cells[0][k] - from]), want);
  for (const svg of picturesOf(sheet('one'))) {
    assert.match(svg, / scale\(7\.8\)' font-size='1\.6667'>/, 'a cell is 7.8 px wide, and a letter 13 px high');
    for (const [, x, letters] of svg.matchAll(/<text y='[^']+' x='([^']+)' [^>]*>([^<]+)<\/text>/g)) {
      assert.equal(x.split(' ').length, [...letters.replace(/&\w+;/g, '&')].length, `each letter has its place: ${letters}`);
      assert.ok(x.split(' ').every((one) => Number.isInteger(Number(one))), `and it is a whole cell: ${x}`);
    }
    // Two cells that only touch leave a line of one px between them at some sizes, so one reaches under the other.
    const sides = [...svg.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v([\d.]+)h-\3z/g)].map(([, left, top, long, tall]) => ({ left: Number(left), right: Number(left) + Number(long), row: `${top} ${tall}` }));
    for (const one of sides) assert.ok(!sides.some((next) => next.row === one.row && Math.abs(next.left - one.right) < 0.01), `a seam behind cell ${one.right} of row ${one.row}`);
  }
});

/**
 * Runs a scene about the list in the sidebar. `states`: pane file by pane; `chats`: what runs in place of each word of the scene.
 * `change` may write to the test's folder, in which the copy of the plugin is `plugin`.
 * Answers with what stands in the sidebar at a shot: the last part of each path that `mark` fits. The scene itself checks the words.
 */
function sidebar(scene, states, chats, change = () => {}) {
  const root = mkdtempSync(join(tmpdir(), 'lgc-'));
  const [state, plugin, out] = ['state', 'plugin', 'out'].map((name) => join(root, name));
  cpSync(join(PLUGIN, 'tern'), plugin, { recursive: true });
  writeFileSync(join(plugin, 'config.json'), JSON.stringify({ dir: state }));
  mkdirSync(state);
  for (const [pane, body] of Object.entries(states)) writeFileSync(join(state, `${pane}.json`), body);
  change(root);
  let text = readFileSync(join(FIXTURES, `${scene}.txt`), 'utf8');
  for (const [word, [name, line, ...args]] of Object.entries(chats)) {
    const file = join(root, name);
    writeFileSync(file, `#!/bin/sh\n${line}\nexec '${join(FIXTURES, 'fake-chat.sh')}' ${args.join(' ')}\n`);
    chmodSync(file, 0o755);
    text = text.replaceAll(word, file);
  }
  const file = join(root, `${scene}.txt`);
  writeFileSync(file, text);
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const kept = process.env.TERN_CARD_OUT || out;
  const r = spawnSync(TERN, ['plugin', 'test', plugin, file, '--out', kept], { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const found = (shot, mark) => JSON.parse(readFileSync(join(kept, scene, `${shot}.layout.json`), 'utf8')).elements
    .filter(({ path, visible }) => visible && path.startsWith('aside#sidebar') && mark.test(path));
  return {
    seen: (shot, mark) => found(shot, mark).map(({ path }) => path.split('>').at(-1).replace(/^.*?div\./, '')),
  };
}
const CHAT = />div\.chat[^>]*$/;

test('the sidebar lists the agy chats of every tab with their helpers, folds, and leads to a chat', { skip, timeout: 120_000 }, () => {
  const files = hookFiles();
  // A shell and a chat in each tab: the chats are the panes 4, 8, 12 and 16.
  const { seen } = sidebar('crew', { 4: files.crew, 8: files.asks, 12: files.rest }, {
    WORKING_CHAT: ['works', "printf '\\033]9;4;3\\007'"], FAKE_CHAT: ['plain', ''], NEW_CHAT: ['agy', '', 'Antigravity'],
  });
  assert.deepEqual(seen('list', CHAT), ['chat.ask', 'chat.work', 'chat.rest', 'chat.rest.here'], 'who waits for you comes first, and a new chat is there too');
  assert.deepEqual([/>div\.helper\.works$/, />div\.helper\.back$/, />div\.more$/, />span\.who$/, />span\.usual$/].map((mark) => seen('list', mark).length), [6, 0, 1, 6, 1], 'who works comes first, and the rest is a number');
  assert.deepEqual(seen('jumped', CHAT), ['chat.ask.here', 'chat.work', 'chat.rest', 'chat.rest'], 'a click goes to the chat');
  assert.deepEqual([seen('folded', CHAT).length, seen('folded', />button\.head$/).length], [0, 1]);
  assert.equal(seen('open', CHAT).length, 4);
});

test('the list says what a chat asks, since when it waits or is finished and how full it is, leads to the next in need, and keeps its marks over a reload', { skip, timeout: 120_000 }, () => {
  const files = hookFiles();
  const past = (name, minutes) => JSON.stringify({ ...JSON.parse(files[name]), at: Date.now() - minutes * 60_000 });
  const { seen } = sidebar('needs', { 4: files.rest, 8: files.rest, 12: past('asks', 12), 16: files.rest }, {
    DONE_CHAT: ['done', 'export THEN=0'],
    FAILED_CHAT: ['failed', 'export THEN=2'],
    ASKING_CHAT: ['asking', "export SAID='The parser is ready. **Shall I use `CSV` for the export?** I wait.'"],
    FULL_CHAT: ['full', 'export USED=91'],
  });
  const NEEDS = ['chat.ask', 'chat.failed', 'chat.done', 'chat.rest.here'];
  assert.deepEqual(seen('needs', CHAT), NEEDS);
  const where = (shot, part) => seen(shot, new RegExp(`>div\\.chat[^>]*>button\\.row>span\\.${part}$`)).length;
  assert.equal(seen('needs', /\.ask>div\.line>span\.says$/).length, 1);
  assert.deepEqual([where('needs', 'time'), where('needs', 'full')], [3, 1], 'a chat at rest has no time, and only a nearly full one says so');
  assert.deepEqual(seen('reloaded', CHAT), NEEDS, 'the marks live on');
  assert.equal(where('reloaded', 'time'), 3);
  assert.deepEqual(seen('next', CHAT), ['chat.ask.here', 'chat.failed', 'chat.done', 'chat.rest']);
  assert.deepEqual(seen('after', CHAT), ['chat.ask', 'chat.done', 'chat.rest.here', 'chat.rest'], 'a failure that was seen is no longer in need');
});

test('a list that cannot be drawn leaves, and is tried once more after a minute', { skip, timeout: 120_000 }, () => {
  const { work } = hookFiles();
  const { seen } = sidebar('broken', { 4: work }, { WORKING_CHAT: ['works', "printf '\\033]9;4;3\\007'"] }, (root) => {
    writeFileSync(join(root, 'whole.json'), work);
    writeFileSync(join(root, 'broken.json'), JSON.stringify({ ...JSON.parse(work), title: 'broken' }));
    const file = join(root, 'plugin', 'crew.luau');
    const code = readFileSync(file, 'utf8');
    const from = 'local function chat(parent, one)\n'; // so it breaks off in the middle of a drawing
    assert.ok(code.includes(from));
    writeFileSync(file, code.replace(from, `${from}\tif string.find(one.says or "", "broken") then\n\t\terror("no picture")\n\tend\n`));
  });
  assert.deepEqual(['whole', 'gone', 'back', 'away'].map((shot) => seen(shot, CHAT).length), [1, 0, 1, 0]);
});
