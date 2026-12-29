import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { run, activeRoute, appendLedger, readSession, updateSession, toolName, toolArgs, workspaceOf, safeId, PLUGIN_ROOT } from './lib/common.mjs';
import { moveNestedConsent, stampConsent } from './lib/goal.mjs';
import { goalProposeCall, targetPaths } from './lib/policy.mjs';
import { clip, maskSecrets } from './lib/redact.mjs';
import { noteClock } from './lib/autopilot.mjs';
import { recordLane } from './lib/lanes.mjs';
import { markLive } from './lib/liveness.mjs';
import { recordToolUse } from './lib/quality.mjs';
import { READ_ONLY_DISCIPLINES, applyStackEvent, readStack, writeStack } from './lib/workflow-stack.mjs';
import { ROUTE_LOOKS } from '../hud/looks.mjs';
import { editsFiles, plannedRead } from './lib/skill-plan.mjs';
import { touchTernTool } from './lib/tern-pane.mjs';

const GOAL_FILE = /\.litgravity\/goals\/([A-Za-z0-9._-]+\.json)/;
// PostToolUse carries no start time, so "asked by this call" is read as "asked within the last 150 s".
const STAMP_MAX_AGE_MS = 150_000;

// The model can load a skill that has a status-line look on its own, without a route word: it reads this plugin's
// SKILL.md of that skill, or runs the lit-adhd collector. That starts the route as its route word would, so the line
// takes the same look whichever way the skill was entered. Only this installed copy counts (a repo checkout of a skill
// is source code), and a work route already running keeps its route.
const ROOTS = [...new Set([PLUGIN_ROOT, (() => { try { return realpathSync(PLUGIN_ROOT); } catch { return PLUGIN_ROOT; } })()])];
const LOOK_SKILLS = new Map(Object.keys(ROUTE_LOOKS).flatMap((id) => ROOTS.map((r) => [join(r, 'skills', id, 'SKILL.md'), id])));
const ADHD_COLLECTOR = ROOTS.map((r) => join(r, 'skills', 'lit-adhd', 'scripts', 'rewind.mjs'));

function loadedSkill(payload, args) {
  const workspace = workspaceOf(payload);
  const hit = targetPaths(args).map((p) => LOOK_SKILLS.get(resolve(workspace, p))).find(Boolean);
  if (hit) return hit;
  return typeof args.CommandLine === 'string' && ADHD_COLLECTOR.some((c) => args.CommandLine.includes(c)) ? 'lit-adhd' : null;
}

function startLoadedSkill(payload, args) {
  const state = readSession(payload);
  if (state?.corrupt || (state?.route && !READ_ONLY_DISCIPLINES.includes(state.route))) return;
  const route = loadedSkill(payload, args);
  if (!route || state?.route === route) return;
  let started = false;
  updateSession(payload, (now) => {
    if (now?.corrupt || (now?.route && !READ_ONLY_DISCIPLINES.includes(now.route)) || now?.route === route) return null;
    started = true;
    return { ...(now ?? {}), route, activatedAt: Date.now(), stopHeldFor: null, lastKind: 'ignite' };
  });
  if (!started) return;
  const workspace = workspaceOf(payload);
  const { stack } = applyStackEvent(readStack(workspace, payload.conversationId), { type: 'start', skill: route });
  writeStack(workspace, payload.conversationId, stack);
  appendLedger(payload, { kind: 'route', route, how: 'skill-load' });
}

// A read_file of a planned companion's SKILL.md marks it loaded for the Stop hook's load-or-SKIP check. The plan
// outlives a plain answer to a question it asked (the route is cleared, the plan is kept for that answer turn), so
// this runs without an active route.
// Parallel read_file calls run this at once, so the merge happens under the route state's lock (updateSession).
function recordPlannedRead(payload, tool, args) {
  if (!/read|view/i.test(tool)) return;
  const first = readSession(payload);
  if (!(first && !first.corrupt && Array.isArray(first.skillPlan?.ids) && first.skillPlan.ids.length)) return;
  updateSession(payload, (state) => {
    const ids = state && !state.corrupt && Array.isArray(state.skillPlan?.ids) ? state.skillPlan.ids : [];
    if (!ids.length) return null;
    const workspace = workspaceOf(payload);
    const read = targetPaths(args).map((p) => plannedRead(resolve(workspace, p), ids, { workspace })).filter(Boolean);
    const before = state.skillPlan.read ?? [];
    return read.some((id) => !before.includes(id)) ? { ...state, skillPlan: { ...state.skillPlan, read: [...new Set([...before, ...read])] } } : null;
  });
}

