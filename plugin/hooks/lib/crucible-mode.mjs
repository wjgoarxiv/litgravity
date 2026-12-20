// What a `lit crucible` turn does, decided from the plan files and the run state on disk:
//   packet     nothing to judge, or the prompt carries its own brief: the planning packet, unchanged
//   premortem  a plan whose rows are all open: imagine it failed and say why, before work starts
//   mid-run    this conversation's start-work run, or a plan with a ticked row: continue, fix or stop
//   ask        more than one plan is open and the prompt names none
// Which plan wins, first to last: a path typed in the prompt, this conversation's run, the plan whose approval question
// is waiting, the lone open plan (the list start-work uses, so a bare checklist is a plan too).
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { PLUGIN_ROOT } from './common.mjs';
import { planRows, runPlanPath } from './continuation.mjs';

const MAX_PLAN_BYTES = 1024 * 1024;
// A plan path as people write it: bare, in backticks, brackets, bold or parentheses, after `@`, absolute, `./` or `../`,
// and followed straight by a Korean particle. The path itself is resolved and checked against the project afterwards.
const NAMED_PLAN = /(?<![A-Za-z0-9_.\/-])(\/?(?:[A-Za-z0-9._-]+\/)*plans\/[A-Za-z0-9_-][A-Za-z0-9._-]*?\.md)(?![A-Za-z0-9_-]|\.[A-Za-z0-9])/u;
// A prompt that only points at the plan or the run, or asks about it, is made of these words; any other word is a brief
// of its own. Korean words carry their usual particle or ending.
const POINTING = new RegExp(`^(?:${[
  'premortem|pre-mortem|mid-run|midrun|check|check-in|checkin|plan|plans|run|work|the|this|that|it|its|it\'s|my|our|current|approved|active|running|please|now|again|so|far|before|we|i|start|starting|on|for',
  'a|an|any|is|are|was|how|what|does|do|going|go|good|ok|okay|fine|ready|sound|safe|still|right|review|look|looks|judge|inspect|verify',
  'risk|risks|problem|problems|issue|issues|hole|holes|weakness|weaknesses|with|in|to|of|about|and|or|me|can|could|you|continue|track|status|progress|there|wrong|will|might|fail',
  '(?:이|이번|지금|현재|내|우리|중간|사전|프리모템|이대로|계획|플랜|작업|진행|상황|상태|실행|위험|리스크|문제점?|허점)(?:을|를|은|는|이|가|에|의|도|중|서)?',
  '(?:점검|확인|검토|리뷰|시작|계속|진행|작업|실행)(?:을|를|은|는|이|가|도|만|중)?',
  '(?:점검|확인|검토|리뷰|시작|계속|진행|작업|실행)?(?:해|해도|해줘|해주세요|해봐|할까|하자|하면|부탁해|줘|주세요)요?',
  '(?:괜찮(?:아|은지|은가|을까|나)|(?:문제|위험)?(?:있|없)(?:어|는지|나|을까)|맞(?:아|는지|나|을까)|어때|어떤지|어떤가|어떻게|잘|좀|돼|되고|될까|되나|(?:봐|알려|찾아)(?:줘|주세요)?|한번만?|다시)요?',
].join('|')})$`, 'u');
const MAX_POINTING = 80;
const MAX_SCAN = 8000;

/** True when the task text (what follows the route words) names no brief of its own: empty, or short and only pointing words. */
export const pointsAtPlan = (task) => {
  const text = String(task ?? '');
  return text.length <= MAX_POINTING && text.split(/[\s.,!?:;…]+/u).filter(Boolean).every((word) => POINTING.test(word.toLowerCase()));
};

const readPlan = (workspace, plan) => {
  if (!runPlanPath(plan)) return null;
  try {
    const file = join(workspace, plan);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > MAX_PLAN_BYTES) return null;
    const rows = planRows(readFileSync(file, 'utf8'));
    const ticked = rows.filter((row) => row.done).length;
    return { plan, ticked, open: rows.length - ticked, mtimeMs: stat.mtimeMs };
  } catch {
    return null;
  }
};

// The project-relative `plans/<name>.md` a typed path names, or null when it is not a file inside the project. From a
// subfolder `../plans/a.md` is tried against the project folder too, since the hook does not know the working folder.
const locate = (workspace, typed) => {
  let root;
  try { root = realpathSync(workspace); } catch { return null; }
  const asked = isAbsolute(typed) ? [typed] : [resolve(root, typed), resolve(root, typed.replace(/^(?:\.\.?\/)+/, ''))];
  for (const candidate of asked) {
    try {
      const inside = relative(root, realpathSync(candidate));
      if (inside && !inside.startsWith('..') && !isAbsolute(inside) && runPlanPath(inside)) return inside;
    } catch { /* not there */ }
  }
  return null;
};

