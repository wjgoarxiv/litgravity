import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, PLUGIN } from './helpers.mjs';

const pinned = () => JSON.parse(readFileSync(join(ROOT, 'skills.lock.json'), 'utf8')).pack;

// A file count quoted in the newest CHANGELOG entry is a promise about this package, so it follows the pinned pack list.
test('the file count in the newest CHANGELOG entry matches the pinned pack list', () => {
  const top = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').split(/^## /m)[1] ?? '';
  for (const m of top.matchAll(/files to ([\d,]+)/g)) {
    assert.equal(Number(m[1].replace(/,/g, '')), pinned().length, `CHANGELOG says "${m[0]}"`);
  }
});

// The lock's pack list is the same list `npm run sync:lock` writes, so a new file must be re-pinned on purpose.
test('npm pack payload matches the pack list in skills.lock.json', () => {
  const r = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const files = JSON.parse(r.stdout)[0].files.map((f) => f.path).sort();
  assert.deepEqual(files, pinned(), 'pack list in skills.lock.json is stale: run npm run sync:lock');
  for (const f of files) {
    assert.doesNotMatch(f, /^(test|scripts|\.lit[a-z]*|evidence|plans)\//, f);
    assert.notEqual(f, 'AGENTS.md');
    assert.notEqual(f, 'skills.lock.json');
    assert.doesNotMatch(f, /\.(pyc|tgz)$|__pycache__|node_modules/, f);
  }
  for (const f of ['plugin/plugin.json', 'plugin/hooks.json', 'plugin/rules/AGENTS.md', 'bin/litgravity.mjs', 'LICENSE']) assert.ok(files.includes(f), f);
});

// CI's "No release-command guard" step greps .github, package.json, bin, lib and scripts for six release terms spelled in one piece.
// This runs the same scan from the terms in ci.yml, so a script that spells one fails here and not only after a push.
test('release-command guard: none of the six terms in ci.yml appears in .github, package.json, bin, lib or scripts', () => {
  const ci = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  const targets = ['.github', 'package.json', 'bin', 'lib', 'scripts'];
  assert.ok(ci.includes(`-- "$term" ${targets.join(' ')}`), 'the guard scans exactly these paths');
  assert.ok(ci.includes(`for scanned in ${targets.join(' ')}; do`) && ci.includes('[ ! -e "$scanned" ]'), 'the guard fails when a scanned path is missing (grep would exit 2 and read as no match)');
  const block = ci.match(/terms=\(\n([\s\S]*?)\n\s*\)/)?.[1] ?? '';
  const terms = block.split('\n').map((line) => [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join('')).filter(Boolean);
  assert.equal(terms.length, 6, `the guard lists six terms: ${JSON.stringify(terms)}`);
  const hits = [];
  const scan = (path) => {
    const info = statSync(path);
    if (info.isDirectory()) {
      for (const entry of readdirSync(path)) if (entry !== '.git') scan(join(path, entry));
      return;
    }
    const bytes = readFileSync(path);
    for (const term of terms) if (bytes.includes(Buffer.from(term))) hits.push(`${path.slice(ROOT.length + 1)}: ${term}`);
  };
  for (const target of targets) scan(join(ROOT, target));
  assert.deepEqual(hits, [], 'spell the word from parts, as scripts/qa-host.mjs does for its push command');
});

test('package.json: scoped name, bin target, node floor, test and gate scripts, lockstep versions', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.name, '@litfamily/litgravity');
  assert.equal(pkg.bin.litgravity, 'bin/litgravity.mjs');
  assert.ok(existsSync(join(ROOT, pkg.bin.litgravity)));
  assert.equal(pkg.engines.node, '>=20');
  assert.equal(pkg.scripts.test, 'node --test --import ./test/support/suite-temp.mjs test/*.test.mjs');
  for (const s of ['check:version', 'scan:legacy-tokens', 'validate', 'sync:lock']) assert.ok(pkg.scripts[s], s);
  assert.equal(JSON.parse(readFileSync(join(PLUGIN, 'plugin.json'), 'utf8')).version, pkg.version);
  assert.deepEqual(pkg.files.slice().sort(), ['CHANGELOG.md', 'LICENSE', 'README.md', 'README_ko-KR.md', 'TRADEMARK.md', 'bin', 'lib', 'plugin']);
});

