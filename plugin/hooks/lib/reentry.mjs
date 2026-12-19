import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PLUGIN_ROOT, sessionPath, safeId } from './common.mjs';
import { MOVED_SKILLS, extensionCommand } from './routes.mjs';
import { answerGuide } from './goal-guide.mjs';

// The route a `lit` prompt finds already active in this conversation. A damaged, journal-only or odd-shaped state
// counts as nothing active, so the prompt gets the full activation and rewrites the state.
export function liveRoute(state) {
  if (!state || state.corrupt || state.fromJournal) return null;
  return typeof state.route === 'string' && state.route && Number.isFinite(state.activatedAt) ? state.route : null;
}

// Work a bare `lit` can pick up: a plan under plans/ that still has an open row and was already started with
// start-work in some conversation of this workspace (the hooks journal every route change).
export function resumablePlan(workspace) {
  const probe = sessionPath(workspace, 'probe');
  if (!probe) return null;
  const dir = dirname(probe);
  try {
    const started = readdirSync(dir).some((f) => f.endsWith('.journal') && readFileSync(join(dir, f), 'utf8').includes('"route":"start-work"'));
    if (!started) return null;
  } catch {
    return null;
  }
  const plans = join(workspace, 'plans');
  if (!existsSync(plans)) return null;
  let best = null;
  for (const name of readdirSync(plans).filter((f) => f.endsWith('.md'))) {
    const row = /^- \[ \] (\d+|F\d+)\./m.exec(readFileSync(join(plans, name), 'utf8'));
    const mtime = statSync(join(plans, name)).mtimeMs;
    if (row && (!best || mtime > best.mtime)) best = { file: `plans/${name}`, row: row[1], mtime };
  }
  return best;
}

// True when the user started this plan in some conversation of this workspace (by name, with `go` or with a `yes`): the
// route state keeps it as `planApproved`, so a resumed plan counts as approved even when its Status line never changed.
export function planStarted(workspace, plan) {
  const probe = sessionPath(workspace, 'probe');
  if (!probe || !plan) return false;
  const dir = dirname(probe);
  try {
    return readdirSync(dir).some((f) => {
      if (!/^[A-Za-z0-9_-]+\.json$/.test(f)) return false;
      try { return JSON.parse(readFileSync(join(dir, f), 'utf8'))?.planApproved === plan; } catch { return false; }
    });
  } catch {
    return false;
  }
}

// D1 as one pure function. `hit` comes from detectRoute, `previous` is the stored conversation state, `plan` is
// what resumablePlan found. The answer names the kind of prompt and the route the state moves to.
//   continue  the same discipline is active: a short note, state kept
//   resume    a bare `lit` picks up a started plan
//   ignite    first activation, `lit new`, or start-work: the full text
//   switch    another discipline was named: the full text for the new one
//   confirm   a bare `lit` with nothing active and nothing to resume: the full text plus one question
export function decide(hit, previous, plan) {
  if (!hit) return { kind: 'none' };
  const active = hit.restart ? null : liveRoute(previous);
  const startsWork = hit.route === 'start-work' && !hit.bare && !hit.resume;
  if (active && !startsWork && (hit.bare || hit.resume || hit.route === active)) return { kind: 'continue', route: active };
  if (!hit.restart && (hit.bare || hit.resume) && plan) return { kind: 'resume', route: 'start-work', plan };
  const idle = hit.bare || (hit.restart && hit.empty);
  if (idle) return { kind: 'confirm', route: hit.route };
  return { kind: active && active !== hit.route && !hit.restart ? 'switch' : 'ignite', route: hit.route };
}

const skillPath = (route) => join(PLUGIN_ROOT, 'skills', route, 'SKILL.md');
// Row 9b (thin shell): the detail a full activation used to carry (the read-first headless note, the ledger sentence, the
// native goal consent and fallback, the full test-first loop) lives whole in references/lit-route.md. Every full
// activation names it by its installed path; the always-on rules file keeps the short headless line.
export const ROUTE_REFERENCE = join(PLUGIN_ROOT, 'references', 'lit-route.md');
const ROUTE_REFERENCE_LINE = `Before multi-step work, a goal, a workflow or a subagent lane, read ${ROUTE_REFERENCE}.`;
// lit-loop's mode contract lets a small task skip the skill read.
const LOOP_CONTRACT = 'Mode contract: lit-loop takes a task to verified done. A small task: do it directly, run its own check once, and read no unplanned skill. Stop only when verified done or BLOCKED.';
const PLAN_REMINDER = 'This is a planning turn: write only under plans/ or .litgravity/, and end after plans/<slug>.md exists.';

export function continueNote(route) {
  const lines = [
    `LitGravity: the \`${route}\` route is already active in this conversation, so this prompt continues it.`,
    `Begin your reply with the line \`🔥 LIT CONTINUES · ${route}\` once. Keep the criteria, plan and ledger you hold; reload no skill and start no new run, plan or goal.`,
  ];
  if (route === 'lit-plan') lines.push('Still a planning turn: write only under plans/ or .litgravity/.');
  return lines.join('\n');
}

export function resumeNote(plan) {
  return [
    `LitGravity: resuming \`start-work\`${plan ? ` on ${plan.file}, next open row ${plan.row}` : ''}.`,
    'Begin your reply with the line `🔥 LIT CONTINUES · start-work` once. Carry on from the first unticked row; write no new plan, run or goal. If you no longer hold the skill, read it again first:',
    `read_file ${skillPath('start-work')}`,
  ].join('\n');
}

