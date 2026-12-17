// One racing hook for test/lane-race.test.mjs, in each round's own workspace at the round's shared start time.
// lanes: opens its lane, then ends it half a gap later, as parallel invoke_subagent PreToolUse and PostToolUse hooks do.
// session: adds its id to the route state's skillPlan.read, as parallel read_file PostToolUse hooks do.
// stop: reads the start-work run, works on it for half a gap (the turn-end driver's checks) and writes it back.
// cancel: a quarter gap in, another conversation's `lit cancel` closes that run.
// usage: node lane-race-worker.mjs <lanes|session|stop|cancel> <base-dir> <rounds> <first-start-ms> <gap-ms> <worker-number>
import { join } from 'node:path';
import { updateSession } from '../../plugin/hooks/lib/common.mjs';
import { closeRun, readRun, writeRun } from '../../plugin/hooks/lib/autopilot.mjs';
import { openLane, recordLane } from '../../plugin/hooks/lib/lanes.mjs';

const [kind, base, rounds, first, gap, me] = process.argv.slice(2);
const call = { toolCall: { name: 'invoke_subagent', id: `call-${me}`, args: { TypeName: 'lit-executor' } } };
const at = (ms) => { while (Date.now() < ms) { /* spin until the shared time */ } };

for (let round = 0; round < Number(rounds); round += 1) {
  const slot = Number(first) + round * Number(gap);
  const ws = join(base, `r${round}`);
  const owner = { conversationId: 'conv-race', workspacePaths: [ws] };
  at(slot);
  if (kind === 'lanes') {
    openLane(ws, 'conv-race', call);
    at(slot + Number(gap) / 2);
    recordLane(ws, 'conv-race', call);
  } else if (kind === 'session') {
    updateSession(owner, (s) => ({ ...s, skillPlan: { ...s.skillPlan, read: [...s.skillPlan.read, `id-${me}`] } }));
  } else if (kind === 'stop') {
    const run = readRun(owner);
    // Worker 1 writes at the cancel's own instant, any other one after it.
    at(slot + Number(gap) / (me === '1' ? 4 : 2));
    run.blocks += 1;
    writeRun(owner, run);
  } else {
    at(slot + Number(gap) / 4);
    closeRun(owner, readRun(owner), 'conv-other');
  }
}