// The README that 0.1.22 showed these three by relative path; 0.1.23 shows none of them, so they are gone and stay gone. The two
// recap pictures went with `lit recap`.
const RETIRED = ['docs/assets/litfamily-machines.png', 'docs/assets/litgravity/showcase/adhd-brief-en.webp', 'docs/assets/litgravity/showcase/adhd-brief-ko.webp',
  'docs/assets/litgravity/showcase/recap-en.webp', 'docs/assets/litgravity/showcase/recap-ko.webp'];

test('the retired pictures are deleted and no README, doc or test shows them', () => {
  for (const old of RETIRED) {
    assert.ok(!existsSync(join(ROOT, old)), `${old} is deleted`);
    for (const f of ['README.md', 'README_ko-KR.md', 'docs/reference.md', 'docs/reference_ko-KR.md']) {
      assert.ok(!readFileSync(join(ROOT, f), 'utf8').includes(old.split('/').at(-1)), `${f} shows ${old}`);
    }
  }
});

test('READMEs: both languages, the eight-member cover, install line, no "X, not Y" pairs', () => {
  for (const f of ['README.md', 'README_ko-KR.md']) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    assert.doesNotMatch(text, /TODO\(cover\)/, `${f}: cover slot still open`);
    for (const asset of ['cover-motion.webp', 'cover-motion-still.webp', 'cover.webp']) {
      assert.ok(text.includes(`./docs/assets/${asset}`), `${f}: ${asset}`);
      assert.ok(existsSync(join(ROOT, 'docs', 'assets', asset)), `docs/assets/${asset}`);
    }
    assert.match(text, /prefers-reduced-motion: reduce\)" srcset="\.\/docs\/assets\/cover-motion-still\.webp"/, `${f}: still under reduced motion`);
    assert.match(text, /\bone of eight\b|여덟 형제/, `${f}: eight-member family`);
    assert.doesNotMatch(text, /\b(five|다섯) (LitFamily|armored|products|robots|machines)|(다섯 제품|로봇 다섯|기계 다섯)/i, `${f}: five-member family wording`);
    assert.match(text, /npx @litfamily\/litgravity@latest install/, `${f}: install line`);
    assert.doesNotMatch(text, /\b\w+, not \w+/, `${f}: X, not Y pair`);
  }
  // Most of the README's older text lives on the reference pages now; the same wording rules hold there.
  for (const f of ['docs/reference.md', 'docs/reference_ko-KR.md']) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    assert.doesNotMatch(text, /\b(five|다섯) (LitFamily|armored|products|robots|machines)|(다섯 제품|로봇 다섯|기계 다섯)/i, `${f}: five-member family wording`);
    assert.doesNotMatch(text, /\b\w+, not \w+/, `${f}: X, not Y pair`);
  }
  for (const f of ['AGENTS.md', 'CHANGELOG.md', 'RELEASE_CHECKLIST.md', 'LICENSE']) assert.ok(statSync(join(ROOT, f)).size > 100, f);
});

