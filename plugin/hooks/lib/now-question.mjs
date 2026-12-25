// Is a prompt nothing but a question about where things stand or what the user has to do ("현재 상황은?", "내가 뭐하면
// 돼?", "What's next?")? A closed grammar decides, not a word search: each sentence must be built from the parts below
// and hold nothing else, and the prompt needs at least one question part. One word left over makes it a task ("현재 상황
// 표를 README에 넣어줘"). The raw prompt is read, so a quote mark, a backtick or a tag is a leftover as well.
const MAX_CHARS = 160;
const any = (...parts) => `(?:${parts.join('|')})`;

// In a list of endings the longer form comes first: the scanner takes the first alternative that fits.
const KO = (() => {
  const now = any('지금', '현재', '이제') + any('은', '는') + '?';
  const next = '(?:그\\s*)?다음' + any('은', '에는', '에', '엔') + '?';
  const me = any('내가', '나는', '난', '제가', '저는', '전');
  const lead = `(?:${any(now, next, me, '그러면', '그럼')}\\s*)*`;
  const ending = any('요', '니까', '니', '나요?', '냐', '닝', '지', '죠', '까요?', '는\\s*지', '는\\s*(?:거야|거니|건가요?)', '는가', '려나') + '?';
  const todo = any(`하면\\s*${any('돼', '되', '될', '됩', '됨')}`, `해야\\s*${any('돼', '되', '될', '됩', '됨', '해', '하', '할', '함', '합')}`);
  const thing = any('은', '이', '는') + '?' + `(?:\\s*${any('뭐야', '뭐지', '뭐니', '뭐예요', '뭔가요', '무엇인가요', '있어', '있나요?', '있지', '없어', '없나요?', '없지')})?`;
  const state = any(`(?:진행\\s*중인\\s*)?(?:${any('진행', '작업', '진척')}\\s*)?${any('상황', '현황', '상태')}`, `진행\\s*${any('률', '율', '도')}`, '진척도');
  return { now, lead, ending, todo, thing, state };
})();

// Plain wordings are a question by themselves. An `unsure` one is also a statement or an order ("기다려", "지금은"), so
// its sentence needs a question mark or a word such as "알려줘".
const PLAIN = [
  `(?:${KO.now}\\s*|현\\s*)?(?:전체(?:적인)?\\s*)?${KO.state}${any('은', '는', '이', '을', '를')}?(?:\\s*${any('어때', '어떤가요?', '어떻게\\s*(?:돼|되나요?|됐어)', '뭐야')})?`,
  `(?:${KO.now}\\s*)?${any('어떤', '무슨')}\\s*${any('상황', '상태')}${any('이야', '이지', '이에요', '인가요?', '이니')}?`,
  `${KO.lead}${any('뭐를?', '머', '뭘', '무엇을', '무얼')}\\s*${KO.todo}${KO.ending}(?:\\s*${KO.lead})?`,
  "(?:(?:how|what)(?:'s|\\s+is)\\s+|(?:show|give|tell|check)\\s+(?:me\\s+)?)?(?:the\\s+|our\\s+)?(?:(?:current|overall|latest)\\s+)?(?:progress\\s+status|status|progress)(?:\\s+(?:update|now|so\\s+far))?",
  "how(?:'s|\\s+is)\\s+it\\s+(?:going|now|looking)(?:\\s+now)?",
  'where\\s+(?:are\\s+we|do\\s+we\\s+stand)(?:\\s+now)?',
  'eta',
  'what\\s+(?:should|can|must)\\s+i\\s+do(?:\\s+(?:now|next))?',
  'what\\s+do\\s+i\\s+(?:need|have)\\s+to\\s+do(?:\\s+(?:now|next))?',
  "what(?:'s|\\s+is)\\s+(?:next|left|remaining)(?:\\s+(?:now|to\\s+do))?",
];
const UNSURE = [
  any('지금은', '현재는'),
  `(?:${KO.now}\\s*)?어디까지\\s*(?:진행\\s*)?${any('됐', '되었', '왔')}${any('어요?', '나요?', '니', '지', '습니까')}`,
  `아직(?:도)?\\s*${any('작업', '진행', '실행')}\\s*중${any('이야', '인가요?', '이에요', '이니')}?`,
  `(?:앞으로\\s*)?얼마나\\s*(?:더\\s*)?${any('남았', '걸려', '걸릴까', '걸리')}${any('어요?', '나요?', '니', '지', '요', '죠')}?`,
  `언제\\s*(?:쯤\\s*)?(?:다\\s*)?끝${any('나', '날까')}${any('요', '나요', '니')}?`,
  `${KO.lead}${any('해야\\s*(?:할|하는|될|되는)', '할')}\\s*${any('것', '거', '게', '일')}${KO.thing}`,
  `${KO.lead}(?:그냥\\s*)?${any(`기다리면\\s*${any('돼', '되', '될', '됩')}${KO.ending}`, '기다려(?:야\\s*(?:해|돼|하나|되나)요?)?', '기다릴까요?')}`,
  `${KO.lead}남은\\s*${any('작업', '일', '할\\s*일', '것', '거', '건', '게', '단계')}${KO.thing}`,
  'how\\s+(?:much|long)\\s+(?:more|longer|(?:more\\s+)?time\\s+(?:is\\s+)?left|is\\s+left)',
  'when\\s+(?:will|does)\\s+(?:it|this)\\s+(?:be\\s+(?:done|finished)|finish|end)',
  '(?:should|do)\\s+i\\s+(?:just\\s+)?(?:(?:need|have)\\s+to\\s+)?wait',
];
// Words about language or form, which may stand beside a question.
const TELL = any(`(?:좀\\s*)?${any('알려', '보여', '말해', '설명해', '요약해', '정리해')}\\s*${any('줘요?', '주세요', '줄래요?', '봐')}`, '(?:inform|tell|show)\\s+me');
const FORM = [
  TELL,
  `(?:${any('아주', '더', '좀')}\\s*)?${any('(?:알기|이해하기|보기)\\s*쉽게', '쉽게', '간단히', '간단하게', '간략히', '간략하게', '짧게', '자세히', '자세하게', '한눈에')}`,
  `${any('한국말', '한국어', '한글', '영어', '우리말')}(?:로)?`,
  '(?:in\\s+)?(?:ko-kr|en-us|korean|english)(?:\\s*(?:으로|로))?',
  'eli5(?:\\s*(?:으로|로))?',
  '(?:in\\s+)?(?:an?\\s+)?ascii(?:\\s*(?:형태|형식|그림|도표|format|art|chart))?(?:\\s*(?:으로|로))?',
  `${any('표', '그림', '도표')}로`,
  '(?:with\\s+)?(?:progress|gauge)\\s*bar(?:\\s*(?:으로|로|expression))?',
  any('please', 'plz', 'briefly', 'simply', '좀', '그럼', '혹시', '다시'),
];

