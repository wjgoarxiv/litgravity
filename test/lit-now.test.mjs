import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, ROOT, basePayload, injected, modelStep, runHook, sandbox, turn, userStep, workspace, writeTranscript } from './helpers.mjs';
import { asksToPause } from '../plugin/hooks/lib/continuation.mjs';
import { sessionPath } from '../plugin/hooks/lib/common.mjs';
import { proposeGoal, readGoalRecord, stampConsent } from '../plugin/hooks/lib/goal.mjs';
import { whyLines } from '../lib/why.mjs';

// `lit now` and the plain status questions: a view of lit-adhd that picks its own range and changes nothing.
const PHRASES = JSON.parse(readFileSync(new URL('./fixtures/now-phrases.json', import.meta.url), 'utf8'));
const CONV = 'conv-test-0001';
const VIEW = join(PLUGIN, 'references', 'lit-now.md');
const COLLECTOR = join(PLUGIN, 'skills', 'lit-adhd', 'scripts', 'rewind.mjs');
const INSTALLED = '/Users/someone/.gemini/config/plugins/litgravity';
const bytes = (text) => Buffer.byteLength(text.split(PLUGIN).join(INSTALLED));

const add = (ws, step) => writeFileSync(ws.transcript, `${existsSync(ws.transcript) ? readFileSync(ws.transcript, 'utf8') : ''}${step}\n`);
const stop = (ws, env) => runHook('stop', basePayload(ws, { executionNum: 1, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), env);
const worked = () => {
  const ws = workspace();
  writeTranscript(ws, [userStep(0, 'fix the date parser'), modelStep(1, 'Fixed.')]);
  return ws;
};
const session = (ws, env) => JSON.parse(readFileSync(sessionPath(ws.dir, CONV, env), 'utf8'));

// Every file under the sandbox home and the project, except the transcript and the boundary snapshot a lit turn renews.
function files(...roots) {
  const out = {};
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (!/transcript_full|\.snapshot\.json$/u.test(p)) out[p] = readFileSync(p, 'utf8');
    }
  };
  roots.forEach(walk);
  return out;
}

test('every plain question gets the short note through the hook, in both ranges, with no banner', () => {
  const { env } = sandbox();
  for (const prompt of PHRASES.plain_fires) {
    const here = injected(turn(worked(), env, prompt, 5));
    assert.ok(here.includes(VIEW), `${prompt}: ${here}`);
    assert.doesNotMatch(here, /rewind\.mjs|LIT IGNITED|SKILL\.md/u, prompt);
    assert.ok(bytes(here) < 700, `${prompt}: ${bytes(here)} B`);
    const fresh = injected(turn(workspace(), env, prompt, 0));
    assert.ok(fresh.includes(`${COLLECTOR} --brief --lang `) && fresh.includes(`--session ${CONV}`), `${prompt}: ${fresh}`);
    assert.doesNotMatch(fresh, /LIT IGNITED|SKILL\.md/u, prompt);
    assert.ok(bytes(fresh) < 700, `${prompt}: ${bytes(fresh)} B`);
  }
});

test('every other prompt gets no status note', () => {
  const { env } = sandbox();
  for (const prompt of [...PHRASES.plain_stays_silent, '> 현재 상황은?', '"What\'s next?"', '```\nETA?\n```', '<note>현재 상황은?</note>', `${'현재 상황은? '.repeat(40)}`]) {
    const text = injected(turn(worked(), env, prompt, 5));
    assert.doesNotMatch(text, /IGNITED · lit-now|asks where/u, `${prompt}: ${text}`);
    if (!/^(?:lit|go|ㄱㄱ)/u.test(prompt)) assert.equal(text, '', prompt);
  }
});

test('`lit now` carries the answer text and one banner; a task after it is an ordinary lit task', () => {
  const { env } = sandbox();
  const body = readFileSync(VIEW, 'utf8').trim();
  for (const prompt of [...PHRASES.route_fires, 'LIT now', 'lit: now', 'lit now.']) {
    const here = injected(turn(worked(), env, prompt, 5));
    assert.ok(here.includes(body), `${prompt}: ${here}`);
    assert.equal(here.match(/LIT IGNITED · lit-now/gu)?.length, 1, prompt);
    assert.doesNotMatch(here, /SKILL\.md|rewind\.mjs/u, prompt);
    const fresh = injected(turn(workspace(), env, prompt, 0));
    assert.ok(fresh.includes(COLLECTOR), `${prompt}: ${fresh}`);
    assert.equal(fresh.match(/LIT IGNITED · lit-now/gu)?.length, 1, prompt);
    assert.doesNotMatch(fresh, /SKILL\.md/u, prompt);
  }
  for (const prompt of [...PHRASES.route_does_not_fire, 'Lit now', '`lit now`']) {
    const text = injected(turn(worked(), env, prompt, 5));
    assert.doesNotMatch(text, /IGNITED · lit-now/u, `${prompt}: ${text}`);
    if (prompt.startsWith('lit ')) assert.match(text, /LIT IGNITED · lit-loop/u, prompt);
    else assert.equal(text, '', prompt);
  }
});

