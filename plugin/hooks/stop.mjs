import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { run, holdStop, activeRoute, readSession, writeSession, workspaceOf, stateRoot } from './lib/common.mjs';
import { continuationHold, noteOpenAtAbnormalEnd } from './lib/continuation.mjs';
import { takeBoundaryReport } from './lib/boundary.mjs';
import { lastModelText, lastUserRequest } from './lib/transcript.mjs';
import { makeBudget, readTranscriptLines, waitingReason } from './lib/rewind/transcripts.mjs';
import { writeNextStep } from './lib/rewind/next-step.mjs';
import { uncoveredPaths } from '../skills/lit-plan/scripts/check-plan.mjs';
import { markLive } from './lib/liveness.mjs';
import { saveAutoHandoff } from './lib/auto-handoff.mjs';
import { recordRunEnd } from './lib/shown.mjs';
import { advisoryCheck } from './lib/goal.mjs';
import { autoHandoffHold } from './lib/context-pressure.mjs';
import { qualityHold } from './lib/quality.mjs';
import { asksStatus } from './lib/now-question.mjs';
import { openIds, planDecisions, settlesByUse, skippedIds } from './lib/skill-plan.mjs';
import { writeTernPane } from './lib/tern-pane.mjs';

// The newest plans/*.md written since the route started, as `plans/<name>.md`, or null.
function planWrittenSince(cwd, since) {
  const dir = join(cwd, 'plans');
  if (!existsSync(dir)) return null;
  let best = null;
  for (const f of readdirSync(dir).filter((name) => name.endsWith('.md'))) {
    const mtime = statSync(join(dir, f)).mtimeMs;
    if (mtime >= since && (!best || mtime > best.mtime)) best = { plan: `plans/${f}`, mtime };
  }
  return best?.plan ?? null;
}

const WAIT_READ_BYTES = 512 * 1024;
const normalEnd = (payload) => !payload.terminationReason || payload.terminationReason === 'NO_TOOL_CALL';
const statusTurn = (payload) => asksStatus(lastUserRequest(payload.transcriptPath)?.raw);

// A turn that ends unheld records why it waits on the user (a question, a typed approval, a BLOCKED report), or that
// it does not, for the status line's YOUR TURN look. The next prompt clears it in PreInvocation.
function settle(payload, out) {
  if (out?.decision === 'continue') return out;
  const state = readSession(payload);
  if (!state || state.corrupt || !state.route) return out;
  const lines = readTranscriptLines(payload.transcriptPath, makeBudget(WAIT_READ_BYTES), { head: 0, tail: WAIT_READ_BYTES });
  const reason = waitingReason(lines);
  recordRunEnd(payload, state, Boolean(reason));
  if (reason || state.waiting) writeSession(payload, { ...state, waiting: reason ? { reason, at: Date.now() } : null });
  return out;
}

// The Stop event offers one lever: decision "continue" re-enters the loop with a reason. It is used sparingly. The
// lit-plan gate holds a turn at most once, so a model that cannot write the plan still ends; start-work and litgoal
// holds are bounded by continuation.mjs. Only a normal end of turn is held: errors, cancellations and limits end.
run((payload) => {
  if (!workspaceOf(payload)) return {};
  // The turn before this status question waits on the user (PreInvocation kept its mark), and it still does: no hold
  // pushes the model on, and the saved note, the mark and every gate stay as that turn left them.
  if (statusTurn(payload) && readSession(payload)?.waiting && normalEnd(payload)) {
    try { markLive(workspaceOf(payload), payload.conversationId, 'idle'); } catch { /* liveness never blocks */ }
    return {};
  }
  const finish = (r) => {
    // agy has no compaction hook, so the note a fresh conversation resumes from is saved at every turn end, held or not.
    saveAutoHandoff(payload);
    // A held turn goes on; any other end leaves the conversation idle until the next tool call.
    if (r?.decision !== 'continue') {
      try { markLive(workspaceOf(payload), payload.conversationId, 'idle'); } catch { /* liveness never blocks */ }
    }
    return settle(payload, r);
  };
  const out = decide(payload);
  // M03: a turn end nothing else holds, at or above the typed auto-handoff threshold, is held once per conversation.
  if (out?.decision !== 'continue' && (!payload.terminationReason || payload.terminationReason === 'NO_TOOL_CALL')) {
    let reason = null;
    try { reason = autoHandoffHold(workspaceOf(payload), payload.conversationId, { running: activeRoute(payload)?.route === 'start-work' }); } catch { reason = null; }
    if (reason) return finish(holdStop(reason));
    // Q01, Q02, Q03 (quality.mjs): each counts its hold first and holds at most twice per prompt.
    try {
      const state = readSession(payload);
      const turn = lastUserRequest(payload.transcriptPath)?.stepIndex ?? 'turn';
      reason = qualityHold(payload, { route: state && !state.corrupt ? state.route : null, turn, lastReply: lastModelText(payload.transcriptPath) ?? '' });
    } catch { reason = null; }
    if (reason) return finish(holdStop(reason));
  }
  return finish(out);
}, {}, (payload, out) => writeTernPane(payload, { live: out?.decision === 'continue' }));

