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
