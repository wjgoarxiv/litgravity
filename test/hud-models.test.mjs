import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ONE_ROW } from './helpers.mjs';
import { renderStatus } from '../plugin/hud/render.mjs';

// agy 1.5.25 lists the Gemini 4 models (`agy models`, 2026-12-11): gemini-4-neon-{low,medium,high,xhigh}
// "Gemini 4 Neon (High)", gemini-4-carbon-{low,medium,high}, gemini-4-hydrogen-{low,medium,high,xhigh}, and three
// orchestrators named by their planner: "Orchestrator (Neon)", "Orchestrator (Carbon)", "Orchestrator (Argon)".
const NOW = Date.parse('2026-12-11T09:00:00Z');
const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');

function env() {
  const root = mkdtempSync(join(tmpdir(), 'litgravity-hud-models-'));
  const ws = join(root, 'ws');
  mkdirSync(ws);
  return { ws, env: { HOME: root, XDG_STATE_HOME: join(root, 'state'), PATH: process.env.PATH, NO_COLOR: '1', LITGRAVITY_HUD_GLYPHS: 'basic' } };
}

// The model segment of the plain row: the text between the mark's `| ` and the next separator.
function modelSeg(model, extra = {}) {
  const f = env();
  const line = strip(renderStatus({ cwd: f.ws, model, ...extra }, { env: f.env, now: NOW, width: 200, ...ONE_ROW }));
  return /\] \| ([^|│]+?)(?: [|│] |$)/.exec(line)?.[1] ?? line;
}

test('Gemini 4 models keep their family letter: GN4, GC4, GH4, GA4, each with its effort', () => {
  assert.equal(modelSeg({ display_name: 'Gemini 4 Neon (High)' }), 'GN4 [high]');
  assert.equal(modelSeg({ display_name: 'Gemini 4 Carbon (Medium)' }), 'GC4 [medium]');
  assert.equal(modelSeg({ display_name: 'Gemini 4 Hydrogen (XHigh)' }), 'GH4 [xhigh]');
  assert.equal(modelSeg({ display_name: 'Gemini 4 Neon (Low)', id: 'gemini-4-neon-low' }), 'GN4 [low]');
  assert.equal(modelSeg({ display_name: 'Gemini 4 Argon (Preview)' }), 'GA4');
});

test('an id alone, or a display name with no effort in it, still gives the label and the -xhigh effort', () => {
  assert.equal(modelSeg({ id: 'gemini-4-hydrogen-xhigh' }), 'GH4 [xhigh]');
  assert.equal(modelSeg({ id: 'gemini-4-carbon-medium' }), 'GC4 [medium]');
  assert.equal(modelSeg({ display_name: 'Gemini 4 Neon', id: 'gemini-4-neon-xhigh' }), 'GN4 [xhigh]');
  assert.equal(modelSeg({ display_name: 'Gemini 4 Neon (Preview)', id: 'gemini-4-neon-high' }), 'GN4 [high]');
});

test('an orchestrator keeps its planner and never reads it as an effort', () => {
  assert.equal(modelSeg({ display_name: 'Orchestrator (Neon)', id: 'gemini-pro-orchestrator-neon' }), 'Orch-N');
  assert.equal(modelSeg({ display_name: 'Orchestrator (Carbon)', id: 'gemini-pro-orchestrator' }), 'Orch-C');
  assert.equal(modelSeg({ display_name: 'Orchestrator (Argon)', id: 'gemini-pro-orchestrator-argon' }), 'Orch-A');
  assert.equal(modelSeg({ id: 'gemini-pro-orchestrator-neon' }), 'Orch-N');
  assert.equal(modelSeg('Orchestrator (Hydrogen)'), 'Orch-H');
});

test('the released 3.x labels are unchanged', () => {
  assert.equal(modelSeg({ id: 'gemini-3.8-flash-medium', display_name: 'Gemini 3.8 Flash (Medium)' }), 'GF3.8 [medium]');
  assert.equal(modelSeg({ display_name: 'Gemini 3.1 Pro (High)' }), 'GP3.1 [high]');
  assert.equal(modelSeg({ display_name: 'Claude Opus 4.6 (Thinking)' }), 'O4.6');
});

