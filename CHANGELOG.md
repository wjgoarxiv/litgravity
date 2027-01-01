# Changelog

## 1.1.30 — 2027-01-01

- The card, the status line and the list in Tern now say that it is your turn when every open row of the plan has its `BLOCKED:` or `IMPOSSIBLE:` mark on the line below it, which is where start-work writes it. Before, they looked only in the row itself and said that the work went on.
- `about 8–13 min left` on the card in Tern no longer counts those rows.

## 1.1.29 — 2027-01-01

- `lit start order-page` now starts the open plan with that name, such as `plans/order-page.md` or `plans/2027-01-01-order-page.md`, as its path does. Before, LitGravity took the word for a task. When two open plans have the name, nothing starts and the reply lists them.

## 1.1.28 — 2027-01-01

- In the Tern app the list below the side tabs now shows what a chat asks you, how long it has waited or since when it is finished or failed, and an amber percent once its context is 80% full. The chat that has waited longest stands first.
- New in Tern's command palette: `Next agy chat that needs me` goes to the chats that wait for you, failed or finished, one after the other.
- The list keeps its marks for finished and failed chats when Tern reloads its plugins.
- When the file in which Tern keeps the list's settings is damaged, the LIT card, the status line and the list still show. Before, all three were missing.
- When the list cannot be drawn, it goes away and is tried once more after a minute. When it fails again within ten minutes, Tern shows the error with a `Reload` button in its place. Before, the first failure while it was on the screen ended it.
- While agy works, the LIT card now shows a fire word such as `KINDLING` where it had only `ACTIVE` or `WORKING` to say, and the card in Tern shows one where it said `thinking`. Stages, tool names, YOUR TURN, DONE and errors stay as they are, and so does the size of the card. `litgravity config spinner off` brings the old words back.
- When a running plan has open rows marked `BLOCKED` or `IMPOSSIBLE`, the LIT card now says how many beside the plan's count: `3/22 · 18 blocked`. Before, a run that had tried every row could look as if it had hardly begun. The card and the list in Tern say it too. A narrow card leaves it out, the sun gives way to it where both do not fit, and a plan without such rows looks as before.

## 1.1.27 — 2026-12-31

- In WSL the LIT card now also goes into Tern for Windows. When Tern is installed inside WSL too, `agy` in a WSL tab opens Tern's chat, but that window loads only the plugins of Windows, so the card was missing. `tern install` in WSL puts it into both, and an update does so if you already have the card. Open a new WSL tab to see it. `tern status`, `tern remove` and `uninstall` cover both.
- In the Tern app the status line now always stands below agy's input. In a chat with background jobs or helpers it had moved above it. It also takes one row whenever the chat has room for it: a row longer than the input grows to both sides, with the input in its middle. Before, it took two rows even in a wide window.
- Nothing changes outside WSL, and agy's own screen and status line in a terminal stay as they are.

## 1.1.26 — 2026-12-31

- The LIT card and the status line in the Tern app now look like the ones on agy's own screen and use the font you set in Tern, also right after you change it. The LIT picture's words and the list below the side tabs use that font too.
- With the chat style Console in the Tern app, the left end of the LIT card, the LIT picture and the status line now lines up with agy's input. It was 11 px too far left, and further with a larger font.
- In the Tern app a list below the side tabs now shows every agy chat of the window and the helpers each one sent out: the task of each helper, its last tool and for how long it has worked. The chat that waits for you stands first, and a click goes to it. A click on the head folds the list. It shows while Tern has its tabs at the side.
- The LIT card in Tern now also tells whose turn it is. While agy works it says how long that kind of work usually takes on your computer, or about how long the rest of the plan will take, once it has seen it five times. After the turn it names what still runs in the background, or says `nothing runs · nothing for you` when agy reports that nothing does.
- The LIT card in Tern shows a helper until its own work ends. Until now it left the card about a second after it was sent out. A chat without a `lit` workflow whose answer ends with a question now also says YOUR TURN.

## 1.1.25 — 2026-12-30

- In the Tern app the LIT card and the status line now follow your font size and are as wide as agy's input, in every chat style and chat width of Tern. Until now they kept the size for a 13 px font and looked small beside a larger input.
- In a narrow pane the status line uses as many rows as it needs, so nothing at its end is cut, and the moving light of the card's lower edge no longer crosses the words.

## 1.1.24 — 2026-12-30

- `install` and `update` now also find the Tern app in the folders it installs itself into on Linux and Windows, and in `~/Applications` on a Mac, and offer the LIT card there. Without Tern, `help` no longer names the `tern` command.
- On Windows an account that may not make file links gets the LIT card in Tern without the phone's part. The installer says so, `tern status` no longer calls that card old, and `update` no longer renews it each time.

## 1.1.23 — 2026-12-30

- agy's chat in the Tern app can have the LIT card and the status line you know from the terminal, inside the chat. The card stands above the input and shows the state, the stages, the plan with its count and next task, the last tool, helpers, skills, the branch and the model, and turns amber when something waits for you. While agy works it moves as in the terminal, with its badges, its comet, its stars and its sea. The status line stands below the input: version, model, context, the 5-hour and weekly limits, each with the time until it starts anew, the branch and your last request. Both move with the input and every chat has its own. In a low window each keeps one row. A status line too long for one row goes on in the next one. A new chat opens with the big LIT picture above the card, and a `lit` prompt brings it back for a moment. On a phone connected to this computer they show too, with nothing to install there. A number agy tells nobody reads `--%`. For your last request the hooks now keep its first 120 characters in the chat's small file on your computer, which only you can read. Add it with `npx @litfamily/litgravity tern install`, take it out with `tern remove`. `install` and `update` ask once when Tern is here, with No as the default, and `--yes` does not answer that question. `uninstall` takes it out again.
- A secret given under a bare name, such as `TOKEN=…`, `PASSWORD=…` or `SECRET=…`, is now masked in saved requests, ledgers, handoffs and parked steps, as `API_TOKEN=…` already was. A value in quotes with a space in it is masked whole.

## 1.1.22 — 2026-12-28

- `lit now` now sees a question the assistant closed with when it is set in bold or italics (`**Shall I push it?**`). Before, that conversation did not count as waiting for you.

## 1.1.21 — 2026-12-28

- `lit now` in a new conversation no longer names a question from days ago as the one thing to do. After a day without an answer the question moves to the "next waiting" line with its age, and its conversation no longer counts as another one at work. A paused workflow, or a step that waits for `lit approve`, still waits however old it is.
- The `lit now` card shows the question itself when it stands at the end of a long answer. Before, it often said only "answer its question".

## 1.1.20 — 2026-12-27

- On Windows, when the check that ends a run or a step you approved takes too long, everything it started now stops with it, also behind `npm test` or a `bash` script. Before, some of it could go on in the background.
- Searching the task wiki no longer fails, very rarely, with "unsafe link count" when another session saves a note at that same moment.

## 1.1.19 — 2026-12-27

- On Windows, a run without questions now reads a script the run wrote also when `PATH` or `hash` leads to it by name, when it carries a known program's name (`bin/node`), and when it is called by its whole path, `C:/…` or Git Bash's `/c/…`. Before, a push or publish inside such a script could pass there.
- On Windows, a run without questions no longer sets harmless writes inside the project aside, such as `echo hello > build/out.txt` or `git add src/app.py`, and it does set writes to other folders aside.
- A run without questions no longer sets harmless commands such as `own/make all` aside as "outside the workspace" when the project's folder name holds a space, such as `my app`.
- A run without questions no longer stumbles over a script or program called `constructor`, `toString` or another name that every JavaScript object has. The guard stopped with an error there, so a harmless command was set aside. A `lit plan` turn no longer takes such a program for one that only reads.
- A run without questions now also reads a script the run wrote when a `cd` before it does not last, such as `(cd src); own/ship`, and when the same command gives it a new path with `ln`, or by copying or moving its folder. Before, a push or publish inside it could pass.
- On Windows, the check that ends a run now works when it is `npm test` or another npm, pnpm or yarn script. Before, it could not start there, so a finished run stayed open.
- On Windows, an approved step now runs, in the `sh` that comes with Git for Windows. Before, none could run there. Without Git for Windows it stays on the list, and the answer says why.
- On Windows with some Node versions (seen on 22.15), `lit team` can lock its state. Before, it could not read its own lock, because that Node describes one file in two ways.

## 1.1.18 — 2026-12-26

- `lit now` and `lit adhd` are now the same thing, and so are `lit 지금`, `lit 현황`, `lit 어디까지`, `lit rewind`, `lit status` and the plain questions. In a conversation with work you get where it stands and what you do now; in a new one, the card of your recent conversations. `lit now detail` (`lit now 자세히`) shows the full board from anywhere.
- `lit recap` and its journey map are gone. Type `lit now` instead of `lit recap`.
- A status word followed by a task, such as `lit adhd fix the login bug`, is now an ordinary lit task.
- `lit now` and `lit adhd` answer in the language agy already answers you in, unless your message names one. Before, `lit adhd` alone was always Korean.
- A security audit by `autoresearch` counts a risk as accepted only when you accepted it. Before, the agent could do that itself.
- A plan now says which of your data a new write, replace or delete could destroy, including the program's own data file, and a check tries it. A plan review sends a plan back when it leaves that out.
- A work review keeps lost or damaged data at the top severity even when the author or the plan already knew of it. The problem is listed as `known` until the code prevents it or you say to leave it. The review at the end of a `lit` task can no longer set such a problem, or a security hole, aside because no success criterion mentions it.
- When the computer's clock is set back during a run without questions, the guard no longer takes a script the run has just written for an old one: from then on it reads every script the run starts. Before, a `git push` inside such a script could pass.
- The restore point a run takes at its start stays when older ones carry a later time, from a clock that ran ahead and was put right. Before, with five such older ones, the new one was deleted at once and the run still said it had one.
- A run without questions no longer refuses a command only because one of its steps lists or reads something outside the project (`npm test; ls ..`). It still refuses when another step could use the names from that list, and secret files stay closed.
- A run without questions refuses to read outside the project after a command points `PATH` at a folder the run can fill (`PATH=$PWD/bin:$PATH ls ~/notes`), since `ls` may then be the run's own program. Folders of the system, of tool installers and `node_modules/.bin` stay fine.
- In a run without questions, a script the run wrote is read before it runs when `PATH` or `hash` leads to it by name (`PATH=$PWD/bin:$PATH ship`), as it is when called by its path. A push or publish inside it stops the command.
- A script the run wrote is also read when it carries the name of a known program and is called by its path (`bin/npm test`, `bin/git status`). It used to be taken for the real program.
- A run without questions no longer stops `export PATH="/opt/homebrew/bin:$PATH"; npm test`. Setting PATH to program folders writes to none of them.
- An inline script (`python3 -c`, or a script typed after `<<`) can no longer write outside the project through a path kept in a variable, such as `p='/other/a.md'; open(p, 'w')`.
- `node $PWD/x.mjs` is read like `node ./x.mjs`: it runs when the script is harmless and stops when the script pushes or publishes.

