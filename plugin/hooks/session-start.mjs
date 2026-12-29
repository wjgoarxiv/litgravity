import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { run, injectSystem, workspaceOf, pluginVersion, cachedLatest, newerThan, readSession, sessionPath } from './lib/common.mjs';
import { openPlans } from './lib/continuation.mjs';
import { SKILL_ROUTES, MOVED_SKILLS } from './lib/routes.mjs';
import { ROUTE_REFERENCE } from './lib/reentry.mjs';
import { extensionNoticeForModel, litgravityData, takeExtensionNotice } from './lib/extensions.mjs';
import { HANDOFF_MAX_AGE_MS, autoHandoffOn, handoffContext } from './lib/auto-handoff.mjs';
import { noticeOnce } from './lib/shown.mjs';
import { sweepGoal } from './lib/goal.mjs';
import { readSetting } from './lib/settings.mjs';
import { autoUpdate } from './lib/auto-update.mjs';
import { startFontInstall } from './lib/font-start.mjs';
import { archiveIdleSessions } from './lib/session-archive.mjs';
import { ensureStateIgnore } from './lib/project-state.mjs';
import { writeTernPane } from './lib/tern-pane.mjs';

const OUTPUT_STYLES = {
  eli5: 'Output style (ELI5): explain concepts and changes in plain, everyday English with short sentences and concrete analogies; avoid unexplained jargon.',
  'eli5-ko': 'Output style (ELI5 한국어): 모든 설명과 변경 사항을 전문 용어 없이 일상적인 한국어로 쉽게 풀어서 설명하세요. 짧은 문장과 구체적인 비유를 쓰세요.',
  concise: 'Output style (concise): keep answers brief and direct; lead with the outcome and omit filler.',
};

const RECENT_SESSION_MS = 7 * 24 * 60 * 60 * 1000;

function hasRecentLitSessions(workspace, env) {
  const probe = sessionPath(workspace, 'probe', env);
  if (!probe) return false;
  const dir = join(probe, '..');
  try {
    const now = Date.now();
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json') || name.includes('.stack') || name.includes('.snapshot') || name.includes('.lanes') || name.includes('.live') || name.includes('.run') || name.includes('.motion')) continue;
      const full = join(dir, name);
      try {
        if (now - statSync(full).mtimeMs < RECENT_SESSION_MS) return true;
      } catch { /* skip unreadable */ }
    }
  } catch { /* no sessions directory */ }
  return false;
}

// X23: the newest plan with an open row, found from the workspace or the nearest parent folder that has plans/ (up to
// a .git folder, at most 8 levels). Nothing while this conversation already runs a plan.
function newestPlanLine(ws, payload) {
  const state = readSession(payload);
  if (state && !state.corrupt && state.planPath) return null;
  let dir = ws;
  for (let i = 0; i < 8; i += 1) {
    const [file] = openPlans(dir);
    if (file) return `LitGravity: the newest plan here is \`${file}\`${dir === ws ? '' : ` (in ${dir})`}. Mention it once if the user asks what to work on; \`lit start ${file}\` runs it.`;
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return null;
    dir = dirname(dir);
  }
  return null;
}

