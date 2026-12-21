import test from 'node:test';
import assert from 'node:assert/strict';
import { autoHandoffWord } from '../plugin/hooks/lib/context-pressure.mjs';
import { renderStatus } from '../plugin/hud/render.mjs';
import { sandbox, workspace, ONE_ROW } from './helpers.mjs';

// With `lit-handoff auto on N` the context figure and its gauge turn yellow from N-10 and red from N, on the card and on
// the row; with it off the bands stay at 70% and 90%, and a narrow row gives up the handoff mark before the context.

const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');

function setup(limit) {
  const { env } = sandbox();
  const ws = workspace();
  if (limit) autoHandoffWord(`lit-handoff auto on ${limit}`, ws.dir, env);
  const draw = (pct, { truecolor = true, ...opts } = {}) => renderStatus(
    { conversation_id: 'conv-bands', workspace: { current_dir: ws.dir }, model: { display_name: 'Gemini 3 Pro' }, context_window: { used_percentage: pct, context_window_size: 1000000 } },
    { env: { ...env, TERM: 'xterm-256color', ...(truecolor ? { COLORTERM: 'truecolor' } : {}) }, now: Date.parse('2026-12-17T03:00:00Z'), persist: false, ...opts },
  );
  return draw;
}

// The colour code just before the percent text, and the ctx section (from `ctx` to the next separator).
const toneOf = (out, pct) => new RegExp(`\\u001b\\[([\\d;]+)m ?${pct}%`, 'u').exec(out)?.[1];
const ctxPart = (out) => /ctx[\s\S]*?(?:│|·|handoff|$)/u.exec(out)[0];

const FORMS = {
  card: { columns: 120, rows: 40 },
  row: { columns: 120, ...ONE_ROW },
  'row 256': { columns: 120, ...ONE_ROW, truecolor: false },
};

for (const [form, opts] of Object.entries(FORMS)) {
  test(`auto handoff on at 40: the ${form} draws 35% in the warn colour and 45% in the bad one; off keeps 70/90`, () => {
    const off = setup(null);
    const on = setup(40);
    const calm = toneOf(off(50, opts), 50);
    const warn = toneOf(off(75, opts), 75);
    const bad = toneOf(off(95, opts), 95);
    assert.ok(calm && warn && bad && new Set([calm, warn, bad]).size === 3, `${form}: three distinct bands`);

    assert.equal(toneOf(off(35, opts), 35), calm, `${form}: off at 35 unchanged`);
    assert.equal(toneOf(off(45, opts), 45), calm, `${form}: off at 45 unchanged`);
    assert.equal(toneOf(on(29, opts), 29), calm, `${form}: on at 29 (under N-10) stays calm`);
    assert.equal(toneOf(on(30, opts), 30), warn, `${form}: on at 30 (N-10) warns`);
    assert.equal(toneOf(on(35, opts), 35), warn, `${form}: on at 35 warns`);
    assert.equal(toneOf(on(40, opts), 40), bad, `${form}: on at 40 is bad`);
    assert.equal(toneOf(on(45, opts), 45), bad, `${form}: on at 45 is bad`);

    // The gauge carries the same band as the figure.
    const gauge45 = ctxPart(on(45, opts)).replace(/\u001b\[[\d;]+m ?45%[\s\S]*/u, '');
    const gaugeOff45 = ctxPart(off(45, opts)).replace(/\u001b\[[\d;]+m ?45%[\s\S]*/u, '');
    if (form !== 'card') {
      assert.ok(gauge45.includes(`\u001b[${bad}m`), `${form}: the gauge at 45 is bad`);
      assert.ok(!gaugeOff45.includes(`\u001b[${bad}m`), `${form}: off, the gauge at 45 is calm`);
    }
    assert.match(strip(on(45, opts)), /handoff@40%/u, `${form}: the badge stays`);
  });
}

test('auto handoff on at 40: the card gauge cells take the bad colour at 45', () => {
  const on = setup(40);
  const off = setup(null);
  const opts = FORMS.card;
  const bad = toneOf(off(95, opts), 95);
  const after = (out) => out.slice(out.search(/ ?45%/u));
  // Both samples end at the same place, so the off sample is known to hold the gauge as well.
  const onCells = after(on(45, opts)).split('1m')[0];
  const offCells = after(off(45, opts)).split('1m')[0];
  assert.equal(strip(offCells), strip(onCells), 'both samples cover the same figure and gauge cells');
  assert.match(strip(onCells), /45%\s*\S/u, 'the sample reaches the gauge');
  // The card draws the figure, then the gauge; the gauge's colour codes carry the band's channels.
  const channels = bad.split(';').slice(-3).join(';');
  assert.ok(onCells.includes(channels), 'the gauge at 45 is bad');
  assert.ok(!offCells.includes(channels), 'off, the gauge at 45 is calm');
});

test('a narrow row with auto handoff on keeps the context and gives up the handoff mark first', () => {
  const on = setup(40);
  const narrow = strip(on(45, { width: 30, ...ONE_ROW }));
  assert.match(narrow, /ctx (?:\S+ )?45%/u, 'the gauge has no brackets now, so it may fit where the words alone fit before');
});
