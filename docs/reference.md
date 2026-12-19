# LitGravity reference

<p align="right"><b>English</b> · <a href="./reference_ko-KR.md">한국어</a></p>

The [README](../README.md) covers install and daily use.

## Settings and small commands

`npx @litfamily/litgravity config` lists every setting with its value and choices, and writes nothing.
`config <key>` shows one; `config <key> <value>` changes it and prints `KEY: value`. A value outside the choices exits
64 and changes nothing. The values live in `config.json` in LitGravity's data folder (`autoHandoff` is per folder).

| Key | Choices (default first) | What it does |
|---|---|---|
| `agentFile` | on, off | LitGravity's rule in agy's global rules folder; off removes it at once |
| `autonomy` | zero-touch, ask | how start-work runs: nobody asked, or steps park for `lit approve` |
| `mark` | on, meta, off | files LitGravity or an extension engine makes: visible mark and metadata, metadata only, or neither (the terminal banner is not this) |
| `look` | on, still, off | the status card moving, held still, or the one-row status line |
| `motion` | full, subtle, off | card sunset motion: full, subtle (slower), or off (still) |
| `accent` | flame, cyan, violet, green, gold | accent colour on the status line and card |
| `appearance` | auto, dark, light | terminal ground for the card: auto (from COLORFGBG), dark, or light (one row) |
| `glyphs` | auto, round, square | pill and gauge ends on the status line |
| `club` | on, off | the club look after `invite` |
| `style` | default, eli5, eli5-ko, concise | output style injected at session start (English ELI5, Korean ELI5, concise, or none) |
| `autoUpdate` | on, off | at session start, record a newer registry version; update with the install command; off skips it |
| `notice` | host-no | agy shows no notification from a plugin; the card says YOUR TURN instead |
| `attribution` | host-no (unprobed) | whether agy adds a co-author line is not known yet; lit-commit writes none |
| `receiptGate` | shadow, off, enforce | after a code edit with no passing check: log it, or hold the turn end (at most twice) |
| `verifyNudge` | off, on | hold one turn end after a code edit with no check since |
| `autoHandoff` | off, 1-99 | this folder: the first turn end at or above that context percent stops once to write the handoff |
| `permissionMode` | safe, balanced, yolo | what LitGravity tells you about agy's permissions; it writes no agy permission rule |

Other commands:

- `prune [--json] [--root <dir>]` (or the whole prompt `lit prune`): a read-only report on the memory and rule files agy
  loads here (`AGENTS.md`, `GEMINI.md`, `.agents/rules/`, `~/.gemini/GEMINI.md`, `~/.gemini/config/rules/`), with a
  token estimate each, list lines that only restate a repo path, and an A/B/C check for the rest. It changes no file.
- `sessions [--json]`: the lit conversations of this folder that are alive or waiting, newest first, with their run and goal. A session folder unused for 7 days moves to the archive at the next session start; the current conversation stays.
- `path`: prints the installed plugin folder, or the install line when LitGravity is not installed.
- `run -- <agy args>`: starts agy with those arguments once LitGravity is installed. `--dry-run` prints the command and starts nothing.
- `invite @<github-id>` (or the whole prompt `lit invite @<id>`): records, on this machine only, who invited you; the
  first inviter stays. Bare `invite` prints the line to share. Nothing is sent anywhere.
- `public-read <https-url> [--json]`: reads one public page through lit-hijack's guarded fetcher and prints
  `PUBLIC_READ_PASS` with the text, or `PUBLIC_READ_STOP: <status>` (`auth-required`, `not-found`, `rate-limited`,
  `blocked`, `fetch-error`) and no page text. Exit 0, 2 for a stop, 64 for bad input.
- `workflow-check [--json]`: agy found, agy 1.5.10 or newer for `run_workflow` and `/goal`, agents, LitGravity installed;
  one gate per line, and nothing changes.
- `workflow-stage <main|research|loop> <stage> [--n N --total M --session ID]`: moves the stage the card's map shows for
  a conversation; an unknown stage lists the valid ones.
- `evidence [--session ID] [--json]`: read-only view of criteria & evidence, helper lanes (with quiet >= 10m warnings)
  and gates from the same state files the card reads.
- `extensions prune-versions`: agy keeps one copy of each extension (an update moves the old one into the backups), so
  this says there is nothing to prune and removes nothing; `extensions prune-backups` clears old copies.
