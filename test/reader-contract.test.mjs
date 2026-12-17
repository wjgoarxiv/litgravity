import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN, ROOT } from './helpers.mjs';

// T01: the always-on rule keeps a short reply paragraph and names the full reader contract, which loads on demand.

const REF = join(PLUGIN, 'references', 'reader-contract.md');
const bytes = (s) => Buffer.byteLength(s, 'utf8');

test('T01 the rule file names references/reader-contract.md, and the full contract is there with each part', () => {
  const rules = readFileSync(join(PLUGIN, 'rules', 'AGENTS.md'), 'utf8');
  assert.match(rules, /`references\/reader-contract\.md`/u);
  const text = readFileSync(REF, 'utf8');
  for (const heading of ['What the user sees by default', 'The two other modes', 'Child agents', 'What this contract does not cover']) {
    assert.match(text, new RegExp(`^## ${heading}$`, 'mu'), heading);
  }
  assert.match(text, /A material failure is never left out/u);
  assert.match(text, /cannot raise the mode/u);
  assert.match(text, /nothing enforces it\s+after the reply is written/u, 'the advisory label is stated');
});

test('T01 the contract stays an on-demand file within its size budget, and the package lock lists it', () => {
  const size = bytes(readFileSync(REF, 'utf8'));
  assert.ok(size >= 1200 && size <= 4000, `reader-contract.md is ${size} bytes`);
  const lock = JSON.parse(readFileSync(join(ROOT, 'skills.lock.json'), 'utf8'));
  assert.ok(JSON.stringify(lock.pack).includes('plugin/references/reader-contract.md'), 'the pack list pins it');
});