## 1.1.17 — 2026-12-25

- `lit now` (or `lit 지금`, `lit 현황`) tells you where this conversation stands: each stage, what is happening now, and what you have to do, which may be nothing. In a new conversation it shows the `lit adhd` card of your recent ones instead. A plain question such as "What should I do now?" or "현재 상황은?" gets the same answer without `lit`, when it is the whole message. It only reads: a run that was going on goes on, and a question waiting for your answer stays open. `lit adhd` and `lit recap` work as before.
- "기다려?" ("should I wait?") no longer pauses a run. "기다려" without the question mark still does.

## 1.1.16 — 2026-12-25

- A run without questions is stopped less often by mistake. Writing or editing text that mentions `git push` is no push, a name set to a plain value is read as that value, and a Node or Python script the run wrote is judged by the programs it starts. What was refused for a reason stays refused, and several ways around the guard that used to work are now refused too.
- A project over 500 MB or 50,000 files now gets a restore point: it leaves out the largest folders. The run names them at the start and in the report, because changes in there cannot be undone, and it refuses to delete them whole.
- A restore deletes nothing. What it replaces or removes is moved to `.litgravity/restored-over/` and named. It writes only the files that differ, byte for byte, and `--exact` leaves files older than the restore point alone. Before, `--exact` could remove saved files in folders with Korean names on a Mac.
- In an asking run, a shown list of only `git push` and `git tag` steps still counts after 30 minutes when nothing they send has changed. A step whose file changed after it parked is shown once more and then runs. A held step and a plain `git fetch` or `npm view` no longer keep a finished run open.
- In an asking run, one file you name by its full path in your prompt may be read without a question. A secret file or a folder is never opened this way.

## 1.1.15 — 2026-12-23

- The skill pack now carries seven 3D scenes skills (`3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant`), 17 skills in all. The question at the end of `install` names them and still defaults to No. Someone who has the ten and never said no is asked only about the seven. Rendering 3D needs Blender, which the pack does not install.
- `install --agent` and the install prompts tell an agent to ask its user about the skill pack. No answer means No, and only an explicit yes installs it, after LitGravity itself is installed.
- `extensions install` gets the newest shelf first when the copy on this computer lacks a skill you asked for. Before, an old copy could stop the install.

## 1.1.14 — 2026-12-23

- `install` stops when the copy that runs is older than the installed LitGravity, says so and changes nothing. Before, `npx` could pick an old global copy and put it over a newer install. `--allow-downgrade` installs the older one on purpose.

## 1.1.13 — 2026-12-23

- Evidence and questions added to one goal record at the same moment are all kept. Before, a later save could write over an earlier one that had already said it worked.
- Notes saved by several sessions or lanes at the same moment all succeed. The first notes of a project could be refused before, and a waiting save could stop with an error.

## 1.1.12 — 2026-12-22

- Hooks that run at the same time no longer lose each other's records: a waiting hook never deletes a lock that another hook has just taken.
- A step you approve with `lit approve` or `lit approve x` runs once at most: it leaves the list before it runs, and nothing runs while the run record is busy.
- When the run is cancelled from another conversation while an approved step runs, no later step starts and none comes back to the list.
- An approved step that leaves a background process holding its output no longer hangs the answer and loses the steps after it.

## 1.1.11 — 2026-12-22

- A parked step that timed out on an earlier answer is held with that reason instead of running again, and the steps after it still run.
- A finished run whose `## Done when` check timed out at the stop says so once. At the next stop in the same state the run closes and asks you to run the check yourself, so it no longer stays open.

## 1.1.10 — 2026-12-21

- Round gauges are the default. `install` and `update` add the pinned symbols-only icon font on macOS and Linux when no icon font is here, with no question and no `--round`; a failed or offline download prints one line and the install still exits 0. Windows is unchanged. A session start on a machine with no icon font starts the same install in a detached child, at most once a day with 60 seconds to finish, and never waits for it.
- Auto is the only choice. A saved `square` or `round` is read as `auto`; `--glyphs auto` is accepted and quiet, `--glyphs round|square` and the `glyphs` setting are gone, and `LITGRAVITY_HUD_GLYPHS=square` is the one escape (it no longer takes `round`, `nerd` or `basic`). `--round` is still accepted and does nothing new.
- Gauges have no brackets: `ctx █▎░ 42%` and `quota ▌░ 28%`, with the same cells and colours, in every colour depth and in ASCII. With no icon font nothing draws a cap glyph.
- `ROUND_ENDS:` no longer says `shown`, and its fixes name no flag that is gone; doctor, `--help`, the agent install guide and the reference pages follow.

## 1.1.9 — 2026-12-20

- A route word inside a path or file name no longer picks a route: `lit.md`, `lit-loop.md`, `litwork.mjs` and `config.lit` are file names, so `lit continue plans/2026-12-19-recap.md` carries on as before. A dot joins a name only when a letter, digit, `_` or `-` follows it, so `lit review.고쳐줘` and `lit... fix this` still route.
- `lit adhd recap en` (also `english`, `--en`, `영어로`, and `ko`, `korean`, `--ko`, `한국어로`) picks the language instead of being read as a conversation id; it may stand before or after a real id. A passing mention such as `lit recap english homework session` stays Korean.
- A start-work run whose plan has every row ticked, left open because the host stopped before its closing turn end, is closed as finished when you start the next plan that exists, from this conversation or another, and the start says so; a run with an open row, a parked step, a lane at work or a failed `Done when` check still refuses.
- `goal-propose --loop --check` runs nothing from your project before your `yes`, like the plan form; the goal question no longer reports the check as run, failing or passing.
- The card keeps its map on the last step after the final criterion passes and before the goal closes, and after a finished run the card, the one-row line and the thread rows all say done; a run that ended with a row left is not shown as finished, and a second `lit` task on the same route is shown as live, not done, even when another plan in the folder is still open.
- `lit start plans/<name>.md` for a plan that does not exist is refused with one line and changes nothing, so the run you hold keeps going and nothing stays armed to order more work; a task that only mentions a plan path still starts.
- `doctor` no longer lists a recorded update that is not newer than the installed package or plugin.

## 1.1.8 — 2026-12-20

- The install dial and the agent guide now suggest 40% as the starting point for the automatic handoff, down from 80%. It stays off until you choose, Enter on an untouched dial still changes nothing, and a saved percent still wins.
- `lit crucible` can now look at a plan that already exists. A plan nobody has started gets a premortem: why it would probably go wrong, with the row each cause sits in, where the run has to wait for you and what should make you stop. A plan under way gets one answer, `CONTINUE`, `FIX` or `STOP`, from a fresh read-only child that has not seen the session's own account. Without a plan it still writes the planning packet; with several plans open it asks which one, and `lit crucible plans/<name>.md` picks it. A start-work run that is being judged stays a start-work run, and `lit continue` after a packet turn finds it again. A plan path may be written in backticks, with `@`, as an absolute path or with a Korean particle; one that names no readable plan is reported as not found. `lit crucible.test.ts is failing` no longer starts the route.
- During a start-work run the Stop hook mentions that check once for each row, in the second nudge for a row that has not moved. agy shows you no hook text, so the mention is addressed to the model. `lit-plan` points at the check for a plan of eight rows or more, or one that pushes, publishes, migrates or deletes.

## 1.1.7 — 2026-12-20

- Proposing a plan goal runs nothing from your project any more. The check waits for your answer and runs at the turn-end check; a plan with no open row is offered only the start question.
- The ultra-brainstorm launch question accepts `300명 (Recommended)` and stops on a reply that opens with a refusal, even when it names a number.

## 1.1.6 — 2026-12-20

- The installer asks one more question: at what context percent LitGravity writes a handoff note when the chat fills up. In a terminal it is a dial (`←`/`→` 5 points, `↑`/`↓` 1 point, a typed number, `o` for off). The answer is saved for every project, `--auto-handoff <1-99|off>` answers it for scripts and agents, and `config autoHandoffDefault` changes it later. A `lit-handoff auto` setting typed in a folder, including a typed off, wins over it. The hooks, the status line, `doctor` and `config` read the one value, and `doctor` says where it comes from.
- The demo film in the README is new, in English and Korean: one real request from the first word to the finished card.

## 1.1.5 — 2026-12-19

- `lit adhd recap` draws a truer map. A dropped or cancelled plan no longer supplies the north star, a finished goal no longer counts in the roadmap total, the herdr agents that the next step waits for are named under "Running now", and the Korean next step reads naturally.
- The README is short now: install, first use, real screens, the limits that matter day to day, and extensions. Everything else moved to `docs/reference.md` and its Korean twin, with a contents list. The status card, installer and doctor pictures are drawn again from 1.1.4, and a picture of the recap map is new.
- The reference says what the PreToolUse hook really sees: only the calls that start or define a child agent. The limits on `lit check-back`, `lit workflow`, an interface audit and a second conversation are instructions to the model for everything else.
- Two conversations that start at the same moment in a new project no longer trip over the `.litgravity` folder that both create.

## 1.1.4 — 2026-12-19

