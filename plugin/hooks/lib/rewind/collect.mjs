// The lit-adhd record collector. Reads what is on disk for the workspace (agy transcripts, plans,
// litgoal, handoff headings, git log, workflow stacks) and returns one redacted, capped JSON brief.
// A source that is not there reads `unknown`; nothing is inferred.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';

import { sessionPath, stateRoot } from '../common.mjs';
import { colorDepth } from '../../../hud/render.mjs';
import { aggregateProgress, clipToWidth, progressOf } from './gauge.mjs';
import { renderBrief } from './brief.mjs';
import { buildJourney, droppedStatusOf, parseHandoffJourney, parseNorthStar, parseTaskRows, renderJourney, renderJourneyMarkdown, summaryKoOf } from './journey.mjs';
import { buildBoard, renderBoard } from './board.mjs';
import { chooseNextStep, writeNextStep } from './next-step.mjs';
import { makeRedactor } from './redact.mjs';
import { nextCursor, renderVerdict } from './verdict.mjs';
import { findTranscripts, makeBudget, readTranscriptLines, sessionRecord } from './transcripts.mjs';
import { listLive } from '../liveness.mjs';

const SMALL_FILE_BYTES = 1024 * 1024;
const GIT_TIMEOUT_MS = 5000;
const DEFAULT_SINCE = '7d';
const DEFAULT_MAX = 12;
const NAME_MAX = 90;
const PLAN_LIMIT = 8;
const HERDR_TIMEOUT_MS = 2000;
const PANE = /^[A-Za-z0-9._:-]{1,64}$/u;
const STALE_MS = 7 * 86_400_000;
const STALE_LIMIT = 3;

export const parseSince = (text) => {
  const match = /^(\d{1,4})([dhm])$/u.exec(String(text ?? ''));
  if (!match) return null;
  return Number(match[1]) * { d: 86_400_000, h: 3_600_000, m: 60_000 }[match[2]];
};

const readSmallFile = (path, budget) => {
  let fd;
  try {
    if (!lstatSync(path).isFile()) return null;
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const { size } = fstatSync(fd);
    const length = Math.min(size, SMALL_FILE_BYTES, budget.limit - budget.used);
    if (length < size) budget.exhausted = budget.exhausted || length < Math.min(size, SMALL_FILE_BYTES);
    const buffer = Buffer.alloc(Math.max(0, length));
    const read = length > 0 ? readSync(fd, buffer, 0, length, 0) : 0;
    budget.used += read;
    return buffer.subarray(0, read).toString('utf8');
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
};

const readJson = (path, budget) => {
  const text = readSmallFile(path, budget);
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
};

const entries = (directory) => {
  try { return readdirSync(directory, { withFileTypes: true }); } catch { return null; }
};

const defaultExec = (file, args, options) => execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], ...options });

const worktreesOf = (cwd, exec) => {
  try {
    const out = exec('git', ['worktree', 'list', '--porcelain'], { cwd, timeout: GIT_TIMEOUT_MS });
    const paths = out.split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9).trim()).filter(Boolean);
    return paths.length ? paths : null;
  } catch {
    return null;
  }
};

