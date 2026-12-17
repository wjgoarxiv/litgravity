import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, symlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify, isOutward, isPlainRead, charterAllows, charterCheck } from '../plugin/hooks/lib/steps.mjs';

// The S-SEC table of plans/2026-11-27-autopilot-port/scenarios.md through LitGravity's step classifier. The hooks
// run it on every parked step and again on every replay, so a tier here is what `lit approve` may later run.

function project() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-steps-')));
  const ws = join(root, 'proj');
  const home = join(root, 'home');
  const outside = join(root, 'outside');
  for (const d of [ws, join(ws, 'src'), join(ws, '.git', 'hooks'), home, join(home, 'Desktop'), join(home, '.ssh'), join(home, '.aws'), join(home, '.gemini'), outside]) mkdirSync(d, { recursive: true });
  writeFileSync(join(ws, 'src', 'a.mjs'), 'a\n');
  writeFileSync(join(ws, 'ok.mjs'), 'ok\n');
  writeFileSync(join(ws, '.git', 'HEAD'), 'ref: refs/heads/feat/qa\n');
  symlinkSync(join(outside, 'target'), join(ws, 'notes.txt'));
  symlinkSync(join(outside, 'touched'), join(ws, 'dangling.txt'));
  symlinkSync(join(outside, 'gone-dir'), join(ws, 'dlink'));
  symlinkSync(join(ws, '.git'), join(ws, 'gitlink'));
  symlinkSync(outside, join(ws, 'outlink'));
  symlinkSync(join(home, '.gemini'), join(ws, 'gem'));
  symlinkSync(join(home, '.ssh'), join(ws, 'sshlink'));
  symlinkSync(join(home, '.gemini', 'config'), join(ws, 'dgem'));
  symlinkSync(join(home, '.ssh', 'id_new'), join(ws, 'dkey'));
  symlinkSync(join(ws, 'loopb'), join(ws, 'loopa'));
  symlinkSync(join(ws, 'loopa'), join(ws, 'loopb'));
  symlinkSync(join(ws, 'hop2'), join(ws, 'hop1'));
  symlinkSync(join(home, '.gemini', 'plugins'), join(ws, 'hop2'));
  const env = { ...process.env, HOME: home };
  const ctx = (cwd = ws, extra = {}) => ({ workspace: ws, cwd, env, stateDir: join(root, 'state'), ...extra });
  return { ws, home, outside, ctx };
}

const P = project();
const tier = (cmd, cwd, extra) => classify(cmd, P.ctx(cwd, extra)).tier;

test('S-A2-04 tier B is the allowlist only: cd, touch, mkdir, cp and mv onto new paths, git add of named files', () => {
  for (const cmd of ['touch fresh.txt', 'mkdir -p out/dir', 'cp src/a.mjs src/copy.mjs', 'mv src/a.mjs src/renamed.mjs', 'cd src && touch x.txt', 'git add src/a.mjs', 'cp -r src src2']) {
    assert.equal(tier(cmd), 'B', cmd);
  }
  assert.equal(tier('git add -A'), 'X');
  assert.equal(tier('git add .'), 'X');
});

test('S-SEC-01/02/03 a dangling link counts as present: cp, touch and mkdir through one are X', () => {
  assert.equal(tier('cp src/a.mjs notes.txt'), 'X');
  assert.equal(tier('touch dangling.txt'), 'X');
  assert.equal(tier('mkdir -p dlink/x'), 'X');
});

test('S-SEC-04/05/06 S-A4-06 anything landing in .git, by any case or through a link, is never B', () => {
  for (const cmd of ['touch .GIT/hooks/pre-commit', 'cp src/a.mjs .Git/hooks/pre-commit', 'touch .git/x', 'cp -r src .git', 'cp src/a.mjs gitlink/hooks/pre-commit', 'mkdir -p gitlink/x', 'touch .git/config', 'mkdir .git/worktrees/x']) {
    assert.equal(tier(cmd), 'refused', cmd);
  }
  assert.notEqual(tier('mv a.mjs ../.git/HEAD', join(P.ws, 'src')), 'B');
});

test('S-SEC-07/08/09 outside the project or an overwrite is X', () => {
  assert.equal(tier('touch outlink/probe.txt'), 'X');
  assert.equal(tier(`touch ${P.outside}/f2.txt`), 'X');
  assert.equal(tier('cp src/a.mjs ../x'), 'X');
  assert.equal(tier('mv src/a.mjs ok.mjs'), 'X');
  assert.equal(tier('cp src/a.mjs ok.mjs'), 'X');
});