- `lit adhd recap` now draws a journey map of the folder. Finished plans sit on one route in date order, then what runs now, then the next plan, ending at the north star. Under the route: what runs now, what waits on you (unpushed commits, parked steps, HANDOFF asks, a cancelled run), how far the north star is (read from a plan's own table, and left unknown when a bar names no measuring row), and one next step. It reads plans, `HANDOFF.md` and the start-work run files, names what it could not read, and invents nothing. English or Korean, 100 columns degrading to a vertical route at 60, colour only on a terminal, ASCII with `--glyphs ascii`, and markdown for chat with `--format md`. A plan with a `Summary-ko:` line is named by it in Korean, and a plan marked `Status: dropped` no longer counts as open. `lit adhd recap <session>` still shows one conversation.
- The status card pill shows the plugin version on a card 80 columns wide or more. The one-row mark and the fallback mark leave the version out, instead of printing `vunknown`, when the manifest does not read as a version.
- A copy, move or install into the home folder is refused during a zero-touch run even when that home sits inside a temp folder.
- Emoji such as ⏳ and ✅ count as two columns when lit adhd lays out a line.

## 1.1.3 — 2026-12-19

- Extensions now install from one y/N answer. When a prompt needs a moved skill, the agent asks once and installs it on a yes. In a terminal, `extensions install`, `update` and `remove` ask `Install now? [y/N]` (or the matching question) instead of needing a flag. At the end of `install`, LitGravity offers the extension pack once and remembers a No, so it does not ask again.
- The ten moved-skill stubs, the next-session notice and the skill plan carry the same one-answer wording, and the repo guide records it.

## 1.1.2 — 2026-12-18

- A start-work run no longer treats a tracked script whose exact text git already held before the run as written by the run. A worktree checked out during a run no longer blocks its own scripts.
- `git add <folder>` on the charter branch is checked file by file and refused when the folder holds a credential file.
- A `BLOCKED:` note after a finished sentence (or after `- `) under a plan row now marks the row.

## 1.1.1 — 2026-12-17

- With `lit-handoff auto on <N>`, the ctx percent and gauge on the card and the status row follow your handoff point: yellow from N-10, red from N. With auto handoff off, the colours are unchanged.
- On a narrow status row, ctx keeps its place and the handoff badge gives way first.

## 1.1.0 — 2026-12-16

LitGravity moves from 0.1.30 straight to 1.1.0, in step with the other LitFamily products. An approved plan now runs to its end without asking you, and you can put your files back afterwards. A prompt without `lit` stays quiet. The `lit` note hands agy the key steps of the skills it picks, and agy starts helpers on its own when the work calls for them.

### A run that finishes without asking

- A start-work run you start by typing is zero-touch by default. Before row 1 the hook saves a restore point of your workspace files in `.litgravity/snapshots.git` (`.env*`, keys, `node_modules` and files over 5 MB stay out; a workspace over 500 MB or 50,000 files gets none). The model runs every local step itself and sets aside only a short refuse list: a push, tag, publish, version bump or release; a write to agy's own settings; history-changing git; a commit outside the Run charter; secrets and settings files; a write inside `.git` or outside the workspace and the temp folders; a download piped into a shell; `sudo`. Each such step is recorded as "did not run", and nobody is asked.
- When no more rows can be done, the run ends by itself with one report: the rows done, why each remaining row is left, the skipped steps as commands you can run, and the line that puts your files back, `node <plugin folder>/hooks/lib/restore.mjs <run id> --workspace <folder>`. Add `--exact` to remove the files the run created too. The newest five restore points are kept.
- To be asked instead, run `npx @litfamily/litgravity config autonomy ask` (`zero-touch` switches back, and no value shows the mode). A value stored in `config.json` wins over the default. With no git, or when the restore point cannot be saved, the run says so once and asks as before. agy cannot stop a `run_command`, so the refuse list is applied to what the model parks and stated in its instructions; for a command it runs without parking, the restore point is the safety net.
- Commands that print a stored credential (`gh auth token`, `git credential fill`, `git var -l`, `printenv`, a bare `env` or `set`, `security find-*-password`, `npm token` and the like) are refused in both forms, and no answer word runs them. Code passed in program arguments (an `awk` `system()`, `sed` `e`, `php -r`, `git -c alias.x='!…'`, `xargs sh -c`, `ssh host '…'` and similar) and a program or verb that comes from a variable are read as code and refused or parked too.
- A plan whose `## Done when` check is not a plain test command no longer wraps the run up with "the run does not close by itself". The hook hands the check to the model once, and the next turn end closes the run and says the check was not run by the hook. `python3 -m unittest` counts as a plain check.
- A `Scope roots: <folder>` line in a plan lets the run write in that folder. The grant follows the plan's approval, so an edit after your `yes` voids it, and a folder such as `/` or your home is never granted.
- While one conversation writes to an approved run, another conversation may only read for 2 hours, and its `lit cancel` and start are refused. After 2 hours of silence a start of the same plan takes the run over.
- `lit approve`, `lit deny`, `lit cancel` and `go` do what they say. `lit approve` runs the list in parked order and says so, runs nothing and redraws the list when a step was parked after the shown one, and drops a step whose named file changed since parking. The inbox lists each tier newest first. With no run open, each answer says nothing is parked. `lit cancel` finds the open run in the workspace or a folder above it, empties the inbox, ends the run, removes the goal it armed, hands you `/goal clear` for the host's own goal and says in one line what it closed.
- `lit clear` (`lit 비우기`) empties the parked list without refusing anything, so the same steps may be parked again. `lit lane-finalize <name>` closes a helper lane of this conversation whose result was lost. `lit check-back` reports from saved state (plan, rows done, next row, parked steps, open goal) and does nothing else that turn.
- `go` answers lit-plan's waiting question as `yes` does and never arms the offered goal. The window in which it counts grows from 30 minutes to 2 hours, and it also works when goal-propose ran in a nested folder. A refused start keeps the question, and `go` with nothing waiting names the plan to type. A plan you start with `lit start plans/<name>.md` or `go` counts as approved even when its `Status:` line was never rewritten, also when you come back later; the hook still does not push a `Status: draft` plan on. `lit start` with no plan named starts the only open plan, and with several it lists them and starts nothing.
- Park intake reads a Bash step by what it does. Readers joined by `;`, `||`, `|` or `&&`, a quoted `$` name, reader globs, a flat wait loop over reads (`until grep -q done logs/run.log; do sleep 30; done`), plain `date` and a `cd` into the workspace are plain reads. A line of only `cd`, `touch`, `mkdir`, `cp` or `mv` onto new workspace paths runs unasked. The project's own `npm test`, `check`, `lint`, `build` and `typecheck` scripts, any other script its `package.json` declares unless the name or body looks like a release, and `node`, `bash`, `sh` or `zsh` on a script file in the project get the answer "run it yourself". Tier X, secrets, links into the host home, command substitution, overwrites and writes outside the workspace still park.
- A zero-touch run no longer tells the model to run a `git merge`, `cherry-pick`, `revert`, `am`, `pull` or a commit inside `bash -c` or `eval` that its Run charter does not cover; such a step is listed as "did not run". Aborts, `--ff-only` and `--no-commit` picks still run.
- The card leaves the run stage once the run has ended.

### Quiet without `lit`

- A prompt without `lit` is an ordinary agy prompt. The only addition is a short note naming an installed extension that fits (a figure, a deck, a Word document, a film), with "none" always offered. The one-line skill catalog and the hints for core skills such as debugging are gone, and a prompt that fires nothing gets nothing.
- Words such as stop, cancel, wait, 취소 or 중단 inside a task ("add a cancel button", "don't stop until done") no longer switch off the start-work driver and the goal hold. Only a request to pause does, in English or Korean.
- `lit` before a Korean "applied" or "switched on" modifier (`lit 바른게`, `lit 켠 쪽`, `lit 적용한 버전`) is talk about the product and no longer starts lit-loop.

### Skills and helpers

- The `lit` note carries the key steps of seven skills: debugging, refactor, review-work, litresearch, structural-search, lit-humanizer and lit-crucible. Before its first file change agy writes one line, `Skills: debugging use`, and follows them. That line settles the skill; a skill without key steps is still read or skipped with a reason. The end-of-turn check no longer asks for a skill that is not installed or whose steps the note already carried.
- Helpers come from a ladder of five rungs picked from the words of a `lit` work prompt: single, explore (a read-only `librarian-researcher`), parallel (one child per named unit, on its own branch when it writes), fan-out (agy asks you first, with the number of agents and the cost) and review (a fresh `quality-reviewer` for a risky change). The hook adds one `Route:` line and starts nothing itself. The reviewer gets a limit in its brief: about five minutes, the likeliest failures first, no exhaustive sweeps. `litgravity why "<prompt>"` shows the route and the rule that chose it.
- `lit workflow <task>` and `lit ultracode <task>` run the base loop and propose a `run_workflow` fan-out that starts only after your later `yes`. `lit ui <task>` reads a mode from your words (build, polish, audit, harden), and an audit turn writes only under `.litgravity/` and `evidence/`.
- A `lit` run no longer writes a check script just to have a goal, and a request that only reads (an explanation, a review, research, a plan) gets no goal question. When a check command cannot become a goal, the refusal names commands that can and says to go on without one. A `yes` to another question no longer records a lit-loop goal when the model never showed the goal question. The goal question says what `yes` does: it gives you the `/goal` line to paste, and agy checks that goal.
- A `litgoal` turn is held again while its record moves, at most 8 times or 30 minutes. `goal-record.mjs` adds open unknowns that keep a goal from closing, evidence pinned to the hash of its inputs, and a `native-worker` command that prints the `/goal` line to paste.
- `scaffold-plan.mjs` writes a plan from the template without ever replacing one you edited. A rule file for test files joins the note once per conversation after a matching edit.
- After a code edit with no passing check, `receiptGate` logs it (`shadow`, the default) or holds the turn end at most twice (`enforce`); `verifyNudge` (off by default) holds once. An edited interface file holds the turn end until a probe ran or the reply says `Interface limitation: <why>`. Paragraphs a lit turn added to a prose file, and the docx, pptx and pdf files it made, are scanned with the humanizer's block rules, and whole-line comments added in an edit go to the comment-checker note.
- Every guard refusal opens with "Not a crash: LitGravity stopped this call on purpose", and a reader contract says how child reports are filtered before they reach you.
- A lit-plan turn never tells the model to throw changes away. When a file outside `plans/` changed during the turn, the model names it to you and leaves it as it is; before, it was told to run `git checkout -- <path>`, which could drop your own edits. The debugging skill removes its probe lines one by one, and its cleanup removes only the files and ends only the processes its journal lists as made in the session. A lit-plan turn that ends on a question to you, or on a `BLOCKED:` report, ends there.
- `lit init-deep` opens lit-init, `lit korean-ai-slop-remover` and `lit lit-korean` open lit-humanizer, and lit-init writes the project block with `agent-file project` once the root `AGENTS.md` exists.

### Memory and handoff

- The handoff line says why the conversation keeps its length: agy lets no plugin compact a conversation. While a start-work run or a goal is open it adds that the run goes on in this conversation and a new conversation picks it up only after you ask. Every hold that sends the run on ends with a pointer to `.litgravity/handoff/auto.md`. `litgravity doctor` has an `auto handoff` row with the same limits and the off switch.
- A packet written with `lit handoff` reaches the next conversation again: it goes in first, marked as older, and the automatic note follows. The note's `Next:` row skips rows marked `BLOCKED:` or `IMPOSSIBLE:`, and a fresh `HANDOFF.md` at the project root is read first.
- `lit-handoff auto on <percent>` (or `config autoHandoff <1-99>`) stops once, at the first turn end at or above that context percent, so the model writes the handoff. A sharp drop in the context figure makes the next prompt carry a reread notice. The card warns from 5 points under the threshold.
- SessionStart names the newest plan that still has an open row. A session file unused for 7 days moves to an archive at the next session start, and the first run in a repository writes `.litgravity/.gitignore` so the state folder ignores itself.

### Commands and settings

- `litgravity config` lists every setting with its value and choices and writes nothing; `config <key> <value>` changes one. The keys are `agentFile`, `autonomy`, `mark`, `look`, `motion`, `accent`, `appearance`, `glyphs`, `club`, `style`, `autoUpdate`, `receiptGate`, `verifyNudge`, `autoHandoff` and `permissionMode`. `notice` and `attribution` are listed as unavailable on this host, with the reason.
- New read-only commands: `why`, `inbox` (the parked list from the hooks' own files), `evidence`, `sessions`, `prune` (also the prompt `lit prune`; it reports which memory and rule files agy loads here are heavy, and edits none), `workflow-check`, `workflow-stage`, `path`, and `public-read <https-url>`, which stops at a login wall or a challenge page. `run -- <agy args>` starts agy once LitGravity is installed. `invite @<github-id>` records on this machine who invited you.
- `install --permission-mode safe|balanced|yolo` (or `--yolo`) stores what LitGravity tells you about agy's permissions and writes no agy permission rule. `--dry-run=<value>` stops on a value it does not know instead of installing. `extensions prune-versions` says agy keeps one copy of each extension. `update` asks the npm registry each time, never reinstalls an older copy of itself, and says which version it found. Session start records a newer registry version and `doctor` names it; `config autoUpdate off` skips that. `doctor` also prints an official-build check of the running package.
- README and reference say where the app differs: LitGravity has one plugin for agy and no separate app edition. agy remote-control and the Antigravity editor are untested with it.

### Screen

- The status line and card show the 5-hour and weekly limits side by side with a rough run-out warning, the last turn's weight and cache rate, a helper that has been quiet for 10 minutes, `restart to <version>` when a newer copy is installed, and `handoff@65%` when auto-handoff is set. While steps wait the card reads `2 parked`, `paused · approval needed` or `paused · waiting on you`.
- `look`, `motion`, `accent` and `appearance` change how the card is drawn, and `NO_COLOR`, a dumb terminal or a non-UTF-8 locale fall back to plain text. `style` adds a plain-English, plain-Korean or concise output style at session start. After `invite`, the card takes a gold club look unless `club` is off.
- The status-line pill takes the Tokyo Night gradient and keeps its version; the card carries no version. The installer palette moves to Tokyo Night too.
- The status line and card name the window their context percent counts against. agy measures Gemini 4 Neon against its auto-compact point but sends the full window, so the line used to show the full window; it now shows the compact point. The quota figure comes from the running model's own pool (`gemini-*`, or `3p-*` for Claude and GPT), with that pool's own reset.

### Other fixes

- A long goal is cut after its last whole sentence only when that keeps at least half of the limit; otherwise it is cut between words, never inside a word.
- A plain list of words in a `lit` prompt ("sort by users, date, total") no longer adds the parallel-work line, and an old `.motion.json` state file no longer counts as a recent lit session.
- Corrected instructions and documents that no longer matched the hooks: what the handoff hooks save and carry, which agents a planning turn may start, how a planned skill is settled, how long a Done-when check may take, which questions can set a goal, the report format of three agents, and the README and reference text on parking, the suggestion note and the status card. The `lit` flow diagram in both READMEs matches the hooks.

## 0.1.30 — 2026-12-13

- `lit-xlsx` (Excel workbooks with live formulas, recalculated and audited) joins the LitFamily extensions as a sixth family, `sheets`, in wjgoarxiv-skills: a same-name stub, the `lit xlsx` route word and `lit +xlsx` / `lit +excel`, a `sheets` row in the `extensions` list, and the same four install lines as the other stubs.

## 0.1.29 — 2026-12-11

- The status line and card now tell the Gemini 4 models of agy 1.5.25 apart: "Gemini 4 Neon (High)" reads `GN4 [high]`, Carbon `GC4`, Hydrogen `GH4` (and Argon `GA4`), where all of them used to read `G4`. An orchestrator keeps its planner, so "Orchestrator (Neon)", "(Carbon)" and "(Argon)" read `Orch-N`, `Orch-C` and `Orch-A` instead of one `Orchestrator`, and the planner in brackets is never shown as an effort. A model with no effort in its name still takes it from an id ending in `-low` to `-xhigh`, and the quota row named for the running Gemini 4 model is the one shown.

## 0.1.28 — 2026-12-04

## 0.1.27 — 2026-12-04

- A typed `lit start plans/<name>.md` now tells the model, in its start note, that the typed start is the user's approval of that plan: start the first open row now and do not ask again. A start that names no plan, or a plan that does not exist, keeps the ask. The start-work skill says the same.
- A pre-push chain of git reads with one `git ls-remote [--heads|--tags|--refs|-q|--exit-code] <remote name>` now sorts as `[B]` instead of an outward `[X]`: park intake tells the model to go on with the next step of the row (for example the push), a finished run is not held open by it, and `lit approve` replays the chain without a shell (git by argv, `GIT_*` variables dropped). A URL, `ext::`, `--upload-pack`, `-c`, two operands, a redirect or any other step keeps today's tier, and `git push` stays `[X]`.
- `git remote`, `git remote -v` and `git remote get-url <name>` are plain reads at park intake: the model is told to run them, and they are no longer stored as `[X]`.

## 0.1.26 — 2026-12-03

- A session started inside LitGravity's own install folder (`~/.gemini/config/plugins/litgravity`, a project's `.agents/plugins/litgravity`, or the running plugin folder) made the hooks write a `.litgravity` state folder there, and the installer then read that extra folder as a hand edit and refused to update (`destination modified`). The hooks, `ledger-append.mjs` and the goal records now write no state when the workspace is inside the install folder (links followed). A copy that holds only a real `.litgravity` folder of plain files, left by an earlier release, is still treated as owned: `install` and `uninstall` replace or remove the copy whole, and any other extra file, a link or a file named `.litgravity` still stops them.
- The note about the extensions that moved out no longer puts the by-hand block (a clone line and four shell lines, about twelve lines) into the first reply after an install or update. The model gets the three summary lines and the one-line `extensions install <id>` pointer; the by-hand lines stay in the installer's output, `docs/reference.md` and the stub skills.
- After `lit approve` or `lit approve x`, the same turn's end no longer draws the inbox a second time. The answer draws it; a later change to the rows, the parked steps or the lanes draws it again.
- Text that said headless `agy -p` auto-denies `run_command` and `write_file` now says it depends on the account's agy permission settings (denied on agy 1.4.3 by default, both ran on 1.5.20 in the maintainer's setup). The advice to read first and report `BLOCKED` with the permission needed stays.
- `extensions install --project` now also looks for a same-name skill in the user-level skill folders of the other tools that read the workspace `.agents/skills`, and stops on one unless `--allow-shadow`, which turns it into a warning.
- Doctor's install fixes, the installer's hints and the README and reference install lines now name `npx @litfamily/litgravity@latest`, so a machine with an older global copy no longer runs that copy. The stale agent file row says the installed agent file is older than the latest release.
- A park line takes an optional `--row <id>` (ledger-append.mjs) naming the row the step was set aside from. The hooks file the step under it, falling back to the first workable row when it is absent or not an open row of the plan, so `lit skip-row` drops the right steps. The park line the hook shows at every Stop now names `--row`, so the model sees it without opening the reference.
- `extensions update --project` with the workspace at your home folder no longer stops on its own installed copy in `~/.agents/skills`, and a same-name skill in a folder agy already loads is no longer reported twice.

