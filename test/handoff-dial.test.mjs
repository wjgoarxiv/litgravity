import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';
import { DIAL_STOPS, dialDigit, dialMove, makeCards, parseHandoff, plainDial } from '../lib/cards.mjs';
import { install, update } from '../lib/install.mjs';
import { uninstall } from '../lib/uninstall.mjs';
import { doctor } from '../lib/doctor.mjs';
import { paths } from '../lib/paths.mjs';
import { parse } from '../lib/args.mjs';
import { QUESTIONS } from '../lib/agent-guide.mjs';
import { autoHandoffState, readUserAutoHandoff } from '../plugin/hooks/lib/context-pressure.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { renderStatus } from '../plugin/hud/render.mjs';
import { displayWidth } from '../plugin/hooks/lib/rewind/gauge.mjs';
import { ROOT, basePayload, collect, injected, runHook, sandbox, turn, walk, workspace } from './helpers.mjs';

// The install's auto-handoff dial: the card and its keys, the install flow around it, and the one reader every part of
// the product asks for the threshold (environment, then the folder's typed setting, then the user default, then off).

const CLI = join(ROOT, 'bin', 'litgravity.mjs');
const COLOUR = { TERM: 'xterm-256color', COLORTERM: 'truecolor', LANG: 'en_US.UTF-8', LITGRAVITY_HUD_GLYPHS: 'square' };
const [UP, DOWN, LEFT, RIGHT, ENTER, CTRL_C] = ['\x1b[A', '\x1b[B', '\x1b[D', '\x1b[C', '\r', '\x03'];
const bare = (text) => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replaceAll('\r', '');
const CARD = { tag: 'LIT 1/3', title: 'Auto handoff', note: 'When the chat fills up, LIT writes a handoff note so nothing is lost. At how much context?', honest: 'agy cannot compact a chat from a plugin. At this point LIT writes the note and tells you to open a fresh conversation, which picks it up.', brief: { note: 'At how much context should LIT write a handoff note?', honest: 'agy cannot compact: you open a fresh chat.' }, good: 40, start: null };

function desk({ columns = 90, rows = 40, env = COLOUR } = {}) {
  const stdin = new PassThrough();
  stdin.isTTY = true;
  const raws = [];
  stdin.setRawMode = (on) => raws.push(on);
  const stdout = new EventEmitter();
  const out = [];
  Object.assign(stdout, { isTTY: true, columns, rows, write: (chunk) => out.push(chunk) });
  const host = new EventEmitter();
  Object.assign(host, { pid: 9, platform: 'linux', kill: () => {} });
  const cards = makeCards({ env, stdin, stdout, host, settleMs: 1 });
  return { stdin, stdout, raws, cards, out, text: () => bare(out.join('')), card: () => bare(out.filter((c) => c.includes('Enter')).at(-1) ?? '').split('\n').filter(Boolean) };
}

// Types `keys` into one dial; `still` when nothing has answered it.
async function dial(d, keys, card = CARD) {
  const answer = d.cards.dial(card).then((value) => ({ value }), (err) => ({ stopped: err.message }));
  await pause(15);
  for (const key of keys) {
    d.stdin.write(key);
    await pause(4);
  }
  return Promise.race([answer, pause(500, { still: true })]);
}

test('the dial starts where it is told, keeps the value on Enter, and folds into one row', async () => {
  for (const [start, want, row] of [[80, 80, /^ ✓ Auto handoff +80%$/], [null, null, /^ ✓ Auto handoff +off$/], [35, 35, /^ ✓ Auto handoff +35%$/]]) {
    const d = desk();
    assert.equal((await dial(d, [ENTER], { ...CARD, start })).value, want);
    assert.match(d.text().trimEnd().split('\n').at(-1), row);
    assert.deepEqual(d.raws, [true, false]);
    assert.ok(d.stdin.isPaused());
    assert.equal(d.stdin.listenerCount('keypress'), 0);
  }
});