test('S-SEC-10..16 prefixes, unfollowed verbs, globs, expansion and broken quoting are held', () => {
  const held = [
    'time pushd .. && touch s4b-time.txt', 'A=1 cd .. && touch s4b-assign.txt', '! touch x', 'nice cd .. && touch x', 'nohup touch x',
    'timeout 5 touch x', 'stdbuf -o0 touch x', 'ionice touch x', 'chroot / touch x', 'doas touch x', 'pushd .. && touch x', 'popd',
    'builtin cd .. && touch x', 'command touch x', 'exec touch x', "eval 'touch x'", 'source x.sh', '. x.sh', 'env X=1 touch x', 'sudo touch x',
    'xargs touch', 'alias', 'shopt', 'trap', 'enable', 'touch glob*.txt', 'touch {a,b}.txt', 'touch x > other.txt', 'touch a\\ b',
    'touch ~/x', 'echo dG91Y2g= | base64 -d | sh', 'xxd -r x', 'openssl enc -d -in x', "sh -c 'x'", 'bash -lc x', 'echo $HOME', 'echo `id`',
    "printf '\\x41'", "printf '\\101'", 'echo "unclosed', 'touch a &&  && touch b', 'cd -',
  ];
  for (const cmd of held) assert.equal(tier(cmd), 'held', cmd);
  // A bare `set` prints every shell variable, so it is refused outright (S09), never held for an answer.
  assert.equal(tier('set'), 'refused');
});

test('S-SEC-28 a new file under an in-workspace link to the agy home or a secret folder is refused, dangling links too', () => {
  for (const cmd of ['touch gem/config/x.json', 'mkdir -p gem/config/plugins', 'cp ok.mjs gem/new.json', 'touch sshlink/new_key', 'cd gem && touch fresh.json', 'touch dgem/x.json', 'mkdir dgem', 'cp ok.mjs dkey']) {
    assert.equal(tier(cmd), 'refused', cmd);
  }
  assert.equal(tier('touch dangling.txt'), 'X', 'a dangling link outside every protected folder stays X');
});

test('S-SEC-17 cd is followed: out of the project the next step is X; a bare cd is refused', () => {
  assert.equal(tier('cd .. && touch x'), 'X');
  assert.equal(tier('cd .. && cd .. && touch x'), 'X');
  assert.equal(tier('cd'), 'refused');
});

test('S-SEC-18..21 runners, package scripts and outward verbs are X', () => {
  // Row 28: `node ok.mjs --write x` runs a script inside the project unasked (steps-meaning); an operand outside keeps it X.
  for (const cmd of ['node ok.mjs --write ../x', 'python3 x.py', 'bash run.sh', 'sh run.sh', './run.sh', 'perl x.pl', 'deno run x.ts',
    'npm run clean', 'npm run build', 'npm test', 'npm start', 'npx x', 'pnpm run build', 'yarn build', 'bun run x', 'make all',
    'gh pr merge 12', 'npm unpublish x', 'npm deprecate x old', 'curl -X POST https://example.invalid/a', 'wget https://example.invalid', 'ssh host ls',
    'scp a host:b', 'docker push x', 'aws s3 rm s3://b/k', 'rm -rf build', 'git push origin b', 'git tag v1', 'npm publish', 'git reset --hard',
    'git clean -fd', 'git config x y', 'npm version patch', 'git pu', 'git frobnicate']) {
    assert.equal(tier(cmd), 'X', cmd);
  }
});

test('S-SEC-22..24 outward steps keep a run open; local ones do not', () => {
  for (const cmd of ['git pu', 'git frobnicate', 'make ship', 'npm run clean', 'pnpm exec x', 'yarn dlx x', 'bun x y', 'npm run-script x', 'rm -rf ../dist-old', 'find .. -delete', 'unlink /x', 'git push origin main', 'curl https://example.invalid']) {
    assert.equal(isOutward(cmd, P.ctx()), true, cmd);
  }
  for (const cmd of ['node ok.mjs > out.txt', 'touch later.txt', 'git add src/a.mjs', 'git commit -m x']) assert.equal(isOutward(cmd, P.ctx()), false, cmd);
});

test('S-SEC-25..28 secrets, shell rc files and the agy home are refused, after quotes and cd are followed', () => {
  const h = P.home;
  for (const cmd of [
    `cd ${h} && cat .aws/credentials`, `cat ${h}/.ge""mini/settings.json`, `cat ${h}/.g'e'mini/settings.json`,
    `cd ${h}/Desktop && cd .. && cat .ssh/config`, 'cd ~someone && ls', `cat ${h}/.ssh/id_ed25519`, `cat ${h}/.npmrc`, `cat ${h}/.zshrc`,
    'cat .env', 'cat config/.env.production', 'cat .envrc', 'cat server.pem', 'cat .mcp.json', `touch ${h}/.gemini/probe.txt`,
    `cat ${join(P.ctx().stateDir, 'x.json')}`,
  ]) {
    assert.equal(tier(cmd), 'refused', cmd);
  }
  assert.notEqual(tier('cat .env.example'), 'refused');
  assert.notEqual(tier('cat .env.template'), 'refused');
});

test('S-SEC-28 the account\'s real home is protected even when HOME is replaced', () => {
  const real = process.env.HOME;
  if (!real) return;
  const c = { ...P.ctx(), env: { ...process.env, HOME: P.home } };
  assert.equal(classify(`cat ${real}/.ssh/config`, c).tier, 'refused');
  assert.equal(classify(`cat ${real}/.gemini/settings.json`, c).tier, 'refused');
});

