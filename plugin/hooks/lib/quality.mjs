// Quality gates read from what the tools did. PostToolUse records each edit and each check or probe run in
// `<id>.quality.json` beside the route state; PostInvocation hands the model the checks an edit earned; Stop decides.
//
// - Q01 receipt gate (`receiptGate`: off, shadow by default, enforce): after a code edit in a lit-loop, litwork or
//   start-work session, a turn end with no passing check since is logged (shadow) or held (enforce, at most twice per
//   prompt). agy's PostToolUse carries no command output, so a check passed when its call carried no `error`.
// - Q02 verify reminder (`verifyNudge`, off by default): any session, one hold per code edit with no check since; a
//   failed check counts as a check that ran.
// - Q03 interface-probe gate: a lit-loop, litwork or litgoal turn that edited an interface file is held until a probe
//   ran cleanly after it, or the reply carries `Interface limitation: <why>`; at most twice per prompt.
// - Q05 and X22: the note after an edit names only the checks that edit earned, with the whole-line comments it added.
// Any unreadable state lets the stop through.

import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { readSession, sessionPath, toolArgs, toolName, workspaceOf } from './common.mjs';
import { isWriteCall, targetPaths, writeEdits } from './policy.mjs';
import { checkAllowed } from './autopilot.mjs';
import { detectCheck } from './goal.mjs';
import { withFileLock } from './file-lock.mjs';
import { readSetting } from './settings.mjs';
import { globRulesFor } from './glob-rules.mjs';

export const GATE_HOLDS = 2;
const NOTE_MAX = 1500;
const GATED_ROUTES = new Set(['lit-loop', 'litwork', 'start-work']);
const PROBE_ROUTES = new Set(['lit-loop', 'litwork', 'litgoal']);
const CODE_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx', '.vue', '.svelte', '.py', '.go', '.rs', '.java', '.kt', '.rb', '.php', '.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.swift', '.scala', '.sh', '.lua', '.sql']);
const UI_EXT = new Set(['.html', '.htm', '.css', '.scss', '.sass', '.less', '.vue', '.svelte', '.jsx', '.tsx', '.astro']);
const SLASH = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx', '.vue', '.svelte', '.go', '.rs', '.java', '.kt', '.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.swift', '.scala', '.php', '.css', '.scss', '.less']);
const HASH = new Set(['.py', '.sh', '.rb', '.yaml', '.yml', '.toml', '.r', '.pl', '.ps1', '.bash', '.zsh']);
const DASH = new Set(['.sql', '.lua', '.hs']);
const PROBE = /browser-drive|drive\.cjs|capability-probe|playwright|visual-qa/u;
const LIMITATION = /^\s*Interface limitation:\s*\S/mu;

const qualityPath = (payload) => sessionPath(workspaceOf(payload), payload.conversationId)?.replace(/\.json$/u, '.quality.json') ?? null;

