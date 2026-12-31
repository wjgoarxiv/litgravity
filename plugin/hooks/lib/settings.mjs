// The user's LitGravity settings beside `autonomy` in config.json (written by `litgravity config <key> <value>`). A
// missing, unreadable or unknown value reads as the key's default.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { litgravityData } from './extensions.mjs';

export const SETTINGS = Object.freeze({
  receiptGate: { values: ['off', 'shadow', 'enforce'], fallback: 'shadow', what: 'turn end after a code edit with no passing check since: shadow logs it, enforce holds the turn (at most twice per prompt)' },
  verifyNudge: { values: ['on', 'off'], fallback: 'off', what: 'hold one turn end after a code edit with no check since, in any session' },
  // C08: read by any file maker (extension engines included); the terminal banner is not this mark.
  mark: { values: ['on', 'meta', 'off'], fallback: 'on', what: 'files LitGravity or an extension engine makes: visible mark and metadata (on), metadata only (meta), neither (off)' },
  // C15: the status card (plugin/hud/render.mjs).
  look: { values: ['on', 'still', 'off'], fallback: 'on', what: 'the status card: drawn and moving (on), drawn without motion (still), the one-row status line (off)' },
  // H04: card motion, accent colour and terminal appearance.
  motion: { values: ['full', 'subtle', 'off'], fallback: 'full', what: 'card sunset motion: full, subtle (slower), or off (still)' },
  accent: { values: ['flame', 'cyan', 'violet', 'green', 'gold'], fallback: 'flame', what: 'accent colour on the status line and card (flame, cyan, violet, green, gold)' },
  appearance: { values: ['auto', 'dark', 'light'], fallback: 'auto', what: 'terminal ground for the card: auto (from COLORFGBG), dark, or light (one row)' },
  // The words of fire-words.mjs, on the status card and on the card in Tern.
  spinner: { values: ['on', 'off'], fallback: 'on', what: 'while agy works: a fire word such as KINDLING on the card where it would say only ACTIVE or WORKING, and in Tern where it would say thinking' },
  // C05: the club look a recorded `invite` earns; off hides it and keeps the record.
  club: { values: ['on', 'off'], fallback: 'on', what: 'the club look on the card after litgravity invite' },
  // H07: output style injected at SessionStart when non-default.
  style: { values: ['default', 'eli5', 'eli5-ko', 'concise'], fallback: 'default', what: 'output style injected at session start: default (none), eli5 (plain English), eli5-ko (plain Korean), concise' },
  // X39: session start may record a newer registry version. It downloads and replaces nothing; off skips that step.
  autoUpdate: { values: ['on', 'off'], fallback: 'on', what: 'at session start, record a newer registry version (update with the install command; off skips it; LITGRAVITY_NO_AUTO_UPDATE does the same)' },
  // C14: what the installer tells agy about permissions. LitGravity writes no agy permission rule.
  permissionMode: { values: ['safe', 'balanced', 'yolo'], fallback: 'safe', what: 'permission advice at install: nothing (safe), allow rules to add yourself (balanced), the skip-permissions flag (yolo); LitGravity writes no agy permission rule' },
});

export const configFile = (env = process.env) => join(litgravityData(env), 'config.json');

export function readConfig(env = process.env) {
  try {
    const value = JSON.parse(readFileSync(configFile(env), 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function readSetting(key, env = process.env) {
  const spec = SETTINGS[key];
  const stored = readConfig(env)[key];
  return spec.values.includes(stored) ? stored : spec.fallback;
}