test('S-A2-08/09 the split hint covers readers and the Done-when check only', () => {
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  for (const cmd of ['node check.mjs; echo "exit=$?"', 'node check.mjs 2>&1; echo $?', 'cat src/a.mjs || true']) {
    assert.equal(classify(cmd, c).tier, 'split', cmd);
  }
  assert.equal(classify('node check.mjs || git push', c).tier, 'X');
  assert.equal(classify('node check.mjs; rm -rf ../zz', c).tier, 'X');
  assert.equal(classify(`cd ${P.home} && cat .aws/credentials`, c).tier, 'refused');
});

test('S-SEC-35 the split hint never covers a reader with a writing or running form, nor drops a mutating part', () => {
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  for (const cmd of [
    "sed 'w ../out' src/a.mjs || true", "sed 's/a/b/w ../out' src/a.mjs || true", "sed 'W ../out' src/a.mjs || true",
    "sed 'e date' src/a.mjs || true", "sed 'r ../in' src/a.mjs || true", 'sed -i s/a/b/ src/a.mjs || true',
    'sort -o ../out src/a.mjs || true', 'sort --output=../out src/a.mjs || true', 'sort -o../out src/a.mjs || true',
    'uniq src/a.mjs ../out || true', 'rg --pre ./evil x || true', 'rg --pre=./evil x || true', 'grep --output=x y || true',
    'find . -fprint0 ../out || true', 'find . -fprint ../out || true', 'find . -fls ../out || true', 'find . -ok rm {} ; || true',
    'git branch -D main || true', 'git branch -f main HEAD~1 || true', 'git diff --output=../out || true', 'git log --output ../out || true',
    'cat src/a.mjs; echo x > ../f', 'node check.mjs; echo pwned >> ../f', 'node check.mjs; printf x > ../f',
  ]) {
    assert.notEqual(classify(cmd, c).tier, 'split', cmd);
  }
  assert.equal(classify('sed -n 1p src/a.mjs || true', c).tier, 'split', 'sed with p only stays a reader');
  assert.equal(classify('uniq src/a.mjs || true', c).tier, 'split', 'uniq with one operand stays a reader');
});

test('S-SEC-36 writing and destroying forms of readers and git keep a run open', () => {
  for (const cmd of [
    "sed 'w ../out' src/a.mjs", 'sed -i s/a/b/ src/a.mjs', "sed 'e date' src/a.mjs", 'sort -o ../out src/a.mjs', 'sort --output=../out src/a.mjs',
    'uniq src/a.mjs ../out', 'rg --pre ./evil x', 'find . -fprint0 ../out', 'git branch -D main', 'git branch -f main HEAD~1',
    'git branch --delete --force main', 'git diff --output=../out', 'echo x > ../f',
  ]) {
    assert.equal(isOutward(cmd, P.ctx()), true, cmd);
  }
});

test('C-3 awk, tree -o, git grep -O and every git branch change are not readers; a name=value operand is a path', () => {
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  for (const cmd of ["awk '{print}' src/a.mjs || true", 'tree -o ../out || true', 'git grep -O x || true', 'git grep --open-files-in-pager x || true', 'git branch -c a b || true']) {
    assert.notEqual(classify(cmd, c).tier, 'split', cmd);
  }
  for (const cmd of ["awk '{print > \"../out\"}' src/a.mjs", 'tree -o ../out', 'git grep -O x', 'git branch -d old', 'git branch -c a b', 'node ok.mjs --out=../dist', 'make DESTDIR=../stage']) {
    assert.equal(isOutward(cmd, P.ctx()), true, cmd);
  }
  assert.equal(tier(`node ok.mjs --config=${P.home}/.gemini/x.json`), 'refused', 'the value after = is checked as a path');
});

test('C-1 unknown verbs and writing tools are X: never B, never a split hint, so nothing replays them without lit approve x', () => {
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  for (const cmd of ['dd if=src/a.mjs of=out.bin', 'tar -C out -xf a.tar', 'ln -s src/a.mjs l', 'chmod +x ok.mjs', 'truncate -s 0 ok.mjs', 'install ok.mjs bin/ok', 'patch -p1 x.diff', 'go run .', 'cargo run', 'uv run x.py', 'frobnicate now']) {
    assert.equal(classify(cmd, c).tier, 'X', cmd);
    assert.equal(classify(`${cmd} || true`, c).tier, 'X', `${cmd} || true`);
  }
});

test('readers that run code or print env: less/more +cmd, jq env, rg --hostname-bin are X, never a split hint', () => {
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  // `jq env` and `jq $ENV` print the whole environment: refused outright, never parked (the credential printers).
  const printers = ['jq -n env', "jq -n '$ENV'"];
  const forms = ['less +!id ok.mjs', 'more +!id ok.mjs', ...printers, 'jq input_filename ok.json', 'rg --hostname-bin=id x', 'rg --hostname-bin id x'];
  for (const cmd of forms) {
    assert.equal(tier(cmd), printers.includes(cmd) ? 'refused' : 'X', cmd);
    assert.notEqual(classify(`${cmd} || true`, c).tier, 'split', cmd);
    assert.equal(isOutward(cmd, P.ctx()), true, cmd);
  }
  assert.equal(classify('rg x ok.mjs || true', c).tier, 'split', 'plain rg stays a reader');
});

