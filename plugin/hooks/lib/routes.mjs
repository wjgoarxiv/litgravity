// Route table for the prompt router, the session context and the installer's enrollment checks. Every skill that
// ships appears in SKILL_ROUTES exactly once; `test/routes.test.mjs` compares it with test/fixtures/family-skills.json.

export const SKILL_ROUTES = [
  { id: 'lit-loop', when: 'bare `lit`, or a multi-step task that needs criteria, tests and proof' },
  { id: 'litgoal', when: 'set, check or close a finish line that outlives this conversation' },
  { id: 'litwork', when: 'ship one contained change with proof: implement, fix, land' },
  { id: 'lit-hijack', when: 'port the know-how from someone else\'s published work into your own skill or system, clean-room' },
  { id: 'lit-plan', when: 'plan before code; the turn writes plans/<slug>.md and nothing else' },
  { id: 'lit-brainstorm', when: 'open ideation: spread out on options, score a shortlist, hand off' },
  { id: 'ultra-brainstorm', when: 'hundreds of cheap idea agents through run_workflow, then a judged top list to pick from' },
  { id: 'deep-interview', when: 'the request is vague or broad and needs questions first' },
  { id: 'lit-crucible', when: 'attack a brief for risks before anyone plans it' },
  { id: 'start-work', when: 'carry out an approved plan row by row' },
  { id: 'lit-code', when: 'write or change code under strict discipline' },
  { id: 'debugging', when: 'a bug, a failing test or behavior nobody expected' },
  { id: 'refactor', when: 'restructure code while behavior stays put' },
  { id: 'lit-commit', when: 'commits, staging, rebase, blame, bisect, history questions' },
  { id: 'review-work', when: 'is this plan, diff or branch right, risky or safe to merge' },
  { id: 'visual-qa', when: 'inspect a built interface in a browser at several widths (moved)' },
  { id: 'comment-checker', when: 'audit the comments in a diff or a set of files' },
  { id: 'lit-burnoff', when: 'clear generated bloat across a scope of files' },
  { id: 'lit-burnoff-file', when: 'clear generated residue from exactly one file' },
  { id: 'litresearch', when: 'research across sources: prior art, landscape, disputed claims' },
  { id: 'wikify', when: 'save findings to, or query, the task wiki under .litgravity/wiki' },
  { id: 'lit-comprehend', when: 'explain agent-written work so a person can follow it' },
  { id: 'lit-humanizer', when: 'polish Korean or English prose into the writer\'s own voice' },
  { id: 'lit-handoff', when: 'before stopping or switching conversations' },
  { id: 'lit-init', when: 'orient in an unfamiliar repository and leave AGENTS.md behind' },
  { id: 'frontend-ui-ux', when: 'build or restyle a user interface (moved)' },
  { id: 'readme-studio', when: 'write or refresh a README from repository facts (moved)' },
  { id: 'lit-docx', when: 'a Word document, or DOCX/PDF converted to Markdown (moved)' },
  { id: 'lit-xlsx', when: 'an Excel workbook with live formulas (moved)' },
  { id: 'lit-pptx', when: 'a slide deck (moved)' },
  { id: 'lit-schematic', when: 'a P&ID, PFD, equipment layout, journal apparatus figure or isometric cutaway of real hardware (moved)' },
  { id: 'lit-scientific-visualization', when: 'a publication-ready figure from data (moved)' },
  { id: 'lit-diagram-drawer', when: 'an architecture, workflow or timeline diagram (moved)' },
  { id: 'lit-typographic-motion', when: 'a short film, kinetic type, lyric video or a seamless README cover loop (moved)' },
  { id: 'autoresearch', when: 'a budgeted experiment loop against a metric' },
  { id: 'structural-search', when: 'find or rewrite code by syntax shape' },
  { id: 'browser-drive', when: 'the answer only exists inside a running web page' },
  { id: 'lit-adhd', when: 'what to do now: `lit now` for this conversation, `lit adhd` across sessions; `detail`: board, `recap`: journey map' },
  { id: 'lit-team', when: 'two or more child agents behind one durable team packet' },
  { id: 'autoconference', when: 'a budgeted research conference: parallel researchers, review, synthesis' },
  { id: 'rules', when: 'which rules, AGENTS.md files and skills agy loads, and in what order' },
  { id: 'lsp', when: 'diagnostics, definitions and references through checker CLIs' },
  { id: 'lsp-setup', when: 'set up and verify a language checker for this project' },
];

