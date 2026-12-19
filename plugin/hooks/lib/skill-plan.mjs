// The skill plan of a `lit <task>` prompt. The router picks the lead: lit-loop, the base loop, for any task without a
// route word, or the route a word names (`lit plan`, `lit review`, …). This module adds the companions: every intent
// the task matched, in the router's priority order, without duplicates, plus lit-crucible when the ask is a large or
// risky design. A deliverable the user refuses ("no slide deck", "슬라이드 말고") or only asks about ("만들 수 있어?")
// is left out. Only more than PLAN_MAX_COMPANIONS companions, or a block over PLAN_MAX_BYTES, is cut, and each cut is
// named. agy has no skill-loading tool, so the model reads each planned SKILL.md with read_file when its part of the
// work starts, or writes `SKIP <id>: <reason>`. `lit +viz +ui <task>` names the plan outright.
//
// A moved skill (MOVED_SKILLS) is offered only when its standalone copy is installed for agy, in
// ~/.gemini/config/skills/<id>/ or the workspace's .agents/skills/<id>/; otherwise the plan names it once with the
// install command. A read-only primary (lit-adhd, review-work, litresearch, the brainstorms) never gains a companion
// that writes.
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PLUGIN_ROOT } from './common.mjs';
import { SHELL_TOOLS, isWriteCall } from './policy.mjs';
import { MOVED_SKILLS, SKILL_IDS, SKILL_ROUTES, companionIntents, extensionCommand } from './routes.mjs';
import { SKILL_CORES, coredIds, coresFor } from './skill-cores.mjs';

export const PLAN_MAX_COMPANIONS = 8;
export const PLAN_MAX_BYTES = 3000;

// `lit +<alias>` names: short words a user can type without looking anything up. Any skill id works too.
export const PLAN_ALIASES = Object.freeze({
  viz: 'lit-scientific-visualization',
  plot: 'lit-scientific-visualization',
  figure: 'lit-scientific-visualization',
  ui: 'frontend-ui-ux',
  design: 'frontend-ui-ux',
  qa: 'visual-qa',
  crucible: 'lit-crucible',
  plan: 'lit-plan',
  research: 'litresearch',
  review: 'review-work',
  debug: 'debugging',
  deck: 'lit-pptx',
  slides: 'lit-pptx',
  pptx: 'lit-pptx',
  doc: 'lit-docx',
  docx: 'lit-docx',
  xlsx: 'lit-xlsx',
  excel: 'lit-xlsx',
  diagram: 'lit-diagram-drawer',
  schematic: 'lit-schematic',
  motion: 'lit-typographic-motion',
  video: 'lit-typographic-motion',
  readme: 'readme-studio',
  ast: 'structural-search',
  refactor: 'refactor',
  brainstorm: 'lit-brainstorm',
  ultra: 'ultra-brainstorm',
  humanize: 'lit-humanizer',
  commit: 'lit-commit',
});

// Routes that only read. A plan led by one of these keeps only companions from this set.
export const READ_ONLY_SKILLS = Object.freeze(new Set(['lit-adhd', 'review-work', 'litresearch', 'lit-brainstorm', 'ultra-brainstorm', 'lit-crucible', 'lit-comprehend']));
const READ_ONLY_PRIMARIES = new Set(['lit-adhd', 'review-work', 'litresearch', 'lit-brainstorm', 'ultra-brainstorm']);

// The skills the catalog may offer, each with its route-table purpose. Moved ones appear only when installed.
const CATALOG_IDS = ['lit-plan', 'lit-crucible', 'lit-brainstorm', 'ultra-brainstorm', 'litresearch', 'review-work', 'debugging', 'refactor',
  'structural-search', 'lit-humanizer', 'lit-commit', 'browser-drive', ...Object.keys(MOVED_SKILLS)];
const WHEN = new Map(SKILL_ROUTES.map((r) => [r.id, r.when.replace(/ \(moved\)$/u, '')]));