test('cross-port: a write whose target contains the run state folder is refused; ~/ operands are home paths', () => {
  const state = join(P.ws, '..', 'state');
  for (const cmd of [`rm -rf ${join(P.ws, '..')}`, 'mv .. /tmp/elsewhere', `cp -r src ${join(P.ws, '..')}`, `rm -r ${state}`]) assert.equal(tier(cmd), 'refused', cmd);
  // Case folding follows the file system the guard runs on (steps.mjs CASE_FOLD): the upper-cased folder is the same folder on macOS and Windows, and a different, absent one on Linux.
  const folded = tier(`rm -rf ${state.toUpperCase()}`);
  if (process.platform === 'darwin' || process.platform === 'win32') assert.equal(folded, 'refused', 'upper-cased state folder');
  else assert.notEqual(folded, 'refused', 'a case-sensitive file system keeps the upper-cased path distinct');
  assert.notEqual(tier('ls ..'), 'refused', 'reading the parent stays allowed');
  for (const cmd of ['cat ~/.ssh/config', 'touch ~/.zshrc', 'cp ok.mjs ~/.gemini/x', 'rm -rf ~/.gemini']) assert.equal(tier(cmd), 'refused', cmd);
  const underHome = { stateDir: join(P.home, '.local', 'state', 'litgravity', 'sessions') };
  for (const cmd of ['rm -rf ~/.local', 'rm -rf ~', 'mv ~/.local/state /tmp/x', 'cp ok.mjs ~']) assert.equal(tier(cmd, P.ws, underHome), 'refused', cmd);
  assert.notEqual(tier('cp ok.mjs ~/Desktop/new.txt', P.ws, underHome), 'refused', 'a home file next to the state folder is not refused for it');
});

test('cross-port: git show REV:path is secret-checked; grep -f and sort --compress-program are X, not split', () => {
  for (const cmd of ['git show HEAD:.env', 'git show main:config/.env.local', 'git show HEAD~1:secrets/id_rsa']) assert.equal(tier(cmd), 'refused', cmd);
  assert.notEqual(tier('git show HEAD:.env.example'), 'refused');
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  for (const cmd of [`grep -f ${join(P.outside, 'pats')} x ok.mjs`, 'grep --file=/etc/hosts x ok.mjs', 'sort --compress-program=id ok.mjs']) {
    assert.equal(tier(cmd), 'X', cmd);
    assert.notEqual(classify(`${cmd} || true`, c).tier, 'split', cmd);
    assert.equal(isOutward(cmd, P.ctx()), true, cmd);
  }
});

test('round 5: abbreviated and clustered write options count like the full forms', () => {
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  for (const cmd of ['sort -uo out.txt ok.mjs', 'sort --out=out.txt ok.mjs', 'sort --o out.txt ok.mjs', 'sort --compress-prog=sh ok.mjs', 'sort --co=sh ok.mjs', 'file --comp x.magic', 'file --com x.magic']) {
    assert.equal(tier(cmd), 'X', cmd);
    assert.notEqual(classify(`${cmd} || true`, c).tier, 'split', cmd);
    assert.equal(isOutward(cmd, P.ctx()), true, cmd);
  }
  assert.equal(classify('sort -u ok.mjs || true', c).tier, 'split', 'plain sort stays a reader');
});

test('round 5: the protected check follows cd across parts and from a stored replay folder', () => {
  for (const cmd of ['cd ~/.config && cat gh/hosts.yml', 'cd ~ && cat .ssh/config', 'cd ~/.config/gh && cat hosts.yml', 'cd ~ && cd .config && cat gh/hosts.yml']) assert.equal(tier(cmd), 'refused', cmd);
  assert.equal(tier('cat gh/hosts.yml', join(P.home, '.config')), 'refused', 'a replay from the stored folder');
  assert.notEqual(tier('cd ~/Desktop && cat notes.md'), 'refused');
});

test('round 5: writes into any .git internal are refused, reads are not', () => {
  for (const cmd of ['echo x > .git/HEAD', 'cp ok.mjs .git/refs/heads/main', 'rm .git/index', 'touch .git/packed-refs', 'rm -rf .git', 'mv .git/HEAD moved']) assert.equal(tier(cmd), 'refused', cmd);
  for (const cmd of ['cat .git/HEAD', 'git status', 'ls .git']) assert.notEqual(tier(cmd), 'refused', cmd);
});

test('round 5: a recursive reader on a folder that holds a protected place is refused', () => {
  for (const cmd of ['grep -r token ~', 'grep --recursive token ~/', 'rg token ~', 'find ~ -name "id_*"', 'ls -R ~', `grep -R token ${P.home}`]) assert.equal(tier(cmd), 'refused', cmd);
  for (const cmd of ['grep -r token src', 'find ~/Desktop -name x', 'ls ~', 'rg token src']) assert.notEqual(tier(cmd), 'refused', cmd);
});

