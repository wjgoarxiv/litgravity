import { agentNames } from './bundle.mjs';
import { SKILL_ROUTES, KEYWORD_ROUTES, MOVED_SKILLS, ROUTE_ALIASES, EXTENSIONS_CLI, extensionLines } from '../plugin/hooks/lib/routes.mjs';
import { STATUS_WORDS } from '../plugin/hooks/lib/now-question.mjs';

// The route listing a user can read without starting agy: every skill with the words that reach it, what it is for and,
// for a skill that moved to wjgoarxiv-skills, the plugin that holds it now. It reads the same tables the router and the
// session context read.

export function routeRows() {
  const words = new Map([['lit-adhd', [...STATUS_WORDS]]]);
  for (const [word, id] of Object.entries(KEYWORD_ROUTES)) words.set(id, [...(words.get(id) ?? []), word]);
  return SKILL_ROUTES.map((r) => ({ id: r.id, words: words.get(r.id) ?? [], when: r.when, moved: MOVED_SKILLS[r.id] ?? null }));
}

export function list({ flags = {}, print = console.log }) {
  const rows = routeRows();
  const agents = agentNames();
  if (flags.json) {
    print(JSON.stringify({ product: 'litgravity', skills: rows, routes: ROUTE_ALIASES, agents }, null, 2));
    return 0;
  }
  print('LitGravity routes: type `lit <word> <task>` in agy, or `/litgravity:<skill-id>`; a bare `lit` runs lit-loop.');
  for (const r of rows) {
    const how = [`lit ${r.id}`, ...r.words.map((w) => `lit ${w}`)].join(' · ');
    print(`${r.id}${r.moved ? ` [moved: wjgoarxiv-skills ${r.moved}]` : ''}`);
    print(`  ${r.when}`);
    print(`  ${how}`);
  }
  for (const a of ROUTE_ALIASES) {
    print(`${a.id} → ${a.route}, ${a.mode} mode, read only`);
    print(`  ${a.forms.join(' · ')}`);
  }
  if (rows.some((r) => r.moved)) {
    print(`A moved skill installs with \`${EXTENSIONS_CLI} install <id>\` (it shows its plan and asks y/N in a terminal; --yes does it without asking), and \`${EXTENSIONS_CLI} list\` shows what is installed. If you would rather do it by hand, the same steps are these four lines, pasted in order with its id:`);
    for (const line of extensionLines('<id>')) print(`  ${line}`);
  }
  print(`Agents: ${agents.join(', ')}`);
  return 0;
}
