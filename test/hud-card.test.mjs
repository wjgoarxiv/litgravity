import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { paths } from '../lib/paths.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN } from './helpers.mjs';
import { pluginVersion } from '../plugin/hooks/lib/common.mjs';
import { STATES, scene } from './hud-states.mjs';
import { PILL_INK, PILL_STOPS, STAGE_STOPS, brandText, visibleWidth } from '../plugin/hud/render.mjs';
import { ACCENT, BRAND, CARD_MIN_HEIGHT, contrast, drawCard, gaugeCells } from '../plugin/hud/card.mjs';
import { FIRE_WORDS } from '../plugin/hooks/lib/fire-words.mjs';
import { markLive } from '../plugin/hooks/lib/liveness.mjs';
import { CAPS } from '../plugin/hud/glyphs.mjs';
import { SCENE_STEP_MS, paintScene } from '../plugin/hud/sunset.mjs';

// The status line as a card: the same frame in every state, every row exactly as wide as the window, round everywhere or
// square everywhere, the sunset in free cells only, and the one row everywhere the card does not belong.

const NAMES = Object.keys(STATES);
const VERSION = pluginVersion().replace(/\./g, '\\.');
const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
const rowsOf = (out) => out.split('\n');
const ART = /[▁▂▃▄▅▆▇█~]/;
const noTmux = process.platform === 'win32' || spawnSync('tmux', ['-V']).status !== 0;

test('every state is one card: a rounded frame, the mark, the state word, context on the bottom edge, and the version in the pill where there is room', () => {
  const words = { ready: 'READY', idle: 'READY', signin: 'READY', ignited: 'GREEN', working: 'GREEN', lanes: 'GREEN', turn: 'YOUR TURN', done: 'DONE', plan: 'WORK', side: 'INTERVIEW', review: 'REVIEW', team: `(${FIRE_WORDS.join('|')})`, rewind: 'REWIND', warning: 'GREEN', error: 'ERROR' };
  for (const name of NAMES) {
    for (const width of [60, 80, 100, 160]) {
      const rows = rowsOf(strip(scene(name).draw(width)));
      assert.match(rows[0], new RegExp(`^╭─ .🔥 LIT( v${VERSION})?. · .* ${words[name]} [●✦«] ─╮$`), `${name} ${width}: ${rows[0]}`);
      assert.match(rows.at(-1), /^╰─ .*ctx \d+%.*─╯$/, `${name} ${width}`);
      if (width === 160) assert.ok(rows[0].includes(` v${pluginVersion()}`), `${name} ${width}: ${rows[0]}`);
      if (width === 60) assert.ok(!/\bv\d+\.\d+/.test(rows[0]), `${name} ${width}: the narrowest card keeps only the mark`);
      assert.doesNotMatch(rows.slice(1).join('\n'), /\bv\d+\.\d+\.\d+/, `${name} ${width}: the version is on the top edge only`);
      for (const row of rows.slice(1, -1)) assert.match(row, /^│ .* │$/, `${name} ${width}`);
    }
  }
});

const set = (s, config) => {
  const file = paths(s.env).litgravityConfig;
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(config));
};
// A turn that works with no `lit` route.
const plainWork = () => { const s = scene('ready'); s.payload.agent_state = 'running'; return s; };
const stateWord = (out) => /([A-Z][A-Z ]*) [●✦«] ─╮$/.exec(rowsOf(strip(out))[0])[1];

test('a fire word stands for ACTIVE and WORKING, another every ten seconds, and nothing else on the card moves', () => {
  assert.ok(FIRE_WORDS.length >= 8 && new Set(FIRE_WORDS).size === FIRE_WORDS.length);
  for (const word of FIRE_WORDS) assert.match(word, /^[A-Z]{8}$/, 'all as long as `thinking`, which one replaces in Tern');
  const at = Math.ceil(Date.now() / 10_000) * 10_000;
  for (const [name, make, old] of [['team', () => scene('team'), 'ACTIVE'], ['plain', plainWork, 'WORKING']]) {
    const [on, off] = [make(), make()];
    set(off, { spinner: 'off' });
    for (const width of [60, 80, 100, 160]) {
      const words = FIRE_WORDS.map((_, k) => stateWord(on.draw(width, { now: at + k * 10_000 })));
      assert.deepEqual([...words].sort(), [...FIRE_WORDS].sort(), `${name} ${width}: each has its turn`);
      assert.equal(stateWord(on.draw(width, { now: at + 9_999 })), words[0], 'for ten seconds');
      assert.equal(stateWord(off.draw(width, { now: at })), old, `${name} ${width}: spinner off`);
      const [a, b] = [on, off].map((s) => rowsOf(strip(s.draw(width, { now: at }))));
      assert.deepEqual([a.length, visibleWidth(a[0])], [b.length, visibleWidth(b[0])], `${name} ${width}`);
      assert.deepEqual(a.map((row) => row.replace(/─* [A-Z]+ ● ─╮$/, '')), b.map((row) => row.replace(/─* [A-Z]+ ● ─╮$/, '')), `${name} ${width}: only the word differs`);
    }
  }
});