// A plan scaffold nobody filled in: a row still holding a `<placeholder>`, or every row the same.
// A `<version>` inside inline code is the plan's own text, not a placeholder.
const isTemplate = (rows) => rows.some((r) => /<[^<>]{1,40}>/u.test(r.title.replace(/`[^`]*`/gu, ''))) || (rows.length > 1 && new Set(rows.map((r) => r.title.trim())).size === 1);

// `skipped.count` grows by one per Markdown file under plans/ that is no plan: unreadable, without task rows, an
// unfilled scaffold, or a name with a control character.
const plansIn = (root, budget, redact, local, skipped) => {
  const list = entries(join(root, 'plans'));
  if (!list) return null;
  const markdown = list.filter((e) => e.isFile() && e.name.endsWith('.md'));
  // A name with a control character could carry its own lines into the brief or the `go` note; skip it.
  const named = markdown.filter((e) => !/[\p{Cc}\p{Cf}]/u.test(e.name));
  skipped.count += markdown.length - named.length;
  return named.sort((a, b) => a.name.localeCompare(b.name)).flatMap((e) => {
    const text = readSmallFile(join(root, 'plans', e.name), budget);
    // The rows are counted the way every LitFamily lit-adhd counts them: all column-zero checkbox rows outside fences.
    const rows = text === null ? [] : parseTaskRows(text).map((r) => ({ ...r, done: r.checked }));
    if (!rows.length || isTemplate(rows)) {
      skipped.count += 1;
      return [];
    }
    const open = rows.filter((r) => !r.done);
    const done = rows.length - open.length;
    let mtime = null;
    try { mtime = statSync(join(root, 'plans', e.name)).mtimeMs; } catch { /* skip */ }
    const heading = /^# +(.+)$/mu.exec(text)?.[1]?.trim();
    // Only rows marked `IMPOSSIBLE:` left open: nothing the user can answer moves this plan.
    const impossibleOnly = open.length > 0 && open.every((r) => r.impossible !== null);
    const impossible = impossibleOnly ? open[0].impossible : null;
    const summaryKo = summaryKoOf(text);
    const dropped = droppedStatusOf(text);
    const northStar = parseNorthStar(text, rows);
    return [{
      worktree: redact(root), plan: `plans/${e.name}`, local,
      summaryKo: summaryKo ? clipToWidth(redact(summaryKo), NAME_MAX) : null,
      ...(dropped ? { dropped } : {}),
      ...(impossibleOnly ? { impossibleOnly, impossible: clipToWidth(redact(impossible), NAME_MAX) } : {}),
      ...(northStar ? { northStar: redactNorthStar(northStar, redact) } : {}),
      title: heading ? clipToWidth(redact(heading), NAME_MAX) : null,
      rows: rows.map((r) => ({ checked: r.done, title: clipToWidth(redact(r.title), NAME_MAX) })),
      current: open.length ? clipToWidth(redact(open[0].title), NAME_MAX) : null,
      finished: open.length === 0,
      mtime,
      progress: progressOf(done, rows.length, open.map((r) => clipToWidth(redact(r.title), NAME_MAX))),
    }];
  });
};

const redactNorthStar = (star, redact) => ({
  heading: clipToWidth(redact(star.heading), NAME_MAX),
  measures: star.measures.map((m) => ({ ...m, name: clipToWidth(redact(m.name), 40), bar: clipToWidth(redact(m.bar), 40) })),
  notes: star.notes.map((n) => ({ ...n, text: clipToWidth(redact(n.text), 60) })),
});

const litgoalOf = (root, budget, redact) => {
  const goals = readJson(join(root, '.litgravity', 'goals', 'active.json'), budget);
  if (!goals || !Array.isArray(goals.criteria)) return null;
  const passed = goals.criteria.filter((c) => c?.status === 'pass');
  const remaining = goals.criteria.filter((c) => c?.status !== 'pass').map((c) => clipToWidth(redact(String(c?.text ?? c?.id ?? 'unknown')), NAME_MAX));
  return {
    worktree: redact(root), status: typeof goals.status === 'string' ? goals.status : 'unknown',
    objective: clipToWidth(redact(String(goals.objective ?? 'unknown').split('\n')[0]), 120),
    progress: progressOf(passed.length, goals.criteria.length, remaining),
  };
};

// An item already finished: ticked, struck through, marked ✅ or ✓, or carrying the word DONE or SHIPPED.
const isDoneItem = (item) => /^\[[xX]\]|^~~/u.test(item) || /[✅✓]/u.test(item) || /\b(?:DONE|SHIPPED)\b/u.test(item);

// The first open item under a handoff's `## Next` heading, without its list marker, or null.
const nextOfHandoff = (text) => {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => /^#{2,3}\s+Next\b/iu.test(l));
  if (at === -1) return null;
  for (const line of lines.slice(at + 1)) {
    if (/^#{1,6} /u.test(line)) return null;
    const item = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/u, '').trim();
    if (!item || isDoneItem(item)) continue;
    return item.replace(/^\[ \]\s*/u, '').trim() || null;
  }
  return null;
};

// Newest file first, so a dated handoff written today wins over an old root HANDOFF.md.
const handoffsOf = (root, budget, redact, local) => (entries(root) ?? [])
  .filter((e) => e.isFile() && /^HANDOFF.*\.md$/u.test(e.name))
  .map((e) => {
    let mtime = 0;
    try { mtime = statSync(join(root, e.name)).mtimeMs; } catch { /* unreadable: oldest */ }
    return { e, mtime };
  })
  .sort((a, b) => b.mtime - a.mtime || a.e.name.localeCompare(b.e.name))
  .map(({ e }) => {
    const text = readSmallFile(join(root, e.name), budget) ?? '';
    const headings = text.split('\n').slice(0, 40).filter((l) => /^#{1,3} /u.test(l)).map((l) => clipToWidth(redact(l), 100));
    const next = nextOfHandoff(text);
    return { worktree: redact(root), file: e.name, headings, local, next: next ? clipToWidth(redact(next), 100) : null };
  });

const realOf = (path) => {
  try { return realpathSync(path); } catch { return resolve(path); }
};
// Compares both spellings, so a herdr cwd under /var matches a root under /private/var, even for a path not yet made.
const insideAny = (path, roots) => {
  if (typeof path !== 'string' || !path) return false;
  const forms = new Set([resolve(path), realOf(path)]);
  return roots.some((r) => [...forms].some((p) => p === r || p.startsWith(r.endsWith(sep) ? r : `${r}${sep}`)));
};

// A goal ledger closes as `done` or `dropped`.
const closedGoal = (goal) => ['done', 'dropped'].includes(goal.status);

// herdr's agents that work on this repo, read only under HERDR_ENV=1: working or blocked (blocked waits on its user),
// with a cwd inside one of the roots, never this pane. Sharing the herdr workspace is not enough: herdr lists every
// agent on the machine. Any failure reads `unknown`.
const herdrLanes = (env, roots, sessionId, exec, redact) => {
  if (env.HERDR_ENV !== '1') return null;
  let agents;
  try {
    agents = JSON.parse(exec('herdr', ['agent', 'list'], { timeout: HERDR_TIMEOUT_MS }))?.result?.agents;
  } catch {
    return { status: 'unknown', agents: [] };
  }
  if (!Array.isArray(agents)) return { status: 'unknown', agents: [] };
  const realRoots = [...new Set(roots.flatMap((r) => [resolve(r), realOf(r)]))];
  const ownPane = typeof env.HERDR_PANE_ID === 'string' ? env.HERDR_PANE_ID : null;
  const list = agents.filter((a) => a && typeof a === 'object'
    && ['working', 'blocked'].includes(a.agent_status)
    && !(ownPane && a.pane_id === ownPane)
    && !(sessionId && a.agent_session?.value === sessionId)
    && (insideAny(a.cwd, realRoots) || insideAny(a.foreground_cwd, realRoots)))
    .map((a) => ({
      pane: typeof a.pane_id === 'string' && PANE.test(a.pane_id) ? a.pane_id : null,
      session: typeof a.agent_session?.value === 'string' ? a.agent_session.value : null,
      waiting: a.agent_status === 'blocked',
      agent: typeof a.agent === 'string' ? clipToWidth(redact(a.agent), 40) : null,
      title: typeof a.terminal_title_stripped === 'string' ? clipToWidth(redact(a.terminal_title_stripped), NAME_MAX) : null,
    }));
  return { status: 'ok', agents: list };
};

// Other conversations of this workspace that work or wait on the user, plus herdr agents on this repo; one lane seen
// both ways (same conversation id or same pane) counts once.
const lanesOf = (sessions, liveRecords, herdr, sessionId) => {
  const lanes = new Map();
  for (const s of sessions) {
    if (s.sessionId === sessionId || !['active', 'waiting-on-user'].includes(s.status)) continue;
    lanes.set(s.sessionId, { pane: null, waiting: s.status === 'waiting-on-user' });
  }
  for (const r of liveRecords) {
    if (r.id === sessionId) continue;
    const known = lanes.get(r.id);
    if (known) known.pane = known.pane ?? r.pane ?? null;
    else if (r.state === 'alive') lanes.set(r.id, { pane: r.pane ?? null, waiting: false });
  }
  const panes = new Set([...lanes.values()].map((l) => l.pane).filter(Boolean));
  let waitingPane = null;
  const agents = [];
  for (const a of herdr?.agents ?? []) {
    if ((a.session && lanes.has(a.session)) || (a.pane && panes.has(a.pane))) continue;
    lanes.set(`herdr:${a.pane ?? lanes.size}`, { pane: a.pane, waiting: a.waiting });
    agents.push({ agent: a.agent, title: a.title });
    if (a.waiting && a.pane && !waitingPane) waitingPane = a.pane;
  }
  const all = [...lanes.values()];
  return { count: all.length, waiting: all.filter((l) => l.waiting).length, waitingPane, agents };
};

const branchOf = (root, exec) => {
  try {
    return exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, timeout: GIT_TIMEOUT_MS }).trim() || null;
  } catch {
    return null;
  }
};

const commitsOf = (root, sinceMs, now, exec, redact) => {
  try {
    const since = new Date(now - sinceMs).toISOString();
    const branch = exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, timeout: GIT_TIMEOUT_MS }).trim();
    const out = exec('git', ['log', `--since=${since}`, '--max-count=20', '--format=%H%x09%cI%x09%s'], { cwd: root, timeout: GIT_TIMEOUT_MS });
    return out.split('\n').filter(Boolean).map((line) => {
      const [hash, at, ...subject] = line.split('\t');
      return { worktree: redact(root), branch: redact(branch), hash: hash.slice(0, 7), at, atMs: Date.parse(at), subject: clipToWidth(redact(subject.join('\t')), 100) };
    });
  } catch {
    return null;
  }
};