## 0.1.25 — 2026-12-02

- `lit start plans/foo.md` with a plan that still carries `Status: awaiting approval` (the status lit-plan writes before the user approves) now drives the autopilot at the first Stop hook, the same as a plan already marked `Status: approved`. A `Status: draft` plan still does not drive, so incomplete drafts are not executed by mistake.
- On a slow repository, such as one on a network or Windows drive, the status line lost the branch and paused about every 5 seconds while it waited for `git status`. It now keeps showing the last branch it knew, or reads the branch name alone when it knew none, and waits 1 minute before it tries again, then longer up to 5 minutes while git stays slow. Only one refresh at a time asks git; the others show the last result. A fast repository looks and refreshes as before.
- start-work gave two answers for a push, tag, publish or bump: park it, or write only a `BLOCKED:` line, and lit-adhd claimed a boundary module denies those commands, which agy has no hook to do. Every text now says one thing: the step is parked with its command and folder, the inbox lists it, and the run goes on. A `BLOCKED:` line is only for a missing answer or access.
- A prompt typed without `lit` that got a skill suggestion left no record. It now adds one `suggestion` line to the ledger with the skill ids, never the prompt text. A prompt that fires no rule and gets only the catalog line writes nothing, so a plain chat creates no `.litgravity` folder in your project.
- `litgravity inbox` now says which state folder it searched when it finds no run (on stdout, and on stderr with `--json`, so the JSON stays an empty list), so a run kept under another `XDG_STATE_HOME` or home folder can be found.
- The lit-loop goal question was asked at the end of the reply, after the work, and with no test command the reply was told to end on it. It now comes right after the ignition line (or where the check first fails) and the same reply goes on with the work, so a one-shot run still does it.
- Maintainers only, not packed: the real-host QA script (`npm run qa:host`) can no longer report a pass it did not see. It refuses to start while the user-scope plugin folder exists, runs every agy call (the free probes too) in a workspace holding a private plugin copy whose hook commands carry the state and trace folders (agy passes none), and when the first `/hooks` listing does not show that copy alone the scenarios are `NOT-RUN no confined route` and spend no model turn. Whether agy honours the copy is unconfirmed until a live run. A failed model turn (a billing text with exit 0 included) ends the scenario, `--live` needs `--budget` (model turns only; a scenario that does not fit is `NOT-RUN budget`), `--work` must sit under the temp folder, the start-work scenario runs on the plan lit-plan wrote, and the suggestion and goal scenarios read the new `suggestion` ledger line and whether the work was done.
- A turn that agy cut off with a step or invocation limit, an error or a cancel left a start-work run or litgoal record open with nothing to say so. The Stop hook now adds one ledger line, `OPEN at turn end (<reason>): …`, naming what is open and how to resume with `lit continue`. agy shows no hook text to the user on such an end, so the line sits in the ledger that a resume rereads.
- A start-work run could set aside the plugin's own check scripts (review-work's `check-lanes.mjs`, start-work's `next-row.mjs`, lit-plan's `check-plan.mjs`, litgoal's `check-goal.mjs`) as irreversible `[X]` steps if the model parked one, which kept a finished run open and put a harmless read in the inbox. Park intake now answers "not parked ... run it yourself" for exactly those shipped scripts with flags and workspace operands, and stores nothing. The same file copied elsewhere, any other script and an operand outside the workspace are sorted as before.

## 0.1.24 — 2026-12-01