// null when the file is there but cannot be read: callers then let the stop through.
function readQuality(path) {
  if (!path || !existsSync(path)) return {};
  try {
    if (!lstatSync(path).isFile() || lstatSync(path).size > 256 * 1024) return null;
    const value = JSON.parse(readFileSync(path, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function writeQuality(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value)}\n`);
  renameSync(tmp, path);
}

// A read-modify-write under the file's lock; `change` returns the new value or null for none.
function update(payload, change) {
  const path = qualityPath(payload);
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  withFileLock(path, () => {
    const now = readQuality(path);
    if (now === null) return;
    const next = change(now);
    if (next) writeQuality(path, next);
  });
}

function logReceipt(payload, entry) {
  const path = qualityPath(payload)?.replace(/\.quality\.json$/u, '.receipts.jsonl');
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`);
}

/** Q05: the whole-line comment lines `added` brings that `existing` did not have, in order. No verdict on any of them. */
export function addedCommentLines(file, added, existing = '') {
  const ext = extname(String(file)).toLowerCase();
  const marker = SLASH.has(ext) ? /^(?:\/\/|\/\*|\*(?!\*?\/?\s*$)|\*\/)/u : HASH.has(ext) ? /^#(?!!)/u : DASH.has(ext) ? /^--/u : ['.html', '.htm', '.xml', '.svg'].includes(ext) ? /^<!--/u : null;
  if (!marker) return [];
  const old = new Set(String(existing).split('\n').map((l) => l.trim()));
  return String(added).split('\n').map((l) => l.trim()).filter((l) => l && marker.test(l) && !old.has(l));
}

const relOf = (ws, p) => { const r = relative(ws, isAbsolute(p) ? p : resolve(ws, p)); return r.split('\\').join('/'); };
const isCode = (rel) => CODE_EXT.has(extname(rel).toLowerCase()) && !/^(?:plans|\.litgravity|docs)\//u.test(rel);
const isUi = (rel) => UI_EXT.has(extname(rel).toLowerCase());
const stripCd = (line) => line.replace(/^\s*cd\s+\S+\s*&&\s*/u, '').trim();

/** PostToolUse: records an edit, a check run or a probe run, for any conversation. */
export function recordToolUse(payload) {
  const tool = toolName(payload);
  if (!tool) return;
  const args = toolArgs(payload);
  const ws = workspaceOf(payload);
  const now = Date.now();
  if (!payload.error && isWriteCall(tool, args)) {
    const files = targetPaths(args).map((p) => relOf(ws, p)).filter((r) => r && !r.startsWith('..'));
    const code = files.filter(isCode);
    const ui = files.filter(isUi);
    const edits = writeEdits(args);
    const comments = files.flatMap((f) => edits.flatMap((e) => addedCommentLines(f, e.added, e.existing).map((line) => ({ file: f, line }))));
    const rules = globRulesFor(files).map((r) => ({ id: r.id, matched: r.matched }));
    if (!code.length && !ui.length && !comments.length && !rules.length) return;
    const route = readSession(payload)?.route ?? null;
    update(payload, (q) => {
      const seq = (q.seq ?? 0) + 1;
      const pending = q.pending ?? { code: false, ui: false, comments: [], paths: [] };
      const sent = new Set([...(q.rulesSent ?? []), ...(pending.rules ?? []).map((r) => r.id)]);
      const newRules = rules.filter((r) => !sent.has(r.id));
      return {
        ...q, seq,
        ...(code.length ? { codeSeq: seq, ...(GATED_ROUTES.has(route) ? { gatedSeq: seq } : {}) } : {}),
        ...(ui.length ? { uiSeq: seq, ...(PROBE_ROUTES.has(route) ? { uiGatedSeq: seq } : {}) } : {}),
        pending: { code: pending.code || code.length > 0, ui: pending.ui || ui.length > 0, comments: [...pending.comments, ...comments].slice(0, 2000), paths: [...new Set([...pending.paths, ...files])].slice(0, 200), rules: [...(pending.rules ?? []), ...newRules] },
      };
    });
    return;
  }
  const line = typeof args.CommandLine === 'string' ? stripCd(args.CommandLine) : '';
  if (!line && !/browser/iu.test(tool)) return;
  const check = line && (checkAllowed(line) || line === detectCheck(ws) || /^npm (?:run )?test\b/u.test(line));
  const probe = PROBE.test(line) || /browser/iu.test(tool);
  if (!check && !probe) return;
  const ok = !payload.error;
  update(payload, (q) => ({
    ...q,
    ...(check ? { checkSeq: q.seq ?? 0, ...(ok ? { passSeq: q.seq ?? 0 } : {}), lastCheck: line, lastCheckAt: now } : {}),
    ...(probe ? { probeSeq: q.seq ?? 0, ...(ok ? { probeOkSeq: q.seq ?? 0 } : {}) } : {}),
  }));
}

/** PostInvocation: the note naming the checks the edits since the last note earned, or null. Clears what it names. */
export function takeEditNote(payload) {
  let pending = null;
  update(payload, (q) => {
    if (!q.pending) return null;
    pending = q.pending;
    return { ...q, pending: null, rulesSent: [...new Set([...(q.rulesSent ?? []), ...(q.pending.rules ?? []).map((r) => r.id)])] };
  });
  if (!pending) return null;
  // X20: the body of each glob rule an edit matched, once per conversation.
  const byId = new Map(globRulesFor((pending.rules ?? []).map((r) => r.matched)).map((r) => [r.id, r]));
  const ruleText = (pending.rules ?? []).map((r) => byId.get(r.id)).filter(Boolean).map((r) => `Rule for ${r.title} (matched ${(pending.rules.find((p) => p.id === r.id) ?? r).matched}):\n${r.body}`).join('\n\n');
  const edits = editNote(payload, pending);
  return [edits, ruleText].filter(Boolean).join('\n\n') || null;
}

function editNote(payload, pending) {
  if (!pending.code && !pending.ui && !pending.comments.length) return null;
  const check = detectCheck(workspaceOf(payload));
  const earned = [];
  if (pending.code) earned.push(`code check (${check ? `\`${check}\`` : 'the project\'s own tests'})`);
  if (pending.ui) earned.push('interface probe (frontend-ui-ux, or browser-drive when it is not installed)');
  if (pending.comments.length) earned.push('comment check (the comment-checker skill judges the lines below)');
  const lines = [`LitGravity post-edit: this edit earned: ${earned.join('; ')}.`];
  if (pending.comments.length) {
    lines.push('Added comment lines (whole-line comments only; a comment after code on the same line is not listed):');
    for (const c of pending.comments) lines.push(`- ${c.file}: ${c.line}`);
  }
  const text = lines.join('\n');
  if (Buffer.byteLength(text) <= NOTE_MAX) return text;
  return `LitGravity post-edit: this edit earned: ${earned.map((e) => e.split(' (')[0]).join('; ')} (details omitted: ${pending.paths.length} paths, ${pending.comments.length} comment lines; read them with git diff).`;
}

/**
 * Stop, when nothing else holds: the hold reason of the first gate that holds, or null. Every hold is counted before
 * it is returned; a count that cannot be written holds nothing.
 */
export function qualityHold(payload, { route, turn, lastReply = '' }) {
  const path = qualityPath(payload);
  const q = readQuality(path);
  if (!q || !path) return null;
  const check = detectCheck(workspaceOf(payload));
  const counted = (patch) => {
    try { writeQuality(path, { ...q, ...patch }); return true; } catch { return false; }
  };

  // Q01
  const gate = readSetting('receiptGate');
  if (gate !== 'off' && check && (q.gatedSeq ?? 0) > (q.passSeq ?? 0) && (q.codeSeq ?? 0) > (q.passSeq ?? 0)) {
    if (gate === 'shadow') {
      if (q.shadowSeq !== q.codeSeq && counted({ shadowSeq: q.codeSeq })) logReceipt(payload, { mode: 'shadow', check, edit: q.codeSeq });
    } else {
      const used = q.gateTurn === turn ? q.gateHolds ?? 0 : 0;
      if (used >= GATE_HOLDS) {
        if (q.capTurn !== turn && counted({ capTurn: turn })) logReceipt(payload, { mode: 'enforce-cap', check, edit: q.codeSeq });
      } else if (counted({ gateTurn: turn, gateHolds: used + 1 })) {
        logReceipt(payload, { mode: 'enforce', check, edit: q.codeSeq, hold: used + 1 });
        return `LitGravity receipt gate: code changed after the last passing check. Run \`${check}\` now and fix what it reports, then end the turn (hold ${used + 1} of ${GATE_HOLDS} for this prompt).`;
      }
    }
  }

  // Q03 (start-work rows name their own probe)
  if (PROBE_ROUTES.has(route) && (q.uiGatedSeq ?? 0) > (q.probeOkSeq ?? 0) && (q.uiGatedSeq ?? 0) === (q.uiSeq ?? 0)) {
    if (LIMITATION.test(lastReply)) {
      if (q.limitSeq !== q.uiSeq && counted({ limitSeq: q.uiSeq })) logReceipt(payload, { mode: 'interface-limitation', edit: q.uiSeq });
    } else {
      const used = q.uiTurn === turn ? q.uiHolds ?? 0 : 0;
      if (used < GATE_HOLDS && counted({ uiTurn: turn, uiHolds: used + 1 })) {
        return `LitGravity interface probe: this turn changed a user-facing interface file and no probe ran cleanly after it. Run the interface probe (frontend-ui-ux, or browser-drive's \`templates/drive.cjs\` when it is not installed), or, when it cannot run here, write one line \`Interface limitation: <why>\` in your reply; then end the turn (hold ${used + 1} of ${GATE_HOLDS}).`;
      }
      if (used >= GATE_HOLDS && q.uiCapTurn !== turn && counted({ uiCapTurn: turn })) logReceipt(payload, { mode: 'probe-cap', edit: q.uiSeq });
    }
  }

  // Q02
  if (readSetting('verifyNudge') === 'on' && (q.codeSeq ?? 0) > (q.checkSeq ?? 0) && q.nudgedSeq !== q.codeSeq && counted({ nudgedSeq: q.codeSeq })) {
    return `LitGravity verify reminder: code was edited and no check ran after it. Run ${check ? `\`${check}\`` : 'the project\'s own tests'} once, then end the turn.`;
  }
  return null;
}

