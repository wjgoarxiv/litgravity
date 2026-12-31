// C15: `litgravity config` lists every LitGravity setting; `config <key>` shows one; `config <key> <value>` changes one.
// Values live in config.json in LitGravity's data folder, except autoHandoff, which is per workspace (the hooks' own
// auto-handoff.json for the current folder). autoHandoffDefault is the user-level percent the install's dial saves; a
// folder's own autoHandoff wins over it. Keys agy cannot honour are listed with `host-no:` and cannot be set.
// A bare listing writes nothing; a value outside a key's choices exits 64 and writes nothing.

import { packageVersion } from './bundle.mjs';
import { paths } from './paths.mjs';
import { writeFileAtomic } from './safe-write.mjs';
import { readAgentFileMode, readConfig, runAgentFileConfig } from './agent-file.mjs';
import { SETTINGS } from '../plugin/hooks/lib/settings.mjs';
import { autoHandoffState, autoHandoffWord, readUserAutoHandoff } from '../plugin/hooks/lib/context-pressure.mjs';

const ON_OFF = ['on', 'off'];
const HOST_NO = {
  notice: 'agy shows no notification from a plugin; the card says YOUR TURN instead',
  attribution: 'unprobed whether agy adds a co-author line; lit-commit writes none (probe: a signed-in agy commit in a throwaway repo)',
};

/** Every key in listing order: values, default, the stored value reader and a one-line meaning. */
export function settingKeys() {
  const fromTable = (key) => ({ key, values: SETTINGS[key].values, fallback: SETTINGS[key].fallback, what: SETTINGS[key].what });
  return [
    { key: 'agentFile', values: ON_OFF, fallback: 'on', what: 'the LitGravity rule in agy\'s global rules folder (off removes it at once)' },
    { key: 'autonomy', values: ['zero-touch', 'ask'], fallback: 'zero-touch', what: 'how start-work runs: nobody is asked (zero-touch), or steps park for lit approve (ask)' },
    ...['mark', 'look', 'motion', 'accent', 'appearance', 'spinner', 'club', 'style', 'autoUpdate'].map(fromTable),
    { key: 'notice', hostNo: HOST_NO.notice },
    { key: 'attribution', hostNo: HOST_NO.attribution },
    ...['receiptGate', 'verifyNudge'].map(fromTable),
    { key: 'autoHandoff', values: ['off', '1-99'], fallback: 'off', what: 'this folder: the first turn end at or above this context percent stops once to write the handoff; it wins over autoHandoffDefault' },
    { key: 'autoHandoffDefault', values: ['off', '1-99'], fallback: 'off', what: 'every project: the same, as the install asks it; a folder\'s own autoHandoff wins' },
    fromTable('permissionMode'),
  ];
}

function currentSetting(spec, { env, cwd, config }) {
  if (spec.key === 'agentFile') {
    const val = readAgentFileMode({ env, configFile: paths(env, cwd).litgravityConfig });
    const stored = spec.values.includes(config.agentFile);
    return { value: val, isDefault: !stored && val === spec.fallback };
  }
  if (spec.key === 'autoHandoff') {
    const now = autoHandoffState(cwd, env);
    const set = now.state === 'on';
    return { value: set ? String(now.percent) : 'off', isDefault: now.source === 'default', from: set && now.source === 'user' ? 'your autoHandoffDefault' : now.source === 'env' ? 'LITGRAVITY_AUTO_HANDOFF=0' : now.state === 'invalid' ? 'this folder\'s file is damaged, so off' : '' };
  }
  if (spec.key === 'autoHandoffDefault') {
    const user = readUserAutoHandoff(env);
    return { value: user.state === 'on' ? String(user.percent) : 'off', isDefault: user.state !== 'on' && user.state !== 'off', from: user.state === 'invalid' ? 'config.json holds a bad value, so off' : '' };
  }
  const stored = spec.values.includes(config[spec.key]);
  return { value: stored ? config[spec.key] : spec.fallback, isDefault: !stored };
}