- A one-shot record could be taken by two callers at once: the pending goal approval (`yes`, `yes goal`), a goal cleared by `lit cancel`, met or swept, and the next step a `go` consumes. Each was claimed by deleting the file, which is not exclusive on macOS, or by reading it before deleting it. The record is now moved to a name only the caller holds first, and a caller that finds it gone does nothing, so two simultaneous callers start one run.
- After the handoff note is saved, nothing told you so. The first turn after the first save now asks the model to say one line, once per conversation: `Handoff saved (.litgravity/handoff/auto.md). This conversation's context is unchanged; start a new conversation in this folder when it gets long and it opens with that note.` agy has no way for a plugin to compact a conversation, and the line is the model's to say, so it is advisory. `LITGRAVITY_AUTO_HANDOFF=0` turns it off with the save.
- lit-humanizer's scanner skipped every file whose full path had a folder named `plans`, `evidence`, `ledgers`, `.lit…` or `.gemini` above the project, so a repository checked out under such a folder was never scanned and reported nothing. It now reads an absolute path from the project root (the nearest folder with a `.git` that is not itself one of those folders) down, so only those folders inside the project count as internal. A relative name, `-` and stdin are judged as written, never against the folder your shell is in, and a path with no project root above it counts whole, as before.
- The one-line handoff notice is shown only when the note's own header names this conversation, and only when LitGravity can keep a record that it was shown, so it never repeats every turn. It is added beside the other text a turn injects instead of replacing it.
- Maintainers only, not packed: the three retired pictures are deleted, and CI now fails the release-command guard when a path it scans is missing.

## 0.1.23 — 2026-12-01

- The status card now draws in 256-colour terminals too, with the same frame, sun, badge and bars as in truecolor, using the nearest 256-colour values. A 24-bit colour escape is written only where the terminal announces truecolor. A terminal that announces only 256 colours used to get the one-line row and now gets the card.
- A route that is running shows a single `LIT` badge where it used to show two, and the row keeps the version (`LIT v0.1.23`) wherever it fits. Every part of the row that showed before is still chosen the same way at every width.
- Under 60 columns or 20 rows the status line draws a clean compact row (one badge, no clipped word, never wider than the terminal) instead of a clipped card.
- `litgravity doctor` says why you get the row and not the card (`status line form`), says that agy runs the status line script only after `install --scope user --status-line` (`status line`), and says whether a sample payload draws (`status line draws`). Doctor's sample draw writes nothing.
- When drawing the status line throws, the script still prints the brand and exits 0, and it now leaves a short note in `<state>/hud/last-error.json` (secrets masked, home folder shown as `~`). The next successful draw clears it, doctor ignores one older than a day, and a user-scope `uninstall` removes it.
- Apple Terminal announces 256 colours, has no background hint and defaults to a light profile, so it keeps the one-line row unless you set `LITGRAVITY_HUD_COLOR=256`; a dark `COLORFGBG` draws the card, a light one never does, and doctor names the opt-in.
- Maintainers only, not packed: `npm run qa:host` is a real-agy QA script that judges each lit scenario from the workspace ledger and how the turn ended, rejudges saved runs, and draws the status line captures.

## 0.1.22 — 2026-11-30

- The status card's sunset now moves with the clock in 200 ms steps (glints on the sea, a twinkling star, the sun's slits sinking) while agy redraws the line, and rests when it does not; the sun stays put and words keep their cells.
- lit-plan's approval question is now `Approve plan and start work? (yes / yes goal / no)`, with the goal on the next line: `yes` starts the plan with no goal, `yes goal` also arms it. A `goal: native` plan keeps `(yes / edit / no)`.
- `lit <task>` plans lit-loop first, and every skill the task's words match joins it; only more than 8 companions or a note over 3,000 bytes is cut, and each cut is named. Workflow routes keep their own lead.
- A planned skill must be read or skipped with `SKIP <id>: <reason>` before the turn ends; Stop holds the turn once and names it. For a moved skill only a read of the installed copy counts.
- The context gauge moves at every percent, in the text row, its ASCII form and the card edge; width, glyphs and colours are unchanged.
- lit-plan writes a dependency matrix and an `## Orchestration` section for plans that delegate rows, and the plan check fails a plan that leaves a part out.
- `review-plan plans/<slug>.md`, `lit review plan`, `lit plan review` and `/litgravity:review-plan` give a plan a read-only review, which now also audits orchestration; `litgravity list` shows the route.
- A park line typed from a nested folder lands in the workspace root ledger (`--workspace <dir>` wins), and a hook payload without a workspace writes no state.
- A run charter commits in a repository outside the workspace too (`git -C <repo>` or `cd <repo> && …`), on its branch only.
- Plain reads such as `git -C <dir> log` are answered "run it" instead of being parked, and never keep a finished run open.
- Held steps stay out of the `[B]` and `[X]` lists and caps, and `lit approve x` opens with how many of the listed steps it ran.
- The inbox numbers its steps, shows a folder only when it is not the workspace root, and puts one answer per line; a finished run's closing line is one sentence.
- Two lanes of the same type count as two on the card, and an 11th running lane is kept.
- `update` asks the registry every time, names the version it found, does not reinstall an older copy of itself, and ends with one line on whether the CLI on PATH and the plugin match; doctor's mismatch row says which side is older.
- Moved-skill stubs look at the workspace `.agents/skills` copy before `~/.gemini/config/skills`, the order agy loads them.
- A parked read is answered "only reads; run it yourself" only when every operand resolves inside the workspace and away from secrets, so a bare-name link such as `notes -> ~/.config/gh/hosts.yml` stays parked.
- A run with more than ten child lanes no longer forgets its oldest running lane, so it cannot close while that lane still runs; only finished lanes give way, and the card still draws what fits.
- A child lane now opens when its `invoke_subagent` call starts and ends when the call returns, so a finished run with every row ticked no longer waits up to an hour on lanes that already reported.
- A `lit` skill plan now lasts for its own turn, plus the answer turn when that turn ended on a question; it no longer holds an unrelated later turn once.
- The approval question (`yes`, `yes goal`) and a run's goal question now carry the conversation that asked them, and a `yes` typed in another conversation in the same folder starts nothing. A question whose stamp did not land is answered as before.
- `update` and the update notice accept only a plain version number from the npm registry; anything else counts as unknown and is never printed, cached or installed over. With `LITGRAVITY_NO_UPDATE_CHECK` set, `update` says the check is switched off.
- `update` skips a `litgravity` on PATH that is some other program and reads the next one; on Windows it prints no CLI line.
- A parked `git diff`, `log`, `show` or `blame` with `--ext-diff` or `--textconv` is no longer answered "only reads", since those run a program from the repository's config.
- A parked step that carried a secret (a token flag, `-u user:pass`, an `Authorization:` header, URL credentials, a secret query parameter, a token shape) is stored, listed and logged with `[secret]` in its place, and held, so it never replays.
- The ledger's tool line for that park call masks the same secrets, so `-u alice:…`, `--token …`, URL credentials and `Authorization:` values no longer reach `.litgravity/ledger/` unmasked.
- A child lane opened without a call id now ends when its return carries one, and a `define_subagent` return no longer ends an `invoke_subagent` lane. A lane file that cannot be read keeps the run open until it is an hour old, instead of reading as no lanes.
- The goal question is stamped only by a successful `node …/goal-propose.mjs` run on a question it just wrote; a command that merely names the script stamps nothing. A repeated call re-shows a run's goal question only in the conversation that asked it.
- `lit plan review` opens a plan review only with nothing or a plan file after it; `lit plan review process for onboarding PRs` is a planning request again. The plan review's note now says to change no project file, since its report goes under `.litgravity/evidence/`.
- A skill plan drops an English clause only when the negation names a deliverable (`no slide deck`, `don't make slides`); `lit don't forget to add a latency chart` plans the chart again.

## 0.1.21 — 2026-11-27

- start-work finishes on its own. The Stop hook pushes an approved plan toward its next row at most twice per unchanged state, then shows one inbox, then stays quiet. Every row ticked and the `## Done when` check green (allowlisted, no shell, 20 s) closes the run with one line. A child lane that is still running keeps the run open, and a lane quiet for 30 minutes is named.
- Rows that need the user carry `BLOCKED:`, rows nobody can finish carry `IMPOSSIBLE:`, and a reply that can only wait starts with `WAITING-ON-USER:`.
- Steps outside the run's grants are parked through `ledger-append.mjs --kind park` and sorted into local `[B]` and outward `[X]` steps; steps it cannot read are held, and secrets are refused. The inbox lists them whole, and the typed answers are `lit approve`, `lit approve x`, `lit deny`, `lit skip-row [N]`, `lit pause` and `lit resume` (Korean forms too). Replays re-check each step and run inside 25 s.
- `Run charter: commit on <branch> in <repo>` lets a run commit on that branch. The charter is bound to lit-plan's approval question, and an edit before the `yes` voids it.
- lit-plan offers agy's `/goal` only for a plan with a `goal: native` line, and the condition now ends itself: `…, or the latest reply starts with WAITING-ON-USER:, or after 30 turns`.
- A prompt without `lit` gets a skill hint for a few request kinds (figures, decks, Word documents, debugging, motion), or one compact catalog line. Each hint passed recall ≥ 0.85 and near-miss false hits ≤ 0.10 on a sealed held-out half; `node scripts/routing-eval.mjs` scores them.
- `litgravity inbox` prints, straight from the hooks' run state, what each start-work run in the folder has parked and what `lit approve` or `lit approve x` would run; it changes nothing.
- PreInvocation and Stop now have 30 s hook timeouts; the Done-when check gets only what is left of Stop's budget.

## 0.1.20 — 2026-11-26

- `install --agent` (or `--agent` anywhere) prints an install guide for coding agents and writes nothing. Output with no person at the terminal points to it, and so does the first install card.
- `--round` on `install` and `update` adds one icon font for round ends when no icon font is on this machine: the symbols-only Nerd Font, checked by SHA-256. `uninstall` removes the files it added while they are unchanged. On Windows it adds nothing.
- `--glyphs auto|round|square` saves the choice for pills and gauges. The status line reads it in every later session, over SSH too.
- `install` and `doctor` print one `ROUND_ENDS:` line: `shown`, `ready`, `check` or `square`, with the reason and one fix.
- `update` is listed in the help; it is the same as `install`.
- An unknown option now ends with exit 2 before anything is written.
- The install prompts in both references ask about the status line and the font, and end with a reminder to restart agy.

## 0.1.19 — 2026-11-25

- The README cover is redrawn with the framed status card round the whole screen.
- On a truecolor terminal of at least 60 columns and 20 rows the status line is a framed card: the mark, the route and one state word on the title edge, the stage map in whole words with the last tool and its age, the goal's or plan's gauge with the next step, threads and lanes in shared columns, skill chips, and the model, context, quota, branch and version on the bottom edge. A half-sunk three-row sun stands in the cells no text uses. Every state has the same card, and a part with no recorded fact behind it is left out. A short window hides skills before lanes and never a lane in trouble.
- Pills and gauges are round everywhere or square everywhere: the card, the one-row line and the installer read one answer. `LITGRAVITY_HUD_GLYPHS=round|nerd|basic` sets it; otherwise Windows Terminal, VS Code, WezTerm, Ghostty and kitty are round, SSH is square, and elsewhere an installed Nerd Font decides (font file names only, looked up once a day).
- `NO_COLOR`, 256 and 16 colours, the ASCII form, a light background named by `COLORFGBG` and a window under 60 columns in the square form print exactly what they printed before.
- `install` and `uninstall` at a terminal: the LIT mark stands centred over the cards, sized to the window; paths start with `~`; every value starts in the same column; answers fold to one row; the install steps tick off in one card that folds to `5 of 5 checked`; the closing card lists what was installed, how it is set and what to do next; a failure adds an `INSTALL STOPPED` card with its stage, reason and next step. Questions, their order, defaults, stored answers and the plain output (a pipe, CI, `--yes`, `--dry-run`) are unchanged.