const part = (kind) => (source) => ({ kind, at: new RegExp(source, 'uy') });
const PARTS = [...PLAIN.map(part('plain')), ...UNSURE.map(part('unsure')), ...FORM.map(part('form'))];
const TELLS = new RegExp(TELL, 'u');
const LATIN = /^[a-z0-9]{2}$/u;

// The kinds of part a sentence is made of, the longest match at each place, or null when something is left over.
function kindsIn(sentence) {
  const kinds = [];
  for (let i = 0; i < sentence.length;) {
    if (sentence[i] === ' ') { i += 1; continue; }
    let end = i;
    let kind = null;
    for (const p of PARTS) {
      p.at.lastIndex = i;
      const stop = i + (p.at.exec(sentence)?.[0].trimEnd().length ?? 0);
      // A match may not end inside a Latin word ("status" in "statuses").
      if (stop > end && !LATIN.test(sentence.slice(stop - 1, stop + 1))) [end, kind] = [stop, p.kind];
    }
    if (!kind) return null;
    kinds.push(kind);
    i = end;
  }
  return kinds;
}

// Every sentence of the text with its parts and whether it ends as a question.
function sentences(text) {
  const flat = text.toLowerCase().normalize('NFC').replaceAll('’', "'").replace(/[ \t]+/gu, ' ');
  return [...flat.matchAll(/([^?？!.,…~\r\n]+)([?？!.,…~\r\n ]*)/gu)]
    .map((m) => ({ words: m[1].trim(), asked: /[?？]/u.test(m[2]) }))
    .filter((s) => s.words)
    .map((s) => ({ ...s, kinds: kindsIn(s.words) }));
}

const readable = (prompt) => typeof prompt === 'string' && prompt.length <= MAX_CHARS;

/** Whether the whole prompt, typed without `lit`, asks where things stand or what the user has to do. */
export function isStatusQuestion(prompt) {
  if (!readable(prompt)) return false;
  const all = sentences(prompt);
  return all.every(({ words, asked, kinds }) => kinds && (asked || !kinds.includes('unsure') || TELLS.test(words)))
    && all.some(({ kinds }) => kinds.some((k) => k !== 'form'));
}

/** Whether the prompt is `lit now` (`lit 지금`, `lit 현황`), alone or with only such a question or form words after it. */
export function isNowRoute(prompt) {
  if (!readable(prompt)) return false;
  const rest = /^\s*(?:lit|LIT)[\s:,.!?]+(?:now|NOW|지금|현황)(?:은|는)?(?![A-Za-z0-9_-])(.*)$/su.exec(prompt)?.[1];
  return rest !== undefined && sentences(rest).every(({ kinds }) => kinds);
}

export const asksStatus = (prompt) => isStatusQuestion(prompt) || isNowRoute(prompt);
