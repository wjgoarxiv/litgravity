import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { run, inject, readSession, writeSession, appendLedger, workspaceOf, safeId, stateRoot } from './lib/common.mjs';
import { detectRoute, LOOP_GOAL_ROUTES } from './lib/routes.mjs';
import { decide, resumablePlan, activation, continueNote, resumeNote } from './lib/reentry.mjs';
import { lastUserRequest } from './lib/transcript.mjs';
import { PAUSE_WORD, planRows, currentRun } from './lib/continuation.mjs';
import { answer, codeSpan as codeSpanPath, endUnreadableRun, ingestParks, parseAnswer, parseCharter, parseRows, readPlanText, readRun, runUnreadable, writeRun } from './lib/autopilot.mjs';
import { firedRules, suggestionNote } from './lib/suggest.mjs';
import { saveSnapshot } from './lib/boundary.mjs';
import { handoffNotice } from './lib/auto-handoff.mjs';
import { applyStackEvent, readStack, writeStack } from './lib/workflow-stack.mjs';
import { isGoPrompt, takeNextStep } from './lib/rewind/next-step.mjs';
import { buildSkillPlan, requiredIds, skillPlanContext, skillPlanIds } from './lib/skill-plan.mjs';
import { answerConsent, cancelOwnedGoal, consentAnswer, offerLoopGoal, readGoalRecord, STATUS } from './lib/goal.mjs';

// agy has no UserPromptSubmit event. PreInvocation fires before every model call; invocationNum 0 is the first call of a
// user turn, and its transcript already holds the prompt. The router reads that prompt, applies the D1 re-entry rule
// and injects one ephemeral step, so a `lit` prompt is steered before the model has answered anything.

function textFor(decision, hit, payload, plan = null, extra = {}) {
  switch (decision.kind) {
    case 'continue': return continueNote(decision.route);
    case 'resume': return resumeNote(decision.plan);
    default: {
      const text = activation(hit, payload.conversationId, decision.kind, extra);
      return plan ? `${text}\n${skillPlanContext(plan, { workspace: workspaceOf(payload) })}` : text;
    }
  }
}

// `lit start plans/<x>.md` names its plan; the frame keeps it so a finished plan reads finished (lit-adhd).
const namedPlan = (decision, hit, workspace) => {
  if (decision.route !== 'start-work') return null;
  const plan = String(hit?.task ?? '').split(/\s+/u).find((w) => /^plans\/[^/\\]+\.md$/u.test(w));
  return plan && existsSync(join(workspace, plan)) ? plan : null;
};

// A run route's first activation asks the goal question (see lib/goal.mjs): the offer when the project has a test
// command and no goal is owned or pending, otherwise the note that points the model at goal-propose --loop. A repeated
// call for the same turn finds its own question on disk and repeats it.
function loopGoalExtra(decision, hit, workspace, turnId, repeat, payload) {
  if (!['ignite', 'switch'].includes(decision.kind) || decision.route !== hit.route || !LOOP_GOAL_ROUTES.has(hit.route)) return {};
  if (repeat) {
    const asked = readGoalRecord(workspace, 'consent');
    const mine = typeof asked?.conversationId !== 'string' || asked.conversationId === safeId(payload.conversationId);
    return { loopGoal: asked?.kind === 'loop' && mine && asked.turnId === turnId && typeof asked.condition === 'string' ? { line: STATUS.askLoop(asked.condition), condition: asked.condition } : null };
  }
  return { loopGoal: offerLoopGoal(workspace, { route: hit.route, objective: hit.task, conversationId: safeId(payload.conversationId), turnId }) };
}

function stackEvent(decision, hit, workspace) {
  if (decision.kind === 'continue' && decision.route) return { type: 'continue' };
  if (decision.kind === 'ignite' || decision.kind === 'switch' || decision.kind === 'confirm') {
    const plan = namedPlan(decision, hit, workspace);
    return { type: 'start', skill: decision.route, restart: hit?.restart === true, ...(plan ? { ref: { plan } } : {}) };
  }
  return null;
}