export const SKILL_IDS = new Set(SKILL_ROUTES.map((r) => r.id));
// Skills that only read, ask or advise. None of them may arm a goal: only lit-plan's approval question does.
export const GOAL_NEVER = new Set(['lit-adhd', 'review-work', 'litresearch', 'lit-brainstorm', 'ultra-brainstorm', 'lit-crucible',
  'deep-interview', 'lit-comprehend', 'lit-handoff', 'lit-init', 'rules', 'lsp', 'comment-checker', 'browser-drive']);

// The run routes that get one goal question of their own when no plan carries a goal (see lib/goal.mjs). litgoal, the
// hand-held goal tool, and every GOAL_NEVER skill stay out.
export const LOOP_GOAL_ROUTES = new Set(['lit-loop', 'litwork', 'lit-hijack']);

// Six content families moved to the separate wjgoarxiv-skills repository. Each id keeps its route and a same-name
// pointer stub; the value is the family that holds the skill there. agy installs it from the repository's agy copy,
// one folder per skill (variants/litgravity/<id>), as a standalone user skill.
export const MOVED_SKILLS = {
  'lit-pptx': 'decks',
  'lit-docx': 'documents',
  'lit-xlsx': 'sheets',
  'lit-diagram-drawer': 'figures',
  'lit-schematic': 'figures',
  'lit-scientific-visualization': 'figures',
  'frontend-ui-ux': 'design',
  'visual-qa': 'design',
  'lit-typographic-motion': 'video-covers',
  'readme-studio': 'video-covers',
};
// Every folder agy 1.5.6 loads a bare skill from (probed 2026-11-12). A same-name skill in any of them competes with an
// installed copy, and agy keeps one without a word, so the preflight looks in all four.
export const AGY_SKILL_FOLDERS = ['.agents/skills', '_agents/skills', '~/.gemini/config/skills', '~/.gemini/skills'];
// Where a replaced or removed copy goes: a dated folder outside every folder above, so agy never loads it again.
export const EXTENSION_BACKUPS = '~/.gemini/extension-backups';
const CLONE = '<path to your wjgoarxiv-skills clone>';
const SCOPE_FOLDERS = { user: '~/.gemini/config/skills', project: '.agents/skills' };

/**
 * The four lines that install, update or (the second alone) remove a moved skill, pasted one at a time in zsh or bash:
 * look for every same-name skill, move an existing copy whole into a dated backup, copy into the emptied place, write
 * a receipt inside the copy. Project scope runs in the workspace root.
 */
export function extensionSteps(id, scope = 'user') {
  const root = SCOPE_FOLDERS[scope];
  const dest = `${root}/${id}`;
  const stamp = `$(date +%Y%m%d-%H%M%S)${scope === 'project' ? '-project' : ''}`;
  return {
    preflight: `find ${AGY_SKILL_FOLDERS.join(' ')} -maxdepth 2 -name SKILL.md -exec grep -l -E '^name: *"?${id}"? *$' {} + 2>/dev/null`,
    moveAside: `if [ -e ${dest} ] || [ -L ${dest} ]; then b=${EXTENSION_BACKUPS}/${stamp}; mkdir -p "$b" && mv ${dest} "$b/" && echo "moved to $b/${id}"; fi`,
    copy: `mkdir -p ${root} && [ ! -e ${dest} ] && cp -R "${CLONE}/variants/litgravity/${id}" ${dest}`,
    receipt: `printf '{"id":"%s","source":"%s","variant":"litgravity","installed_at":"%s"}\\n' ${id} "${CLONE}/variants/litgravity/${id}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ${dest}/.litfamily-extension.json`,
  };
}
export const extensionLines = (id, scope = 'user') => Object.values(extensionSteps(id, scope));
// The same four steps done by LitGravity's own CLI (`litgravity extensions`), a dry run until --yes.
export const EXTENSIONS_CLI = 'npx @litfamily/litgravity extensions';
export const extensionCommand = (id, scope = 'user') => `${EXTENSIONS_CLI} install ${id}${scope === 'project' ? ' --project' : ''} --yes`;
// Skill ids that are another name for a skill: typed whole, slashed or after `lit`, they take its route.
// `lit-recap` and `litrecap` open lit-adhd's recap view, with a one-line note that the skill moved there.
export const SKILL_ALIASES = {
  'lit-rewind': 'lit-adhd',
  'lit-recap': 'lit-adhd',
  litrecap: 'lit-adhd',
  'init-deep': 'lit-init',
  'korean-ai-slop-remover': 'lit-humanizer',
  'lit-korean': 'lit-humanizer',
};
export const RECAP_ALIASES = new Set(['lit-recap', 'litrecap']);
const skillId = (word) => (SKILL_IDS.has(word) ? word : SKILL_ALIASES[word]);

