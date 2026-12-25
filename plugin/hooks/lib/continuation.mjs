import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { appendLedger, readSession, safeId, workspaceOf, writeSession } from './common.mjs';
import { drive, newRun, readRun, runUnreadable, writeRun } from './autopilot.mjs';
import { lastModelReply } from './transcript.mjs';
import { asksStatus } from './now-question.mjs';
import { RESUME_POINTER, autoHandoffOn } from './auto-handoff.mjs';
import { applyStackEvent, readStack, writeStack } from './workflow-stack.mjs';

const MAX_HOLDS = 3;
export const GOAL_LOOP_HOLDS = 8;
export const GOAL_LOOP_MS = 30 * 60 * 1000;
const PLAN_ROW = /^- \[( |x|X)\] (\d+|F\d+)\. ?(.*)$/;
const RELEASE_NOTE = /^(BLOCKED at row \d+|PAUSED at row \d+|CANCELLED):/;
export const WORK_ROUTES = new Set(['start-work', 'lit-loop', 'litgoal']);

// A request to pause is a clause that says only that ("stop", "continue, but pause for now", "여기서 멈춰줘"). The same
// word inside a task ("add a cancel button", "don't stop until done", "취소 버튼") is the work itself, and so is a list
// ("stop, pause and cancel need icons") or a condition ("if a test fails, stop here").
const WORD = '(?:stop|pause|cancel|halt|wait)';
const OPENER = String.raw`(?:(?:ok|okay|no|hey|actually|sorry|please|just|that's enough|enough|let's|(?:can|could|would) (?:you|we)|i (?:want|need) you to)[\s,]+)*`;
const TAIL = String.raw`(?:\s+(?:please|now|right now|here|there|for now|for today|for me|(?:a|one) (?:sec|second|min|minute|moment|bit)|(?:until (?:i|we)|after (?:this|that|row)|and (?:tell|show|report|explain|summari[sz]e|wait))\b.*))`;
const WHAT = String.raw`(?:\s+(?:it|this|that|everything|work|working|(?:the|this) (?:run|work|loop|goal|task|plan|job)))?`;
const EN_WHOLE = new RegExp(`^${OPENER}${WORD}${WHAT}${TAIL}*$`, 'i');
// Later in a sentence the bare word is ambiguous ("start, stop"): it needs a tail, or "but" / "then" before it.
const EN_LATER = new RegExp(String.raw`(?:,|\band|\bbut|\bthen)\s+${OPENER}${WORD}${WHAT}${TAIL}+$|\b(?:but|then)\s+${WORD}${WHAT}$`, 'i');
const KO_LEAD = String.raw`(?:(?:아니야?|이제|일단|우선|그럼|근데|그런데|하지만|오늘은|지금은?|여기서|좀|잠깐만?|잠시만?|(?:이 |지금 하는 |하던 )?(?:작업|실행|진행|계획|루프|목표)[을를은는]?|(?:계속 ?|더 )?(?:진행)?하지 ?말고|[^,]{0,30}까지만?(?: ?(?:하고|끝내고|마치고))?|[^,]{0,20}(?:행|단계|번)[만을를]? ?(?:하고|끝내고|마치고))\s*)*`;
const KO_ASK = String.raw`(?:멈춰|멈추자|(?:중단|취소|일시\s?정지) ?(?:해|하자)|그만(?: ?(?:해|하자|두자|둬))?|잠깐만?|기다려)(?:\s?(?:줘요?|주세요|요))?`;
const KO_WHOLE = new RegExp(`^${KO_LEAD}(?:${KO_ASK}|멈춤|중단|일시\\s?정지|취소)$`);
const KO_LATER = new RegExp(`,\\s*${KO_LEAD}${KO_ASK}$`);
const CONDITION = /^(?:if|when|whenever|while|unless|on)\b|면\s*,/i;

/** Whether a prompt asks to pause the run, in English or Korean. */
export function asksToPause(prompt) {
  // "기다려?" asks whether to wait; it does not tell the run to.
  if (typeof prompt !== 'string' || asksStatus(prompt)) return false;
  const text = prompt.trim().replace(/^\/?lit(?:-loop)?\s+/i, '').replace(/\s+lit$/i, '').replaceAll('’', "'");
  return text.split(/[.!?;~…]+(?=\s|$)|\n\s*\n/).some((part) => {
    const sentence = part.replace(/\s+/g, ' ').trim();
    if (sentence.length > 200) return false;
    const [first, next] = sentence.split(/\s*,\s*|\s+but\s+/i);
    const listed = new RegExp(`^${WORD}(?:\\s+and\\b|$)`, 'i').test(next ?? '') && !EN_WHOLE.test(sentence.replace(/^\w+,\s*/, ''));
    if (EN_WHOLE.test(sentence) || ((EN_WHOLE.test(first) || KO_WHOLE.test(first)) && !listed)) return true;
    return !CONDITION.test(sentence) && (EN_LATER.test(sentence) || KO_LATER.test(sentence));
  });
}

