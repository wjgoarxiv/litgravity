import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLUGIN, ROOT, collect, sandbox } from './helpers.mjs';
import { pluginVersion, stateRoot } from '../plugin/hooks/lib/common.mjs';
import { uninstall } from '../lib/uninstall.mjs';
import { STATES, scene } from './hud-states.mjs';
import { doctor } from '../lib/doctor.mjs';
import * as render from '../plugin/hud/render.mjs';
import * as card from '../plugin/hud/card.mjs';

const { visibleWidth } = render;
const { CARD_MIN_HEIGHT, CARD_MIN_WIDTH } = card;
const hudForm = (...a) => render.hudForm(...a);
const lastFailure = (...a) => render.lastFailure(...a);
const recordFailure = (...a) => render.recordFailure(...a);
const xterm256 = (...a) => card.xterm256(...a);

// The HUD defects of the 2026-11-30 real-host run: 24-bit colour on a 256-colour terminal (D-HUD1), a card that silently
// became one row (D-HUD2), the LIT badge twice in one row (D-HUD3), and no version while a route runs.

const NAMES = Object.keys(STATES);
const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
const rowsOf = (out) => out.split('\n');
const TRUE = {};
const C256 = { COLORTERM: '', TERM: 'xterm-256color' };
const C16 = { COLORTERM: '', TERM: 'xterm' };
const DEPTHS = { truecolor: TRUE, 256: C256, 16: C16, plain: { NO_COLOR: '1' }, ascii: { ...C256, LITGRAVITY_HUD_ASCII: '1' } };
const TRUECOLOR_SEQ = /\u001b\[[0-9;]*(?:38|48);2;/;
const made = [];
const tmp = () => { const dir = mkdtempSync(join(tmpdir(), 'litgravity-hudfix-')); made.push(dir); return dir; };
test.after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

test('D-HUD2 the card is drawn in 256 colours: the same frame, words and sun as truecolor, in 38;5 values and no 24-bit escape', () => {
  for (const name of NAMES) {
    const s = scene(name);
    for (const width of [60, 80, 120, 160]) {
      const deep = s.draw(width, { env: TRUE });
      const mid = s.draw(width, { env: C256 });
      assert.ok(mid.includes('\n'), `${name} ${width}: the 256-colour terminal gets the card, not one row`);
      assert.doesNotMatch(mid, TRUECOLOR_SEQ, `${name} ${width}: no 24-bit escape on 256 colours`);
      assert.match(mid, /\u001b\[[0-9;]*38;5;\d+m/, `${name} ${width}: 256-colour values`);
      assert.equal(strip(mid), strip(deep), `${name} ${width}: the very same cells`);
      rowsOf(mid).forEach((row) => assert.equal(visibleWidth(row), width, `${name} ${width}: every row exactly as wide`));
    }
  }
});

test('D-HUD1 no 24-bit escape on 256 colours, 16 colours or no colour, in the card, the row and the narrow row', () => {
  for (const name of NAMES) {
    const s = scene(name);
    for (const depth of ['256', '16', 'plain', 'ascii']) {
      for (const [width, rows] of [[20, 12], [40, 40], [59, 40], [60, 19], [100, 12], [120, 40], [200, 60]]) {
        assert.doesNotMatch(s.draw(width, { rows, env: DEPTHS[depth] }), TRUECOLOR_SEQ, `${name} ${depth} ${width}x${rows}`);
      }
    }
  }
});

test('xterm256 picks the nearest cube or grey value, and never goes past 255', () => {
  assert.equal(xterm256([0, 0, 0]), 16);
  assert.equal(xterm256([255, 255, 255]), 231);
  assert.equal(xterm256([255, 0, 0]), 196);
  assert.equal(xterm256([8, 8, 8]), 232);
  assert.equal(xterm256([128, 128, 128]), 244);
  assert.equal(xterm256([255, 45, 149]), 198);
  for (const rgb of [[1, 2, 3], [250, 250, 250], [100, 200, 50], [42, 35, 64]]) assert.ok(xterm256(rgb) >= 16 && xterm256(rgb) <= 255);
});

test('D-HUD2 the compact one row is clean: never wider than the terminal, never empty, no card fragment, at every size below the card', () => {
  for (const name of NAMES) {
    for (const hostile of [false, true]) {
      const s = scene(name, { hostile });
      for (let width = 20; width <= 140; width += 7) {
        for (const rows of [12, CARD_MIN_HEIGHT - 1]) {
          for (const depth of ['truecolor', '256']) {
            const out = s.draw(width, { rows, env: DEPTHS[depth] });
            assert.ok(!out.includes('\n'), `${name} ${depth} ${width}x${rows}: one row`);
            assert.ok(visibleWidth(out) > 0 && visibleWidth(out) <= width, `${name} ${depth} ${width}x${rows}: ${visibleWidth(out)} cells`);
            assert.doesNotMatch(strip(out), /[╭╮╰╯]/);
          }
        }
      }
      for (const width of [20, 35, CARD_MIN_WIDTH - 1]) {
        const out = s.draw(width, { rows: 40, env: C256 });
        assert.ok(!out.includes('\n') && visibleWidth(out) <= width, `${name} ${width} wide, 40 high`);
      }
    }
  }
});

test('D-HUD3 the LIT badge appears once per row, and once per card, in every depth, glyph mode, width and state', () => {
  const badges = (text) => (strip(text).match(/\bLIT\b/g) ?? []).length;
  for (const name of NAMES) {
    for (const glyphs of ['round', 'basic']) {
      const s = scene(name, { glyphs });
      for (const depth of Object.keys(DEPTHS)) {
        for (const [width, rows] of [[30, 12], [60, 12], [80, 12], [120, 12], [160, 12], [60, 40], [120, 40], [200, 50]]) {
          for (const row of rowsOf(s.draw(width, { rows, env: DEPTHS[depth] }))) assert.ok(badges(row) <= 1, `${name} ${glyphs} ${depth} ${width}x${rows}: ${strip(row)}`);
        }
      }
    }
  }
});

test('the one row keeps the version while a route runs wherever there is room for it; the card pill shows it too', () => {
  for (const name of ['working', 'ignited', 'plan', 'review', 'team', 'turn', 'lanes']) {
    const s = scene(name);
    for (const depth of ['truecolor', '256']) {
      const row = strip(s.draw(200, { rows: 12, env: DEPTHS[depth] }));
      assert.match(row, /LIT v\d+\.\d+\.\d+/, `${name} ${depth}: ${row}`);
    }
    const card = strip(s.draw(160, { rows: 40, env: C256 })).split('\n');
    assert.ok(card[0].includes(`LIT v${pluginVersion()}`), `${name}: the card pill shows the version: ${card[0]}`);
    assert.doesNotMatch(strip(s.draw(60, { rows: 40, env: C256 })).split('\n')[0], /\bv\d+\.\d+/, `${name}: the narrowest card keeps only the mark`);
  }
});

// The released row (code at 627ae18, test/fixtures/hud-released-rows.json) is the floor: at every width the fixed row shows a superset
// of what it showed, minus the second LIT badge. A cut word of the released row (GRE) may grow into its whole word (GREEN).
const RELEASED = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'hud-released-rows.json'), 'utf8')).rows;
const tokens = (row) => row.match(/[\p{L}\p{N}][\p{L}\p{N}.%/:-]*/gu) ?? [];

