import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN_ROOT, safeId } from './common.mjs';
import { asksStatus, isNowRoute } from './now-question.mjs';
import { detectRoute } from './routes.mjs';
import { findStep } from './transcript.mjs';

// `lit now` and the plain status questions: a view of lit-adhd that picks its own range. A conversation that has been
// asked for work answers about itself (references/lit-now.md); a fresh one shows the lit-adhd card. The hook only adds
// the note: it starts no route and writes no record, so running work and a waiting question stay as they are.

const ANSWER = join(PLUGIN_ROOT, 'references', 'lit-now.md');
const COLLECTOR = join(PLUGIN_ROOT, 'skills', 'lit-adhd', 'scripts', 'rewind.mjs');

// The transcript decides, not a record of ours: agy appends to it on a resume and across a compaction (CHECKPOINT).
const isWork = ({ type, request }) => type === 'CHECKPOINT'
  || (type === 'USER_INPUT' && Boolean(request) && !asksStatus(request) && detectRoute(request)?.route !== 'lit-adhd');

// The card's language: the one the prompt names, else Korean for a prompt with Hangul, else the model's to pick.
function cardLanguage(prompt) {
  if (/영어|\b(?:english|en-us)\b/iu.test(prompt)) return 'en';
  return /\p{Script=Hangul}|\b(?:korean|ko-kr)\b/iu.test(prompt) ? 'ko' : 'LANG';
}

/** The note for a prompt that only asks where things stand, or null for any other prompt. */
export function nowNote(payload, prompt) {
  if (!asksStatus(prompt)) return null;
  const typed = isNowRoute(prompt);
  const head = typed
    ? 'LitGravity: the user typed `lit now`. Begin your reply with the line `🔥 LIT IGNITED · lit-now` exactly once.'
    : 'LitGravity: this whole message asks where things stand or what the user does now.';
  if (!findStep(payload.transcriptPath, isWork)) {
    const lang = cardLanguage(prompt);
    const pick = lang === 'LANG' ? ' LANG is `ko` or `en`, the one you answer this user in.' : '';
    return `${head} This conversation has done no work yet, so show the card of the recent ones: run \`node ${COLLECTOR} --brief --lang ${lang} --session ${safeId(payload.conversationId)}\` once and print its output exactly as your reply.${pick} Read-only: start nothing. If the command is refused, say so in one line.`;
  }
  if (!typed) {
    return `${head} Read ${ANSWER} and answer about this conversation in its five parts, in the user's language; always say what the user does now, or that they can wait. Read-only: start, write and approve nothing; a question still open stays open. Then go on with any work that was running, in the same turn.`;
  }
  return `${head} Then answer about this conversation as follows.\n\n${readFileSync(ANSWER, 'utf8').trim()}`;
}