// Rows outside code fences, column zero only, so a quoted example never counts as work.
export function planRows(text) {
  const rows = [];
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const m = PLAN_ROW.exec(line);
    if (m) rows.push({ done: m[1] !== ' ', id: m[2], title: m[3].trim() });
  }
  return rows;
}

function readText(file) {
  try {
    if (!statSync(file).isFile()) return null;
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function ledgerLines(payload) {
  const id = safeId(payload.conversationId);
  if (!id) return [];
  const text = readText(join(workspaceOf(payload), '.litgravity', 'ledger', `${id}.jsonl`));
  if (!text) return [];
  return text.trim().split('\n').slice(-200).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

// The plan the conversation last touched (ledger path), else the newest plan that still has an open row.
export function activePlan(payload, cwd) {
  const planRef = /plans\/[A-Za-z0-9._-]+\.md/;
  for (const line of ledgerLines(payload).reverse()) {
    const hit = planRef.exec(`${line.path ?? ''} ${line.text ?? ''}`);
    if (hit && existsSync(join(cwd, hit[0]))) return hit[0];
  }
  const dir = join(cwd, 'plans');
  if (!existsSync(dir)) return null;
  let best = null;
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const text = readText(join(dir, name));
    if (!text || !planRows(text).some((r) => !r.done)) continue;
    const mtime = statSync(join(dir, name)).mtimeMs;
    if (!best || mtime > best.mtime) best = { file: `plans/${name}`, mtime };
  }
  return best ? best.file : null;
}

// X04 and X23: the plans under plans/ that are regular files with at least one open row, newest first. A symlink, a
// file with no rows and a fully ticked plan are left out.
export function openPlans(cwd) {
  const dir = join(cwd, 'plans');
  let names;
  try { names = readdirSync(dir).filter((f) => f.endsWith('.md')); } catch { return []; }
  const found = [];
  for (const name of names) {
    try {
      const st = lstatSync(join(dir, name));
      if (!st.isFile() || st.size > 1024 * 1024) continue;
      const text = readText(join(dir, name));
      if (text && planRows(text).some((r) => !r.done)) found.push({ file: `plans/${name}`, mtime: st.mtimeMs });
    } catch { /* unreadable: skipped */ }
  }
  return found.sort((a, b) => b.mtime - a.mtime || a.file.localeCompare(b.file)).map((p) => p.file);
}

// The last explicit note decides: a release opener ends the hold, any later note or evidence line re-arms it.
function releasedByLedger(payload) {
  for (const line of ledgerLines(payload).reverse()) {
    if (line.kind === 'note') return RELEASE_NOTE.test(String(line.text ?? '').trim());
    if (line.kind === 'evidence' || line.kind === 'decision') return false;
  }
  return false;
}

function paused(state, prompt) {
  if (state.pauseRequested === true) return true;
  return asksToPause(prompt);
}

// Counts holds that made no progress. A changed fingerprint resets the count; after MAX_HOLDS the turn ends once with
// a ledger note instead of looping.
function bounded(payload, state, prefix, fingerprint, label) {
  const same = state[`${prefix}Fingerprint`] === fingerprint;
  const holds = same ? state[`${prefix}Holds`] ?? 0 : 0;
  if (holds >= MAX_HOLDS) {
    if (!state[`${prefix}Released`]) {
      writeSession(payload, { ...state, [`${prefix}Released`]: true });
      appendLedger(payload, { kind: 'note', text: `${label} hold released after ${MAX_HOLDS} holds with no progress; ending the turn.` });
    }
    return null;
  }
  return { ...state, [`${prefix}Fingerprint`]: fingerprint, [`${prefix}Holds`]: holds + 1, [`${prefix}Released`]: false };
}

// A run's plan: `plans/<name>.md` in the workspace, or `<folder>/plans/<name>.md` when lit-plan asked its question
// from a folder inside the workspace (goal.mjs moveNestedConsent). No `.` or `..` part, never absolute.
export const runPlanPath = (plan) => typeof plan === 'string'
  && /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*plans\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.md$/.test(plan)
  && !plan.split('/').some((part) => part === '.' || part === '..');

export const approvedPlan = (text) => {
  const status = /^[>\s*_-]*Status\**:\**\s*(.+)$/im.exec(String(text ?? ''));
  return Boolean(status && /^(approved|awaiting approval)\b/i.test(status[1].replace(/^[*_\s]+/, '')));
};

/** A plan whose Status says draft: a typed start runs it but does not approve it for the driver (0.1.25). */
export const draftPlan = (text) => /^[>\s*_-]*Status\**:\**[\s*_]*draft\b/im.test(String(text ?? ''));

// The run this conversation drives: the plan its start named (state.planPath), else the plan it last touched, under
// the start-work route. A plan the user started (lit-plan's `yes`, `go`, or `lit start <plan>` on a plan that is no
// draft) counts as approved. A finished run whose plan gained open rows again starts over.
export function currentRun(payload, state) {
  if (state?.route !== 'start-work') return null;
  // An unreadable run file is never replaced by a fresh run: the driver stays quiet and the file stays for the user.
  if (runUnreadable(payload)) return null;
  const cwd = workspaceOf(payload);
  const named = runPlanPath(state.planPath) && existsSync(join(cwd, state.planPath)) ? state.planPath : null;
  const file = named ?? activePlan(payload, cwd);
  if (!file) return readRun(payload);
  const text = readText(join(cwd, file));
  if (!text || !(approvedPlan(text) || state.planApproved === file)) return null;
  const run = readRun(payload);
  // A cancelled run is not started over for open rows: only a start made after the cancel (a newer activatedAt) is,
  // so a turn end still holding the state from before another conversation's cancel cannot reopen it.
  if (run?.cancelled && (state.activatedAt ?? 0) < Date.parse(run.cancelled.at)) return run;
  // A zero-touch run that ended with its report is not started over by a later turn end either, only by a start after it.
  if (run?.ended && (state.activatedAt ?? 0) < (run.endedAt ?? Infinity)) return run;
  if (run && run.plan === file && !(run.completed && planRows(text).some((r) => !r.done))) return run;
  // `lit deny` refuses a step for the conversation's runs, so a new run keeps the refusals.
  const fresh = newRun(payload, file, text, state.charterHash);
  if (run?.denied?.length) fresh.denied = [...run.denied];
  return fresh;
}

// The turn-end driver of autopilot.mjs. A ledger note starting BLOCKED at row N:, PAUSED at row N: or CANCELLED:
// still ends a turn quietly, as it did before the driver.
function startWorkHold(payload, state, prompt, turn) {
  if (state.route !== 'start-work' || paused(state, prompt) || releasedByLedger(payload)) return null;
  const run = currentRun(payload, state);
  if (!run) return null;
  const out = drive(payload, run, { turn, lastReply: lastModelReply(payload.transcriptPath) });
  writeRun(payload, run);
  // A run that closed here (complete or ended) leaves the card's run stage: its start-work frame is marked done.
  if (out && (out.decision === 'done' || out.decision === 'ended')) {
    try {
      const ws = workspaceOf(payload);
      const stack = readStack(ws, payload.conversationId);
      if (stack.frames.at(-1)?.skill === 'start-work' && !stack.frames.at(-1).done) writeStack(ws, payload.conversationId, applyStackEvent(stack, { type: 'move', done: true }).stack);
    } catch { /* the card keeps its last frame; the run itself is closed */ }
  }
  if (!out) return null;
  // A relayed message (inbox, done, impossible) must be repeated as written; only a "go on" hold carries the pointer.
  return out.kind === 'block' ? withResume(out.text) : out.text;
}

// agy has no compaction event, so a hold cannot tell whether the context was cut; every "go on" hold names the note Stop saves.
const withResume = (text) => (autoHandoffOn() ? `${text}\n${RESUME_POINTER}` : text);

// True while a turn end would hold this conversation's start-work run or goal: the same conditions as the holds below.
export function workStillHeld(payload, state) {
  if (!state || !WORK_ROUTES.has(state.route) || paused(state, null) || releasedByLedger(payload)) return false;
  if (process.env.LITGRAVITY_GOAL_HOLD !== '0' && openGoal(payload, state, workspaceOf(payload))) return true;
  if (state.route !== 'start-work') return false;
  const run = currentRun(payload, state);
  return Boolean(run && !run.paused && !run.completed);
}

function goalDir(cwd) {
  const top = join(cwd, '.litgravity');
  const dir = join(top, 'goals');
  try {
    if (lstatSync(top).isSymbolicLink() || lstatSync(dir).isSymbolicLink() || !lstatSync(dir).isDirectory()) return null;
    return dir;
  } catch {
    return null;
  }
}

// A goal record counts for this conversation when the hooks saw the conversation touch it (state.goalPath) or the
// record names the conversation itself.
export function openGoal(payload, state, cwd) {
  const dir = goalDir(cwd);
  const cid = safeId(payload.conversationId);
  if (!dir || !cid) return null;
  const bound = typeof state.goalPath === 'string' ? state.goalPath.split('/').pop() : null;
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    let rec;
    try { rec = JSON.parse(readText(join(dir, name))); } catch { continue; }
    if (!rec || rec.status !== 'active' || rec.hold === false || !Array.isArray(rec.criteria)) continue;
    if (name !== bound && rec.conversation_id !== cid) continue;
    const open = rec.criteria.find((c) => c && (c.status === 'open' || c.status === 'fail'));
    if (!open) continue;
    const pass = rec.criteria.filter((c) => c && c.status === 'pass').length;
    return { path: `.litgravity/goals/${name}`, open, pass, total: rec.criteria.length, updated: String(rec.updated ?? '') };
  }
  return null;
}

function goalHold(payload, state, prompt, turn) {
  if (!WORK_ROUTES.has(state.route) || process.env.LITGRAVITY_GOAL_HOLD === '0' || paused(state, prompt) || releasedByLedger(payload)) return null;
  // X08: the autoloop holds a prompt's turn ends again while the record moves, at most GOAL_LOOP_HOLDS times or for
  // GOAL_LOOP_MS from its first hold; the no-progress cap in bounded() still ends it sooner.
  const sameTurn = state.goalHeldFor === turn;
  const used = sameTurn ? state.goalTurnHolds ?? 1 : 0;
  const since = sameTurn && Number.isFinite(state.goalFirstHoldAt) ? state.goalFirstHoldAt : Date.now();
  if (used >= GOAL_LOOP_HOLDS || Date.now() - since > GOAL_LOOP_MS) {
    if (state.goalLoopCapped !== turn) {
      writeSession(payload, { ...state, goalLoopCapped: turn });
      appendLedger(payload, { kind: 'note', text: `litgoal autoloop stopped at its cap (${GOAL_LOOP_HOLDS} holds or ${GOAL_LOOP_MS / 60000} minutes in one prompt); ending the turn.` });
    }
    return null;
  }
  const goal = openGoal(payload, state, workspaceOf(payload));
  if (!goal) return null;
  const next = bounded(payload, state, 'goal', `${goal.path}:${goal.updated}:${goal.pass}`, 'litgoal');
  if (!next) return null;
  // The count is written before the hold; a count that did not land holds nothing.
  writeSession(payload, { ...next, goalHeldFor: turn, goalTurnHolds: used + 1, goalFirstHoldAt: since });
  if (readSession(payload)?.goalTurnHolds !== used + 1) return null;
  return withResume(`LitGravity litgoal: ${goal.path} is ${goal.pass}/${goal.total} passed; next open criterion ${goal.open.id}: ${String(goal.open.text ?? '').slice(0, 200)}. Work it, or close the record honestly as blocked with the obstacle, then end the turn.`);
}

// A turn that ends for any reason but a normal end (a step or invocation limit, an error, a cancel) cannot be held, and
// no Stop text reaches the person. When a start-work run or a litgoal record is still open, one plain ledger line says
// so and how to resume; the resume rereads the ledger tail. A run the user paused or released stays as it was.
export function noteOpenAtAbnormalEnd(payload, state, turn) {
  try {
    if (!state || state.corrupt || state.fromJournal || !WORK_ROUTES.has(state.route) || state.pauseRequested === true || releasedByLedger(payload)) return;
    const cwd = workspaceOf(payload);
    const open = [];
    if (state.route === 'start-work') {
      const run = currentRun(payload, state);
      const text = run && !run.paused && !run.completed ? readText(join(cwd, run.plan)) : null;
      const rows = text ? planRows(text).filter((r) => !r.done).length : 0;
      if (rows) open.push(`${run.plan} has ${rows} open ${rows === 1 ? 'row' : 'rows'}`);
    }
    const goal = openGoal(payload, state, cwd);
    if (goal) open.push(`${goal.path} is ${goal.pass}/${goal.total} passed`);
    const key = `${turn}:${payload.terminationReason}`;
    if (!open.length || state.openNotedFor === key) return;
    writeSession(payload, { ...state, openNotedFor: key });
    appendLedger(payload, { kind: 'note', text: `OPEN at turn end (${payload.terminationReason}): ${open.join('; ')}. The turn was cut off, not finished: resume with \`lit continue\` (or a bare \`lit\`), which rereads this ledger.` });
  } catch {
    // a note that cannot be written never changes how the turn ends
  }
}

// Returns the reason text of the hold, or null when the turn may end.
export function continuationHold(payload, state, prompt, turn) {
  try {
    return startWorkHold(payload, state, prompt, turn) ?? goalHold(payload, state, prompt, turn);
  } catch {
    return null;
  }
}
