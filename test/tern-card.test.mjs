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
    const drawn = (rows, below) => bare + (rows + below) * ROW + GAPS;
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
      const card = inked(picture, Math.round((y + 50) * by), Math.round((x + 1) * by), Math.round((x + wide - 1) * by) - 1).map((edge) => edge / by);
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
  writeFileSync(asks, `#!/bin/sh\ngrep -q 'LIT · antigravity' '${sheetNew}' && cp '${sheetNew}' '${sheetNew}.kept'\necho '{"clients":[{"kind":"remote","identity":{"hops":[{"method":"local"}]}}]}'\n`);
  chmodSync(asks, 0o755);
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
  const PICTURE = { start: 14 * 8 + 15 + 21 + 8, began: 12 * 8 + 15 + 5 + 8 }; // rows of pixels, the words under them, the gap
  for (const theme of ['', '-dark']) {
    const [bare] = inputs(`empty${theme}`);
    const drawn = (rows, below) => bare + (rows + below) * ROW + GAPS;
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
    const drawn = (rows, below) => [none + (rows + below) * ROW + 14 + 6 + 8];
    assert.deepEqual(inputs(`phone${theme}`, 'phone'), drawn(10, 4), `phone${theme}: the chat in front has its card, with a row for the time that is left`);
    assert.deepEqual(inputs(`typing${theme}`, 'phone'), drawn(1, 1), `typing${theme}: over the keyboard one row of each is left`);
    assert.deepEqual(inputs(`second${theme}`, 'phone'), drawn(6, 4), `second${theme}: the next chat has its own`);
  }

  cpSync(`${sheetNew}.kept`, join(phone, 'phone.css'));
  step(phone, 'phone-new');
  assert.ok(inputs('new', 'phone-new')[0] > PICTURE.start + 200, 'a phone shows the picture of a new chat');

  const took = JSON.parse(readFileSync(join(state, 'measured.txt'), 'utf8'));
  if (process.env.TERN_CARD_OUT) writeFileSync(join(out, 'measured.json'), JSON.stringify(took));
  assert.ok(took.same.median > 0 && took.same.median < 5 && took.changed.median < 25, `one look stays below Tern's 50 ms: ${JSON.stringify(took)}`);
});

test('the sidebar lists the agy chats of every tab with their helpers, folds, and leads to a chat', { skip, timeout: 120_000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'lgc-'));
  const [state, plugin, out] = ['state', 'plugin', 'out'].map((name) => join(root, name));
  cpSync(join(PLUGIN, 'tern'), plugin, { recursive: true });
  writeFileSync(join(plugin, 'config.json'), JSON.stringify({ dir: state }));
  mkdirSync(state);
  const files = hookFiles();
  // A shell and a chat in each tab: the chats are the panes 4, 8, 12 and 16.
  for (const [pane, name] of [[4, 'crew'], [8, 'asks'], [12, 'rest']]) writeFileSync(join(state, `${pane}.json`), files[name]);
  const program = (name, line, ...args) => {
    const file = join(root, name);
    writeFileSync(file, `#!/bin/sh\n${line}\nexec '${join(FIXTURES, 'fake-chat.sh')}' ${args.join(' ')}\n`);
    chmodSync(file, 0o755);
    return file;
  };
  const scene = join(root, 'crew.txt');
  writeFileSync(scene, readFileSync(join(FIXTURES, 'crew.txt'), 'utf8').replace('WORKING_CHAT', program('works', "printf '\\033]9;4;3\\007'")).replace('FAKE_CHAT', join(FIXTURES, 'fake-chat.sh')).replace('NEW_CHAT', program('agy', '', 'Antigravity')));
  const { TERN_PANE, TERN_PANE_SOCKET, TERN_WINDOW_KEY, ...env } = process.env;
  const kept = process.env.TERN_CARD_OUT || out;
  const r = spawnSync(TERN, ['plugin', 'test', plugin, scene, '--out', kept], { cwd: root, encoding: 'utf8', env: { ...env, HOME: root, TERN_CONFIG_DIR: join(root, 'c'), TERN_DAEMON_SOCKET: join(root, 'd.sock') } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const seen = (shot, mark) => JSON.parse(readFileSync(join(kept, 'crew', `${shot}.layout.json`), 'utf8')).elements
    .filter(({ path, visible }) => visible && path.startsWith('aside#sidebar') && mark.test(path)).map(({ path }) => path.split('>').at(-1).replace(/^.*?div\./, ''));
  const CHAT = />div\.chat[^>]*$/;
  assert.deepEqual(seen('list', CHAT), ['chat.ask', 'chat.work', 'chat.rest', 'chat.rest.here'], 'who waits for you comes first, and a new chat is there too');
  assert.deepEqual([/>div\.helper\.works$/, />div\.helper\.back$/, />div\.more$/, />span\.who$/, />span\.usual$/].map((mark) => seen('list', mark).length), [6, 0, 1, 6, 1], 'who works comes first, and the rest is a number');
  assert.deepEqual(seen('jumped', CHAT), ['chat.ask.here', 'chat.work', 'chat.rest', 'chat.rest'], 'a click goes to the chat');
  assert.deepEqual([seen('folded', CHAT).length, seen('folded', />button\.head$/).length], [0, 1]);
  assert.equal(seen('open', CHAT).length, 4);
});