// Large or risky design asks: lit-crucible joins as the first companion. A request to explain or describe stays out.
const RISKY_DESIGN = /\b(?:redesign(?:ing)?|re-?architect(?:ure|ing)?|architecture|migrat(?:e|ion|ing)|overhaul(?:ing)?)\b|재설계|설계|아키텍처|마이그레이션|전면\s?개편/iu;
const EXPLAIN = /\b(?:explain|describe|summari[sz]e|what\s+is)\b|설명|요약/iu;
const DELIVERABLES = new Set(['lit-pptx', 'lit-docx', 'lit-xlsx', 'frontend-ui-ux', 'lit-scientific-visualization', 'lit-diagram-drawer', 'lit-schematic', 'lit-typographic-motion', 'readme-studio']);

export const wantsCrucible = (task, ids) => {
  if (EXPLAIN.test(task)) return false;
  return RISKY_DESIGN.test(task) || ids.filter((id) => DELIVERABLES.has(id)).length >= 3;
};

/** Text that only quotes something (a fence, inline code, a quoted span) routes nothing. */
export const inertStripped = (text) => String(text ?? '')
  .replace(/```[\s\S]*?(?:```|$)/gu, ' ')
  .replace(/`[^`\n]*`/gu, ' ')
  .replace(/"[^"\n]*"|“[^”\n]*”|'[^'\n]{3,}'|「[^」\n]*」/gu, ' ');

// A clause that refuses a deliverable or only asks whether one can be made plans nothing. English refusals lead their
// clause ("but no slide deck", "without slides") or follow "instead of"; a Korean refusal ends the words it refuses
// ("슬라이드 말고"). A capability question needs its question mark.
const CLAUSE = /[^.;!?\n,]+[.;!?]*/gu;
const CLAUSE_JOINT = /\s+(?:but|then)\s+|그리고|하지만|그런데/iu;
// The negation counts only when a deliverable follows it (after an optional verb, article and one modifier), the way
// a Korean refusal names what it refuses: "no slide deck", "don't make slides", but not "don't forget to add a chart".
const EN_DELIVERABLE = '(?:slides?|decks?|presentations?|pptx?|powerpoints?|keynotes?|docx|xlsx|spreadsheets?|workbooks?|documents?|docs?|reports?|memos?|charts?|graphs?|plots?|figures?|diagrams?|schematics?|flowcharts?|visuali[sz]ations?|videos?|films?|animations?|clips?|readmes?|covers?|ui|pages?|websites?|sites?|dashboards?|mockups?|screens?|images?|pictures?|illustrations?)';
const EN_REFUSAL = new RegExp(`^\\s*(?:no|not|without|never|skip|don'?t|do not)\\s+(?:(?:make|draw|build|create|write|add|use|include|want|need|do|produce|render|generate|bother with)\\s+)?(?:(?:a|an|the|any|another|more|my|our)\\s+)?(?:[\\w-]+\\s+)?${EN_DELIVERABLE}\\b`, 'iu');
const EN_REFUSED_AFTER = /\b(?:instead of|rather than)\b/iu;
const KO_REFUSED_BEFORE = /말고|빼고|없이|대신/u;
const KO_REFUSAL = /(?:하지|만들지|그리지|쓰지)\s?마|필요\s?없/u;
const ASKED_ABOUT = /\b(?:is it possible to|are you able to|can you even|do you support)\b|수\s?있(?:어|나|니|을까|나요|어요|습니까)|가능(?:해|한가|할까|해요|한지)/iu;

/** The task with every refused or asked-about clause removed. */
export const wantedText = (task) => {
  const kept = [];
  for (const clause of String(task ?? '').match(CLAUSE) ?? []) {
    if (clause.includes('?') && ASKED_ABOUT.test(clause)) continue;
    for (const part of clause.split(CLAUSE_JOINT)) {
      if (EN_REFUSAL.test(part) || KO_REFUSAL.test(part)) continue;
      const en = EN_REFUSED_AFTER.exec(part);
      const ko = KO_REFUSED_BEFORE.exec(part);
      kept.push(en ? part.slice(0, en.index) : ko ? part.slice(ko.index + ko[0].length) : part);
    }
  }
  return kept.join(' . ');
};

/** Where agy would load an installed standalone copy of a moved skill from, or null. */
export const installedCopy = (id, { env = process.env, workspace = null } = {}) => {
  const home = env.HOME || homedir();
  const candidates = [
    ...(workspace ? [join(workspace, '.agents', 'skills', id, 'SKILL.md')] : []),
    join(home, '.gemini', 'config', 'skills', id, 'SKILL.md'),
  ];
  return candidates.find((path) => existsSync(path)) ?? null;
};

/** `+viz +ui` → skill ids in the user's order, plus the names nothing knows. */
export const resolveForced = (names) => {
  const skills = [];
  const unknown = [];
  for (const name of names ?? []) {
    const id = PLAN_ALIASES[name] ?? (SKILL_IDS.has(name) ? name : null);
    if (!id) unknown.push(name);
    else if (!skills.includes(id)) skills.push(id);
  }
  return { skills, unknown };
};

/**
 * The ordered plan for a routed hit, or null when the plan is the primary alone (an ordinary prompt's activation
 * stays exactly as it was). `hit.task` is the task text, `hit.forced` the `+name` words. `maxBytes` is the block
 * limit; companions are cut from the end, each named, until the block fits.
 */
export const buildSkillPlan = (hit, { env = process.env, workspace = null, maxBytes = PLAN_MAX_BYTES } = {}) => {
  const primary = hit?.route;
  if (typeof primary !== 'string' || !primary) return null;
  const forced = Array.isArray(hit.forced) ? resolveForced(hit.forced) : null;
  const task = wantedText(inertStripped(hit.task ?? ''));
  const readOnly = READ_ONLY_PRIMARIES.has(primary);
  const dropped = [];
  let picked;
  if (forced) {
    picked = forced.skills.filter((id) => id !== primary);
  } else {
    picked = companionIntents(task).filter((id) => id !== primary);
    if (!readOnly && primary !== 'lit-crucible' && wantsCrucible(`${hit.keyword ?? ''} ${task}`, [primary, ...picked])) picked.unshift('lit-crucible');
  }
  picked = [...new Set(picked)].filter((id) => {
    if (readOnly && !READ_ONLY_SKILLS.has(id)) {
      dropped.push({ id, why: `${primary} is read-only` });
      return false;
    }
    return true;
  });
  for (const id of picked.slice(PLAN_MAX_COMPANIONS)) dropped.push({ id, why: `over the limit of ${PLAN_MAX_COMPANIONS} companions` });
  picked = picked.slice(0, PLAN_MAX_COMPANIONS);
  if (picked.length === 0 && !forced) return null;
  const entries = [primary, ...picked].map((id) => {
    const moved = Boolean(MOVED_SKILLS[id]);
    const copy = moved ? installedCopy(id, { env, workspace }) : null;
    return { id, moved, family: MOVED_SKILLS[id] ?? null, path: moved ? copy : join(PLUGIN_ROOT, 'skills', id, 'SKILL.md'), installed: moved ? Boolean(copy) : true };
  });
  const plan = { entries, dropped, forced: Boolean(forced), unknown: forced?.unknown ?? [], readOnly };
  // The block must fit: the catalog goes first, then companions from the end. The lead is never cut. The cores have
  // their own limit (CORES_MAX_BYTES) and are left out of this measure, so a core never pushes a companion out.
  const fits = () => Buffer.byteLength(skillPlanContext(plan, { env, workspace, cores: false })) <= maxBytes;
  if (!fits()) plan.noCatalog = true;
  while (!fits() && plan.entries.length > 1) {
    const cut = plan.entries.pop();
    plan.dropped.push({ id: cut.id, why: `the plan block would pass ${maxBytes} bytes` });
  }
  return plan;
};

const label = (entry, index) => {
  const lead = index === 0 ? ' (primary)' : '';
  if (!entry.moved) return `${entry.id}${lead}`;
  if (entry.installed) return `${entry.id}${lead} (${entry.family} extension)`;
  return `${entry.id}${lead} (not installed: ask the user y/N once; on a yes run ${extensionCommand(entry.id)} yourself)`;
};

/** `Skill plan: 1 lit-loop (primary) → 2 lit-scientific-visualization (figures extension) → 3 …` */
export const skillPlanLine = (plan) => `Skill plan: ${plan.entries.map((entry, index) => `${index + 1} ${label(entry, index)}`).join(' → ')}`;

const catalogLines = (plan, env, workspace) => {
  const inPlan = new Set(plan.entries.map(({ id }) => id));
  return CATALOG_IDS
    .filter((id) => !inPlan.has(id))
    .filter((id) => !plan.readOnly || READ_ONLY_SKILLS.has(id))
    .filter((id) => !MOVED_SKILLS[id] || installedCopy(id, { env, workspace }))
    .map((id) => `${id} — ${WHEN.get(id)}`);
};

/** The companions whose working core rides in the plan block (skill-cores.mjs); a moved skill has none. */
export const coredCompanions = (plan) => coredIds((plan?.entries ?? []).slice(1).filter((entry) => !entry.moved).map(({ id }) => id));

// `Skills: <id> use` means following the core the plan block carried, so it settles only a skill that has one here.
// review-work's lanes need the skill itself and a moved skill has no core: both still need a read or a SKIP line.
export const settlesByUse = (id) => id !== 'review-work' && !MOVED_SKILLS[id] && Object.hasOwn(SKILL_CORES, id);

// One decision line per turn, before the first file change. PostToolUse notes a change made while one is open, and
// the next PreInvocation reminds the model once; the Stop check counts the line as settled.
const decisionText = (ids) => `Before the first file change, write one line \`Skills: ${ids.map((id) => `${id} use`).join(' | ')}\` (or \`<id> skip: <reason>\` for one that does not fit). \`use\` means following its core below. Reading and checks may come first.`;

/** The model-facing block: fixed text around the plan. Nothing from the prompt is echoed. */
export const skillPlanContext = (plan, { env = process.env, workspace = null, cores = true } = {}) => {
  const lines = [skillPlanLine(plan)];
  if (plan.forced) {
    lines.push('The user named this plan with `lit +…`: keep it exactly, add nothing and drop nothing.');
    if (plan.unknown.length) lines.push(`Ignored unknown plan names: ${plan.unknown.map((name) => `+${name}`).join(' ')}.`);
  } else {
    lines.push(`${plan.entries[0].id === 'lit-loop' ? 'lit-loop is the base loop and leads; every skill after it joins this request.' : `${plan.entries[0].id} leads; every skill after it joins this request.`}${plan.noCatalog ? '' : ' Add at most one skill from the catalog below when the work clearly needs it.'}`);
  }
  for (const { id, why } of plan.dropped) lines.push(`Left out: ${id} (${why}).`);
  lines.push('State the final plan on the line right after the ignition line, in the same `Skill plan: 1 … → 2 …` form. Settle each planned skill once: follow its core below when the `Skills:` line names it (that line settles it), else read its SKILL.md with read_file when its part of the work starts, or write `SKIP <id>: <reason>` in your reply when this request does not need it. A skill marked not installed is not read: give its install command once and carry on without it.');
  const paths = plan.entries.slice(1).filter((entry) => entry.installed).map((entry) => `${entry.id}: ${entry.path}`);
  if (paths.length) lines.push(`Companion files: ${paths.join('; ')}.`);
  const catalog = plan.forced || plan.noCatalog ? [] : catalogLines(plan, env, workspace);
  if (catalog.length) lines.push(`Catalog (installed here): ${catalog.join('; ')}.`);
  const cored = cores ? coredCompanions(plan) : [];
  const blocks = coresFor(cored);
  const usable = cored.slice(0, blocks.length).filter(settlesByUse);
  if (blocks.length) lines.push(...(usable.length ? [decisionText(usable)] : []), ...blocks);
  return lines.join('\n');
};

/** The plan's skill ids, for the ledger line. */
export const skillPlanIds = (plan) => (plan ? plan.entries.map(({ id }) => id) : []);

// ---- load-or-SKIP: what the Stop hook checks before a planned turn ends ----------------------------------------
// The lead is read through its own activation; every companion after it must be read with read_file or skipped with
// a `SKIP <id>: <reason>` line. A moved id is loaded only from its extension copy (the paths installedCopy checks);
// a read of its plugin stub never counts.
const PLUGIN_ROOTS = [...new Set([PLUGIN_ROOT, (() => { try { return realpathSync(PLUGIN_ROOT); } catch { return PLUGIN_ROOT; } })()])];

/** The ids a plan requires to be read or skipped: every companion after the lead that is installed, so can be read. */
export const requiredIds = (plan) => (plan ? plan.entries.slice(1).filter((entry) => entry.installed).map(({ id }) => id) : []);

/** The planned id that a read of this absolute path loads, or null. */
export const plannedRead = (path, ids, { env = process.env, workspace = null } = {}) => {
  const home = env.HOME || homedir();
  return ids.find((id) => (MOVED_SKILLS[id]
    ? [...(workspace ? [join(workspace, '.agents', 'skills', id, 'SKILL.md')] : []), join(home, '.gemini', 'config', 'skills', id, 'SKILL.md')]
    : PLUGIN_ROOTS.map((root) => join(root, 'skills', id, 'SKILL.md'))).includes(path)) ?? null;
};

const SKIP_LINE = /^[\s>*-]*`?SKIP\s+([a-z0-9][a-z0-9-]*)`?\s*:\s*\S/gmu;

/** The ids a reply skipped with `SKIP <id>: <reason>`, from the model steps after the newest prompt. */
export const skippedIds = (lines) => {
  if (!Array.isArray(lines)) return [];
  const from = lines.findLastIndex((l) => l?.type === 'USER_INPUT');
  return [...new Set(lines.slice(from + 1).filter((l) => l?.type === 'PLANNER_RESPONSE' && typeof l.content === 'string')
    .flatMap((l) => [...l.content.matchAll(SKIP_LINE)].map((m) => m[1])))];
};

// The decision line: `Skills: debugging use | refactor skip: <reason>`, markdown and a `litgravity:` prefix allowed.
const DECISION_LINE = /^[\s>*-]*[`*_]{0,3}Skills:[`*_]{0,3}[ \t]*(.+)$/gmu;
const DECISION_ENTRY = /^[`*_]{0,3}(?:litgravity:)?([a-z0-9][a-z0-9-]*)[`*_]{0,3}[ \t]+(use|skip)\b/u;

/** The ids the replies after the newest prompt decided with a `Skills:` line, and which of them were skips. */
export const planDecisions = (lines) => {
  const decided = new Set();
  const skipped = new Set();
  if (!Array.isArray(lines)) return { decided: [], skipped: [] };
  const from = lines.findLastIndex((l) => l?.type === 'USER_INPUT');
  for (const step of lines.slice(from + 1)) {
    if (step?.type !== 'PLANNER_RESPONSE' || typeof step.content !== 'string') continue;
    for (const line of step.content.matchAll(DECISION_LINE)) {
      for (const entry of line[1].split(/[|;]/u)) {
        const found = DECISION_ENTRY.exec(entry.trim());
        if (!found) continue;
        decided.add(found[1]);
        if (found[2] === 'skip') skipped.add(found[1]);
      }
    }
  }
  return { decided: [...decided], skipped: [...skipped] };
};

/** The planned ids still open after the transcript's reads, SKIP lines and `Skills:` decisions. */
export const openIds = (plan, lines) => {
  const { decided } = planDecisions(lines);
  const settled = new Set([...(plan?.read ?? []), ...(plan?.skipped ?? []), ...skippedIds(lines), ...decided.filter(settlesByUse)]);
  return (plan?.ids ?? []).filter((id) => !settled.has(id));
};

// A shell line that changes files: in-place edits, moves, copies, removals, patches and any redirect into a file. A
// redirect into /dev/null or onto another stream is not a change.
const EDITING_SHELL = /(?:^|[\s;&|(])(?:sed\s+(?:-[A-Za-z]*\s+)*-i|perl\s+-[a-z]*i|tee\b|mv\b|cp\b|rm\b|patch\b|truncate\b|git\s+(?:apply|checkout\s+--|restore)\b)|>{1,2}\s*[^\s&>]/u;

/** Whether a tool call may change files: a write tool by name or arguments, or an editing shell line. */
export const editsFiles = (tool, args) => {
  if (typeof tool !== 'string' || !tool) return false;
  if (SHELL_TOOLS.has(tool)) {
    const line = typeof args?.CommandLine === 'string' ? args.CommandLine : '';
    // Quoted text is data: `grep "=>"` or `--format="%h -> %s"` writes nothing.
    const unquoted = line.replace(/'[^']*'|"(?:\\.|[^"\\])*"/gu, "''");
    return EDITING_SHELL.test(unquoted.replace(/[12]?>{1,2}\s*\/dev\/null|[12]?>&[12]/gu, ' '));
  }
  return isWriteCall(tool, args ?? {});
};
