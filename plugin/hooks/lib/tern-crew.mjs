// The helpers and background commands of a chat, for its pane file (tern-pane.mjs), as far as agy tells its hooks.
//
// invoke_subagent returns as soon as the helper has started, with the id of the helper's own conversation in its result; the
// helper then works in the background. It runs the same hooks, and those name the chat as `rootConversationId`: PostToolUse
// tells the tool that came back, Stop its end. A message can wake it again. A command that goes on without the chat says so
// in its result, and its end is a message in the transcript. Stop's `fullyIdle` tells whether anything runs, not what.
//
// A helper is { id, name, task, state, at, seen, tool }: running, back, or gone (of an earlier request, or ended by the chat;
// it is not drawn, but keeps its name in case it is woken). `at` and `seen`, its last sign of life, are Unix seconds.

import { safeId, toolArgs, toolName } from './common.mjs';
import { words } from './tern-card.mjs';

const MOST = 40;
const CHILD_ID = /"conversationId"\s*:\s*"([^"]+)"/g;
const BACKGROUND = /^(?:(?:Created|Completed) At: [^\n]*\n)*Tool is running as a background task with task id: \S*?(task-\d+)\s*(?:\n|$)/;

const seconds = (now) => Math.floor(now / 1000);
const short = (text, most) => (typeof text === 'string' ? [...words(text)].slice(0, most).join('').trim() || null : null);

/** The helpers after news of the one with this id; one that was not known yet is added. */
export function withHelper(helpers, id, news, now) {
  const at = seconds(now);
  const known = helpers.find((h) => h.id === id);
  const next = { id, name: 'helper', task: null, state: 'running', at, tool: null, ...known, ...news, seen: at };
  if (next.state === 'running' && known && known.state !== 'running') Object.assign(next, { at, tool: news.tool ?? null });
  if (next.state === 'back' && known?.state === 'gone') next.state = 'gone';
  if (next.state !== 'running') next.tool = null;
  return known ? helpers.map((h) => (h === known ? next : h)) : [...helpers, next].slice(-MOST);
}

/** The helpers after a tool of this family came back: agy started some, or ended some. */
export function afterTool(helpers, payload, now) {
  const args = toolArgs(payload);
  if (payload.error) return helpers;
  if (/manage_subagents/i.test(toolName(payload))) {
    const ended = args.Action === 'kill' && Array.isArray(args.ConversationIds) ? args.ConversationIds : [];
    return helpers.map((h) => (args.Action === 'kill_all' ? h.state === 'running' : ended.includes(h.id)) ? { ...h, state: 'gone', tool: null } : h);
  }
  if (!/invoke_subagent/i.test(toolName(payload)) || typeof payload.result !== 'string') return helpers;
  const ids = [...new Set([...payload.result.matchAll(CHILD_ID)].map(([, id]) => safeId(id)).filter(Boolean))];
  const specs = Array.isArray(args.Subagents) ? args.Subagents : [args];
  // Their order is the only link between the ids and the names; with another number of each there is none.
  return ids.reduce((all, id, k) => {
    const spec = specs.length === ids.length ? specs[k] : null;
    const state = all.find((h) => h.id === id)?.state ?? 'running';
    return withHelper(all, id, { name: short(spec?.TypeName, 40) ?? 'helper', task: short(spec?.Role, 60), state }, now);
  }, helpers);
}

/** The background commands after a tool came back: `{ id, name }`, the name being the few words agy gave the call. */
export function withTask(tasks, payload) {
  const id = typeof payload.result === 'string' ? BACKGROUND.exec(payload.result)?.[1] : null;
  return id ? [...tasks.filter((t) => t.id !== id), { id, name: short(toolArgs(payload).toolSummary, 60) }].slice(-MOST) : tasks;
}

/** Those the transcript shows as started and not as ended. One whose start is too far back to be read may be over. */
export function tasksLeft(tasks, lines, conversation) {
  const text = (line) => (typeof line.content === 'string' ? line.content : '');
  return tasks.filter(({ id }) => {
    const name = `${conversation}/${id}`;
    const began = lines.findLastIndex((line) => line.source === 'MODEL' && text(line).includes(`task id: ${name}\n`));
    return began !== -1 && !lines.slice(began).some((line) => line.source === 'SYSTEM' && new RegExp(`Task id "${name}" (?:finished|was cancel)`).test(text(line)));
  });
}
