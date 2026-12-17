// The sunset inside the card: a half-sunk sun on a glittering sea, with stars around it, in the cells of the last body
// rows that no text uses. Text always wins: art keeps clear of words, the sun takes three, two or one rows and slides right to
// find room, and stays away when there is none. agy sets how often the line is redrawn and cannot be asked for more, so
// the scene follows the clock: each redraw paints the frame of its 200 ms step, so the scene moves while agy redraws and
// rests when it does not. The same state in the same step always paints the same cells. The pace is set in seconds of
// wall time (a glint runs one cell a second, a star twinkles once in nine seconds, the slits sink every five), and each
// second's motion is spread over its five steps, so one step changes a few cells only.

const FAINT = [48, 54, 61];
const DARK = [26, 27, 38];
const LOOKS = {
  sunset: { sun: [[125, 207, 255], [122, 162, 247], [187, 154, 247]], sea: [[247, 118, 142], [187, 154, 247], [122, 162, 247], [125, 207, 255], [61, 89, 161]], stars: [[125, 207, 255], [187, 154, 247]] },
  // YOUR TURN keeps its amber: the same scene in the waiting colours.
  amber: { sun: [[255, 201, 90], [255, 175, 60], [224, 138, 30]], sea: [[255, 217, 138], [255, 175, 60], [224, 138, 30], [154, 100, 32], [90, 64, 32]], stars: [[255, 214, 130], [255, 176, 32]] },
  // C05 club look (recorded invite, club on): gold sun and warm champagne sea.
  club: { sun: [[255, 232, 130], [255, 210, 74], [218, 165, 32]], sea: [[255, 236, 150], [255, 210, 74], [218, 165, 32], [160, 120, 42], [96, 74, 34]], stars: [[255, 236, 150], [255, 210, 74]] },
};
export const SUN_W = 18;
const CLEAR = 3;
/** One motion step: a frame depends only on the state and floor(time / SCENE_STEP_MS). */
export const SCENE_STEP_MS = 200;
const PER_SECOND = 1000 / SCENE_STEP_MS;
const GLINT_GAP = 13; // cells between neighbouring glints on the sea
const TWINKLE_S = 9; // seconds between two twinkles of one star
const SINK_S = 5; // seconds the sun's slits hold before they sink by one eighth
// The two slits of the three-row sun in dark eighths at the top of its rows 1 and 2; the first pair is the resting sun.
const SLITS = [[1, 2], [1, 3], [2, 3], [2, 2]];

// Eight steps between two colours, so neighbouring cells share a colour and join into one run.
export const mix = (a, b, k) => {
  const n = Math.max(0, Math.min(8, Math.round(k * 8))) / 8;
  return a.map((v, i) => Math.round(v + (b[i] - v) * n));
};
/** A colour at `k` (0 to 1) along a list of stops. */
export const along = (stops, k) => {
  const at = Math.max(0, Math.min(1, k)) * (stops.length - 1);
  const i = Math.min(Math.floor(at), stops.length - 2);
  return mix(stops[i], stops[i + 1], at - i);
};

const lower = (n) => ' ▁▂▃▄▅▆▇█'[n];
const wrap = (a, n) => ((a % n) + n) % n;

// The whole seconds of the scene's clock, as seen by a part that runs `late` steps (0 to 4) behind the rest: parts with
// different lags move in different steps of the same second.
const secondsOf = (step) => (late) => Math.floor((step - wrap(late, PER_SECOND)) / PER_SECOND);

// The sun's outline in eighth-blocks. Three rows: gold, a thin dark slit, orange, a thicker slit, pink; when the slits
// sink they sweep from the left edge to the right within that second. Two: a gold dome on an orange and a pink band.
// One: gold at the centre running to pink at the rim.
function sunCells(rows, ink, seconds) {
  return Array.from({ length: rows }, (_, r) => Array.from({ length: SUN_W }, (_, x) => {
    const d = (x - (SUN_W - 1) / 2) / (SUN_W / 2);
    const fill = Math.max(0, Math.min(8, Math.round(Math.sqrt(1 - d * d) * rows * 8) - (rows - 1 - r) * 8));
    if (fill === 0) return null;
    if (rows === 1) return { ch: lower(fill), fg: along(ink, Math.abs(d)) };
    if (rows === 2) {
      if (r === 0) return { ch: lower(fill), fg: ink[0] };
      return fill < 8 ? { ch: lower(fill), fg: ink[2] } : { ch: lower(5), fg: ink[2], bg: ink[1] };
    }
    if (fill < 8 || r === 0) return { ch: lower(fill), fg: ink[r] };
    const slits = SLITS[wrap(Math.floor(seconds(Math.floor((x * PER_SECOND) / SUN_W)) / SINK_S), SLITS.length)];
    return { ch: lower(8 - slits[r - 1]), fg: ink[r], bg: DARK };
  }));
}

