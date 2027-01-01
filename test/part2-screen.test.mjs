import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, ROOT, PLUGIN } from './helpers.mjs';
import { scene } from './hud-states.mjs';
import { colorDepth, hudForm, renderStatus, summarizeTurnUsage } from '../plugin/hud/render.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { waitingReason } from '../plugin/hooks/lib/rewind/transcripts.mjs';
import { recordInvite } from '../plugin/hooks/lib/invite.mjs';
import { paths } from '../lib/paths.mjs';

const CLI = join(ROOT, 'bin', 'litgravity.mjs');
const strip = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
const runCli = (env, cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { env: { ...env, NO_COLOR: '1', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8', TERM: 'xterm-256color' }, cwd, encoding: 'utf8' });

// --- H01: 5h and weekly limits side by side, run-out estimate, last prompt ---

test('H01 5h and weekly limits side by side, run-out warning when pace exceeds reset, none when calm, and clipped last prompt', () => {
  const s = scene('working');
  s.payload.context_window = { used_percentage: 40, context_window_size: 1_000_000 };
  // 5h at 80% used (20% remaining) after 1h elapsed (4h = 14400s until reset) -> runs out in ~15m (<1h) -> warning
  // weekly at 60% used (40% remaining) with 4d left -> lasts to reset
  s.payload.quota = {
    'gemini-5h': { remaining_percentage: 20, reset_in_seconds: 4 * 3600 },
    'gemini-weekly': { remaining_percentage: 40, reset_in_seconds: 4 * 86400 },
  };
  s.payload.last_prompt = `fix the bug \u001b[31mnow\u001b[0m ${'x'.repeat(300)}`;
  const card = strip(s.draw(160));
  assert.match(card, /40%.*1m/u);
  assert.match(card, /5h 80%/u);
  assert.match(card, /1w 60%/u);
  assert.match(card, /out (?:<1h|~\d+(?:h|d))/u);
  assert.doesNotMatch(card, /\u001b/u);

  // Calm 5h: 10% used after 4h elapsed (1h left) -> no run-out warning
  s.payload.quota = {
    'gemini-5h': { remaining_percentage: 90, reset_in_seconds: 3600 },
    'gemini-weekly': { remaining_percentage: 80, reset_in_seconds: 5 * 86400 },
  };
  const calm = strip(s.draw(160));
  assert.match(calm, /5h 10%/u);
  assert.match(calm, /1w 20%/u);
  assert.doesNotMatch(calm, /\bout (?:<1h|~\d+(?:h|d))/u);

  // Must-never: no quota fields -> no 5h/1w segment, no placeholder
  delete s.payload.quota;
  const noQuota = strip(s.draw(160));
  assert.doesNotMatch(noQuota, /\b5h\b|\b1w\b|quota/u);

  // One-row status line also shows 5h, 1w and clipped last prompt without control bytes
  s.payload.quota = {
    'gemini-5h': { remaining_percentage: 20, reset_in_seconds: 4 * 3600 },
    'gemini-weekly': { remaining_percentage: 40, reset_in_seconds: 4 * 86400 },
  };
  const row = strip(renderStatus(s.payload, { env: { ...s.env, NO_COLOR: '1', LANG: 'en_US.UTF-8', TERM: 'xterm-256color' }, width: 240, now: s.now }));
  assert.match(row, /5h 80%.*1w 60%/u);
  assert.match(row, /fix the bug/u);
  assert.ok(row.length <= 240);
});

// --- H03: Turn weight and cache rate ---

test('H03 turn weight and cache rate: computed from host usage, hidden when zero, no cache % when host sends no cache fields', () => {
  const both = summarizeTurnUsage([
    { input_tokens: 1000, cache_creation_input_tokens: 200, cache_read_input_tokens: 8000 },
    { input_tokens: 500, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000 },
  ]);
  assert.equal(both.text, 'turn +1.7k · cache 91%');

  assert.equal(summarizeTurnUsage([]), null);
  assert.equal(summarizeTurnUsage([{ input_tokens: -5, cache_read_input_tokens: 'bad' }]), null);

  // Must-never: usage without any cache field -> turn weight only, no cache figure
  const noCache = summarizeTurnUsage([{ input_tokens: 950 }]);
  assert.equal(noCache.text, 'turn +950');
  assert.doesNotMatch(noCache.text, /cache/u);

  // Drawn on card bottom edge
  const s = scene('working');
  s.payload.turn_usage = [
    { input_tokens: 1000, cache_creation_input_tokens: 200, cache_read_input_tokens: 8000 },
    { input_tokens: 500, cache_creation_input_tokens: 0, cache_read_input_tokens: 9000 },
  ];
  assert.match(strip(s.draw(160)), /turn \+1\.7k · cache 91%/u);
});

// --- H04 & X34: accent, appearance, motion settings; LITGRAVITY_HUD_COLOR_DEPTH; non-UTF-8 locale ---

test('H04 X34 motion, accent and appearance settings work via config and env; colorDepth honours LITGRAVITY_HUD_COLOR_DEPTH and non-UTF-8 locale', () => {
  const { env } = sandbox();
  const ws = workspace();

  // C15 config accepts motion, accent, appearance
  assert.equal(runCli(env, ws.dir, 'config', 'motion', 'off').status, 0);
  assert.equal(runCli(env, ws.dir, 'config', 'accent', 'cyan').status, 0);
  assert.equal(runCli(env, ws.dir, 'config', 'appearance', 'light').status, 0);
  assert.equal(runCli(env, ws.dir, 'config', 'motion', 'bogus').status, 64);

  // motion off holds the card frame still
  const s = scene('working');
  runCli(s.env, s.ws, 'config', 'motion', 'off');
  const hud = { ...s.env, COLORTERM: 'truecolor', LITGRAVITY_HUD_GLYPHS: 'auto', KITTY_WINDOW_ID: '1', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' };
  const f1 = renderStatus(s.payload, { env: hud, width: 120, rows: 40, now: 1_000_000 });
  const f2 = renderStatus(s.payload, { env: hud, width: 120, rows: 40, now: 1_000_000 + 37_777 });
  assert.equal(f1, f2, 'motion off keeps the card still');

  // appearance light forces row form even without COLORFGBG
  assert.equal(hudForm({ env: { ...hud, LITGRAVITY_HUD_APPEARANCE: 'light' }, width: 120, rows: 40 }).form, 'row');

  // X34: LITGRAVITY_HUD_COLOR_DEPTH forces depth
  assert.equal(colorDepth({ COLORTERM: 'truecolor', TERM: 'xterm-256color', LITGRAVITY_HUD_COLOR_DEPTH: '16', LANG: 'en_US.UTF-8' }), '16');
  assert.equal(colorDepth({ TERM: 'xterm-256color', LANG: 'en_US.UTF-8' }), '256');
  assert.equal(colorDepth({ COLORTERM: 'truecolor', NO_COLOR: '1', LANG: 'en_US.UTF-8' }), 'plain');
  assert.equal(colorDepth({ COLORTERM: 'truecolor', TERM: 'dumb', LANG: 'en_US.UTF-8' }), 'plain');
  // Non-UTF-8 locale triggers plain output, even when a depth is forced
  assert.equal(colorDepth({ COLORTERM: 'truecolor', TERM: 'xterm-256color', LC_ALL: 'C' }), 'plain');
  assert.equal(colorDepth({ COLORTERM: 'truecolor', TERM: 'xterm-256color', LITGRAVITY_HUD_COLOR_DEPTH: 'truecolor', LC_ALL: 'C' }), 'plain');
  const plain = renderStatus(s.payload, { env: { ...s.env, COLORTERM: 'truecolor', NO_COLOR: '1', LANG: 'en_US.UTF-8' }, width: 120, rows: 40, now: s.now });
  assert.doesNotMatch(plain, /\u001b/u, 'NO_COLOR emits zero escape bytes');
  const forcedLocale = renderStatus(s.payload, { env: { ...s.env, COLORTERM: 'truecolor', TERM: 'xterm-256color', LITGRAVITY_HUD_COLOR_DEPTH: 'truecolor', LC_ALL: 'C', LANG: 'C' }, width: 120, rows: 40, now: s.now });
  assert.doesNotMatch(forcedLocale, /\u001b/u, 'a non-UTF-8 locale emits zero escape bytes even when depth is forced');
});

// --- C05: Club look on the card ---

test('C05 recorded invite switches card to club look (gold); config club off hides it while keeping invite.json', () => {
  const s = scene('working');
  const before = s.draw(120);
  const res = recordInvite('@alice', { env: s.env });
  assert.equal(res.status, 'recorded');
  const withClub = s.draw(120);
  assert.notEqual(withClub, before, 'club look changes the card colours');
  assert.match(strip(withClub), /club/u);

  // config club off hides the club look without removing the record
  assert.equal(runCli(s.env, s.ws, 'config', 'club', 'off').status, 0);
  const hidden = s.draw(120);
  assert.doesNotMatch(strip(hidden), /club/u);
});

// --- H07: Output styles (ELI5 English + Korean) ---

test('H07 output style setting (default|eli5|eli5-ko) injects style guidance in SessionStart only when non-default', () => {
  const { env } = sandbox();
  const ws = workspace();
  const hook = join(PLUGIN, 'hooks', 'session-start.mjs');
  const callHook = () => {
    const r = spawnSync(process.execPath, [hook], {
      input: JSON.stringify({ conversationId: 'conv-style', workspacePaths: [ws.dir] }),
      env: { ...env, LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout).injectSteps?.[0]?.systemMessage?.systemMessage ?? '';
  };

  // Default: no ELI5 style injected
  const def = callHook();
  assert.doesNotMatch(def, /ELI5|Output style/u);

  // eli5 (English)
  assert.equal(runCli(env, ws.dir, 'config', 'style', 'eli5').status, 0);
  const en = callHook();
  assert.match(en, /ELI5/u);

  // eli5-ko (Korean)
  assert.equal(runCli(env, ws.dir, 'config', 'style', 'eli5-ko').status, 0);
  const ko = callHook();
  assert.match(ko, /한국어|쉽게/u);
});

// --- H08: WAITING-ON-USER rows and parked steps on the card ---

test('H08 parked steps with open row show "<n> parked" without YOUR TURN; all blocked + runnable shows approval needed; all blocked + none runnable shows waiting on you; WAITING-ON-USER reply triggers YOUR TURN', () => {
  // 1. Run with 2 parked steps and an open next task -> "2 parked", NO YOUR TURN (must-never)
  const s1 = scene('plan');
  const runFile = sessionPath(s1.ws, 'conv-states', s1.env).replace(/\.json$/u, '.run.json');
  writeFileSync(runFile, JSON.stringify({
    plan: 'plans/demo.md',
    parked: [
      { id: 1, tier: 'B', command: 'npm run deploy', parkedAt: new Date(s1.now - 10_000).toISOString() },
      { id: 2, tier: 'B', command: 'rm -rf dist', parkedAt: new Date(s1.now - 5_000).toISOString() },
    ],
  }));
  const c1 = strip(s1.draw(120));
  assert.match(c1, /2 parked/u);
  assert.doesNotMatch(c1, /YOUR TURN|waiting on you/u);

  // 2. Every open task BLOCKED, one runnable parked step -> paused · approval needed
  writeFileSync(join(s1.ws, 'plans', 'demo.md'), '# Demo\n\n- [x] 1. Done\n- [ ] 2. BLOCKED: needs deploy\n');
  const c2 = strip(s1.draw(120));
  assert.match(c2, /paused · approval needed/u);

  // 3. Every open task BLOCKED, nothing runnable -> paused · waiting on you + YOUR TURN
  writeFileSync(runFile, JSON.stringify({ plan: 'plans/demo.md', parked: [] }));
  const c3 = strip(s1.draw(120));
  assert.match(c3, /paused · waiting on you/u);
  assert.match(c3, /YOUR TURN/u);

  // 3b. The mark on the line below its row, as start-work writes it, says the same; one open row without it does not
  writeFileSync(join(s1.ws, 'plans', 'demo.md'), '# Demo\n\n- [x] 1. Done\n- [ ] 2. Ship it\n  BLOCKED: needs deploy\n- [ ] 3. Tell them\n  BLOCKED: needs row 2\n');
  assert.match(strip(s1.draw(120)), /YOUR TURN.*paused · waiting on you/su);
  writeFileSync(join(s1.ws, 'plans', 'demo.md'), '# Demo\n\n- [x] 1. Done\n- [ ] 2. Ship it\n  BLOCKED: needs deploy\n- [ ] 3. Tell them\n');
  assert.doesNotMatch(strip(s1.draw(120)), /YOUR TURN|waiting on you/u);

  // 4. Reply opening WAITING-ON-USER: is read as waiting
  const reason = waitingReason([{ type: 'PLANNER_RESPONSE', content: 'WAITING-ON-USER: pick the database engine' }]);
  assert.ok(reason, 'WAITING-ON-USER triggers waitingReason');

  // 5. Open rows finished and the parked list cleared -> the running stage, no YOUR TURN
  writeFileSync(join(s1.ws, 'plans', 'demo.md'), '# Demo\n\n- [x] 1. Done\n- [x] 2. Done\n');
  writeFileSync(runFile, JSON.stringify({ plan: 'plans/demo.md', parked: [] }));
  const c5 = strip(s1.draw(120));
  assert.doesNotMatch(c5, /paused ·|YOUR TURN|parked/u);
});

// --- H06: no host notification channel; YOUR TURN is the notice ---

test('H06 notice cannot be set and a waiting card says YOUR TURN instead of a notification', () => {
  const { env, home } = sandbox();
  const ws = workspace();
  const denied = runCli(env, ws.dir, 'config', 'notice', 'finish');
  assert.equal(denied.status, 64);
  assert.match(denied.stdout, /host-no/u);
  assert.equal(existsSync(paths(env).litgravityConfig), false, 'a refused notice write creates no config');
  assert.equal(existsSync(join(home, '.gemini')), false, 'notice writes no agy settings');

  const s = scene('turn');
  assert.match(strip(s.draw(120)), /YOUR TURN/u);
});

// --- X33: documented safe form is the terminal look; no app theme ---

test('X33 look still holds the terminal card, look off is the one row, and neither writes an agy theme', () => {
  const s = scene('working');
  const agySettings = join(s.env.HOME, '.gemini', 'antigravity-cli', 'settings.json');
  const hud = { ...s.env, COLORTERM: 'truecolor', LITGRAVITY_HUD_GLYPHS: 'auto', KITTY_WINDOW_ID: '1', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' };
  assert.equal(runCli(s.env, s.ws, 'config', 'look', 'still').status, 0);
  const held = renderStatus(s.payload, { env: hud, width: 120, rows: 40, now: 1_000_000 });
  const later = renderStatus(s.payload, { env: hud, width: 120, rows: 40, now: 1_000_000 + 37_777 });
  assert.equal(held, later, 'look still draws the card once');
  assert.match(held, /╭/u);
  assert.equal(existsSync(agySettings), false);

  assert.equal(runCli(s.env, s.ws, 'config', 'look', 'off').status, 0);
  assert.equal(hudForm({ env: hud, width: 120, rows: 40 }).form, 'row');
  const row = renderStatus(s.payload, { env: hud, width: 120, rows: 40, now: s.now });
  assert.doesNotMatch(row, /╭/u);
  assert.equal(existsSync(agySettings), false);
});

// --- X27: Helper silent for 10+ minutes turns amber: quiet for <N>m ---

test('X27 helper silent >= 10 minutes turns amber with "quiet for 12m" and clears on fresh activity', () => {
  const s = scene('lanes');
  const laneFile = sessionPath(s.ws, 'conv-states', s.env).replace(/\.json$/u, '.lanes.json');
  writeFileSync(laneFile, JSON.stringify([
    { name: 'lit-executor', status: 'active', steps: 1, at: new Date(s.now - 12 * 60_000).toISOString() },
    { name: 'lit-verifier', status: 'active', steps: 2, at: new Date(s.now - 30_000).toISOString() },
  ]));
  const raw = s.draw(120);
  const plain = strip(raw);
  assert.match(plain, /lit-executor.*quiet for 12m/u);
  assert.match(plain, /wake it\?/u);
  assert.match(raw, /38;2;255;176;32/u, 'quiet helper row uses amber');

  // Fresh activity clears the quiet mark
  writeFileSync(laneFile, JSON.stringify([
    { name: 'lit-executor', status: 'active', steps: 2, at: new Date(s.now - 5_000).toISOString() },
  ]));
  assert.doesNotMatch(strip(s.draw(120)), /quiet for/u);
});

// --- X28: litgravity evidence view (criteria, lanes, gates; read-only) ---

test('X28 litgravity evidence shows criteria, lanes (with quiet warning) and gates, is read-only, and handles empty state', () => {
  const s = scene('working');
  const laneFile = sessionPath(s.ws, 'conv-states', s.env).replace(/\.json$/u, '.lanes.json');
  writeFileSync(laneFile, JSON.stringify([
    { name: 'lit-executor', status: 'active', steps: 1, at: new Date(s.now - 12 * 60_000).toISOString() },
    { name: 'lit-verifier', status: 'active', steps: 2, at: new Date(s.now - 30_000).toISOString() },
  ]));
  const qualFile = sessionPath(s.ws, 'conv-states', s.env).replace(/\.json$/u, '.quality.json');
  writeFileSync(qualFile, JSON.stringify({ receiptOutcome: 'shadow: npm test not run since last edit', probeOutcome: 'clean' }));

  writeFileSync(join(s.ws, '.litgravity', 'goals', 'g1.json'), JSON.stringify({
    goal: 'ship',
    conversation_id: 'conv-states',
    criteria: [
      { id: 'c1', status: 'pass', text: 'builds', evidence: ['npm test'] },
      { id: 'c2', status: 'pass', text: 'docs', evidence: ['readme'] },
      { id: 'c3', status: 'open', text: 'ship' },
    ],
  }));
  const mtimeBefore = statSync(qualFile).mtimeMs;
  const r = runCli(s.env, s.ws, 'evidence', '--session', 'conv-states');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Criteria/iu);
  assert.match(r.stdout, /c1 \[pass\] builds — npm test/u);
  assert.match(r.stdout, /c2 \[pass\] docs — readme/u);
  assert.match(r.stdout, /c3 \[open\] ship/u);
  assert.match(r.stdout, /Lanes/iu);
  assert.match(r.stdout, /lit-executor.*quiet for 12m/u);
  assert.match(r.stdout, /lit-verifier/u);
  assert.doesNotMatch(r.stdout, /lit-verifier[^\n]*quiet/u, 'a fresh lane prints no quiet text');
  assert.doesNotMatch(r.stdout, /undefinedm/u);
  assert.match(r.stdout, /Gates/iu);
  assert.match(r.stdout, /receipt/iu);
  assert.equal(statSync(qualFile).mtimeMs, mtimeBefore, 'evidence view is strictly read-only');

  // Empty workspace: no goal, no run -> each section says empty, exit 0
  const empty = workspace();
  const re = runCli(s.env, empty.dir, 'evidence');
  assert.equal(re.status, 0, re.stderr);
  assert.match(re.stdout, /Criteria/iu);
  assert.match(re.stdout, /\(empty — no open goal\)/u);
  assert.match(re.stdout, /Lanes/iu);
  assert.match(re.stdout, /\(empty — no helper lanes\)/u);
  assert.match(re.stdout, /Gates/iu);
  assert.match(re.stdout, /\(empty — no gate outcomes recorded\)/u);
});

// --- X30: Card says `restart to <version>` when a newer install is on disk ---

test('X30 card shows amber "restart to <version>" only when installed version on disk is newer than loaded', () => {
  const s = scene('working');
  const p = paths(s.env, s.ws);
  mkdirSync(p.userPlugin, { recursive: true });
  const manifest = join(p.userPlugin, 'plugin.json');

  // Newer installed version
  writeFileSync(manifest, JSON.stringify({ name: 'litgravity', version: '9.9.9' }));
  assert.match(strip(s.draw(140)), /restart to 9\.9\.9/u);

  // Older installed version (rollback) -> must-never: no chip
  writeFileSync(manifest, JSON.stringify({ name: 'litgravity', version: '0.0.1' }));
  assert.doesNotMatch(strip(s.draw(140)), /restart to/u);

  // Equal to the loaded plugin version -> no chip
  const loaded = JSON.parse(readFileSync(join(PLUGIN, 'plugin.json'), 'utf8')).version;
  writeFileSync(manifest, JSON.stringify({ name: 'litgravity', version: loaded }));
  assert.doesNotMatch(strip(s.draw(140)), /restart to/u);

  // Unparseable version -> no chip, no error
  writeFileSync(manifest, JSON.stringify({ name: 'litgravity', version: 'not-a-semver' }));
  assert.doesNotMatch(strip(s.draw(140)), /restart to/u);
});

// --- X31: Status line shows `handoff@65%` when on, `handoff ⚠` when invalid ---

test('X31 status line shows handoff@65% when auto-handoff is on and handoff ⚠ when setting is invalid', () => {
  const s = scene('working');
  const file = join(dirname(sessionPath(s.ws, 'probe', s.env)), 'auto-handoff.json');
  mkdirSync(dirname(file), { recursive: true });

  writeFileSync(file, JSON.stringify({ percent: 65, compact: false, spent: {} }));
  const onRow = strip(renderStatus(s.payload, { env: { ...s.env, NO_COLOR: '1', LANG: 'en_US.UTF-8', TERM: 'xterm-256color' }, width: 200, now: s.now }));
  assert.match(onRow, /handoff@65%/u);
  assert.match(strip(s.draw(160)), /handoff@65%/u);

  // Invalid percent (150) -> handoff ⚠
  writeFileSync(file, JSON.stringify({ percent: 150, compact: false, spent: {} }));
  const badRow = strip(renderStatus(s.payload, { env: { ...s.env, NO_COLOR: '1', LANG: 'en_US.UTF-8', TERM: 'xterm-256color' }, width: 200, now: s.now }));
  assert.match(badRow, /handoff ⚠/u);
  assert.match(strip(s.draw(160)), /handoff ⚠/u);
});

test('X28 evidence blanks control bytes in criteria, evidence and lane fields', () => {
  const s = scene('working');
  const id = 'conv-clip';
  const sessionFile = sessionPath(s.ws, id, s.env);
  mkdirSync(dirname(sessionFile), { recursive: true });
  writeFileSync(sessionFile, JSON.stringify({ goalPath: '.litgravity/goals/g1.json' }));
  mkdirSync(join(s.ws, '.litgravity', 'goals'), { recursive: true });
  writeFileSync(join(s.ws, '.litgravity', 'goals', 'g1.json'), JSON.stringify({
    goal: 'ship',
    conversation_id: id,
    criteria: [{ id: 'c1', status: 'open', text: 'line\u001b[31mred\nmore', evidence: ['ok\u0007'] }],
  }));
  writeFileSync(sessionFile.replace(/\.json$/u, '.lanes.json'), JSON.stringify([
    { name: 'lane\u001b[2J', status: 'active', steps: 0, at: new Date().toISOString() },
  ]));
  const r = runCli(s.env, s.ws, 'evidence', '--session', id);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /\u001b/u);
  assert.doesNotMatch(r.stdout, /\u0007/u);
  assert.match(r.stdout, /line \[31mred more — ok/u);
  assert.match(r.stdout, /lane \[2J  active/u);
  assert.doesNotMatch(r.stdout, /red\nmore/u);
});

test('X30 an older first candidate does not hide a newer install', () => {
  const s = scene('working');
  const wsManifest = join(s.ws, '.agents', 'plugins', 'litgravity', 'plugin.json');
  const homeManifest = join(s.env.HOME, '.gemini', 'config', 'plugins', 'litgravity', 'plugin.json');
  mkdirSync(dirname(wsManifest), { recursive: true });
  mkdirSync(dirname(homeManifest), { recursive: true });
  writeFileSync(wsManifest, JSON.stringify({ version: '0.0.1' }));
  writeFileSync(homeManifest, JSON.stringify({ version: '9.9.9' }));
  assert.match(strip(s.draw(140)), /restart to 9\.9\.9/u);
  writeFileSync(wsManifest, JSON.stringify({ version: '9.9.9' }));
  writeFileSync(homeManifest, JSON.stringify({ version: '0.0.1' }));
  assert.match(strip(s.draw(140)), /restart to 9\.9\.9/u);
});

test('both run-out warnings stay visible when the 5h and weekly windows both run out', () => {
  const s = scene('working');
  s.payload.quota = {
    'gemini-5h': { remaining_fraction: 0.10, reset_in_seconds: 3600 },
    'gemini-weekly': { remaining_fraction: 0.20, reset_in_seconds: 172800 },
  };
  const card = strip(s.draw(200));
  assert.match(card, /out <1h/u);
  assert.match(card, /out ~1d/u);
  const row = strip(s.draw(240, { rows: 8 }));
  assert.match(row, /out <1h/u);
  assert.match(row, /out ~1d/u);
});