// A stranger reads the top of the page and leaves. So the install line stands in the first section, with a look first, the
// way out, the one question where Enter installs nothing, and the switch the card needs.
test('READMEs: install comes first, with the look, the way out and the questions; tables have at most two columns', () => {
  const pages = [
    ['README.md', '## Install', /\*\*Press `y` at the question "Install"\.\*\* Enter means \*\*No\*\*/, 'docs/reference.md', '### Install questions', '#install-questions'],
    ['README_ko-KR.md', '## 설치', /\*\*"Install"\(설치\) 질문에서 `y`를 누르세요\.\*\* 여기서 Enter는 \*\*아니요\*\*/, 'docs/reference_ko-KR.md', '### 설치 질문', '#설치-질문'],
  ];
  for (const [f, heading, press, ref, questions, anchor] of pages) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    const [head, first] = text.split(/^(?=## )/mu);
    assert.ok(first.startsWith(`${heading}\n\n\`\`\`bash\nnpx @litfamily/litgravity@latest install\n\`\`\`\n`), `${f}: the install line opens the first section`);
    assert.doesNotMatch(head, /demo-ignition|shields\.io/, `${f}: nothing long stands above the install line`);
    for (const line of ['install --dry-run`', 'uninstall`', '`--status-line`', `${ref}${anchor}`]) assert.ok(first.includes(line), `${f}: ${line}`);
    assert.match(first, press, `${f}: Enter installs nothing`);
    for (const row of text.match(/^\|.*\|$/gmu)) assert.equal(row.split(/(?<!\\)\|/u).length, 4, `${f}: two columns: ${row}`);
    // The reference lists every question the installer asks, in its order.
    const section = readFileSync(join(ROOT, ref), 'utf8').split(questions)[1]?.split(/^### /mu)[0] ?? '';
    assert.equal(section.match(/^\| \*\*/gmu)?.length, 5, `${ref}: five questions`);
  }
});

// agy lets no plugin stop a command, so the page may never promise that a push is stopped. Google did not make this.
test('READMEs: the guard is called an instruction, the copy keeps its conditions, and Google is named as independent', () => {
  const rules = {
    'README.md': [/The list of steps to leave out is an instruction/, /It cannot take back a push/, /cannot stop a command or a file write before it happens/, /The copy needs Git/, /not affiliated with or endorsed by\s+Google/],
    'README_ko-KR.md': [/하지 말라고 한 단계는 지시일 뿐입니다/, /이미 나간 푸시는 되돌릴 수 없습니다/, /명령이나 파일 쓰기를 미리 막지 못합니다/, /사본을 저장하려면 Git이 필요합니다/, /Google과 제휴하거나 Google의 보증을 받은 프로젝트가 아닙니다/],
  };
  for (const [f, wanted] of Object.entries(rules)) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    for (const rule of wanted) assert.match(text, rule, `${f}: ${rule}`);
    assert.doesNotMatch(text, /\b(stops|blocks|refuses|prevents) (agy from )?(a |every |any )?push|푸시를 막(아|습니다|는)/iu, `${f}: no promise that a push is stopped`);
    // The film shows the card, and the card is off until --status-line: the words under the film say so.
    const caption = text.split('<!-- demo-gif -->')[1].match(/<sub>(.*?)<\/sub>/su)?.[1] ?? '';
    assert.match(caption, /--status-line/, `${f}: the film names the switch`);
    assert.match(caption, /earlier release|이전 릴리스/, `${f}: the film names its age`);
  }
});

// The README shows the first few pictures and the extension pack; the reference page shows the rest.
test('READMEs: the showcase shows LitGravity own output, each image present, described and small, none orphaned', () => {
  const front = ['card-lanes', 'card-states', 'run-end-report'];
  const back = ['card-work', 'install-plan', 'install-done', 'run-park', 'run-end', 'adhd-verdict-en', 'adhd-verdict-ko'];
  const moved = ['deck-themes', 'pid-reactor-feed', '3d-lab-rig', 'motion-film'];
  // The npm page of 1.1.27 loads these two from main. Remove both once a newer release is on npm.
  const published = ['pid-dosing-skid.webp', 'schematics.webp'];
  const pages = [['README.md', 'docs/reference.md', '#what-you-can-see'], ['README_ko-KR.md', 'docs/reference_ko-KR.md', '#볼-수-있는-것']];
  for (const [f, ref, anchor] of pages) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    const detail = readFileSync(join(ROOT, ref), 'utf8');
    assert.ok(text.includes(`href="${anchor}"`), `${f}: nav link to the showcase`);
    for (const name of [...front, ...moved, ...back]) {
      const rel = `docs/assets/litgravity/showcase/${name}.webp`;
      const [page, body, src] = back.includes(name) ? [ref, detail, rel.slice('docs/'.length)] : [f, text, rel];
      assert.match(body, new RegExp(`src="\\./${src.replace(/[./]/g, '\\$&')}" width="\\d+" alt="[^"]{60,}"`), `${page}: ${name} with alt text`);
      assert.ok(statSync(join(ROOT, rel)).size < 100_000, `${rel} stays under 100 KB`);
    }
    assert.ok(text.indexOf(`showcase/${moved[0]}.webp`) > text.lastIndexOf(`showcase/${front.at(-1)}.webp`), `${f}: the extension-pack row comes last`);
    for (const file of readdirSync(join(ROOT, 'docs/assets/litgravity/showcase')).filter((name) => !published.includes(name))) {
      assert.ok(text.includes(`showcase/${file}`) || detail.includes(`showcase/${file}`), `${f} or ${ref}: showcase/${file} is shown`);
    }
  }
});