function goActivation(step, conversationId) {
  switch (step.kind) {
    case 'resume-frame':
      return `LitGravity: \`go\` continues the paused ${step.target?.skill ?? 'route'} at ${step.target?.stage ?? 'its current stage'}.\nBegin your reply with \`🔥 LIT CONTINUES · ${step.target?.skill ?? 'route'}\` once. Keep the criteria, plan and ledger you hold; reload no skill and start no new run.`;
    case 'continue-work':
      return `LitGravity: \`go\` continues the active start-work run${step.target?.plan ? ` on ${step.target.plan}` : ''}.\nBegin your reply with \`🔥 LIT CONTINUES · start-work\` once. Carry on from the first unticked row.`;
    case 'start-plan': {
      const text = activation({ route: 'start-work', keyword: 'start', bare: false, resume: false, restart: false, direct: false, empty: false }, conversationId, 'ignite');
      return step.target?.plan ? `${text}\nThe user typed \`go\`: the plan to execute is ${step.target.plan}.` : text;
    }
    default:
      return null;
  }
}

// The brief may be up to 30 minutes old: `go` acts only when its step still holds for this conversation. The stack
// file is this conversation's own, so a run found there is one it owns.
function stillHolds(step, workspace, conversationId) {
  const frames = readStack(workspace, conversationId).frames;
  switch (step.kind) {
    case 'resume-frame':
      return frames.some((f) => f.role === 'spine' && f.status === 'paused' && (!step.target?.skill || f.skill === step.target.skill));
    case 'continue-work':
      return frames.some((f) => f.skill === 'start-work' && f.status === 'active' && (!step.target?.plan || f.ref?.plan === step.target.plan));
    case 'start-plan': {
      const plan = step.target?.plan;
      if (typeof plan !== 'string' || !/^plans\/[^/\\]+\.md$/u.test(plan)) return false;
      if (frames.some((f) => f.skill === 'start-work')) return false;
      try {
        return planRows(readFileSync(join(workspace, plan), 'utf8')).some((r) => !r.done);
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

// The `yes` to lit-plan's approval question starts the plan here, by the same writes `go` and `lit start` make: route
// start-work, a fresh boundary snapshot, a start-work frame on this conversation's stack. A missing plan, a plan with
// no open row, or a start-work run this conversation already holds refuses the start, and then no goal is armed.
function startPlanRun(payload, workspace, turnId, plan, { charterHash = null } = {}) {
  if (typeof plan !== 'string' || !/^plans\/[^/\\]+\.md$/u.test(plan)) return { ok: false, reason: 'the plan path is not plans/<name>.md' };
  let rows;
  try { rows = planRows(readFileSync(join(workspace, plan), 'utf8')); } catch { return { ok: false, reason: `${plan} was not found` }; }
  if (!rows.some((r) => !r.done)) return { ok: false, reason: `${plan} has no open row` };
  const stack = readStack(workspace, payload.conversationId);
  if (stack.frames.some((f) => f.skill === 'start-work' && f.status === 'active')) return { ok: false, reason: 'a start-work run is already active in this conversation' };
  // The `yes` is the approval: the driver runs this plan even without a Status line, and its charter counts only as asked.
  writeSession(payload, { route: 'start-work', turnId, activatedAt: Date.now(), stopHeldFor: null, pauseRequested: false, lastKind: 'ignite', planPath: plan, planApproved: plan, ...(charterHash ? { charterHash } : {}) });
  saveSnapshot(payload);
  const { stack: next } = applyStackEvent(stack, { type: 'start', skill: 'start-work', ref: { plan } });
  writeStack(workspace, payload.conversationId, next);
  appendLedger(payload, { kind: 'route', route: 'start-work', how: 'consent', plan });
  return { ok: true };
}

// The answer to a start-work run's approval word, as a promise of the injected step, or null to route the prompt as
// usual: not an approval word, or `lit resume` / `lit approve` / `lit deny` with no run to answer (`lit resume` then
// continues the route, and the older typed-approval note covers the other two). A repeated call for the same turn
// repeats its answer.
const UNREADABLE = 'LitGravity: this conversation\'s start-work run state could not be read (damaged, the wrong shape or too large), so nothing ran and nothing is approved. The file is left as it is, and the run stays quiet. Tell the user this in one line.';
const FAILED = 'LitGravity: the start-work hooks failed while answering, so nothing more runs from this answer and it approves nothing else; any step it already ran is in the ledger and cannot run again from this inbox. Tell the user this in one line.';

// Fails closed: an unreadable run state or any error while answering runs nothing more and approves nothing, and the
// approval word never falls through to its older typed-approval meaning.
function answerRun(payload, request) {
  const parsed = parseAnswer(request.raw ?? request.text);
  if (!parsed) return null;
  if (runUnreadable(payload)) return Promise.resolve(inject(UNREADABLE));
  try {
    const out = answerReadable(payload, request, parsed);
    return out ? out.catch(() => inject(FAILED)) : out;
  } catch {
    return Promise.resolve(inject(FAILED));
  }
}

function answerReadable(payload, request, parsed) {
  const previous = readSession(payload);
  const run = readRun(payload) ?? (previous && !previous.corrupt ? currentRun(payload, previous) : null);
  if (!run || run.completed) {
    if (['resume', 'approve', 'deny'].includes(parsed.word)) return null;
    return Promise.resolve(inject('LitGravity: no start-work run in this conversation is waiting for that answer, so nothing ran. Say so to the user in one line.'));
  }
  const turnId = request.stepIndex;
  if (turnId !== null && run.answeredTurn === turnId) return run.lastAnswer ? Promise.resolve(inject(run.lastAnswer)) : null;
  const workspace = workspaceOf(payload);
  const before = parseRows(readPlanText(join(workspace, run.plan)) ?? '');
  ingestParks(payload, run, before.find((r) => !r.done && !r.blocked && !r.impossible)?.id ?? null);
  return answer(payload, run, parsed, before).then((note) => {
    run.answeredTurn = turnId;
    run.lastAnswer = note;
    writeRun(payload, run);
    appendLedger(payload, { kind: 'answer', word: parsed.word, plan: run.plan });
    writeSession(payload, { ...(previous && !previous.corrupt ? previous : {}), route: 'start-work', turnId, activatedAt: previous?.activatedAt ?? Date.now(), pauseRequested: parsed.word === 'pause', lastKind: 'continue', planPath: run.plan });
    return inject(note);
  });
}

function staleGoText(step) {
  const what = step.kind === 'start-plan' ? `start ${step.target?.plan ?? 'the plan'}`
    : step.kind === 'continue-work' ? 'continue this conversation\'s start-work run'
      : `resume the paused ${step.target?.skill ?? 'route'}`;
  return `LitGravity: the user typed \`go\`, but the step the brief offered (${what}) no longer holds: the run finished, moved on or is not this conversation's. Start nothing. Say so in one line and suggest \`lit adhd\` for a fresh brief.`;
}

function approveText(word) {
  if (word === 'approve') return 'LitGravity: the user typed `lit approve`. This is the typed approval for start-work. Proceed with the work.';
  return 'LitGravity: the user typed `lit deny`. This is a denial. Stop the work and explain what was denied.';
}

// The saved-handoff line joins the turn's one injected step, whatever the router answered.
function withHandoffLine(payload, out) {
  if (payload.invocationNum !== 0) return out;
  const note = handoffNotice(payload);
  if (!note) return out;
  const first = out?.injectSteps?.[0]?.ephemeralMessage;
  if (typeof first !== 'string') return { ...(out ?? {}), injectSteps: [...(out?.injectSteps ?? []), ...inject(note).injectSteps] };
  return { ...out, injectSteps: [{ ...out.injectSteps[0], ephemeralMessage: `${first}\n\n${note}` }, ...out.injectSteps.slice(1)] };
}

run((payload) => {
  const out = route(payload);
  return out && typeof out.then === 'function' ? out.then((r) => withHandoffLine(payload, r)) : withHandoffLine(payload, out);
});

function route(payload) {
  if (payload.invocationNum !== 0 || !safeId(payload.conversationId) || !workspaceOf(payload)) return {};
  const request = lastUserRequest(payload.transcriptPath);
  if (!request) return {};
  const turnId = request.stepIndex;
  const pauseRequested = PAUSE_WORD.test(request.text);
  const workspace = workspaceOf(payload);
  const root = stateRoot();

  // The user typed, so the turn no longer waits on them: the status line drops YOUR TURN.
  const waited = readSession(payload);
  if (waited?.waiting && !waited.corrupt && !waited.fromJournal) writeSession(payload, { ...waited, waiting: null });

  // A start-work run's approval words. This is the only event that sees the typed prompt, so only the owner's own
  // prompt answers its run; the same words in a tool result, a reply or a Stop payload never reach this path.
  const runAnswer = answerRun(payload, request);
  if (runAnswer) return runAnswer;

  // `go` / `ㄱㄱ` / `진행`: consume the next-step record the collector wrote within 30 minutes.
  if (isGoPrompt(request.text)) {
    const step = takeNextStep(root, safeId(payload.conversationId));
    if (step && step.kind !== 'none' && !stillHolds(step, workspace, payload.conversationId)) {
      appendLedger(payload, { kind: 'route', route: null, how: 'go-stale', step: step.kind });
      return inject(staleGoText(step));
    }
    if (step) {
      const text = goActivation(step, payload.conversationId);
      if (text) {
        if (step.kind === 'resume-frame') {
          const stack = readStack(workspace, payload.conversationId);
          const { stack: next } = applyStackEvent(stack, { type: 'continue' });
          writeStack(workspace, payload.conversationId, next);
        }
        if (step.kind === 'start-plan') {
          writeSession(payload, { route: 'start-work', turnId, activatedAt: Date.now(), stopHeldFor: null, pauseRequested: false, lastKind: 'ignite', ...(step.target?.plan ? { planPath: step.target.plan } : {}) });
          saveSnapshot(payload);
          const stack = readStack(workspace, payload.conversationId);
          const { stack: next } = applyStackEvent(stack, { type: 'start', skill: 'start-work', ...(step.target?.plan ? { ref: { plan: step.target.plan } } : {}) });
          writeStack(workspace, payload.conversationId, next);
          appendLedger(payload, { kind: 'route', route: 'start-work', how: 'go', plan: step.target?.plan ?? null });
        } else {
          appendLedger(payload, { kind: 'route', route: step.target?.skill ?? 'go', how: 'go' });
        }
        return inject(text);
      }
    }
    return {};
  }

  // The approval question lit-plan asked: an exact `yes` to a live consent record starts the plan and arms its goal;
  // `yes goal` to a start question that offers a goal starts the plan and arms that goal; `edit` asks again; `no` does
  // nothing. Any other prompt is not an answer and falls through.
  const answered = answerConsent(workspace, request.text, safeId(payload.conversationId), Date.now(), {
    startWork: (plan, asked) => startPlanRun(payload, workspace, turnId, plan, asked),
    turnId,
  });
  if (answered) {
    const word = consentAnswer(request.text);
    appendLedger(payload, { kind: 'decision', decision: 'goal', answer: word, started: answered.start, ...(answered.loop ? { loop: true } : {}) });
    const note = `LitGravity goal: tell the user this line once, verbatim, and nothing else about the goal:\n${answered.line}`;
    // A run's goal answer starts no plan: the lit-loop work this conversation holds goes on.
    if (answered.loop) return inject(`${note}\nThen go on with the work you hold; start no start-work run and begin no new route.`);
    if (!answered.start) return inject(`${note}\nStart nothing.`);
    const start = activation({ route: 'start-work', keyword: 'start', bare: false, resume: false, restart: false, direct: false, empty: false }, payload.conversationId, 'ignite');
    return inject(`${start}\nThe user approved ${answered.start} with \`${word}\`: this is the typed approval for start-work, and the plan to execute is ${answered.start}.\n${note}`);
  }
  // `lit cancel` clears a goal LitGravity owns; a goal set by hand in agy is out of reach and stays. It also ends a
  // start-work run whose state cannot be read, keeping the bad file beside it.
  if (/^lit\s+cancel\s*$/u.test(request.text.trim())) {
    const kept = endUnreadableRun(payload);
    if (kept) {
      const previous = readSession(payload);
      writeSession(payload, { ...(previous && !previous.corrupt ? previous : {}), route: null, planPath: null, turnId });
      const stack = readStack(workspace, payload.conversationId);
      if (stack.frames.at(-1)?.skill === 'start-work') writeStack(workspace, payload.conversationId, applyStackEvent(stack, { type: 'move', done: true }).stack);
      appendLedger(payload, { kind: 'decision', decision: 'run-cancel', kept });
    }
    const cleared = cancelOwnedGoal(workspace);
    if (kept) return inject(`LitGravity start-work: the run whose state could not be read has ended; nothing ran. The damaged file is kept as ${codeSpanPath(kept)}. Tell the user this in one line, then stop the work.${cleared ? `\n${cleared}` : ''}`);
    if (cleared) {
      appendLedger(payload, { kind: 'decision', decision: 'goal-cancel' });
      return inject(`LitGravity goal: tell the user this line once, verbatim, then stop the work:\n${cleared}`);
    }
  }

  const hit = detectRoute(request.text);
  const previous = readSession(payload);

  // `lit approve` / `lit deny`: record the decision and inject the note.
  if (hit?.approve) {
    appendLedger(payload, { kind: 'decision', decision: hit.approve, route: previous?.route ?? null });
    return inject(approveText(hit.approve));
  }

  // `lit continue`: when the stack has a paused spine, close the side and resume it.
  if (hit && hit.resume && hit.bare) {
    const stack = readStack(workspace, payload.conversationId);
    const spine = stack.frames.find((f) => f.role === 'spine' && f.status === 'paused');
    if (spine) {
      const { stack: next } = applyStackEvent(stack, { type: 'continue' });
      writeStack(workspace, payload.conversationId, next);
      writeSession(payload, { route: spine.skill, turnId, activatedAt: previous?.activatedAt ?? Date.now(), stopHeldFor: null, pauseRequested, lastKind: 'continue' });
      appendLedger(payload, { kind: 'route', route: spine.skill, how: 'continue' });
      return inject(continueNote(spine.skill));
    }
  }

  if (!hit) {
    if (previous && previous.route) {
      writeSession(payload, { ...previous, route: null, turnId, pauseRequested, lastKind: null });
      appendLedger(payload, { kind: 'route', route: null, how: 'clear' });
    }
    // No `lit`: the suggestion tier offers the skills a gated rule found, plus "none", or one compact catalog line.
    const note = suggestionNote(request.text);
    if (!note) return {};
    const skills = firedRules(request.text);
    // Only a fired rule is recorded: a catalog-only prompt leaves nothing, so it never creates a `.litgravity` folder in the project.
    if (skills.length) appendLedger(payload, { kind: 'suggestion', how: 'rule', skills });
    return inject(note);
  }

  // A repeated call for the same user turn repeats the same answer and changes nothing.
  if (previous && turnId !== null && previous.turnId === turnId && previous.lastKind && previous.route) {
    const again = previous.lastKind === 'resume'
      ? { kind: 'resume', route: 'start-work', plan: resumablePlan(workspace) }
      : { kind: previous.lastKind, route: previous.route };
    const againPlan = ['ignite', 'switch', 'confirm'].includes(again.kind) && previous.route === hit.route ? buildSkillPlan(hit, { workspace }) : null;
    const againHit = { ...hit, route: previous.route };
    return inject(textFor(again, againHit, payload, againPlan, loopGoalExtra(again, againHit, workspace, turnId, true, payload)));
  }

  const plan = !hit.restart && (hit.bare || hit.resume) ? resumablePlan(workspace) : null;
  const decision = decide(hit, previous, plan);
  const now = Date.now();
  // The plan a start-work prompt names (or the one a resume picked) is the run's plan, even with every row ticked.
  const planPath = decision.route === 'start-work' && decision.kind !== 'continue' ? (namedPlan(decision, hit, workspace) ?? decision.plan?.file ?? null) : null;
  if (decision.kind === 'continue') {
    writeSession(payload, { ...previous, turnId, pauseRequested, lastKind: 'continue' });
  } else {
    writeSession(payload, { route: decision.route, turnId, activatedAt: now, stopHeldFor: null, pauseRequested, lastKind: decision.kind, ...(planPath ? { planPath } : {}) });
  }
  saveSnapshot(payload);

  // Update the workflow stack on every route change.
  const event = stackEvent(decision, hit, workspace);
  if (event) {
    const stack = readStack(workspace, payload.conversationId);
    const { stack: next } = applyStackEvent(stack, event);
    writeStack(workspace, payload.conversationId, next);
  }

  // The skill plan rides only on a fresh activation of the routed skill; a continue or a resume keeps its own text.
  const skillPlan = ['ignite', 'switch', 'confirm'].includes(decision.kind) && decision.route === hit.route ? buildSkillPlan(hit, { workspace }) : null;
  // The companions the plan requires; PostToolUse records their reads and the Stop hook checks them (load-or-SKIP).
  if (requiredIds(skillPlan).length) writeSession(payload, { ...readSession(payload), skillPlan: { ids: requiredIds(skillPlan), turn: turnId, read: [], skipped: [] } });
  const goalExtra = loopGoalExtra(decision, hit, workspace, turnId, false, payload);
  appendLedger(payload, {
    kind: 'route', route: decision.route, how: decision.kind, keyword: hit.keyword ?? null,
    ...(decision.plan ? { path: decision.plan.file } : {}),
    ...(skillPlan ? { plan: skillPlanIds(skillPlan) } : {}),
    ...(goalExtra.loopGoal ? { goalAsked: goalExtra.loopGoal.condition } : {}),
  });
  const typed = decision.route === 'start-work' && decision.kind !== 'continue' ? namedPlan(decision, hit, workspace) : null;
  return inject(`${textFor(decision, hit, payload, skillPlan, goalExtra)}${typedApprovalLine(typed)}${charterLine(workspace, planPath)}`);
}

// `lit start plans/<x>.md` is the user's own message naming the plan, so it is the approval the skill would otherwise ask
// for with ask_question. Only a start that names an existing plan says so; a bare start keeps the ask.
function typedApprovalLine(plan) {
  return plan ? `\nThe user typed \`lit start ${plan}\`: that typed start is the user's approval of ${plan}. Start the first open row now (row 1 on a fresh plan); do not ask again.` : '';
}

// A typed start approves the plan as it stands, charter included; the model quotes the charter so the user sees it.
function charterLine(workspace, planPath) {
  if (!planPath) return '';
  const charter = parseCharter(readPlanText(join(workspace, planPath)) ?? '');
  return charter ? `\nRun charter in force for this run: commit on ${charter.branch} in ${charter.repo} (named files only; never push, tag, publish or reset: park such a step with its command and folder instead of running it). Quote this line to the user in your first reply.` : '';
}