test('the card language: a named language wins, then Hangul, else the model picks', () => {
  const { env } = sandbox();
  const lang = (prompt) => /--lang (\S+)/u.exec(injected(turn(workspace(), env, prompt, 0)))?.[1];
  assert.equal(lang('lit now in English'), 'en');
  assert.equal(lang('lit 지금 영어로'), 'en');
  assert.equal(lang('Current status? inform me ko-KR'), 'ko');
  assert.equal(lang('lit 현황'), 'ko');
  assert.equal(lang('lit now'), 'LANG');
  assert.equal(lang('lit adhd'), 'LANG', 'the same answer, so the same language rule');
  for (const p of ['lit adhd --en', 'lit adhd en', 'lit adhd in English', 'lit adhd detail in english']) assert.equal(lang(p), 'en', p);
  for (const p of ['lit now --ko', 'lit adhd 자세히', 'lit 어디까지']) assert.equal(lang(p), 'ko', p);
  assert.match(injected(turn(workspace(), env, 'lit now', 0)), /LANG is `ko` or `en`/u);
});

test('every status word gives the same note as `lit now`, in a fresh and in a working conversation', () => {
  const { env } = sandbox();
  const reply = (make, prompt) => injected(turn(make(), env, prompt, 5));
  for (const make of [workspace, worked]) {
    for (const prompt of ['lit adhd', 'lit rewind', 'lit status', 'lit-now', 'lit-adhd', '/lit-adhd']) assert.equal(reply(make, prompt), reply(make, 'lit now'), prompt);
    for (const prompt of ['lit 현황', 'lit 어디까지']) assert.equal(reply(make, prompt), reply(make, 'lit 지금'), prompt);
  }
});

test('a detail word shows the board and a card option the card, from both conversations; a plain question stays here', () => {
  const { env } = sandbox();
  const command = (make, prompt) => /`(node [^`]*rewind\.mjs [^`]*)`/u.exec(injected(turn(make(), env, prompt, 5)))?.[1].split(CONV)[1];
  for (const make of [workspace, worked]) {
    for (const word of ['now', 'adhd', '지금', '어디까지']) {
      for (const detail of ['자세히', '자세하게', '상세', '세션별', 'detail', 'details', 'in detail', 'with details', 'per session', '자세히 보여줘']) {
        assert.equal(command(make, `lit ${word} ${detail}`), ' --detail', `${word} ${detail}`);
      }
    }
    assert.equal(command(make, 'lit adhd --here'), ' --here');
    assert.equal(command(make, 'lit now --since 7d --max 5 --en'), ' --since 7d --max 5');
    assert.equal(command(make, 'lit now detail --here'), ' --detail --here');
  }
  assert.equal(command(worked, 'lit now --en'), undefined, 'a language changes only the language');
  assert.equal(command(worked, '현재 상황 자세히 알려줘'), undefined);
  assert.equal(command(workspace, '현재 상황 자세히 알려줘'), '');
});

test('the range: status asks are no work, any other prompt or a compaction is', () => {
  const { env } = sandbox();
  const range = (steps, prompt = 'lit now') => {
    const ws = workspace();
    writeTranscript(ws, steps);
    return injected(turn(ws, env, prompt, 50)).includes('rewind.mjs') ? 'card' : 'session';
  };
  const system = (type) => JSON.stringify({ step_index: 0, source: 'SYSTEM', type, status: 'DONE', content: 'x' });
  assert.equal(range([system('SYSTEM_MESSAGE'), system('CONVERSATION_HISTORY')]), 'card');
  assert.equal(range([userStep(0, 'lit now'), modelStep(1, 'card'), userStep(2, '현재 상황은?'), modelStep(3, 'card'), userStep(4, 'lit adhd'), userStep(6, 'lit now 자세히'), userStep(8, '/litgravity:lit-adhd')]), 'card');
  assert.equal(range([userStep(0, 'lit now'), modelStep(1, 'card'), userStep(2, 'go')]), 'session');
  assert.equal(range([userStep(0, 'hello')]), 'session');
  assert.equal(range([userStep(0, 'lit recap')]), 'session', 'an ordinary lit task is work');
  assert.equal(range([system('CHECKPOINT')]), 'session');
  // Work near the top of a long record is found, and so is work behind a long run of host lines.
  const filler = Array.from({ length: 3000 }, () => JSON.stringify({ step_index: 0, source: 'SYSTEM', type: 'SYSTEM_MESSAGE', content: '한'.repeat(300) }));
  assert.equal(range([...filler, userStep(1, '고쳐줘')]), 'session');
});

