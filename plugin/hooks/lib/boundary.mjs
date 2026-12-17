import { readdirSync, lstatSync, readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { PLUGIN_ROOT, sessionFile, workspaceOf, readSession, writeSession } from './common.mjs';
import { PROSE_FILE, addedNegationCluster, addedHedgeCluster, paragraphs, NEGATION_MESSAGE, HEDGE_MESSAGE, DICTATED_NOTE } from './prose.mjs';
import { parseRules, scanNegationClusters, scanText } from '../../skills/lit-humanizer/scripts/core.mjs';
import { extractArtifactText } from '../../skills/lit-humanizer/scripts/artifact-text.mjs';

// A PreToolUse hook cannot abstain on agy: every answer needs a decision, and an empty one is read as a denial. A
// guard that sits in front of every file write and command would therefore have to approve them all, which may lift the
// user's own permission prompts. So the boundary of a lit route is checked after the fact instead: the hooks keep a
// snapshot of the workspace from the start of the turn and compare it with the workspace after each model invocation
// and at Stop. The check is blind to tool names, which differ between agy builds, and it also sees what a shell
// command wrote.

const SKIP_DIRS = new Set(['.git', 'node_modules', '.litgravity', '.agents', 'dist', 'build', 'target', '.venv', 'venv', '__pycache__', '.next', '.cache', 'coverage', '.turbo']);
const LIMITS = { entries: 20000, ms: 1500, proseFiles: 200, proseBytes: 32 * 1024 };

export function scan(root, limits = LIMITS) {
  const started = Date.now();
  const files = {};
  const prose = {};
  let partial = false;
  const walk = (dir, rel) => {
    let names;
    try { names = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of names) {
      if (partial) return;
      if (Object.keys(files).length >= limits.entries || Date.now() - started > limits.ms) { partial = true; return; }
      const relPath = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) {
        if (!SKIP_DIRS.has(d.name)) walk(join(dir, d.name), relPath);
      } else if (d.isFile()) {
        let st;
        try { st = lstatSync(join(dir, d.name)); } catch { continue; }
        files[relPath] = `${st.size}:${Math.round(st.mtimeMs)}`;
        if (PROSE_FILE.test(d.name) && st.size <= limits.proseBytes && Object.keys(prose).length < limits.proseFiles) {
          try { prose[relPath] = readFileSync(join(dir, d.name), 'utf8'); } catch { /* unreadable prose counts as absent */ }
        }
      }
    }
  };
  walk(root, '');
  return { partial, files, prose };
}

const snapshotFile = (payload) => {
  const f = sessionFile(payload);
  return f ? f.replace(/\.json$/, '.snapshot.json') : null;
};

export function saveSnapshot(payload) {
  const file = snapshotFile(payload);
  if (!file) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify(scan(workspaceOf(payload))));
    renameSync(tmp, file);
  } catch { /* without a snapshot the boundary check stays quiet */ }
}