// The sea's light `dx` cells from under the sun, brightest on the sun's path: gold, then pink, then violet. Glints sit
// GLINT_GAP cells apart on both sides of the path, each running one cell outward a second in its own step of the second,
// where the sea is lit enough to carry one.
function seaCell(dx, sea, seconds) {
  const far = Math.abs(dx);
  const wave = Math.sin(far * 0.62) + 0.8 * Math.sin(dx * 0.31) + 0.6 * Math.sin(dx * 1.37);
  const level = wave * 0.62 + 1.05 - far / 38;
  if (level < 0.22) return null;
  const fg = mix(FAINT, along(sea, far / 48), Math.min(1, 0.25 + level * 0.6));
  const cell = Math.round(far);
  const glint = level > 0.45 && Array.from({ length: PER_SECOND }, (_, k) => k).some((k) => wrap(cell - seconds(k) - k * GLINT_GAP, GLINT_GAP * PER_SECOND) === 0);
  if (glint) return { ch: '~', fg: mix(fg, sea[0], 0.75), b: true };
  return { ch: level > 1 ? '~' : level > 0.55 ? '-' : '.', fg, b: level > 1.5 };
}

// [row above the sea, columns from the sun's near edge]
const STARS = [[1, -28], [2, -23], [1, -17], [2, -12], [1, -8], [2, -5], [1, 4], [2, 7], [1, 11], [2, 14], [1, 17], [2, 21], [1, 25], [2, 30]];

/** Paints the scene into `rows` (arrays of cells; a free cell is null, `false` the second cell of a wide character) and
 *  answers where the sun stands: { at, rows }, or null when it found no room. `time` (ms) picks the motion step; where
 *  the sun stands never depends on it. */
export function paintScene(rows, { look = 'sunset', hue = null, time = Date.now() } = {}) {
  const seconds = secondsOf(Math.floor(time / SCENE_STEP_MS));
  const { sun: ink, sea, stars } = LOOKS[look];
  const width = rows[0].length;
  const taken = rows.map((row) => row.map((c) => c !== null));
  const clear = (r, from, to) => { for (let x = from; x <= to; x += 1) if (taken[r]?.[x]) return false; return true; };
  const tint = (cell, x) => (hue ? { ...cell, fg: hue(x, cell.bg ? 0.6 : 0.72) } : cell);
  let sun = null;
  for (const tall of [3, 2, 1]) {
    if (tall > rows.length || sun) continue;
    const first = rows.length - tall;
    for (let at = Math.round(width * 0.6); at + SUN_W <= width - 2 && !sun; at += 1) {
      if (rows.slice(first).every((_, k) => clear(first + k, at - 2, at + SUN_W + 1))) sun = { at, rows: tall };
    }
  }
  const centre = (sun ? sun.at : Math.round(width * 0.62)) + SUN_W / 2 - 0.5;
  const last = rows.length - 1;
  if (sun) {
    STARS.forEach(([up, dx], i) => {
      const r = last - up;
      const x = dx < 0 ? sun.at + dx : sun.at + SUN_W - 1 + dx;
      if (r < 0 || x < 1 || x > width - 2 || !clear(r, x - CLEAR, x + CLEAR)) return;
      // A star keeps its own glow and twinkles for one second in every TWINKLE_S: a dim one flares, a bright one dims.
      const rest = 0.5 + 0.5 * Math.sin(dx * 2.1 + up);
      const glow = wrap(seconds(i) + i * 4, TWINKLE_S) === 0 ? (rest > 0.85 ? 0.6 : 1) : rest;
      rows[r][x] = tint({ ch: glow > 0.85 ? '*' : glow > 0.45 ? '+' : '.', fg: mix(FAINT, dx % 2 ? stars[0] : stars[1], 0.35 + 0.65 * glow) }, x);
    });
  }
  for (let x = 1; x < width - 1; x += 1) {
    const cell = clear(last, x - CLEAR, x + CLEAR) ? seaCell(x - centre, sea, seconds) : null;
    if (cell) rows[last][x] = tint(cell, x);
  }
  if (sun) {
    sunCells(sun.rows, ink, seconds).forEach((line, r) => line.forEach((cell, i) => {
      if (cell) rows[rows.length - sun.rows + r][sun.at + i] = tint(cell, sun.at + i);
    }));
  }
  return sun;
}