test('the fixed row shows a superset of the released row at 80, 100, 120 and 160 columns, in the working state and four others, both depths', () => {
  assert.equal(Object.keys(RELEASED).length, 40);
  for (const [key, was] of Object.entries(RELEASED)) {
    const [name, depth, width] = key.split(' ');
    const now = strip(scene(name, { glyphs: 'basic' }).draw(Number(width), { rows: 12, env: DEPTHS[depth] }));
    assert.ok(visibleWidth(now) <= Number(width), `${key}: ${visibleWidth(now)} cells`);
    const noVersion = (text) => text.replace(/\bv\d+\.\d+\.\d+/g, 'vX');
    const left = tokens(noVersion(now));
    const old = tokens(noVersion(was));
    if (old.filter((t) => t === 'LIT').length > 1) old.splice(old.indexOf('LIT'), 1); // the route chip went; the mark stays
    for (const word of old) {
      const at = left.findIndex((t) => t.startsWith(word));
      assert.ok(at >= 0, `${key}: the released row showed "${word}"\n  released: ${was}\n  now:      ${now}`);
      left.splice(at, 1);
    }
  }
});

test('in the working state the effort tag and the stage words of the released row survive at 100 and 120 columns, and 80 keeps the context gauge', () => {
  const row = (width) => strip(scene('working', { glyphs: 'basic' }).draw(width, { rows: 12, env: TRUE }));
  for (const width of [100, 120, 160]) assert.match(row(width), /GF3\.8 \[medium\]/, String(width));
  assert.match(row(120), /PIN ✓ RED ✓/);
  assert.match(row(160), /PIN ✓ ━ RED ✓ ━ {2}GREEN/);
  assert.match(row(80), /ctx \[█▎░\] 42%\/1049k/);
  assert.match(row(160), /LIT v\d+\.\d+\.\d+/, 'the version shows where the released row had it');
});