- `install --permission-mode safe|balanced|yolo` (or `--yolo`) stores your pick, and a re-install keeps it; `--yes`
  alone picks nothing. LitGravity writes no agy permission rule: balanced tells you to add allow rules in agy's own
  settings, yolo names agy's `--dangerously-skip-permissions` flag. Doctor shows the mode.

Prompt words that are not skills:

- `lit check-back` reports from saved state (the plan, rows done, the next row, parked steps, an open goal). That turn may not write, run a shell, start an agent or a workflow, and the next prompt clears it. agy gives a plugin no timer, so you type it when you come back.
- `lit workflow <task>` and `lit ultracode <task>` run the base loop and ask the model to propose a `run_workflow` fan-out and wait for `yes`. The hook refuses `run_workflow` on that turn, and on a later prompt that is not a yes. A sentence such as "the CI workflow is broken, lit" is an ordinary fix.
- `lit lane-finalize <name>` closes the oldest active lane of that name in this conversation when its result was lost. The note that says a lane has been quiet for 30 minutes names it.
- `lit-handoff auto on <percent>`, `lit-handoff auto off` and `lit-handoff auto status` (or `config autoHandoff <1-99|off>`): the first turn end at or above that context percent stops once so the model writes the handoff. agy lets no plugin compact a conversation, so the handoff is what you carry into a new one. The card warns from 5 points under the threshold.
- `lit start` with no plan named starts the only open plan. With several it lists them, newest first, and starts nothing.
- `lit ui <task>` reads a mode from the words (build, polish, audit, harden). An audit turn may write only under `.litgravity/` and `evidence/`.

Checks after an edit, all quiet when nothing applies:

- `receiptGate`: after a code edit in a lit-loop, litwork or start-work turn with no passing check since, `shadow` (the default) only logs it to the receipts file beside the route state, and `enforce` holds the turn end naming the check, at most twice per prompt. A check passes when its `run_command` carries no `error`; agy's PostToolUse has no output to read.
- `verifyNudge` (off by default) holds one turn end after a code edit with no check since, in any session.
- An interface file (html, css, jsx, tsx, vue, svelte, astro) edited in a lit-loop, litwork or litgoal turn holds the turn end, at most twice, until a probe ran cleanly after it or the reply carries a line `Interface limitation: <why>`.
- Paragraphs a lit turn added to a prose file, and docx, pptx or pdf files it made (up to 3, 8 MB each), are scanned with the humanizer's block rules. A hit is reported at the next call, inside the existing cap of two reports per turn. A paragraph you wrote yourself is left alone.
- The note after an edit names only the checks the edit earned (the project's code check, the interface probe, a comment check) and shrinks to a one-line receipt when it would pass about 1,500 bytes. A rule file in `plugin/references/glob-rules/` (`test-files.md`; `windows-git-bash.md` only on Windows) joins it once per conversation after a matching edit. Nothing is always on.

Plans and goals:

- `plugin/skills/lit-plan/scripts/scaffold-plan.mjs <slug> [--reset [--force]] [--check]` writes `plans/<slug>.md` from the template and keeps its hash. An existing plan is never replaced; `--reset` replaces only an untouched scaffold, and `--reset --force` is the one way over edits. A lock file, `plans/.<slug>.lock`, refuses a second writer (exit 75).
- `plugin/skills/litgoal/scripts/goal-record.mjs` adds `unknown add|resolve` (an open critical unknown keeps the goal from closing), `evidence <record> <cN> <file> --inputs a,b` (pins a hash per input, and a changed input reopens the criterion) and `native-worker "<condition>"` (prints the `/goal` line to paste and starts nothing, because agy has no known way to start a goal from a script).
- A `litgoal` turn is held again while its record moves, at most 8 holds or 30 minutes from the first hold; the three-hold no-progress cap stays. A pause word ends it.
- A `Scope roots:` line in a plan grants run-time writes in the folders it names (never `/`, home or anything above it). The grant is bound to the plan's approval hash, so an edit after your `yes` voids it, and a line inside a code fence grants nothing.
- While a conversation has written a file of an approved run in the last 2 hours, another conversation may only read: its writes and non-read shell commands are refused at PreToolUse, and its `lit cancel` and start are refused with one sentence. After 2 hours of silence a start of the same plan takes the run over. agy has no session-end event, so "ended" is read from the silence.

Every guard refusal opens with "Not a crash: LitGravity stopped this call on purpose", so agy's own error label is not mistaken for a failure. `plugin/references/reader-contract.md` says how child reports are filtered before they reach you (the advisory form, because agy has no child-result hook).

## The status line

The status line is one row under the prompt (a card on a 256-colour or truecolor terminal, see below), drawn in the LitFamily status-line style: the `[🔥LIT v…]` mark (on truecolor the ` 🔥LIT v… ` pill), then every segment in LitGravity's flame orange. It reads `model [effort] │ ctx [█▎░] 42%/1049k │ quota [▌░]28% ↻ 2h5m`, then the active lit route by name with its clock (pink `IGNITED` before it for the first 90 seconds; the mark at the start is the one LIT badge and keeps its version while a route runs), then where the route stands on its map (PIN, RED, GREEN, VERIFY, REVIEW, RECORD for the open criterion of litwork and lit-loop, read from its evidence files; interview, plan, work, review, done for planning and start-work, with the plan's rows), the lanes of a lit-team, and whatever agy also reports: cost, background tasks, the branch and the title. The context and quota gauges turn yellow at 70% and red at 90%. On a narrow terminal the extras go first and the route and the context gauge stay. `NO_COLOR` turns colour off and `LITGRAVITY_HUD_ASCII=1` keeps every glyph ASCII. If agy already shows another status line, the installer refuses to touch it; `install --status-line --replace-status-line` swaps it after saving the old value, and `uninstall` puts that value back.

