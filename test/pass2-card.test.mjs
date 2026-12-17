import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { scene } from './hud-states.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';

// M06: the card warns before the typed auto-handoff threshold, from 5 points under it, while the crossing is unspent.

const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
const ID = 'conv-states';

function card(pct, setting) {
  const s = scene('working');
  if (setting) {
    const file = join(dirname(sessionPath(s.ws, 'probe', s.env)), 'auto-handoff.json');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(setting));
  }
  s.payload.context_window.used_percentage = pct;
  return strip(s.draw(120));
}

test('M06 the card warns from 5 points under the threshold until the crossing is spent', () => {
  assert.match(card(56, { percent: 60, compact: false, spent: {} }), /handoff at 60%/u);
  assert.match(card(63, { percent: 60, compact: false, spent: {} }), /handoff at 60%/u);
});

test('M06 must never: no warning below the window, with the setting off, or once the crossing was spent', () => {
  assert.doesNotMatch(card(54, { percent: 60, compact: false, spent: {} }), /handoff at/u);
  assert.doesNotMatch(card(70, null), /handoff at/u);
  assert.doesNotMatch(card(70, { percent: null, compact: false, spent: {} }), /handoff at/u);
  assert.doesNotMatch(card(62, { percent: 60, compact: false, spent: { [ID]: true } }), /handoff at/u);
});