test('a route without a stage has a fire word only while its turn goes on', () => {
  const s = scene('team');
  const word = () => stateWord(s.draw(100));
  assert.ok(FIRE_WORDS.includes(word()));
  s.payload.agent_state = 'idle';
  assert.equal(word(), 'ACTIVE');
  // An agy that does not tell its state: the record the hooks keep of each conversation does.
  delete s.payload.agent_state;
  assert.equal(word(), 'ACTIVE');
  markLive(s.ws, s.payload.conversation_id, 'alive', { env: s.env, now: s.now });
  assert.ok(FIRE_WORDS.includes(word()));
  markLive(s.ws, s.payload.conversation_id, 'idle', { env: s.env, now: s.now });
  assert.equal(word(), 'ACTIVE');
});

test('the old word stays where a fire word would push something off the top edge, and a card held still keeps one word', () => {
  const model = (crumb) => ({ look: 'work', word: { text: 'ACTIVE', fire: 'KINDLING', tone: 'accent', mark: '●' }, crumb, crumbTail: [], route: 'lit-team', map: null, task: null, threads: [], lanes: [], notes: [], edge: [], skills: [], tool: null, version: '1.2.3' });
  const top = (crumb) => strip(drawCard(model(crumb), { width: 80, bodyRows: 3, round: false })[0]);
  const seen = [];
  for (let n = 1; n <= 72; n += 1) {
    const row = top('x'.repeat(n));
    seen.push(`${/ v1\.2\.3/.test(row) ? 'version ' : ''}${/KINDLING|ACTIVE/.exec(row)[0]}`);
    assert.equal(visibleWidth(row), 80);
  }
  assert.deepEqual(seen.filter((one, k) => one !== seen[k - 1]), ['version KINDLING', 'version ACTIVE', 'KINDLING', 'ACTIVE'], 'the version goes as late as before');

  for (const config of [{ look: 'still' }, { motion: 'off' }]) {
    const s = plainWork();
    set(s, config);
    const words = FIRE_WORDS.map((_, k) => stateWord(s.draw(100, { now: s.now + k * 10_000 })));
    assert.deepEqual(new Set(words), new Set([FIRE_WORDS[0]]), JSON.stringify(config));
  }
});

// A4: the context gauge on the card's bottom edge moves at every whole percent, round and square; 0% lights nothing.
const TRACK = [42, 35, 64];
test('A4 the card edge gauge differs at every whole percent; the cell being filled brightens; 0% lights no cell', () => {
  for (const round of [true, false]) {
    const cells = (pct) => JSON.stringify(gaugeCells(pct / 100, 5, ACCENT, round));
    for (let p = 0; p < 100; p += 1) assert.notEqual(cells(p), cells(p + 1), `${round ? 'round' : 'square'} ${p}% and ${p + 1}%`);
    for (const cell of gaugeCells(0, 5, ACCENT, round)) {
      assert.deepEqual(cell.cap ? cell.fg : cell.bg, TRACK, `${round ? 'round' : 'square'} 0%: ${JSON.stringify(cell)}`);
      if (!cell.cap) assert.equal(cell.t, ' ');
    }
    for (let p = 0; p <= 100; p += 1) {
      const glyphs = [...gaugeCells(p / 100, 5, ACCENT, round).map((c) => c.t).join('')];
      assert.equal(glyphs.length, 5, 'five cells');
      const inner = round ? glyphs.slice(1, -1) : glyphs;
      for (const ch of inner) assert.ok(' ▏▎▍▌▋▊▉'.includes(ch), `${p}%: ${ch}`);
      if (round) assert.deepEqual([glyphs[0], glyphs[4]], [...CAPS], `${p}%: round caps stay`);
    }
  }
  const s = scene('ready');
  const edge = (pct) => { s.payload.context_window.used_percentage = pct; return rowsOf(s.draw(100)).at(-1).replace(/\d+%/g, '%'); };
  for (let p = 0; p < 100; p += 1) assert.notEqual(edge(p), edge(p + 1), `card edge ${p}% and ${p + 1}%`);
});