On a dark terminal with 256 colours or truecolor it is a framed card with the same facts in more room (256 colours draw the very same card in the nearest colours; a terminal that announces only 256 colours, such as default tmux, now gets the card where it used to get one row. macOS Terminal.app announces 256 colours and no background and its default profile is light, so it keeps the one row unless `COLORFGBG` says the background is dark or `LITGRAVITY_HUD_COLOR=256` asks for the card). The title edge holds the mark, the route with its clock and one state word (READY, the current stage, YOUR TURN, DONE, REVIEW, REWIND, ERROR). Inside come the stage map in whole words with the last tool and its age at the right, the goal's or plan's gauge with `next ▸`, threads and lanes in shared columns, and the skills of the route. The bottom edge keeps the model, the context and quota gauges with the reset time, the branch and cost; the card shows no version, and the mark on the one-row form keeps it. The border runs pink through violet to LitGravity's orange, turns amber while the turn waits on you and red on an error. Every part is read from a file or from agy's payload; a part with no fact behind it is left out. A half-sunk sun on a glittering sea stands in the cells no text uses, three rows tall where there is room and one or two where there is not. To give it room, the words after `next ▸` may be cut to their start on the working and waiting cards. YOUR TURN paints the scene amber and `lit adhd` turns it with the rainbow.

The card needs 60 columns and, when the terminal tells its height, 20 rows; from 24 rows it has one more row, so the whole sun shows. Lanes make it taller. A short window hides the skills before the lanes and never a lane that failed or is blocked. Anywhere else there is one row, the compact form: a narrow or short window (in the sunset colours), `NO_COLOR`, 16 colours (`LITGRAVITY_HUD_COLOR=16` asks for them; `=256` asks for the card in 256 colours), `LITGRAVITY_HUD_ASCII=1` and a terminal whose `COLORFGBG` names a light background. The reason for a row is in `litgravity doctor`, which has a `status line form` row (the card or the one row in this terminal, with the reason, for example `card needs 60x20, terminal is 50x15`), a `status line` row (not set: agy never runs the script until `install --scope user --status-line` writes the setting) and a `status line draws` row (a sample payload draws, and any drawing failure the script recorded, after which agy showed the brand alone because the script prints it and exits 0 so agy does not switch the status line off). The scene follows the clock in 200 ms steps: glints run along the sea, a star twinkles now and then and the sun's slits sink and rise, while the sun itself stays where it stands. It moves while agy redraws the line and rests when agy does not, since agy sets how often it redraws. Each redraw paints the frame of its step, and the pace is the same whatever the rate.

Pills and gauges end round or square, the same everywhere: the status line, its card and the installer. `LITGRAVITY_HUD_GLYPHS=round` (or `nerd`) asks for round, `square` (or `basic`) for square. `install --glyphs round` and `update --glyphs square` save the same choice for every later session, over SSH too; a plain install keeps it and `--glyphs auto` drops it. The environment variable comes first, then the saved choice. Without either, or with `auto`, Windows Terminal, VS Code, WezTerm, Ghostty and kitty get round ends, an SSH session gets square ones, and elsewhere an installed Nerd Font decides, told by font file names and looked up once a day.

