#!/usr/bin/env node
// Stands in for `tern` in the LIT card tests: the plugin folder verbs the installer calls, on FAKE_TERN_DIR. Every call
// is logged to FAKE_TERN_LOG; FAKE_TERN_FAIL=<verb>, or `install <id>`, makes that fail as Tern does (a message, exit 1).
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const [group, verb, ...args] = process.argv.slice(2);
const dir = process.env.FAKE_TERN_DIR;
appendFileSync(process.env.FAKE_TERN_LOG, `${JSON.stringify([group, verb, ...args])}\n`);
const stop = (text) => { process.stderr.write(`tern plugin: ${text}\n`); process.exit(1); };
if (group !== 'plugin') stop('unknown command');
if (process.env.FAKE_TERN_FAIL === verb) stop(`${verb} failed on purpose`);
if (verb === 'dir') process.stdout.write(`${JSON.stringify({ dir })}\n`);
else if (verb === 'install') {
  const id = /^id = "([^"]+)"/m.exec(readFileSync(join(args[0], 'plugin.toml'), 'utf8'))[1];
  if (process.env.FAKE_TERN_FAIL === `install ${id}`) stop('install failed on purpose');
  const to = join(dir, id);
  if (existsSync(join(dir, `${id}.path`))) stop(`${id} is linked`);
  if (existsSync(to) && !args.includes('--force')) stop(`${id} is already installed`);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cpSync(args[0], to, { recursive: true });
} else if (verb === 'remove') rmSync(join(dir, args[0]), { recursive: true });
else stop('unknown verb');