test('the card says what was recorded, and nothing when nothing was', () => {
  const said = (name, width = 120) => strip(scene(name, { glyphs: 'basic' }).draw(width));
  assert.match(said('working'), /PIN ✓ ━━ RED ✓ ━━ {2}GREEN {2}━━ VERIFY · ── REVIEW · ── RECORD ·.*› run_command · 0:04/);
  assert.match(said('working'), /criterion 1\/2 .*next ▸ c2 --shout prints the greeting in capitals/);
  assert.match(said('working'), /skills {2}lit-loop {3}review-work /);
  assert.match(said('ignited'), /lit-loop IGNITED 0:20/);
  assert.match(said('lanes'), /┬ 3 lanes in parallel[^]*├─ ● lit-executor {2,}─────.*running[^]*└─ ● lit-verifier .*running · 2 steps/);
  assert.match(said('turn'), /⚠ YOUR TURN · question/);
  assert.match(said('done'), /PIN ✓ .*RECORD ✓[^]*✦ DONE ✦/);
  assert.match(said('plan'), /plan 1\/3 .*next ▸ 2\. Add the shout flag/);
  assert.match(said('side'), /● lit-brainstorm +interview.*running[^]*‖ lit-loop +.*paused/);
  assert.match(said('review'), /review 2\/5[^]*✗ security +failed[^]*✓ goal +passed/, 'a failed lane is listed first');
  assert.match(said('team'), /reported 1\/4[^]*✗ D +blocked/);
  assert.match(said('error'), /✗ error · agy reported an error/);
  assert.match(said('ready'), /no lit route in this conversation yet/);
  for (const name of ['ready', 'signin', 'idle']) assert.doesNotMatch(said(name), /skills|next|›|undefined|NaN|null/);
});

test('the plan\'s count says how many open rows are marked BLOCKED or IMPOSSIBLE, where the next row keeps its title', () => {
  const card = (rows, width, more = () => {}) => {
    const s = scene('plan', { glyphs: 'basic', at: 1_700_000_000_000 });
    s.file('plans/p.md', `# Plan\nStatus: approved\n\n${rows.join('\n')}\n`);
    more(s);
    const out = rowsOf(strip(s.draw(width)));
    for (const row of out) assert.equal(visibleWidth(row), width);
    return out;
  };
  const TITLE = 'Add the shout flag to the greeting';
  const plain = ['- [x] 1. one', `- [ ] 2. ${TITLE}`, '- [ ] 3. three', '- [ ] 4. four', '- [ ] 5. five'];
  const marked = [plain[0], '  BLOCKED: was waiting, then done', plain[1], plain[2], '  Tried it. BLOCKED: needs SECRET_WORD', plain[3], '  - IMPOSSIBLE: the board was retired', plain[4], '  If it fails, write BLOCKED: x'];
  const task = (rows) => rows.find((row) => row.includes('└ '));
  assert.match(task(card(marked, 120)), /└ plan 1\/5 .* · 2 blocked · next ▸ 2\. Add the shout flag/, 'a ticked row with its mark and a mention do not count');
  assert.doesNotMatch(card(marked, 120).join('\n'), /SECRET_WORD|retired/);
  assert.match(task(card([plain[0], '- [ ] 2. BLOCKED: needs the push', plain[2]], 160)), /plan 1\/3 .* · 1 blocked · next/, 'the mark in the title that the card already knows');
  assert.doesNotMatch(card(['No rows yet.'], 120).join('\n'), /blocked|undefined|NaN/);
  assert.doesNotMatch(card([...plain.map((row) => row.replace('[ ]', '[x]')), '  BLOCKED: old'], 120).join('\n'), /\d blocked/);

  for (let width = 60; width <= 160; width += 1) {
    const [without, with_] = [card(plain, width), card(marked, width)];
    assert.equal(with_.length, without.length, `${width}: the same height`);
    const said = / · 2 blocked · next ▸ (.*)/.exec(task(with_));
    if (said) assert.ok(said[1].startsWith('2. Add the shou'), `${width}: ${said[1]}`);
    else assert.deepEqual(with_, without, `${width}: without room for it the card is as before`);
  }
  assert.deepEqual([60, 80, 100].map((width) => /2 blocked/.test(task(card(marked, width)))), [false, true, true]);

  const two = (s) => s.stack('lit-loop', 'start-work');
  assert.match(card(marked, 120, two).join('\n'), /● start-work .* 1\/5 running · 2 blocked/);
  const long = (s) => { two(s); s.lanes('a-helper-with-a-long-name'); };
  assert.deepEqual(card(marked, 60, long), card(plain, 60, long), 'nor does it cut a thread row');
});