const judged = (found, running = false) => ({ mode: running || found.ticked > 0 ? 'mid-run' : 'premortem', running, ...found });

/**
 * `runPlan` is this conversation's open run's plan, `askedPlan` the plan lit-plan's approval question waits on, and
 * `open` the plans with an open row (continuation.mjs `openPlans`). Every plan is a `plans/<name>.md` under `workspace`.
 */
export function crucibleMode({ task: typed, workspace, runPlan = null, askedPlan = null, open = [] }) {
  // Only the start of the prompt is searched: a pasted blob names no plan, and the scan must stay linear.
  const task = String(typed ?? '').slice(0, MAX_SCAN);
  const hit = NAMED_PLAN.exec(task);
  if (hit) {
    const found = readPlan(workspace, locate(workspace, hit[1]));
    if (found && found.ticked + found.open > 0) return judged(found, found.plan === runPlan);
    // The path alone (with its marks and a Korean particle behind it) and pointing words: that plan is missing. A brief
    // of its own that names a file not written yet, or a file of prose beside other words, is the packet.
    const before = task.slice(0, hit.index);
    const after = task.slice(hit.index + hit[0].length).replace(/^[`*\]>)"']*(?:에서|으로|를|을|은|는|이|가|에|의|로|도|만|와|과)?/u, '');
    return pointsAtPlan(`${before} ${after}`.replace(/[`*[\]()<>"'@]/gu, ' ')) ? { mode: 'missing', named: hit[1].slice(0, 120) } : { mode: 'packet' };
  }
  if (!pointsAtPlan(task)) return { mode: 'packet' };
  const running = runPlan ? readPlan(workspace, runPlan) : null;
  if (running && running.ticked + running.open > 0) return judged(running, true);
  const waiting = askedPlan ? readPlan(workspace, askedPlan) : null;
  if (waiting && waiting.open > 0) return judged(waiting);
  const plans = open.map((plan) => readPlan(workspace, plan)).filter((found) => found && found.ticked + found.open > 0);
  if (plans.length === 0) return { mode: 'packet' };
  return plans.length === 1 ? judged(plans[0]) : { mode: 'ask', plans: plans.slice(0, 3).map((found) => found.plan), more: plans.length - Math.min(3, plans.length) };
}

const LABEL = { premortem: 'plan premortem', 'mid-run': 'mid-run check' };
const span = (text) => `\`${text}\``;

/** The note PreInvocation injects for a judging turn; `judgement` is what `crucibleMode` answered (never `packet`). */
export function crucibleNote(judgement) {
  if (judgement.mode === 'missing') {
    return `LitGravity crucible: Crucible mode: not found. ${judgement.named} is not a plan in this project (a readable plans/<name>.md with task rows, inside the project folder). Tell the user so in one line and ask for the right path; judge no other plan, write no plan and start no work until the user answers.`;
  }
  if (judgement.mode === 'ask') {
    const list = `${judgement.plans.map(span).join(', ')}${judgement.more ? `, and ${judgement.more} more` : ''}`;
    return `LitGravity crucible: Crucible mode: undecided. Several plans are open (${list}). Ask the user which one to judge, in one question, as \`lit crucible plans/<slug>.md\`, and stop; judge nothing, write nothing and start no work until the user answers.`;
  }
  const label = LABEL[judgement.mode];
  const rows = `${judgement.plan} has ${judgement.ticked} ticked and ${judgement.open} open rows${judgement.running ? '; a start-work run of it is going in this conversation' : ''}`;
  const skill = join(PLUGIN_ROOT, 'skills', 'lit-crucible', 'SKILL.md');
  const reference = join(PLUGIN_ROOT, 'skills', 'lit-crucible', 'references', 'premortem.md');
  return [
    `LitGravity crucible: this prompt asks lit-crucible to judge a plan that already exists, so this turn is a ${label}, not the pre-planning packet.`,
    `Crucible mode: ${label}, ${rows}.`,
    `Before any other tool, read ${skill} and then ${reference} with your file-reading tool (read_file; older builds call it view_file), and follow the reference only: the packet phases and the findings file do not apply.`,
    `Begin your reply with the line \`🔥 LIT IGNITED · lit-crucible · ${label} · ${judgement.plan}\` exactly once.`,
    'Until your verdict is given this turn judges and writes no new plan: start no run, goal or plan of your own, and change only the plan lines the reference names for FIX and STOP. After the verdict, CONTINUE or an allowed FIX in this conversation\'s active run is followed by the work in the same turn.',
  ].join('\n');
}