test('keys: ←/→ move 5 points over off and 10..95, ↑/↓ move 1, digits type a percent, o turns off, and the ends clamp', async () => {
  const cases = [
    [80, [LEFT, ENTER], 75], [80, [RIGHT, ENTER], 85], [80, [UP, ENTER], 81], [80, [DOWN, ENTER], 79],
    [null, [RIGHT, ENTER], 10], [null, [UP, ENTER], 1], [null, [DOWN, ENTER], null], [null, [LEFT, ENTER], null],
    [10, [LEFT, ENTER], null], [12, [LEFT, ENTER], 10], [12, [RIGHT, ENTER], 15], [1, [DOWN, ENTER], null],
    [95, [RIGHT, RIGHT, ENTER], 95], [99, [UP, UP, ENTER], 99], [99, [RIGHT, ENTER], 99], [99, [LEFT, ENTER], 95],
    [80, ['o', ENTER], null], [80, ['O', ENTER], null], [null, ['8', '0', ENTER], 80], [60, ['7', ENTER], 7], [60, ['7', '2', '5', ENTER], 5],
    [60, ['0', ENTER], 60], [60, ['0', '9', ENTER], 9], [60, ['4', LEFT, '5', ENTER], 5], [null, ['o', '3', '3', ENTER], 33],
    [60, ['z', ' ', ENTER], 60],
  ];
  for (const [start, keys, want] of cases) assert.equal((await dial(desk(), keys, { ...CARD, start })).value, want, `${start} ${JSON.stringify(keys)}`);
  let value = null;
  for (let i = 0; i < 25; i += 1) value = dialMove(value, 'right');
  assert.equal(value, 95, 'right never passes 95 from a stop');
  for (let i = 0; i < 25; i += 1) value = dialMove(value, 'left');
  assert.equal(value, null, 'left ends at off and does not wrap');
  assert.deepEqual(DIAL_STOPS, [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95]);
  assert.deepEqual(dialDigit('', '0'), { typed: '0', value: undefined });
});

test('Ctrl+C and Ctrl+D stop as the plain prompt does, and leave the terminal as it was', async () => {
  for (const [key, words] of [[CTRL_C, 'Aborted with Ctrl+C'], ['\x04', 'Aborted with Ctrl+D']]) {
    const d = desk();
    const r = await dial(d, [key], { ...CARD, start: 80 });
    assert.equal(r.stopped, words);
    assert.deepEqual(d.raws, [true, false]);
    assert.match(d.text().trimEnd().split('\n').at(-1), /^ ✗ Auto handoff +stopped$/);
  }
});

test('the card shows its step, the track, the value, the host line, the keys and, from off, that 40 is a good start', async () => {
  const d = desk();
  await dial(d, [...Array(15).fill(RIGHT), ENTER]);
  const first = bare(d.out.filter((c) => c.includes('Enter keeps')).at(0)).split('\n').filter(Boolean).join('\n');
  for (const part of ['LIT 1/3', 'Auto handoff', 'When the chat fills up', 'agy cannot compact a chat from a plugin', 'open a fresh conversation', '◂  off ', '95  ▸', 'off', '←/→ 5 points · ↑/↓ 1 point · type a number · o off · Enter keeps this', '40 is a good start']) assert.ok(first.includes(part), part);
  assert.match(d.card().join('\n'), /80%/, 'the value sits under the knob');
  const kept = desk();
  await dial(kept, [ENTER], { ...CARD, start: 70 });
  assert.doesNotMatch(kept.card().join('\n'), /good start/, 'a value already set needs no hint');
});

test('the knob moves right with the value and the track fills up to it', async () => {
  const knobAt = async (start) => {
    const d = desk();
    await dial(d, [ENTER], { ...CARD, start });
    const row = bare(d.out.filter((c) => c.includes('Enter keeps')).at(0)).split('\n').find((r) => r.includes('●'));
    return { at: [...row].indexOf('●'), filled: [...row].filter((c) => c === '━').length };
  };
  const [off, low, mid, high] = [await knobAt(null), await knobAt(10), await knobAt(50), await knobAt(95)];
  assert.ok(off.at < low.at && low.at < mid.at && mid.at < high.at, JSON.stringify([off, low, mid, high]));
  assert.equal(off.filled, 0);
  assert.ok(low.filled < mid.filled && mid.filled < high.filled);
});

