# lit-plan: the plan contract

Read this before the first plan of a conversation. It is the full statement of what a plan file promises, in the order a plan is built. `start-work`, the Stop hook, the resume logic and `scripts/check-plan.mjs` all read the same grammar, so the shapes below are a contract and never a style.

## What every plan carries

- one bounded objective, with explicit non-goals;
- a minimum-first guard: skip work that is unnecessary, reuse existing code, prefer the standard library, platform features and installed dependencies, and prefer one clear line to custom machinery;
- a Bootstrap section that PINs mutable facts, dirty-worktree boundaries, commit and publish approvals, stale-state checks and resume points;
- current evidence from files, documents or source links, cited as `path:line`;
- ordered tasks as top-level checkboxes, each with files, tests and acceptance;
- test commands with the failing and the passing observable spelled out;
- one Manual-QA channel for every user-facing criterion;
- a cleanup receipt requirement for every resource a row starts;
- reviewer-gate criteria for risky, shared, security-sensitive or release-facing rows;
- commit, push and publish guardrails;
- handoff expectations when the plan is long-running.

## Objective-achievable default

The default plan is a proportionate, execution-ready checklist bounded to one outcome that a single `start-work` run can reasonably finish. Before finalizing, turn every material unknown into one of two states: resolved by read-only exploration and cited as current evidence, or gated by a named decision, input, capability or experiment with an explicit stop or branch condition. A finished plan holds resolved or gated unknowns only. Design work left implicit for the executor is a defect, and an unknown tucked inside an implementation checkbox counts as implicit.

Order work by real dependency and say where independent items may run together. For each task state the concrete action, the expected output and a binary verification. Add a failure or decision branch wherever a failed verification changes the next valid action, because many plans have more than one path.

## Full scope is the default

Plan every part of what the user asked for. An MVP, a "v1" or a "phase 1" comes from the user: cutting items and calling the rest a first phase is a scope decision that belongs to them. Sequencing work behind an approval gate or a feasibility gate keeps the whole request in the plan; dropping items shrinks it. When the request cannot be delivered whole, say so and name what would have to give.

Minimum-first and full scope constrain different axes. Minimum-first limits how much code each item costs; full scope fixes how much of the request the plan covers. Solve each item the smallest correct way, and solve all of them. A brief that bundles discovery, architecture qualification, migration and rollout stays in one plan, ordered behind the gate that makes the next step safe, and later rows are marked blocked while an upstream gate is unresolved.

## Adaptive checklist depth

Depth follows uncertainty, blast radius, irreversibility and the cost of evidence, whatever the number of boxes.

| Shape | Appropriate checklist |
| --- | --- |
| Simple, reversible, one-surface change | one or a few atomic rows; a targeted test and the directly affected surface |
| Standard multi-file change | ordered dependencies, per-deliverable acceptance, relevant regression and cleanup checks |
| Risky, scientific, security-sensitive, migration or release work | staged gates, provenance, negative controls, a decision table, rollback and stop branches, machine-readable evidence, a staged DoneClaim |

Detail earns its place when it removes executor judgment, protects a boundary or proves an outcome. Padding looks like the same acceptance statement repeated across sections, or a release gate that has nothing to do with the change. The opposite failure is a risky plan compressed until its failure modes, provenance and decision branches vanish.

## Plan structure

1. TL;DR for humans (written last) and a one-line machine summary: effort, risk, deliverables.
2. Scope: must have, must not have, and one `Scope roots: <absolute path> (<actions>)` line, at column zero, for each root outside the project that a todo names.
3. Bootstrap: facts to re-read, dirty-worktree constraints, stale-state risks, the resume ledger path, bounded cleanup rules, and which approvals are withheld (commit, push, publish, version bump).
4. Context and current evidence, and Decisions.
5. Verification strategy and the Goal block.
6. Execution strategy: waves, and who runs each row. A plan the main session runs alone, one row after another, keeps the line `Orchestration: single lane`. A plan with any row that carries a `TASK:` brief, or with two rows that run together, replaces that line with the dependency matrix and an `## Orchestration` section before `## Todos` (see "Orchestration: who runs each row" below); `check-plan.mjs --check` enforces both.
7. Todos, each with the labeled block below.
8. The final verification wave.
9. Commit strategy, success criteria, DoneClaim, risks and open questions.

A task that builds or changes a user-facing web interface names `frontend-ui-ux` in its verification (the interface probe across the responsive matrix, no HIGH finding left) and hands the acceptance verdict to `visual-qa`. A CLI, library or backend-only task names neither.

## Scaffolding the file

