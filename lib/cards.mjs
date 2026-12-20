// The install and uninstall screens for a person at a terminal: a card per question, a row per finished step, a panel
// for the plan and the result, a card for the work. Round or square (plugin/hud/glyphs.mjs) is decided once per run. openCards() answers null wherever the plain lines must stay as they are (a pipe, CI,
// --yes, --dry-run, TERM=dumb, LITGRAVITY_AGENT_FILE, a window under 40x12); callers then print those.
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { colorDepth, lightGround } from '../plugin/hud/render.mjs';
import { BRAND, toneInk } from '../plugin/hud/card.mjs';
import { CAPS, roundGlyphs } from '../plugin/hud/glyphs.mjs';
import { displayWidth } from '../plugin/hooks/lib/rewind/gauge.mjs';
import { markDepth, markRows } from './mark.mjs';
import { readUserAutoHandoff } from '../plugin/hooks/lib/context-pressure.mjs';

const SMALLEST = { columns: 40, rows: 12 };
const WIDEST = 100;
const SETTLE_MS = 30; // keys typed before a card shows are dropped
const ECHO_MS = 400; // an Enter this soon after a y or n belongs to that answer, not to the next card
const VALUE_AT = 24; // the column every value starts at, in folded rows, panels and work steps
const TEXT_AT = 3;

// Tokyo Night: [truecolor, nearest of the 256 colours, basic code]. The LIT tag pill runs the brand stops (cyan, blue,
// magenta, red) with tone-on-tone letters; every other filled part takes the dark ink.
const TONES = {
  pink: [[187, 154, 247], 141, 95], violet: [[122, 162, 247], 111, 94], accent: [[125, 207, 255], 117, 96], orange: [[255, 158, 100], 215, 93], ink: [[22, 22, 30], 234, 30],
  good: [[158, 206, 106], 149, 92], warn: [[224, 175, 104], 179, 93], bad: [[247, 118, 142], 210, 91],
  cyan: [BRAND[0], 117, 96], blue: [BRAND[1], 111, 94], magenta: [BRAND[2], 141, 95], red: [BRAND[3], 210, 91],
};
const RAMPS = { border: ['pink', 'violet', 'accent'], pill: ['cyan', 'blue', 'magenta', 'red'], button: ['pink', 'violet'], bad: ['bad', 'bad'] };
const DRAWN = { line: '╭╮╰╯─│', heavy: '╔╗╚╝═║', good: '✓', bad: '✗', warn: '!', plan: '·', busy: '⠿', here: '❯', arrows: '← →' };
const TYPED = { line: '++++-|', heavy: '####=#', good: 'ok', bad: 'x', warn: '!', plan: '-', busy: '*', here: '>', arrows: 'Left Right' };
const SPELLED = { '·': '-', '—': '-', '→': '->', '…': '...' };