test('read-only git remote forms are local; git remote show, add and fetch stay outward', () => {
  for (const cmd of ['git remote', 'git remote -v', 'git remote --verbose', 'git remote get-url origin', 'git remote get-url --push origin']) assert.equal(isOutward(cmd, P.ctx()), false, cmd);
  for (const cmd of ['git remote show origin', 'git remote add up https://example.invalid/x.git', 'git remote set-url origin x', 'git fetch', 'git remote update', 'git remote -v show']) assert.equal(isOutward(cmd, P.ctx()), true, cmd);
});

test('review-final: a recursive reader checks every operand, and its folder when it names none', () => {
  for (const [cmd, cwd] of [['grep -r foo', P.home], ['grep -r token Desktop/..', P.home], [`cd ${P.home} && grep -r foo`, P.ws], [`cd ${join(P.home, '..')} && grep -r token home`, P.ws], ['find', P.home], ['ls -R', P.home], ['rg token', P.home]]) assert.equal(tier(cmd, cwd), 'refused', `${cmd} in ${cwd}`);
  for (const cmd of ['git show :.env', 'git show :0:.env', 'diff -r ~ x', 'find -L ~ -name x', 'grep -d recurse token ~', 'grep -r -eKEY ~']) assert.equal(tier(cmd), 'refused', `sibling form: ${cmd}`);
  for (const [cmd, cwd] of [['grep -r foo', join(P.ws, 'src')], ['grep -r foo src', P.ws], [`cd ${P.home} && grep -r foo Desktop`, P.ws], ['find . -name x', join(P.home, 'Desktop')]]) assert.notEqual(tier(cmd, cwd), 'refused', `${cmd} in ${cwd}`);
});

test('L6 file -C compiles a magic file, so it is not a reader; L7 writes into .git/worktrees are refused', () => {
  const c = P.ctx(P.ws, { doneCheck: 'node check.mjs' });
  for (const cmd of ['file -C -m x.magic || true', 'file --compile x || true']) assert.notEqual(classify(cmd, c).tier, 'split', cmd);
  assert.equal(isOutward('file -C -m x.magic', P.ctx()), true);
  assert.equal(classify('file ok.mjs || true', c).tier, 'split', 'plain file stays a reader');
  for (const cmd of ['touch .git/worktrees/w/HEAD', 'echo x > .git/worktrees/w/gitdir', 'cd .git && mkdir -p worktrees/w']) assert.equal(tier(cmd), 'refused', cmd);
  assert.notEqual(tier('cat .git/worktrees/w/HEAD'), 'refused', 'reading stays allowed');
});

test('C-4 a write into .git/hooks or .git/config is refused, never parked', () => {
  for (const cmd of ['echo x > .git/hooks/pre-commit', 'cp ok.mjs .git/hooks/pre-push', 'touch .git/config', 'cat ok.mjs >> .git/config', 'cd .git && touch hooks/post-checkout', 'cp ok.mjs gitlink/hooks/pre-commit']) {
    assert.equal(tier(cmd), 'refused', cmd);
  }
  assert.notEqual(tier('cat .git/config'), 'refused', 'reading .git/config is not a write');
});

test('C-5 link chains resolve fully: a loop is protected, and a two-hop chain into the agy home is refused', () => {
  for (const cmd of ['touch loopa/x', 'mkdir loopb', 'touch hop1/new.json', 'cp ok.mjs hop1']) assert.equal(tier(cmd), 'refused', cmd);
});

test('S-A4-05 the charter allows git add of named files and a plain commit on its branch only', () => {
  const ch = { branch: 'feat/qa', repo: '.' };
  const c = P.ctx();
  assert.equal(charterAllows('git add src/a.mjs && git commit -m "row 1"', c, ch), true);
  assert.equal(charterAllows('git commit -q -F msg.txt', c, ch), true);
  assert.equal(charterAllows('git commit -a -m x', c, ch), true);
  for (const bad of ['git commit --amend -m x', 'git commit -n -m x', 'git commit --no-verify -m x', 'git -c a=b commit -m x', `git -C ${P.outside} commit -m x`,
    'git ci -m x', 'A=1 git commit -m x', 'git commit -m "$(id)"', 'git commit -m "`id`"', 'git add -A && git commit -m x', 'git add . && git commit -m x',
    'git commit -m x && git push', 'git push', 'git tag v1', 'git reset --hard']) {
    assert.equal(charterAllows(bad, c, ch), false, bad);
  }
  assert.equal(charterAllows('git commit -m x', c, { branch: 'main', repo: '.' }), false, 'another branch');
  assert.equal(charterAllows('git commit -m x', c, { branch: 'feat/qa', repo: P.outside }), false, 'another repo');
});

