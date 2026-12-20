#!/usr/bin/env node
// Turns a written plan's `## Done when` block into the one goal question lit-plan asks at approval.
//   node goal-propose.mjs plans/<slug>.md [--json]
// With `goal: native` it prints `Approve plan, start work and set goal: /goal <cond>? (yes / edit / no)` and writes
// .litgravity/goal/consent.json. Without it the same goal is on offer: `Approve plan and start work? (yes / yes goal / no)`
// and, on the next line, `Goal on offer with yes goal: /goal <cond>`.
// A check that cannot be a goal prints `No goal for this plan: <reason>.` plus `Approve plan and start work? (yes / no)`
// and writes a goal-less consent record; an unreadable plan prints `Goal skipped: <reason>.` and writes nothing. Exit 0 either way; 64 on a usage error. A plan with no open row gets
// the goal-less question with the reason `<plan> has no open row`. Nothing from the project runs until the user answers.
//
//   node goal-propose.mjs --loop --check "<command>" <objective...> [--json]
// The question of a run with no plan (lit-loop, litwork, lit-hijack), asked once its failing check exists:
// `Set goal for this lit-loop: /goal <cond>? (yes / no)`. It dry-runs the check and prints `Goal skipped: <reason>.`,
// recording nothing, when the check passes already, cannot run, is not an allowlisted test command or a goal is active.
import { proposeGoal, proposeLoopGoal } from '../../../hooks/lib/goal.mjs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const rest = args.filter((a) => a !== '--json');
// The answer guide goes under the question, after a blank line, for the model to render in the user's language.
const out = (result) => process.stdout.write(json ? `${JSON.stringify(result)}\n` : `${result.line}\n${result.guide ? `\n${result.guide}\n` : ''}`);
if (rest[0] === '--loop') {
  if (rest[1] !== '--check' || !rest[2] || rest[2].startsWith('-') || rest.length < 4) {
    process.stderr.write('usage: node goal-propose.mjs --loop --check "<command>" <objective...> [--json]\n');
    process.exit(64);
  }
  out(proposeLoopGoal({ workspace: process.cwd(), check: rest[2], objective: rest.slice(3).join(' ') }));
  process.exit(0);
}
if (rest.length !== 1 || rest[0].startsWith('-')) {
  process.stderr.write('usage: node goal-propose.mjs plans/<slug>.md [--json]\n');
  process.exit(64);
}
out(proposeGoal({ workspace: process.cwd(), plan: rest[0] }));
