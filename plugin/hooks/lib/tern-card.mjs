// What the LIT card and the status line in a Tern chat show of a conversation, as far as a hook knows it. Context, quota and
// cost reach agy's own status line only, so they are left out. Names, counts, times and the first words of the last request; no
// full path. tern-pane.mjs writes them, plugin/tern/window.luau reads them; `at` and `since` are Unix seconds there.

import { basename, dirname } from 'node:path';
import { pluginVersion } from './common.mjs';
import { readInvite } from './invite.mjs';
import { readLanes } from './lanes.mjs';
import { maskSecrets } from './redact.mjs';
import { ENTRY, GOAL_ROUTES, MAPS, namedPlanOf, num, parkedOf, planOf, recordedWait, restedOf } from './route-status.mjs';
import { readSetting } from './settings.mjs';
import { currentBranch } from './steps.mjs';
import { lastUserRequest } from './transcript.mjs';
import { readStack } from './workflow-stack.mjs';
import { tame } from '../../hud/card.mjs';
import { ROUTE_LOOKS, shownRoute } from '../../hud/looks.mjs';
import { goalOf, installedNewerVersion, modelOf, otherCounts, reviewLanesOf, teamOf } from '../../hud/render.mjs';

const WAITS = {
  question: 'it asked you a question', asked: 'it asked you a question', approve: 'it waits for your approval',
  decision: 'the goal needs your decision', BLOCKED: 'the work is blocked', 'waiting on you': 'it waits for your reply',
};
const VERDICTS = { PASS: 'pass', FAIL: 'fail', BLOCKED: 'fail' };
const MEMBERS = { active: 'running', reported: 'back', blocked: 'blocked' };
const FULL_PATH = /(?:~|\/(?:Users|home|root|private|tmp|var|etc|opt|mnt|Volumes)|[A-Za-z]:\\)[^\s"'`)]*[\\/]/g;

const words = (text) => maskSecrets(tame(text)).text.replace(FULL_PATH, '…/').slice(0, 160);

/** The first words of the user's last request, for the status line; null when there is none. */
export function lastRequest(payload) {
  const text = lastUserRequest(payload.transcriptPath)?.text;
  return text ? [...words(text.slice(0, 2000).replaceAll('`', ' '))].slice(0, 120).join('').trim() || null : null;
}

/** Helpers of this conversation: the running ones, then those that came back in this turn while others still run. */
export function helpersOf(dir, id, env, now, turn) {
  const lanes = readLanes(dir, id, env, now);
  const running = lanes.filter((l) => l.status === 'active');
  const back = running.length ? lanes.filter((l) => l.status !== 'active' && Date.parse(l.at) >= turn) : [];
  return [...running, ...back].map((l) => ({ name: tame(l.name).slice(0, 40), state: l.status === 'active' ? 'running' : 'back', at: Math.floor(Date.parse(l.at) / 1000) }));
}

function stagesOf(entry, goal, count, finished) {
  if (!entry && !goal) return null;
  const labels = goal && !finished ? MAPS.loop : MAPS[entry[0]];
  const at = finished ? labels.length : goal ? Math.min(goal.stage.current, labels.length - 1) : entry[1];
  return labels.map((name, i) => ({ name: i === at && count ? `${name} ${count.done}/${count.total}` : name, state: i < at ? 'done' : i === at ? 'now' : 'todo' }));
}

// The user's own word on the card's sunset (`config look still`, `config motion subtle|off`); null when it moves in full.
function motionOf(env) {
  const motion = readSetting('look', env) === 'still' ? 'off' : readSetting('motion', env);
  return motion === 'full' ? null : motion;
}

/** `live`: the turn goes on. `turn`: when it began, in ms. */
export function cardFacts(payload, state, { dir, id, env, now, live, turn }) {
  const known = state?.route && !state.corrupt ? state.route : null;
  const branch = currentBranch(dir)?.branch;
  const model = modelOf({ model: payload.modelName });
  const others = otherCounts(dir, id, env, now);
  const restart = installedNewerVersion(env, dir);
  const version = pluginVersion();
  const common = {
    git: branch ? tame(branch).slice(0, 28) : null,
    model: model ? `${tame(model.short).slice(0, 40)}${model.effort ? ` ${model.effort}` : ''}` : null,
    others: others ? `+${others.join(' · ')}` : null,
    restart,
    release: /^\d/.test(version) ? version : null,
    club: Boolean(readInvite(env)) && readSetting('club', env) !== 'off',
    motion: motionOf(env),
  };
  if (!known) {
    return { look: 'idle', state: live ? 'WORKING' : 'READY', title: 'ready', note: 'no skill yet · type `lit <task>` to start one', ...common };
  }
  const route = { state, dir, id };
  const plan = known === 'start-work' ? planOf(route, namedPlanOf(route) ?? undefined) : null;
  const goal = GOAL_ROUTES.has(known) ? goalOf(route) : null;
  const review = ROUTE_LOOKS[known] === 'review' ? reviewLanesOf(route) : null;
  const team = known === 'lit-team' ? teamOf(route) : null;
  const steps = plan?.allBlocked ? parkedOf(route, env).runnable : 0;
  const reason = recordedWait(route);
  const finished = plan ? plan.done === plan.total : restedOf(route, env);
  // A pause word stops the run at its turn end; until then the turn still works.
  const paused = !live && !finished && state.pauseRequested === true;
  const waiting = steps ? `\`lit approve\` runs ${steps} ${steps === 1 ? 'step' : 'steps'} · \`lit deny\` drops ${steps === 1 ? 'it' : 'them'}`
    : reason ? WAITS[reason] ?? WAITS['waiting on you']
      : plan?.allBlocked ? WAITS['waiting on you']
        : paused ? `\`lit ${known === 'start-work' ? 'resume' : 'continue'}\` goes on` : null;
  const count = plan ?? (goal ? { done: goal.pass, total: goal.total } : null);
  const tally = count ?? (review ? { done: review.filter((l) => l.verdict).length, total: review.length } : team ? { done: team.filter((m) => m.status === 'reported').length, total: team.length } : null);
  const stages = stagesOf(ENTRY[known], goal, count, finished);
  const look = waiting ? (paused && !steps && !reason && !plan?.allBlocked ? 'paused' : 'turn') : finished ? 'done' : ROUTE_LOOKS[known] ?? 'work';
  const now1 = stages?.findIndex((s) => s.state === 'now') ?? -1;
  const word = { turn: 'YOUR TURN', paused: 'PAUSED', done: 'DONE', rewind: 'REWIND <<' }[look]
    ?? (now1 === -1 ? 'ACTIVE' : (goal ? MAPS.loop : MAPS[ENTRY[known][0]])[now1].toUpperCase());
  const frames = readStack(dir, id, env).frames.slice(0, -1).filter((f) => f.status === 'paused').reverse();
  const loaded = state.skillPlan?.read ?? [];
  const since = num(state.activatedAt);
  return {
    look,
    state: word,
    title: plan ? tame(basename(plan.file, '.md')) : shownRoute(known),
    since: since === null ? null : Math.floor(since / 1000),
    // For the LIT picture, which shows for a moment what a prompt started.
    lit: since === null ? null : { name: shownRoute(known), at: Math.floor(since / 1000) },
    stages,
    done: tally?.done ?? null,
    total: tally?.total ?? null,
    next: waiting || finished ? null : plan?.next ? words(`${plan.next}. ${plan.title}`) : goal?.open ? words(`${goal.open.id ?? ''} ${goal.open.text ?? ''}`) : null,
    waiting,
    note: finished ? '`lit review work` looks it over' : null,
    skills: [...new Set([...loaded.toReversed(), known, ...(state.skillPlan?.ids ?? [])].map((s) => shownRoute(tame(s)).slice(0, 24)))].slice(0, 3),
    lanes: review ? review.map((l) => (l.verdict ? VERDICTS[l.verdict] : 'todo')) : null,
    threads: [
      ...frames.map((f) => ({ name: tame(f.skill), state: 'paused', ...(Number.isInteger(f.n) && Number.isInteger(f.total) ? { done: f.n, total: f.total } : {}) })),
      ...(team ?? []).map((m) => ({ name: m.name, state: MEMBERS[m.status] ?? 'waiting' })),
    ],
    helpers: helpersOf(dir, id, env, now, turn),
    ...common,
  };
}
