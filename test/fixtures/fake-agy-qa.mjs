#!/usr/bin/env node
// Stands in for agy in the `scripts/qa-host.mjs --live` tests: no model, no account. A slash prompt is a free probe; any other
// prompt writes what the installed hooks would (a ledger line for the route and a read of the skill file, a handoff note) in the
// current folder, then prints a reply. FAKE_QA_MODE=fail ends the turn the way a denied permission does (exit 1);
// FAKE_QA_TOKEN is echoed into the reply, the stderr and the handoff note so the tests can see it masked on disk.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const prompt = args[args.indexOf('-p') + 1] ?? '';
if (prompt.startsWith('/')) {
  console.log(`litgravity listed for ${prompt}`);
  process.exit(0);
}
const conv = args.includes('--conversation') ? args[args.indexOf('--conversation') + 1] : 'conv-qa-0001';
const token = process.env.FAKE_QA_TOKEN ?? '';
const ledger = join(process.cwd(), '.litgravity', 'ledger');
mkdirSync(ledger, { recursive: true });
const line = (entry) => appendFileSync(join(ledger, `${conv}.jsonl`), `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`);
line({ kind: 'route', route: 'lit-loop', how: 'ignite', keyword: null });
line({ kind: 'tool', tool: 'read_file', path: '/plugin/skills/lit-loop/SKILL.md' });
mkdirSync(join(process.cwd(), '.litgravity', 'handoff'), { recursive: true });
writeFileSync(join(process.cwd(), '.litgravity', 'handoff', 'auto.md'), `note ${token}\n`);
console.log(`🔥 LIT IGNITED · lit-loop\n\nreply ${token}`);
if (process.env.FAKE_QA_MODE === 'fail') {
  console.error(`jetski: no output produced ${token}`);
  process.exit(1);
}
