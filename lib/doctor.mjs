import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { paths, destination } from './paths.mjs';
import { agy, agyVersion, validatePlugin, versionAtLeast } from './agy.mjs';
import { PLUGIN_DIR, destState, packageVersion, skillIds, agentNames } from './bundle.mjs';
import { describeSpawn, firstLine } from '../plugin/lib/host-exec.mjs';
import { HOST_TOOLS, hostToolOk } from './host-tools.mjs';
import { isOurs, replacedStatusLine, stripBom } from './statusline.mjs';
import { readAgentFileMode, ruleFileState } from './agent-file.mjs';
import { checkUpdate, isVersion } from './update-check.mjs';
import { SKILL_ROUTES, MOVED_SKILLS, EXTENSIONS_CLI, extensionLines } from '../plugin/hooks/lib/routes.mjs';
import { checkFindings, extensionPaths } from './extension-manager.mjs';
import { roundState } from './round-ends.mjs';
import { oldRuntimeDir } from '../plugin/hooks/lib/extensions.mjs';
import { hudForm, lastFailure, renderStatus } from '../plugin/hud/render.mjs';
import { autoHandoffOn } from '../plugin/hooks/lib/auto-handoff.mjs';
import { autoHandoffState, readUserAutoHandoff } from '../plugin/hooks/lib/context-pressure.mjs';
import { permissionAdvice } from './settings-command.mjs';
import { readSetting } from '../plugin/hooks/lib/settings.mjs';
import { officialBuild, readRunningPackage } from './official-build.mjs';
import { readAutoReceipt } from '../plugin/hooks/lib/auto-update.mjs';

// Hooks, rules and the first agy release that fires SessionStart. Probed on 1.4.3.
const MIN_AGY = '1.4.3';

// Scripts that ship inside skills and answer a cheap question about the machine or their own bundle. A bundle check
// that fails is a broken install (FAIL); a machine check that fails is only a missing tool (WARN).
const SKILL_SMOKES = [
  { label: 'handoff closure', skill: 'lit-handoff', args: ['scripts/verify-closure.mjs'], broken: true },
  { label: 'wikify script', skill: 'wikify', args: ['scripts/wikify-knowledge.mjs', '--help'], broken: true },
  { label: 'checker inventory', skill: 'lsp', args: ['scripts/diagnostics.mjs', '--tools'], broken: true },
  { label: 'browser tiers', skill: 'browser-drive', args: ['scripts/capability-probe.mjs'], broken: false, fix: 'install agent-browser, Playwright with a browser, or Chrome' },
];

const HOOK_SCRIPTS = ['session-start', 'pre-invocation', 'post-invocation', 'stop', 'pre-tool-use', 'post-tool-use'];

function hookEvents(dir) {
  try {
    const hooks = JSON.parse(readFileSync(join(dir, 'hooks.json'), 'utf8'));
    return [...new Set(Object.values(hooks).flatMap((spec) => Object.keys(spec).filter((k) => k !== 'enabled')))];
  } catch {
    return null;
  }
}

// Every hook answers one JSON object on stdin garbage; a missing or crashing script is how a half-copied install shows up.
function smoke(dir, env) {
  const bad = [];
  for (const name of HOOK_SCRIPTS) {
    const file = join(dir, 'hooks', `${name}.mjs`);
    if (!existsSync(file)) { bad.push(`${name} (missing)`); continue; }
    const r = spawnSync(process.execPath, [file], { cwd: dir, env, input: '{}', encoding: 'utf8', timeout: 10000 });
    let ok = r.status === 0;
    try { ok = ok && typeof JSON.parse(r.stdout) === 'object'; } catch { ok = false; }
    if (!ok) bad.push(`${name} (${describeSpawn(r)})`);
  }
  return bad;
}

function pluginListEntry(env) {
  const r = agy(env, ['plugin', 'list', '--json'], { timeoutMs: 30000 });
  const list = Array.isArray(r.json) ? r.json : r.json?.plugins;
  if (!Array.isArray(list)) return null;
  return list.find((x) => x && (x.name === 'litgravity' || x.id === 'litgravity')) ?? null;
}