// The first file change of a planned turn: the call already ran (agy's PreToolUse here sees only subagent calls, and
// its answer can never abstain), so this only notes it, and the next PreInvocation reminds the model once when a
// companion is still undecided. A failed call changed nothing and is not noted.
function recordPlannedWrite(payload, tool, args) {
  if (payload.error || !editsFiles(tool, args)) return;
  const first = readSession(payload);
  if (!(first && !first.corrupt && Array.isArray(first.skillPlan?.ids) && first.skillPlan.ids.length) || first.skillPlan.wrote) return;
  updateSession(payload, (state) => (state && !state.corrupt && state.skillPlan && !state.skillPlan.wrote ? { ...state, skillPlan: { ...state.skillPlan, wrote: true } } : null));
}

// The folder a run of this plugin's goal-propose ran in, or null when the step was not one: the step's own folder
// field (`Cwd`; its name on agy is UNCONFIRMED) or a leading `cd <dir> &&`, resolved against the workspace.
const LEAD_CD = /^\s*cd\s+(?:'([^']+)'|"([^"$`\\]+)"|([^\s;&|'"$`\\]+))\s*&&\s*/u;
function goalProposeFolder(payload) {
  const args = toolArgs(payload);
  const line = typeof args.CommandLine === 'string' ? args.CommandLine : '';
  const lead = LEAD_CD.exec(line);
  if (!goalProposeCall(lead ? line.slice(lead[0].length) : line, PLUGIN_ROOT)) return null;
  const field = [args.Cwd, args.cwd].find((d) => typeof d === 'string' && d);
  return resolve(workspaceOf(payload), field ?? '.', lead ? (lead[1] ?? lead[2] ?? lead[3]) : '.');
}

// While a route is active every tool call leaves one ledger line, and a call that touches a goal record binds that
// record to this conversation, which is what lets the Stop hook hold the turn on its open criteria.
run((payload) => {
  if (!workspaceOf(payload)) return {};
  try { markLive(workspaceOf(payload), payload.conversationId, 'alive'); } catch { /* liveness never blocks */ }
  try { noteClock(payload); } catch { /* not recorded: the next call that sees the clock behind tries again */ }
  // Edits, checks and probes for the quality gates (quality.mjs), in any conversation.
  try { recordToolUse(payload); } catch { /* a gate record never blocks */ }
  if (toolName(payload)) startLoadedSkill(payload, toolArgs(payload));
  if (toolName(payload)) {
    try { recordPlannedRead(payload, toolName(payload), toolArgs(payload)); } catch { /* a lock still busy after its wait skips the record */ }
    try { recordPlannedWrite(payload, toolName(payload), toolArgs(payload)); } catch { /* the note never blocks */ }
  }
  // The goal question goal-propose just wrote belongs to this conversation; only it can answer `yes`. Only a run of
  // this plugin's goal-propose that did not fail stamps, and only a question young enough to be that run's own.
  const asked = !payload.error ? goalProposeFolder(payload) : null;
  if (asked) {
    try {
      const conv = safeId(payload.conversationId);
      if (!moveNestedConsent(workspaceOf(payload), asked, conv, Date.now(), { maxAgeMs: STAMP_MAX_AGE_MS })) stampConsent(workspaceOf(payload), conv, Date.now(), { maxAgeMs: STAMP_MAX_AGE_MS });
    } catch { /* the stamp never blocks */ }
  }
  const state = activeRoute(payload);
  if (!state || state.corrupt) return {};
  const tool = toolName(payload);
  if (!tool) return {};
  const args = toolArgs(payload);
  const paths = targetPaths(args);
  const entry = { kind: 'tool', tool };
  if (paths.length) entry.path = paths[0];
  if (typeof args.CommandLine === 'string') entry.command = clip(maskSecrets(args.CommandLine).text);
  if (payload.error) entry.error = clip(payload.error, 160);
  appendLedger(payload, entry);

  const goal = paths.map((p) => GOAL_FILE.exec(p)).find(Boolean);
  if (goal) {
    const goalPath = `.litgravity/goals/${goal[1]}`;
    if (state.goalPath !== goalPath) {
      try { updateSession(payload, (now) => (now && !now.corrupt ? { ...now, goalPath } : null)); } catch { /* a busy lock skips the bind */ }
    }
  }
  // Lanes open only for invoke_subagent (PreToolUse), so only its return ends one.
  if (/invoke_subagent/i.test(tool)) {
    try { recordLane(workspaceOf(payload), payload.conversationId, payload); } catch { /* lane tracking never blocks */ }
  }
  return {};
}, {}, (payload) => touchTernTool(payload));