// Uncommitted changes and commits not on the upstream yet, read without taking git's optional index lock, so the
// brief stays read-only. A folder without git or without an upstream reads null for that count.
const repoStateOf = (root, exec, redact) => {
  const count = (args, parse) => {
    try { return parse(exec('git', args, { cwd: root, timeout: GIT_TIMEOUT_MS })); } catch { return null; }
  };
  const uncommitted = count(['--no-optional-locks', 'status', '--porcelain'], (out) => out.split('\n').filter(Boolean).length);
  const unpushed = count(['rev-list', '--count', '@{upstream}..HEAD'], (out) => (/^\d+$/u.test(out.trim()) ? Number(out.trim()) : null));
  return uncommitted === null && unpushed === null ? null : { worktree: redact(root), uncommitted, unpushed };
};

const stacksOf = (stateDir, budget, redact) => {
  if (!stateDir) return null;
  const list = entries(stateDir);
  if (!list) return null;
  return list.filter((e) => e.isFile() && e.name.endsWith('.stack.json')).flatMap((e) => {
    const stack = readJson(join(stateDir, e.name), budget);
    if (!stack || !Array.isArray(stack.frames)) return [];
    return stack.frames.slice(0, 3).map((frame) => ({
      sessionId: typeof stack.sessionId === 'string' ? stack.sessionId : null,
      id8: typeof stack.sessionId === 'string' ? stack.sessionId.slice(0, 8) : 'unknown',
      skill: typeof frame.skill === 'string' ? redact(frame.skill) : 'unknown',
      stage: typeof frame.stage === 'string' ? redact(frame.stage) : 'unknown',
      role: frame.role === 'spine' ? 'spine' : 'side',
      status: frame.status === 'paused' ? 'paused' : 'active',
      at: typeof frame.at === 'string' ? frame.at : 'unknown',
      progress: progressOf(frame.n, frame.total, undefined),
      ...(frame.ref?.plan ? { ref: { plan: redact(frame.ref.plan) } } : {}),
    }));
  });
};