`--round` on `install` or `update` adds one icon font when no icon font is here: the symbols-only Nerd Font v3.5.1 (`SymbolsNerdFontMono-Regular.ttf` and its licence) into `~/Library/Fonts`, or `${XDG_DATA_HOME:-~/.local/share}/fonts` on Linux. The archive and both files are checked by SHA-256, nothing is overwritten, and an install goes on without the font when anything fails. `LITGRAVITY_ICON_FONT_SOURCE=<zip>` reads a local copy of that archive. `uninstall` removes the files it added while they are unchanged. The last line of an install and the line above doctor's verdict say where things stand: `ROUND_ENDS: shown` (the status line is on and you saved round), `ready` (this terminal draws the ends itself), `check` (an icon font is here, and only your eyes can tell whether the terminal uses it) or `square`, with the reason and one fix. When you see boxes, set the terminal's own font to a full Nerd Font, add the symbols font as its fallback font (iTerm2 Non-ASCII Font, VS Code `terminal.integrated.fontFamily`, kitty `symbol_map`), or save `--glyphs square`. Terminal.app has no fallback setting, so it needs a full Nerd Font.

Where colour is off, the same row renders in plain text:

```text
[LIT] | GF3.8 | ctx [#--] 42%/1049k | [LIT] . lit-loop 2:20 | [PIN] = RED . - GREEN . - VERIFY . - REVIEW . - RECORD .
```

Some moments change the look of the row. While `lit adhd` (or `lit-rewind`, the skill typed whole or after `/`, or the skill the model loads by itself) is the route, every cell turns its own colour of a slow rainbow. When the turn ends on a question, a typed approval, a BLOCKED report or a goal that needs a decision, the row turns amber and reads `⚠ YOUR TURN · <why>` until you type. During `lit review work` the five lanes (goal, qa, quality, security, context) appear as each reports, in its own colour with its verdict mark and a count such as `2/5`. A plan or goal finished during the route shows `✦ DONE ✦` for twenty seconds. Other conversations in the same workspace appear as one count, `+2 running · 1 idle` (shortened to `+3 others` when the row is tight), read from the small liveness record each conversation's hooks keep; a start-work that just finished counts as done for a minute. agy repaints the line when it chooses, so no look waits on a repaint to make sense: the labels hold between repaints, only the scene moves while they come, and `NO_COLOR` keeps the labels in plain text.

## Let a coding agent install it

Paste this into a coding agent opened in any folder:

```text
Install LitGravity, the LitFamily plugin for Google's Antigravity CLI.
Use only the official npm package @litfamily/litgravity; add no other source, and do not approve hooks, trust or sign-in for me.
1. Check that Node.js 20+ and agy are on PATH (`agy --version`).
2. Preview: npx --yes @litfamily/litgravity@latest install --dry-run --round --status-line
   Show me what it would change. A preview that ends with FAIL has changed nothing.
3. Ask me these, with the defaults:
   - Keep every default? (yes: the install line of step 5 as it stands)
   - Where should it work? Default: every project. For one project, run every command in that folder with --scope project and leave out --status-line.
   - Add the short rule file to agy's rules folder? Default: yes. For no: add --no-agent-file to every install and update command below. For good, I can choose it later with: npx --yes @litfamily/litgravity@latest config agentFile off
   - Show the status line under agy's prompt? It is the part I see, round ends show there, and it is on only with --status-line. Default: yes. If agy already shows another status line, I choose between leaving out --status-line and adding --replace-status-line (the old one is saved and uninstall puts it back).
   - Add an icon font for round ends? --round adds SymbolsNerdFontMono-Regular.ttf and its licence file to ~/Library/Fonts on macOS or ~/.local/share/fonts on Linux ($XDG_DATA_HOME/fonts when that is set), only when no icon font is here, from the official Nerd Fonts release with its SHA-256 checked. Nothing on Windows. For no: leave out --round.
   - Add the 10 LitFamily extensions, the skills that make files (decks, documents, sheets, figures, design, video covers), from wjgoarxiv-skills? Default: no. For yes: once step 5 has finished, run npx --yes @litfamily/litgravity@latest extensions install --all --yes
   - I can choose round or square ends later with: npx --yes @litfamily/litgravity@latest update --yes --glyphs auto|round|square
4. Wait for my yes.
5. Install: npx --yes @litfamily/litgravity@latest install --yes --round --status-line
   To update on another day: npx --yes @litfamily/litgravity@latest update --yes --round
6. Check: npx --yes @litfamily/litgravity@latest doctor
   Its last line must start with "LitGravity: ready", and the install must have printed a line that starts with ROUND_ENDS:. If a step fails, show me the lines and stop.
7. Show me this and ask if both ends are round:  LIT 
   Round: npx --yes @litfamily/litgravity@latest update --yes --glyphs round
   Boxes: npx --yes @litfamily/litgravity@latest update --yes --glyphs square
   For round ends there I set the terminal's own font to a full Nerd Font, or add the symbols font as its fallback font (Terminal.app has no fallback setting).
   Over SSH or on a phone: leave it unless I see round ends. To undo: npx --yes @litfamily/litgravity@latest update --yes --glyphs auto
8. Tell me what was written (the "Written:" list), anything the installer refused, and what only I can do: quit agy and start it again if it is open, and sign in to agy once. Nothing in agy waits for an approval.
```

