# lit-plan: the Done when check and the goal question

A plan says when it is done in a form a machine can check. lit-plan asks once, at approval, whether to start the work
and arm that check as the goal, and only the user's exact answer does it: `yes` to a `goal: native` plan, or `yes goal`
to any other plan. This page is the whole path, from the block in the plan to the line
that clears the goal.

## The block in the plan

```markdown
## Done when
- check: `npm test`
```

One `check:` line, one command in backticks. The command must exit 0 only when the work is done. It is one of these:

| Allowed | Example |
| --- | --- |
| npm scripts | `npm test`, `npm run check:all` |
| node's test runner or a node script in the project | `node --test test/list.test.js`, `node scripts/<check>.mjs` |
| pnpm / yarn scripts | `pnpm test`, `yarn run verify` |
| pytest | `pytest tests/test_export.py`, `python3 -m pytest` |
| cargo / go tests | `cargo test`, `go test ./...` |
| make targets | `make test`, `make check`, `make verify` |

A long plan whose finish line needs several commands points the check at one node script under `scripts/` (`node
scripts/<check>.mjs`) and makes writing that script a row. A shell script is not an allowed check. start-work runs the
check at turn end for at most 20 seconds, so a slower one never closes the run. A script the plan creates may be missing when the plan is written.

## What goal-propose does

`node <skill-root>/scripts/goal-propose.mjs plans/<slug>.md`, run once from the workspace root after the self-check:

0. **Which question.** Steps 1-3 run for every plan. A plan with a `goal: native` line outside code fences is asked to
   start and set the goal in one answer. Any other plan is asked to start, with the goal on offer as a second answer,
   `yes goal`; a plain `yes` starts it with no goal and start-work's own Stop driver closes the run on the
   `## Done when` check (`../start-work/references/autopilot.md`). Nobody edits the plan to get a goal. Either way the
   question records a hash of the plan's `Run charter:` and `Scope roots:` lines; an edit to them before the `yes` or
   `yes goal` voids the charter for that run.
1. **Compile.** `Every row in plans/<slug>.md is ticked and \`<cmd>\` exits 0 [lit:<id>], or the latest reply starts
   with WAITING-ON-USER:, or after 30 turns`, where `<id>` is eight hex characters over the plan path and the command;
   the two tails make the goal end itself when the run waits on the user or runs long. Over 500 characters: skipped,
   with the reason "point the check at one script".
2. **Lint.** Judgment words cannot be checked and are refused (works, looks good, properly, as expected, 잘 동작,
   괜찮, 제대로 and the like). A success that is only an outward action (push, publish, tag, release, merge) is refused.
   A command outside the table above is refused.
3. **Open rows.** Nothing from the project runs at this step or at any other step of the proposal: an open row keeps
   the goal false until the work is done. A plan with no open row gets no goal, with the reason `<plan> has no open
   row`. The check runs only after the user's answer, at the turn-end check.
4. **Ask.** On success it writes `.litgravity/goal/consent.json` (condition, its hash, plan, command, time). With
   `goal: native` it prints `Approve plan, start work and set goal: /goal <cond>? (yes / edit / no)`. Without it the
   record keeps the condition as the offer and it prints `Approve plan and start work? (yes / yes goal / no)` and, on
   the next line, `Goal on offer with yes goal: /goal <cond>`. When steps 1-3 refuse the goal, it writes a goal-less
   consent record and prints `No goal for this plan: <reason>.` and `Approve plan and start work? (yes / no)`.
   An unreadable plan prints `Goal skipped: <reason>.` and writes nothing. The PostToolUse hook of the shell step
   that ran the script stamps this conversation on the record, and a stamped question is answered only by a `yes`
   typed in this conversation. Run the script with your own shell tool, never through another agent. A record the
   stamp did not reach is answered as before, by any conversation in this folder.

Under the question it prints a blank line and an answer guide, a Markdown quote built from the same answers as the
question: a `▶ Answer` heading, the goal as `/goal <cond>` (none when no goal is on offer), a `Type | What happens`
table with one row per answer (`yes`, `edit`, `no`; or `yes`, `yes goal`, `no`; or `yes` and `no`) and the closing
line `Type the answer alone.`

End the reply that asks for approval with both: the question lines unchanged, then the answer guide right under them.
Do not reword the question lines, and do not answer them yourself. Render the guide's heading, effects and closing line
in the user's language; the answer words stay the exact English `yes`, `yes goal`, `edit` and `no`, since only those
are answers.

## The answer

The PreInvocation hook reads the user's next prompt:

| Typed (whole prompt) | Effect |
| --- | --- |
| `yes` | The hook starts start-work on the plan (the same writes `lit start plans/<slug>.md` makes: route, boundary snapshot, stack frame) and arms the goal: `.litgravity/goal/owner.json` records that LitGravity owns this condition. The reply says, verbatim: `Goal armed by LitGravity: <cond>. agy's own goal is not confirmed (a hook cannot type it). Paste: /goal <cond>`. A start question (with or without a goal on offer) says `Plan approved: start-work runs <plan> now. No goal is set.` |
| `yes goal` | Only to a start question that offers a goal: the hook starts start-work the same way and arms the offered goal, with the same `Goal armed by LitGravity: …` line. To any other question it is no answer |
| `yes` or `yes goal`, start refused | The plan is gone, has no open row, or this conversation already runs start-work: nothing starts and no goal is armed: `Plan not started and no goal set: <reason>.` |
| `edit` | Nothing starts and nothing is armed; the question comes back with a note to edit first |
| `no` | `Nothing started and no goal set: you answered no.` |
| anything else, or silence | Not an answer; nothing starts, and after 2 hours the question expires |

Only an exact `yes` or `yes goal` to a live question (its hash still matching the asked condition or offer) starts and arms. agy's own `/goal` lives in
its interactive prompt, and a hook can inject text or decide a tool call but cannot type a slash command, so the user
pastes that one line if they also want agy's goal. LitGravity's own check runs either way.

## While it is armed

At every normal turn end the Stop hook checks the owned goal as an advisory: when every row of the plan is ticked it
runs the command (at most 7 seconds, the hook's own limit). Exit 0 clears `owner.json` and holds the turn once so the
reply carries `Goal met and cleared: <cond>. If you pasted it into agy and it still shows, type /goal clear.` A slower
check is reported as unfinished and the goal stays.

`lit cancel` clears an owned goal (`Goal cleared by lit cancel: <cond>. …`). A goal the user set by hand in agy is out
of reach and is never touched. A new conversation's SessionStart drops a record older than seven days or whose plan is
gone, and says so once. A second plan's `yes` while another owned goal is active leaves the first in place and says
`A goal is already active (<cond>); LitGravity left it as it is.`

Only lit-plan's question can start a run this way. A run route (lit-loop, litwork, lit-hijack) asks its own goal
question, which starts no plan. Read-only skills (lit-adhd, review-work, litresearch, the brainstorms,
lit-crucible, deep-interview and the others in `GOAL_NEVER` in `plugin/hooks/lib/routes.mjs`) never do.