// A goal LitGravity armed is checked at every normal turn end (advisory: agy's own /goal is not reachable from a hook).
// When it is met the record is cleared and the turn is held once, so the user hears the fixed status line.
function goalAtTurnEnd(payload) {
  if (payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') return null;
  const result = advisoryCheck(workspaceOf(payload));
  return result?.state === 'met' ? holdStop(`LitGravity goal: tell the user this line once, verbatim, then end the turn:\n${result.line}`) : null;
}

// load-or-SKIP: a turn of a `lit` skill plan ends only once every planned companion was read (PostToolUse records it)
// or skipped with `SKIP <id>: <reason>`. It holds once per turn, so it never loops; a turn that ends waiting on the
// user passes and the plan carries to the answer turn, and only to that one. Any other later turn drops the plan
// unheld. It runs only after every other check let the turn end, and never in a start-work run.
function skillPlanGate(payload) {
  const state = readSession(payload);
  let plan = state && !state.corrupt ? state.skillPlan : null;
  if (!plan || !Array.isArray(plan.ids) || state.route === 'start-work' || statusTurn(payload)) return null;
  const turn = lastUserRequest(payload.transcriptPath)?.stepIndex ?? state.turnId ?? 'turn';
  // A refused `lit start` marks its own turn: the plan is kept untouched for the turn that answers, and not held on this one.
  if (plan.skipTurn === turn) return null;
  if (turn !== (plan.turn ?? 'turn')) {
    if (plan.waitedTurn !== (plan.turn ?? 'turn')) {
      writeSession(payload, { ...state, skillPlan: null });
      return null;
    }
    plan = { ...plan, turn, waitedTurn: undefined };
  }
  const lines = readTranscriptLines(payload.transcriptPath, makeBudget(WAIT_READ_BYTES), { head: 0, tail: WAIT_READ_BYTES });
  const skipped = [...new Set([...(plan.skipped ?? []), ...skippedIds(lines), ...planDecisions(lines).skipped])];
  // A `Skills: <id> use` line settles its id as a read does: `use` means following the core the plan carried.
  // A cored companion the first-write reminder named is not asked for again: reading the whole skill after the work
  // is done only costs a turn.
  const pending = openIds({ ...plan, skipped }, lines).filter((id) => plan.remindedTurn === undefined || !settlesByUse(id));
  if (!pending.length) {
    writeSession(payload, { ...state, skillPlan: null });
    return null;
  }
  const waiting = Boolean(waitingReason(lines));
  if (waiting || plan.heldTurn === turn) {
    writeSession(payload, { ...state, skillPlan: { ...plan, skipped, ...(waiting ? { waitedTurn: turn } : {}) } });
    return null;
  }
  writeSession(payload, { ...state, skillPlan: { ...plan, skipped, heldTurn: turn } });
  const core = pending.some(settlesByUse) ? ' write `Skills: <id> use` when you followed its core,' : '';
  return holdStop(`LitGravity skill plan: ${pending.join(', ')} ${pending.length === 1 ? 'is' : 'are'} planned for this request but not settled. For each one, read its SKILL.md with read_file now and use it,${core} or write \`SKIP <id>: <reason>\` in your reply when this request does not need it; then end the turn.`);
}

function decide(payload) {
  const goal = goalAtTurnEnd(payload);
  if (goal) return goal;
  if (payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') {
    const state = activeRoute(payload);
    noteOpenAtAbnormalEnd(payload, state, lastUserRequest(payload.transcriptPath)?.stepIndex ?? state?.turnId ?? 'turn');
    return {};
  }
  const out = routeDecision(payload);
  if (out?.decision === 'continue') return out;
  return skillPlanGate(payload) ?? out;
}

function routeDecision(payload) {
  const state = activeRoute(payload);
  if (!state) return {};
  const request = lastUserRequest(payload.transcriptPath);
  const turn = request?.stepIndex ?? state.turnId ?? 'turn';
  const problem = state.corrupt ? null : takeBoundaryReport(payload, state);
  if (problem) return holdStop(problem.message);
  if (state.route !== 'lit-plan') {
    const reason = continuationHold(payload, state, request?.text, turn);
    return reason ? holdStop(reason) : {};
  }
  const workspace = workspaceOf(payload);
  const plan = planWrittenSince(workspace, state.activatedAt ?? 0);
  // The plan was checked and `go` armed when its own turn ended.
  if (plan && statusTurn(payload)) return {};
  if (plan && state.stopHeldFor !== turn) {
    const outside = uncoveredPaths(readFileSync(join(workspace, plan), 'utf8'), workspace);
    if (outside.length) {
      writeSession(payload, { ...state, stopHeldFor: turn });
      return holdStop(`LitGravity lit-plan gate: ${plan} names ${outside.slice(0, 3).join(', ')}${outside.length > 3 ? ` and ${outside.length - 3} more` : ''} outside the project. Ask the user which roots the work may use and with which actions, add one line "Scope roots: <path> (<actions>)" per root under ## Scope, then end the turn.`);
    }
  }
  if (plan) {
    // A saved plan arms `go`: the same conversation can start it with one word within 2 hours.
    writeNextStep(stateRoot(), payload.conversationId, { kind: 'start-plan', target: { plan } });
    return {};
  }
  if (state.stopHeldFor === turn) return {};
  // A planning turn that waits on the user (a question, a BLOCKED report) has no plan to write yet.
  if (waitingReason(readTranscriptLines(payload.transcriptPath, makeBudget(WAIT_READ_BYTES), { head: 0, tail: WAIT_READ_BYTES }))) return {};
  writeSession(payload, { ...state, stopHeldFor: turn });
  return holdStop('LitGravity lit-plan gate: this planning turn has no plan file yet. Write the plan to plans/<slug>.md (task rows as "- [ ] N. <title>"), then end the turn and point the user to `lit start`.');
}
