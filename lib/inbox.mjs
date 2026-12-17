import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { stateRoot } from '../plugin/hooks/lib/common.mjs';
import { codeSpan, foldReasons, heldLine, snapshotDigest, stepLine, whereText } from '../plugin/hooks/lib/autopilot.mjs';

// `litgravity inbox`: prints, straight to the terminal and without the model, what each start-work run in this folder
// has parked and exactly which steps `lit approve` and `lit approve x` would replay now. It reads only; it never
// changes a run.
export function inbox({ env = process.env, cwd = process.cwd(), flags = {}, print = console.log, printErr = console.error }) {
  let real;
  try { real = realpathSync(cwd); } catch { real = resolve(cwd); }
  const dir = join(stateRoot(env), 'sessions', createHash('sha256').update(real).digest('hex').slice(0, 16));
  let names = [];
  try { names = readdirSync(dir).filter((n) => n.endsWith('.run.json')); } catch { /* no runs here */ }
  const runs = [];
  for (const name of names) {
    try { runs.push({ conversation: name.slice(0, -'.run.json'.length), ...JSON.parse(readFileSync(join(dir, name), 'utf8')) }); } catch { /* unreadable: skipped */ }
  }
  // A miss names the folder it looked in (set by XDG_STATE_HOME, else HOME), so a run kept under another one can be found.
  const searched = `Searched ${dir}.`;
  if (flags.json) {
    if (!runs.length) printErr(searched);
    print(JSON.stringify(runs.map((r) => ({ conversation: r.conversation, plan: r.plan, completed: !!r.completed, ended: !!r.ended, paused: !!r.paused, autonomy: r.autonomy ?? null, parked: r.parked ?? [], skipped: r.skipped_steps ?? [], replayable: r.snapshot?.steps ?? [] })), null, 2));
    return 0;
  }
  // A zero-touch run that ended with its report is over: the report named its skipped steps and the restore command.
  const shownRuns = runs.filter((r) => !r.ended);
  if (!shownRuns.length) {
    print(`No start-work run in ${real}. ${searched}`);
    return 0;
  }
  for (const r of shownRuns) {
    const state = r.completed ? 'complete' : r.paused ? 'paused' : 'running';
    print(`${r.plan ?? '(no plan)'} · conversation ${r.conversation} · ${state}${r.autonomy === 'zero-touch' ? ' · zero-touch' : ''}`);
    for (const s of r.skipped_steps ?? []) print(`  did not run [${s.rule}]: ${codeSpan(String(s.command).split('\n')[0])}${s.hits > 1 ? ` (tried ${s.hits} times)` : ''}`);
    if (r.snapshot?.steps?.length) {
      let sealed = null;
      try { sealed = readFileSync(join(dir, `${r.conversation}.seal`), 'utf8').trim(); } catch { /* no seal */ }
      const ok = sealed === r.snapshot.digest && sealed === snapshotDigest(r.snapshot.steps);
      print(`  snapshot ${snapshotDigest(r.snapshot.steps)} · ${ok ? 'matches the seal the hook wrote' : 'does NOT match the seal: the run file was edited, and an approval will refuse it'}`);
    }
    // The last inbox's list, numbered and worded as the hooks drew it: `lit approve` runs its [B] lines and
    // `lit approve x` its [X] lines, in this order.
    const listed = r.snapshot?.steps ?? [];
    const shown = new Set(listed.map((s) => s.id));
    const parked = r.parked ?? [];
    if (!parked.length) print('  nothing parked');
    listed.forEach((s, i) => print(`  ${stepLine(i + 1, s, real, parked.find((p) => p.id === s.id)?.last_result)}`));
    for (const s of parked.filter((p) => !p.held && !shown.has(p.id))) {
      print(`  not in the last inbox, so no answer runs it yet: [${s.tier}] ${codeSpan(s.command)}${whereText(s.cwd, real) ? ` (in ${codeSpan(whereText(s.cwd, real))})` : ''}`);
    }
    const held = parked.filter((p) => p.held);
    if (held.length) print(`  ${heldLine(held.length)} (${foldReasons(held)})`);
  }
  print('This view comes from the hooks\' own run state, not from the model. Compare it with the inbox the model showed you before you answer.');
  return 0;
}