// The start-work run files of one state folder (`<conversation>.run.json`): which plan, whether it still runs, how many
// steps it parked, and when it ended (the cancel's own time, else the file's, for a run that finished).
const runsOf = (stateDir, budget) => (entries(stateDir) ?? []).filter((e) => e.isFile() && e.name.endsWith('.run.json')).flatMap((e) => {
  const run = readJson(join(stateDir, e.name), budget);
  if (!run || typeof run.plan !== 'string' || /[\p{Cc}\p{Cf}]/u.test(run.plan)) return [];
  let changed = null;
  try { changed = statSync(join(stateDir, e.name)).mtimeMs; } catch { /* unreadable: no end time */ }
  const cancelledAt = Date.parse(run.cancelled?.at);
  return [{
    plan: `plans/${basename(run.plan)}`,
    running: run.completed !== true,
    parked: Array.isArray(run.parked) ? run.parked.length : 0,
    cancelledAt: Number.isFinite(cancelledAt) ? cancelledAt : null,
    endedAt: Number.isFinite(cancelledAt) ? cancelledAt : run.completed === true ? changed : null,
  }];
});

// Commits a worktree holds that its upstream does not, read without taking git's index lock.
const aheadOf = (tree, exec) => {
  try {
    const n = Number.parseInt(exec('git', ['rev-list', '--count', '@{upstream}..HEAD'], { cwd: tree, timeout: GIT_TIMEOUT_MS }).trim(), 10);
    return Number.isInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
};

// Unpushed commits: every git worktree read above, plus each worktree folder the HANDOFF names (`.worktrees/<dir>` holding
// its own `.git`), so a folder that is no repository itself still sees its lanes' commits.
const WORKTREE_MENTION = /(?<![A-Za-z0-9_/-])(\.?worktrees\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,79})/gu;
const PUSH_MENTIONS_MAX = 24;
const pushesOf = (start, repo, handoffText, exec, redact) => {
  const seen = new Set();
  const out = [];
  for (const item of repo) {
    const name = basename(String(item.worktree));
    seen.add(name);
    if (item.unpushed > 0) out.push({ name, ahead: item.unpushed });
  }
  const mentions = handoffText ? [...new Set([...handoffText.matchAll(WORKTREE_MENTION)].map((m) => m[1].replace(/\.+$/u, '')))].slice(0, PUSH_MENTIONS_MAX) : [];
  for (const mention of mentions) {
    const tree = join(start, mention);
    const name = clipToWidth(redact(basename(tree)), 40);
    if (seen.has(name)) continue;
    seen.add(name);
    try { lstatSync(join(tree, '.git')); } catch { continue; }
    const ahead = aheadOf(tree, exec);
    if (ahead > 0) out.push({ name, ahead });
  }
  return out;
};

// The HANDOFF parts the journey reads, redacted; a lane's report is only checked for existence.
const reportExists = (path) => {
  try { return lstatSync(path).isFile(); } catch { return false; }
};
const redactHandoff = (handoff, redact, start, home) => ({
  title: handoff.title ? clipToWidth(redact(handoff.title), 160) : null,
  steps: handoff.steps.map((step) => ({ ...step, text: clipToWidth(redact(step.text), 160) })),
  lanes: handoff.lanes.map((lane) => {
    const path = lane.report ? (lane.report.startsWith('~/') ? join(home, lane.report.slice(2)) : isAbsolute(lane.report) ? lane.report : join(start, lane.report)) : null;
    return { id: clipToWidth(redact(lane.id), 8), work: clipToWidth(redact(lane.work), 40), report: path ? reportExists(path) : null };
  }),
});

const known = (list) => (list === null ? 'unknown' : 'ok');
const statusRank = { 'waiting-on-user': 0, active: 1, idle: 2, done: 3, ended: 4, unknown: 5 };