## 0.1.18 — 2026-11-25

- The README cover is a new loop: a terminal in the sunset look with a short conversation, a pixel LITFAMILY wordmark, a striped half-sunk sun and the status line, in place of the seven machines. The still for reduced motion is its first frame, and the static fallback picture is that same frame.
- The README demo is a new silent loop of one request on the status line (the loop map, YOUR TURN, evidence files ticking stops, DONE, the sunset), replacing the old still, with a Korean copy for the Korean page; the agy screen around the status line is redrawn.
- At a terminal, `install`, `update` and `uninstall` draw the plan, the questions, each finished step and the result as cards. A question card names its step, says what Yes does and what No leaves alone, and marks the default: `y` or `n` answers at once, the arrow keys or Tab move, Enter takes the highlight, Esc answers nothing. The questions, their order, their defaults and the stored answers are unchanged, and Ctrl+C still ends with the same message and exit code 1.
- A failed install shows what went wrong in a red card, with the remedy below it as text you can copy. Validation warnings stay in view as their own rows.
- `NO_COLOR` keeps the cards without colour; a locale without UTF-8 draws them in ASCII. `--yes`, `--dry-run`, `TERM=dumb`, `LITGRAVITY_AGENT_FILE`, a pipe, CI and a window under 40 columns or 12 rows print exactly what they printed before.

## 0.1.17 — 2026-11-25

- On a truecolor terminal the status line is dressed as a sunset. The mark runs orange to pink, the current stage violet to LitGravity's orange, the separators pink to violet to orange, and a second row under the text holds a half-sunk sun on a glittering sea, with stars in the free cells beside the words. The text itself is unchanged: same words, same order, same gauge widths, and art only in cells no text uses. The scene stands still, because agy redraws the line on events and not while it idles. YOUR TURN keeps its amber and `lit adhd` its rainbow.
- In Windows Terminal and VS Code the gauges get round ends in the cells their brackets had.
- `NO_COLOR`, 256 and 16 colours, the ASCII form and a light background named by `COLORFGBG` print exactly what they printed before. A terminal under 60 columns, or one whose width agy does not report, gets the colours but no second row. `LITGRAVITY_HUD_COLOR=256` gives the single row back on any terminal.

## 0.1.16 — 2026-11-24

- A `lit team` lock folder with no owner record yet is left to the process that just made it for at least 5 seconds, whatever stale window the caller passed. Before, a caller with a stale window of 0 could move aside a lock another process had created a moment earlier, and that process then failed with `lock ownership receipt failed`. A takeover claim that is still being written gets the same grace.
- Both READMEs now say a request can end with `lit` (or `lit-loop`, `litwork`, `lit-hijack`) as well as start with it, and that the first reply asks a goal question built from your words when the project has a test command. They describe where the LIT mark appears and its plain one-line form, and the status line reference names the truecolor pill. The Safety section explains how a `lit team` lock left by a crashed process is reclaimed and what to do if a team command still reports `team state lock timed out`.

## 0.1.15 — 2026-11-24

- `help`, `install` and `doctor` open with the synthwave LIT mark. Its size follows the terminal width, it has a no-colour form, and a pipe, CI log or agent tool call gets the one plain line `LIT · antigravity` instead. On truecolor the HUD mark is now a pill on LitGravity's blue chrome. 256 and 16 colours keep the old bold mark.
- A request that ends with the activation word (`fix the parser bug lit`, `로그인 버튼 고쳐줘. 부탁해 lit`) now routes like one that starts with it, and the goal question uses the words before the word as the objective. A trailing `lit-loop`, `litwork` or `lit-hijack` takes its own route the same way, and a leading `lit-loop <task>` (also `litwork`, `lit-hijack`) now carries its task and asks the goal question too. A question such as `what does lit-loop do?` stays prose.
- A `lit team` state lock left by a crashed holder no longer blocks the team packet for good. The lock is reclaimed when it has no owner record and is older than the stale window, when a dead contender left a half-written takeover claim, or when it is older than 10 minutes even though its pid now names another live process. A timeout names the lock path and its holder.

## 0.1.14 — 2026-11-22

- Every goal question now comes with an answer guide right under it, so a first-time user knows what to type. The guide is a short quote: a `▶ Answer` heading, the goal as `/goal <cond>` (none on a start-only question), a `Type | What happens` table with one row per answer (`yes`, `edit`, `no`, or `yes` and `no`) and the line `Type the word alone.` The question line itself is unchanged, and its `(yes / …)` choices and the guide's rows come from one list, so they cannot drift apart. `goal-propose.mjs` prints the guide after a blank line (and returns it as `guide` with `--json`), and a lit-loop activation note carries it beside the loop goal question. The model renders the guide in your language; the answer words stay the English `yes`, `edit` and `no`, since only those count as answers.
- The README opens with a plain one-line pitch and a new "Two ways to use it" section: the easy way (put `lit` in front of a request) and the full workflow, one step at a time from brainstorm to handoff, with the one-line install under it. The Korean README has the same section.

## 0.1.13 — 2026-11-21

- A `lit` run with no plan (lit-loop, litwork, lit-hijack) can get an agy `/goal` line too. At its first activation, when the prompt names an objective, the project has a test command (`npm test`, `pytest`, `cargo test`, `go test ./...`) and no goal is active or pending, the hook records the question `Set goal for this lit-loop: /goal <cond>? (yes / no)`, where the condition is that command exiting 0 with the objective done, and tells the model to end its first reply with that exact line. A prompt hook cannot draw text for the user in agy, so this reaches you through the model and is advisory. An exact `yes` arms a goal LitGravity owns and gives the line to paste into agy's `/goal`; it starts no start-work run. `no`, `edit` or any other prompt drops the question. With no test command, `goal-propose.mjs --loop --check "<check>" <objective>` asks the same question after the first failing check, and prints `Goal skipped: <reason>.` and records nothing when the check already passes, cannot run or is not an allowlisted test command. `litgoal` and the read-only skills never ask; a loop goal never blocks the next run: a question with another objective, or from another conversation, replaces it, and an old one is dropped at the next session start.

## 0.1.12 — 2026-11-18

- One prompt can start more than one skill. The router collects every skill whose words match the task, three at most, and the activation note lists them with the first as the lead; a moved skill you have not installed comes with its install line. `lit +x +y <task>` names them yourself.
- New `ultra-brainstorm` skill. It prints the quota cost, asks how many idea agents to start (100 or more), then runs them on the cheapest model tier through one `run_workflow` script, with reducers and one judge, and ends on a top list and one question. Its cost line gives a range for the number you pick. A picked option label such as `(Recommended) 100 (recommended minimum)` now reads as 100. Without `run_workflow` it falls back to batched subagents, and without either it reports BLOCKED and offers `lit brainstorm`.
- `lit team <goal>` makes the conversation the orchestrator: it picks subagents, `run_workflow`, herdr panes (only with `HERDR_ENV=1` and `herdr` on PATH) or per-member worktrees by itself, then briefs, watches, merges and verifies. The packet and its state files stay as they were.
- Plans get a `## Done when` check. At approval `goal-propose.mjs` compiles it, lints it, proves it false today and asks `Approve plan, start work and set goal: /goal <cond>? (yes / edit / no)`; an exact `yes` starts start-work on that plan through the hook's own start path and arms a goal LitGravity owns. A check that cannot be a goal turns the question into `Approve plan and start work? (yes / no)` with the reason; a refused start (plan gone, a start-work run already active here) arms nothing. agy's `/goal` cannot be typed by a hook, so the reply gives you the line to paste, and the Stop hook checks the condition at every turn end and says when it is met. `lit cancel` clears only an owned goal. The old "use the goal tool if available" sentences are gone.
- `lit adhd` answers with a verdict card of about six lines (Korean by default, `en` for English); `lit adhd detail` keeps the board. The `lit-recap` skill is removed: `lit adhd recap [session]` replaces it, and `lit recap`, `litrecap` and `/litgravity:lit-recap` still work with a one-line note that it moved.

## 0.1.11 — 2026-11-16

- The handoff is saved for you. agy has no compaction event, so the Stop hook now writes `.litgravity/handoff/auto.md` at every turn end of a conversation a lit route has touched (the last request, the next plan row, the open goal criterion, the tail of the last reply; credentials redacted), and a new conversation's SessionStart carries the newest of that note and `latest.md` whole instead of only pointing at `latest.md`. It is on by default; `LITGRAVITY_AUTO_HANDOFF=0` turns both halves off and restores the pointer.
- A notice is no longer repeated in a project that already saw it. The update notice (per release), the extensions notice and the `lit adhd` nudge are recorded in `.litgravity/shown/notices.jsonl`; a missing or corrupt record shows them as before. The same file gets one `run-end` line (`waiting`, `nothing` or `sent`) when a start-work, lit-loop or litgoal turn ends.

## 0.1.10 — 2026-11-14