// `banner` prints the LIT mark above the text report (never into --json); the CLI passes it.
export async function doctor({ env = process.env, flags = {}, cwd = process.cwd(), print = console.log, banner, tty = false, font = {} }) {
  const p = paths(env, cwd);
  const version = packageVersion();
  const checks = [];
  const add = (status, name, detail, fix) => checks.push({ status, name, detail, ...(fix ? { fix } : {}) });

  add(Number(process.versions.node.split('.')[0]) >= 20 ? 'PASS' : 'FAIL', 'node', `Node.js ${process.versions.node}${Number(process.versions.node.split('.')[0]) >= 20 ? '' : ' is too old; LitGravity needs 20 or newer'}`);

  const host = agyVersion(env);
  if (!host) add('FAIL', 'agy', 'not found on PATH', 'Install the Antigravity CLI (https://antigravity.google) and sign in once');
  else if (!versionAtLeast(host, MIN_AGY)) add('WARN', 'agy', `agy ${host} is older than ${MIN_AGY}, the build LitGravity was probed on (SessionStart hooks arrived there)`, 'agy update');
  else add('PASS', 'agy', `agy ${host}`);

  const found = [];
  for (const scope of ['user', 'project']) {
    const dest = destination(p, scope);
    const st = destState(dest);
    if (st.state === 'absent') {
      add('INFO', `plugin ${scope}`, `not installed at ${scope} scope (${dest})`);
      continue;
    }
    found.push({ scope, dest, st });
    if (st.state === 'owned') {
      // A mismatch names the older side: an old plugin is reinstalled from @latest; an old package is this command.
      const pluginOld = !versionAtLeast(st.version, version);
      if (st.version === version) add('PASS', `plugin ${scope}`, `LitGravity ${st.version} installed (${dest})`);
      else if (pluginOld) add('WARN', `plugin ${scope}`, `the installed plugin (${st.version}) is older than this package (${version})`, 'npx @litfamily/litgravity@latest install');
      else add('WARN', `plugin ${scope}`, `this package (${version}) is older than the installed plugin (${st.version}); run doctor from the latest package`, 'npx @litfamily/litgravity@latest doctor');
    } else if (st.state === 'modified') {
      add('WARN', `plugin ${scope}`, `LitGravity copy was edited after install (${st.detail})`);
    } else {
      add('FAIL', `plugin ${scope}`, `${st.state}: ${st.detail}`);
    }
  }
  // agy loads every folder in a plugins folder, so a LitGravity copy saved beside the plugin (the advice of releases up
  // to 0.1.9) runs as a second plugin with the old skills and hooks.
  for (const dest of [p.userPlugin, p.projectPlugin]) {
    let names = [];
    try { names = readdirSync(dirname(dest)); } catch { /* no plugins folder */ }
    for (const name of names.filter((n) => n.startsWith('litgravity') && n !== basename(dest))) {
      const stale = join(dirname(dest), name);
      const saved = join(p.data, 'saved');
      add('WARN', 'extra plugin', `${stale} sits in agy's plugins folder, so agy loads it as a second LitGravity`, `mkdir -p "${saved}" && mv "${stale}" "${join(saved, name)}"`);
    }
  }
  if (found.length === 0) add('FAIL', 'install', 'LitGravity is not installed', 'npx @litfamily/litgravity@latest install');
  if (found.length === 2) add('WARN', 'duplicate', 'a copy exists at both scopes; agy keeps one plugin per name and the hooks would load twice', 'npx @litfamily/litgravity uninstall --scope project --yes');
  add('INFO', 'install route', 'agy has no plugin marketplace; the installer is the only route');
  add('INFO', 'app surfaces', 'untested (agy remote-control and the Antigravity editor were not probed). Change options in a terminal: npx @litfamily/litgravity config');
  try {
    const official = officialBuild(readRunningPackage());
    add(official.warnings.length ? 'WARN' : 'PASS', 'official build', official.line);
    for (const warning of official.warnings) add('WARN', 'official build', warning);
  } catch (err) {
    add('WARN', 'official build', `OFFICIAL_BUILD: could not read this copy's package.json (${String(err?.message || err).replace(/[\u0000-\u001f\u007f-\u009f]/gu, ' ').slice(0, 120)})`);
  }
  const auto = readAutoReceipt(env);
  // A recorded version that is not newer than this package or an installed plugin is no advice: it is already there.
  const recordedNewer = (v) => isVersion(v) && !versionAtLeast(version, v) && found.every(({ st }) => !st.version || !versionAtLeast(st.version, v));
  if (auto?.status === 'available' && (recordedNewer(auto.version) || !isVersion(auto.version))) {
    // Receipt text is file content, so control bytes never reach the terminal raw.
    const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]/gu, ' ') : '');
    add('INFO', 'automatic update', `${clean(auto.version)} is recorded. ${clean(auto.why)} Fix: ${clean(auto.fix) || 'npx @litfamily/litgravity@latest install'}`);
  }

  const shipped = skillIds();
  const routeIds = new Set(SKILL_ROUTES.map((r) => r.id));
  const orphans = shipped.filter((id) => !routeIds.has(id));
  const pending = [...routeIds].filter((id) => !shipped.includes(id));

  for (const { scope, dest, st } of found) {
    if (!['owned', 'modified'].includes(st.state)) continue;
    if (host) {
      const v = validatePlugin(env, dest);
      if (!v.report) add('FAIL', `validate ${scope}`, `agy plugin validate printed no report: ${firstLine(v.raw.stderr || v.raw.stdout) || `exit ${v.raw.status}`}`);
      else if (v.errors.length) add('FAIL', `validate ${scope}`, `agy plugin validate: ${v.errors.map((e) => `${e.file ?? 'plugin'}: ${e.message}`).join('; ')}`);
      else add(v.warnings.length ? 'WARN' : 'PASS', `validate ${scope}`, `agy plugin validate: 0 errors, ${v.warnings.length} warnings${v.warnings.length ? ` (${v.warnings.map((w) => w.message).join('; ')})` : ''}`);
    }
    const events = hookEvents(dest);
    add(events && events.length ? 'PASS' : 'FAIL', 'hooks', events ? events.join(', ') : `${dest}/hooks.json is missing or unreadable`);
    const bad = smoke(dest, env);
    add(bad.length ? 'FAIL' : 'PASS', 'hook smoke', bad.length ? `no clean JSON answer from: ${bad.join(', ')}` : `${HOOK_SCRIPTS.length} hook scripts answered`);
    const have = skillIds(dest);
    const missing = shipped.filter((id) => !have.includes(id));
    add(missing.length ? 'FAIL' : 'PASS', 'skills', missing.length ? `${shipped.length} shipped, missing from the installed copy: ${missing.join(', ')}` : `${shipped.length} shipped, all present in the installed copy`);
    const agents = agentNames(dest);
    const wantAgents = agentNames();
    const lostAgents = wantAgents.filter((a) => !agents.includes(a));
    add(lostAgents.length ? 'FAIL' : 'PASS', 'agents', lostAgents.length ? `missing: ${lostAgents.join(', ')}` : `${agents.length} agents${agents.length ? `: ${agents.join(', ')}` : ''}`);
    add(existsSync(join(dest, 'rules', 'AGENTS.md')) ? 'PASS' : 'FAIL', 'rules', existsSync(join(dest, 'rules', 'AGENTS.md')) ? 'rules/AGENTS.md present' : 'rules/AGENTS.md is missing');
    break;
  }
  const agentMode = readAgentFileMode({ env, configFile: p.litgravityConfig });
  if (agentMode === 'off') {
    add('INFO', 'agent file', 'off (turn it back on with `npx @litfamily/litgravity config agentFile on`)');
  } else {
    const agentState = ruleFileState({ path: p.geminiRulesFile, version });
    if (agentState.startsWith('present')) add('PASS', 'agent file', `${agentState} (${p.geminiRulesFile})`);
    else if (agentState.startsWith('stale')) add('WARN', 'agent file', `${agentState}; the installed agent file is older than the latest release`, 'npx @litfamily/litgravity@latest install --yes');
    else if (agentState === 'absent') {
      add(found.length ? 'WARN' : 'INFO', 'agent file', `not set (a user-scope install adds ${p.geminiRulesFile})`, found.length ? 'npx @litfamily/litgravity@latest install --yes' : undefined);
    } else add('WARN', 'agent file', `${agentState}: ${p.geminiRulesFile} holds text LitGravity did not write`, 'move it aside, then run: npx @litfamily/litgravity@latest install --yes');
  }
  // C14: the permission mode is advice only; doctor names it.
  add('INFO', 'permission mode', permissionAdvice(readSetting('permissionMode', env)));
  add(orphans.length ? 'FAIL' : 'PASS', 'routes', orphans.length ? `skills with no route: ${orphans.join(', ')}` : `every shipped skill has a route (${routeIds.size} routes)`);
  if (pending.length) add('INFO', 'pending skills', `${pending.length} routed skills are not shipped yet: ${pending.join(', ')}`);
  // D10: say what the host cannot do, and why, where the person looks.
  const HOST_LIMIT = 'agy has no compaction event and lets no plugin compact a conversation or type a prompt, so LitGravity cannot compact this conversation or start the next one; an open start-work run or goal goes on through the Stop hold in the same conversation, and a new conversation opens with the note and picks the work up only after you ask';
  add('INFO', 'auto handoff', autoHandoffOn(env)
    ? `on: Stop saves .litgravity/handoff/auto.md at every turn end of a lit conversation; ${HOST_LIMIT}`
    : `off (LITGRAVITY_AUTO_HANDOFF=0): no note is saved and a new conversation is only pointed at .litgravity/handoff/latest.md; ${HOST_LIMIT}`);

  // The context percent at which the first turn end writes the handoff, and where the value comes from.
  const hand = autoHandoffState(cwd, env);
  const handFrom = { env: 'LITGRAVITY_AUTO_HANDOFF=0', project: "this folder's lit-handoff auto setting", user: 'your default from install', default: 'not set' }[hand.source];
  if (hand.state === 'invalid') add('WARN', 'handoff threshold', "this folder's auto-handoff setting is damaged, so it counts as off", 'type `lit-handoff auto on <percent>` or `lit-handoff auto off` in a conversation here');
  else add('INFO', 'handoff threshold', `${hand.state === 'on' ? `${hand.percent}%` : 'off'} (${handFrom}); change it with \`npx @litfamily/litgravity@latest update --auto-handoff <1-99|off>\``);
  if (readUserAutoHandoff(env).state === 'invalid') add('WARN', 'handoff default', `${p.litgravityConfig} holds a bad autoHandoffDefault, a symlink or a file that is too large, so it is ignored`, 'fix or remove the autoHandoffDefault line in that file, or run the install again with --auto-handoff <1-99|off> after moving the file aside');

  if (host && found.length) {
    const entry = pluginListEntry(env);
    if (entry && entry.enabled === false) add('FAIL', 'enabled', 'litgravity is disabled in agy', 'agy plugin enable litgravity');
  }

  const moved = Object.entries(MOVED_SKILLS);
  if (moved.length) {
    add('INFO', 'moved skills', `${moved.length} are pointer stubs here; the skills are LitFamily extensions in wjgoarxiv-skills: ${moved.map(([id, family]) => `${id} (${family})`).join(', ')}`, [`${EXTENSIONS_CLI} install <id>   (shows its plan, then asks y/N in a terminal; --yes skips the question)`, 'or by hand, the same four steps:', ...extensionLines('<id>')].join('\n'));
    const ep = extensionPaths(env, cwd);
    const findings = checkFindings(ep);
    const actions = findings.filter((f) => f.level === 'action');
    const installed = Object.keys(MOVED_SKILLS).filter((id) => ['user', 'project'].some((s) => existsSync(join(ep.roots[s], id, '.litfamily-extension.json'))));
    add(actions.length ? 'WARN' : 'PASS', 'extensions', actions.length
      ? `${actions.length} thing${actions.length === 1 ? '' : 's'} to look at: ${actions.map((f) => f.text).join('; ')}`
      : `${installed.length} of ${moved.length} installed with a receipt; no duplicate or unreceipted copy`, `${EXTENSIONS_CLI} check`);
  }
  const runtime = oldRuntimeDir(p.data);
  if (existsSync(runtime)) {
    add('INFO', 'old engines', `${runtime} holds engines cached by LitGravity 0.1.8 or earlier; nothing reads it now and the LitFamily extensions keep their own cache`, `rm -rf "${runtime}"`);
  }
  if (!env.LITGRAVITY_SKIP_HOST_TOOLS) {
    for (const t of HOST_TOOLS) {
      const ok = hostToolOk(t, { env });
      add(ok ? 'PASS' : 'INFO', t.label, ok ? 'found' : `not found (used by ${t.skills})`, ok ? undefined : t.fix);
    }
  }
  if (!env.LITGRAVITY_SKIP_HOST_TOOLS) {
    for (const s of SKILL_SMOKES) {
      const script = join(PLUGIN_DIR, 'skills', s.skill, s.args[0]);
      if (!existsSync(script)) { add('FAIL', s.label, `${s.skill}/${s.args[0]} is missing from the package`); continue; }
      const r = spawnSync(process.execPath, [script, ...s.args.slice(1)], { cwd: dirname(script), env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000, encoding: 'utf8' });
      const ok = r.status === 0;
      add(ok ? 'PASS' : s.broken ? 'FAIL' : 'WARN', s.label, ok ? `${s.skill} answered` : `${s.skill}/${s.args.join(' ')} failed (${describeSpawn(r, { tail: 160 })})`, ok ? undefined : s.fix);
    }
  }
  const NOT_SET = 'not set: agy never runs the LitGravity status line script until `install --scope user --status-line` writes the setting';
  try {
    const settings = JSON.parse(stripBom(readFileSync(p.agySettings, 'utf8')));
    const replaced = replacedStatusLine(p);
    add('INFO', 'status line', isOurs(settings.statusLine)
      ? `the LitGravity status line is set${replaced ? ` (it replaced ${String(replaced.command ?? 'a custom one').slice(0, 60)}; uninstall puts that back)` : ''}`
      : NOT_SET);
  } catch {
    add('INFO', 'status line', NOT_SET);
  }
  // Which form this terminal gets and why, and whether drawing works: the row itself never carries a reason.
  const cols = Number(env.COLUMNS) || process.stdout.columns || null;
  const lines = Number(env.LINES) || process.stdout.rows || null;
  const form = hudForm({ env, width: cols, rows: lines });
  add('INFO', 'status line form', form.form === 'card'
    ? `the framed card in this terminal (${cols}x${lines ?? '?'}, ${form.depth === 'truecolor' ? 'truecolor' : '256 colours'})`
    : `the one row in this terminal: ${form.reason}`);
  let drawError = null;
  try {
    renderStatus({ model: { display_name: 'Gemini 3.8 Flash (Medium)' }, context_window: { used_percentage: 12, context_window_size: 1048576 }, terminal_width: 120 }, { env, columns: 120, rows: 40, persist: false });
  } catch (err) {
    drawError = err;
  }
  const failed = lastFailure(env);
  if (drawError) add('WARN', 'status line draws', `drawing a sample payload throws (${String(drawError.message).slice(0, 120)}): agy would show the brand alone, because the script prints it and exits 0 so agy does not switch the status line off`, 'reinstall: npx @litfamily/litgravity@latest install --scope user --status-line');
  else if (failed) add('WARN', 'status line draws', `a sample payload draws, but the script failed in agy at ${new Date(failed.at).toISOString()} (${failed.message}) and printed the brand alone; the script prints it and exits 0 so agy does not switch the status line off`);
  else add('PASS', 'status line draws', 'a sample payload draws; no drawing failure is recorded');
  if (!flags.offline) {
    const u = await checkUpdate(env);
    if (u.latest && !versionAtLeast(version, u.latest)) add('INFO', 'update', `npm has ${u.latest}, newer than this package (${version})`, 'npx @litfamily/litgravity@latest install');
  }

  const ends = roundState({ env, p, tty, font });
  const count = (s) => checks.filter((c) => c.status === s).length;
  const summary = { pass: count('PASS'), warn: count('WARN'), fail: count('FAIL'), info: count('INFO') };
  if (flags.json) {
    print(JSON.stringify({ product: 'litgravity', version, host: host ? `agy ${host}` : null, checks, summary, roundEnds: ends, skills: shipped, agents: agentNames(), routes: SKILL_ROUTES.map((r) => r.id) }, null, 2));
    return summary.fail ? 1 : 0;
  }
  banner?.();
  print(`LitGravity ${version} doctor`);
  for (const c of checks) {
    print(`${c.status} ${c.name} — ${c.detail}`);
    if (c.fix && c.status !== 'PASS') print(`     fix: ${c.fix.replaceAll('\n', '\n          ')}`);
  }
  print('');
  print(`ROUND_ENDS: ${ends}`);
  print(summary.fail ? `LitGravity: ${summary.fail} problem${summary.fail === 1 ? '' : 's'} found, ${summary.warn} warning${summary.warn === 1 ? '' : 's'}.` : `LitGravity: ready${summary.warn ? `, ${summary.warn} warning${summary.warn === 1 ? '' : 's'}` : ''}.`);
  return summary.fail ? 1 : 0;
}
