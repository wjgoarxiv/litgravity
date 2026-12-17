import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, workspace, runHook, basePayload, turn } from './helpers.mjs';
import { artifactFinding } from '../plugin/hooks/lib/boundary.mjs';

// Q04: the humanizer's block rules run on the prose a turn adds, never on the user's own paragraphs. X24: Word,
// PowerPoint and PDF files a turn makes are read through the humanizer's extractor and scanned the same way.

const postInvocation = (ws, env) => runHook('post-invocation', basePayload(ws, { invocationNum: 1 }), env);
const noteOf = (r) => r.json?.injectSteps?.map((s) => s.ephemeralMessage ?? '').join('\n') ?? '';

function lit(files = {}) {
  const { env } = sandbox();
  const ws = workspace();
  for (const [name, body] of Object.entries(files)) writeFileSync(join(ws.dir, name), body);
  turn(ws, env, 'lit write the release notes', 0);
  return { env, ws };
}

test('Q04 an added paragraph that trips a humanizer block rule is reported with the rule; the turn is pushed to fix it', () => {
  const { env, ws } = lit();
  writeFileSync(join(ws.dir, 'NOTES.md'), '# Notes\n\nThe parser now reads tabs.\n\nI hope this helps!\n');
  const r = postInvocation(ws, env);
  assert.match(noteOf(r), /LitGravity draft residue: NOTES\.md/u);
  assert.match(noteOf(r), /en-hope-helps/u);
  assert.equal(r.json.terminationBehavior, 'force_continue');
});

test('Q04 must never: the user\'s own paragraph that was there before the turn is left alone', () => {
  const { env, ws } = lit({ 'NOTES.md': '# Notes\n\nI hope this helps!\n' });
  writeFileSync(join(ws.dir, 'NOTES.md'), '# Notes\n\nI hope this helps!\n\nThe parser now reads tabs.\n');
  assert.equal(noteOf(postInvocation(ws, env)), '');
});

test('X24 an Office or PDF file is scanned through the extractor; an unreadable one is named as unchecked', () => {
  const hit = artifactFinding('report.docx', Buffer.from('x'), () => 'Results\n\nI hope this helps!\n');
  assert.match(hit, /report\.docx/u);
  assert.match(hit, /en-hope-helps/u);
  assert.equal(artifactFinding('report.pdf', Buffer.from('x'), () => 'Plain results only.\n'), null);
  const broken = artifactFinding('deck.pptx', Buffer.from('x'), () => { throw new Error('Office document extractor is unavailable'); });
  assert.match(broken, /could not read deck\.pptx \(Office document extractor is unavailable\)/u);
});

test('X24 a .docx the turn made is scanned right after it is made', { skip: spawnSync('python3', ['--version']).status !== 0 }, () => {
  const { env, ws } = lit();
  mkdirSync(join(ws.dir, 'out'));
  const xml = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>I hope this helps!</w:t></w:r></w:p></w:body></w:document>';
  const make = spawnSync('python3', ['-c', 'import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1],"w")\nz.writestr("[Content_Types].xml","<Types/>")\nz.writestr("word/document.xml",sys.argv[2])\nz.close()', join(ws.dir, 'out', 'report.docx'), xml]);
  assert.equal(make.status, 0, String(make.stderr));
  assert.match(noteOf(postInvocation(ws, env)), /out\/report\.docx/u);
});