test('social preview: a 1280x640 PNG on the GitHub page that stays out of the package', () => {
  const png = readFileSync(join(ROOT, 'docs/assets/social-preview.png'));
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 640]);
  assert.ok(!pinned().includes('docs/assets/social-preview.png'));
});

test('cover: the fallback still is the reduced-motion still, and the motion cover is animated', () => {
  const still = readFileSync(join(ROOT, 'docs/assets/cover-motion-still.webp'));
  assert.ok(still.equals(readFileSync(join(ROOT, 'docs/assets/cover.webp'))), 'cover.webp equals cover-motion-still.webp');
  const motion = readFileSync(join(ROOT, 'docs/assets/cover-motion.webp'));
  assert.ok(motion.includes(Buffer.from('ANIM')), 'cover-motion.webp is animated');
});

// The repository is renamed to litgravity before the first publish; GitHub redirects the old name.
test('first publish: package metadata, README badges and links point at wjgoarxiv/litgravity', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.repository, { type: 'git', url: 'git+https://github.com/wjgoarxiv/litgravity.git' });
  assert.deepEqual(pkg.bugs, { url: 'https://github.com/wjgoarxiv/litgravity/issues' });
  assert.equal(pkg.homepage, 'https://github.com/wjgoarxiv/litgravity#readme');
  for (const f of ['README.md', 'README_ko-KR.md']) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    for (const link of ['https://www.npmjs.com/package/@litfamily/litgravity', 'https://img.shields.io/github/stars/wjgoarxiv/litgravity', 'https://github.com/wjgoarxiv/litfamily']) {
      assert.ok(text.includes(link), `${f}: ${link}`);
    }
    assert.doesNotMatch(text, /antigravity-swarm/, `${f}: old repository name`);
  }
  const license = readFileSync(join(ROOT, 'LICENSE'), 'utf8');
  assert.match(license, /^Copyright \(c\) 2026 Antigravity$/m, 'the original MIT line stays');
  assert.match(license, /^Copyright \(c\) 2026 LitGravity contributors$/m);
});

test('.gitignore keeps local state out of the repo', () => {
  const lines = readFileSync(join(ROOT, '.gitignore'), 'utf8').split('\n');
  for (const entry of ['.lit*/', '.litgravity/', '/HANDOFF.md', '.handoff/', 'evidence/', 'node_modules/', 'plans/']) assert.ok(lines.includes(entry), entry);
});

// A packed file that git ignores would be missing from a fresh clone.
test('no file in the pack is ignored by git', () => {
  const r = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], { cwd: ROOT, input: pinned().join('\n'), encoding: 'utf8' });
  assert.equal(r.stdout.trim(), '', `ignored by git: ${r.stdout.trim()}`);
});

test('version lockstep and token scanner scripts pass on this tree', () => {
  for (const script of ['check-version.mjs', 'scan-legacy-tokens.mjs']) {
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', script)], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, `${script}: ${r.stdout}${r.stderr}`);
  }
});

test('README demo loops: animated WebP files under 2.5 MiB, each page plays its own, neither ships in the package', () => {
  const files = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).files;
  for (const [readme, film] of [['README.md', 'docs/assets/litgravity/demo-ignition.webp'], ['README_ko-KR.md', 'docs/assets/litgravity/demo-ignition-ko.webp']]) {
    const bytes = readFileSync(join(ROOT, film));
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'RIFF', `${film} is a RIFF container`);
    assert.equal(bytes.subarray(8, 12).toString('latin1'), 'WEBP', `${film} is a WebP`);
    assert.ok(bytes.includes(Buffer.from('ANIM')), `${film} is animated`);
    assert.ok(bytes.length <= 2_621_440, `${film} stays within 2.5 MiB (${bytes.length} bytes)`);
    assert.ok(readFileSync(join(ROOT, readme), 'utf8').includes(`<img src="./${film}" width="960" alt="`), `${readme} plays ${film}`);
    assert.ok(!pinned().includes(film) && !files.some((entry) => film.startsWith(`${entry}/`)), `${film} is for the GitHub page only`);
  }
});