test('the frame stays in its column in every state, at every width, with hostile strings', () => {
  for (const name of NAMES) {
    for (const hostile of [false, true]) {
      for (const glyphs of ['round', 'basic']) {
        const s = scene(name, { hostile, glyphs });
        for (let width = 60; width <= 200; width += 1) {
          for (const row of rowsOf(s.draw(width))) {
            assert.match(strip(row), /^[╭│╰].*[╮│╯]$/, `${name} ${width}`);
            assert.doesNotMatch(strip(row), /[\u0000-\u001f\u007f-\u009f​-‏‪-‮️]/, name);
          }
        }
      }
    }
  }
});

// A real terminal decides how wide a row is: after each row an X is put on the card's last column. It replaces the frame's edge
// exactly when the row is as wide as the window; a longer row leaves the edge after it, a shorter one just before.
test('a real terminal finds the right edge in the last column of every row', { skip: noTmux && 'tmux is not installed', timeout: 90_000 }, () => {
  const rows = [];
  for (const name of NAMES) {
    for (const hostile of [false, true]) {
      const s = scene(name, { hostile });
      for (const width of [60, 67, 80, 95, 100, 120, 160, 200]) {
        for (const height of [24, 60]) rowsOf(s.draw(width, { rows: height })).forEach((row, i) => rows.push({ row, width, at: `${name} ${hostile ? 'hostile ' : ''}${width}x${height} row ${i}` }));
      }
    }
  }
  const dir = mkdtempSync(join(tmpdir(), 'litgravity-edge-'));
  writeFileSync(join(dir, 'rows'), rows.map(({ row, width }) => `${row}\u001b[${width}GX\r\n`).join(''));
  const tmux = (...args) => spawnSync('tmux', ['-L', `litgravity-edge-${process.pid}`, ...args], { encoding: 'utf8', maxBuffer: 64e6, env: { PATH: process.env.PATH, HOME: dir, LANG: 'en_US.UTF-8', TERM: 'xterm-256color' } }).stdout ?? '';
  try {
    tmux('-u', '-f', '/dev/null', 'start-server', ';', 'set', '-g', 'history-limit', '100000', ';', 'new-session', '-d', '-x', '220', '-y', '50', `cat '${join(dir, 'rows')}'; printf 'THE END'; sleep 60`);
    let seen = [];
    for (let i = 0; i < 100 && seen.at(-1) !== 'THE END'; i += 1) {
      spawnSync('sleep', ['0.1']);
      seen = tmux('capture-pane', '-p', '-S', '-').trimEnd().split('\n');
    }
    assert.equal(seen.length, rows.length + 1);
    rows.forEach(({ at }, i) => assert.match(seen[i], /^[╭│╰].*[ ─]X$/, `${at}: ${seen[i]}`));
  } finally {
    tmux('kill-server');
  }
});

test('heights 12 to 60: one row in a short window, then a card that leaves agy its own rows', () => {
  for (const name of NAMES) {
    const s = scene(name);
    let last = 0;
    for (let rows = 12; rows <= 60; rows += 1) {
      const n = rowsOf(s.draw(100, { rows })).length;
      if (rows < CARD_MIN_HEIGHT) assert.equal(n, 1, `${name} ${rows}`);
      else {
        assert.ok(n >= 5 && n <= Math.min(11, rows / 2), `${name} ${rows}: ${n}`);
        assert.ok(n >= last, `${name} ${rows}: a taller window never shows less`);
        last = n;
      }
    }
  }
  const s = scene('working');
  assert.equal(rowsOf(s.draw(59)).length, 1, 'narrow');
});

test('the height does not follow the words: working, waiting, done and start-work stand equally tall, so nothing jumps', () => {
  for (const rows of [20, 24, 40]) {
    const tall = ['ignited', 'working', 'turn', 'done', 'plan', 'warning', 'error'].map((name) => rowsOf(scene(name).draw(100, { rows })).length);
    assert.equal(new Set(tall).size, 1, `${rows}: ${tall}`);
  }
});