test('a question that waits stays open: the saved state is the same byte for byte and `yes` still starts the plan', () => {
  for (const ask of ['내가 뭐하면 돼?', 'lit now']) {
    const { env } = sandbox();
    // The transcript lies outside the project, as agy's does, or the planning boundary would report it.
    const ws = { ...workspace(), transcript: join(env.HOME, 'transcript_full.jsonl') };
    turn(ws, env, 'lit plan the export', 0);
    mkdirSync(join(ws.dir, 'plans'));
    writeFileSync(join(ws.dir, 'plans', 'p.md'), '# P\n\n## Scope\n\nthis repo\n\n## Todos\n- [ ] 1. First\n\n## Done when\n- check: `node --test test/a.test.mjs`\n');
    proposeGoal({ workspace: ws.dir, plan: 'plans/p.md' });
    assert.ok(readGoalRecord(ws.dir, 'consent'), 'the approval question is on record');
    stampConsent(ws.dir, CONV);
    add(ws, modelStep(1, 'Approve plan and start work?'));
    assert.deepEqual(stop(ws, env).json, {});
    assert.ok(session(ws, env).waiting, 'the turn waits on the user');
    const before = files(ws.dir, env.HOME);
    turn(ws, env, ask, 4);
    assert.deepEqual(files(ws.dir, env.HOME), before, ask);
    add(ws, modelStep(5, '**The plan is ready.** Type `yes`.'));
    assert.deepEqual(stop(ws, env).json, {}, `${ask}: the turn end does not push the model on`);
    assert.ok(session(ws, env).waiting, 'still the user\'s turn');
    const yes = injected(turn(ws, env, 'yes', 8));
    assert.match(yes, /LIT IGNITED · start-work/u, yes);
  }
});