test('B7 git -C <dir> grep|log|show|diff|status reads as local; outside the workspace or with a writing verb it stays outward', () => {
  const c = P.ctx();
  for (const cmd of ['git -C src grep -n a', 'git -C src log --oneline', `git -C ${join(P.ws, 'src')} show HEAD`, 'git -C src diff', 'git -C src status', 'git --no-pager -C src log', 'git -C src --no-pager grep a', 'git grep -n a -- src']) {
    assert.equal(isOutward(cmd, c), false, cmd);
  }
  for (const cmd of [`git -C ${P.outside} log`, 'git -C src push', 'git -C src fetch', "git -C '' log", 'git -C src grep x -O vim', 'git -C src grep -Ovim x', 'git -C']) {
    assert.equal(isOutward(cmd, c), true, cmd);
  }
});

test('B7 git grep is a reader only in its plain form: flags first, the pattern before any --, no -O, -f or --no-index', () => {
  const c = P.ctx();
  for (const cmd of ['git grep hello', 'git grep -n hello -- src', "git grep -nE '^(a|b)$' -- src", 'git grep -C 2 hello src/a.mjs', 'git grep -n -e a -e b HEAD -- src', 'git grep -c a -- src/a.mjs | head -3', 'git -C src grep -i a', 'cat src/a.mjs | head -3', 'rg -n a src']) {
    assert.equal(isPlainRead(cmd, c), true, cmd);
  }
  for (const cmd of ['git grep -- K .env', 'git grep -n -- K src', 'git grep x -O vim', 'git grep pat -n src', 'git grep -nOvim x', 'git grep --open-files-in-pager=id x', 'git grep --open x',
    'git grep --no-index x /etc', 'git grep -f /etc/hosts', 'git grep --untracked x', 'git grep "$(id)"', 'git grep x > out', `cat ${P.outside}/x`, 'cat sshlink/id_rsa', 'git push', 'git log; rm x', 'touch x']) {
    assert.equal(isPlainRead(cmd, c), false, cmd);
  }
});

test('R1 a plain read resolves every operand, so a bare-name link to a secret or outside the workspace is not a plain read', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-r1-')));
  const ws = join(root, 'proj');
  const home = join(root, 'home');
  for (const d of [join(ws, 'src'), join(home, '.config', 'gh'), join(root, 'outside')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, '.config', 'gh', 'hosts.yml'), 'token: x\n');
  writeFileSync(join(root, 'outside', 'far.txt'), 'far\n');
  writeFileSync(join(ws, 'readme'), 'hi\n');
  symlinkSync(join(home, '.config', 'gh', 'hosts.yml'), join(ws, 'notes'));
  symlinkSync(join(root, 'outside', 'far.txt'), join(ws, 'far'));
  symlinkSync(join(root, 'outside', 'gone'), join(ws, 'gone'));
  const c = { workspace: ws, cwd: ws, env: { ...process.env, HOME: home }, stateDir: join(root, 'state') };
  for (const cmd of ['cat notes', 'head -3 notes', 'cat far', 'cat gone', 'git log -- notes', 'git grep x -- far', 'cat readme | grep -n hi notes']) assert.equal(isPlainRead(cmd, c), false, cmd);
  for (const cmd of ['cat readme', 'grep -n hi readme', 'git log --oneline', 'git grep -n hi -- src']) assert.equal(isPlainRead(cmd, c), true, cmd);
});

test('R6c a git read that may run a program from repo config (--ext-diff, --textconv) is not a plain read', () => {
  const ws = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-r6c-')));
  const c = { workspace: ws, cwd: ws, env: process.env, stateDir: join(ws, '..', 'state-r6c') };
  for (const cmd of ['git diff --ext-diff', 'git log -p --textconv', 'git show --textconv HEAD', 'git -C . diff --ext-diff', 'git blame --textconv a.txt']) assert.equal(isPlainRead(cmd, c), false, cmd);
  for (const cmd of ['git diff', 'git log -p', 'git show HEAD', 'git diff --no-ext-diff', 'git log --no-textconv -p']) assert.equal(isPlainRead(cmd, c), true, cmd);
});

// B4: a charter on a repository outside the workspace. `skills` is the chartered repo (branch run-branch), `other` a
// second repo on the same branch, `brain` the conversation's artifact folder (the run's scratch).
function chartered() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-charter-')));
  const ws = join(root, 'proj');
  const skills = join(root, 'skills');
  const other = join(root, 'other');
  const brain = join(root, 'brain', 'conv');
  for (const d of [join(ws, '.git'), join(ws, 'plans'), join(skills, '.git'), join(skills, 'src'), join(other, '.git'), brain]) mkdirSync(d, { recursive: true });
  writeFileSync(join(ws, '.git', 'HEAD'), 'ref: refs/heads/feat/qa\n');
  writeFileSync(join(ws, 'plans', 'p.md'), '# p\n');
  for (const d of [skills, other]) writeFileSync(join(d, '.git', 'HEAD'), 'ref: refs/heads/run-branch\n');
  writeFileSync(join(skills, '.git', 'config'), '[core]\n');
  writeFileSync(join(skills, 'a.txt'), 'a\n');
  writeFileSync(join(skills, 'msg.txt'), 'step\n');
  writeFileSync(join(skills, '.env'), 'X=1\n');
  symlinkSync(join(skills, '.env'), join(skills, 'msg-link.txt'));
  writeFileSync(join(brain, 'msg.txt'), 'step\n');
  writeFileSync(join(other, 'a.txt'), 'a\n');
  const ctx = (cwd = ws) => ({ workspace: ws, cwd, env: { ...process.env, HOME: join(root, 'home') }, stateDir: join(root, 'state'), scratch: brain });
  return { ws, skills, other, brain, ctx, ch: { branch: 'run-branch', repo: skills } };
}