export const collectRewind = ({
  cwd = process.cwd(),
  here = false,
  since = DEFAULT_SINCE,
  max = DEFAULT_MAX,
  sessionId = null,
  env = process.env,
  now = Date.now(),
  exec = defaultExec,
  record = true,
} = {}) => {
  const home = env.HOME || homedir();
  const redact = makeRedactor({ env, home });
  const budget = makeBudget();
  const sinceMs = parseSince(since) ?? parseSince(DEFAULT_SINCE);
  const limit = Number.isInteger(max) && max > 0 ? Math.min(max, 50) : DEFAULT_MAX;
  const start = resolve(cwd);
  const listed = here ? null : worktreesOf(start, exec);
  const roots = [...new Set([start, ...(here ? [] : listed ?? [])])];

  // Which conversations belong to this workspace: the route-state folder of each root (worktree) lists them by id.
  const stateDirs = roots.map((r) => ({ root: r, dir: dirname(sessionPath(r, 'x', env)) }));
  const owner = new Map();
  for (const { root: r, dir } of stateDirs) {
    for (const e of entries(dir) ?? []) {
      const m = /^([A-Za-z0-9._:-]{1,160})\.json$/.exec(e.name);
      if (e.isFile() && m && !/\.(?:snapshot|stack|motion|live)$/.test(m[1]) && !owner.has(m[1])) owner.set(m[1], r);
    }
  }
  // Plans, goals, handoffs and stacks are small and come first, so long transcripts cannot use up the read budget
  // before them.
  const collectEach = (read) => {
    const results = roots.map(read);
    return results.every((v) => v === null) ? null : results.flatMap((v) => v ?? []);
  };
  const skipped = { count: 0 };
  const plans = collectEach((r) => plansIn(r, budget, redact, resolve(r) === start, skipped));
  const litgoal = collectEach((r) => {
    const goal = litgoalOf(r, budget, redact);
    return goal ? [{ ...goal, local: resolve(r) === start }] : null;
  });
  const handoffs = roots.flatMap((r) => handoffsOf(r, budget, redact, resolve(r) === start));
  const stackLists = stateDirs.map(({ dir }) => stacksOf(dir, budget, redact));
  const workflows = stackLists.every((v) => v === null) ? null : stackLists.flatMap((v) => v ?? []);
  const liveRecords = stateDirs.flatMap(({ dir }) => listLive(dir, now));
  const liveness = new Map(liveRecords.map((r) => [r.id, r.state]));
  // A conversation whose start-work frame names a plan with every row ticked is done.
  const finishedPlans = new Set((plans ?? []).filter((p) => p.finished).map((p) => `${p.worktree}\u0000${p.plan}`));
  const finishedIn = (id, root) => (workflows ?? []).some((f) => f.sessionId === id && f.ref?.plan && finishedPlans.has(`${redact(root)}\u0000${f.ref.plan}`));

  const geminiDir = join(home, '.gemini', 'antigravity-cli');
  const transcripts = owner.size ? findTranscripts(geminiDir, [...owner.keys()]) : { status: 'unknown', files: [] };
  const sessions = [];
  // What the verdict card's coverage line names: conversations left unread, by reason.
  const notRead = { budget: 0, limit: 0, unreadable: 0 };
  for (const [index, { id, path }] of transcripts.files.entries()) {
    if (sessions.length >= limit || budget.exhausted) {
      notRead[budget.exhausted ? 'budget' : 'limit'] = transcripts.files.length - index;
      break;
    }
    const lines = readTranscriptLines(path, budget);
    if (!lines) notRead.unreadable += 1;
    const session = lines ? sessionRecord(lines, { redact, now, cwd: owner.get(id), live: liveness.get(id) ?? null, finished: finishedIn(id, owner.get(id)) }) : null;
    if (!session || (session.lastMs !== null && now - session.lastMs > sinceMs)) continue;
    session.sessionId = id;
    session.id8 = id.slice(0, 8);
    session.root = owner.get(id);
    if (here && resolve(session.cwd).normalize('NFC') !== start.normalize('NFC')) continue;
    sessions.push(session);
  }

  const commits = collectEach((r) => commitsOf(r, sinceMs, now, exec, redact));
  const repo = roots.map((r) => repoStateOf(r, exec, redact)).filter(Boolean);
  const branches = new Map(roots.map((r) => [r, branchOf(r, exec)]));

  for (const session of sessions) {
    const frames = (workflows ?? []).filter((f) => f.sessionId === session.sessionId);
    const top = frames.at(-1);
    if (frames.some((f) => f.status === 'paused') && session.status !== 'waiting-on-user') {
      session.status = 'waiting-on-user';
      session.waitingReason = 'paused workflow';
    }
    session.progress = top?.progress ?? progressOf(null, null);
    const branch = branches.get(session.root);
    if (branch) session.branch = redact(branch);
    session.done.commits = (commits ?? [])
      .filter((c) => session.lastMs !== null && Date.parse(session.started) <= c.atMs && c.atMs <= session.lastMs + 5 * 60_000)
      .slice(0, 5)
      .map(({ hash, subject }) => ({ hash, subject }));
  }
  sessions.sort((a, b) => statusRank[a.status] - statusRank[b.status] || (b.lastMs ?? 0) - (a.lastMs ?? 0));

  // Plans changed inside the window, this folder's first, newest first; a plan nobody touched lately is history,
  // and so is a finished plan of another folder. This folder's finished plans count as done.
  const recent = (p) => p.mtime !== null && now - p.mtime <= sinceMs && (p.local || !p.finished);
  const orderedPlans = (plans ?? []).filter((p) => recent(p) && !p.dropped).sort((a, b) => Number(b.local) - Number(a.local) || (b.mtime ?? 0) - (a.mtime ?? 0));
  const shownPlans = orderedPlans.slice(0, PLAN_LIMIT);
  // Open plans nobody touched for a week, the longest-forgotten first: a reminder to resume or drop each.
  const stale = (plans ?? []).filter((p) => !p.finished && !p.dropped && p.mtime !== null && now - p.mtime >= STALE_MS)
    .sort((a, b) => a.mtime - b.mtime).slice(0, STALE_LIMIT)
    .map((p) => ({ worktree: p.worktree, plan: p.plan, title: p.title, local: p.local, days: Math.floor((now - p.mtime) / 86_400_000) }));
  const localGoals = (litgoal ?? []).filter((g) => g.local);
  const herdr = herdrLanes(env, roots, sessionId, exec, redact);
  const lanes = lanesOf(sessions, liveRecords, herdr, sessionId);
  const roadmapItems = [...orderedPlans.filter((p) => p.local).map((p) => p.progress), ...localGoals.filter((g) => !closedGoal(g)).map((g) => g.progress)];
  const data = {
    version: 1,
    generatedAt: new Date(now).toISOString(),
    scope: { here, since: sinceMs === parseSince(since) ? since : DEFAULT_SINCE, max: limit, worktrees: roots.map(redact) },
    sources: {
      transcripts: transcripts.status,
      litgoal: known(litgoal),
      plans: known(plans),
      handoffs: handoffs.length ? 'ok' : 'unknown',
      git: known(commits),
      workflowStack: known(workflows),
      ...(herdr ? { herdr: herdr.status } : {}),
    },
    budget: { bytesRead: budget.used, limit: budget.limit, exhausted: budget.exhausted },
    coverage: { notRead },
    summary: {
      sessions: sessions.length,
      waitingOnUser: sessions.filter((s) => s.status === 'waiting-on-user').length,
      active: sessions.filter((s) => s.status === 'active').length,
    },
    lanes,
    sessions: sessions.map(({ cwd: _cwd, lastMs: _lastMs, root: _root, sessionId: id, ...rest }) => ({ ...rest, self: Boolean(sessionId) && id === sessionId })),
    roadmap: {
      plans: shownPlans,
      plansOmitted: orderedPlans.length - shownPlans.length,
      plansSkipped: skipped.count,
      // Another folder's finished objective is history.
      litgoal: (litgoal ?? []).filter((g) => g.local || !closedGoal(g)),
      progress: roadmapItems.length ? aggregateProgress(roadmapItems) : progressOf(null, null),
      stale,
    },
    repo,
    workflows: (workflows ?? []).map((f) => ({ ...f, self: Boolean(sessionId) && f.sessionId === sessionId })),
    // A start-work run is a start-work frame on a workflow stack; agy keeps no other record of one. The frame outlives
    // the work (nothing pops it when the last row is ticked), so a run whose plan is fully ticked is finished and left
    // out. `lit start`, `go` and the approval `yes` record the plan on the frame; only an older frame without one falls
    // back to the guess: finished once no plan of this folder has an open row.
    startWork: (workflows ?? []).filter((f) => f.skill === 'start-work' && !runFinished(f.ref?.plan ?? null, plans))
      .map((f) => ({ sessionId: f.sessionId, status: f.status, plan: f.ref?.plan ?? null })),
    handoffs,
    commits: (commits ?? []).slice(0, 20).map(({ atMs: _atMs, ...c }) => c),
  };
  const next = chooseNextStep(data, sessionId);
  data.next = next;
  data.nextRecorded = false;
  if (record && sessionId) {
    try {
      // The same root PreInvocation hands takeNextStep, so `go` finds what this brief offered.
      writeNextStep(stateRoot(env), sessionId, next, new Date(now));
      data.nextRecorded = true;
    } catch {
      data.nextRecorded = false;
    }
  }
  for (const f of data.workflows) delete f.sessionId;
  for (const w of data.startWork) delete w.sessionId;
  data.board = buildBoard(data);

  // The journey (`lit adhd recap`): this folder's plans changed inside the window, its start-work run files, its HANDOFF
  // and the north star a plan's own table or a HANDOFF `north-star:` line names.
  const local = (plans ?? []).filter((p) => p.local && p.mtime !== null && now - p.mtime <= sinceMs);
  const handoffText = readSmallFile(join(start, 'HANDOFF.md'), budget);
  const handoffJourney = handoffText === null ? null : parseHandoffJourney(handoffText);
  const starPlans = (plans ?? []).filter((p) => p.local && !p.dropped && p.northStar);
  const pointed = handoffJourney?.northStarPointer ? starPlans.find((p) => p.plan === handoffJourney.northStarPointer) : null;
  const starPlan = pointed ?? [...starPlans].sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0))[0] ?? null;
  const runs = stateDirs.filter(({ root }) => resolve(root) === start).flatMap(({ dir }) => runsOf(dir, budget));
  // A run that ended after a cancel means the user moved on: only the last run to end can ask to start again.
  const lastEnd = Math.max(0, ...runs.map((r) => r.endedAt ?? 0));
  const parked = new Map();
  for (const r of runs.filter((x) => x.running && x.parked)) parked.set(r.plan, (parked.get(r.plan) ?? 0) + r.parked);
  data.journey = buildJourney(data, {
    folder: redact(basename(start)),
    now,
    sinceMs,
    plans: local,
    handoff: handoffJourney ? redactHandoff(handoffJourney, redact, start, home) : null,
    handoffChangedMs: (() => { try { return statSync(join(start, 'HANDOFF.md')).mtimeMs; } catch { return null; } })(),
    northStar: starPlan ? { plan: starPlan.plan, title: starPlan.title, ...starPlan.northStar } : null,
    cancelled: runs.filter((r) => r.cancelledAt !== null && r.cancelledAt === lastEnd && now - r.cancelledAt <= sinceMs).map((r) => ({ plan: r.plan, atMs: r.cancelledAt })),
    parked,
    pushes: pushesOf(start, repo, handoffText, exec, redact),
  });
  for (const p of plans ?? []) delete p.northStar;
  return data;
};

