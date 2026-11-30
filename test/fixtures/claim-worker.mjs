// One racing caller for test/claim-race.test.mjs: waits for each round's start time, makes the one-shot claim on that round's own folder
// and prints, per round, whether this process won it. usage: node claim-worker.mjs <kind> <base-dir> <rounds> <first-start-ms> <gap-ms>
import { join } from 'node:path';
import { answerConsent, cancelOwnedGoal, sweepGoal } from '../../plugin/hooks/lib/goal.mjs';
import { takeNextStep } from '../../plugin/hooks/lib/rewind/next-step.mjs';

const [kind, base, rounds, first, gap] = process.argv.slice(2);
const claim = {
  consent: (dir) => Boolean(answerConsent(dir, 'yes', 'conv-1', Date.now(), { startWork: () => ({ ok: true }) })?.start),
  'next-step': (dir) => takeNextStep(dir, 'conv-1') !== null,
  cancel: (dir) => cancelOwnedGoal(dir) !== null,
  sweep: (dir) => sweepGoal(dir) !== null,
}[kind];

const wins = [];
for (let round = 0; round < Number(rounds); round += 1) {
  const slot = Number(first) + round * Number(gap);
  while (Date.now() < slot) { /* spin until the shared start time */ }
  wins.push(claim(join(base, `r${round}`)));
}
process.stdout.write(`${JSON.stringify(wins)}\n`);