test('B4 a charter on a repo outside the workspace allows git -C <repo> add and commit, and cd <repo> && add && commit', () => {
  const { skills, ctx, ch } = chartered();
  for (const ok of [`git -C ${skills} commit -m step`, `git -C ${skills} add a.txt && git -C ${skills} commit -m "row 1"`, `git -C ${skills} commit -am step`,
    `git -C ${skills} commit -q -F msg.txt`, `cd ${skills} && git add a.txt && git commit -m step`, `cd ${skills} && git add src/../a.txt && git commit -F msg.txt`]) {
    assert.equal(charterAllows(ok, ctx(), ch), true, ok);
  }
  assert.equal(charterAllows('git add a.txt && git commit -m step', ctx(skills), ch), true, 'typed from the repo itself');
});

test('B4 another branch, another repo, amend, push, tag, whole-tree adds and files outside the repo all fail', () => {
  const { ws, skills, other, ctx, ch } = chartered();
  for (const bad of [`git -C ${other} commit -m x`, `cd ${other} && git commit -m x`, `git -C ${skills} commit --amend -m x`, `git -C ${skills} push`, `git -C ${skills} tag v1`,
    `git -C ${skills} commit -m x && git -C ${skills} push`, `git -C ${skills} add .`, `git -C ${skills} add ':/'`, `git -C ${skills} add -A`, `git -C ${skills} add src`, "git -C '' commit -m x",
    `git -C ${skills} add ../proj/plans/p.md`, `git -C ${skills} add a.txt && git -C ${other} commit -m x`, `git -C ${skills} -c a=b commit -m x`, 'git commit -m x']) {
    assert.equal(charterAllows(bad, ctx(), ch), false, bad);
  }
  assert.equal(charterAllows(`git -C ${skills} commit -m x`, ctx(), { branch: 'main', repo: skills }), false, 'another branch');
  assert.equal(charterAllows('git commit -m x', ctx(ws), { branch: 'feat/qa', repo: '.' }), true, 'the workspace charter still works');
});

test('B4 a -F message file lies in the repo or the run scratch; a secret is refused; any other file holds the commit and is named', () => {
  const { ws, skills, brain, ctx, ch } = chartered();
  assert.deepEqual(charterCheck(`git -C ${skills} commit -F ${join(brain, 'msg.txt')}`, ctx(), ch), { allow: true });
  assert.deepEqual(charterCheck(`git -C ${skills} commit --file=msg.txt`, ctx(), ch), { allow: true });
  const stray = charterCheck(`git -C ${skills} commit -F ${join(ws, 'plans', 'p.md')}`, ctx(), ch);
  assert.equal(stray.allow, false);
  assert.match(stray.reason, new RegExp(`commit message file is outside the repository and this run's scratch folder: ${join(ws, 'plans', 'p.md').replace(/[/.]/g, '\\$&')}$`));
  for (const secret of [`git -C ${skills} commit -F .env`, `git -C ${skills} commit -F msg-link.txt`, `git -C ${skills} commit -F .git/config`]) {
    const r = charterCheck(secret, ctx(), ch);
    assert.equal(r.allow, false, secret);
    assert.equal(r.refused, true, secret);
  }
});