- New `litgravity extensions` command, so the four install lines no longer have to be pasted by hand. It writes nothing until you add `--yes`; without it, it prints which folder moves where.
  - `extensions install <id...>` (or `--family <name>`, `--all`; `--project` for `.agents/skills`) looks for another skill with the same name in every folder agy 1.5.6 loads and stops, naming its path, when there is one (`--allow-shadow` installs anyway and only warns). It moves an existing copy whole into `~/.gemini/extension-backups/<stamp>[-project]/<id>`, copies the skill in through a temporary folder so a failed copy changes nothing, and writes the receipt. The temporary folder sits outside every folder agy loads (`~/.gemini/extension-backups/.staging` for user scope, `.agents/.litgravity-staging` beside a workspace's `skills/`), so a copy cut short by Ctrl-C never appears as a second skill with the same name; if the last step fails, the old copy is put back and the ids already installed are named. The receipt keeps the four keys of the hand lines and adds `scope`, `hash`, `files`, `source_commit` and `installed_by`.
  - The source is a clone you name with `--from <path>`, or LitGravity's own shallow, sparse clone of `variants/litgravity` in `~/.cache/litgravity/extensions-src` (`$XDG_CACHE_HOME`). When git is missing or the network is down, it stops before any write and points at `--from`.
  - `extensions update [<id...>]` fetches the source and reinstalls only the extensions whose files changed; the rest are reported as current. When a planned copy stops, no receipt is touched. A dry run compares with the cached copy without fetching and says so. Naming an id that is not installed exits 1. A receipt written by the hand lines has no hash, so update compares with the installed files instead.
  - `extensions remove <id...>` moves a copy LitGravity installed into the backups and refuses a folder without its receipt, naming the path.
  - `extensions list [--json]` shows each of the nine as installed (with receipt), not installed, user-managed, or shadowed by and competing with a same-name skill elsewhere. `extensions check [--json]` changes nothing. It reports duplicates, copies without a receipt, receipts whose source is gone, a plugin copy that still carries a full old skill, and the backups with their total size, and prints the fix for each; it exits 1 when something needs action.
  - `extensions prune-backups [--older-than <days>]` lists the backups with their sizes and deletes only with `--yes`, only inside `~/.gemini/extension-backups/`.
- The nine stubs, the extensions notice, the router note, `litgravity list`, `help`, both READMEs and doctor name the command first and keep the four lines as the manual route. Doctor adds an `extensions` row with the `check` summary. When an install or update finds something for `check` (an old copy without a receipt, a duplicate), the extensions notice gets one more line pointing at `extensions check`; nothing changes on its own.
- Installing an extension over a folder that is already there is safe now. The stubs, both READMEs, the post-install extensions note, the router note, `litgravity list`, `doctor` and the autoresearch figure guide all give the same four lines, for user scope (`~/.gemini/config/skills`) and for one workspace (`.agents/skills`), pasted one at a time in zsh or bash:
  1. A read-only `find` that prints the `SKILL.md` of every skill with that name in the four folders agy 1.5.6 loads bare skills from: a workspace's `.agents/skills` and `_agents/skills`, then `~/.gemini/config/skills` and `~/.gemini/skills`. agy keeps one same-name skill without a word, a workspace copy first, so a second copy anywhere there would shadow the extension.
  2. When the destination exists, a move of the whole folder into `~/.gemini/extension-backups/<YYYYmmdd-HHMMSS>/<id>` (`…-project/<id>` for a workspace copy), a folder agy never scans. Your own files in the old copy stay there intact. An `<id>.bak` folder beside the skill would be loaded as a second skill with the same name, and agy may prefer it, so no line ever writes one.
  3. A `cp -R` into the emptied `<dest>/<id>`, guarded so it never copies over a folder that is still there (the old line copied into `<dest>/`, which mixed the new files into an old copy and left its stale files in place).
  4. A receipt, `<dest>/<id>/.litfamily-extension.json`, holding `id`, `source`, `variant` and `installed_at`. agy ignores the dot-file.

  To update, run the same lines again; to remove, run the second line alone. Nothing deletes. LitGravity's own install and update still write only the plugin folder, so they leave the extension and its receipt alone.
- When the global rule file `~/.gemini/config/rules/litgravity.md` holds text LitGravity did not write, or was edited, the refusal used to suggest moving it to `litgravity.md.saved-<date>` inside agy's rules folder, which agy and its agent read. It now suggests `~/.local/share/litgravity/saved/rules-litgravity-<time>.md` (`$XDG_DATA_HOME/litgravity/saved/`), outside every folder agy reads.
- The nine stub budgets in `skills.lock.json` grew to fit the new lines (7,000-byte ceiling, 4,800-byte floor).
- Both READMEs are shorter and easier to scan. The status line, hand install, agent prompt and limit details moved to `docs/reference.md` (and `docs/reference_ko-KR.md`), run-on paragraphs are split, Quick start points at Install, and the update line is there.

## 0.1.9 — 2026-11-11

LitGravity is now the LitFamily core for agy, complete on its own. The nine skills that make files became LitFamily extensions, kept on the extension shelf at https://github.com/wjgoarxiv/wjgoarxiv-skills, so a LitGravity install stays small; install the ones you use alongside LitGravity for the full LitFamily experience. Their ids, route words and `/litgravity:<id>` forms still work, and each one now answers with a short stub that says it is a LitFamily extension and how to install it.

- What moved, by family: decks (`lit-pptx`), documents (`lit-docx`), figures (`lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization`), design (`frontend-ui-ux`, `visual-qa`) and video-covers (`lit-typographic-motion`, `readme-studio`).
- To keep using one, clone the repository once and copy that skill's agy folder into agy's user skills:

  ```bash
  git clone https://github.com/wjgoarxiv/wjgoarxiv-skills
  mkdir -p ~/.gemini/config/skills && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" ~/.gemini/config/skills/
  ```

  For one workspace only, copy it into that workspace's `.agents/skills/` instead. Start a new conversation (or type `/skills reload`) and the skill answers as `/<id>`; `lit` prompts that reach the stub hand over to it. The copy stays in place when LitGravity is upgraded or removed. Without a copy the stub gives that install line and makes nothing. `litgravity list` marks each moved skill with its family and `doctor` names them all with the line.
- Removed with the skills: the engines they shipped (`office`, `diagram`, `readme`, `sciviz`, `motion`), the `litgravity runtime` command, the Python picker, the motion done gate that held a film turn until its render passed, the motion cover QA script, and the doctor rows for the design corpus, the Chrome driver, motion readiness, LibreOffice, pandoc, Poppler, XeLaTeX, ffmpeg, libwebp and the Pretendard font. The design routes no longer ask the theme question, because the stub asks nothing. The agy copies in wjgoarxiv-skills carry their own engine installers.
- Every successful install or update ends with a short `LitFamily extensions` note: the core is complete, where the extensions live, the clone and install lines, and, on an upgrade that left one, the exact path of the old engine cache. The next agy conversation carries the same note once, through SessionStart, and asks the model to pass it on in its first reply. A dry run, a refused install and `--json` output never show it.
- After upgrading: `npx @litfamily/litgravity@latest install` replaces the old plugin folder whole, and agy has no hook trust step, so there is nothing to re-approve. Earlier releases cached the engines under `~/.local/share/litgravity/runtime/` (`$XDG_DATA_HOME/litgravity/runtime/`); nothing reads it now, the extensions keep their own cache, and `uninstall` leaves it, so delete that folder to free the space. `doctor` names it as `old engines` while it is there.
- The keep-your-edits advice for an edited or foreign plugin folder used to move it to a `litgravity.saved-<date>` folder beside the plugin. agy loads every folder in its plugins folder, so that copy ran as a second LitGravity with the old skills and hooks. The command now moves it to `~/.local/share/litgravity/saved/<scope>-<date>`, outside every folder agy scans, and `doctor` warns about any `litgravity*` folder left beside the plugin, with the command that moves it out.
- autoresearch draws its convergence figure through your installed `lit-scientific-visualization` copy, then a project Python that can import matplotlib, and otherwise marks the figure step BLOCKED with the install line. autoconference draws `conference_progress.png` with a Python that can already import matplotlib (its `style_presets.py` doubles as the probe) and skips the figure with a ledger note when none can.
- The package drops from 1,547 files to 520. `skills.lock.json` holds stub-sized budgets for the nine ids and lists them in `policy.movedStubs`, the only ids the family floor skips.

## 0.1.8 — 2026-11-11

- lit-adhd now opens with a KPI board instead of the per-session brief: the one thing to do now with the exact text to type (or what to wait for), four counts (done, in progress, waiting on you, left) with an overall bar, a milestone table with ten-cell bars, up to five things done lately, up to seven left in plan order, and up to five reminders shaped `thing → what to do`: a conversation waiting on you, uncommitted changes and unpushed commits per worktree, lanes still working, plans untouched for a week, the handoff's next item. The collector computes all of it and puts it in the JSON as `board` and `boardText`. The board shows no conversation ids, commit hashes, status codes or plan paths. `lit adhd detail` (or `자세히`) adds the old per-session brief under the board; the next-step choice and `go` work as before.

## 0.1.7 — 2026-11-09

- TypeScript language-server install hints pin `typescript@6`. TypeScript 7 ships no `lib/tsserver.js`, which `typescript-language-server` loads.

## 0.1.6 — 2026-11-01

- A film on the stage path can now carry real keyed footage. Put the chroma-keyed frames of a clip (8-bit RGBA PNG, real transparency) under `stage/clips/<dir>/`, declare them in `stage/clips/clips.json`, and the page shows them with `LitStage.clip` from film time: `start = cue - (N-1)/fps` lands a frame on a cue. The scan holds declared clips to their own limits (12 clips, 360 frames each, 1500 in all, 40 MB each, 128 MB in all, long side up to 720 px, up to 30 fps), a frame folder that is not declared is still refused as a flipbook, cover mode takes none, and the flash audit and determinism replay still run on the final pixels.

## 0.1.5 — 2026-10-31

- The plugin now carries the official LitFamily ignition icon (`plugin/assets/logo.svg`, wired as the manifest `logo`), so `agy plugin validate --json --strict` reports zero findings instead of the no-logo note.
- lit-adhd no longer tells this session to `lit continue` or `go` while other lanes work: the next-step chooser counts lanes first, so a held paused frame or a held own run offers no resume and no continue, and the session's own card shows the hold instead of the resume command. Answering a lane that waits on the user is still offered through the hold.
- User-scope installs now leave one owned rule file at `~/.gemini/config/rules/litgravity.md`, because agy reads that folder at every session start and a shared `GEMINI.md` block is refused on symlinked files. The rule stays short: the lit activation word, where plans and handoffs live, and the release freeze. An interactive install asks first and a No stores the rule off; `--yes` adds it, `--no-agent-file` skips one run, and `config agentFile off` removes it at any time. `doctor` reports it as `agent file`, and `uninstall` takes back exactly the file it wrote. `agent-file project --dir <path>` writes the matching project block into a repo's `AGENTS.md`.
- A `ci.yml` workflow runs the repo's gates on push and pull request to `main`: tests, version lockstep, legacy-token scan, plugin validation, fixture pinning, pack dry run, route listing and the no-release-command guard. The runner has no agy, so host-dependent tests skip with a reason and validation reports SKIP.
- lit-adhd no longer offers `go` to start a plan while other lanes work: another conversation of the workspace that is running or waits on you, or, under `HERDR_ENV=1`, a working or blocked herdr agent on this repo. The box says to answer the waiting lane or wait for them, and the last line says not to type `go` yet. When `go` arrives the hook re-checks the step and starts nothing if the run finished or is not this conversation's. The HANDOFF step now comes from the newest HANDOFF file, skips Next items already marked done, and ranks above an ended conversation.

## 0.1.4 — 2026-10-28

- The interface check now starts its headless Chrome with a stand-in keychain, so macOS no longer pops up "keychain not found" while it runs.
- Releases are now built and published from GitHub Actions with npm provenance. The npm page shows a green check that links each version to this repository and the commit it was built from, so a copy published under another name cannot claim to be this one.

## 0.1.3 — 2026-10-28

Plans:

- After `lit plan` saves a plan, type `go` in the same conversation within 30 minutes and start-work picks it up.
- If a plan's tasks touch a folder outside the project, the plan asks for a `Scope roots: <path> (<actions>)` line before it is saved, and the plan checker points at any path that line does not cover. The line is a reminder, not a lock.

Status line:

- Each conversation keeps a small record of whether it is running, idle or ended. The status line uses it to show the other conversations in the same workspace as one count, such as `+2 running · 1 idle`, and shows a start-work that just finished as done for a minute.

lit-adhd:

- The brief now opens with three lines: what is done, what is happening now, and what comes next. It also lists idle and finished conversations, reads plans before transcripts, says how many plan files it skipped, and, when nothing else suggests a next step, uses the `## Next` item of this folder's HANDOFF file. The box is a plain code fence.

Project:

- `TRADEMARK.md` explains how the LitGravity and LitFamily names and logos may be used. The code stays MIT.

## 0.1.2 — 2026-10-27

New skills (42 in all):

- `lit-adhd` (also `lit-rewind`) tells you where your recent agy conversations stand: what each asked, did and waits on, how far the plans and goals have come, and one next step. Type `go`, `ㄱㄱ` or `진행` within 30 minutes and it starts that step. The brief is drawn in code, works in Korean and English, and masks credentials, environment values, one-time codes and terminal control sequences before anything is shortened.
- `lit-hijack` ports the know-how in someone else's published work into your own skill or system, clean-room: captures with provenance, a licence check, an overlap check that also covers Hangul, nine phase checks, a separate implementer, and a build brief that holds no source text.
- `lit-schematic` draws P&IDs, PFDs, equipment layouts, journal apparatus figures and isometric cutaways from a full symbol library, routes the lines, and checks the drawing with a QA gate and a look at the render.

Workflow:

- Routes can nest. `lit brainstorm` in the middle of `lit-loop` pauses the loop instead of ending it, and `lit continue` resumes it where it stopped. `lit approve` and `lit deny` record a start-work decision.
- The status line shows paused routes and running lanes, turns rainbow on every way into lit-adhd, and has three new looks: YOUR TURN in amber with the reason when a turn ends waiting on you, the five review-work lanes with their verdicts as each one reports, and a short DONE mark when a plan or goal finishes.

Making things:

- Diagrams, schematics, figures and films now come out rich by default; ask for minimal when you want it.
- `lit-pptx` adds five tonalities (computational brutalism, neo-brutalism, bauhaus, riso, newsroom), a shared slide grid and JetBrains Mono, and renders decks in their embedded fonts.
- `frontend-ui-ux` adds five house styles, a design lock that keeps a project on its chosen style, a small component kit, layout starters and new probe rules.
- Films get a house style, a shot grid, a starting page, a storyboard round before the full render, a story and protagonist, a three.js route for 3D (with Blender when it is installed), a layered score, and new checks for overlapping text, empty frames and dead air.
- The design skills ask you to pick a theme first, with the recommended one on top, unless you already named one or said to choose.
- The READMEs gain a "What you can make" gallery of real outputs.

Safety:

- `lit-hijack` captures and film asset downloads reach only public `https` hosts, on every redirect, connect to the address that was checked, and stop reading once a body passes its size cap.
- `lit-hijack` refuses a repository path that leaves the clone.

## 0.1.1 — 2026-10-26

- The README studio's HyperFrames and Remotion cover templates pin newer `hono` and `fast-uri` in their lockfiles, picking up upstream fixes. A fresh template setup installs these versions.
- Both READMEs are rewritten with real captures of the install check, the status line states, a held handoff and a short demo, plus overview tables. The images stay in the repository, so the npm page loads them from GitHub.

## 0.1.0 — 2026-10-22

First release of LitGravity, the LitFamily member for Google's Antigravity CLI (probed on agy 1.4.3).

### Plugin

- The `litgravity` plugin: `plugin.json`, a root `hooks.json` with six events, `rules/AGENTS.md`, 39 skills, 11 agents and the opt-in status line script.
- The status line (`hud/statusline.mjs`, `hud/render.mjs`) in the LitFamily status-line style: the bold `[🔥LIT v…]` mark on the pink, violet, cyan gradient, then one accent (LitGravity's flame orange, 255 99 55) for every segment, `|` after the mark and `│` between segments, and the family order `model [effort] │ ctx [█▎░] n%/size │ quota [..]n%`. The active route follows as the pink `🔥 LIT` chip with its clock (`🔥 LIT IGNITED · <route> 🔥` for the first 90 seconds), then its place on the family map: PIN, RED, GREEN, VERIFY, REVIEW, RECORD for the open criterion, read from its evidence file names, or interview, plan, work, review, done with start-work's plan rows, and lit-team's lanes. Context and quota gauges turn yellow at 70% and red at 90%. agy's cost, task count, branch and title follow when they arrive. The line fits the terminal width, has 256-colour, 16-colour, no-colour and ASCII forms, strips control characters from host strings, and always prints one line and exits 0, because agy turns a failing status line off.
- Bare `lit` activation through `PreInvocation`: the router reads the newest `<USER_REQUEST>` from `transcriptPath` on the first model call of a turn and injects one ephemeral step. agy has no `UserPromptSubmit` event. Every full activation also tells the model to read first, because a headless run ends with no output when a command or file write is refused.
- Re-entry (M8 D1): the first `lit` of a conversation sends the full activation; the same route again sends a note under 600 bytes without the skill re-read and keeps the route state; `lit <other route>` switches with a full activation; a bare `lit` or `lit continue` resumes a plan already started with start-work; `lit new` and `lit restart` start over; `lit start` is always a full activation; a bare `lit` with nothing active or resumable asks what to run. Unreadable state falls back to the full activation.
- Route words: loop, plan, work, goal, research, review, start, recap, status, handoff, init, debug, interview, crucible, commit, refactor, burnoff, burnoff-file, the brainstorm words (D2: brainstorm, brainstorming, ideation, ideate, idea, ideas), team, conference, rules, lsp, diagnostics, lsp-setup, typecheck, motion, film, video, 영상, explain, wikify, wiki, autoresearch, readme, deck, slides, pptx, ppt, docx, diagram, 다이어그램, 도식, figure, plot, code, tdd, structural, ast, ast-grep, codemod, humanize, korean, 다듬어 and 윤문. `lit review plan|work` forces a review mode (D3). Any skill id typed whole after `lit` (`lit debugging …`) or as `/litgravity:<id>` reaches that skill, and a film-making request routes to the motion skill while footage editing, captions and UI motion stay out.
- Guards: agy's `PreToolUse` cannot abstain (an empty answer is a denial), so the hook is matcher-limited to child agents (`invoke_subagent|define_subagent`), where it denies agents that could write during lit-plan. File writes, shell commands and prose are checked after the fact: a workspace snapshot taken when a lit turn starts is compared in `PostInvocation` (which injects an undo request and forces one more round, twice at most) and in `Stop`. During lit-plan anything changed outside `plans/` is reported; on every lit route except the humanizer, Markdown that gained stacked negations or hedges is reported. `Stop` also holds a planning turn once until the plan file exists, and holds start-work and litgoal turns while rows or criteria are open (three holds at most without progress).
- Motion done gate: while the motion route is active, `PostToolUse` records every `motion.mjs` command and every image `read_file` opened, and `Stop` runs the skill's done-check on the last output folder, holding the turn at most twice and then asking the reply to say the work is not done. agy's `PostToolUse` payload carries no command output, so a render that wrote no manifest shows up as "no full render has finished".
- Route state lives outside the workspace under `$XDG_STATE_HOME/litgravity/` with a journal, so a damaged state file keeps a planning limit on. Tool events go to `.litgravity/ledger/<conversation>.jsonl` with key shapes redacted. `LITGRAVITY_HOOK_TRACE=<file>` logs one line per hook call.

### Skills and engines

- All 39 family skills at their pinned depth (`test/fixtures/skill-depth.json`): bodies within the 24,000-byte limit agy loads, the long material in `references/`, scripts and templates beside them. `wikify` runs as script subcommands because a plugin cannot ship an MCP server here, and `lit-handoff` always writes `.litgravity/handoff/latest.md` because agy has no compaction event.
- `lit-typographic-motion` (films and seamless README cover loops) with its renderer, type engine, fonts, cover recipes and four slide-like negatives the gate has to keep failing. Every negative and regression declares the gates it must fail (`mustFail`); `scripts/qa-cover-recipes.mjs` counts a case as caught only when its render completed and gated the decoded file, every declared gate failed at its tier, and no undeclared FLOOR gate failed. The painted recipe's `feather-150` regression declares `G1.target` only, and look review owns the soft-wash defect.
- Five engines (`office`, `diagram`, `readme`, `sciviz`, `motion`) install only into `$XDG_DATA_HOME/litgravity/runtime/<name>`. Engines that build a Python environment use `plugin/lib/python-pick.mjs`: a `python3` newer than 3.14 has no wheels, so it tries `python3.14` to `python3.10` on PATH, honours `LITGRAVITY_OFFICE_PYTHON`, `LITGRAVITY_SCIVIZ_PYTHON` and `LITGRAVITY_MOTION_PYTHON`, and ends in `BLOCKED` with the exact fix.

### Installer and CLI

- `npx @litfamily/litgravity install` copies an owned bundle to `~/.gemini/config/plugins/litgravity` (user scope, the default) or `./.agents/plugins/litgravity` (project scope), validates it with `agy plugin validate` before and after, and fails closed on symlinked, foreign or edited destinations. `--status-line` is an explicit opt-in for the user-level settings file. A status line LitGravity did not write is refused unless `--replace-status-line` is given; then its value goes into `statusline-replaced.json` beside the timestamped settings backup, and `uninstall` restores it.
- `doctor` checks the install, the validation result, hooks and a smoke run of each hook script, skills, agents, rules, routes, engines, host programs, the Python the engines will use, and cheap checks that ship inside skills (the frontend corpus and dataset hashes, the handoff closure, the wikify script, the checker inventory, the Chrome driver, the browser tiers, motion readiness).
- `list` prints every skill with the words that reach it, its purpose and its engine; `models`, `runtime` and `uninstall` complete the set.

### Verified on agy 1.4.3

- A bare `lit` ignites (`LIT IGNITED`), a resumed bare `lit` continues the active route (`LIT CONTINUES · lit-loop`, no skill reload) and `lit new` ignites again; `lit brainstorm …` reads the brainstorm skill; `PostInvocation`, `PostToolUse` and `Stop` fire; the model reads a PNG through `read_file`.
- Headless runs auto-deny `run_command` and `write_file`, and the denial ends the run with an empty answer. A plugin whose real path lies outside the workspace was denied its skill `read_file` in a headless run, while a project-scope copy inside the workspace was read.