test('the sun keeps its whole three-row dome on the working, waiting, done and start-work cards of a 24-row window', () => {
  // The slits sink and sweep with the clock, so their rows may hold either of their two eighths at any moment.
  const dome = (name, width) => rowsOf(strip(scene(name).draw(width, { rows: 24 }))).filter((r) => /▁▃▅▆▇████▇▆▅▃▁|▅[▇▆]{14}▅|[▆▅]{18}/.test(r)).length;
  for (const name of ['ready', 'ignited', 'working', 'turn', 'done', 'plan']) assert.equal(dome(name, 100), 3, name);
  for (const name of ['ready', 'working', 'done', 'plan']) assert.equal(dome(name, 80), 3, name);
  const at = (name, rows) => rowsOf(strip(scene(name).draw(140, { rows }))).findIndex((r) => r.includes('skills'));
  assert.equal(at('working', 20), at('working', 24), 'the free row is under the text');
});

test('whole stage words come before the tool: its name is shortened first', () => {
  for (const width of [80, 100]) {
    const row = rowsOf(strip(scene('working', { glyphs: 'basic' }).draw(width)))[1];
    for (const word of ['PIN', 'RED', 'GREEN', 'VERIFY', 'REVIEW', 'RECORD']) assert.ok(row.includes(word), `${width}: ${row}`);
    assert.match(row, width === 80 ? /› run_com… · 0:04/ : /› run_command · 0:04/);
  }
});

test('B10 the card lists lanes in trouble first, then running, then the rest, in every window', () => {
  for (const rows of [40, 24]) {
    const text = strip(scene('team').draw(100, { rows }));
    const order = ['D', 'B', 'A', 'C'].map((id) => text.search(new RegExp(`[├└]─ \\S+ ${id} `)));
    const seen = order.filter((i) => i >= 0);
    assert.deepEqual(seen, [...seen].sort((a, b) => a - b), `${rows} rows: blocked, then running, then the rest\n${text}`);
    assert.ok(order[0] >= 0 && order[1] >= 0, text);
  }
});

test('B10 two lanes of one type are two rows, and a waiting run says waiting on you', () => {
  const two = strip(scene('lanes').draw(100, { rows: 40 }));
  assert.match(two, /┬ 3 lanes/);
  const s = scene('turn');
  s.lanes('lit-executor', 'lit-executor');
  const text = strip(s.draw(100, { rows: 40 }));
  assert.match(text, /┬ 2 lanes in parallel/, text);
  assert.equal(text.match(/[├└]─ ● lit-executor/g)?.length, 2, text);
  assert.match(text, /lit-loop .*waiting on you/, text);
});

test('a short window hides skills before lanes, and never a lane in trouble', () => {
  const lanes = strip(scene('lanes').draw(100, { rows: 24 }));
  for (const name of ['lit-executor', 'qa-runner', 'lit-verifier']) assert.ok(lanes.includes(name), lanes);
  assert.match(strip(scene('review').draw(100, { rows: 24 })), /✗ security +failed[^]*\+\d more/);
});

test('round everywhere or square everywhere, in the same cells', () => {
  for (const name of NAMES) {
    for (const [width, rows] of [[80, 40], [140, 40], [140, 12], [50, 40]]) {
      // Two scenes made a few ms apart: draw both at one moment in the same 200 ms step whose card clocks, counted from
      // each scene's own start, read the same whole second.
      const [r, q] = [scene(name, { glyphs: 'round' }), scene(name, { glyphs: 'basic' })];
      let at = Math.ceil(Math.max(r.now, q.now) / SCENE_STEP_MS) * SCENE_STEP_MS;
      while (Math.floor((at - r.now) / 1000) !== Math.floor((at - q.now) / 1000)) at += SCENE_STEP_MS;
      const round = strip(r.draw(width, { rows, now: at }));
      const square = strip(q.draw(width, { rows, now: at }));
      assert.ok(round.includes('') && round.includes(''), name);
      assert.equal(round.split('').length, round.split('').length, `${name}: both caps`);
      assert.doesNotMatch(round, /\[[^\]]*[█▏▎▍▌▋▊▉░ ]\]|[░▒▓▯]/, `${name} ${width}x${rows}: ${round}`);
      assert.doesNotMatch(square, /[]/, name);
      if (rows === 40 && width >= 60) {
        // Only the caps' own cells differ.
        const a = [...round].map((ch) => (/[]/.test(ch) ? ' ' : ch)).join('');
        const same = [...a].filter((ch, i) => ch !== [...square][i] && !/[▏▎▍▌▋▊▉ ]/.test([...square][i]));
        assert.deepEqual(same, [], `${name} ${width}`);
      }
      // No square end: every filled ground starts after a left cap and ends before a right one.
      for (const row of rowsOf(scene(name, { glyphs: 'round' }).draw(width, { rows }))) {
        const cells = [...row.matchAll(/\u001b\[([0-9;]*)m([^\u001b]*)/g)].flatMap((m) => [...m[2]].map((ch) => ({ ch, ground: /(?:^|;)48;/.test(m[1].replace(/38;2;\d+;\d+;\d+/, '')), sun: ART.test(ch) })));
        cells.forEach((c, i) => {
          if (!c.ground || c.sun) return;
          assert.ok(cells[i - 1]?.ground || cells[i - 1]?.ch === '', `${name} ${width}x${rows}: ${row}`);
          assert.ok(cells[i + 1]?.ground || cells[i + 1]?.ch === '', `${name} ${width}x${rows}: ${row}`);
        });
      }
    }
  }
});

