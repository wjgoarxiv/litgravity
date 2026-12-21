import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paths } from '../lib/paths.mjs';
import { litgravityData } from '../plugin/hooks/lib/extensions.mjs';
import { hasIconFont, roundGlyphs, userFontFolder } from '../plugin/hud/glyphs.mjs';
import { renderStatus } from '../plugin/hud/render.mjs';
import { ONE_ROW } from './helpers.mjs';

test('a relative XDG_DATA_HOME counts as not set', () => {
  for (const XDG_DATA_HOME of ['data', './data', '']) {
    const env = { HOME: '/h', XDG_DATA_HOME };
    assert.equal(userFontFolder(env, 'linux'), join('/h', '.local', 'share', 'fonts'));
    assert.deepEqual([paths(env).data, litgravityData(env)], Array(2).fill(join('/h', '.local', 'share', 'litgravity')));
  }
  assert.equal(userFontFolder({ HOME: '/h', XDG_DATA_HOME: '/d' }, 'linux'), join('/d', 'fonts'));
});

// The one answer every surface reads: the square escape, then the terminal, then SSH, then an installed icon font.

const never = () => assert.fail('the fonts were read');
const round = (env, iconFont = never) => roundGlyphs(env, { iconFont });

test('auto is the only choice: LITGRAVITY_HUD_GLYPHS=square is the one escape, and no other word forces a form', () => {
  for (const value of ['square', 'SQUARE']) assert.equal(round({ LITGRAVITY_HUD_GLYPHS: value, WT_SESSION: 'x', TERM_PROGRAM: 'ghostty' }), false, value);
  for (const value of ['round', 'nerd', 'NERD', 'basic', 'nonsense']) {
    assert.equal(round({ LITGRAVITY_HUD_GLYPHS: value, SSH_CONNECTION: 'x' }), false, `${value} over SSH is still auto, and auto says no there`);
    assert.equal(round({ LITGRAVITY_HUD_GLYPHS: value, WT_SESSION: 'x' }), true, `${value} on a terminal that draws caps is auto`);
  }
  assert.equal(round({ LITGRAVITY_HUD_GLYPHS: 'auto', WT_SESSION: 'x' }), true, 'auto asks on');
});