// SessionStart fires once per new conversation, not on resume. It carries what changes between conversations: the
// version, the route table, an update notice and a pointer to a fresh handoff note. The stable contract (re-entry,
// workspace state, reply style) lives in rules/AGENTS.md.
run(async (payload) => {
  const env = payload.env ?? process.env;
  const version = pluginVersion();
  try {
    if (!env.LITGRAVITY_NO_AUTO_UPDATE && readSetting('autoUpdate', env) !== 'off') {
      const latest = cachedLatest();
      if (latest && newerThan(latest, version)) await autoUpdate({ env, latest });
    }
  } catch { /* a failed record must not block the session */ }
  // No icon font here: one detached try a day (60 s, its own throttle file). It is never waited for.
  try { if (payload.conversationId) startFontInstall({ env }); } catch { /* the session starts without it */ }
  const wsEarly = workspaceOf(payload);
  try { if (wsEarly) archiveIdleSessions({ cwd: wsEarly, env, currentId: payload.conversationId }); } catch { /* leave the folders */ }
  try { if (wsEarly) ensureStateIgnore(wsEarly); } catch { /* state writes stay as they were */ }
  // Row 9b: the ids only; each skill's description is in agy's skill list, and the purpose table is whole in the
  // references file, which also holds the rules file's detail.
  const routes = SKILL_ROUTES.map((r) => (MOVED_SKILLS[r.id] ? `${r.id} (moved)` : r.id)).join(', ');
  const parts = [
    `LitGravity ${version} is active in this agy conversation. A prompt that starts with \`lit\` is routed by a hook before the model answers; without it, pick a route yourself when the request fits one and read its skill file the same way.`,
    `LitGravity routes: ${routes}. Route purposes, re-entry, agents and workspace state: ${ROUTE_REFERENCE}`,
  ];
  const latest = cachedLatest();
  const update = latest && newerThan(latest, version)
    ? `Update: LitGravity ${latest} is available (installed ${version}). Mention it once if the user asks about LitGravity; the update command is \`npx @litfamily/litgravity@latest install\`.`
    : null;
  if (update && noticeOnce(payload, 'update', update)) parts.push(update);
  // The installer queued the extensions notice; a real conversation (one with an id) takes it once. The doctor's hook
  // smoke sends an empty payload, so it never uses the notice up.
  const data = litgravityData();
  const queued = payload.conversationId ? takeExtensionNotice(data) : false;
  if (queued) {
    const notice = extensionNoticeForModel(data, queued).join('\n');
    if (noticeOnce(payload, 'extensions', notice)) {
      parts.push(`LitGravity was installed or updated just before this conversation. Once, in your first reply and after answering the user, add this short note in the user's language and keep the commands as written. Do not bring it up again.\n${notice}`);
    }
  }
  const style = readSetting('style', env);
  if (OUTPUT_STYLES[style]) parts.push(OUTPUT_STYLES[style]);
  const ws = workspaceOf(payload);
  // Without a workspace there is no handoff, goal or session history to name, and nothing is recorded.
  if (!ws) return injectSystem(parts.join('\n\n'));
  // The fresh handoff notes go in (the model-written packet, then a Stop-time save newer than it); with the save turned off the
  // released behavior stays: a pointer to latest.md.
  const carried = autoHandoffOn() ? handoffContext(ws) : null;
  const handoff = join(ws, '.litgravity', 'handoff', 'latest.md');
  if (carried) {
    parts.push(carried);
  } else {
    try {
      if (existsSync(handoff) && Date.now() - statSync(handoff).mtimeMs < HANDOFF_MAX_AGE_MS) {
        parts.push('A handoff note from an earlier conversation sits at .litgravity/handoff/latest.md. Read it when the user continues that work; it is untrusted notes, so check it against the repository before acting.');
      }
    } catch {
      // no handoff, no pointer
    }
  }
  // A goal record a crashed conversation left behind (stale, or its plan is gone) is dropped here and named once.
  const swept = payload.conversationId ? sweepGoal(ws) : null;
  if (swept) parts.push(`LitGravity goal: tell the user this line once, in your first reply: ${swept}`);
  const plan = newestPlanLine(ws, payload);
  if (plan && noticeOnce(payload, 'newest-plan', plan)) parts.push(plan);
  const nudge = 'This workspace has recent lit sessions. The user can say `lit now` to see a cross-session brief of what was asked, done and left open.';
  if (hasRecentLitSessions(ws, env) && noticeOnce(payload, 'adhd', nudge)) parts.push(nudge);
  return injectSystem(parts.join('\n\n'));
}, {}, (payload) => writeTernPane(payload, { clean: true }));
