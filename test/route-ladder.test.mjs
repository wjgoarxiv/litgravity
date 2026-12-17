// The helper ladder: a typed `lit` work prompt gets at most one Route line (explore, parallel, fan-out, review; single
// adds nothing). Each helper rung must reach recall >= 0.85 and near-miss false positives <= 0.10 on the dev half and
// on the sealed held-out half, small prompts stay single, and the real PreInvocation hook carries the line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, sandbox, workspace, turn, injected } from './helpers.mjs';
import { RUNGS, LADDER_ROUTES, routeLadderLine, routeRung } from '../plugin/hooks/lib/route-ladder.mjs';

const FIXTURES = join(ROOT, 'test', 'fixtures', 'route-ladder');
const load = (name) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8'));
const HELPERS = RUNGS.filter((r) => r !== 'single');

function score(items) {
  const out = {};
  for (const rung of HELPERS) {
    const should = items.filter((i) => i.rung === rung);
    const near = items.filter((i) => i.near_miss_of === rung);
    out[rung] = {
      recall: should.filter((i) => routeRung(i.prompt) === rung).length / should.length,
      nearMissFp: near.length ? near.filter((i) => routeRung(i.prompt) === rung).length / near.length : 0,
    };
  }
  const single = items.filter((i) => i.rung === 'single');
  out.singleKept = single.filter((i) => routeRung(i.prompt) === 'single').length / single.length;
  return out;
}

test('ladder: the held-out half is still sealed', () => {
  const sealed = readFileSync(join(FIXTURES, 'heldout.sha256'), 'utf8').trim().split(/\s+/u)[0];
  assert.equal(createHash('sha256').update(readFileSync(join(FIXTURES, 'heldout.json'))).digest('hex'), sealed);
});

for (const half of ['dev', 'heldout']) {
  test(`ladder ${half}: every helper rung has recall >= 0.85 and near-miss FP <= 0.10; small prompts stay single`, () => {
    const s = score(load(half));
    for (const rung of HELPERS) {
      assert.ok(s[rung].recall >= 0.85, `${half} ${rung} recall ${s[rung].recall}`);
      assert.ok(s[rung].nearMissFp <= 0.1, `${half} ${rung} near-miss FP ${s[rung].nearMissFp}`);
    }
    assert.ok(s.singleKept >= 0.9, `${half} single kept ${s.singleKept}`);
  });
}

// Pre-mortem: a risky word alone turned a button colour or a release note into a review run.
test('ladder: review fires on risky changes, not on risky words', () => {
  const surface = [
    'lit write the release notes for this version',
    'lit make the login button blue',
    'lit fix the typo on the password reset page',
    'lit update the deploy docs',
    'lit rename the auth folder to accounts',
    'lit 로그인 버튼 색 바꿔줘',
    'lit 배포 문서 오타 고쳐줘',
    'lit add a comment above the token check',
  ];
  const risky = [
    'lit migrate the orders table to the new schema without losing rows',
    'lit harden the session handling in auth/session.py',
    'lit fix the token expiry check so expired tokens are refused',
    'lit encrypt the stored api keys',
    'lit fix the password hashing to use a salt',
    'lit 인증 로직 보안 강화해줘',
    'lit 결제 금액 계산 버그 고쳐줘',
    'lit write the database migration that splits the users table',
  ];
  for (const p of surface) assert.notEqual(routeRung(p), 'review', p);
  for (const p of risky) assert.equal(routeRung(p), 'review', p);
});

// Review F2: a named list of units, a security hole on a surface word, `검색`/`색인`, "author", "release the handle",
// a year, an HTTP status and a condition clause each landed on the wrong rung.
test('ladder: review F2 cases land on the right rung', () => {
  const cases = [
    ['lit bump lodash in the api, web and cli packages', 'parallel'],
    ['lit add a health endpoint to the orders, payments and inventory services', 'parallel'],
    ['lit update the core, ui and server packages to node 22', 'parallel'],
    ['lit fix the auth bypass in the comments api', 'review'],
    ['lit migrate the notes table to the new schema without losing data', 'review'],
    ['lit fix the security hole in the docs upload endpoint', 'review'],
    ['lit 검색 api 인증 우회 고쳐줘', 'review'],
    ['lit 색인 마이그레이션 해줘', 'review'],
    ['lit fix the author field parsing bug', 'single'],
    ['lit fix the leak where we never release the file handle', 'single'],
    ['lit update the 2024 test fixtures', 'single'],
    ['lit make the 404 pages link back home', 'single'],
    ['lit fix the crash when every app starts', 'single'],
    ['lit fix the bug where all imported modules reload twice', 'single'],
  ];
  for (const [prompt, rung] of cases) assert.equal(routeRung(prompt), rung, prompt);
});

test('ladder: a bare list of words is no list of units', () => {
  for (const p of ['lit sort the report by users, date, total', 'lit fix the search, filter, sort order']) assert.equal(routeRung(p), 'single', p);
});

test('ladder: explanation questions stay single', () => {
  for (const p of ['lit what does the auth middleware do?', 'lit explain how the migration runner orders files', 'lit what is a session token here', 'lit 인증 모듈이 뭐야', 'lit describe how deploy works across the repo']) {
    assert.equal(routeRung(p), 'single', p);
  }
});

test('ladder: single has no line; every helper line names agy\'s own helper and says typing `lit` is the request', () => {
  assert.equal(routeLadderLine('single'), null);
  for (const rung of HELPERS) {
    const line = routeLadderLine(rung);
    assert.match(line, new RegExp(`^Route: ${rung}\\.`, 'u'));
    assert.match(line, /Typing `lit` is the user's request for this routing, subagents included\.$/u);
  }
  assert.match(routeLadderLine('explore'), /invoke_subagent[^.]*librarian-researcher/u);
  assert.match(routeLadderLine('parallel'), /run_workflow[\s\S]*parallel\(\)[\s\S]*workspace="branch"/u);
  assert.match(routeLadderLine('fan-out'), /yes\?/u);
  assert.match(routeLadderLine('review'), /invoke_subagent[^.]*quality-reviewer/u);
  assert.match(routeLadderLine('review'), /about five minutes[^.]*no exhaustive sweeps/u, 'the reviewer brief carries a limit');
  assert.deepEqual([...LADDER_ROUTES].sort(), ['debugging', 'lit-loop', 'refactor', 'structural-search']);
});

test('ladder, real PreInvocation: a lit repo-wide read gets `Route: explore.`; a plain prompt and a small lit fix get none', () => {
  const { env } = sandbox();
  const audit = injected(turn(workspace(), env, 'lit audit the whole repository for functions without docstrings', 0));
  assert.match(audit, /LIT IGNITED · lit-loop/u);
  assert.match(audit, /^Route: explore\./mu);
  assert.doesNotMatch(injected(turn(workspace(), env, 'lit fix the typo in README', 0)), /^Route: /mu);
  assert.doesNotMatch(injected(turn(workspace(), env, 'audit the whole repository for functions without docstrings', 0)), /Route: /u);
});

test('ladder, real PreInvocation: a work route keyword carries the line; review, plan and research routes never do', () => {
  const { env } = sandbox();
  assert.match(injected(turn(workspace(), env, 'lit debug the login failure after the auth token expiry change', 0)), /^Route: review\./mu);
  for (const p of ['lit review the auth migration branch', 'lit plan the database migration', 'lit research how others encrypt api keys']) {
    assert.doesNotMatch(injected(turn(workspace(), env, p, 0)), /^Route: /mu, p);
  }
});
