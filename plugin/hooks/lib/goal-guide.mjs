// The answer guide under a goal question. agy shows hook text only through the model, so every goal question reaches
// the user inside a model-written reply; the guide is Markdown the model puts right under the unchanged question line.
// One option list per question: the question's `(yes / …)` choices and the guide's rows are both built from it.
export const GOAL_ANSWERS = Object.freeze({
  plan: Object.freeze({
    title: 'approve plan · start work · set goal',
    rows: Object.freeze([
      ['yes', 'Starts the work now and arms this goal; the reply gives the /goal line to paste'],
      ['edit', "Change the goal's check first"],
      ['no', 'Nothing starts'],
    ]),
  }),
  // `yes goal` is an answer only while the start question carries a goal on offer (a plan without `goal: native`
  // whose check can be a goal); a start question with no goal to offer keeps `(yes / no)`.
  start: Object.freeze({
    title: 'approve plan · start work',
    rows: Object.freeze([
      ['yes', 'Starts the work now, with no goal'],
      ['yes goal', 'Starts the work now and arms this goal; the reply gives the /goal line to paste', 'offer'],
      ['no', 'Nothing starts'],
    ]),
  }),
  loop: Object.freeze({
    title: 'set goal for this lit-loop',
    rows: Object.freeze([
      ['yes', 'Gives the /goal line to paste; agy checks it once pasted, LitGravity does not'],
      ['no', 'Keeps working without a goal'],
    ]),
  }),
});

// The rows of one question: an `offer` row only when a goal is on offer.
const rowsFor = (kind, condition) => GOAL_ANSWERS[kind].rows.filter(([, , needs]) => needs !== 'offer' || typeof condition === 'string');

/** `(yes / edit / no)`, `(yes / yes goal / no)` or `(yes / no)`: the choices printed at the end of the question line. */
export const answerChoices = (kind, condition = null) => `(${rowsFor(kind, condition).map(([word]) => word).join(' / ')})`;

// A condition holds backticks (`npm test`), so it needs the double-backtick span to stay one code span.
const goalSpan = (condition) => (condition.includes('`') ? `\`\` /goal ${condition} \`\`` : `\`/goal ${condition}\``);

/** The Markdown guide for one question; `condition` is null for a start question with no goal on offer. */
export const answerGuide = (kind, condition = null) => {
  const { title } = GOAL_ANSWERS[kind];
  const lines = [`**▶ Answer: ${title}**`, ''];
  if (typeof condition === 'string') lines.push(`Goal: ${goalSpan(condition)}`, '');
  lines.push('| Type | What happens |', '|---|---|', ...rowsFor(kind, condition).map(([word, effect]) => `| **\`${word}\`** | ${effect} |`), '', 'Type the answer alone.');
  return lines.map((line) => (line ? `> ${line}` : '>')).join('\n');
};