test('NO_COLOR, 16 colours, ASCII and a light ground keep the one row, with no card and no cap (256 colours draw the card: test/hud-fix.test.mjs)', () => {
  for (const name of NAMES) {
    const s = scene(name);
    for (const env of [{ NO_COLOR: '1' }, { LITGRAVITY_HUD_COLOR: '16' }, { LITGRAVITY_HUD_ASCII: '1' }, { COLORFGBG: '0;15' }, { COLORFGBG: '0;default;7' }, { TERM: 'dumb' }]) {
      const out = s.draw(140, { env });
      assert.ok(!out.includes('\n'), `${name} ${JSON.stringify(env)}`);
      assert.doesNotMatch(out, /48;2;255;160;51|180;140;255|[╭╰]/, `${name} ${JSON.stringify(env)}`);
    }
  }
  assert.ok(rowsOf(scene('ready').draw(140, { env: { COLORFGBG: '15;0' } })).length > 1, 'a dark ground keeps the card');
});

// The scene's three rows are the last three body rows: everything above them and the bottom edge are words and frame.
const wordRows = (out) => { const r = rowsOf(out); return [...r.slice(0, -4), r.at(-1)]; };

test('R10 only the scene follows the clock: words and frame paint the same bytes at any time; the rewind turns one step per ten seconds', () => {
  for (const name of ['ready', 'idle', 'signin']) {
    const s = scene(name);
    for (const ms of [250, 9000, 60_000]) assert.deepEqual(wordRows(s.draw(120, { now: s.now + ms })), wordRows(s.draw(120)), name);
  }
  const s = scene('rewind');
  const start = Math.ceil(s.now / 10_000) * 10_000;
  assert.equal(s.draw(120, { now: start + 1 }).split('\n')[1], s.draw(120, { now: start }).split('\n')[1]);
  assert.notEqual(s.draw(120, { now: start + 10_000 }).split('\n')[1], s.draw(120, { now: start }).split('\n')[1]);
});

// Three free scene rows with words in the middle one, as the card hands them to the scene.
const sceneRows = (width) => [Array(width).fill(null), [...Array(20).fill({ ch: 'w', fg: [1, 2, 3] }), ...Array(width - 20).fill(null)], Array(width).fill(null)];
const paintAt = (width, time, look = 'sunset') => { const rows = sceneRows(width); const sun = paintScene(rows, { look, time }); return { sun, cells: rows.flat().map((c) => (c ? `${c.ch}${c.fg}${c.bg ?? ''}${c.b ? '!' : ''}` : '')) }; };
const T = Date.UTC(2026, 10, 30, 9);

test('R10 a frame depends only on floor(time / 200 ms): the same step paints the same cells, the next one moves', () => {
  assert.equal(SCENE_STEP_MS, 200);
  for (const look of ['sunset', 'amber']) {
    for (const width of [80, 120]) {
      assert.deepEqual(paintAt(width, T + 600, look).cells, paintAt(width, T + 799, look).cells, `${look} ${width}: one step`);
      const moved = Array.from({ length: 10 }, (_, t) => paintAt(width, T + t * 200, look).cells.join()).filter((f, i, all) => i && f !== all[i - 1]).length;
      assert.ok(moved >= 5, `${look} ${width}: the scene moves in most of ten steps (${moved})`);
    }
  }
});