test('the card fits from 40 to 120 columns, down to 12 rows, in colour, 256, no colour and ASCII; no row overflows', async () => {
  const modes = { truecolor: COLOUR, 256: { ...COLOUR, COLORTERM: '' }, none: { ...COLOUR, NO_COLOR: '1' }, ascii: { TERM: 'xterm', LANG: 'C', LITGRAVITY_HUD_GLYPHS: 'square' } };
  for (const [name, env] of Object.entries(modes)) {
    for (const [columns, rows] of [[40, 12], [40, 16], [64, 24], [90, 40], [120, 40]]) {
      for (const start of [null, 50]) {
        const d = desk({ columns, rows, env });
        await dial(d, [ENTER], { ...CARD, start });
        const frame = bare(d.out.filter((c) => c.includes('Enter')).at(0)).split('\n').filter((r) => r.trim());
        assert.ok(frame.length < rows, `${name} ${columns}x${rows}: ${frame.length} rows`);
        for (const row of frame) assert.ok(displayWidth(row) < columns, `${name} ${columns}x${rows}: ${row}`);
        assert.ok(frame.join('\n').includes(start === null ? 'off' : '50%'), `${name} ${columns}x${rows}`);
        if (name === 'ascii') assert.doesNotMatch(frame.join('\n'), /[^\x00-\x7f]/, 'ASCII draws only ASCII');
        if (name === 'none' || name === 'ascii') assert.doesNotMatch(d.out.join(''), /\x1b\[[0-9;]*m/, 'no colour codes');
      }
    }
  }
});

test('parseHandoff takes 1 to 99 and off, and nothing else', () => {
  assert.equal(parseHandoff('off'), null);
  assert.equal(parseHandoff(' OFF '), null);
  assert.equal(parseHandoff('80'), 80);
  assert.equal(parseHandoff('1'), 1);
  assert.equal(parseHandoff('99'), 99);
  for (const bad of ['0', '100', '08', '5.5', '-3', '80%', 'abc', '', 'on', undefined]) assert.equal(parseHandoff(bad), undefined, String(bad));
});

test('the plain question keeps its bracketed default on Enter, takes a number or off, and asks again after nonsense', async () => {
  const ask = async (lines, start) => {
    const input = new PassThrough();
    const chunks = [];
    const output = new PassThrough();
    output.on('data', (c) => chunks.push(String(c)));
    const done = plainDial({ start, input, output });
    for (const line of lines) {
      await pause(10);
      input.write(`${line}\n`);
    }
    return { value: await done, said: chunks.join('') };
  };
  assert.equal((await ask([''], 80)).value, 80);
  assert.equal((await ask([''], null)).value, null);
  assert.equal((await ask(['65'], null)).value, 65);
  assert.equal((await ask(['off'], 80)).value, null);
  const odd = await ask(['loud', '250', '40'], null);
  assert.equal(odd.value, 40);
  assert.match(odd.said, /\[off\]/);
  assert.match(odd.said, /40 is a good start/);
  assert.equal((await ask(['x', 'y', 'z'], 70)).value, 70, 'three misses keep the value in force');
  assert.match((await ask([''], 70)).said, /\[70\]/);
  assert.doesNotMatch((await ask([''], 70)).said, /good start/);
});

// ---- The installer flow ----------------------------------------------------------------------------------------------

function answering(answers, dials) {
  const d = desk();
  const asked = [];
  const cards = { ...d.cards, ask: async (plain, card) => { asked.push({ plain, ...card }); return answers.shift(); }, dial: async (card) => { asked.push({ dial: true, ...card }); return dials.shift(); } };
  return { d, asked, cards, dial: cards.dial };
}
const run = (box, a, more = {}) => install({ env: box.env, interactive: true, ask: a.cards.ask, dial: a.dial, cwd: box.home, print: () => {}, cards: a.cards, ...more });
const saved = (box) => JSON.parse(readFileSync(paths(box.env).litgravityConfig, 'utf8')).autoHandoffDefault;
const config = (box) => paths(box.env).litgravityConfig;

test('an interactive install asks the dial first, counts it in every step, and saves the answer for every project', async () => {
  const box = sandbox();
  const a = answering([true, true], [80]);
  assert.equal(await run(box, a), 0);
  assert.deepEqual(a.asked.map((q) => [q.tag, q.title]), [['LIT 1/3', 'Auto handoff'], ['LIT 2/3', 'Install'], ['LIT 3/3', 'Global rule'], ['LIT EXT', 'Extensions']]);
  assert.equal(a.asked[0].start, null, 'nothing saved yet: the dial starts at off');
  assert.equal(saved(box), 80);
  const screen = a.d.text();
  assert.match(screen, /Auto handoff +80% of the context for every project \(saved in [^)]*config\.json/, 'the plan says it');
  assert.match(screen, /Auto handoff +80% of the context for every project[^]*is installed[^]*Settings[^]*Auto handoff +80% of the context/, 'the receipt says it too');
});

test('a rule file that is already in place leaves two questions, and the dial still comes first', async () => {
  const box = sandbox();
  await run(box, answering([true, true], [null]));
  const again = answering([true], [50]);
  await run(box, again);
  assert.deepEqual(again.asked.map((q) => q.tag), ['LIT 1/2', 'LIT 2/2']);
  assert.equal(again.asked[0].start, null, 'a saved off is off');
  assert.equal(saved(box), 50);
});

test('the dial starts at the saved percent, and Enter on it changes nothing in the file', async () => {
  const box = sandbox();
  await run(box, answering([true, true], [65]));
  const before = readFileSync(config(box), 'utf8');
  const again = answering([true], [65]);
  await run(box, again);
  assert.equal(again.asked[0].start, 65);
  assert.equal(readFileSync(config(box), 'utf8'), before);
  assert.match(again.d.text(), /Auto handoff +65% of the context \(unchanged\)/);
});

test('an untouched dial on a machine with no setting writes no setting; moving it and back to off does the same', async () => {
  const box = sandbox();
  assert.equal(await run(box, answering([true, true], [null])), 0);
  assert.equal(existsSync(config(box)), false);
  const a = answering([true, true], [null]);
  await run(box, a);
  assert.match(a.d.text(), /Auto handoff +off \(unchanged\)/);
});

test('turning it off on a machine with a percent saves off, and the dial then starts at off', async () => {
  const box = sandbox();
  await run(box, answering([true, true], [70]));
  await run(box, answering([true], [null]));
  assert.equal(saved(box), 'off');
  assert.equal(readUserAutoHandoff(box.env).state, 'off');
  const later = answering([true], [null]);
  await run(box, later);
  assert.equal(later.asked[0].start, null);
});

test('No at the install card writes nothing, the dial answer included', async () => {
  const box = sandbox();
  const a = answering([false], [80]);
  assert.equal(await run(box, a), 0);
  assert.equal(existsSync(config(box)), false);
  assert.deepEqual(walk(join(box.home, '.gemini')), []);
});

test('--yes, --dry-run, no terminal and no dial function never ask and never change the setting', async () => {
  for (const [flags, interactive] of [[{ yes: true }, true], [{ yes: true }, false], [{ dryRun: true }, true], [{}, false]]) {
    const box = sandbox();
    await run(box, answering([true, true], [80]), { flags, interactive });
    assert.equal(existsSync(config(box)), false, JSON.stringify(flags));
  }
  const box = sandbox();
  const a = answering([true, true], [80]);
  await run(box, a, { dial: undefined });
  assert.ok(a.asked.every((q) => !q.dial), 'a caller with no dial is not asked');
  assert.equal(existsSync(config(box)), false);
  await run(sandbox(), answering([true], []), { flags: { yes: true } });
  const kept = sandbox();
  await run(kept, answering([true, true], [40]));
  const before = readFileSync(config(kept), 'utf8');
  await run(kept, answering([]), { flags: { yes: true } });
  assert.equal(readFileSync(config(kept), 'utf8'), before, '--yes leaves a saved value alone');
});

test('--auto-handoff answers the dial: it is not shown, the plan and the receipt carry it, and off is saved as off', async () => {
  const box = sandbox();
  const a = answering([true, true], [10]);
  assert.equal(await run(box, a, { flags: { autoHandoff: '65' } }), 0);
  assert.deepEqual(a.asked.map((q) => q.tag), ['LIT 1/2', 'LIT 2/2', 'LIT EXT']);
  assert.ok(a.asked.every((q) => !q.dial));
  assert.equal(saved(box), 65);
  assert.match(a.d.text(), /Auto handoff +65% of the context for every project/);
  const out = collect();
  assert.equal(await install({ env: box.env, flags: { yes: true, autoHandoff: 'off' }, cwd: box.home, print: out.print }), 0);
  assert.equal(saved(box), 'off');
  assert.match(out.text(), /^auto handoff: off for every project \(saved in /mu);
  assert.match(out.text(), /^ {2}auto handoff +off for every project/mu);
});

test('--auto-handoff with --dry-run shows the line and writes nothing; with update it is saved like install', async () => {
  const box = sandbox();
  const dry = collect();
  assert.equal(await install({ env: box.env, flags: { dryRun: true, autoHandoff: '70' }, cwd: box.home, print: dry.print }), 0);
  assert.match(dry.text(), /auto handoff +70% of the context/);
  assert.equal(existsSync(config(box)), false);
  const out = collect();
  assert.equal(await update({ env: box.env, flags: { yes: true, offline: true, autoHandoff: '55' }, cwd: box.home, print: out.print }), 0, out.text());
  assert.equal(saved(box), 55);
});

test('a config.json that cannot be read stops the install before any write when the dial or the flag needs it', async () => {
  const box = sandbox();
  mkdirSync(dirname(config(box)), { recursive: true });
  writeFileSync(config(box), '{broken');
  const a = answering([true, true], [80]);
  assert.equal(await run(box, a), 1);
  assert.equal(a.asked.length, 0);
  assert.match(a.d.text(), /INSTALL STOPPED[^]*settings/);
  assert.deepEqual(walk(join(box.home, '.gemini')), []);
  const out = collect();
  assert.equal(await install({ env: box.env, flags: { yes: true, autoHandoff: '80' }, cwd: box.home, print: out.print }), 1);
  assert.equal(readFileSync(config(box), 'utf8'), '{broken');
});

test('the plain question runs where there are no cards: the install asks it first and saves the answer', async () => {
  const box = sandbox();
  const seen = [];
  const code = await install({
    env: box.env, interactive: true, cwd: box.home, print: () => {},
    ask: async () => true, dial: async (q) => { seen.push(q); return 45; },
  });
  assert.equal(code, 0);
  assert.deepEqual(seen, [{ start: null }]);
  assert.equal(saved(box), 45);
});

// ---- Flags -----------------------------------------------------------------------------------------------------------

const cli = (env, cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { env: { ...env, NO_COLOR: '1' }, cwd, encoding: 'utf8' });

test('--auto-handoff takes 1 to 99 or off; anything else ends with exit 2 before any change', () => {
  for (const good of ['1', '40', '99', 'off']) assert.equal(parse(['install', '--auto-handoff', good]).flags.autoHandoff, good);
  for (const bad of ['0', '100', '08', '5.5', 'abc', '80%', 'on']) {
    const { env, home } = sandbox();
    const r = cli(env, home, 'install', '--yes', '--auto-handoff', bad);
    assert.equal(r.status, 2, bad);
    assert.match(r.stdout, /^--auto-handoff takes a percent from 1 to 99, or off/u);
    assert.deepEqual(walk(home), [], `${bad} changed something`);
  }
  const { env, home } = sandbox();
  assert.equal(cli(env, home, 'install', '--yes', '--auto-handoff').status, 2, 'a missing value');
  assert.deepEqual(walk(home), []);
});

test('the real CLI saves the flag, lists it in --help, and a bare --yes install leaves the setting alone', () => {
  const { env, home } = sandbox();
  assert.match(cli(env, home, '--help').stdout, /--auto-handoff <p>/u);
  assert.equal(cli(env, home, 'install', '--yes').status, 0);
  assert.equal(existsSync(paths(env).litgravityConfig), false);
  assert.equal(cli(env, home, 'install', '--yes', '--auto-handoff', '75').status, 0);
  assert.equal(JSON.parse(readFileSync(paths(env).litgravityConfig, 'utf8')).autoHandoffDefault, 75);
  assert.equal(cli(env, home, 'update', '--yes', '--offline').status, 0);
  assert.equal(JSON.parse(readFileSync(paths(env).litgravityConfig, 'utf8')).autoHandoffDefault, 75, 'update without the flag keeps it');
});

test('the agent guide asks the question and names the flag', () => {
  const q = QUESTIONS.find((x) => x.title === 'Auto handoff');
  assert.ok(q);
  assert.deepEqual(q.flags, ['--auto-handoff']);
});

// ---- One reader: the hooks, the status line, doctor and config -------------------------------------------------------

const CONV = 'conv-test-0001';
const writeUser = (env, value) => {
  const file = join(env.XDG_DATA_HOME, 'litgravity', 'config.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value)}\n`);
  return file;
};
const stopHook = (ws, env) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
const projectFile = (ws, env) => join(dirname(sessionPath(ws.dir, CONV, env)), 'auto-handoff.json');
function statusLine(ws, env, pct) {
  const input = { conversation_id: CONV, workspace: { current_dir: ws.dir }, context_window: { used_percentage: pct, context_window_size: 1000000 } };
  const r = spawnSync(process.execPath, [join(ROOT, 'plugin', 'hud', 'statusline.mjs')], { input: JSON.stringify(input), env: { ...env, NO_COLOR: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
function setup(userValue) {
  const { env, home } = sandbox();
  const ws = workspace();
  if (userValue !== undefined) writeUser(env, { autoHandoffDefault: userValue });
  turn(ws, env, 'lit explain the parser', 0);
  return { env, ws, home };
}
const holds = (ws, env, pct) => {
  statusLine(ws, env, pct);
  return stopHook(ws, env).json?.decision === 'continue';
};

test('the user default holds the first turn end at or above it, in a folder with no setting of its own', () => {
  const { env, ws } = setup(60);
  assert.equal(holds(ws, env, 55), false, 'below it');
  assert.equal(holds(ws, env, 61), true, 'at or above it');
  assert.equal(holds(ws, env, 70), false, 'one crossing is spent once');
  const file = JSON.parse(readFileSync(projectFile(ws, env), 'utf8'));
  assert.equal(file.percent, undefined, 'spending the crossing does not turn the default into a typed setting');
  assert.equal(file.spent[CONV], true);
  assert.match(injected(turn(ws, env, 'lit-handoff auto status', 20)), /on at 60% \(your default from install\)/u);
});

test('a typed `lit-handoff auto off` in a folder beats the user default, and so does a typed percent', () => {
  const off = setup(60);
  assert.match(injected(turn(off.ws, off.env, 'lit-handoff auto off', 10)), /auto handoff is off/u);
  assert.equal(holds(off.ws, off.env, 95), false, 'an explicit off is a choice');
  assert.equal(autoHandoffState(off.ws.dir, off.env).source, 'project');
  assert.match(injected(turn(off.ws, off.env, 'lit-handoff auto status', 20)), /auto handoff is off\./u);

  const higher = setup(60);
  turn(higher.ws, higher.env, 'lit-handoff auto on 90', 10);
  assert.equal(holds(higher.ws, higher.env, 70), false, 'the folder says 90');
  assert.equal(holds(higher.ws, higher.env, 91), true);

  const lower = setup(90);
  turn(lower.ws, lower.env, 'lit-handoff auto on 30', 10);
  assert.equal(holds(lower.ws, lower.env, 31), true);
});

test('LITGRAVITY_AUTO_HANDOFF=0 beats the folder and the user default', () => {
  const { env, ws } = setup(40);
  turn(ws, env, 'lit-handoff auto on 40', 10);
  const off = { ...env, LITGRAVITY_AUTO_HANDOFF: '0' };
  statusLine(ws, off, 95);
  assert.equal(stopHook(ws, off).json?.decision === 'continue', false);
  assert.deepEqual([autoHandoffState(ws.dir, off).state, autoHandoffState(ws.dir, off).source], ['off', 'env']);
});

test('a saved user off, or nothing saved, holds nothing', () => {
  for (const value of ['off', undefined]) {
    const { env, ws } = setup(value);
    assert.equal(holds(ws, env, 95), false, String(value));
  }
});

test('a damaged user file is ignored: bad JSON, a list, a symlink, a bad value, a file over 16 KB', () => {
  const variants = {
    'bad JSON': (env) => writeUser(env, '{"autoHandoffDefault": 60'),
    'a list': (env) => writeUser(env, '[60]'),
    'a string percent': (env) => writeUser(env, { autoHandoffDefault: '60' }),
    'a fraction': (env) => writeUser(env, { autoHandoffDefault: 60.5 }),
    'zero': (env) => writeUser(env, { autoHandoffDefault: 0 }),
    '100': (env) => writeUser(env, { autoHandoffDefault: 100 }),
    'too large': (env) => writeUser(env, { autoHandoffDefault: 60, pad: 'x'.repeat(17000) }),
    'a symlink': (env) => {
      const real = join(env.HOME, 'elsewhere.json');
      writeFileSync(real, '{"autoHandoffDefault":60}\n');
      const link = join(env.XDG_DATA_HOME, 'litgravity', 'config.json');
      mkdirSync(dirname(link), { recursive: true });
      rmSync(link, { force: true });
      symlinkSync(real, link);
    },
  };
  for (const [name, make] of Object.entries(variants)) {
    const { env, ws } = setup();
    make(env);
    assert.equal(readUserAutoHandoff(env).state, 'invalid', name);
    assert.equal(holds(ws, env, 95), false, name);
    assert.deepEqual([autoHandoffState(ws.dir, env).state, autoHandoffState(ws.dir, env).source], ['off', 'default'], name);
  }
  const { env, ws } = setup();
  writeUser(env, { glyphs: 'round' });
  assert.equal(readUserAutoHandoff(env).state, 'none', 'other keys are no setting');
  assert.equal(holds(ws, env, 95), false);
});

test('a damaged folder file stays damaged and off: it is not replaced by the user default', () => {
  const { env, ws } = setup(60);
  mkdirSync(dirname(projectFile(ws, env)), { recursive: true });
  writeFileSync(projectFile(ws, env), JSON.stringify({ percent: 150, compact: false, spent: {} }));
  assert.equal(autoHandoffState(ws.dir, env).state, 'invalid');
  assert.equal(holds(ws, env, 95), false);
  writeFileSync(projectFile(ws, env), '{nope');
  assert.equal(autoHandoffState(ws.dir, env).state, 'invalid');
  assert.equal(holds(ws, env, 95), false);
});

test('the status line and the card follow the user default: the mark, and yellow from ten under it, red from it', () => {
  const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
  const draw = (env, ws, pct, opts = {}) => renderStatus(
    { conversation_id: CONV, workspace: { current_dir: ws.dir }, model: { display_name: 'Gemini 3 Pro' }, context_window: { used_percentage: pct, context_window_size: 1000000 } },
    { env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' }, now: Date.parse('2026-12-17T03:00:00Z'), persist: false, columns: 120, ...opts },
  );
  const tone = (out, pct) => new RegExp(`\\u001b\\[([\\d;]+)m ?${pct}%`, 'u').exec(out)?.[1];
  const none = setup();
  const on = setup(40);
  for (const form of [{}, { rows: 12 }]) {
    assert.match(strip(draw(on.env, on.ws, 20, form)), /handoff@40%/u);
    assert.doesNotMatch(strip(draw(none.env, none.ws, 20, form)), /handoff@/u);
    assert.equal(tone(draw(none.env, none.ws, 45, form), 45), tone(draw(none.env, none.ws, 20, form), 20), 'with none, 45 is calm');
    assert.notEqual(tone(draw(on.env, on.ws, 45, form), 45), tone(draw(none.env, none.ws, 45, form), 45), 'with 40, 45 is not');
    assert.notEqual(tone(draw(on.env, on.ws, 30, form), 30), tone(draw(on.env, on.ws, 20, form), 20), 'yellow from 30');
  }
  turn(on.ws, on.env, 'lit-handoff auto off', 10);
  assert.doesNotMatch(strip(draw(on.env, on.ws, 20)), /handoff@/u, 'a typed off hides the mark');
  const typed = setup(40);
  turn(typed.ws, typed.env, 'lit-handoff auto on 75', 10);
  assert.match(strip(draw(typed.env, typed.ws, 20)), /handoff@75%/u);
});

test('the card with no folder yet still shows the user default', () => {
  const { env, ws } = setup(40);
  const row = renderStatus({ workspace: { current_dir: ws.dir }, model: { display_name: 'Gemini 3 Pro' }, context_window: { used_percentage: 10, context_window_size: 1000000 } },
    { env: { ...env, NO_COLOR: '1', TERM: 'xterm-256color' }, now: Date.parse('2026-12-17T03:00:00Z'), persist: false, columns: 120 });
  assert.match(row.replace(/\u001b\[[0-9;]*m/g, ''), /handoff@40%/u);
});

test('doctor names the threshold and where it comes from, and warns about a damaged user file', async () => {
  const doc = async (env, cwd) => {
    const out = collect();
    await doctor({ env: { ...env, LITGRAVITY_SKIP_HOST_TOOLS: '1' }, flags: {}, cwd, print: out.print });
    return out.text();
  };
  const none = setup();
  assert.match(await doc(none.env, none.ws.dir), /INFO handoff threshold — off \(not set\)/);
  const on = setup(70);
  assert.match(await doc(on.env, on.ws.dir), /INFO handoff threshold — 70% \(your default from install\)/);
  turn(on.ws, on.env, 'lit-handoff auto off', 10);
  assert.match(await doc(on.env, on.ws.dir), /INFO handoff threshold — off \(this folder's lit-handoff auto setting\)/);
  const bad = setup();
  writeUser(bad.env, { autoHandoffDefault: 'sixty' });
  assert.match(await doc(bad.env, bad.ws.dir), /WARN handoff default — .*config\.json holds a bad autoHandoffDefault/);
  const env0 = { ...on.env, LITGRAVITY_AUTO_HANDOFF: '0' };
  assert.match(await doc(env0, on.ws.dir), /handoff threshold — off \(LITGRAVITY_AUTO_HANDOFF=0\)/);
});

test('config autoHandoffDefault shows, sets and clears the user default; a bad value exits 64 and changes nothing', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  assert.match(cli(env, ws.dir, 'config', 'autoHandoffDefault').stdout, /^autoHandoffDefault: off \(default\)$/mu);
  assert.match(cli(env, ws.dir, 'config', 'autoHandoffDefault', '80').stdout, /^AUTOHANDOFFDEFAULT: 80/mu);
  assert.equal(JSON.parse(readFileSync(paths(env).litgravityConfig, 'utf8')).autoHandoffDefault, 80, 'saved as a number');
  assert.match(cli(env, ws.dir, 'config').stdout, /^autoHandoffDefault\s+80\s/mu);
  assert.match(cli(env, ws.dir, 'config', 'autoHandoff').stdout, /^autoHandoff: 80 \(your autoHandoffDefault\)$/mu, 'the folder key reports what is in force here');
  assert.match(cli(env, ws.dir, 'config', 'autoHandoff', 'off').stdout, /^AUTOHANDOFF: off/mu);
  assert.match(cli(env, ws.dir, 'config', 'autoHandoff').stdout, /^autoHandoff: off$/mu, 'a typed off wins');
  const before = readFileSync(paths(env).litgravityConfig, 'utf8');
  for (const bad of ['0', '100', 'on', '5.5']) {
    const r = cli(env, ws.dir, 'config', 'autoHandoffDefault', bad);
    assert.equal(r.status, 64, bad);
    assert.equal(readFileSync(paths(env).litgravityConfig, 'utf8'), before, bad);
  }
  assert.match(cli(env, ws.dir, 'config', 'autoHandoffDefault', 'off').stdout, /^AUTOHANDOFFDEFAULT: off/mu);
  assert.equal(JSON.parse(readFileSync(paths(env).litgravityConfig, 'utf8')).autoHandoffDefault, 'off');
  assert.ok(home);
});

test('uninstall leaves config.json, and with it the saved percent, as it leaves the other saved choices', async () => {
  const box = sandbox();
  await run(box, answering([true, true], [80]));
  const before = readFileSync(config(box), 'utf8');
  const out = collect();
  assert.equal(await uninstall({ env: box.env, flags: { yes: true, scope: 'user' }, cwd: box.home, print: out.print }), 0);
  assert.equal(readFileSync(config(box), 'utf8'), before);
  assert.equal(readUserAutoHandoff(box.env).percent, 80, 'a later install starts the dial there');
  const again = answering([true, true], [80]);
  await run(box, again);
  assert.equal(again.asked[0].start, 80);
});