`node "<skill-folder>/scripts/scaffold-plan.mjs" <slug> --check`, run with the workspace as the working folder, writes
`plans/<slug>.md` from `templates/plan.md` and prints how many checker findings are left to fill in. It never replaces a
plan that exists: `--reset` replaces only a scaffold nobody edited since it was written (the hash is kept in
`.litgravity/scaffold/<slug>.sha256`), and `--reset --force` replaces a hand-edited plan, only when the user asked for
that. `plans/.<slug>.lock` keeps two sessions from writing one plan; exit 75 means another session holds it, so wait and
run it again. A planning turn may run it with a slug and those flags only.

## Scope roots (advisory)

A todo that names an absolute path outside the project (a data folder, a sibling checkout, a temp folder) needs a grant the user agreed to before the plan is saved. Ask which roots the work may use and with which actions (`read`, `write`, `execute`), then write one line per root under `## Scope`:

```text
Scope roots: /srv/data (read)
Scope roots: /tmp/build-cache (read, write)
```

A root covers itself and every path below it; `/srv/database` is not under `/srv/data`. `check-plan.mjs --check` reads only the Todos section outside code fences, ignores URLs and one-word slash routes, and fails with one line per uncovered path. The lit-plan Stop gate runs the same check on the saved plan and holds the turn once to ask for the missing line. The grant is advisory: no hook gates a tool call on it, and `start-work` treats an uncovered outside root as a boundary to stop at.

## Plan-row grammar (machine-checkable)

Both row forms start at column zero:

```text
- [ ] N. <title>          implementation row        (N = 1, 2, 3, ...)
- [ ] F<number>. <title>  final-verifier row        (F1, F2, F3, F4)
```

A real skeleton looks like `- [ ] 1. Port the parser guard` and `- [ ] F1. Plan compliance audit`. An indented row, a numbered list without the checkbox, `1)` numbering or a table row is invisible to the readers named above: the plan then looks complete while `start-work` sees fewer tasks. Numbers are unique and consecutive. Each implementation row carries an indented block of labeled lines:

- `What to do`: the concrete mutation or investigation, with `file:line` references where an existing pattern governs it, plus what the row leaves alone;
- `Files`: the small named set the row may touch;
- `References`: everything the executor needs, since it has no interview context;
- `Tests`: the test name or file and the failing assertion it adds (a row holds its implementation and its test together);
- `Acceptance`: an agent-executable command or assertion that resolves pass or fail;
- `QA scenario`: `tool=<shell|http|browser|agy|...> steps=<...> expected=<binary> evidence=<path>`, or `none: <reason>` for data-only work;
- `Depends on`: the row numbers, or `-`; a row without a dependency belongs to wave 1;
- `Commit`: yes or no, plus a suggested Conventional Commit line when approved; the default is no.

### Rows that write, replace or delete

For every new way the product can write, replace or delete something, ask what user data it could destroy, and settle it before the plan is saved. Three cases come up most: the target is the program's own data file (named directly, by another path or through a link), a file already exists at the target, or the write stops midway. `What to do` says what the program does in each case that applies, and the `Tests` or `QA scenario` line tries it, the own data file included. A force option may replace an ordinary file, never the program's own data. When destroying data is the purpose, the row and the closing message say what is lost and whether it can be undone. A backup, a prompt or an option nobody asked for is the user's choice: offer it in the closing message and leave it out of the rows.

## Success criteria

Declare the criteria needed to prove the bounded objective: one for a simple plan, several for a risky one. Keep the machine-readable shape so an executor can parse each line:

```text
- [ ] C001 | channel: shell | test: <path::test_id> | scenario: <user-visible outcome>
```

Each criterion names the strongest applicable evidence. Behavior changes pair an automated test written before the implementation with a Manual-QA scenario. Documentation-only or data-only work may use a structural guard and a scanner in place of an invented UI scenario. A green suite alone is a floor, and evidence that cannot be falsified is no criterion. Scale happy-path, edge, negative-control and adjacent-regression coverage to the real risk of the task. Prefer measurable statements ("`npm test` exits 0 and the suite lists the new `csv-quoting` cases") to broad phrases ("tests are richer").

## Per-task loop

Write the loop into the plan so the executor follows it verbatim: `PIN -> RED -> GREEN -> VERIFY -> SURFACE -> REVIEW -> CLEAN -> RECORD`. PIN restates the criterion and the stale facts to re-read; RED is the failing test; GREEN the smallest change; VERIFY the targeted and full gates; SURFACE the real-path probe; REVIEW the reviewer gate when the row is risky; CLEAN tears down what the row started; RECORD writes the ledger line.

## QA scenario requirements

Each scenario names the exact tool (a shell command, `curl`, a browser action, `agy -p`), the exact command or steps, a binary PASS or FAIL observable, the artifact path under `.litgravity/evidence/<slug>/`, the cleanup command and receipt, and a bounded timeout or kill strategy for long-running sessions, servers, ports, browser contexts, temp directories and child processes. A `--dry-run` helps for package or install smoke when paired with real output; final user-facing proof comes from the real run.

