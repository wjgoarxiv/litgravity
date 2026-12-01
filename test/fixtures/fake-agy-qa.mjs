#!/usr/bin/env node
// Stands in for agy in the `scripts/qa-host.mjs --live` tests: no model, no account. A slash prompt is a free probe; any other
// prompt writes what the installed hooks would (a ledger line for the route and a read of the skill file, a handoff note) in the
// current folder, then prints a reply. FAKE_QA_MODE=fail ends the turn the way a denied permission does (exit 1);
// FAKE_QA_TOKEN is echoed into the reply, the stderr and the handoff note so the tests can see it masked on disk.
//
// The confined route: `/hooks` in a folder that holds the private plugin copy (.agents/plugins/litgravity/hooks.json) lists that
// copy's hook commands, as agy's listing is expected to; FAKE_QA_MODE=shadow adds a hook line that runs without the route (the
// user-scope copy is live too), FAKE_QA_MODE=nocopy lists nothing of the copy, FAKE_QA_MODE=notrace runs the turn but writes no
// trace line (the hooks ran outside the route). Otherwise a turn appends a trace line to the file the first hook command names.
// FAKE_QA_MODE=billing writes the route line first (the hook runs before the model) and then prints a billing error as the
// whole reply with exit 0; FAKE_QA_CALLS names a file that gets one line per call.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const prompt = args[args.indexOf('-p') + 1] ?? '';
const mode = process.env.FAKE_QA_MODE ?? '';
const copy = join(process.cwd(), '.agents', 'plugins', 'litgravity', 'hooks.json');
const commands = [];
if (existsSync(copy)) {
  const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') for (const [k, val] of Object.entries(x)) { if (k === 'command' && typeof val === 'string') commands.push(val); else walk(val); } };
  walk(JSON.parse(readFileSync(copy, 'utf8')));
}

if (process.env.FAKE_QA_CALLS) appendFileSync(process.env.FAKE_QA_CALLS, `${JSON.stringify({ prompt, cwd: process.cwd(), privateCopy: commands.length > 0 })}\n`);

if (prompt.startsWith('/')) {
  if (prompt === '/hooks' && commands.length && mode !== 'nocopy') {
    console.log(`litgravity hooks:\n${commands.map((c) => `  ${c}`).join('\n')}${mode === 'shadow' ? '\n  node ./hooks/stop.mjs' : ''}`);
  } else {
    console.log(`litgravity listed for ${prompt}`);
  }
  process.exit(0);
}
const conv = args.includes('--conversation') ? args[args.indexOf('--conversation') + 1] : 'conv-qa-0001';
const token = process.env.FAKE_QA_TOKEN ?? '';
const ledger = join(process.cwd(), '.litgravity', 'ledger');
mkdirSync(ledger, { recursive: true });
const line = (entry) => appendFileSync(join(ledger, `${conv}.jsonl`), `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`);
line({ kind: 'route', route: 'lit-loop', how: 'ignite', keyword: null });
line({ kind: 'tool', tool: 'read_file', path: '/plugin/skills/lit-loop/SKILL.md' });
const traceFile = /LITGRAVITY_HOOK_TRACE=(\S+)/.exec(commands[0] ?? '')?.[1];
if (traceFile && mode !== 'notrace') appendFileSync(traceFile, `${JSON.stringify({ hook: 'pre-invocation', conversationId: conv, invocationNum: 0, answered: ['injectSteps'], marker: '🔥 LIT IGNITED · lit-loop' })}\n`);
if (mode === 'billing') {
  console.log('Error 402: payment required, your billing plan is out of credits');
  process.exit(0);
}
mkdirSync(join(process.cwd(), '.litgravity', 'handoff'), { recursive: true });
writeFileSync(join(process.cwd(), '.litgravity', 'handoff', 'auto.md'), `note ${token}\n`);
console.log(`🔥 LIT IGNITED · lit-loop\n\nreply ${token}`);
if (mode === 'fail') {
  console.error(`jetski: no output produced ${token}`);
  process.exit(1);
}