// The word after a leading `lit` picks the route: a word below, or any skill id typed whole (`lit debugging …`,
// `lit comment-checker …`); anything else falls back to lit-loop.
export const KEYWORD_ROUTES = {
  loop: 'lit-loop',
  hijack: 'lit-hijack',
  hijacking: 'lit-hijack',
  '하이재킹': 'lit-hijack',
  '하이잭': 'lit-hijack',
  plan: 'lit-plan',
  work: 'litwork',
  goal: 'litgoal',
  research: 'litresearch',
  review: 'review-work',
  start: 'start-work',
  recap: 'lit-adhd',
  status: 'lit-adhd',
  handoff: 'lit-handoff',
  init: 'lit-init',
  debug: 'debugging',
  interview: 'deep-interview',
  crucible: 'lit-crucible',
  commit: 'lit-commit',
  refactor: 'refactor',
  burnoff: 'lit-burnoff',
  'burnoff-file': 'lit-burnoff-file',
  // D2: brainstorm words
  brainstorm: 'lit-brainstorm',
  brainstorming: 'lit-brainstorm',
  ideation: 'lit-brainstorm',
  ideate: 'lit-brainstorm',
  idea: 'lit-brainstorm',
  ideas: 'lit-brainstorm',
  adhd: 'lit-adhd',
  rewind: 'lit-adhd',
  team: 'lit-team',
  conference: 'autoconference',
  rules: 'rules',
  lsp: 'lsp',
  diagnostics: 'lsp',
  'lsp-setup': 'lsp-setup',
  motion: 'lit-typographic-motion',
  film: 'lit-typographic-motion',
  video: 'lit-typographic-motion',
  '영상': 'lit-typographic-motion',
  explain: 'lit-comprehend',
  wikify: 'wikify',
  wiki: 'wikify',
  autoresearch: 'autoresearch',
  readme: 'readme-studio',
  deck: 'lit-pptx',
  slides: 'lit-pptx',
  pptx: 'lit-pptx',
  ppt: 'lit-pptx',
  docx: 'lit-docx',
  xlsx: 'lit-xlsx',
  schematic: 'lit-schematic',
  pid: 'lit-schematic',
  pfd: 'lit-schematic',
  cutaway: 'lit-schematic',
  '계통도': 'lit-schematic',
  '공정도': 'lit-schematic',
  '모식도': 'lit-schematic',
  '장치도': 'lit-schematic',
  diagram: 'lit-diagram-drawer',
  '다이어그램': 'lit-diagram-drawer',
  '도식': 'lit-diagram-drawer',
  figure: 'lit-scientific-visualization',
  plot: 'lit-scientific-visualization',
  frontend: 'frontend-ui-ux',
  ui: 'frontend-ui-ux',
  code: 'lit-code',
  tdd: 'lit-code',
  structural: 'structural-search',
  ast: 'structural-search',
  'ast-grep': 'structural-search',
  codemod: 'structural-search',
  typecheck: 'lsp',
  humanize: 'lit-humanizer',
  korean: 'lit-humanizer',
  '다듬어': 'lit-humanizer',
  '윤문': 'lit-humanizer',
};

