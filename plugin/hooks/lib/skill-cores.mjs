// The working core of each skill a `lit` skill plan can name as a companion: the few steps that decide the outcome,
// carried in the plan block so the model has them without a read_file step (a skill that is only named is
// easily skipped). The SKILL.md stays the source for depth; a core never replaces it. The wording is
// factual on purpose, because out-of-band text that shouts orders can read as an injected instruction.
// test/skill-cores.test.mjs pins both byte limits.
export const CORE_MAX_BYTES = 900;
export const CORES_MAX_BYTES = 2400;

export const SKILL_CORES = Object.freeze({
  debugging: [
    '1. Reproduce the failure with the smallest command that shows it, and keep that command.',
    '2. Write down at least three causes that could explain it, each with the observation that tells it apart.',
    '3. Look at runtime values (a print, a debugger, test output) rather than reasoning from the code alone; drop the causes the observations rule out.',
    '4. A cause is confirmed when changing it turns the failure on and off.',
    '5. Add a test that fails before the fix, make the smallest fix, then run the reproduction and the nearby tests again.',
    '6. Remove every print and temporary file added while debugging.',
  ].join('\n'),
  refactor: [
    '1. Before moving code, run the tests that cover it; add a characterization test where the current output is not pinned.',
    '2. Public names, signatures and outputs stay the same; callers outside the change do not notice it.',
    '3. Move in small steps (extract, rename, inline) and run the same tests after each one.',
    '4. Done means the tests that passed before still pass and the diff changes structure only.',
  ].join('\n'),
  'review-work': [
    '1. Read the whole diff and the code around it before judging.',
    '2. Five lanes: scope (only what was asked), tests and evidence, packaging, security, and whether the real surface works.',
    '3. Findings come first, most severe first, each with file:line, what goes wrong and when.',
    '4. A finding is real only when the failing input or state can be named; otherwise it is a question.',
    '5. Fixes come after the findings, and only when asked.',
  ].join('\n'),
  litresearch: [
    '1. Split the question into a few sub-questions and note which source answers each (code, official docs, papers, web).',
    '2. Primary sources first: official docs, source code at a pinned version, the paper itself.',
    '3. Follow each strong lead one step further to its origin; a claim seen only in a summary stays unverified.',
    '4. Check claims that sources disagree on before relying on them.',
    '5. The answer leads with the recommendation, then the evidence, with a link or file:line for each material claim.',
  ].join('\n'),
  'structural-search': [
    '1. Search by syntax (ast-grep patterns, language-server references) where text search would hit comments, strings or look-alikes.',
    '2. Start with one exact pattern, check a few hits by hand, then widen.',
    '3. For a rewrite, preview the matches before applying, then run the tests.',
  ].join('\n'),
  'lit-humanizer': [
    '1. The writer\'s meaning, facts, numbers, names and stated uncertainty stay exactly as they are.',
    '2. Template scaffolding goes: status labels, stacked disclaimers, chatbot closers, filler transitions.',
    '3. Say what something is before its caveat, and give each caveat once.',
    '4. Match the writer\'s register and language, and read the result for rhythm.',
  ].join('\n'),
  'lit-crucible': [
    '1. Before planning, restate the goal, the scope, the non-goals and the evidence that would prove it done.',
    '2. Look for the risks a first plan misses: data loss, hidden coupling, compatibility, rollback, security.',
    '3. For each risk, name the check that would catch it (a test, a dry run, a backup).',
    '4. Keep only constraints backed by a file, a command or the user\'s words, and carry them into the plan.',
  ].join('\n'),
});

/** The cored ids among `ids`, in order. */
export const coredIds = (ids) => (ids ?? []).filter((id) => Object.hasOwn(SKILL_CORES, id));

/** The core blocks for `ids`, in order, within the total byte budget. */
export function coresFor(ids) {
  const out = [];
  let used = 0;
  for (const id of coredIds(ids)) {
    const block = `Core of ${id}:\n${SKILL_CORES[id]}`;
    const size = Buffer.byteLength(block, 'utf8');
    if (used + size > CORES_MAX_BYTES) break;
    out.push(block);
    used += size;
  }
  return out;
}
