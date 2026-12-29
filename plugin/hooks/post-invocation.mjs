import { run, inject, activeRoute, appendLedger, workspaceOf } from './lib/common.mjs';
import { takeBoundaryReport, BOUNDARY_HOLDS } from './lib/boundary.mjs';
import { takeEditNote } from './lib/quality.mjs';
import { writeTernPane } from './lib/tern-pane.mjs';

// Runs after the tool calls of every model invocation finish. While a lit route is active it compares the workspace with
// the snapshot taken when the turn began (see lib/boundary.mjs). A problem is reported to the model once per
// invocation, at most BOUNDARY_HOLDS times per turn, and the loop is forced to continue so the model can act on it.
// Without a problem, the note naming the checks the last edits earned (quality.mjs) rides into the next invocation
// for any conversation; it never forces one.
run((payload) => {
  if (!workspaceOf(payload)) return {};
  let note = null;
  try { note = takeEditNote(payload); } catch { note = null; }
  const state = activeRoute(payload);
  const problem = state && !state.corrupt ? takeBoundaryReport(payload, state) : null;
  if (!problem) return note ? inject(note) : {};
  appendLedger(payload, { kind: 'note', text: `${problem.kind} reported to the model (${problem.count}/${BOUNDARY_HOLDS})` });
  return { ...inject(note ? `${problem.message}\n\n${note}` : problem.message), terminationBehavior: 'force_continue' };
}, {}, (payload) => writeTernPane(payload, { live: true }));