const width = (text) => displayWidth(text.replace(/\x1b\[[0-9;]*m/g, ''));
const fill = (text, to) => text + ' '.repeat(Math.max(0, to - width(text)));

/** Breaks text at spaces to `to` columns and keeps its indent; a longer word runs on to the next row, never cut off. */
export function flow(text, to) {
  const indent = text.match(/^ */)[0];
  const rows = [];
  let row = '';
  for (let word of text.trim().split(/ +/)) {
    if (row && width(`${indent}${row} ${word}`) <= to) {
      row += ` ${word}`;
      continue;
    }
    if (row) rows.push(row);
    while (width(indent + word) > to) {
      let head = '';
      for (const ch of word) {
        if (width(indent + head + ch) > to) break;
        head += ch;
      }
      rows.push(head);
      word = word.slice(head.length);
    }
    row = word;
  }
  return [...rows, row].map((r) => indent + r);
}

function brush(depth) {
  const sgr = (codes, text) => (depth === 'plain' || text === '' ? text : `\x1b[${codes.join(';')}m${text}\x1b[0m`);
  const colour = ([rgb, c256, c16], ground) => {
    if (depth === 'truecolor') return `${ground ? 48 : 38};2;${rgb.join(';')}`;
    return depth === '256' ? `${ground ? 48 : 38};5;${c256}` : String(c16 + (ground ? 10 : 0));
  };
  // One ramp over `of` columns, starting at column `from`, so a border broken by its title stays one ramp.
  const ramp = (name, text, { from = 0, of = [...text].length, ground = false } = {}) => {
    const tones = RAMPS[name].map((tone) => TONES[tone]);
    const toneAt = (i) => {
      const t = Math.min(1, (from + i) / Math.max(1, of - 1)) * (tones.length - 1);
      const k = Math.min(tones.length - 2, Math.floor(t));
      const near = tones[Math.round(t)];
      const mixed = tones[k][0].map((v, c) => Math.round(v + (tones[k + 1][0][c] - v) * (t - k)));
      return [mixed, near[1], near[2]];
    };
    // On the pill's truecolor ground each letter takes its cell's own hue; elsewhere the dark ink.
    const toneOnTone = ground && name === 'pill' && depth === 'truecolor';
    const at = (i, ch) => {
      const tone = toneAt(i);
      if (!ground) return colour(tone);
      return `${colour(toneOnTone ? [toneInk(tone[0], ch)] : TONES.ink)};${colour(tone, true)}`;
    };
    let out = '';
    let run = '';
    let code = null;
    const close = () => { if (run) out += sgr(ground ? ['1', code] : [code], run); };
    [...text].forEach((ch, i) => {
      const next = at(i, ch);
      if (next !== code) {
        close();
        run = '';
        code = next;
      }
      run += ch;
    });
    close();
    return out;
  };
  return { ramp, bold: (t) => sgr(['1'], t), dim: (t) => sgr(['2'], t), tone: (name, t) => sgr(['1', colour(TONES[name])], t) };
}

const capital = (label) => label[0].toUpperCase() + label.slice(1);
/** Panel rows for what is about to happen, from `[label, value]` pairs. */
export const planned = (pairs) => pairs.map(([label, value]) => ({ mark: 'plan', label: capital(label), value }));

/** The stops ←/→ move between, after off: 10 to 95 in fives. ↑/↓ and typed digits reach every percent from 1 to 99. */
export const DIAL_STOPS = Object.freeze(Array.from({ length: 18 }, (_, i) => 10 + 5 * i));

/** One key's move on the dial. `value` is a percent, or null for off; the answer is clamped, never wrapped. */
export function dialMove(value, key) {
  if (key === 'right') return value === null ? DIAL_STOPS[0] : DIAL_STOPS.find((stop) => stop > value) ?? value;
  if (key === 'left') return value === null ? null : DIAL_STOPS.filter((stop) => stop < value).at(-1) ?? null;
  if (key === 'up') return value === null ? 1 : Math.min(99, value + 1);
  return value === null || value <= 1 ? null : value - 1;
}

/** Typed digits: one or two make a percent, a third starts over; 0 alone sets nothing. `typed` is what was typed so far. */
export function dialDigit(typed, digit) {
  const next = typed.length === 0 || typed.length >= 2 ? digit : typed + digit;
  return { typed: next, value: Number(next) >= 1 ? Number(next) : undefined };
}

/** The user's folder as `~` in text people read; a command keeps its whole path. */
export const tilde = (home) => (text) => (home.length < 2 ? String(text) : String(text).split(home).map((part, i, all) => (i === 0 ? part : (/^[/\\]|^$|^[^\w.-]/.test(part) ? '~' : home) + part)).join(''));

// ---- The install's auto-handoff question: at what context percent LitGravity writes a handoff note. The answer is a
// user default (`autoHandoffDefault` in config.json), read by the hooks, the status line and doctor through
// plugin/hooks/lib/context-pressure.mjs. agy gives a plugin no way to compact a conversation, so the question says
// the note is written and the person opens a fresh conversation.
export const GOOD_START = 40;
export const AUTO_HANDOFF_KEY = 'autoHandoffDefault';

/** A typed answer as a percent (1-99), `null` for off, or `undefined` when it is neither. */
export function parseHandoff(text) {
  const word = String(text ?? '').trim().toLowerCase();
  if (word === 'off') return null;
  return /^(?:[1-9]|[1-9]\d)$/u.test(word) ? Number(word) : undefined;
}

/** The saved user default: a percent, or null for off (also when none is saved or the file is damaged). */
export const currentHandoff = (env) => readUserAutoHandoff(env).percent;

const SAYS = {
  note: 'When the chat fills up, LIT writes a handoff note so nothing is lost. At how much context?',
  honest: 'agy cannot compact a chat from a plugin. At this point LIT writes the note and tells you to open a fresh conversation, which picks it up.',
  brief: { note: 'At how much context should LIT write a handoff note?', honest: 'agy cannot compact: you open a fresh chat.' },
};

/** The dial card, with the percent in force as its start (null: off). */
export const dialCard = (tag, start) => ({ tag, title: 'Auto handoff', ...SAYS, good: GOOD_START, start });

/** The same question as one plain line, for a terminal without cards. Enter keeps the bracketed value. */
export async function plainDial({ start, input = process.stdin, output = process.stdout }) {
  const rl = createInterface({ input, output });
  const keep = start === null ? 'off' : String(start);
  try {
    for (let tries = 0; tries < 3; tries += 1) {
      const said = (await rl.question(`Auto handoff: when the chat fills up, LitGravity writes a handoff note. At what context percent, 1-99 or off?${start === null ? ` (${GOOD_START} is a good start)` : ''} [${keep}] `)).trim();
      if (said === '') return start;
      const value = parseHandoff(said);
      if (value !== undefined) return value;
      output.write(`Type a number from 1 to 99, or off.\n`);
    }
    return start;
  } finally {
    rl.close();
  }
}

/** The line the plan, the receipt and the plain output show for a choice. */
export const handoffLine = (percent, { saved, file }) => (percent === null ? 'off' : `${percent}% of the context`)
  + (saved ? ` for every project (saved in ${file})` : ' (unchanged)');

export function openCards({ env = process.env, flags = {}, stdin = process.stdin, stdout = process.stdout, ...rest } = {}) {
  if (!stdin.isTTY || !stdout.isTTY || typeof stdin.setRawMode !== 'function') return null;
  if (env.CI || /^dumb$/i.test(env.TERM ?? '') || env.LITGRAVITY_AGENT_FILE || flags.yes || flags.dryRun) return null;
  if ((stdout.columns || 80) < SMALLEST.columns || (stdout.rows || 24) < SMALLEST.rows) return null;
  return makeCards({ env, stdin, stdout, ...rest });
}

export function makeCards({ env, stdin, stdout, host = process, clock = Date.now, settleMs = SETTLE_MS }) {
  const depth = colorDepth(env);
  const { ramp, bold, dim, tone } = brush(depth);
  const locale = env.LC_ALL || env.LC_CTYPE || env.LANG || 'UTF-8';
  const ascii = !/utf-?8/i.test(locale);
  // Decided once: round pills and buttons, or square ones in the same cells.
  const round = depth === 'truecolor' && !ascii && !lightGround(env) && roundGlyphs(env);
  const sign = ascii ? TYPED : DRAWN;
  const gutter = width(sign.good) + 1;
  const says = (text) => (ascii ? String(text).replace(/[·—→…]/g, (ch) => SPELLED[ch]) : String(text));
  const columns = () => stdout.columns || 80;
  const screenRows = () => stdout.rows || 24;
  const outer = () => Math.min(WIDEST, columns() - 2);
  const room = () => outer() - 4;
  const badge = (mark) => tone({ good: 'good', bad: 'bad', warn: 'warn', plan: 'violet', busy: 'accent' }[mark], sign[mark]);

  // One blank row between blocks, never two; finished steps stand on consecutive rows.
  let last = 'block';
  const lead = (kind) => (kind === 'fold' && last === 'fold' ? [] : ['']);
  const put = (kind, lines) => {
    stdout.write(`${[...lead(kind), ...lines].join('\n')}\n`);
    last = kind;
  };

  // A filled pill: its two end cells are the caps in the round form and plain filled cells in the square one.
  const chip = (name, text) => {
    const of = [...text].length + 2;
    if (depth === 'plain') return `[${text}]`;
    if (!round) return ramp(name, ` ${text} `, { ground: true });
    return ramp(name, CAPS[0], { of }) + ramp(name, text, { from: 1, of, ground: true }) + ramp(name, CAPS[1], { from: of - 1, of });
  };

  const boxed = ({ tag, title, rows, bad = false }) => {
    const [tl, tr, bl, br, h, v] = sign.line;
    const w = outer();
    const edge = (text, from) => ramp(bad ? 'bad' : 'border', text, { from, of: w });
    const pill = chip('pill', tag);
    const name = says(title);
    const beside = width(pill) + width(name) + 9 <= w;
    const head = beside ? ` ${pill} ${dim(says('·'))} ${bold(name)} ` : ` ${pill} `;
    const used = 2 + width(head);
    const body = beside ? rows : [...flow(name, w - 4).map(bold), ...rows];
    return [
      ` ${edge(tl + h, 0)}${head}${edge(h.repeat(w - used - 1) + tr, used)}`,
      ...body.map((r) => ` ${edge(v, 0)} ${fill(r, w - 4)} ${edge(v, w - 1)}`),
      ` ${edge(bl + h.repeat(w - 2) + br, 0)}`,
    ];
  };

  // ` ✓ label   value`: the value at its column, pushed right by a longer label; one space when the row would not fit.
  const foldRows = (mark, label, value) => {
    const name = says(label);
    const text = says(value);
    const start = ` ${fill(badge(mark), gutter)}`;
    const wide = `${start}${fill(name, VALUE_AT - 2 - gutter)} `;
    const at = width(wide) + width(text) < columns() ? wide : `${start}${name} `;
    return flow(text, Math.max(12, columns() - 1 - width(at))).map((r, i) => (i === 0 ? at : ' '.repeat(width(at))) + bold(r));
  };

  /** One finished step, warning or failure. */
  const step = (mark, label, value) => put('fold', foldRows(mark, label, value));

  /** Plain rows under the cards: a decline, or a command that must stay in one piece. */
  const say = (...lines) => put('block', lines.map((line) => ` ${says(line)}`));

  /** The mark over the cards, as large as the window holds beside the first card, then the product line and the intro. */
  const open = (product, intro) => {
    const w = outer();
    const tallest = screenRows() >= 48 ? w : screenRows() >= 34 ? 75 : 43;
    const art = markRows({ cols: Math.min(w, tallest), depth: markDepth(env, stdout) });
    const span = Math.max(...art.map(width));
    const indent = ' '.repeat(1 + Math.max(0, Math.floor((w - span) / 2)));
    const under = ' '.repeat(Math.max(0, Math.floor((span - width(product)) / 2)));
    put('block', [...art.map((r) => indent + r), indent + under + product]);
    put('block', flow(says(intro), w).map((r) => ` ${dim(r)}`));
  };

  /** A heading and its text. A line two spaces in is a command: it keeps its one line, so it can be copied. */
  const notes = (heading, lines) => put('block', [` ${bold(says(heading))}`, ...lines.flatMap((line) => (
    line.startsWith('  ') ? [`  ${line}`] : flow(`   ${says(line)}`, outer())
  ))]);

  /** Sections of `{head, rows: [{mark, label, value}]}` in one frame. Values wrap and are shown whole. */
  const panel = ({ title, sections, bad = false }) => {
    const beside = room() >= 56;
    const rows = sections.flatMap((s) => ['', ...(s.head ? [tone(bad ? 'bad' : 'pink', s.head)] : []), ...s.rows.flatMap(({ mark = 'good', label = '', value }) => {
      const loud = mark === 'bad' || mark === 'warn' ? bold : (r) => r;
      const start = fill(badge(mark), gutter);
      const at = label && beside ? Math.max(VALUE_AT - TEXT_AT, gutter + width(label) + 1) : gutter;
      const text = [value].flat().flatMap((v) => flow(says(v), room() - at)).map(loud);
      if (label && !beside) return [start + bold(label), ...text.map((r) => ' '.repeat(gutter) + r)];
      return text.map((r, i) => (i === 0 ? fill(start + bold(label), at) : ' '.repeat(at)) + r);
    })]);
    put('block', boxed({ tag: 'LIT', title, rows, bad }));
  };

  /** A card of steps that run now: `[{name, text}]`. `run(fn)` draws the next step as busy, then done or failed by what fn
   *  answers (false or a throw is a failure, which leaves the card on screen); `fold(label)` replaces the card with one row. */
  const work = (title, steps) => {
    const done = [];
    let drawn = 0;
    const draw = (busy) => {
      const names = Math.max(...steps.map((s) => width(s.name)));
      const texts = Math.max(...steps.map((s) => width(says(s.text))));
      const wide = VALUE_AT - TEXT_AT - gutter;
      const pad = Math.max(names + 2, wide) + gutter + texts <= room() ? Math.max(names + 2, wide) : names + 2;
      const rows = steps.map((s, i) => {
        const mark = done[i] ?? (busy && i === done.length ? 'busy' : 'plan');
        const text = gutter + pad + width(says(s.text)) <= room() ? dim(says(s.text)) : '';
        const name = mark === 'busy' || mark === 'bad' ? bold(s.name) : mark === 'plan' ? dim(s.name) : s.name;
        return fill(mark === 'plan' ? dim(sign.plan) : badge(mark), gutter) + fill(name, pad) + text;
      });
      const card = [...lead('block'), ...boxed({ tag: 'LIT', title, rows: ['', ...rows] })];
      stdout.write(`${drawn ? `\x1b[${drawn}A\r` : ''}${card.map((r) => `${r}\x1b[K\n`).join('')}`);
      drawn = card.length;
    };
    return {
      run(fn) {
        draw(true);
        const settle = (ok) => {
          done.push(ok ? 'good' : 'bad');
          draw(false);
          if (!ok) last = 'block';
        };
        let result;
        try {
          result = fn();
        } catch (err) {
          settle(false);
          throw err;
        }
        if (typeof result?.then !== 'function') {
          settle(result?.ok !== false);
          return result;
        }
        return result.then((value) => {
          settle(value?.ok !== false);
          return value;
        }, (err) => {
          settle(false);
          throw err;
        });
      },
      fold(label) {
        stdout.write(`\x1b[${drawn}A\r\x1b[J`);
        step('good', label, `${done.length} of ${steps.length} checked`);
      },
    };
  };

  const buttons = (yes, big) => {
    const wide = room() >= 44;
    const size = wide ? 15 : 13;
    const pair = [true, false].map((value) => {
      const on = value === yes;
      const label = fill(`${on ? sign.here : ' '} ${value ? 'Yes' : wide ? 'No (default)' : 'No default'}`, size);
      const face = on && depth !== 'plain' && !(ascii && big) ? chip('button', label) : ` ${on ? bold(label) : label} `;
      if (!big) return [on && depth === 'plain' ? `[${label}]` : on ? face : dim(` ${label} `)];
      const heavy = on && (depth === 'plain' || ascii);
      const [tl, tr, bl, br, h, v] = heavy ? sign.heavy : sign.line;
      const of = size + 6;
      const line = (text, from) => (on ? ramp('button', text, { from, of }) : dim(text));
      return [line(tl + h.repeat(of - 2) + tr, 0), `${line(v, 0)} ${face} ${line(v, of - 1)}`, line(bl + h.repeat(of - 2) + br, 0)];
    });
    return pair[0].map((r, i) => `${r}  ${pair[1][i]}`);
  };

  const hintRows = (hints) => {
    const rows = [];
    for (const hint of hints) {
      if (rows.length && width(`${rows.at(-1)}   ${hint}`) <= room()) rows[rows.length - 1] += `   ${hint}`;
      else rows.push(hint);
    }
    return rows.map(dim);
  };

  // The roomiest layout the window holds. The sentence, both buttons and the keys are in every one.
  const layout = ({ tag, title, note, hint }, yes) => {
    const text = flow(says(note), room());
    const enter = `Enter = ${yes ? 'Yes' : 'No'}`;
    const all = hintRows(['y / n answer', `${sign.arrows} switch`, enter, 'Ctrl+C stop']);
    const few = hintRows(['y / n', enter, 'Ctrl+C stop']);
    const big = buttons(yes, true);
    const fits = width(big[0]) <= room() ? big : buttons(yes, false);
    const small = buttons(yes, false);
    const roomy = ['', ...text, '', ...fits, hint && width(hint) <= room() ? dim(hint) : '', ...all];
    const options = [roomy, roomy, [...text, ...fits, ...all], [...text, ...small, ...all], [...text, ...small, ...few]]
      .map((rows, i) => [...(i === 0 ? lead('block') : []), ...boxed({ tag, title: `${title} [y/N]`, rows })]);
    return options.find((o) => o.length < screenRows()) ?? options.at(-1).slice(1 - screenRows());
  };

  let lastLetter = -Infinity;

  /** One screen answered with keys. `render()` answers its rows; `onKey(ch, key, {draw, answer})` takes the keys that
   *  are the screen's own. Ctrl+C, Ctrl+D, Ctrl+Z, a closed terminal, a resize and signals are handled here. */
  const interact = (title, render, onKey) => new Promise((resolve, reject) => {
    let drawn = [];
    let ready = false;
    let open = true;
    const up = (n) => (n > 0 ? `\x1b[${n}A\r` : '\r');
    const draw = (over = drawn.length) => {
      drawn = render();
      stdout.write(`${up(over)}${drawn.map((r) => `${r}\x1b[K\r\n`).join('')}\x1b[J`);
    };
    const raw = (on) => {
      stdin.setRawMode(on);
      stdout.write(on ? '\x1b[?25l' : '\x1b[?25h');
    };
    const wired = [];
    const listen = (source, event, fn) => {
      source.on(event, fn);
      wired.push([source, event, fn]);
    };
    const restore = () => {
      if (!open) return;
      open = false;
      clearTimeout(settling);
      raw(false);
      stdin.pause();
      for (const [source, event, fn] of wired) source.removeListener(event, fn);
    };
    const finish = (mark, value, settle) => {
      if (!open) return;
      stdout.write(`${up(drawn.length)}\x1b[J`);
      step(mark, title, value);
      restore();
      settle();
    };
    const stop = (words) => finish('bad', 'stopped', () => reject(new Error(words)));
    const answer = (text, value) => finish('good', text, () => resolve(value));
    const suspend = () => {
      raw(false);
      host.once('SIGCONT', () => {
        if (!open) return;
        raw(true);
        draw(0);
      });
      host.kill(0, 'SIGTSTP');
    };

    emitKeypressEvents(stdin);
    listen(stdin, 'keypress', (ch, key = {}) => {
      if (key.ctrl && key.name === 'c') return stop('Aborted with Ctrl+C');
      if (!ready || key.meta) return undefined;
      if (key.ctrl) {
        if (key.name === 'd') return stop('Aborted with Ctrl+D');
        if (key.name === 'z' && host.platform !== 'win32') suspend();
        return undefined;
      }
      return onKey(ch, key, { draw, answer });
    });
    listen(stdin, 'end', () => stop('Aborted: the terminal closed'));
    // The rows on screen may have wrapped in the new width; the redraw steps over what they take up now.
    listen(stdout, 'resize', () => {
      if (ready) draw(Math.min(screenRows() - 1, drawn.reduce((n, r) => n + Math.max(1, Math.ceil(width(r) / columns())), 0)));
    });
    listen(host, 'exit', restore);
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      listen(host, signal, () => {
        restore();
        host.kill(host.pid, signal);
      });
    }
    raw(true);
    stdin.resume();
    const settling = setTimeout(() => {
      ready = true;
      draw();
    }, settleMs);
  });

  /** Asks one y/N question. `card` is {tag, title, note, yes, no}; Ctrl+C and Ctrl+D throw what the plain prompt throws. */
  const ask = (_question, card) => {
    let yes = false;
    return interact(card.title, () => layout(card, yes), (ch, key, { draw, answer }) => {
      const take = (value) => answer(value ? card.yes : card.no, value);
      if (key.name === 'return' || key.name === 'enter') return clock() - lastLetter < ECHO_MS ? undefined : take(yes);
      if (ch === 'y' || ch === 'Y' || ch === 'n' || ch === 'N') {
        lastLetter = clock();
        return take(ch === 'y' || ch === 'Y');
      }
      if (key.name === 'left' || key.name === 'right' || key.name === 'tab') {
        yes = !yes;
        draw();
      }
      return undefined;
    });
  };

  // The dial row, `◂ off ───●─── 95 ▸`, and the value in bold under the knob. The knob sits where the percent falls on 0 to 95.
  const dialRows = (value) => {
    const [left, right, fillMark, restMark, knobMark] = ascii ? ['<', '>', '=', '-', 'O'] : ['◂', '▸', '━', '─', '●'];
    const cells = Math.max(8, Math.min(44, room() - 14));
    const at = value === null ? 0 : Math.max(1, Math.min(cells - 1, Math.round((Math.min(value, 95) / 95) * (cells - 1))));
    const lead = Math.max(0, Math.floor((room() - (cells + 13)) / 2));
    const track = (at ? ramp('button', fillMark.repeat(at), { of: cells }) : '') + tone('accent', knobMark) + dim(restMark.repeat(cells - at - 1));
    const label = value === null ? 'off' : `${value}%`;
    const knobAt = lead + 7 + at;
    const under = Math.max(0, Math.min(room() - label.length, knobAt - Math.floor(label.length / 2)));
    return [
      `${' '.repeat(lead)}${dim(left)}  ${value === null ? bold('off') : dim('off')} ${track} ${dim('95')}  ${dim(right)}`,
      ' '.repeat(under) + tone('accent', label),
    ];
  };

  // The roomiest layout the window holds. Every word of the question, the value and the keys is in each; the short
  // forms of the note and the honest line stand in only when the window is small.
  const dialLayout = ({ tag, title, note, honest, brief, good, start }, value) => {
    const arrows = ascii ? ['Left/Right', 'Up/Down'] : ['←/→', '↑/↓'];
    const keys = `${arrows[0]} 5 points · ${arrows[1]} 1 point · type a number · o off · Enter keeps this`;
    const shortKeys = `${arrows[0]} ${arrows[1]} digits o=off Enter`;
    const text = (t) => flow(says(t), room());
    const startHint = start === null ? [dim(`Not set yet: ${good} is a good start.`)] : [];
    const full = [text(note), text(honest), flow(says(keys), room()).map(dim)];
    const small = [text(brief.note), text(brief.honest), flow(says(shortKeys), room()).map(dim)];
    const make = ([asking, saying, keying], gaps) => {
      const gap = gaps ? [''] : [];
      return [...gap, ...asking, ...gap, ...dialRows(value), ...gap, ...saying, ...startHint, ...gap, ...keying];
    };
    const options = [make(full, true), make(full, false), make(small, false)]
      .map((rows, i) => [...(i === 0 ? lead('block') : []), ...boxed({ tag, title, rows })]);
    return options.find((o) => o.length < screenRows()) ?? options.at(-1).slice(1 - screenRows());
  };

  /** Asks for a percent on the dial. `card` is {tag, title, note, honest, brief: {note, honest}, good, start}: `start` is
   *  the percent in force, or null for off. Answers a percent from 1 to 99, or null for off; Ctrl+C and Ctrl+D throw as `ask` does. */
  const dial = (card) => {
    let value = card.start ?? null;
    let typed = '';
    const set = (next, draw) => {
      if (next === value) return;
      value = next;
      draw();
    };
    return interact(card.title, () => dialLayout(card, value), (ch, key, { draw, answer }) => {
      if (key.name === 'return' || key.name === 'enter') return clock() - lastLetter < ECHO_MS ? undefined : answer(value === null ? 'off' : `${value}%`, value);
      if (['left', 'right', 'up', 'down'].includes(key.name)) {
        typed = '';
        return set(dialMove(value, key.name), draw);
      }
      if (ch === 'o' || ch === 'O') {
        typed = '';
        return set(null, draw);
      }
      if (/^[0-9]$/.test(ch ?? '')) {
        const next = dialDigit(typed, ch);
        typed = next.typed;
        if (next.value !== undefined) set(next.value, draw);
      }
      return undefined;
    });
  };

  return { ask, dial, step, say, open, notes, panel, work };
}