## Install an extension by hand

The [README](../README.md#extensions) covers the `extensions` command, which runs these same four steps.

If you would rather do it by hand, the four steps are plain shell lines. wjgoarxiv-skills is public at <https://github.com/wjgoarxiv/wjgoarxiv-skills>. Clone it once (`git clone https://github.com/wjgoarxiv/wjgoarxiv-skills`). Each extension then goes in with four lines, pasted one at a time in zsh or bash from the workspace you use agy in, with `<id>` and the clone path filled in:

```bash
find .agents/skills _agents/skills ~/.gemini/config/skills ~/.gemini/skills -maxdepth 2 -name SKILL.md -exec grep -l -E '^name: *"?<id>"? *$' {} + 2>/dev/null
if [ -e ~/.gemini/config/skills/<id> ] || [ -L ~/.gemini/config/skills/<id> ]; then b=~/.gemini/extension-backups/$(date +%Y%m%d-%H%M%S); mkdir -p "$b" && mv ~/.gemini/config/skills/<id> "$b/" && echo "moved to $b/<id>"; fi
mkdir -p ~/.gemini/config/skills && [ ! -e ~/.gemini/config/skills/<id> ] && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" ~/.gemini/config/skills/<id>
printf '{"id":"%s","source":"%s","variant":"litgravity","installed_at":"%s"}\n' <id> "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.gemini/config/skills/<id>/.litfamily-extension.json
```

The first line only looks. agy 1.5.6 loads a skill by its name from four folders (a workspace's `.agents/skills` and `_agents/skills`, then `~/.gemini/config/skills` and `~/.gemini/skills`), and when two share a name it keeps one without saying so, so the line prints the `SKILL.md` of every skill with that name and prints nothing when there is none. Move any copy it names outside the install folder aside the same way. The second line moves an existing copy, whole, into a dated folder under `~/.gemini/extension-backups/`, which agy never loads; your own files inside it stay there. The third copies the extension into the emptied place, so an old copy can never nest or mix with the new one. The fourth writes a small receipt, `.litfamily-extension.json`, inside the copy: the id, the source folder, the variant and the time.

For one workspace only, run the first line, then these three in the workspace root:

```bash
if [ -e .agents/skills/<id> ] || [ -L .agents/skills/<id> ]; then b=~/.gemini/extension-backups/$(date +%Y%m%d-%H%M%S)-project; mkdir -p "$b" && mv .agents/skills/<id> "$b/" && echo "moved to $b/<id>"; fi
mkdir -p .agents/skills && [ ! -e .agents/skills/<id> ] && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" .agents/skills/<id>
printf '{"id":"%s","source":"%s","variant":"litgravity","installed_at":"%s"}\n' <id> "<path to your wjgoarxiv-skills clone>/variants/litgravity/<id>" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > .agents/skills/<id>/.litfamily-extension.json
```

Start a new conversation (or type `/skills reload`), and the skill answers as `/<id>`. To update it, run the same lines again: the old copy moves to a new dated backup and the receipt is rewritten. To remove it, run the second line alone. Nothing is ever deleted, so clear old backups out of `~/.gemini/extension-backups/` when you no longer need them (`extensions prune-backups` does it for you).

`litgravity install` writes only its own plugin folder, so upgrading or removing LitGravity never touches the copy, and the stub (`litgravity:<id>`) and the copy (`<id>`) keep different names.

The nine moved skills took their pinned engines (`office`, `diagram`, `readme`, `sciviz`, `motion`) with them, and `litgravity runtime` and the hook that held a film turn until its render passed went too. The agy copies in wjgoarxiv-skills carry their own engine installers, keep their own engine cache and run their checks as commands, so they need nothing from LitGravity's internals.

## What agy limits today, in detail

These are the facts of agy 1.4.3, probed on a real install. LitGravity works inside them and says so where it matters.

- **No blocking before a write.** agy's PreToolUse hook has to decide every call it sees; an empty answer counts as a denial, and an `allow` may lift your own approval prompts. So LitGravity leaves file writes and shell commands alone before they happen. A lit-plan turn in which anything outside `plans/` changed is told right after to name those files to you and leave them as they are, and prose that stacks negations or hedges is reported after it is written. The one hard stop is a child agent that could write during a lit-plan turn.
- **Headless runs cannot ask.** Whether an `agy -p` run may run a command or write a file depends on the account's agy permission settings (both were denied by default on 1.4.3, and both ran on 1.5.20 in the maintainer's setup). When one is denied, the denial ends the run with an empty answer (the JSON lists it under `denied_actions`). `read_file` inside the workspace works. The skills read first and report `BLOCKED` with the permission they need. For scripted use add allow rules to agy's settings or pass `--dangerously-skip-permissions`, at your own risk. Use a project-scope install (`--scope project`) when a headless run has to read the skill files, because a plugin whose real path lies outside the workspace was denied its `read_file` in the same probe.
- **Seeing images.** agy's model reads a PNG through `read_file`. Every look step in the visual skills relies on that, and it was proven with a picture whose only content was a word the prompt never mentioned.
- **Starter Quota.** Every model call counts against your account's quota, so tests and probes use `agy plugin validate` and `/hooks`, `/skills`, `/agents`, which cost nothing, and a build of LitGravity spends only a handful of real calls.
- **No compaction event, no slash-command folder, no MCP server from a plugin here.** `lit-handoff` writes `.litgravity/handoff/latest.md` and a new conversation is pointed at it. Skills are the commands (`/litgravity:<skill-id>`). `wikify` runs as script subcommands inside the skill.
- **No lsp tool.** The `lsp` and `lsp-setup` skills drive language checkers from the command line instead.
- **`/goal` and `run_workflow` (1.5.10).** agy's own `/goal` lives in the interactive prompt only, and a hook cannot type a slash command, so an armed plan goal is checked by LitGravity's Stop hook at every turn end (at most 7 seconds) and the reply hands you `/goal <cond>` to paste. `run_workflow` runs a Python script of agents (`agent`, `parallel`, `pipeline`, a model tier per agent, `workspace="branch"` for an isolated clone); `ultra-brainstorm` and `lit team` use it, and workflow agents cannot ask you anything.

## Autopilot and parking

A start-work run on an approved plan is driven by the Stop hook until the plan says it is done. The full contract is in `plugin/skills/start-work/references/autopilot.md`; this is the short version.

- **Closing.** Every row ticked and the `## Done when` line `check: \`<cmd>\`` exiting 0 closes the run with one line. The check must be a plain test command (`npm test`, `npm run <script>`, `node --test …`, `pytest`, `cargo test`, `go test`, `make test`, …). It runs with no shell and stops after 20 seconds, because Stop has 30 seconds and may spend 7 on a goal check. A check over that limit leaves the run "not proven done". A child lane still running keeps the run open: a lane opens at its `invoke_subagent` PreToolUse and ends when that call returns, and a running lane is never dropped from the lane file. The closing line is one sentence; it names up to three set-aside steps and otherwise gives their count and points to `.litgravity/ledger/`.
- **Pushes and the inbox.** At most two pushes per unchanged plan state, then one inbox, then quiet. A ticked row, a new parked step or a lane gone quiet for 30 minutes is a new state.
- **Rows.** `BLOCKED: <what is needed>` under a row means a user answer can unblock it; `IMPOSSIBLE: <reason>` means none can. A reply starting `WAITING-ON-USER:` brings the inbox.
- **Zero-touch (the default for a typed start).** `config.json` in LitGravity's data folder takes `"autonomy": "zero-touch"` or `"ask"`; a value there wins. `npx @litfamily/litgravity config autonomy ask` (or `zero-touch`) sets it, and with no value it shows the mode. In zero-touch the hook records a restore point of your workspace files before row 1 (a private git store in `.litgravity/snapshots.git`; `.env*`, keys, `node_modules` and files over 5 MB stay out, and a workspace over 500 MB or 50,000 files gets none), the model runs every local step itself, and it parks only what is on the refuse list: a push, tag, publish, version bump or release; a host-config write; history-changing git (`reset`, `clean`, `rebase`, `branch -D`, `stash drop`); a commit outside the Run charter; secrets and settings files; a write inside `.git` or outside the workspace and the temp folders; a download piped into a shell; `sudo`. A command that prints a credential (`gh auth token`, `git credential fill`, `git var -l`, `printenv`, a bare `env` and the like) is refused in ask mode too, and no answer runs it. A parked step of that kind is recorded as "did not run" and nobody is asked. When no more rows can be done the run ends by itself with one report: rows done, each row left with its reason, the skipped steps as commands you can run, and the restore command (`node <plugin folder>/hooks/lib/restore.mjs <run id> --workspace <folder>`, with `--exact` to remove the files the run created). Your next prompt is an ordinary one. With no git, or when the restore point fails, the run says so once and runs in ask mode. agy cannot stop a `run_command`, so the list is applied to the steps the model parks and stated in its instructions; for a command it runs without parking, the restore point is the only safety net.
- **Parked steps.** The model writes `ledger-append.mjs --kind park --command "<cmd>" --cwd <dir>` instead of running a step outside its grants. `[B]` steps are local (new files and folders, `git add` of named files inside the project), `[X]` steps are everything else, held steps are ones the reader cannot follow, and steps that name secrets or agy's home are refused. Park lines reach the workspace root ledger from any folder (`--workspace <root>` wins). A plain read (`git -C <dir> log|show|diff|status|grep`, and the like, with every operand inside the workspace) is answered "run it, do not park" and never keeps a finished run open; a git read with `--ext-diff` or `--textconv` is not plain. The project's own test, check, lint, build and typecheck scripts (also as `npm --prefix <folder with package.json> <script>`) and `node|bash|sh|zsh <script file inside the project>` are answered "run it yourself" too, so the model never hands you a check it can run; a release, publish or bump script, `-c`, a shell with no script and a folder outside the project still park. Any other script the `package.json` declares runs the same way, unless its name looks like a release (publish, release, deploy, version, push, tag, bump) or it, its `pre`/`post` script or a script it calls through `npm run` (three levels deep) publishes, tags, pushes or bumps. A flat wait loop over reads (`until grep -q done logs/run.log; do sleep 30; done`) and plain `date` (`-u`, `-R`, `+<format>`) are plain reads, and a `;` may end readers before the first `cd` (`date; cd src && ls`). A step that carried a secret is stored with `[secret]` in its place, held with the reason "it carried a secret", and never runs. The inbox numbers runnable steps, up to 8 per tier, shows a folder only when it is not the workspace root, lists the answers one per line under "Answer with one of:", and counts held steps on one line with their reasons; held steps never count toward the `[B]` or `[X]` cap.
- **Answers.** `lit approve` runs the shown `[B]` steps without a shell; `lit approve x`, typed exactly and alone, also runs the `[X]` steps through `/bin/sh` in their own process group. Both run only the steps the last inbox showed, in the order they were parked (the inbox lists each tier newest first), re-check each one first and stop within 25 seconds. A step that fails holds back only the later steps parked under the same prompt (they stay parked); the others still run, and the reply names every failed step. If a step of that kind was parked after the list you answered, or the list was shown more than 30 minutes ago, nothing runs and the list is shown again; a step nobody parked again for 12 hours drops off the list; a step whose named file changed (or whose copy, move or redirect destination appeared) since it was parked is dropped unrun and named. With no run open, both answers and `lit deny` start nothing and say so in one line; `lit approve x` runs outside agy's own approval prompts. The reply to `lit approve x` opens with "ran N of M listed [X] steps". `npx @litfamily/litgravity inbox` prints the hooks' own list of what each answer would run, with no model in between, so you can check the inbox the model relayed. `lit deny` says how many steps it cleared and refuses the same command in the same folder for the rest of the run; `lit cancel` closes the open run it finds in this folder or one above, in any conversation, clears its parked steps unrun, removes the goal LitGravity armed for it (agy's own `/goal` you clear yourself with `/goal clear`) and says in one line what it closed or where it looked; `lit skip-row [N]`, `lit pause` and `lit resume` do what they say. `lit clear` empties the parked list, held steps too, says how many, and refuses nothing, so the same step may be parked again. Korean forms work too: `lit 승인`, `lit 거절`, `lit 비우기`, `lit 멈춤`, `lit 재개`. If the run's own state file is damaged, every answer runs nothing; type `lit cancel` to end that run, and the damaged file is kept beside it as `<conversation>.run.json.unreadable`.
- **Charter.** `Run charter: commit on <branch> in <repo>` lets the run commit on that branch, also in a repository outside the workspace (`git -C <repo> add|commit`, or `cd <repo> && …`); another branch, amend, push and tag stay parked, and a `-F` message file must lie in the repo or the run's scratch folder. An edit to that line between lit-plan's question and your `yes` or `yes goal` voids it.
- **Native goal.** A goal is armed by `yes goal`, or by `yes` to a plan with a `goal: native` line, and the condition ends itself: `…, or the latest reply starts with WAITING-ON-USER:, or after 30 turns`.
- **What agy does not allow (BLOCKED).** PreToolUse cannot abstain, so nothing stops the model from running a step it should have parked; parking is guidance. Stop's text reaches only the model, so the model has to repeat the inbox to you. No hook can type `/goal`.

**Suggestions without `lit`.** A prompt that does not start with `lit` may get a short note naming an installed extension that fits (figures, decks, Word documents, motion) plus "none"; a core skill such as debugging is never offered without `lit`, and when no rule fires or no fitting extension is installed, nothing is added at all. A slash command gets nothing.

## The skill plan, the goal files and the adhd cursor

- **Skill plan.** The activation note starts with the route's lead: lit-loop for a plain `lit <task>`, and the workflow routes (`lit plan`, `lit review`, `start-work`, `lit adhd`) keep their own. Every skill the words of the task match joins it as a companion (a schematic, a film, a deck, a web page, a figure, a diagram, an explainer, a crucible pass); only more than 8 companions or a note over 3,000 bytes is cut, and each cut is named with its reason. A deliverable that is refused (a negation before the deliverable word), quoted or only asked about is left out. Each planned skill is settled once: a `Skills: <id> use` line before the first file change says the model follows the key steps the note carried (seven skills carry them: debugging, refactor, review-work, litresearch, structural-search, lit-humanizer and lit-crucible), or the model reads the SKILL.md, or it writes `SKIP <id>: <reason>`. A Stop that finds none of these holds the turn once and names the skill. `use` settles all of those except review-work, whose lanes need the skill itself; review-work and a moved skill (it has no key steps here) still need a read or a SKIP line. For a moved skill only a read of the installed copy counts, not of the stub. The plan lasts for its own turn and carries into the next one only when that turn ended on a question. A start-work run is never held by this check. An extension that is missing from `.agents/skills/<id>` and `~/.gemini/config/skills/<id>` is shown with its install line. `lit +a +b <task>` replaces the guess with your names, in your order; a name that is no skill is dropped with a note.
- **Goal files.** `.litgravity/goal/consent.json` holds the asked condition for 2 hours; `owner.json` records a goal LitGravity armed on your `yes goal` (or `yes` to a `goal: native` plan), which also starts start-work on the plan (a refused start arms no goal); a plan whose check cannot be a goal is asked as `Approve plan and start work? (yes / no)`. A question is stamped with the conversation that asked it and only that conversation can answer it. `go` answers it exactly as `yes` (never as `yes goal`), also when the question was asked from a folder inside the workspace; a refused start keeps the question, and `go` with nothing waiting starts nothing and names the plan to type. Only the question of lit-plan or of a run route (lit-loop, litwork, lit-hijack) arms one, and the read-only skills never do. `lit cancel` and a met check remove `owner.json`; a new conversation drops one that is older than seven days or whose plan is gone, and says so once.
- **The adhd cursor.** `lit adhd` keeps one small file per folder under the LitGravity state root (`adhd/<hash>.cursor.json`): when the card was drawn, the finishes you saw and the action it showed. Only the default card moves it. A damaged cursor reads as a first look.
