// `litgravity why "<prompt>"`: which route the prompt hook would take for a prompt and why. It runs the hooks' own router
// (routes.mjs), the no-lit suggestion rules (suggest.mjs) and the skill-plan builder (skill-plan.mjs) as pure functions:
// no model call, no state write, and at most 80 characters of the prompt are shown.

import { detectRoute } from '../plugin/hooks/lib/routes.mjs';
import { asksStatus, statusRoute } from '../plugin/hooks/lib/now-question.mjs';
import { firedRules } from '../plugin/hooks/lib/suggest.mjs';
import { buildSkillPlan, skillPlanIds } from '../plugin/hooks/lib/skill-plan.mjs';

export const WHY_USAGE = 'Usage: litgravity why "<prompt>"  (shows the route the prompt hook would take; writes nothing)';
const SHOWN = 80;

// The rule of routes.mjs that picked the hit, in words.
function ruleOf(hit) {
  if (hit.approve) return `\`lit ${hit.approve}\` answers an approval`;
  if (hit.trailing) return '`lit` at the end of the prompt runs the base loop on the text before it';
  if (hit.direct) return `the skill name \`${hit.route}\` typed first`;
  if (hit.restart) return '`lit` with a restart word starts the route over';
  if (hit.resume) return '`lit` with a continue word resumes the route';
  if (hit.keyword) return `route word \`${hit.keyword}\` after \`lit\``;
  if (hit.bare) return 'bare `lit` resumes or starts the base loop';
  return '`lit` with no route word starts the base loop';
}

const statusRule = (typed) => {
  if (typed?.detail) return 'a status word (`lit now`) with a detail word shows the full board';
  if (typed && (typed.here || typed.since || typed.max)) return 'a status word (`lit now`) with a card option shows the card';
  return `${typed ? 'a status word (`lit now`)' : 'the whole prompt is a status question; it'} shows where this conversation stands, or the card in a new one`;
};

/** The lines `why` prints for one prompt, or null for an empty prompt. */
export function whyLines(prompt, { env = process.env } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) return null;
  const shown = prompt.replace(/[\u0000-\u001f\u007f-\u009f]/gu, ' ').slice(0, SHOWN);
  if (asksStatus(prompt)) {
    return [
      `Prompt: ${shown}`,
      'Route: lit-adhd',
      `Rule: ${statusRule(statusRoute(prompt))}`,
      'Runner-up: none',
    ];
  }
  const hit = detectRoute(prompt);
  const fired = firedRules(prompt);
  if (!hit) {
    return [
      `Prompt: ${shown}`,
      'Route: none (no `lit`; the prompt hook only offers suggestions)',
      `Rule: ${fired.length ? 'a suggestion rule fired; the model decides, and "none" is always offered' : 'no rule fired; nothing is offered'}`,
      `Runner-up: ${fired.length ? `suggestion ${fired[0]}` : 'none'}`,
    ];
  }
  // The runner-up: a suggestion rule the same words fire, which the route took precedence over.
  const other = fired.find((id) => id !== hit.route) ?? null;
  let plan = [];
  try { plan = skillPlanIds(buildSkillPlan(hit, { env })); } catch { plan = [hit.route]; }
  return [
    `Prompt: ${shown}`,
    `Route: ${hit.route}`,
    `Rule: ${ruleOf(hit)}`,
    `Runner-up: ${other && other !== hit.route ? other : 'none'}`,
    `Skill plan: ${(plan.length ? plan : [hit.route]).join(', ')} (before checking what is installed)`,
  ];
}

export function why({ args, env, print }) {
  const lines = whyLines(args.join(' '), { env });
  if (!lines) {
    print(WHY_USAGE);
    return 2;
  }
  for (const line of lines) print(line);
  return 0;
}