// The KPI board (board.mjs) is the brief; the per-session detail (brief.mjs) follows it only on request. `width`
// sizes the detail's next-step box. A source that could not be read, or a read budget that ran out, is named once
// under the board.
export const renderRewind = (data, { lang = 'en', width = 72, detail = false } = {}) => {
  const board = renderBoard(data, { lang });
  if (detail) return `${board}\n${renderBrief(data, { lang, width: Math.max(40, Math.min(width, 100)) })}`;
  const unread = Object.entries(data.sources ?? {}).filter(([, v]) => v === 'unknown').map(([k]) => k);
  const words = lang === 'ko'
    ? [unread.length ? `읽지 못함: ${unread.join(', ')}.` : null, data.budget?.exhausted ? '오래된 대화는 읽지 않았습니다(읽기 예산 소진).' : null]
    : [unread.length ? `Not read: ${unread.join(', ')}.` : null, data.budget?.exhausted ? 'Older conversations were not read (read budget used up).' : null];
  const tail = words.filter(Boolean);
  return tail.length ? `${board}\n*${tail.join(' ')}*\n` : board;
};

// The cursor of the verdict card: when this user last looked at this folder's card, kept per workspace under the
// LitGravity state root (outside the route-state folders, so no reader mistakes it for a conversation).
export const cursorPath = (cwd, env = process.env) => {
  let real;
  try { real = realpathSync(cwd); } catch { real = resolve(cwd); }
  return join(stateRoot(env), 'adhd', `${createHash('sha256').update(real).digest('hex').slice(0, 16)}.cursor.json`);
};
const readCursor = (path) => {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
};
const writeCursor = (path, value) => {
  try {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp-${process.pid}`;
    writeFileSync(tmp, `${JSON.stringify(value)}\n`);
    renameSync(tmp, path);
  } catch { /* a card without a cursor shows "first look" next time */ }
};

// The conversation recap (`lit adhd recap <conversation>`, `--of`): that conversation's own card with the plan and goal
// it touched. With no conversation named the recap is the journey map (journey.mjs). Read-only, and the cursor is left alone.
export const RECAP_MOVED_NOTE = 'lit-recap moved into lit-adhd: this is its recap view.';
const isOpen = (p) => p.progress?.total !== null && p.progress?.total !== undefined && p.progress.done < p.progress.total;
const runFinished = (plan, plans) => {
  const local = (plans ?? []).filter((p) => p.local);
  if (!plan) return !local.some(isOpen);
  const own = local.find((p) => p.plan === plan);
  return Boolean(own && own.progress?.total && !isOpen(own));
};

export const renderRecap = (data, { lang = 'ko', width = 72, of = null, moved = false } = {}) => {
  // Reached by an old lit-recap name: the moved note is the view's first line, drawn here so no model can bury it.
  if (moved) return `${RECAP_MOVED_NOTE}\n${renderRecap(data, { lang, width, of })}`;
  const want = typeof of === 'string' && of ? of.slice(0, 8) : null;
  const sessions = (data.sessions ?? []).filter((s) => (want ? s.id8 === want : s.self));
  const picked = sessions.length ? sessions : (want ? [] : (data.sessions ?? []).slice(0, 1));
  const head = lang === 'ko' ? '## 🧾 리캡' : '## 🧾 Recap';
  if (!picked.length) return `${head}\n${lang === 'ko' ? `기록 없음${want ? `: ${want}` : ''} — \`lit adhd\`로 전체를 보세요.` : `No record${want ? ` for ${want}` : ''} — \`lit adhd\` shows every conversation.`}\n`;
  return `${head}\n${renderBrief({ ...data, sessions: picked }, { lang, width: Math.max(40, Math.min(width, 100)) })}`;
};

export const runRewindCli = (args, cwd = process.cwd(), { env = process.env, stdout = process.stdout, stderr = process.stderr, now = Date.now() } = {}) => {
  const options = { cwd, env, here: false, since: DEFAULT_SINCE, max: DEFAULT_MAX, sessionId: null, now };
  let json = false;
  let detail = false;
  let recap = false;
  let recapOf = null;
  let moved = false;
  let lang = 'ko';
  let format = 'text';
  let glyphs = null;
  let asked = null;
  const usage = 'Usage: rewind.mjs [--brief|--json] [--detail] [--recap [--of <conversation>] [--moved] [--format md|text] [--glyphs ascii|unicode]] [--lang ko|en] [--en] [--here] [--since 7d] [--max 12] [--session <id>] [--width N]';
  if (args.some((a) => a === '--help' || a === '-h')) {
    stdout.write(`${usage}\n`);
    return 0;
  }
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--json') json = true;
    else if (arg === '--brief') json = false;
    else if (arg === '--detail') detail = true;
    else if (arg === '--recap') recap = true;
    else if (arg === '--moved') moved = true;
    else if (arg === '--of' && /^[A-Za-z0-9._:-]{1,160}$/u.test(args[i + 1] ?? '')) recapOf = args[++i];
    else if (arg === '--en') lang = 'en';
    else if (arg === '--lang' && ['en', 'ko'].includes(args[i + 1])) lang = args[++i];
    else if (arg === '--here') options.here = true;
    else if (arg === '--since' && parseSince(args[i + 1])) options.since = args[++i];
    else if (arg === '--max' && /^\d{1,2}$/u.test(args[i + 1] ?? '')) options.max = Number(args[++i]);
    else if (arg === '--session' && /^[A-Za-z0-9._:-]{1,160}$/u.test(args[i + 1] ?? '')) options.sessionId = args[++i];
    else if (arg === '--width' && /^\d{2,3}$/u.test(args[i + 1] ?? '')) asked = Number(args[++i]);
    else if (arg === '--format' && ['md', 'text'].includes(args[i + 1])) format = args[++i];
    else if (arg === '--glyphs' && ['ascii', 'unicode'].includes(args[i + 1])) glyphs = args[++i];
    else {
      stderr.write(`rewind: unknown argument ${JSON.stringify(basename(String(arg)))}. ${usage}\n`);
      return 64;
    }
  }
  // The old views stay at 72 columns or less; the journey map reads the terminal's width, then COLUMNS, and draws 100.
  const width = asked ?? Math.min(Number(stdout.columns) || 72, 72);
  const data = collectRewind(options);
  const cursorFile = cursorPath(cwd, env);
  const cursor = readCursor(cursorFile);
  if (json) {
    data.boardText = renderBoard(data, { lang });
    data.verdict = renderVerdict(data, { lang, cursor }).verdict;
    stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return 0;
  }
  if (recap && recapOf) {
    stdout.write(renderRecap(data, { lang, width, of: recapOf, moved }));
    return 0;
  }
  if (recap) {
    // `lit adhd recap`: the journey map, as markdown for a chat reply (`--format md`) or as text. Text gets the LIT colours
    // only on a terminal that allows them (NO_COLOR, TERM=dumb, a locale that is not UTF-8 draw none), truecolor when the
    // terminal says so, and ASCII glyphs with `--glyphs ascii` or a locale that is not UTF-8.
    stdout.write(moved ? `${RECAP_MOVED_NOTE}\n` : '');
    if (format === 'md') {
      stdout.write(renderJourneyMarkdown(data.journey, { lang }));
      return 0;
    }
    const depth = colorDepth(env);
    const locale = env.LC_ALL || env.LC_CTYPE || env.LANG || '';
    stdout.write(renderJourney(data.journey, {
      lang,
      width: asked ?? (Number(stdout.columns) || Number.parseInt(env.COLUMNS ?? '', 10) || 100),
      color: Boolean(stdout.isTTY) && depth !== 'plain',
      depth: depth === 'truecolor' ? 'truecolor' : '256',
      glyphs: glyphs ?? (locale && !/utf-?8/iu.test(locale) ? 'ascii' : 'unicode'),
    }));
    return 0;
  }
  if (detail) {
    stdout.write(renderRewind(data, { lang, width, detail: true }));
    return 0;
  }
  // The default: the verdict card, then the cursor moves to now, so the next card counts from this look.
  const card = renderVerdict(data, { lang, cursor });
  writeCursor(cursorFile, nextCursor(card.verdict, now));
  stdout.write(card.text);
  return 0;
};