test('hudForm says which form and, for the row, why in one line: size, colour, ground, glyphs, unknown width', () => {
  const dark = { COLORTERM: 'truecolor' };
  assert.deepEqual(hudForm({ env: dark, width: 120, rows: 40 }), { form: 'card', depth: 'truecolor', reason: null });
  assert.deepEqual(hudForm({ env: C256, width: 60, rows: 20 }), { form: 'card', depth: '256', reason: null });
  assert.equal(hudForm({ env: dark, width: 120, rows: 19 }).reason, `card needs ${CARD_MIN_WIDTH}x${CARD_MIN_HEIGHT}, terminal is 120x19`);
  assert.equal(hudForm({ env: C256, width: 59, rows: 40 }).reason, 'card needs 60x20, terminal is 59x40');
  assert.match(hudForm({ env: C256, width: 50, rows: null }).reason, /terminal is 50x\?/);
  assert.match(hudForm({ env: C16, width: 120, rows: 40 }).reason, /256 colours or truecolor and the terminal announces 16/);
  assert.match(hudForm({ env: { NO_COLOR: '1' }, width: 120, rows: 40 }).reason, /colour and it is off \(NO_COLOR/);
  assert.match(hudForm({ env: { ...dark, COLORFGBG: '0;15' }, width: 120, rows: 40 }).reason, /dark ground/);
  assert.match(hudForm({ env: { ...dark, LITGRAVITY_HUD_ASCII: '1' }, width: 120, rows: 40 }).reason, /ASCII mode/);
  assert.match(hudForm({ env: dark, width: null, rows: 40 }).reason, /width is unknown/);
  for (const env of [dark, C256, C16]) for (const [width, rows] of [[10, 5], [59, 40], [120, 19], [null, null]]) assert.ok(!hudForm({ env, width, rows }).reason?.includes('\n'));
});

async function check(env) {
  const out = collect();
  await doctor({ env: { ...env, LITGRAVITY_SKIP_HOST_TOOLS: '1' }, flags: { offline: true, json: true }, cwd: tmp(), print: out.print });
  return JSON.parse(out.text()).checks;
}

test('doctor says why the card is not drawn, that the script does nothing until install --status-line, and whether drawing works', async () => {
  const { env } = sandbox();
  const small = await check({ ...env, COLORTERM: 'truecolor', COLUMNS: '50', LINES: '15' });
  assert.equal(small.find((c) => c.name === 'status line form').detail, 'the one row in this terminal: card needs 60x20, terminal is 50x15');
  const big = await check({ ...env, COLORTERM: 'truecolor', COLUMNS: '120', LINES: '40' });
  assert.equal(big.find((c) => c.name === 'status line form').detail, 'the framed card in this terminal (120x40, truecolor)');
  const mid = await check({ ...env, ...C256, COLUMNS: '120', LINES: '40' });
  assert.equal(mid.find((c) => c.name === 'status line form').detail, 'the framed card in this terminal (120x40, 256 colours)');
  const plain = await check({ ...env, NO_COLOR: '1', COLUMNS: '120', LINES: '40' });
  assert.match(plain.find((c) => c.name === 'status line form').detail, /colour and it is off/);
  const row = small.find((c) => c.name === 'status line');
  assert.match(row.detail, /agy never runs the LitGravity status line script until `install --scope user --status-line`/);
  const draws = small.find((c) => c.name === 'status line draws');
  assert.equal(draws.status, 'PASS');
});

test('a drawing failure the script recorded is named by doctor with its time and message, and read back', async () => {
  const { env } = sandbox();
  assert.equal(lastFailure(env), null);
  const at = Date.now() - 60_000;
  recordFailure(new Error('boom in the card\nsecond line'), env, at);
  assert.deepEqual(lastFailure(env), { at, message: 'boom in the card second line' });
  const rows = await check({ ...env, COLORTERM: 'truecolor', COLUMNS: '120', LINES: '40' });
  const draws = rows.find((c) => c.name === 'status line draws');
  assert.equal(draws.status, 'WARN');
  assert.ok(draws.detail.includes(`failed in agy at ${new Date(at).toISOString()} (boom in the card second line) and printed the brand alone`), draws.detail);
  assert.match(draws.detail, /exits 0 so agy does not switch the status line off/);
});

test('the failure note ends with the next successful draw, ages out after a day, and goes with a user-scope uninstall', async () => {
  const s = scene('working');
  const run = () => spawnSync(process.execPath, [join(PLUGIN, 'hud', 'statusline.mjs')], { input: JSON.stringify({ ...s.payload, terminal_width: 100 }), env: s.env, encoding: 'utf8', detached: true });
  recordFailure(new Error('older bug'), s.env);
  assert.ok(lastFailure(s.env), 'recorded');
  assert.equal(run().status, 0);
  assert.equal(lastFailure(s.env), null, 'a drawing that works again clears the warning');

  const { env } = sandbox();
  const at = Date.now();
  recordFailure(new Error('old'), env, at - 25 * 3_600_000);
  recordFailure(new Error('new'), env, at - 3_600_000);
  assert.equal(lastFailure(env, at)?.message, 'new');
  assert.equal(lastFailure(env, at + 24 * 3_600_000), null, 'a note a day old or more is history');
  assert.equal(lastFailure(env, at + 30 * 3_600_000), null);

  const project = tmp();
  await uninstall({ env, flags: { yes: true, scope: 'project' }, cwd: project, print: collect().print });
  assert.ok(lastFailure(env), 'a project uninstall leaves the status line, so the note stays');
  await uninstall({ env, flags: { yes: true, scope: 'user' }, cwd: project, print: collect().print });
  assert.equal(lastFailure(env), null, 'the user-scope uninstall removes it');
});

test('the failure note keeps no secret and no home folder: tokens are masked and the home reads as ~', () => {
  const { env } = sandbox();
  const token = ['sk', 'y'.repeat(24)].join('-');
  const assignment = ['API_TOKEN', 'a-test-value'].join('=');
  recordFailure(new Error(`bad ${token} while reading ${env.HOME}/project/notes.md with ${assignment}`), env);
  const { message } = lastFailure(env);
  assert.doesNotMatch(message, new RegExp(token));
  assert.doesNotMatch(message, /a-test-value/);
  assert.ok(!message.includes(env.HOME), message);
  assert.match(message, /~\/project\/notes\.md/);
});

test('doctor draws its sample without writing the font answer the status line keeps', async () => {
  const { env } = sandbox();
  delete env.LITGRAVITY_HUD_GLYPHS; // `auto` is the setting that looks at the fonts and keeps the answer
  const glyphs = join(stateRoot(env), 'hud', 'glyphs.json');
  await check({ ...env, COLORTERM: 'truecolor', COLUMNS: '120', LINES: '40' });
  assert.ok(!existsSync(glyphs), 'doctor wrote glyphs.json');
  render.renderStatus({ terminal_width: 120 }, { env: { ...env, COLORTERM: 'truecolor' }, columns: 120, rows: 40 });
  assert.ok(existsSync(glyphs), 'the status line itself keeps the answer (the control)');
});

test('a terminal that announces only 256 colours gets the card; Terminal.app with no background hint keeps the row unless asked', () => {
  const tmuxLike = { TERM: 'xterm-256color' };
  assert.equal(hudForm({ env: tmuxLike, width: 120, rows: 40 }).form, 'card');
  const apple = { TERM: 'xterm-256color', TERM_PROGRAM: 'Apple_Terminal' };
  const held = hudForm({ env: apple, width: 120, rows: 40 });
  assert.equal(held.form, 'row');
  assert.match(held.reason, /Terminal\.app announces 256 colours and no background.*LITGRAVITY_HUD_COLOR=256/);
  assert.equal(hudForm({ env: { ...apple, COLORFGBG: '15;0' }, width: 120, rows: 40 }).form, 'card', 'a dark background hint draws it');
  assert.equal(hudForm({ env: { ...apple, COLORFGBG: '0;15' }, width: 120, rows: 40 }).form, 'row', 'a light one never does');
  assert.equal(hudForm({ env: { ...apple, LITGRAVITY_HUD_COLOR: '256' }, width: 120, rows: 40 }).form, 'card', 'the product variable opts in');
  assert.equal(hudForm({ env: { ...apple, COLORTERM: 'truecolor' }, width: 120, rows: 40 }).form, 'card');
  assert.equal(hudForm({ env: { TERM_PROGRAM: 'Apple_Terminal' }, width: 120, rows: 40 }).form, 'row', 'no depth announced: the released row');
});

test('doctor names the Terminal.app opt-in, and the opt-in turns the doctor line to the card', async () => {
  const { env } = sandbox();
  const apple = { ...env, ...C256, TERM_PROGRAM: 'Apple_Terminal', COLUMNS: '120', LINES: '40' };
  const held = await check(apple);
  assert.match(held.find((c) => c.name === 'status line form').detail, /^the one row in this terminal: Terminal\.app .*LITGRAVITY_HUD_COLOR=256/);
  const opted = await check({ ...apple, LITGRAVITY_HUD_COLOR: '256' });
  assert.equal(opted.find((c) => c.name === 'status line form').detail, 'the framed card in this terminal (120x40, 256 colours)');
});