// A moved skill's route reads its pointer stub; the note says so up front. The stub carries the one y/N and the steps
// after a yes, so the turn asks once, installs on a clear yes and builds nothing from memory.
const movedNote = (id) => `\`${id}\` is a LitFamily extension now, kept in wjgoarxiv-skills (variants/litgravity/${id}/); the file above is its pointer stub. If the stub finds no installed copy, make nothing yet: follow the stub, ask the user one y/N, and on an explicit yes run \`${extensionCommand(id)}\` yourself and carry on with the installed skill. On no, or an unclear answer, install nothing and do not ask again.`;

// The goal question of a run with no plan (lit-loop, litwork, lit-hijack). agy gives a prompt-time hook no way to show
// the user text, so the question reaches them through the model: advisory, never typed or sent as /goal by the model.
// With a test command the hook already recorded the question and hands the model its exact line; without one the model
// runs goal-propose --loop once a failing check exists.
const goalScript = () => join(PLUGIN_ROOT, 'skills', 'lit-plan', 'scripts', 'goal-propose.mjs');
export const loopGoalNote = (offer) => (offer
  ? `LitGravity goal question (advisory: a prompt hook cannot draw text for the user in agy, so you show it): put this exact line in your first reply right after the ignition line, then the answer guide right under it, once, and say nothing else about the goal. Render the guide in the user's language; the answer words stay \`yes\` and \`no\`:\n${offer.line}\n${answerGuide('loop', offer.condition)}\nThe question never replaces or ends the work: a one-shot run gets no answer, so finish the work in the same reply. Only the user's exact \`yes\` on a later prompt gets the /goal line to paste, and LitGravity then starts no start-work run. Never type or send /goal yourself, and do not ask the question again.`
  : `Native goal (optional): once a failing check the project already has proves the objective (never write one for this), run \`node ${goalScript()} --loop --check "<check>" <objective>\` and show what it prints at that point in your reply; the question never replaces or ends the work, so finish the work in the same reply. Never type or send /goal yourself.`);

export function activation(hit, conversationId, kind = 'ignite', { loopGoal } = {}) {
  const id = safeId(conversationId);
  const smallTask = hit.route === 'lit-loop' && kind !== 'confirm';
  const lines = [
    `LitGravity activation: the prompt ${hit.trailing ? 'ends' : 'starts'} with the lit keyword, so this turn runs the \`${hit.route}\` route${kind === 'switch' ? ' (switched from the route that was active)' : ''}.`,
    smallTask
      ? `${LOOP_CONTRACT} For multi-step, risky or long work, read the skill first: ${skillPath(hit.route)}`
      : `Before any other tool, read the skill with your file-reading tool (read_file; older builds call it view_file) and follow it: ${skillPath(hit.route)}`,
    `Begin your reply with the line \`🔥 LIT IGNITED · ${hit.route}\` exactly once, then work. ${hit.trailing ? 'The task is the prompt before the keyword.' : `The task is the rest of the prompt after the keyword${hit.keyword ? ` "${hit.keyword}"` : ''}.`}`,
    `Ledger: .litgravity/ledger/${id || '<conversation>'}.jsonl; add your note, evidence and decision lines there.`,
  ];
  // A moved route's turn only hands over or gives the install lines, so it gets no pointer into route detail.
  if (!MOVED_SKILLS[hit.route]) lines.push(ROUTE_REFERENCE_LINE);
  if (hit.route === 'lit-plan') lines.push(PLAN_REMINDER);
  if (loopGoal !== undefined) lines.push(loopGoalNote(loopGoal));
  if (MOVED_SKILLS[hit.route]) lines.push(movedNote(hit.route));
  // `go` reads the step the brief offered for this conversation, so the collector needs its id.
  if (hit.route === 'lit-adhd' && id) {
    // A recap with no conversation named is the journey map; as chat text it is markdown the reply prints exactly.
    const mode = hit.recap ? ` --recap${hit.recapOf ? ` --of ${hit.recapOf}` : ''}${hit.recapMoved ? ' --moved' : ''}${hit.recapOf ? '' : ' --format md'}` : hit.detail ? ' --detail' : '';
    lines.push(`Run the collector for this conversation: node ${dirname(skillPath('lit-adhd'))}/scripts/rewind.mjs --brief --lang ${hit.lang === 'en' ? 'en' : 'ko'} --session ${id}${mode}`);
  }
  if (hit.route === 'lit-adhd' && hit.recapMoved) lines.push('lit-recap moved into lit-adhd: this is its recap view (`lit adhd recap [conversation]`). The collector prints that note as the first line of the recap view; put its output right after the ignition line, unchanged, with nothing before the note.');
  if (hit.reviewMode) lines.push(`The user forced the ${hit.reviewMode} review mode.${hit.readOnly ? ' Read only: review the plan and change no project file (the review report goes under .litgravity/evidence/<slug>/review/); the verdict is PASS, ITERATE or NEEDS-CONTEXT.' : ''}`);
  if (kind === 'confirm') {
    lines.push('The prompt has no task text after the keyword and nothing is active or resumable. After reading the skill, ask the user in one line what to run (a task for lit-loop, or a route such as plan or review) and wait for the answer before any other tool.');
  }
  return lines.join('\n');
}