## Final verification wave

End with a verification wave, folded into fewer rows for a simple plan when separate boxes would be padding. Keep these four concerns:

- F1 - Plan compliance audit: every row and acceptance criterion met.
- F2 - Code quality and diagnostics clean, idioms match, no dead code.
- F3 - Real Manual-QA: each criterion's scenario run fresh, evidence captured, cleanup receipt recorded.
- F4 - Scope fidelity: nothing extra, nothing from Must NOT have introduced.

## Delegation inside a plan

When a plan calls for child agents, write each assignment as an executable work order that opens with `TASK:` and names `DELIVERABLE`, `SCOPE`, `VERIFY`, the exact files, the test, the QA channel, the artifact path and the cleanup receipt. Plan independent lanes so they run in parallel, and document where serialization is required. A lane reports by message when it finishes; silence means no news yet, and a lane that sends nothing, only an acknowledgement, or `BLOCKED:` gets one targeted follow-up through `send_message` and then a smaller fallback assignment. Reviewer fallbacks stay reviewer roles.

Name `lit-executor` for implementation lanes, `lit-verifier` and `quality-reviewer` for review lanes and `qa-runner` for scenario runs, always as the `TypeName` of `invoke_subagent`: a child started without a type is general-purpose with every tool, so the plan uses one only where authority is not at stake. Parallel lanes get disjoint write ownership, and isolated worktrees are used when their isolation and integration are part of the approved method. If the approved slice limits mutations to one directory, the plan keeps every lane inside it, so the executor is never forced to choose between the plan and the user's file boundary.

## Orchestration: who runs each row

Before work starts the plan says what each row waits for, who runs it, where, and how its result comes back, so lanes can run side by side and nobody waits on a helper that went quiet. A shared wave label alone changes nothing: the main session may still run a wave's rows one after another.

**The dependency matrix**, one line per row, anywhere outside a code fence:

```text
| Row | Needs first | Same lane as | Runs with | Who else must act |
```

`Needs first` lists rows that must be ticked before this one starts. `Same lane as` names the one thing the row occupies: a checkout, a real host, a signed-in account. Rows on the same lane never run together, so neither lists the other under `Runs with`: one writer per checkout, one run per host. `Who else must act` holds a yes only the user can give, a screen only they can see, or `none`.

**The `## Orchestration` section** has seven parts, each under its own `###` heading and none empty:

- `### Executors`: the table `| Row | Executor | Why | Fallback |`, one line per row or row range. agy has five executors: `main session`; `invoke_subagent <id>` with an id from the plugin's `agents/` folder (`lit-executor`, `qa-runner`, `lit-verifier` and the rest); a `run_workflow` fan-out; `lit-team`; and `the user`. Anything else (a terminal pane, a tool this session cannot call) is not an executor, and the check fails on it. Every row not run by the main session names a `Fallback`, usually `main session`.
- `### Isolation`: which rows share a checkout and which get their own worktree. A second writer on one repository always gets its own worktree, and every lane its own scratch folder.
- `### Concurrency`: how many rows run together and the key they queue on (repository or host).
- `### Hand-back`: the file each lane writes its result to. A lane replies with that path; a chat reply alone is no hand-back, because a long reply is cut short.
- `### Watchdog`: how long a lane may stay silent, then one `send_message` wake-up, then the main session takes the row over and notes it in the plan. The user never waits on one lane.
- `### Courier rows`: `none`, or the table `| Row | Question | Where to ask | Answer file | Meanwhile | If no answer |` for work agy cannot reach (another machine, a screen only the user is signed in to). The user carries the exact `Question` out and the answer back into `Answer file`; `Meanwhile` lists the rows that go on without it and `If no answer` the default the plan falls back to. Question, answer file and fallback are required. start-work treats a courier row as a waiting row: it carries `BLOCKED: waiting on <answer file>` until the file exists.
- `### Guard notes`: what an active start-work run forbids lanes (no commit, push or environment dump; plain shell commands only), each lane's first step (compare its checkout with `origin/main`), and every row that needs the user's yes.

`check-plan.mjs --check` fails, naming the part, when a row has a `TASK:` brief and the matrix or the section is missing, when the plan still says `Orchestration: single lane`, when one of the seven parts is missing or empty, when two rows on one lane run together, when a delegated row has no fallback, when a courier row lacks its question, answer file or fallback, and when an executor is not one of agy's five. A plan writes these down and launches nothing itself.

## DoneClaim

End the plan with a `DoneClaim` that defines exactly what `start-work` returns before completion can be asserted: the bounded objective achieved, expected outputs present, verification commands and real-surface checks passed, a decision branch or final verdict recorded, scope and non-goals preserved, temporary resources cleaned, and release or remote mutations either explicitly approved and receipted or left undone. A list of completed actions that lacks these outcomes is no DoneClaim.