const NOW = Date.parse('2026-12-21T09:00:00Z');
// A status line drawn in a throwaway home whose kept font answer is `font`, so no test reads this machine's fonts.
function drawRow(env = {}, font = false) {
  const home = mkdtempSync(join(tmpdir(), 'litgravity-glyph-draw-'));
  const full = { HOME: home, XDG_STATE_HOME: join(home, 'state'), XDG_DATA_HOME: join(home, 'data'), COLORTERM: 'truecolor', ...env };
  mkdirSync(join(home, 'state', 'litgravity', 'hud'), { recursive: true });
  writeFileSync(join(home, 'state', 'litgravity', 'hud', 'glyphs.json'), JSON.stringify({ at: NOW, font }));
  const input = { model: { display_name: 'Gemini 3.8 Flash (Medium)' }, context_window: { used_percentage: 42, context_window_size: 1048576 }, quota: [{ model: 'Gemini 3.8 Flash', remaining_fraction: 0.72, reset_in_seconds: 7500 }] };
  const row = renderStatus(input, { env: full, now: NOW, width: 200, ...ONE_ROW });
  return { home, env: full, raw: row, text: row.replace(/\u001b\[[0-9;]*m/g, '') };
}
const GAUGES = /ctx (\S+) 42%.*quota (\S+) 28%/u;

test('a choice an older install saved is read as auto, and the status line never reads it', () => {
  for (const saved of ['square', 'round', 'nerd', 'nonsense']) {
    const home = mkdtempSync(join(tmpdir(), 'litgravity-glyph-saved-'));
    const env = { HOME: home, XDG_DATA_HOME: join(home, 'data'), WT_SESSION: 'x' };
    mkdirSync(join(home, 'data', 'litgravity'), { recursive: true });
    writeFileSync(join(home, 'data', 'litgravity', 'config.json'), `${JSON.stringify({ glyphs: saved })}\n`);
    assert.equal(round(env), true, `${saved}: a terminal that draws the caps still gets them`);
    assert.equal(round({ ...env, WT_SESSION: undefined }, () => false), false, `${saved}: no font, no caps`);
    assert.equal(round({ ...env, WT_SESSION: undefined }, () => true), true, `${saved}: a font, caps`);
  }
});

test('auto with no font draws no brackets and no cap glyphs, in every colour depth', () => {
  for (const depth of [{}, { LITGRAVITY_HUD_COLOR: '256' }, { LITGRAVITY_HUD_COLOR: '16' }, { NO_COLOR: '1' }, { LITGRAVITY_HUD_ASCII: '1' }]) {
    const { text } = drawRow(depth, false);
    const [, ctx, quota] = GAUGES.exec(text) ?? assert.fail(`no gauges: ${text}`);
    for (const gauge of [ctx, quota]) assert.doesNotMatch(gauge, /[[\]]/u, `${JSON.stringify(depth)} ${gauge}`);
    assert.doesNotMatch(text, /[\ue0b6\ue0b4]/u, JSON.stringify(depth));
    assert.match(ctx, /^[█▏▎▍▌▋▊▉░#.:+-]{3}$/u, 'three cells, as before');
    assert.match(quota, /^[█▏▎▍▌▋▊▉░#.:+-]{2}$/u, 'two cells, as before');
  }
});

test('auto with an icon font draws the gauges round, the same cells between the caps', () => {
  const { raw, text } = drawRow({}, true);
  assert.match(raw, /\ue0b6/u);
  assert.match(raw, /\ue0b4/u);
  assert.doesNotMatch(text, /ctx \[|quota \[/u);
  assert.match(text, /ctx \ue0b6[█▏▎▍▌▋▊▉ ]{3}\ue0b4 42%/u);
});

test('the escape draws the plain form where a font is here and where the terminal draws caps', () => {
  for (const env of [{ LITGRAVITY_HUD_GLYPHS: 'square' }, { LITGRAVITY_HUD_GLYPHS: 'square', KITTY_WINDOW_ID: '1' }]) {
    const { text } = drawRow(env, true);
    assert.doesNotMatch(text, /[\ue0b6\ue0b4]/u, JSON.stringify(env));
    const [, ctx] = GAUGES.exec(text) ?? assert.fail(text);
    assert.match(ctx, /^[█▏▎▍▌▋▊▉░]{3}$/u);
  }
});

test('a terminal that draws the caps itself says yes, over SSH too', () => {
  for (const env of [{ WT_SESSION: 'x' }, { TERM_PROGRAM: 'vscode' }, { TERM_PROGRAM: 'WezTerm' }, { TERM_PROGRAM: 'ghostty' }, { TERM: 'xterm-kitty' }, { KITTY_WINDOW_ID: '1' }]) {
    assert.equal(round(env), true);
    assert.equal(round({ ...env, SSH_CONNECTION: 'x' }), true);
  }
});

test('over SSH the fonts here say nothing; elsewhere an installed icon font decides', () => {
  assert.equal(round({ SSH_CONNECTION: 'x' }), false);
  for (const font of [true, false]) assert.equal(round({ TERM_PROGRAM: 'Apple_Terminal' }, () => font), font);
});

test('the font folders are read by name only, to a depth and a number, with no link followed', () => {
  const at = mkdtempSync(join(tmpdir(), 'litgravity-fonts-'));
  const has = (more) => hasIconFont({}, { folders: [at, join(at, 'missing')], ...more });
  assert.equal(has(), false);
  for (const name of ['Menlo.ttc', 'Nerd Font notes.txt', 'Conflict.ttf']) writeFileSync(join(at, name), '');
  assert.equal(has(), false);
  const other = mkdtempSync(join(tmpdir(), 'litgravity-linked-'));
  writeFileSync(join(other, 'HackNerdFont-Regular.ttf'), '');
  symlinkSync(other, join(at, 'link'));
  assert.equal(has(), false, 'a linked folder is not walked');
  mkdirSync(join(at, 'a', 'b', 'c', 'd'), { recursive: true });
  writeFileSync(join(at, 'a', 'b', 'c', 'd', 'HackNerdFont-Regular.ttf'), '');
  assert.equal(has(), false, 'too deep');
  writeFileSync(join(at, 'a', 'b', 'JetBrainsMonoNerdFontMono-Regular.ttf'), '');
  assert.equal(has(), true);
  assert.equal(has({ limit: 2 }), false, 'a bounded read');
  for (const name of ['CaskaydiaCoveNF-Regular.otf', 'Symbols Nerd Font.ttf', 'MesloLGS NF Regular.ttf']) {
    const one = mkdtempSync(join(tmpdir(), 'litgravity-font-'));
    writeFileSync(join(one, name), '');
    assert.equal(hasIconFont({}, { folders: [one] }), true, name);
  }
});

test('the font answer is kept for a day in the state folder', () => {
  const home = mkdtempSync(join(tmpdir(), 'litgravity-glyphs-'));
  const env = { HOME: home, XDG_STATE_HOME: join(home, 'state'), XDG_DATA_HOME: join(home, 'data') };
  const now = Date.now();
  const first = roundGlyphs(env, { now });
  const file = join(home, 'state', 'litgravity', 'hud', 'glyphs.json');
  assert.ok(existsSync(file));
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { at: now, font: first });
  const kept = (font, at) => { writeFileSync(file, JSON.stringify({ at, font })); return roundGlyphs(env, { now }); };
  assert.equal(kept(!first, now - 60_000), !first, 'a fresh answer is used');
  assert.equal(kept(!first, now - 25 * 3_600_000), first, 'an old one is asked again');
  assert.equal(kept(!first, now + 60_000), first, 'one from the future too');
  writeFileSync(file, 'not json');
  utimesSync(file, 0, 0);
  assert.equal(roundGlyphs(env, { now }), first);
});