test('R10 one step changes a few cells and never a word, the sun never moves, and the pace is set in seconds', () => {
  for (const look of ['sunset', 'amber']) {
    for (const width of [80, 120]) {
      const first = paintAt(width, T, look);
      let worst = 0;
      let total = 0;
      for (let t = 0; t < 300; t += 1) {
        const a = paintAt(width, T + t * 200, look);
        const b = paintAt(width, T + (t + 1) * 200, look);
        const changed = a.cells.filter((c, i) => c !== b.cells[i]).length;
        worst = Math.max(worst, changed);
        total += changed;
        assert.deepEqual(b.sun, first.sun, 'the sun stands where it stood');
        b.cells.slice(width, width + 20).forEach((c) => assert.equal(c, 'w1,2,3', 'words win'));
      }
      assert.ok(worst <= 24, `${look} ${width}: at most 24 cells in one step (${worst})`);
      // Glints run a cell a second, stars twinkle once in nine seconds, slits sink every five: well under one cell change
      // per four columns a second, so the short step does not speed the scene up.
      assert.ok(total / 60 < width / 4, `${look} ${width}: ${(total / 60).toFixed(1)} cell changes a second`);
    }
  }
});

const PINNED_NOW = 1_797_000_000_000; // a whole second, a multiple of the scene step
test('R10 the card passes its clock to the scene: within one second only the scene rows change, in the amber look too', () => {
  for (const name of ['working', 'turn']) {
    // The scene's clock is pinned to a whole second and the frames step the injected clock, so nothing here depends on the
    // wall-clock phase the test runs in (a CI box that is slow, or lands mid-second, cannot change which steps are drawn).
    const s = scene(name, { at: PINNED_NOW });
    // The clocks on the card count whole seconds from the scene's own `now`, so they hold for the next 999 ms.
    const frames = [0, 200, 400, 600, 800].map((ms) => s.draw(120, { rows: 24, now: s.now + ms }));
    assert.ok(new Set(frames).size > 1, `${name}: the scene moves within a second`);
    for (const f of frames) assert.deepEqual(wordRows(f), wordRows(frames[0]), `${name}: words and frame hold`);
    const step = Math.ceil(s.now / SCENE_STEP_MS) * SCENE_STEP_MS;
    assert.equal(s.draw(120, { rows: 24, now: step }), s.draw(120, { rows: 24, now: step + SCENE_STEP_MS - 1 }), `${name}: one step, one frame`);
  }
});

test('colour keeps its meaning: amber while it is your turn, red on an error, bands at 70% and 90%', () => {
  const turn = scene('turn').draw(120);
  assert.doesNotMatch(turn, /180;140;255|38;2;255;45;1(?:38|49)/, 'no neon and no pink sun');
  assert.match(turn, /1;38;2;255;176;32m⚠ YOUR TURN/);
  assert.match(scene('error').draw(120), /38;2;255;94;94mERROR/);
  const hot = scene('warning').draw(120);
  assert.match(hot, /38;2;255;94;94m93%/);
  assert.match(hot, /38;2;224;175;60m78%/);
  assert.match(scene('working').draw(120), /38;2;255;99;55m42%/);
});