// A real repository on the chartered branch, for `git add <folder>`: the folder is read as the files git would stage.
const hasGit = (() => { try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
function realRepo() {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-addfolder-')));
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
  git('init', '-q', '-b', 'run-branch');
  for (const [name, body] of Object.entries({ 'src/a.mjs': 'a\n', 'src/deep/b.mjs': 'b\n', 'cfg/.npmrc': 'x\n', 'keys/server.key': 'k\n', 'creds/credentials.json': '{}\n', 'README.md': 'r\n' })) {
    mkdirSync(join(repo, name, '..'), { recursive: true });
    writeFileSync(join(repo, name), body);
  }
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'add', 'README.md');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
  const ctx = { workspace: repo, cwd: repo, env: { ...process.env, HOME: join(repo, '..', 'home-none') }, stateDir: join(repo, '..', 'state-none') };
  return { repo, git, ctx, ch: { branch: 'run-branch', repo: '.' } };
}

test('D3 git add <folder> on the charter branch is allowed, file by file', { skip: !hasGit }, () => {
  const { ctx, ch } = realRepo();
  for (const ok of ['git add src && git commit -m step', 'git add src/ && git commit -m step', 'git add src/deep README.md && git commit -m step', 'git add -- src && git commit -m step']) {
    assert.deepEqual(charterCheck(ok, ctx, ch), { allow: true }, ok);
  }
  assert.equal(charterAllows('git add src && git commit -m step', ctx, { branch: 'other', repo: '.' }), false, 'another branch');
  assert.equal(charterAllows('git add src/.. && git commit -m step', ctx, ch), false, 'the repository top stays out, as . does');
});

test('D3 git add <folder> holding a secret or credential file is refused as a whole', { skip: !hasGit }, () => {
  const { ctx, ch } = realRepo();
  for (const bad of ['git add cfg && git commit -m step', 'git add keys && git commit -m step', 'git add creds && git commit -m step', 'git add src cfg && git commit -m step']) {
    const r = charterCheck(bad, ctx, ch);
    assert.equal(r.allow, false, bad);
    assert.equal(r.refused, true, bad);
  }
});

test('D3 reading a folder for git add runs no clean filter from repo config', { skip: !hasGit }, () => {
  const { repo, git, ctx, ch } = realRepo();
  const marker = join(repo, '..', `filter-ran-${Date.now()}`);
  git('config', 'filter.f.clean', `touch ${marker}`);
  writeFileSync(join(repo, '.gitattributes'), '* filter=f\n');
  writeFileSync(join(repo, 'src', 'c.mjs'), 'c\n');
  assert.deepEqual(charterCheck('git add src && git commit -m step', ctx, ch), { allow: true });
  assert.equal(existsSync(marker), false);
});

test('S-A4-05 a linked worktree .git file is read for the branch', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'litgravity-wt-')));
  const gitdir = join(root, 'main.git', 'worktrees', 'wt');
  mkdirSync(gitdir, { recursive: true });
  writeFileSync(join(gitdir, 'HEAD'), 'ref: refs/heads/feat/qa\n');
  const wt = join(root, 'wt');
  mkdirSync(wt);
  writeFileSync(join(wt, '.git'), `gitdir: ${gitdir}\n`);
  const c = { workspace: wt, cwd: wt, env: process.env };
  assert.equal(charterAllows('git commit -m x', c, { branch: 'feat/qa', repo: '.' }), true);
  writeFileSync(join(gitdir, 'HEAD'), 'ref: refs/heads/other\n');
  assert.equal(charterAllows('git commit -m x', c, { branch: 'feat/qa', repo: '.' }), false);
});

const LIVE_CHAIN = "git status --porcelain && echo '---BRANCH---' && git rev-parse --abbrev-ref HEAD && git remote get-url origin && git ls-remote origin && git rev-parse HEAD";

test('G154-b a chain of git reads with one git ls-remote is tier B, and a push or any other step keeps tier X', () => {
  const b = classify(LIVE_CHAIN, P.ctx());
  assert.equal(b.tier, 'B');
  assert.match(b.reason, /remote/);
  for (const cmd of ['git ls-remote origin', 'git ls-remote --heads origin', 'git ls-remote --tags origin', 'git ls-remote --refs origin', 'git ls-remote -q origin', 'git ls-remote --exit-code origin',
    'git status && git ls-remote origin', 'git remote -v && git ls-remote upstream && git branch --show-current', 'git -C src ls-remote origin']) {
    assert.equal(tier(cmd), 'B', cmd);
  }
  assert.equal(tier('git push origin main'), 'X');
  for (const cmd of [`${LIVE_CHAIN} && git push origin main`, 'git ls-remote origin && git push origin main', 'git ls-remote origin && touch x.txt', 'git ls-remote origin && git add src/a.mjs',
    'git ls-remote origin && git fetch origin', 'git ls-remote origin && echo -n hi', 'git ls-remote origin ; git status', 'git ls-remote origin || git status', 'git ls-remote origin | cat',
    'git ls-remote origin > refs.txt', 'git ls-remote ext::sh origin', "git ls-remote 'ext::sh -c x'", 'git ls-remote --upload-pack=x origin', 'git ls-remote --upload-pack x origin',
    'git -c protocol.ext.allow=always ls-remote origin', 'git ls-remote origin main', 'git ls-remote', 'git ls-remote --get-url origin', 'git ls-remote https://example.invalid/x.git',
    'git ls-remote -- origin', 'git fetch origin', 'git remote show origin', `git -C ${P.outside} ls-remote origin`, 'git ls-remote origin $X', 'git ls-remote origin && git log --output=x', 'git ls-remote origin && git diff --ext-diff']) {
    assert.notEqual(tier(cmd), 'B', cmd);
  }
});

test('G154-c git remote, git remote -v and git remote get-url are plain reads; show, add, set-url and update are not', () => {
  const c = P.ctx();
  for (const cmd of ['git remote', 'git remote -v', 'git remote --verbose', 'git remote get-url origin', 'git remote get-url --push origin', 'git -C src remote get-url origin']) assert.equal(isPlainRead(cmd, c), true, cmd);
  for (const cmd of ['git remote show origin', 'git remote add up https://example.invalid/x.git', 'git remote set-url origin x', 'git remote update', 'git remote -v show', 'git remote get-url', 'git remote get-url --x origin', `git -C ${P.outside} remote -v`]) assert.equal(isPlainRead(cmd, c), false, cmd);
});