function loadSnapshot(payload) {
  const file = snapshotFile(payload);
  if (!file || !existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

const inside = (rel, dirs) => dirs.some((d) => rel === d || rel.startsWith(`${d}/`));

// A walk that hit the limits stops at a different file each time, so a file only one partial walk saw says nothing:
// after a partial `before` an unseen file is not new, and after a partial `now` a missing file is not removed.
export function diffSnapshots(before, now) {
  const changed = Object.keys(now.files).filter((r) => (r in before.files ? before.files[r] !== now.files[r] : !before.partial));
  const removed = before.partial || now.partial ? [] : Object.keys(before.files).filter((r) => !(r in now.files));
  return { changed, removed };
}

// {kind, message} for the first boundary problem of this turn, or null. `lit-plan` may change only plans/; every lit route
// except the humanizer keeps stacked negations and hedges out of the prose it writes. `reported` holds the outside files
// the model was already told about this turn: they stay changed, so a list with nothing new in it is no problem.
function boundaryProblem(payload, route, reported) {
  if (!route || route === 'lit-humanizer') return null;
  const before = loadSnapshot(payload);
  if (!before) return null;
  const now = scan(workspaceOf(payload));
  const { changed, removed } = diffSnapshots(before, now);
  if (route === 'lit-plan') {
    const told = new Set(reported);
    const all = [...changed, ...removed].filter((r) => !inside(r, ['plans']));
    const added = all.filter((r) => !told.has(r));
    if (added.length) {
      const outside = [...added, ...all.filter((r) => told.has(r))];
      const list = outside.slice(0, 8).join(', ');
      return {
        kind: 'plan-boundary',
        files: [...told, ...added],
        message: `LitGravity lit-plan boundary: this planning turn changed files outside plans/ and .litgravity/: ${list}${outside.length > 8 ? `, and ${outside.length - 8} more` : ''}. The check cannot tell who changed them, and the user may have. Name these files to the user in your reply and leave them as they are: never discard, restore or delete them. Change nothing more outside plans/, then continue with the plan file only. Implementation waits for \`lit start\`.`,
      };
    }
  }
  // A planning turn leaves outside files alone, so only its plans/ prose is checked.
  const checked = route === 'lit-plan' ? changed.filter((r) => inside(r, ['plans'])) : changed;
  for (const rel of checked.filter((r) => PROSE_FILE.test(r) && !inside(r, ['.litgravity']))) {
    const text = now.prose[rel];
    if (typeof text !== 'string') continue;
    const old = before.prose?.[rel] ?? '';
    const negation = addedNegationCluster(text, old);
    if (negation) return { kind: 'negation', message: `LitGravity write guard: ${rel} now has a paragraph with stacked negations ("${negation.snippet}..."). ${NEGATION_MESSAGE} Rewrite that paragraph now if you wrote it; leave it as it is when you did not. ${DICTATED_NOTE}` };
    const hedge = inside(rel, ['plans', 'evidence']) ? null : addedHedgeCluster(text, old);
    if (hedge) return { kind: 'hedge', message: `LitGravity write guard: ${rel} now has stacked hedges ("${hedge.snippet}..."). ${HEDGE_MESSAGE} Rewrite that paragraph now if you wrote it; leave it as it is when you did not. ${DICTATED_NOTE}` };
  }
  try { return residueProblem(payload, checked.filter((r) => !inside(r, ['.litgravity', 'plans', 'evidence'])), now, before); } catch { return null; }
}

// ---- Q04 and X24: the humanizer's block rules over what a turn adds -----------------------------------------------

let rulesCache = null;
const humanizerRules = () => {
  rulesCache ??= parseRules(readFileSync(join(PLUGIN_ROOT, 'skills', 'lit-humanizer', 'rules.json'), 'utf8'));
  return rulesCache;
};

// The first block-severity finding in `text`, as "<rule>: \"<excerpt>\"", or null.
function blockFinding(text, file) {
  const hit = [...scanText(text, humanizerRules(), file), ...scanNegationClusters(text, file)].find((f) => f.severity === 'block');
  return hit ? `${hit.rule}: "${hit.excerpt.slice(0, 120)}"` : null;
}

const RESIDUE_TAIL = 'Rewrite that wording now if you wrote it; leave text the user wrote as it is.';

/**
 * X24: the report line for a Word, PowerPoint or PDF file a turn made, or null when it reads clean. `extract` is the
 * humanizer's own extractor; a file it cannot read is named as unchecked.
 */
export function artifactFinding(rel, bytes, extract = extractArtifactText) {
  let text;
  try { text = extract(extname(rel), bytes); } catch (error) { return `LitGravity draft residue: could not read ${rel} (${error.message}), so it was not checked; open it and read it before handing it over.`; }
  const hit = blockFinding(text, rel);
  return hit ? `LitGravity draft residue: ${rel} has wording a reader should not get (${hit}). ${RESIDUE_TAIL}` : null;
}

const OFFICE = /\.(?:docx|pptx|pdf)$/iu;
const OFFICE_MAX = 8 * 1024 * 1024;

// Q04 for prose files (added paragraphs only) and X24 for Office and PDF files the turn changed.
function residueProblem(payload, checked, now, before) {
  for (const rel of checked.filter((r) => PROSE_FILE.test(r))) {
    const text = now.prose[rel];
    if (typeof text !== 'string') continue;
    const old = new Set(paragraphs(before.prose?.[rel] ?? ''));
    const added = paragraphs(text).filter((p) => !old.has(p)).join('\n\n');
    const hit = added ? blockFinding(added, rel) : null;
    if (hit) return { kind: 'residue', message: `LitGravity draft residue: ${rel} has wording a reader should not get (${hit}). ${RESIDUE_TAIL}` };
  }
  for (const rel of checked.filter((r) => OFFICE.test(r)).slice(0, 3)) {
    let bytes;
    try {
      const abs = join(workspaceOf(payload), rel);
      if (!lstatSync(abs).isFile() || lstatSync(abs).size > OFFICE_MAX) continue;
      bytes = readFileSync(abs);
    } catch { continue; }
    const message = artifactFinding(rel, bytes);
    if (message) return { kind: 'residue', message };
  }
  return null;
}

export const BOUNDARY_HOLDS = 2;

// The report PostInvocation or Stop gives now, as {kind, message, count}, or null. Both share this record, so together they
// report at most BOUNDARY_HOLDS times per turn.
export function takeBoundaryReport(payload, state) {
  const fresh = readSession(payload) ?? state;
  const sameTurn = fresh.boundaryTurn === state.turnId;
  const used = sameTurn ? fresh.boundaryHolds ?? 0 : 0;
  if (used >= BOUNDARY_HOLDS) return null;
  const reported = sameTurn ? fresh.boundaryFiles ?? [] : [];
  const problem = boundaryProblem(payload, state.route, reported);
  if (!problem) return null;
  writeSession(payload, { ...fresh, boundaryTurn: state.turnId, boundaryHolds: used + 1, boundaryFiles: problem.files ?? reported });
  return { ...problem, count: used + 1 };
}