test('the quota row of the running Gemini 4 model wins over a lower row of another one', () => {
  const quota = [{ model: 'Gemini 4 Carbon', remaining_fraction: 0.1 }, { model: 'Gemini 4 Neon', remaining_fraction: 0.8 }];
  const f = env();
  const line = strip(renderStatus({ cwd: f.ws, model: { display_name: 'Gemini 4 Neon (High)' }, quota }, { env: f.env, now: NOW, width: 200, ...ONE_ROW }));
  assert.match(line, /quota \S+ ?20%/, line);
});

// agy sends `quota` as a map of bucket ids. These figures are from payloads captured on agy 1.5.28 and 1.5.30
// (wassim-azi/agy-powerline, tests/fixtures): gemini-* serves the Gemini models, 3p-* Claude and GPT.
const BUCKETS = {
  '3p-5h': { remaining_fraction: 1 },
  '3p-weekly': { remaining_fraction: 0.4516272, reset_in_seconds: 414643 },
  'gemini-5h': { remaining_fraction: 0.803487, reset_in_seconds: 11015 },
  'gemini-weekly': { remaining_fraction: 0.9458717, reset_in_seconds: 590679 },
};
const NEON = { id: 'Gemini 4 Neon (High)', display_name: 'Gemini 4 Neon (High)', effort: 'high' };
const draw = (input, card = false) => {
  const f = env();
  const opts = card ? { env: { ...f.env, COLORTERM: 'truecolor' }, width: 120, rows: 40 } : { env: f.env, width: 200, ...ONE_ROW };
  if (card) delete opts.env.NO_COLOR;
  return strip(renderStatus({ cwd: f.ws, ...input }, { now: NOW, ...opts }));
};

test('a quota bucket map shows the fullest bucket of the running model, never the other pool', () => {
  const quota = (name, buckets = BUCKETS) => /quota \[[^\]]*\](\d+%(?: ↻ \w+)?)/.exec(draw({ model: { display_name: name }, quota: buckets }))?.[1] ?? null;
  assert.equal(quota('Gemini 4 Neon (High)'), '20% ↻ 3h3m');
  assert.equal(quota('Orchestrator (Neon)'), '20% ↻ 3h3m');
  assert.equal(quota('Claude Sonnet 5.5 (Low)'), '55% ↻ 4d19h');
  assert.equal(quota('GPT-OSS 120B (Medium)'), '55% ↻ 4d19h');
  const weekly = { '3p-weekly': { remaining_fraction: 0.028434882, reset_in_seconds: 309103 }, 'gemini-5h': { remaining_fraction: 0.9598, reset_in_seconds: 17204 }, 'gemini-weekly': { remaining_fraction: 0.5760193, reset_in_seconds: 269196 } };
  assert.equal(quota('Gemini 4 Hydrogen (High)', weekly), '42% ↻ 3d2h', 'the fuller of its own two windows, with that window\'s reset');
  assert.equal(quota('Gemini 4 Neon (High)', { '3p-weekly': BUCKETS['3p-weekly'] }), null, 'no bucket of its own: nothing is shown');
  assert.match(draw({ model: NEON, quota: BUCKETS }, true), /quota 20% +↻ 3h3m/, 'the card agrees with the row');
});

test('the size beside the context percent is the one the percent is measured against', () => {
  const ctx = (context_window, card) => draw({ model: NEON, context_window }, card);
  // agy 1.5.30 measures Gemini 4 Neon against its 512,000 auto-compact point and still sends the full window.
  const neon = { total_input_tokens: 25950, total_output_tokens: 43, context_window_size: 1048576, used_percentage: 5.068359375 };
  assert.match(ctx(neon), /ctx \S+ 5%\/512k/);
  assert.match(ctx(neon, true), /ctx 5% +512k/);
  // Every other capture is a share of the window, and so is agy's documented sample.
  assert.match(ctx({ total_input_tokens: 18828, context_window_size: 1048576, used_percentage: 1.7955780029296875 }), / 2%\/1049k/);
  assert.match(ctx({ total_input_tokens: 13708, context_window_size: 1000000, used_percentage: 1.3708 }), / 1%\/1m/);
  assert.match(ctx({ total_input_tokens: 88244, total_output_tokens: 61074, context_window_size: 1048576, used_percentage: 14.24 }), / 14%\/1049k/);
  assert.match(ctx({ total_input_tokens: 0, context_window_size: 1048576, used_percentage: 0 }), / 0%\/1049k/);
});