// D3: `lit review` picks plan review or work review from what exists; `lit review plan|work` forces one. The skill
// owns the choice, the router only records which mode the user forced.
export const REVIEW_MODES = { plan: 'plan', work: 'work' };
// A5: `review-plan` is a route with no skill folder of its own: review-work with plan mode forced, read only. Typed
// first (bare or slashed), as `lit review-plan`, `lit plan review` or `lit 계획 리뷰`; `lit review plan` forces it too.
export const PLAN_REVIEW = 'review-plan';
export const ROUTE_ALIASES = Object.freeze([{ id: PLAN_REVIEW, route: 'review-work', mode: 'plan', forms: ['review-plan plans/<slug>.md', 'lit review plan', 'lit plan review', 'lit 계획 리뷰', '/litgravity:review-plan'] }]);
const PLAN_REVIEW_AFTER = /^(?:review|리뷰|검토)(?=$|[\s:,.!?])/iu;
const PLAN_FILE = /^[`'"]?[^\s`'"]+\.md[`'"]?[.!?]?$/u;
const planReviewHit = (task, keyword) => ({ route: 'review-work', keyword, bare: false, resume: false, restart: false, approve: null, direct: keyword === null, empty: false, reviewMode: 'plan', readOnly: true, ...(task ? { task } : {}) });

const FILM_COMPOUND = /모션\s?그래픽|타이포\s?모션|키네틱\s?타이포|가사\s?영상|오프닝\s?타이틀|타이틀\s?시퀀스|motion[- ]graphics?\b|kinetic[- ]typ(?:e|ography)\b|lyric video|title sequence|opening titles?\b|(?:motion|readme)[- ]cover|cover loop|커버\s?루프|모션\s?커버/i;
const VIDEO_NOUN = /영상|비디오|\bvideos?\b|\bclips?\b/i;
const MAKE_VERB = /만들|제작|뽑아|렌더|\b(?:make|create|produce|render|build|animate)\b/i;
const NOT_A_FILM = /자막|잘라|편집|썸네일|대본|요약|업로드|배경\s?영상|넣어|호버|안건|\b(?:trim|cut|captions?|subtitles?|embed|insert|thumbnail|script|summary|summari[sz]e|upload|background video|hover|motion tokens?|clip[- ]path|transcribe)\b/i;

// A task that asks for a finished film goes to the motion skill; footage editing, captions, embeds, thumbnails and UI
// motion stay where they were.
export function motionIntent(task) {
  const text = String(task ?? '');
  if (NOT_A_FILM.test(text)) return false;
  return FILM_COMPOUND.test(text) || (VIDEO_NOUN.test(text) && MAKE_VERB.test(text));
}

// Physical schematics: P&IDs, PFDs, apparatus figures, isometric cutaways. A strong noun names a drawing and routes
// alone; a weak noun needs a draw or make verb. Interface deliverables and chart nouns stay with their owners.
const SCHEMATIC_STRONG = /\bp\s?&\s?i\s?ds?\b|\bpfds?\b|\bbfds?\b|piping\s+(?:and|&)\s+instrumentation|process\s+flow\s+(?:diagram|sheet)s?|block\s+flow\s+diagrams?|\bplot\s+plans?\b|equipment\s+layouts?|experimental\s+(?:set\s?up|apparatus)|\bcut\s?aways?\b|컷어웨이|배관\s?계장도|계장도|공정\s?흐름도|공정도|모식도|장치도|실험\s?장치|피앤아이디|배치도|계통도|단면도/iu;
const SCHEMATIC_WEAK = /\bschematics?\b|\bisometric\b|\bapparatus\b|사시도|개략도|아이소메트릭|도면/iu;
const SCHEMATIC_CHART = /차트|그래프|\b(?:charts?|graphs?|plots?(?!\s+plans?\b))\b/iu;
const SCHEMATIC_DRAW_VERB = /\b(?:draw|drawing|drew|sketch|sketching|illustrate|illustrating|render|rendering|redraw)\b|그려|그리|그림|도식|작도/iu;
const SCHEMATIC_INTERFACE = /\b(?:dashboards?|landing\s?pages?|web\s?pages?|websites?|homepages?|web\s?apps?|apps?|screens?|admin\s?(?:panel|console)|user\s?interface|ui)\b|대시보드|웹사이트|랜딩|페이지|화면|앱/iu;
const SCHEMATIC_MAKE_VERB = /\b(?:make|making|create|creating|design|designing|build|lay\s?out)\b|만들|만드/iu;
const SCHEMATIC_OFFICE = /보고서|발표자료|슬라이드|문서|\b(?:reports?|slides?|presentations?|documents?)\b/iu;
// X16: an interface request picks one of four modes from its wording, and only after an interface noun is there. audit
// reads and reports (its writes are refused); harden covers states, input and accessibility; polish keeps the layout;
// build is everything else. A change verb beside an audit word, or a new-layout word beside polish, means build.
const UI_NOUN = /\b(?:dashboards?|landing\s?pages?|pages?|web\s?apps?|websites?|screens?|forms?|headers?|footers?|buttons?|components?|layouts?|navbars?|modals?|ui|ux|css|styles?)\b|대시보드|웹사이트|랜딩|페이지|화면|폼|헤더|버튼|컴포넌트|레이아웃/iu;
const AUDIT_WORD = /\b(?:audit|review|inspect|assess)\b|점검|검토|감사/iu;
const CHANGE_WORD = /\b(?:fix|change|edit|update|build|add|implement|rewrite|redesign)\b|고쳐|수정|바꿔|만들|추가/iu;
const HARDEN_WORD = /(?<!\b(?:don't|do not|not|no|never)\s+)\b(?:harden|accessib\w*|a11y|edge cases?|error states?|empty states?)\b|보강|접근성/iu;
const POLISH_WORD = /\b(?:polish|refine|tweak|tidy|restyle|style)\b|다듬|정돈/iu;
const NEW_LAYOUT = /\bnew (?:layout|page|section|feature|component)s?\b|새 (?:레이아웃|페이지|섹션|기능)/iu;
export function interfaceMode(task) {
  const text = String(task ?? '');
  if (!UI_NOUN.test(text)) return null;
  if (AUDIT_WORD.test(text)) return CHANGE_WORD.test(text) ? 'build' : 'audit';
  if (HARDEN_WORD.test(text)) return 'harden';
  if (POLISH_WORD.test(text)) return NEW_LAYOUT.test(text) ? 'build' : 'polish';
  return 'build';
}
export const INTERFACE_MODES = {
  build: 'build: make the change, then run the interface probe on it.',
  polish: 'polish: keep the layout and structure; change spacing, type, colour and states only.',
  audit: 'audit is read-only: read the interface and report findings by severity with file and line; change no file. Ask the user before any fix.',
  harden: 'harden: cover loading, empty, error and long-input states, keyboard use and labels; leave the look as it is.',
};

export function schematicIntent(task) {
  const text = String(task ?? '');
  if (SCHEMATIC_CHART.test(text)) return false;
  if (SCHEMATIC_INTERFACE.test(text) && !SCHEMATIC_DRAW_VERB.test(text)) return false;
  if (SCHEMATIC_OFFICE.test(text) && !SCHEMATIC_DRAW_VERB.test(text)) return false;
  if (SCHEMATIC_STRONG.test(text)) return true;
  return SCHEMATIC_WEAK.test(text) && (SCHEMATIC_DRAW_VERB.test(text) || SCHEMATIC_MAKE_VERB.test(text));
}

// A slide count beside a slide noun ("덱 10장", "a 10-slide deck") asks for the deck without a making verb.
const SLIDE_COUNT = /\d+\s?장|\b\d+[\s-]?slides?\b/u;
const SLIDE_NOUN = /덱|슬라이드|발표자료|프레젠테이션|피티|\bdecks?\b|\bslides?\b|\bpresentations?\b/iu;
const OFFICE_VERB = /만들|작성|써|쓰|뽑아|정리|\b(?:make|create|write|draft|prepare|build)\b/iu;
const PHOTO_NOT_SLIDE = /사진|이미지|보정|편집|촬영|\bphotos?\b|\bimages?\b/iu;
export function deckIntent(task) {
  const text = String(task ?? '');
  if (PHOTO_NOT_SLIDE.test(text)) return false;
  const counted = SLIDE_COUNT.test(text) && SLIDE_NOUN.test(text);
  return counted || (SLIDE_NOUN.test(text) && OFFICE_VERB.test(text));
}

// An English build-intent task ("build a landing page", "create a dashboard") goes to frontend-ui-ux.
// The verb and noun halves are both required so "build an API" or "design the schema" stay inert.
// Korean verbs (만들, 디자인, 꾸미, etc.) with a surface noun (화면, 페이지, 대시보드, 인터페이스) also route.
const UI_BUILD_VERB = /\b(?:build|create|make(?!\s+sure\b)|implement|code|develop)\b/u;
const UI_PAGE_NOUN = /\b(?:landing\s?page|web\s?page|website|web\s?site|homepage|home\s?page|dashboard|admin\s?(?:panel|console|ui)|settings\s?(?:page|screen)|(?:sign\s?up|log\s?in|checkout|pricing|profile|onboarding)\s?(?:page|screen|form|flow)|user\s?interface|web\s?ui|front\s?end|ui)\b/u;
const UI_DESIGN_VERB = /\b(?:re)?(?:design(?:ing|ed)?|styl(?:e|ing|ed)|skin(?:ning)?|theme|theming)\b|\b(?:mock\s?-?up|lay\s?out|polish(?:ing)?|revamp)\b|디자인|만들|만드|개편|꾸미|꾸며|다듬|배치|구성/u;
const UI_SURFACE_NOUN = /\b(?:ui|ux|interface|screen|page|view|component|layout|dashboard|css|styling|stylesheet|typography|palette|dark\s?mode|responsive)\b|화면|페이지|인터페이스|레이아웃|대시보드|컴포넌트|스타일|테마|다크\s?모드|반응형|디자인\s?시스템|사이드바|푸터|툴바|위젯/u;
const NON_INTERFACE_BUILD = /\b(?:grafana|kibana|datadog|metabase|looker|tableau|power\s?bi|backend|back\s?end|api|endpoint|docker|image|cli|migration|schema)\b/iu;
export function frontendIntent(task) {
  const text = String(task ?? '');
  if (NON_INTERFACE_BUILD.test(text)) return false;
  if (UI_BUILD_VERB.test(text) && UI_PAGE_NOUN.test(text)) return true;
  return UI_DESIGN_VERB.test(text) && UI_SURFACE_NOUN.test(text);
}

// Scientific figures and conceptual diagrams have route words only; as companions they are found by intent too.
const FIGURE_NOUN = /\b(?:plots?|charts?|graphs?|figures?|histograms?|heat\s?maps?)\b|그래프|차트|플롯|히스토그램|그림/iu;
const FIGURE_VERB = /\b(?:plot|chart|graph|draw|make|create|render|generate|visuali[sz]e)\b|그려|그리|만들|시각화/iu;
export function figureIntent(task) {
  const text = String(task ?? '');
  return FIGURE_NOUN.test(text) && FIGURE_VERB.test(text) && !SCHEMATIC_STRONG.test(text);
}
const DIAGRAM_NOUN = /\b(?:diagrams?|flow\s?charts?|architecture\s+(?:map|diagram|figure)|sequence\s+diagrams?|timelines?)\b|다이어그램|도식|흐름도|구조도/iu;
export function diagramIntent(task) {
  const text = String(task ?? '');
  return DIAGRAM_NOUN.test(text) && !schematicIntent(text);
}

// Every intent route a task matches, in the router's priority order. A `lit <task>` with no route word takes
// lit-loop, and these join it as companions in the skill plan (skill-plan.mjs).
export function intentRoutes(task) {
  const found = [];
  if (schematicIntent(task)) found.push('lit-schematic');
  if (motionIntent(task)) found.push('lit-typographic-motion');
  if (deckIntent(task)) found.push('lit-pptx');
  if (frontendIntent(task)) found.push('frontend-ui-ux');
  return found;
}
export function companionIntents(task) {
  const found = intentRoutes(task);
  if (figureIntent(task)) found.push('lit-scientific-visualization');
  if (diagramIntent(task)) found.push('lit-diagram-drawer');
  return found;
}

// Skill ids that route when typed first even without `lit` or a slash: names nobody types in ordinary prose.
const BARE_SKILL_WORDS = new Set(['ultra-brainstorm']);
const PLAN_HATCH = /^(?:\+[A-Za-z][A-Za-z-]{0,30}(?=$|\s)\s*)+/u;
const RESTART_WORDS = new Set(['new', 'restart']);
const CONTINUE_WORDS = new Set(['continue', 'resume']);
const APPROVE_WORDS = new Set(['approve', 'deny']);
// X18: `lit workflow` and `lit ultracode` run lit-loop and propose a run_workflow fan-out that starts only on a later yes.
export const WORKFLOW_WORDS = new Set(['workflow', 'ultracode']);
const SEPARATORS = /^[\s:,.!?]+/;
// `lit` as the object of a Korean "applied / switched on" modifier is talk about the product, not a request
// ("lit 바른게 좋네", "lit 켠 쪽", "lit 적용한 버전"; 9.174). Only these verbs: "lit 수정한거 확인해줘" keeps its route.
const PRODUCT_TALK = /^(?:바른|발린|켠|켜진|깐|깔린|입힌|붙인|적용한|적용된|설치한|설치된|넣은)\s?(?:게|거|것|건|쪽|버전|애)(?=$|[\s.,!?ㅋㅎ이가은는을를도])/u;
// A word followed straight by a file extension (`crucible.test.ts`, `plan.md`) is a file name, never a route word.
const FILE_EXT = /^(?:\.[A-Za-z0-9_-]+)+(?=$|[\s:,;!?)])/;
// The same for the activation word and a skill id typed first, where a sentence-final period may follow the name (`lit.md.`).
const FILE_EXT_END = /^(?:\.[A-Za-z0-9_-]+)+(?=$|[\s:,;!?)]|\.(?:$|\s))/;
const firstWord = (s) => {
  const word = /^([^\s:,.!?]+)/.exec(s)?.[1] ?? '';
  return (FILE_EXT.test(s.slice(word.length)) ? /^\S+/.exec(s)[0] : word).toLowerCase();
};

// Activation is case-sensitive on purpose: `lit` or `LIT` activates, a sentence-initial "Lit" stays prose.
// The result also says how the prompt re-enters: `bare` (no task text), `resume` (continue word), `restart`
// (`lit new` / `lit restart`), `empty` (nothing follows the keyword) and `direct` (a skill id typed as the first word, which is never a continue).
// `lit adhd detail` / `lit adhd 자세히` asks for the per-session detail under the board.
const ADHD_DETAIL = /(?:^|[\s,.:])(?:detail|details|detailed|자세히|자세하게|상세|상세히)(?=$|[\s,.!?])/iu;
const ADHD_RECAP = /^(?:recap|리캡|요약)(?=$|[\s,.:!?])/iu;
// The card is Korean unless the prompt asks for English in so many words; the hook passes the flag, the model never guesses.
// English only on an explicit ask: `--en` anywhere, `en` / `english` as the whole request after `adhd`, the phrase
// "in English", or 영어로. A passing mention ("english homework", "the en dash", 영어 공부) stays Korean.
const ADHD_EN_ANY = /(?:^|\s)--en(?=$|\s)|\bin english\b|영어로/iu;
const ADHD_EN_ALONE = /^(?:en|english)[.!?]*$/iu;
const wantsEnglish = (after) => ADHD_EN_ANY.test(after) || ADHD_EN_ALONE.test(after.trim());
const RECAP_WORDS = new Set(['recap', 'status']);
// After the recap word, a language word (`en`, `english`, `--en`, 영어로; `ko`, `korean`, `--ko`, 한국어로) picks the
// language and is never read as a conversation id; it may stand before or after the id. It counts only when nothing
// but language words and at most one id follows the recap word: `recap english homework session` stays Korean.
const RECAP_LANG = /^(?:--)?(?:(en|english)|(ko|korean))$|^(?:(영어로)|(한국어로))$/iu;
const RECAP_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{3,159}$/u;
function recapLanguage(hit, after) {
  // Closing punctuation comes off from the end, one character at a time: a regex over a long run of it is quadratic.
  const bare = (t) => { let end = t.length; while (end > 0 && '.!?'.includes(t[end - 1])) end -= 1; return t.slice(0, end); };
  const tokens = after.split(/\s+/u).filter(Boolean).map(bare);
  const words = tokens.filter((t) => RECAP_LANG.test(t));
  const kept = tokens.filter((t) => !RECAP_LANG.test(t));
  if (!words.length || kept.length > 1 || (kept.length === 1 && !(RECAP_ID.test(kept[0]) && /\d/u.test(kept[0])))) return after;
  const m = RECAP_LANG.exec(words.at(-1));
  hit.lang = m[1] || m[3] ? 'en' : 'ko';
  return kept.join(' ');
}
// `recap [conversation]`: the recap view, of one conversation when an id (or its first 8 characters) follows.
function recapOf(hit, after, recap) {
  if (!recap) return;
  hit.recap = true;
  after = recapLanguage(hit, after);
  const id = /^[\s:,.]*([A-Za-z0-9][A-Za-z0-9._:-]{3,159})(?=$|\s)/u.exec(after)?.[1];
  if (id && /\d/u.test(id)) hit.recapOf = id;
}

// A run word typed last (`fix the parser bug lit`, `로그인 버튼 고쳐줘 lit-loop`) takes the route it takes typed first,
// and the words before it are the task. Only the run words count there, with the same case rule as the leading word;
// a question mark after the word, or no words before it, leaves the prompt to the leading rule.
const TRAILING_RUN = /(?<=^|[\s,:!])(lit|lit-loop|litwork|lit-hijack)[.!]*$/iu;
function trailingRoute(prompt) {
  const text = prompt.trim();
  if (text.startsWith('```')) return null;
  const m = TRAILING_RUN.exec(text);
  if (!m || (m[1] !== m[1].toLowerCase() && m[1] !== m[1].toUpperCase())) return null;
  const task = text.slice(0, m.index).replace(/[\s,.:!]+$/u, '');
  if (!task) return null;
  const word = m[1].toLowerCase();
  const route = word === 'lit' ? 'lit-loop' : word;
  return { route, keyword: null, bare: false, resume: false, restart: false, approve: null, direct: false, empty: false, trailing: true, task };
}

export function detectRoute(prompt) {
  if (typeof prompt !== 'string') return null;
  return leadingRoute(prompt) ?? trailingRoute(prompt);
}

function leadingRoute(prompt) {
  let text = prompt.trimStart();
  if (text.startsWith('```')) return null;
  const slash = /^\/(?:litgravity:)?(?=[a-z])/.exec(text);
  if (slash) text = text.slice(slash[0].length);
  const m = /^([A-Za-z][A-Za-z-]*)(?=$|[\s:,.!?])/.exec(text);
  if (!m) return null;
  const token = m[1];
  const lower = token.toLowerCase();
  if (token !== lower && token !== token.toUpperCase()) return null;
  if (lower === 'lit') {
    if (slash) return null;
    // `lit.md`, `lit.json`, `lit.config.mjs`: `lit` joined to an extension is a file name, not an activation.
    if (FILE_EXT_END.test(text.slice(token.length))) return null;
    let rest = text.slice(token.length).replace(SEPARATORS, '');
    if (PRODUCT_TALK.test(rest)) return null;
    // `lit +viz +ui <task>` names the skill plan outright; the words after the `+` names route as usual.
    const hatch = PLAN_HATCH.exec(rest);
    const forced = hatch ? hatch[0].trim().split(/\s+/u).map((w) => w.slice(1).toLowerCase()) : null;
    if (hatch) rest = rest.slice(hatch[0].length).replace(SEPARATORS, '');
    let word = firstWord(rest);
    const restart = RESTART_WORDS.has(word);
    if (restart) {
      rest = rest.slice(word.length).replace(SEPARATORS, '');
      word = firstWord(rest);
    }
    const resume = !restart && CONTINUE_WORDS.has(word);
    const approve = !restart && !resume && APPROVE_WORDS.has(word);
    const bare = !restart && (word === '' || (resume && rest.slice(word.length).trim() === ''));
    const after = rest.slice(word.length).replace(SEPARATORS, '');
    if (!restart && word === PLAN_REVIEW) return planReviewHit(after, word);
    // `lit plan review process for PRs` asks for a plan, so only nothing or one plan file after it is a plan review.
    const reviewed = PLAN_REVIEW_AFTER.test(after) ? after.replace(PLAN_REVIEW_AFTER, '').replace(SEPARATORS, '') : null;
    if (!restart && (word === 'plan' || word === '계획') && reviewed !== null && (reviewed === '' || PLAN_FILE.test(reviewed))) {
      return planReviewHit(reviewed, word);
    }
    const route = KEYWORD_ROUTES[word] ?? skillId(word);
    const base = { keyword: route ? word : null, bare, resume, restart, approve: approve ? word : null, direct: false, empty: word === '' || (resume && rest.slice(word.length).trim() === '') };
    // No route word: lit-loop is the base loop, and the deliverables the task asks for join it as companions
    // (skill-plan.mjs) instead of replacing it.
    const hit = { route: route ?? 'lit-loop', ...base };
    const task = rest.slice(route && word ? word.length : 0).replace(SEPARATORS, '');
    if (task) hit.task = task;
    if (forced) hit.forced = forced;
    if (WORKFLOW_WORDS.has(word)) {
      hit.workflow = word;
      hit.keyword = word;
      if (after) hit.task = after;
    }
    if (hit.route === 'lit-adhd') {
      const after = rest.slice(word.length).replace(SEPARATORS, '');
      const recap = RECAP_WORDS.has(word) || RECAP_ALIASES.has(word) || ADHD_RECAP.test(after);
      hit.detail = !recap && ADHD_DETAIL.test(rest.slice(word.length));
      recapOf(hit, recap && !RECAP_WORDS.has(word) && !RECAP_ALIASES.has(word) ? after.replace(ADHD_RECAP, '') : after, recap);
      if (RECAP_ALIASES.has(word) || RECAP_WORDS.has(word)) hit.recapMoved = true;
      if (wantsEnglish(rest.slice(word.length).replace(SEPARATORS, ''))) hit.lang = 'en';
    }
    if (hit.route === 'review-work') {
      hit.reviewMode = REVIEW_MODES[firstWord(rest.slice(word.length).replace(SEPARATORS, ''))] ?? null;
      if (hit.reviewMode === 'plan') hit.readOnly = true;
    }
    return hit;
  }
  if (lower === PLAN_REVIEW) return planReviewHit(text.slice(token.length).replace(SEPARATORS, ''), null);
  const id = skillId(lower);
  // A skill id followed straight by a file extension (`lit-loop.md`, `litwork.mjs`) is a file name.
  if (id && FILE_EXT_END.test(text.slice(token.length))) return null;
  if (id && (lower.startsWith('lit') || slash || BARE_SKILL_WORDS.has(lower))) {
    const hit = { route: id, keyword: null, bare: false, resume: false, restart: false, direct: true, empty: false };
    // A run skill typed first (`lit-loop fix the parser`) carries its task, so the goal question has an objective.
    if (LOOP_GOAL_ROUTES.has(id)) {
      const task = text.slice(token.length).replace(SEPARATORS, '');
      if (task) hit.task = task;
    }
    if (id === 'lit-adhd') {
      const after = text.slice(token.length).replace(SEPARATORS, '');
      const recap = RECAP_ALIASES.has(lower) || ADHD_RECAP.test(after);
      hit.detail = !recap && ADHD_DETAIL.test(text.slice(token.length));
      recapOf(hit, RECAP_ALIASES.has(lower) ? after : after.replace(ADHD_RECAP, ''), recap);
      if (RECAP_ALIASES.has(lower)) hit.recapMoved = true;
      if (wantsEnglish(text.slice(token.length).replace(SEPARATORS, ''))) hit.lang = 'en';
    }
    return hit;
  }
  return null;
}
