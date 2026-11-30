// ANSI to PNG for the HUD captures of scripts/qa-host.mjs. A capture is parsed into a grid of cells and drawn as a page in which
// every cell has a fixed width, so the picture does not depend on which monospace font the machine has; blocks, box lines and
// the round caps are drawn as shapes. Google Chrome (headless, throwaway profile, mock keychain) turns the page into a PNG.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CHROME = process.env.SHOT_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const FONT_SIZE = 15;
const CW = Math.round(FONT_SIZE * 0.6);
const LH = Math.round(FONT_SIZE * 1.4);
const PAD = 16;
const BAR = 32;
const MARGIN = 24;
const GAP = 20;
const LINE = 1.4;

const THEME = {
  page: '#0f0a17', window: '#1a1124', bar: '#231732', edge: '#3b2953', title: '#a593bd', fg: '#e9e0f5',
  ansi: ['#2b2039', '#ff5c8a', '#4fe0a5', '#ffcc66', '#7aa2ff', '#d18cff', '#5fe1ff', '#d9cfe6', '#6f5d86', '#ff86a8', '#82f3c6', '#ffe08a', '#a3c0ff', '#e3b0ff', '#93efff', '#ffffff'],
};

const hex = (r, g, b) => `#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
const STEPS = [0, 95, 135, 175, 215, 255];
function color256(n) {
  if (n < 16) return THEME.ansi[n];
  if (n < 232) { const i = n - 16; return hex(STEPS[Math.floor(i / 36)], STEPS[Math.floor(i / 6) % 6], STEPS[i % 6]); }
  const v = 8 + (n - 232) * 10;
  return hex(v, v, v);
}

const ZERO = (cp) => (cp >= 0x300 && cp <= 0x36f) || cp === 0x200d || cp === 0x200b || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x1f3fb && cp <= 0x1f3ff);
const WIDE = (cp) => (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd);
export const cellWidth = (cp) => (ZERO(cp) ? 0 : WIDE(cp) ? 2 : 1);

const plain = () => ({ fg: null, bg: null, bold: false, dim: false, italic: false, underline: false, inverse: false });

/** The text of a `tmux capture-pane -e -p` as rows of cells { ch, w, fg, bg, bold, dim, italic, underline, inverse }. */
export function parseAnsi(text) {
  const rows = [[]];
  let style = plain();
  const sgr = (params) => {
    const p = params === '' ? [0] : params.split(/[;:]/).map((v) => Number(v || 0));
    for (let i = 0; i < p.length; i += 1) {
      const c = p[i];
      if (c === 0) style = plain();
      else if (c === 1) style.bold = true;
      else if (c === 2) style.dim = true;
      else if (c === 3) style.italic = true;
      else if (c === 4) style.underline = true;
      else if (c === 7) style.inverse = true;
      else if (c === 22) { style.bold = false; style.dim = false; }
      else if (c === 23) style.italic = false;
      else if (c === 24) style.underline = false;
      else if (c === 27) style.inverse = false;
      else if (c >= 30 && c <= 37) style.fg = THEME.ansi[c - 30];
      else if (c >= 90 && c <= 97) style.fg = THEME.ansi[c - 82];
      else if (c >= 40 && c <= 47) style.bg = THEME.ansi[c - 40];
      else if (c >= 100 && c <= 107) style.bg = THEME.ansi[c - 92];
      else if (c === 39) style.fg = null;
      else if (c === 49) style.bg = null;
      else if (c === 38 || c === 48) {
        let value = null;
        if (p[i + 1] === 5) { value = color256(p[i + 2] ?? 0); i += 2; } else if (p[i + 1] === 2) { value = hex(p[i + 2] ?? 0, p[i + 3] ?? 0, p[i + 4] ?? 0); i += 4; }
        if (c === 38) style.fg = value; else style.bg = value;
      }
    }
  };
  const src = String(text).replace(/\r\n/g, '\n');
  for (let i = 0; i < src.length;) {
    if (src[i] === '\u001b') {
      const csi = /^\u001b\[([0-9;:?]*)([@-~])/.exec(src.slice(i, i + 64));
      if (csi) { if (csi[2] === 'm') sgr(csi[1]); i += csi[0].length; continue; }
      const osc = /^\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/.exec(src.slice(i, i + 512));
      i += osc ? osc[0].length : 2;
      continue;
    }
    const cp = src.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    i += ch.length;
    if (ch === '\n') { rows.push([]); continue; }
    if (cp < 0x20 || ch === '\r') continue;
    const w = cellWidth(cp);
    const row = rows[rows.length - 1];
    if (w === 0) { if (row.length) row[row.length - 1].ch += ch; continue; }
    row.push({ ch, w, ...style });
  }
  while (rows.length > 1 && rows[rows.length - 1].length === 0) rows.pop();
  return rows;
}

// Shapes, as CSS boxes inside a cell: [left, top, right, bottom] in percent, so neighbours tile without gaps.
const BLOCKS = { '█': [0, 0, 0, 0], '▀': [0, 0, 0, 50], '▄': [0, 50, 0, 0], '▌': [0, 0, 50, 0], '▐': [50, 0, 0, 0] };
[...'▁▂▃▄▅▆▇'].forEach((ch, i) => { BLOCKS[ch] = [0, 100 - ((i + 1) / 8) * 100, 0, 0]; });
const SHADES = { '░': 0.2, '▒': 0.4, '▓': 0.6 };
// Light box lines as arms from the cell centre: up, right, down, left.
const ARMS = { '│': [1, 0, 1, 0], '─': [0, 1, 0, 1], '╭': [0, 1, 1, 0], '╮': [0, 0, 1, 1], '╰': [1, 1, 0, 0], '╯': [1, 0, 0, 1] };
const CAPS = { '': 'left:8%;right:0;top:10%;bottom:10%;border-radius:100% 0 0 100% / 50% 0 0 50%', '': 'left:0;right:8%;top:10%;bottom:10%;border-radius:0 100% 100% 0 / 0 50% 50% 0' };

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const box = (l, t, r, b, color, extra = '') => `<i style="left:${l}%;top:${t}%;right:${r}%;bottom:${b}%;background:${color};${extra}"></i>`;

function cellHtml(cell) {
  let fg = cell.fg ?? THEME.fg;
  let bg = cell.bg;
  if (cell.inverse) { const f = fg; fg = bg ?? THEME.window; bg = f; }
  const css = [`width:${cell.w * CW}px`, `color:${fg}`];
  if (bg) css.push(`background:${bg}`);
  if (cell.bold) css.push('font-weight:700');
  if (cell.dim) css.push('opacity:.6');
  if (cell.italic) css.push('font-style:italic');
  if (cell.underline) css.push('text-decoration:underline');
  let inner = '';
  if (BLOCKS[cell.ch]) inner = box(...BLOCKS[cell.ch], fg);
  else if (SHADES[cell.ch]) inner = box(0, 0, 0, 0, fg, `opacity:${SHADES[cell.ch]}`);
  else if (ARMS[cell.ch]) {
    const [u, r, d, l] = ARMS[cell.ch];
    const v = (top, bottom) => `<i style="left:calc(50% - ${LINE / 2}px);width:${LINE}px;top:${top};bottom:${bottom};background:${fg}"></i>`;
    const h = (left, right) => `<i style="top:calc(50% - ${LINE / 2}px);height:${LINE}px;left:${left};right:${right};background:${fg}"></i>`;
    inner = [u && v('0', `calc(50% - ${LINE / 2}px)`), d && v(`calc(50% - ${LINE / 2}px)`, '0'), l && h('0', `calc(50% - ${LINE / 2}px)`), r && h(`calc(50% - ${LINE / 2}px)`, '0')].filter(Boolean).join('');
  } else if (CAPS[cell.ch]) inner = `<i style="${CAPS[cell.ch]};background:${fg}"></i>`;
  else inner = esc(cell.ch);
  return `<b class="c" style="${css.join(';')}">${inner}</b>`;
}

const rowHtml = (cells) => `<div class="l">${cells.map(cellHtml).join('') || '&nbsp;'}</div>`;
const widthOf = (item) => Math.max(item.cols ?? 0, ...item.rows.map((r) => r.reduce((n, c) => n + c.w, 0)), 1);
const sizeOf = (item) => ({ w: widthOf(item) * CW + 2 * PAD + 2, h: BAR + 2 * PAD + Math.max(item.rows.length, 1) * LH + 2 });

/** The page for one or more captures: [{ title, rows, cols? }]. */
export function pageHtml(items) {
  const wins = items.map((item) => `<section class="win" style="width:${sizeOf(item).w - 2}px"><div class="bar">${esc(item.title ?? '')}</div><div class="term">${item.rows.map(rowHtml).join('')}</div></section>`).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:${THEME.page}}
body{padding:${MARGIN}px;display:flex;flex-direction:column;align-items:flex-start;gap:${GAP}px;box-sizing:border-box}
.win{background:${THEME.window};border:1px solid ${THEME.edge};border-radius:10px;overflow:hidden}
.bar{height:${BAR}px;line-height:${BAR}px;padding:0 14px;background:${THEME.bar};border-bottom:1px solid ${THEME.edge};color:${THEME.title};font:600 12.5px/${BAR}px "JetBrainsMono Nerd Font Mono","JetBrains Mono",Menlo,monospace}
.term{padding:${PAD}px;font:${FONT_SIZE}px/${LH}px "JetBrainsMono Nerd Font Mono","JetBrains Mono",Menlo,"Apple SD Gothic Neo","Apple Color Emoji",monospace;color:${THEME.fg}}
.l{white-space:nowrap;height:${LH}px;font-size:0}
.c{position:relative;display:inline-block;height:${LH}px;font-size:${FONT_SIZE}px;line-height:${LH}px;text-align:center;overflow:visible;vertical-align:top}
.c i{position:absolute;display:block}
</style></head><body>${wins}</body></html>`;
}

export function pageSize(items) {
  const sizes = items.map(sizeOf);
  return { w: Math.max(...sizes.map((s) => s.w)) + 2 * MARGIN, h: sizes.reduce((n, s) => n + s.h, 0) + GAP * (sizes.length - 1) + 2 * MARGIN };
}

/** Draws `items` into `png` with headless Chrome. Files it makes go under `workDir`. Returns { ok } or { ok: false, error }. */
export function renderPng(items, png, workDir) {
  mkdirSync(workDir, { recursive: true });
  const html = join(workDir, `${basename(png, '.png')}.html`);
  writeFileSync(html, pageHtml(items));
  const { w, h } = pageSize(items);
  const r = spawnSync(CHROME, [
    '--headless=new', '--use-mock-keychain', '--password-store=basic', `--user-data-dir=${join(workDir, 'profile')}`, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=2', '--font-render-hinting=none', `--window-size=${w},${h}`, `--screenshot=${png}`, pathToFileURL(html).href,
  ], { stdio: 'ignore', timeout: 60_000, killSignal: 'SIGKILL' });
  return existsSync(png) ? { ok: true } : { ok: false, error: r.error?.code ?? `Chrome exited ${r.status}` };
}
