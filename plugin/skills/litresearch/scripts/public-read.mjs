#!/usr/bin/env node
// public-read.mjs: read one public https page and say plainly whether it is content.
//
//   node public-read.mjs <https-url> [--json]          (also: npx @litfamily/litgravity public-read <url>)
//
// It uses lit-hijack's guarded fetcher (public addresses only on every redirect, the connection pinned to the checked
// address, a size cap, no cookie or credential sent). The verdict is one of: strong (PASS), auth-required, not-found,
// rate-limited, blocked (a bot challenge), fetch-error (an error status, an empty page, a fetch that failed) and
// invalid-input. A login wall, a challenge page or an error body is never printed as the source's text.
// Output: `PUBLIC_READ_PASS: <url>`, `# <title>`, the text; or `PUBLIC_READ_STOP: <status> <reason>` and one line.
// Exit 0 pass, 2 any stop, 64 bad input.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchBytes, htmlToText } from '../../lit-hijack/scripts/hijack.mjs';

const TEXT_MAX = 60_000;
const LOGIN = /<input\b[^>]*type\s*=\s*["']?password/iu;
const CHALLENGE = /challenge-form|cf-challenge|cf_chl_|just a moment\.\.\.|attention required!|checking your browser|g-recaptcha|h-captcha|px-captcha/iu;

const stop = (status, reason, extra = {}) => ({ verdict: { status, reason }, code: 2, lines: [`PUBLIC_READ_STOP: ${status} ${reason}`, extra.message ?? 'The page was not read as content; use another source or ask the user for the text.'], ...extra });

function fromStatus(code) {
  if (code === 401 || code === 403 || code === 407) return stop('auth-required', `http-${code}`, { message: 'The source needs a login; LitGravity sends no credential, so it was not read.' });
  if (code === 404 || code === 410) return stop('not-found', `http-${code}`);
  if (code === 429) return stop('rate-limited', 'http-429', { message: 'The host asked to slow down; try again later or use another source.' });
  return stop('fetch-error', `http-${code}`);
}

/** Reads `input` (an https URL). `request` and `lookup` are passed to the fetcher, for tests. */
export async function publicRead(input, { request, lookup } = {}) {
  const url = String(input ?? '').trim();
  if (!/^https:\/\/[^\s]+$/iu.test(url)) {
    return { verdict: { status: 'invalid-input', reason: 'not-an-https-url' }, code: 64, lines: ['public-read requires an https URL (for example https://example.org/page). Nothing was fetched.'] };
  }
  let got;
  try {
    got = await fetchBytes(url, { ...(request ? { request } : {}), ...(lookup ? { lookup } : {}) });
  } catch (error) {
    const status = /answered HTTP (\d{3})/u.exec(String(error?.message))?.[1];
    return status ? fromStatus(Number(status)) : stop('fetch-error', 'fetch-failed', { message: `The fetch failed: ${String(error?.message ?? error).slice(0, 200)}` });
  }
  const raw = got.buffer.toString('utf8');
  const html = /html/iu.test(got.type) || /<html|<body|<title/iu.test(raw);
  if (html && CHALLENGE.test(raw)) return stop('blocked', 'challenge-detected', { message: 'The page is a bot check, not the source; it was not read.' });
  if (html && LOGIN.test(raw)) return stop('auth-required', 'login-form', { message: 'The page asks for a login; LitGravity sends no credential, so it was not read.' });
  const title = html ? (/<title[^>]*>([\s\S]*?)<\/title>/iu.exec(raw)?.[1] ?? '').replace(/\s+/gu, ' ').trim() : '';
  const text = (html ? htmlToText(raw) : raw).trim();
  if (!text) return stop('fetch-error', 'empty-page');
  return {
    verdict: { status: 'strong', reason: 'content' }, code: 0, url: got.finalUrl, title,
    lines: [`PUBLIC_READ_PASS: ${got.finalUrl}`, ...(title ? [`# ${title}`] : []), text.slice(0, TEXT_MAX)],
  };
}

export async function run(argv = process.argv.slice(2), print = (line) => process.stdout.write(`${line}\n`)) {
  const json = argv.includes('--json');
  const [input] = argv.filter((a) => a !== '--json');
  const result = await publicRead(input);
  if (json) print(JSON.stringify({ input: input ?? null, verdict: result.verdict, url: result.url ?? null, title: result.title ?? null, text: result.code === 0 ? result.lines.slice(result.title ? 2 : 1).join('\n') : null }));
  else for (const line of result.lines) print(line);
  return result.code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().then((code) => { process.exitCode = code; }, (error) => { process.stderr.write(`public-read: ${error.message}\n`); process.exitCode = 2; });
}
