// Preloaded by `npm test` (`node --test --import`). The runner makes one suite folder, points TMPDIR (TEMP and TMP on
// Windows) at it and removes it on exit, so every folder a test, a spawned hook or a fixture makes in the temp folder
// goes with it. Test-file processes inherit LITGRAVITY_SUITE_TMP and use the runner's folder instead of making their own.
// The name stays short (`lgv-` plus six characters): a socket path under it must fit the 104-byte limit.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.LITGRAVITY_SUITE_TMP) {
  const suite = realpathSync(mkdtempSync(join(tmpdir(), 'lgv-')));
  process.env.TMPDIR = suite;
  process.env.TEMP = suite;
  process.env.TMP = suite;
  process.env.LITGRAVITY_SUITE_TMP = suite;
  process.on('exit', () => rmSync(suite, { recursive: true, force: true }));
}