const validValue = (spec, value) => (spec.key === 'autoHandoff' || spec.key === 'autoHandoffDefault' ? value === 'off' || /^(?:[1-9]|[1-9]\d)$/u.test(value) : spec.values.includes(value));

export async function runConfig({ env = process.env, args = [], cwd = process.cwd(), print = console.log }) {
  const keys = settingKeys();
  const [key, value, ...extra] = args;
  let config;
  try { config = readConfig(paths(env, cwd).litgravityConfig); } catch (error) { print(`FAIL ${error.message}`); return 1; }
  if (key === undefined) {
    const width = Math.max(...keys.map((k) => k.key.length)) + 2;
    for (const spec of keys) {
      if (spec.hostNo) print(`${spec.key.padEnd(width)}-  (host-no: ${spec.hostNo})`);
      else print(`${spec.key.padEnd(width)}${currentSetting(spec, { env, cwd, config }).value.padEnd(12)}(${spec.values.join(', ')})`);
    }
    print(`Change one with: litgravity config <key> <value>. Hooks read the new value at their next event; the status card at its next draw. (LitGravity ${packageVersion()})`);
    return 0;
  }
  const spec = keys.find((k) => k.key === key);
  if (!spec || extra.length) {
    print(`litgravity config takes one of these keys: ${keys.map((k) => k.key).join(', ')}. Run litgravity config to see every value.`);
    return 64;
  }
  if (spec.hostNo) {
    print(`${key} cannot be set here (host-no: ${spec.hostNo}).`);
    return value === undefined ? 0 : 64;
  }
  if (value === undefined) {
    const { value: cur, isDefault, from } = currentSetting(spec, { env, cwd, config });
    print(`${key}: ${cur}${isDefault ? ' (default)' : ''}${from ? ` (${from})` : ''}`);
    print(`  ${spec.what}`);
    return 0;
  }
  if (!validValue(spec, value)) {
    print(`${key} takes one of: ${spec.values.join(', ')}. Nothing was changed.`);
    return 64;
  }
  const label = key.toUpperCase();
  if (key === 'agentFile') {
    const code = await runAgentFileConfig({ env, args: [key, value], cwd, print });
    if (code === 0) print(`${label}: ${value}`);
    return code;
  }
  if (key === 'autoHandoff') {
    autoHandoffWord(value === 'off' ? 'lit-handoff auto off' : `lit-handoff auto on ${value}`, cwd, env);
    print(`${label}: ${value} (this folder: ${cwd})`);
    return 0;
  }
  try {
    writeFileAtomic(paths(env, cwd).litgravityConfig, `${JSON.stringify({ ...config, [key]: key === 'autoHandoffDefault' && value !== 'off' ? Number(value) : value })}\n`);
  } catch (error) {
    print(`FAIL ${key} was not saved: ${error.code ?? error.message}. The old value stays.`);
    return 1;
  }
  print(`${label}: ${value}`);
  if (key === 'autonomy') print('  the next start-work run uses it');
  if (key === 'autoHandoffDefault') print('  every project uses it unless that folder has its own lit-handoff auto setting');
  if (key === 'permissionMode') print(`  ${permissionAdvice(value)}`);
  return 0;
}

/** C14: what a mode means on agy. LitGravity writes no agy permission rule (agy's rule format is unprobed here). */
export function permissionAdvice(mode) {
  if (mode === 'yolo') return 'yolo: start agy with --dangerously-skip-permissions when you want no prompts (your choice, at your own risk); LitGravity writes no agy permission rule.';
  if (mode === 'balanced') return 'balanced: add allow rules for routine reads and your test command in agy\'s own permission settings; LitGravity writes no agy permission rule.';
  return 'safe: agy asks as it always does; LitGravity adds no permission rule.';
}
