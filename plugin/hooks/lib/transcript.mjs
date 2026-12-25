import { openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

const TAIL_BYTES = 512 * 1024;

// The hook payload carries no prompt text. agy writes the conversation to `transcriptPath` (JSONL, one step per line)
// and the newest USER_INPUT step holds the prompt inside a <USER_REQUEST> block.
function tailText(file) {
  const fd = openSync(file, 'r');
  try {
    const { size } = fstatSync(fd);
    const start = Math.max(0, size - TAIL_BYTES);
    const buf = Buffer.alloc(size - start);
    readSync(fd, buf, 0, buf.length, start);
    const text = buf.toString('utf8');
    // A read that starts mid-file begins with a partial line; drop it.
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } finally {
    closeSync(fd);
  }
}

export function extractRequest(content) {
  if (typeof content !== 'string') return null;
  const m = /<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/.exec(content);
  return (m ? m[1] : content).trim();
}

// The text of the newest model reply that has any, or null.
export function lastModelText(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;
  let text;
  try {
    text = tailText(transcriptPath);
  } catch {
    return null;
  }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (!lines[i].includes('"PLANNER_RESPONSE"')) continue;
    try {
      const rec = JSON.parse(lines[i]);
      if (rec?.type === 'PLANNER_RESPONSE' && typeof rec.content === 'string' && rec.content.trim()) return rec.content.trim();
    } catch { /* partial line */ }
  }
  return null;
}

// The prompt as typed: only the one line break agy puts on each side of the block is removed, so an approval word
// that must be typed exactly can tell a trailing space or newline apart.
export function rawRequest(content) {
  if (typeof content !== 'string') return null;
  const m = /<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/.exec(content);
  return m ? m[1] : content;
}

// The newest model reply after the newest prompt, or '' when the model has not answered this prompt yet.
export function lastModelReply(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return '';
  let text;
  try { text = tailText(transcriptPath); } catch { return ''; }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].includes('"USER_INPUT"')) return '';
    if (!lines[i].includes('"PLANNER_RESPONSE"')) continue;
    try {
      const rec = JSON.parse(lines[i]);
      if (rec?.type === 'PLANNER_RESPONSE' && typeof rec.content === 'string') return rec.content;
    } catch { /* partial line */ }
  }
  return '';
}

const HEAD_CHUNK = 64 * 1024;
const HEAD_LIMIT = 4 * 1024 * 1024;

// Whether some step from the top of the conversation satisfies `test({ type, request })`, where `request` is the typed
// text of a USER_INPUT step. It stops at the first one, so a long transcript costs one short read. A file that cannot be
// read, or has settled nothing after HEAD_LIMIT, answers true.
export function findStep(transcriptPath, test) {
  let fd;
  const hit = (line) => {
    try {
      const rec = JSON.parse(line);
      return test({ type: rec.type, request: rec.type === 'USER_INPUT' ? extractRequest(rec.content) : null });
    } catch {
      return false; // partial line
    }
  };
  try {
    fd = openSync(transcriptPath, 'r');
    const decoder = new StringDecoder('utf8');
    const buf = Buffer.alloc(HEAD_CHUNK);
    let rest = '';
    for (let total = 0; total < HEAD_LIMIT;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (n === 0) return hit(rest);
      total += n;
      const lines = (rest + decoder.write(buf.subarray(0, n))).split('\n');
      rest = lines.pop();
      if (lines.some(hit)) return true;
    }
    return true;
  } catch {
    return true;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// {text, raw, stepIndex} of the newest user prompt, or null when the transcript is absent or has none.
export function lastUserRequest(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;
  let text;
  try {
    text = tailText(transcriptPath);
  } catch {
    return null;
  }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (!lines[i].includes('"USER_INPUT"')) continue;
    let rec;
    try { rec = JSON.parse(lines[i]); } catch { continue; }
    if (rec && rec.type === 'USER_INPUT') {
      const request = extractRequest(rec.content);
      if (request !== null) return { text: request, raw: rawRequest(rec.content), stepIndex: Number.isInteger(rec.step_index) ? rec.step_index : null };
    }
  }
  return null;
}