test('a waiting lit-loop goal question survives a status question', () => {
  const { env } = sandbox();
  const ws = workspace();
  writeFileSync(join(ws.dir, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  assert.match(injected(turn(ws, env, 'lit fix the parser bug', 0)), /goal question/u);
  const file = join(ws.dir, '.litgravity', 'goal', 'consent.json');
  const asked = readFileSync(file, 'utf8');
  const id = JSON.parse(asked).id;
  add(ws, modelStep(1, `Working.\n[lit:${id}]`));
  turn(ws, env, '현재 상황은?', 3);
  assert.equal(readFileSync(file, 'utf8'), asked);
  assert.equal(session(ws, env).route, 'lit-loop', 'the loop is still the running work');
  add(ws, modelStep(4, 'Half done.'));
  stop(ws, env);
  assert.match(injected(turn(ws, env, 'yes', 6)), /LitGravity goal/u);
});

function startedRun(env) {
  const ws = workspace();
  mkdirSync(join(ws.dir, 'plans'));
  writeFileSync(join(ws.dir, 'plans', 'p.md'), '# P\n\nStatus: approved\n\n## Todos\n- [ ] 1. First\n- [ ] 2. Second\n');
  turn(ws, env, 'lit start plans/p.md', 0);
  return ws;
}

test('an active start-work run: the question changes nothing and the turn end still drives the run', () => {
  for (const ask of ['지금은 기다리면 되나?', '기다려?', 'lit now']) {
    const { env } = sandbox();
    const ws = startedRun(env);
    add(ws, modelStep(1, 'Row 1 is going.'));
    assert.equal(stop(ws, env).json.decision, 'continue');
    const before = files(ws.dir, env.HOME);
    turn(ws, env, ask, 3);
    assert.deepEqual(files(ws.dir, env.HOME), before, ask);
    add(ws, modelStep(4, 'Row 1 of 2.'));
    const held = stop(ws, env).json;
    assert.equal(held.decision, 'continue', ask);
    assert.match(held.reason, /First|row 1/iu, held.reason);
  }
});

test('an open approval list stays open, nothing runs, and `lit approve` runs the step afterwards', () => {
  const { env } = sandbox();
  const ws = startedRun(env);
  const git = (...args) => spawnSync('git', ['-C', ws.dir, ...args], { encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(ws.dir, 'a.txt'), 'a\n');
  writeFileSync(join(ws.dir, 'plans', 'p.md'), '# P\n\nStatus: approved\n\n## Todos\n- [ ] 1. First\n  BLOCKED: needs a.txt staged\n');
  mkdirSync(join(ws.dir, '.litgravity', 'ledger'), { recursive: true });
  add({ transcript: join(ws.dir, '.litgravity', 'ledger', `${CONV}.jsonl`) }, JSON.stringify({ ts: 't1', kind: 'park', command: 'git add a.txt', cwd: ws.dir }));
  add(ws, modelStep(1, 'The step waits.'));
  assert.match(stop(ws, env).json.reason, /git add a\.txt/u);
  add(ws, modelStep(2, '1 step waits: `git add a.txt`. Type `lit approve` to run it.'));
  assert.deepEqual(stop(ws, env).json, {});
  const run = sessionPath(ws.dir, CONV, env).replace(/\.json$/u, '.run.json');
  const before = readFileSync(run, 'utf8');
  turn(ws, env, 'What should I do now?', 6);
  add(ws, modelStep(7, 'Type `lit approve`.'));
  assert.deepEqual(stop(ws, env).json, {});
  assert.equal(readFileSync(run, 'utf8'), before);
  assert.equal(git('ls-files').stdout, '', 'nothing ran');
  turn(ws, env, 'lit approve', 9);
  assert.equal(git('ls-files').stdout.trim(), 'a.txt');
});

test('a skill plan that waits for an answer is not used up by a status question', () => {
  const { env } = sandbox();
  const ws = workspace();
  turn(ws, env, 'lit +review fix the parser bug', 0);
  assert.ok(session(ws, env).skillPlan, 'a companion is planned');
  add(ws, modelStep(1, 'Which parser do you mean?'));
  assert.deepEqual(stop(ws, env).json, {});
  const plan = session(ws, env).skillPlan;
  turn(ws, env, 'What should I do?', 3);
  add(ws, modelStep(4, 'Name the parser.'));
  assert.deepEqual(stop(ws, env).json, {});
  assert.deepEqual(session(ws, env).skillPlan, plan);
  turn(ws, env, 'the csv one', 6);
  add(ws, modelStep(7, 'Done.'));
  assert.match(stop(ws, env).json.reason ?? '', /skill plan/u, 'the answer turn is still checked');
});

test('neighbouring words keep their routes', () => {
  const { env } = sandbox();
  const reply = (prompt) => injected(turn(worked(), env, prompt, 5));
  assert.match(reply('lit handoff'), /LIT IGNITED · lit-handoff/u);
  assert.match(reply('go'), /typed `go`/u);
  assert.match(reply('lit approve'), /nothing is parked/u);
  assert.equal(reply('continue'), '');
  for (const p of ['기다려', '여기서 멈춰줘', 'wait']) assert.equal(asksToPause(p), true, p);
  for (const p of ['기다려?', 'lit now']) assert.equal(asksToPause(p), false, p);
});

test('`why`, the skill text and the docs name the view, and its file stays short', () => {
  assert.match(whyLines('lit now').join('\n'), /Route: lit-adhd\nRule: a status word \(`lit now`\)/u);
  assert.deepEqual(whyLines('lit adhd').slice(1), whyLines('lit now').slice(1));
  assert.match(whyLines('lit now 자세히').join('\n'), /full board/u);
  assert.match(whyLines('현재 상황은?').join('\n'), /Route: lit-adhd\nRule: .*status question/u);
  assert.match(whyLines('lit now add a login page').join('\n'), /Route: lit-loop/u);
  assert.ok(statSync(VIEW).size < 5000);
  for (const f of ['README.md', 'README_ko-KR.md', 'docs/reference.md', 'docs/reference_ko-KR.md', 'plugin/skills/lit-adhd/SKILL.md', 'plugin/references/lit-route.md']) {
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /lit[ -]?recap|adhd recap/u, f);
  }
  for (const f of ['README.md', 'README_ko-KR.md', 'docs/reference.md', 'docs/reference_ko-KR.md', 'plugin/skills/lit-adhd/SKILL.md', 'plugin/references/lit-route.md', 'CHANGELOG.md']) {
    assert.match(readFileSync(join(ROOT, f), 'utf8'), /`lit now`/u, f);
  }
});