test('the brand pill runs the Tokyo Night stops, and every letter on it reads at 4.5:1 or better, on the card and in the row', () => {
  const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  assert.deepEqual(BRAND.map(hex), ['#7dcfff', '#7aa2f7', '#bb9af7', '#f7768e']);
  assert.equal(PILL_STOPS, BRAND, 'the row and the card share one set of stops');
  const letters = (out) => [...out.matchAll(/\u001b\[(?:1;)?38;2;(\d+);(\d+);(\d+)(?:;|m\u001b\[)48;2;(\d+);(\d+);(\d+)m([^\u001b]+)/g)]
    .flatMap((m) => [...m[7]].map((ch) => ({ ink: m.slice(1, 4).map(Number), ground: m.slice(4, 7).map(Number), ch })))
    .filter((c) => c.ch.trim() && c.ch !== '🔥');
  for (const round of [false, true]) {
    const row = letters(brandText('[🔥LIT v9.8.7]', 'truecolor', round));
    assert.equal(row.map((c) => c.ch).join(''), 'LITv9.8.7', `round ${round}: each letter on its own cell`);
    for (const c of row) assert.ok(contrast(c.ink, c.ground) >= 4.5, `${c.ch} on ${c.ground}: ${contrast(c.ink, c.ground).toFixed(2)}:1`);
  }
  const plain = brandText('[🔥LIT v9.8.7]', 'truecolor', false);
  assert.match(plain, /48;2;125;207;255m /, 'starts at #7dcfff');
  assert.match(plain, /48;2;247;118;142m \u001b\[0m$/, 'ends at #f7768e');
  for (const name of ['ready', 'working', 'rewind']) {
    const top = scene(name).draw(120).split('\n')[0];
    const card = letters(top);
    assert.equal(card.map((c) => c.ch).join('').slice(0, 3), 'LIT', `${name}: ${JSON.stringify(strip(top))}`);
    for (const c of card.slice(0, 3)) assert.ok(contrast(c.ink, c.ground) >= 4.5, `${name} ${c.ch}: ${contrast(c.ink, c.ground).toFixed(2)}:1`);
  }
});

test('dark ink keeps 4.5:1 on every step of the stage and amber pills', () => {
  const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const stops of [STAGE_STOPS, [[255, 176, 32], [255, 176, 32]]]) {
    stops.slice(1).forEach((to, s) => {
      for (let k = 0; k <= 8; k += 1) {
        const ground = stops[s].map((v, i) => v + (to[i] - v) * (k / 8));
        assert.ok((lum(ground) + 0.05) / (lum(PILL_INK) + 0.05) >= 4.5, `${ground}`);
      }
    });
  }
});

test("the script draws the card from agy's terminal_width, prints nothing but the line and stays small", () => {
  const s = scene('working');
  const run = (more) => spawnSync(process.execPath, [join(PLUGIN, 'hud', 'statusline.mjs')], { input: JSON.stringify({ ...s.payload, ...more }), env: s.env, encoding: 'utf8', detached: true }); // no controlling terminal to measure
  const card = run({ terminal_width: 100 });
  assert.equal(card.stderr, '');
  assert.ok(visibleWidth(rowsOf(card.stdout)[0]) === 100);
  for (const name of NAMES) assert.ok(Buffer.byteLength(scene(name).draw(200)) < 14_000, `${name}: ${Buffer.byteLength(scene(name).draw(200))}`);
});

test('the pill carries the manifest version on the top edge, beside the restart chip, and loses it first', () => {
  const version = pluginVersion();
  const s = scene('working');
  const top = (width) => rowsOf(strip(s.draw(width, { rows: 40 })))[0];
  assert.match(top(160), new RegExp(`^╭─ .🔥 LIT v${VERSION}. · `));
  assert.ok(!top(60).includes(version), top(60));
  // a newer install on disk adds the amber chip on the same edge: the version stays, both fit wide, the version goes first
  const p = paths(s.env, s.ws);
  mkdirSync(p.userPlugin, { recursive: true });
  writeFileSync(join(p.userPlugin, 'plugin.json'), JSON.stringify({ name: 'litgravity', version: '9.9.9' }));
  assert.match(top(160), new RegExp(`LIT v${VERSION}.*restart to 9\\.9\\.9`));
  assert.ok(!top(100).includes(version) || top(100).includes('restart to 9.9.9'), top(100));
  for (const width of [60, 80, 100, 160]) assert.equal(visibleWidth(top(width)), width, `${width}`);
});

test('a plugin whose manifest cannot be read draws the pill without a version, never "vunknown", and the status line exits 0', () => {
  const copy = mkdtempSync(join(tmpdir(), 'litgravity-noversion-'));
  try {
    cpSync(PLUGIN, copy, { recursive: true });
    unlinkSync(join(copy, 'plugin.json'));
    const s = scene('working');
    const run = spawnSync(process.execPath, [join(copy, 'hud', 'statusline.mjs')], { input: JSON.stringify({ ...s.payload, terminal_width: 160 }), env: s.env, encoding: 'utf8', detached: true });
    assert.equal(run.status, 0);
    assert.equal(run.stderr, '');
    assert.match(strip(run.stdout), /🔥 LIT/);
    assert.doesNotMatch(strip(run.stdout), /unknown/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a plugin whose manifest cannot be read keeps the one-row mark and the fallback mark without a version, never "vunknown"', () => {
  const copy = mkdtempSync(join(tmpdir(), 'litgravity-noversion-row-'));
  try {
    cpSync(PLUGIN, copy, { recursive: true });
    unlinkSync(join(copy, 'plugin.json'));
    const s = scene('working');
    const code = `import { renderStatus, fallbackLine } from ${JSON.stringify(join(copy, 'hud', 'render.mjs'))};
      const row = renderStatus(${JSON.stringify({ ...s.payload, terminal_width: 160 })}, { env: process.env, width: 160, rows: 12 });
      process.stdout.write(JSON.stringify({ row, fallback: fallbackLine(process.env) }));`;
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: s.env, encoding: 'utf8', detached: true });
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(run.stdout);
    assert.ok(!out.row.includes('\n'), 'a one-row draw, not the card');
    for (const [name, text] of Object.entries(out)) {
      assert.match(strip(text), /LIT/, name);
      assert.doesNotMatch(strip(text), /unknown/, `${name}: ${strip(text)}`);
    }
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});
