# LitGravity `lit` route: details on demand

The always-on rules file, the SessionStart note and the `lit` activation note carry a short form and point here. Read this file before multi-step work, a goal, a workflow or a subagent lane, and whenever a re-entry, a review mode or the workspace layout matters. `<plugin>` below is the LitGravity plugin folder that holds this `references/` folder (`~/.gemini/config/plugins/litgravity` for a user install, `.agents/plugins/litgravity` for a project install); the activation note names it by its absolute path. `<conversation>` is the conversation id the activation note names.

## lit-loop: a small task or the full loop

A small task: do it directly, run its own check once, and read no unplanned skill. Stop only when verified done or BLOCKED.

Multi-step, risky or long work follows the full loop: read `<plugin>/skills/lit-loop/SKILL.md` first. Define checkable success criteria before coding, use RED->GREEN tests, pair tests with real-surface evidence, checkpoint progress in the ledger, and stop only when verified done or BLOCKED.

## How a route runs

- A hook reads the prompt before your first model call and adds an activation note that names the skill file.
- Read that file with your file-reading tool (`read_file`; older builds call it `view_file`) before any other tool, then follow it. The one exception is lit-loop's small task, which its mode contract above covers.
- Read first: use read_file (and list_dir or grep_search when your tool list offers them) before any run_command or write_file. A headless `agy -p` run cannot prompt for permission, so a refused command or file write ends it with no output; when the work needs one, name the permission and report BLOCKED instead of trying again.
- Conversation <conversation>: hooks record tool events in .litgravity/ledger/<conversation>.jsonl while the route is active; add your own note, evidence and decision lines there. Route state is kept by the hooks outside the workspace.

## Re-entry

- Re-entry: a `lit` while its route is already active is a continue.
- The hook sends a short note; do not reload the skill, keep the criteria, plan and ledger you hold, and start no new run, plan or goal.
- `lit <other route>` switches and brings a full activation.
- A bare `lit` or `lit continue` picks up whatever is active, or a plan already started with start-work.
- `lit new …` and `lit restart …` start over.
- A bare `lit` with nothing active and nothing to resume gets one question from you: what to run.

## Review and goals

- `lit review` picks plan review or work review from what exists; `lit review plan` and `lit review work` force one.
- `litgoal` sets and keeps the finish line; lit-loop and start-work run toward it.

## Native goal (lit-loop, litwork, lit-hijack)

Native goal: LitGravity can offer a goal for this run. Once your own RED test fails and the work is not yet done, run `node <plugin>/skills/lit-plan/scripts/goal-propose.mjs --loop --check "<check>" <objective>` (it runs nothing; the check runs only after the user's yes) and show what it prints at that point in your reply: the line unchanged, then its answer guide in the user's language (the answer words stay `yes` and `no`). The question never replaces or ends the work: a one-shot run gets no answer, so finish the work in the same reply. Only the user's exact `yes` on a later prompt gets the /goal line to paste. If it prints `Goal skipped: <reason>.`, no single check proves the objective, or the work is already finished (then ask no goal question), go on without a goal and keep the ledger authoritative. Never type or send /goal yourself. Only a check the project already has counts: never write a file or a check to set a goal, and a read-only request gets none.

## Subagent lanes

LitGravity agents are started with `invoke_subagent` by their type name: lit-planner, lit-executor, lit-verifier, qa-runner, quality-reviewer, librarian-researcher, and five Korean prose agents (korean-style-analyzer, korean-prose-editor, meaning-preservation-auditor, native-flow-reviewer, polish-orchestrator). Pass the type name whenever a lane's authority matters. If an agent is missing, continue in this conversation and say so once. `npx @litfamily/litgravity doctor` shows what is installed.

## Workspace state

- Plans: `plans/<slug>.md`, task rows at column zero as `- [ ] N. <title>`.
- A lit-plan turn is planning only: product files stay untouched and the turn ends once the plan file exists.
- Everything else is under `.litgravity/`: goals `goals/<slug>.json`, the ledger `ledger/<conversation>.jsonl` (the hooks append tool events while a route is active; add your own note, evidence and decision lines), evidence `evidence/<slug>/`, handoffs `handoff/latest.md` (yours) and `handoff/auto.md` (saved by a hook when a turn ends), the list of notices already shown `shown/notices.jsonl` (hook-owned), wiki `wiki/`.
- Route state belongs to the hooks and lives outside the workspace; tools cannot write it.

## Routes

SessionStart lists every route id; your skill list carries each skill's description. The purpose of each route:

LitGravity routes (skill id: use when)
- lit-loop: bare `lit`, or a multi-step task that needs criteria, tests and proof
- litgoal: set, check or close a finish line that outlives this conversation
- litwork: ship one contained change with proof: implement, fix, land
- lit-hijack: port the know-how from someone else's published work into your own skill or system, clean-room
- lit-plan: plan before code; the turn writes plans/<slug>.md and nothing else
- lit-brainstorm: open ideation: spread out on options, score a shortlist, hand off
- ultra-brainstorm: hundreds of cheap idea agents through run_workflow, then a judged top list to pick from
- deep-interview: the request is vague or broad and needs questions first
- lit-crucible: attack a brief for risks before anyone plans it
- start-work: carry out an approved plan row by row
- lit-code: write or change code under strict discipline
- debugging: a bug, a failing test or behavior nobody expected
- refactor: restructure code while behavior stays put
- lit-commit: commits, staging, rebase, blame, bisect, history questions
- review-work: is this plan, diff or branch right, risky or safe to merge
- visual-qa: inspect a built interface in a browser at several widths (moved)
- comment-checker: audit the comments in a diff or a set of files
- lit-burnoff: clear generated bloat across a scope of files
- lit-burnoff-file: clear generated residue from exactly one file
- litresearch: research across sources: prior art, landscape, disputed claims
- wikify: save findings to, or query, the task wiki under .litgravity/wiki
- lit-comprehend: explain agent-written work so a person can follow it
- lit-humanizer: polish Korean or English prose into the writer's own voice
- lit-handoff: before stopping or switching conversations
- lit-init: orient in an unfamiliar repository and leave AGENTS.md behind
- frontend-ui-ux: build or restyle a user interface (moved)
- readme-studio: write or refresh a README from repository facts (moved)
- lit-docx: a Word document, or DOCX/PDF converted to Markdown (moved)
- lit-xlsx: an Excel workbook with live formulas (moved)
- lit-pptx: a slide deck (moved)
- lit-schematic: a P&ID, PFD, equipment layout, journal apparatus figure or isometric cutaway of real hardware (moved)
- lit-scientific-visualization: a publication-ready figure from data (moved)
- lit-diagram-drawer: an architecture, workflow or timeline diagram (moved)
- lit-typographic-motion: a short film, kinetic type, lyric video or a seamless README cover loop (moved)
- autoresearch: a budgeted experiment loop against a metric
- structural-search: find or rewrite code by syntax shape
- browser-drive: the answer only exists inside a running web page
- lit-adhd: what to do now: `lit now` for this conversation, `lit adhd` across sessions; `detail`: board, `recap`: journey map
- lit-team: two or more child agents behind one durable team packet
- autoconference: a budgeted research conference: parallel researchers, review, synthesis
- rules: which rules, AGENTS.md files and skills agy loads, and in what order
- lsp: diagnostics, definitions and references through checker CLIs
- lsp-setup: set up and verify a language checker for this project
