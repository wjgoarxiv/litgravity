# LitGravity reference

<p align="right"><b>English</b> · <a href="./reference_ko-KR.md">한국어</a></p>

The [README](../README.md) covers install and daily use. This page keeps everything else, for when you need to look it up.

- [Install, in detail](#install-in-detail)
- [Let a coding agent install it](#let-a-coding-agent-install-it)
- [Every command and what it may write](#every-command-and-what-it-may-write)
- [Settings and small commands](#settings-and-small-commands)
- [Every way to type lit](#every-way-to-type-lit)
- [What you get](#what-you-get)
- [Skills and helpers, on their own](#skills-and-helpers-on-their-own)
- [The status line](#the-status-line)
- [How a lit turn runs](#how-a-lit-turn-runs)
- [A start-work run that finishes while you are away](#a-start-work-run-that-finishes-while-you-are-away)
- [Autopilot and parking](#autopilot-and-parking)
- [The skill plan, the goal files and the adhd cursor](#the-skill-plan-the-goal-files-and-the-adhd-cursor)
- [See where things stand](#see-where-things-stand)
- [Extensions](#extensions)
- [Install an extension by hand](#install-an-extension-by-hand)
- [What agy limits today, in detail](#what-agy-limits-today-in-detail)
- [About the pictures](#about-the-pictures)

## Install, in detail

You need Node.js 20 or newer and the Antigravity CLI, signed in once. Run from any folder, and the check ends with `LitGravity: ready` when nothing is broken:

```bash
npx @litfamily/litgravity@latest install
npx @litfamily/litgravity@latest doctor
```

To update later, run `npx @litfamily/litgravity@latest update`: it asks the npm registry each time, says which version it found, never reinstalls an older copy of itself, and ends with one line on whether the `litgravity` on your PATH and the installed plugin match; [Every command](#every-command-and-what-it-may-write) lists every lifecycle command. To let a coding agent do the install, paste [this prompt](#let-a-coding-agent-install-it).

The installer shows every destination first and validates the plugin with `agy plugin validate` before and after copying. agy loads a plugin's hooks, skills and agents without a trust step, so there is nothing to approve. By default the plugin goes to `~/.gemini/config/plugins/litgravity`, so LitGravity is available in every project.

In a terminal, the installer asks one more question before it shows the plan: at what context percent LitGravity writes a handoff note when the chat fills up. The card is a dial. `←` and `→` move 5 points (off, then 10 to 95), `↑` and `↓` move 1 point, a typed number sets it, `o` turns it off, and Enter keeps what the dial shows. It starts at the value you saved earlier, or at off. agy lets no plugin compact a conversation, so at that point the next turn end is held once to write the note, and you open a fresh conversation, which picks it up. The answer is saved in `config.json` for every project, and the plan and the receipt show it. `--auto-handoff <1-99|off>` on `install` or `update` answers the question without the card. `--yes`, `--dry-run`, a shell with no terminal and CI never ask and never change the saved value. A saved value stays when you uninstall, like the other saved choices.

Which percent is in force, first match wins: `LITGRAVITY_AUTO_HANDOFF=0` (off), then the `lit-handoff auto on <percent>` or `lit-handoff auto off` you typed in that folder (a typed off is a choice and beats the saved percent), then the percent saved at install, then off. The hooks, the status line and card colours, `doctor`, `lit-handoff auto status` and `config` all read it the same way, and `doctor` says where the value comes from. A `config.json` that is damaged, a symlink or over 16 KB is ignored, and `doctor` warns about it.

agy has no plugin marketplace. The installer is the only route. Do not also copy the plugin in by hand: a second copy loads its hooks twice, and `doctor` says so.

A global `npm install -g @litfamily/litgravity` writes nothing for agy: no settings, no plugin, no status line. Its install script only prints `npx @litfamily/litgravity@latest install`, and newer npm versions may hide that line, so run the install line yourself.

`litgravity path` prints the installed plugin folder. `litgravity run -- <agy args>` starts agy after that install; `--dry-run` prints the command and starts nothing.

### Install questions

In a terminal the installer asks these, one after the other. Enter takes the default.

| Question | What Enter does |
|---|---|
| **Automatic handoff note.** How full may a chat get before agy writes a note for the next one? | Keeps the number shown: off at first, or what you saved before. 40 is a good start. The note comes at that point only while the [status line](#the-status-line) is on, because agy gives the number to nothing else |
| **Install.** Copy LitGravity into agy's plugin folder? | **No.** The installer prints `Nothing installed.` and stops. Press `y` |
| **Global rule.** Add the short LitGravity rule file to agy's rules folder? Asked when the file is missing or has to change | **No.** The No is saved, so later installs do not ask. `npx @litfamily/litgravity@latest config agentFile on` turns it on |
| **Extensions.** Add the 17 LitFamily skills? | **No.** The No is remembered. [Extensions](#extensions) has the commands for later |
| **Tern.** Put the LIT card into the Tern app? Asked when Tern is found | **No.** The No is remembered. `npx @litfamily/litgravity@latest tern install` adds the card later |

The status line has no question. Add `--status-line` to the install line to turn it on. The [icon font](#every-part-of-it) comes without a question too, on macOS and Linux and only when no icon font is here.

### Install switches

| Switch | What it does |
|---|---|
| `--scope project` | Copies to `./.agents/plugins/litgravity` for one project |
| `--dry-run` | Previews and writes nothing |
| `--yes` | Installs from a shell without a terminal (agent, CI), which otherwise only previews |
| `--no-agent-file` | Skips the global rule file for one run |
| `--status-line` | Adds the opt-in status line to agy's user settings, after a backup |
| `--permission-mode safe\|balanced\|yolo` | Stores what LitGravity tells you about agy's permissions (`--yolo` is short for `yolo`). It writes no agy permission rule, and a re-install keeps the pick |
| `--agent` | Prints the install guide for coding agents and does nothing else |

Every user-scope install also leaves one owned rule file at `~/.gemini/config/rules/litgravity.md`, because agy reads that folder at every session start. The rule stays short on purpose (the lit activation word, where plans and handoffs live, and the release freeze), so the ground rules hold before any skill loads. An interactive install asks first and a No stores the rule off, while `--yes` adds it; the [lifecycle table](#every-command-and-what-it-may-write) turns it off later or adds a project block.

`doctor` lists the installed copy, the validation result, the six hook events and a smoke run of each hook script, the global rule file, every skill and agent, the extensions with their install line, any old engine cache or stray saved copy, and the host programs the skills call.

`install`, `doctor` and `help` open with the synthwave LIT mark, sized to the terminal width. Without 256 colours (`NO_COLOR`, `TERM=dumb`, a 16-colour terminal) the same scene is drawn without colour. In a pipe, a CI log, an agent's tool call or a terminal narrower than 24 columns it shrinks to the one plain line `LIT · antigravity`; there `install` and `doctor` add a line that points a coding agent at its guide.

In a terminal window of at least 40 columns and 12 rows, `install` and `uninstall` draw their plan, questions, steps and result as cards under the LIT mark. A question names its step (`LIT 1/2`), says in one sentence what Yes does and what No leaves alone, and marks No as the default: press `y` or `n`, or move with the arrow keys or Tab and press Enter. Esc answers nothing, and Ctrl+C stops. Each answer folds to one row, the install steps tick off in one card, and the last card lists what was installed, how it is set and what to do next. Buttons and pills are round where the [status line](#the-status-line) is. `NO_COLOR` keeps the cards without colour, and a locale without UTF-8 draws them in ASCII. With `--yes`, `--dry-run`, `TERM=dumb`, `LITGRAVITY_AGENT_FILE` set, a pipe or CI, the same text prints as plain lines.

The installer writes in a few places outside your project, and the map shows them. If the destination is a symlink, someone else's folder, or a copy you edited, it stops with `No files written.`; otherwise it copies the plugin, then writes the rule file and a small receipt. Everything else LitGravity leaves on disk is written later by your conversations, and the installer never changes your extension copies (it only reads the skill folders to tell you, once, when `extensions check` has something to show).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/litgravity/diagrams/install-map.en.dark.png">
    <img src="./assets/litgravity/diagrams/install-map.en.light.png" width="900" alt="Flowchart of litgravity install. Plan printed, then a destination check: a symlinked, foreign or edited destination stops the install with No files written and, for an edited copy, a command that moves it to saved/. A new or LitGravity-owned destination goes on to agy plugin validate, then copy and validate again into the plugin folder ~/.gemini/config/plugins/litgravity, or ./.agents/plugins/litgravity at project scope. The last step writes the global rule file ~/.gemini/config/rules/litgravity.md, records receipt.json, backups/ and saved/ under ~/.local/share/litgravity/, and changes ~/.gemini/antigravity-cli/settings.json only with --status-line. Below, two bands: written later by conversations (~/.local/state/litgravity/, plans/, .litgravity/ with ledger, handoff and goals) and left alone by the installer (~/.gemini/config/skills/<id> extension copies and agy credential files).">
  </picture>
</p>

<p align="center"><img src="./assets/litgravity/install-doctor.webp" width="960" alt="The last lines of the doctor command: PASS for the handoff, wikify, checker inventory and browser checks, two INFO lines about the status line, the ROUND_ENDS line, and LitGravity: ready." /></p>

### What the installer looks like

`npx @litfamily/litgravity@latest install` opens with the LIT mark, shows every place it will write, then asks one question at a time with No as the default. `doctor` prints one line per check. At the end, `install` offers the extension pack with one more y/N. These two pictures were captured against this repository's test double of agy, so the agy version and the validation result in them come from that double.

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/install-plan.webp" width="860" alt="The LIT synthwave mark, the install plan listing host, scope, plugin folder, agent file, receipt, validation and approvals, and the first question with Yes and No (default)." /><br /><b>install</b> · the plan, then one question</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/install-done.webp" width="860" alt="The last install card: what was installed and checked, the settings including permissions, and what to run next. Under it the LIT EXT card asks whether to add the 17 LitFamily extensions, with No as the default." /><br /><b>install</b> · what was written, then the extension question</td></tr>
</table>

### App and remote control

LitGravity has one plugin for agy and no separate app edition. agy remote-control (web or mobile) and the Antigravity editor are untested with it, so nothing here claims they load LitGravity. Change options from a terminal with `npx @litfamily/litgravity config`; `config look still` holds the status card still and `config look off` shows one row, and neither writes an agy theme. Not probed yet: whether a conversation opened from the web, a phone or the editor loads the plugin's hooks.

## Let a coding agent install it

Paste this into a coding agent opened in any folder:

```text
Install LitGravity, the LitFamily plugin for Google's Antigravity CLI.
Use only the official npm package @litfamily/litgravity; add no other source, except the pack from github.com/wjgoarxiv/wjgoarxiv-skills after my explicit yes to its question, and do not approve hooks, trust or sign-in for me.
1. Check that Node.js 20+ and agy are on PATH (`agy --version`).
2. Preview: npx --yes @litfamily/litgravity@latest install --dry-run --status-line
   Show me what it would change. A preview that ends with FAIL has changed nothing.
3. Ask me these, with the defaults:
   - Keep every default? (yes: the install line of step 5 as it stands)
   - Where should it work? Default: every project. For one project, run every command in that folder with --scope project and leave out --status-line.
   - Add the short rule file to agy's rules folder? Default: yes. For no: add --no-agent-file to every install and update command below. For good, I can choose it later with: npx --yes @litfamily/litgravity@latest config agentFile off
   - Show the status line under agy's prompt? It is the part I see, round ends show there, and it is on only with --status-line. Default: yes. If agy already shows another status line, I choose between leaving out --status-line and adding --replace-status-line (the old one is saved and uninstall puts it back).
   - At how much context should LitGravity write a handoff note when the chat fills up? Default: off; 40 is a good start. agy lets no plugin compact a chat, so I open a fresh conversation after the note. For a number: add --auto-handoff <percent> to every install and update command below. It is saved for every project, and I can change it later with: npx --yes @litfamily/litgravity@latest config autoHandoffDefault <1-99|off>
   - Add the 17 LitFamily extensions (skills that make decks, documents, workbooks, figures, web interfaces, covers and films, and 3D scenes) from github.com/wjgoarxiv/wjgoarxiv-skills? Default: no. No answer or "keep every default" means no: install nothing and say nothing more about it. My yes to step 4 or to the install's own --yes is not a yes to this. Rendering 3D scenes needs Blender, which it does not install. Only on an explicit yes, and only once step 5 has finished, run: npx --yes @litfamily/litgravity@latest extensions install --all --yes
   - Only if I have the Tern app: add the LIT card and the status line, which stand inside each agy chat in Tern and show its state, stages, plan, helpers, model and last request? Default: no. The install's own --yes is not a yes to this. Only on an explicit yes, and only once step 5 has finished, run: npx --yes @litfamily/litgravity@latest tern install --yes
4. Wait for my yes.
5. Install: npx --yes @litfamily/litgravity@latest install --yes --status-line
   The install also adds one icon font, SymbolsNerdFontMono-Regular.ttf with its licence file (Nerd Fonts v3.5.1, symbols only), to ~/Library/Fonts on macOS or ~/.local/share/fonts on Linux ($XDG_DATA_HOME/fonts when that is set), with no question and only when no icon font is here. It comes from the official Nerd Fonts release with its SHA-256 checked. Nothing on Windows. If the download fails, the install prints one line about it and still succeeds.
   To update on another day: npx --yes @litfamily/litgravity@latest update --yes
6. Check: npx --yes @litfamily/litgravity@latest doctor
   Its last line must start with "LitGravity: ready", and the install must have printed a line that starts with ROUND_ENDS:. If a step fails, show me the lines and stop.
7. Show me this and ask if both ends are round:  LIT 
   If I see boxes there, the terminal is not using the font: I set its own font to a full Nerd Font, or add the symbols font as its fallback font (iTerm2 Non-ASCII Font, VS Code terminal.integrated.fontFamily, kitty symbol_map; Terminal.app has no fallback setting).
   Over SSH or on a phone the status line keeps plain cells, with no ends.
8. Tell me what was written (the "Written:" list), anything the installer refused, and what only I can do: quit agy and start it again if it is open, and sign in to agy once. Nothing in agy waits for an approval.
```

## Every command and what it may write

Every lifecycle command previews with `--dry-run`, and hooks fail open: if one breaks, your conversation continues. Files that conversations created in your projects (`plans/`, `.litgravity/`) stay where they are.

| Task | Command |
|---|---|
| Install | `npx @litfamily/litgravity@latest install` |
| Update | `npx @litfamily/litgravity@latest update` (asks the registry, validates, replaces in place, keeps your settings) |
| Every setting | `npx @litfamily/litgravity config` (lists each value and its choices, writes nothing; `config <key> <value>` changes one) |
| Handoff percent for every project | `npx @litfamily/litgravity config autoHandoffDefault 40` (or `off`; a folder's own `lit-handoff auto` setting wins) |
| Global rule off or back on | `npx @litfamily/litgravity config agentFile off` (or `on`) |
| How start-work runs: nobody asked, or park and ask | `npx @litfamily/litgravity config autonomy zero-touch` (or `ask`; no value shows it) |
| Project block | `npx @litfamily/litgravity agent-file project --dir <path>` (writes only the marked block into the repo's `AGENTS.md`) |
| Check | `npx @litfamily/litgravity@latest doctor` |
| Extensions | `npx @litfamily/litgravity extensions list` (then `install`, `update`, `remove`, `check`, `prune-backups`) |
| LIT card in Tern | `npx @litfamily/litgravity tern install` (then `status`, `remove`; see [The LIT card in Tern](#the-lit-card-in-tern)) |
| Remove | `npx @litfamily/litgravity uninstall --yes` |

The installer writes only its own plugin folder, its data directory, its rule file and, when you ask, the status line key and the icon font files the install adds, and it never reads agy's credential files.

A few more commands only read, or write nothing outside LitGravity's own folders. [Settings and small commands](#settings-and-small-commands) has each one in full:

- `why "<prompt>"` shows the route a prompt would take. `inbox` shows what a start-work run here has parked, from the hooks' own files. `evidence` shows the open goal's criteria, the helper lanes and the gates. `sessions` lists the lit conversations of this folder that are alive or waiting.
- `prune` (or the prompt `lit prune`) reports which of your memory and rule files agy loads here are heavy or only restate the repo, and changes none of them.
- `workflow-check` tells whether this agy can run workflows and `/goal`. `public-read <https-url>` reads one public page and stops at a login wall or a challenge page instead of returning it as content.
- `path` prints the installed plugin folder, and `run -- <agy args>` starts agy once LitGravity is installed. `invite @<github-id>` records, on this machine only, who invited you.

<details>
<summary>What each part may write, and what it leaves</summary>

- The installer writes only its own plugin folder, its data directory (`$XDG_DATA_HOME/litgravity`), the owned rule file in agy's global rules folder, and, when you ask, the status line key in agy's user settings, after a backup, and the two icon font files the install adds to your font folder. It never reads agy's credential files. A rule file it did not write stops the install before the first write instead of being merged into.
- A symlinked, foreign or edited destination stops the install before the first write. To keep an edited copy, the installer gives a command that moves it to `~/.local/share/litgravity/saved/<scope>-<date>`. That folder is outside agy's plugins folder on purpose: agy loads every folder it finds there, so a copy saved beside the plugin would run as a second LitGravity. `doctor` warns about any such leftover. `--dry-run` never mutates.
- `extensions` writes only into agy's skill folder for the scope (`~/.gemini/config/skills/<id>` or `.agents/skills/<id>`), `~/.gemini/extension-backups/` and its own source clone in `~/.cache/litgravity/extensions-src`. Without a terminal and without `--yes` it only prints its plan; in a terminal it asks y/N after the plan. It never moves a same-name skill you keep elsewhere, never removes a folder without its receipt, and deletes only inside `~/.gemini/extension-backups/`, only with `prune-backups --yes`.
- Releases up to 0.1.8 cached engines under `~/.local/share/litgravity/runtime/` (`$XDG_DATA_HOME/litgravity/runtime/`), and the cache can take 150 MB or more. Nothing reads or writes there now, the extensions included, and `uninstall` leaves it, so delete that folder to free the space; `doctor` names it while it is there.
- `lit team` keeps its packet under `.litgravity/team/<id>/` and takes a short lock folder, `.lock`, for each change. A lock that a crashed process left behind is taken back on its own: once it is 30 seconds old with no owner record or with its owner's process gone, or once it is older than 10 minutes even if that pid now belongs to another program. If a team command still stops with `team state lock timed out`, the message names the lock folder and its holder (pid and age, or no owner record). Close the conversations that use that team, then delete the folder it names.
- Set `LITGRAVITY_HOOK_TRACE=<file>` before starting agy to log one line per hook call. It is off otherwise.

</details>

## Settings and small commands

`npx @litfamily/litgravity config` lists every setting with its value and choices, and writes nothing.
`config <key>` shows one; `config <key> <value>` changes it and prints `KEY: value`. A value outside the choices exits
64 and changes nothing. The values live in `config.json` in LitGravity's data folder (`autoHandoff` is per folder, and `autoHandoffDefault` holds the percent the install saves for every project).

| Key | Choices (default first) | What it does |
|---|---|---|
| `agentFile` | on, off | LitGravity's rule in agy's global rules folder; off removes it at once |
| `autonomy` | zero-touch, ask | how start-work runs: nobody asked, or steps park for `lit approve` |
| `mark` | on, meta, off | files LitGravity or an extension engine makes: visible mark and metadata, metadata only, or neither (the terminal banner is not this) |
| `look` | on, still, off | the status card moving, held still, or the one-row status line |
| `motion` | full, subtle, off | card sunset motion: full, subtle (slower), or off (still) |
| `accent` | flame, cyan, violet, green, gold | accent colour on the status line and card |
| `appearance` | auto, dark, light | terminal ground for the card: auto (from COLORFGBG), dark, or light (one row) |
| `spinner` | on, off | while agy works: a fire word such as `KINDLING` where the card would say only ACTIVE or WORKING, and in Tern where it would say `thinking`; off keeps those plain words |
| `club` | on, off | the club look after `invite` |
| `style` | default, eli5, eli5-ko, concise | output style injected at session start (English ELI5, Korean ELI5, concise, or none) |
| `autoUpdate` | on, off | at session start, record a newer registry version; update with the install command; off skips it |
| `notice` | host-no | agy shows no notification from a plugin; the card says YOUR TURN instead |
| `attribution` | host-no (unprobed) | whether agy adds a co-author line is not known yet; lit-commit writes none |
| `receiptGate` | shadow, off, enforce | after a code edit with no passing check: log it, or hold the turn end (at most twice) |
| `verifyNudge` | off, on | hold one turn end after a code edit with no check since |
| `autoHandoff` | off, 1-99 | this folder: the first turn end at or above that context percent stops once to write the handoff; it wins over `autoHandoffDefault` |
| `autoHandoffDefault` | off, 1-99 | every project: the same percent, as the install asks it |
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

- `lit check-back` reports from saved state (the plan, rows done, the next row, parked steps, an open goal). The model is told not to write, run a shell or start a workflow in that turn, and a child agent is refused before it starts. The next prompt clears it. agy gives a plugin no timer, so you type it when you come back.
- `lit workflow <task>` and `lit ultracode <task>` run the base loop and ask the model to propose a `run_workflow` fan-out and wait for `yes`. Waiting is an instruction to the model: no hook sees a `run_workflow` call before it runs. A sentence such as "the CI workflow is broken, lit" is an ordinary fix.
- `lit lane-finalize <name>` closes the oldest active lane of that name in this conversation when its result was lost. The note that says a lane has been quiet for 30 minutes names it.
- `lit-handoff auto on <percent>`, `lit-handoff auto off` and `lit-handoff auto status` (or `config autoHandoff <1-99|off>`): the first turn end at or above that context percent stops once so the model writes the handoff. agy lets no plugin compact a conversation, so the handoff is what you carry into a new one. The card warns from 5 points under the threshold. Without a typed setting in the folder, the percent saved at install applies.
- `lit start order-page` starts the open plan of that name, without the folder, the `.md` or the date in front.
- `lit start` with no plan named starts the only open plan. With several it lists them, newest first, and starts nothing.
- `lit ui <task>` reads a mode from the words (build, polish, audit, harden). An audit turn is told to change no file and to ask you before any fix; no hook stops a write first.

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
- While a conversation has written a file of an approved run in the last 2 hours, another conversation cannot cancel that run or start one of its own: both are refused with one sentence. Its file writes and shell commands are not stopped, because agy gives LitGravity no safe way to check them first, so keep to one writing conversation per run. After 2 hours of silence a start of the same plan takes the run over. agy has no session-end event, so "ended" is read from the silence.

Every guard refusal opens with "Not a crash: LitGravity stopped this call on purpose", so agy's own error label is not mistaken for a failure. `plugin/references/reader-contract.md` says how child reports are filtered before they reach you (the advisory form, because agy has no child-result hook).

## Every way to type lit

**The easy way.** Write your request as usual and put `lit` in front of it, or at the end (`fix the date parsing bug in src/dates.js lit`). Both read the same:

```text
lit fix the date parsing bug in src/dates.js
```

agy sets the goal, writes a failing test, fixes the bug, checks the result and tells you what it checked.
When the project has a test command and your request changes something, the first reply carries one goal question built from your words; `yes` gives you the `/goal` line to paste. A request that only reads (an explanation, a review, research, a plan) gets no goal question.
Most tasks need nothing more.

Nothing in LitGravity starts without the `lit` word, so a prompt without it is an ordinary agy prompt. When you approve a plan and start it, the run goes to its end without asking you anything, after saving a restore point of your files. If you would rather be asked, `npx @litfamily/litgravity config autonomy ask` switches it ([how a run works](#a-start-work-run-that-finishes-while-you-are-away)).

**The full workflow.** For a bigger job, go one step at a time. Each step leaves a file the next step reads,
and you can skip any step you do not need.

| Step | Type | What happens |
| --- | --- | --- |
| 1. Explore | `lit brainstorm <question>` | Many options, scored, cut to a short list |
| 2. Clarify | `lit interview <idea>` | agy asks questions until the goal is clear, and saves a spec |
| 3. Plan | `lit crucible <approach>` or `lit plan <task>` | Crucible attacks the approach first and hands what survives to the plan; `lit plan` writes `plans/<slug>.md` and asks for your approval |
| 4. Build | `yes` to the plan's question, `lit start plans/<slug>.md`, or `lit loop <task>` | agy builds it step by step, with tests and checks |
| 5. Review | `lit review` | A review in five lanes, findings first |
| 6. Hand off | `lit handoff` | What was done, what was checked and the next step, saved to `.litgravity/handoff/latest.md` |

```text
you type    lit plan a tiny todo app
it does     reads the plan skill, explores the repo, writes plans/todo-app.md with ordered tasks and checks
it ends     Approve plan and start work? (yes / yes goal / no)
```

| You type | What happens |
|---|---|
| `lit` | Runs the default loop, or picks up a plan you started with `lit start` |
| `lit` while its route is already active | A short "continues" note |
| `lit plan`, `lit review`, `lit research`, `lit debug`, `lit handoff`, `lit now`, `lit brainstorm`, `lit team`, `lit humanize` | Picks that route |
| `lit now`, `lit 지금`, `lit 현황` | Says where this conversation stands and what you do now; in a new one, shows the card of your recent conversations ([more](#see-where-things-stand)) |
| `lit +x +y <task>` | Runs the skills you name, the first one leading |
| `lit <other route>` | Switches |
| Any skill id as that word (`lit debugging`, `lit structural-search`) | Runs that skill; `/litgravity:<skill-id>` does the same as a slash command |
| `lit new` | Starts over |
| `lit check-back` | Reports from saved state (plan rows, the next row, parked steps, the open goal) and does nothing else that turn |
| `lit workflow <task>`, `lit ultracode <task>` | Runs the base loop and proposes a `run_workflow` fan-out; it starts only after your later `yes` |
| `lit prune`, `lit invite @<id>` | Run the same-named commands from the prompt: a read-only report on your memory and rule files, and the invite record |
| `lit lane-finalize <name>` | Closes one helper lane of this conversation whose result was lost, when a run waits on it |
| `<task> lit`, `<task> lit-loop`, `<task> litwork`, `<task> lit-hijack` | Works like the same word in front: the words before it are the task, and the goal question uses them. A question such as `what does lit-loop do?` stays an ordinary prompt |

`npx @litfamily/litgravity list` prints every skill with the words that reach it.

## What you get

A lit turn runs the same routine through these parts. A bigger change gets a written plan first, the work is built row by row with tests under a goal record that outlives one conversation, and a second look reviews it before anything merges. Research shows its sources, documents and prose read clean, and the turn ends with a handoff the next conversation reads.

| Part | Contents | Role |
|---|---|---|
| 43 skills | 33 dense agy skills with their references and scripts, plus 10 stubs for moved skills | Plan, build, check, research, write, hand off |
| 11 agents | Child agents agy starts under their type names | Plan, execute, verify, review, Korean prose |
| 6 hooks | Run at session start, each turn, each tool call, and the stop gate | Route `lit`, hold unfinished turns, ledger every tool |

agy loads only the first 24,000 bytes of a `SKILL.md`, so each of the 33 dense skills, read on demand, keeps its references, scripts and templates in its own folder, with the long material in `references/` and the skill naming the file to open. The skill groups are loop and goals, ideas and planning, building, review and cleanup, research and knowledge, teams, prose, continuity and guidance, and tools, plus the ten stubs of the moved families (see [Extensions](#extensions)).

- **Looking around.** In agy, `/skills` lists the LitGravity skills and `/hooks` lists the plugin's hooks.
- **Host programs.** The skills call programs already on your machine: Python 3, Chrome or Chromium for browser work, ast-grep, ripgrep and the language checkers that `lsp` drives. `doctor` names what is missing and the command that installs it; LitGravity never installs software globally.
- **Agents.** agy starts them with `invoke_subagent` under their type name: lit-planner, lit-executor, lit-verifier, qa-runner, quality-reviewer, librarian-researcher, and five Korean prose agents (korean-style-analyzer, korean-prose-editor, meaning-preservation-auditor, native-flow-reviewer, polish-orchestrator). Reviewers and the Korean agents get read and search tools only.
- **Models.** `npx @litfamily/litgravity models` lists the models and effort tiers your agy offers, read from agy itself, so a model Google adds later shows up with no LitGravity update.

<details>
<summary>The six hook events</summary>

- SessionStart adds the LitGravity route list, the newest handoff note (cut to 6,000 characters), the output style you chose, the newest plan that still has an open row and an update notice, once per new conversation. An update notice or the `lit now` nudge is not repeated in a project that already saw it (`.litgravity/shown/notices.jsonl`).
- Stop saves `.litgravity/handoff/auto.md` at every turn end of a conversation a lit route has touched: the last request, the plan row that is next, the open goal criterion and the tail of the last reply. This stands in for the compaction event agy lacks: a fresh conversation opens with the note, and this one stays as long as it was, because a plugin has no way to compact it. On the first turn after the first save, LitGravity asks the model to tell you one line, once per conversation: `Handoff saved (.litgravity/handoff/auto.md). agy lets no plugin compact a conversation, so this one's context is unchanged; start a new conversation in this folder when it gets long and it opens with that note.` While a start-work run or a goal is open, the line goes on: `LitGravity keeps the open run going in this conversation; agy lets no plugin type a prompt, so a new conversation picks it up only after you ask.` The line is the model's to say, so it is advisory. Every start-work or goal hold that sends the run on also ends with `If earlier steps are out of view, read .litgravity/handoff/auto.md first.`, because no hook can tell when agy cut the context. `litgravity doctor` prints the same limits in its `auto handoff` row. `LITGRAVITY_AUTO_HANDOFF=0` turns the save, the full-note carry and that line off; SessionStart then points at `latest.md` as before.
- PreInvocation is the `lit` router. agy has no prompt hook, so on the first model call of a turn the router reads the newest prompt from the transcript, applies the re-entry rule and injects one step that names the skill file to read.
- PostInvocation and Stop run the checks that agy cannot run in advance (see [the limits](#what-agy-limits-today-in-detail)). Stop also holds an unfinished turn, as [Held turns](#held-turns-and-the-ledger) describes.
- PreToolUse is registered only for the calls that start or define a child agent. It refuses children that could write while lit-plan is active, and every child in a `lit check-back` turn. File writes, shell commands and `run_workflow` never reach it, so the other limits on those are instructions to the model plus the later checks.
- PostToolUse writes one ledger line per tool call while a route is active, in `.litgravity/ledger/<conversation>.jsonl`, with key shapes redacted. A silent ledger means the hooks are not loaded.

</details>

## Skills and helpers, on their own

Start a prompt with `lit`, and LitGravity picks the skills that fit and hands agy the key steps of the main ones in the same note, so the model has them without opening a file. Seven skills carry such a core: debugging, refactor, review-work, litresearch, structural-search, lit-humanizer and lit-crucible. Before its first file change, agy names what it uses in one line, such as `Skills: debugging use`, and then follows those steps. A skill without a core is read in full when its part of the work starts, or skipped with a one-line reason.

When the task is big or risky, agy also starts child agents. LitGravity decides this from the words of a `lit` work prompt (`lit-loop`, debugging, refactor, structural search), on a ladder of five rungs, and adds one `Route:` line to the note. No hook starts a child, so the line is guidance the model follows:

- **single.** A question, a small fix or coupled edits stay one pass, and so does anything the rungs below do not match.
- **explore.** Reading across the whole repository starts with a read-only `librarian-researcher`.
- **parallel.** Work across several named packages gets one child per package, on its own branch when it writes files.
- **fan-out.** For dozens of similar items, agy first asks you once, with the number of agents and the cost.
- **review.** A risky change (migrations, login or token code, releases, deploys) gets a fresh `quality-reviewer` before agy calls it done.

`npx @litfamily/litgravity why "<prompt>"` shows the route a prompt would take and the rule that chose it, and writes nothing. A prompt without `lit` gets none of this.

## The status line

The status line under the prompt shows where the work stands: the model and its effort tier, the context and quota gauges (the context gauge moves at every percent), the active route with its clock, and the map of that route with the current stage lit. On a dark terminal with 256 colours or truecolor (a terminal that announces only 256 colours gets the card now; macOS Terminal.app needs `LITGRAVITY_HUD_COLOR=256` or a dark `COLORFGBG`), at least 60 columns wide and 20 rows high, it is a framed card with rounded pills and gauges, the next step, the last tool, lanes and skills, and a half-sunk sun on a glittering sea. The pictures below are drawn from the real renderer's output: before a `lit` prompt, while the loop works, and when the turn waits on you.

<p align="center"><img src="./assets/litgravity/status-states.webp" width="960" alt="The status line as a framed card in three states, each with a half-sunk striped sun on a sea at the right. Before lit it says READY and that no lit route has run yet, with the model, the context gauge at 42 percent, the quota and the branch on the bottom edge. While lit-loop works it adds the PIN through RECORD map with GREEN lit as a rounded pill, the last tool and its age, criterion 1 of 2 with a gauge and the next step, and the skill chips. When the turn waits, the border, pills and sun turn amber and the card says YOUR TURN." /></p>

The sun is drawn only in cells no text uses and gets smaller when words need its place. The scene moves with the clock while agy redraws the line and rests when it does not; agy sets the redraw rate, and the sun itself never moves. `NO_COLOR`, 16 colours, the ASCII form, a narrow or short window and a terminal that reports a light background keep the single row, and `litgravity doctor` says which of these applies to your terminal. `--status-line` at install turns it on. Its parts, colours, round and square forms, plain-text form and the looks for `lit adhd`, YOUR TURN, review lanes and DONE are described [below](#every-part-of-it).

The card shows what is true right now and leaves out a part with nothing behind it. When agy sends the numbers, the quota edge shows the 5-hour and weekly limits side by side, with a rough `out ~2h` warning only when the current pace would run out before the reset. The bottom edge adds the last turn's weight and cache rate (`turn +1.7k · cache 91%`). A helper that has been silent for 10 minutes turns amber with `quiet for 12m`. A chip says `restart to <version>` when a newer LitGravity is installed than the one agy loaded, and `handoff@65%` shows the automatic-handoff threshold when you set one. While steps wait, the card reads `2 parked`, `paused · approval needed` or `paused · waiting on you`. The `look`, `motion`, `accent`, `appearance` and `glyphs` settings change how it is drawn, and `litgravity config` lists them all.

### Watch a run

The status card is an opt-in status line (`install --status-line`). It names the route, draws the loop's stages from PIN to RECORD, counts the goal's criteria and names the next one, shows the tool in use, and keeps context and quota on its bottom edge. The sunset in the free cells follows the clock, so it moves each time agy redraws and rests when it does not.

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/card-work.webp" width="860" alt="The status card in three redraws a few seconds apart, stacked: lit-loop at GREEN with PIN and RED ticked, criterion 1/2 and the next criterion named, run_command in use, skills lit-loop and review-work, context 42%, quota 28%, branch main; the glints on the sea and the stars differ between redraws and the sun stays." /><br /><b>Status card</b> · one state, three moments of the clock</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/card-lanes.webp" width="860" alt="The status card with three helper lanes, lit-executor, qa-runner and lit-verifier, each running, two of them with a step count, under lit-loop at GREEN." /><br /><b>Status card</b> · three helper lanes</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/card-states.webp" width="860" alt="Two status cards stacked. The top one is amber with YOUR TURN in the corner, a question waiting and criterion 1/2. The bottom one has PIN, RED, GREEN, VERIFY, REVIEW and RECORD all ticked and DONE in the corner." /><br /><b>YOUR TURN and DONE</b> · it asked you something, then every stage ticked</td></tr>
</table>

### Every part of it

The status line is one row under the prompt (a card on a 256-colour or truecolor terminal, see below), drawn in the LitFamily status-line style: the `[🔥LIT v…]` mark (on truecolor the ` 🔥LIT v… ` pill), then every segment in LitGravity's flame orange. It reads `model [effort] │ ctx █▎░ 42%/1049k │ quota ▌░ 28% ↻ 2h5m`, then the active lit route by name with its clock (pink `IGNITED` before it for the first 90 seconds; the mark at the start is the one LIT badge and keeps its version while a route runs), then where the route stands on its map (PIN, RED, GREEN, VERIFY, REVIEW, RECORD for the open criterion of litwork and lit-loop, read from its evidence files; interview, plan, work, review, done for planning and start-work, with the plan's rows), the lanes of a lit-team, and whatever agy also reports: cost, background tasks, the branch and the title. The context and quota gauges turn yellow at 70% and red at 90%. With `lit-handoff auto on <N>`, the context gauge follows your handoff point: yellow from N-10, red from N. On a narrow terminal the extras go first and the route and the context gauge stay. `NO_COLOR` turns colour off and `LITGRAVITY_HUD_ASCII=1` keeps every glyph ASCII. If agy already shows another status line, the installer refuses to touch it; `install --status-line --replace-status-line` swaps it after saving the old value, and `uninstall` puts that value back.

On a dark terminal with 256 colours or truecolor it is a framed card with the same facts in more room (256 colours draw the very same card in the nearest colours; a terminal that announces only 256 colours, such as default tmux, now gets the card where it used to get one row. macOS Terminal.app announces 256 colours and no background and its default profile is light, so it keeps the one row unless `COLORFGBG` says the background is dark or `LITGRAVITY_HUD_COLOR=256` asks for the card). The title edge holds the mark, the route with its clock and one state word (READY, the current stage, YOUR TURN, DONE, REVIEW, REWIND, ERROR). While agy works and there is no stage to name, a fire word such as `KINDLING` stands there. It changes about every ten seconds when agy redraws the line, and a card held still keeps one word. Where it would take room from the title, and with `config spinner off`, the word is ACTIVE or WORKING. Inside come the stage map in whole words with the last tool and its age at the right, the goal's or plan's gauge with `next ▸`, threads and lanes in shared columns, and the skills of the route. When open rows of the plan are marked `BLOCKED` or `IMPOSSIBLE`, their number stands beside the plan's count, as in `3/22 · 18 blocked`, on this card and on the card and in the list in Tern; it is the first thing a narrow one leaves out. The bottom edge keeps the model, the context and quota gauges with the reset time, the branch and cost; the version rides in the mark on the top edge where the card is wide enough, and the one-row form keeps it in its mark. When the plugin's manifest cannot be read, both leave the version out. The border runs pink through violet to LitGravity's orange, turns amber while the turn waits on you and red on an error. Every part is read from a file or from agy's payload; a part with no fact behind it is left out. A half-sunk sun on a glittering sea stands in the cells no text uses, three rows tall where there is room and one or two where there is not. To give it room, the words after `next ▸` may be cut to their start on the working and waiting cards. YOUR TURN paints the scene amber and `lit adhd` turns it with the rainbow.

The card needs 60 columns and, when the terminal tells its height, 20 rows; from 24 rows it has one more row, so the whole sun shows. Lanes make it taller. A short window hides the skills before the lanes and never a lane that failed or is blocked. Anywhere else there is one row, the compact form: a narrow or short window (in the sunset colours), `NO_COLOR`, 16 colours (`LITGRAVITY_HUD_COLOR=16` asks for them; `=256` asks for the card in 256 colours), `LITGRAVITY_HUD_ASCII=1` and a terminal whose `COLORFGBG` names a light background. The reason for a row is in `litgravity doctor`, which has a `status line form` row (the card or the one row in this terminal, with the reason, for example `card needs 60x20, terminal is 50x15`), a `status line` row (not set: agy never runs the script until `install --scope user --status-line` writes the setting) and a `status line draws` row (a sample payload draws, and any drawing failure the script recorded, after which agy showed the brand alone because the script prints it and exits 0 so agy does not switch the status line off). The scene follows the clock in 200 ms steps: glints run along the sea, a star twinkles now and then and the sun's slits sink and rise, while the sun itself stays where it stands. It moves while agy redraws the line and rests when agy does not, since agy sets how often it redraws. Each redraw paints the frame of its step, and the pace is the same whatever the rate.

Pills and gauges end round or plain, the same everywhere: the status line, its card and the installer, and there is nothing to choose. Windows Terminal, VS Code, WezTerm, Ghostty and kitty get round ends, an SSH session gets none, and elsewhere an installed Nerd Font decides, told by font file names and looked up once a day. With no font, nothing draws a cap, and a gauge is bare cells (`ctx █▎░ 42%`) without brackets. A choice an older `install --glyphs` saved is read as `auto`, and `--glyphs auto` is accepted and does nothing.

`install` and `update` add one icon font on macOS and Linux when no icon font is here, with no question: the symbols-only Nerd Font v3.5.1 (`SymbolsNerdFontMono-Regular.ttf` and its licence) into `~/Library/Fonts`, or `${XDG_DATA_HOME:-~/.local/share}/fonts` on Linux. The archive and both files are checked by SHA-256, nothing is overwritten, and an install goes on without the font (one line says why, exit 0) when anything fails. Windows keeps what it had, because Windows Terminal and VS Code draw the ends themselves. The automatic update never downloads; instead, a session start on a machine with no icon font starts the same install in a detached child, at most once a day with 60 seconds to finish, and never waits for it (its throttle file is `font-install.json` in the state folder). `LITGRAVITY_ICON_FONT_SOURCE=<zip>` reads a local copy of that archive. `uninstall` removes the files it added while they are unchanged. The last line of an install and the line above doctor's verdict say where things stand: `ROUND_ENDS: ready` (this terminal draws the ends itself), `check` (an icon font is here, and only your eyes can tell whether the terminal uses it) or `square`, with the reason and one fix.

Troubleshooting boxes: when you see boxes at the ends of a pill, set the terminal's own font to a full Nerd Font, or add the symbols font as its fallback font (iTerm2 Non-ASCII Font, VS Code `terminal.integrated.fontFamily`, kitty `symbol_map`); Terminal.app has no fallback setting, so it needs a full Nerd Font. To switch the ends off meanwhile, set `LITGRAVITY_HUD_GLYPHS=square`: it is the one escape and draws the plain form everywhere.

Where colour is off, the same row renders in plain text:

```text
[LIT] | GF3.8 | ctx #-- 42%/1049k | [LIT] . lit-loop 2:20 | [PIN] = RED . - GREEN . - VERIFY . - REVIEW . - RECORD .
```

Some moments change the look of the row. While the `lit now` card is on (the model ran its collector or read its skill, and no work route is running), every cell turns its own colour of a slow rainbow. When the turn ends on a question, a typed approval, a BLOCKED report or a goal that needs a decision, the row turns amber and reads `⚠ YOUR TURN · <why>` until you type. During `lit review work` the five lanes (goal, qa, quality, security, context) appear as each reports, in its own colour with its verdict mark and a count such as `2/5`. A plan or goal finished during the route shows `✦ DONE ✦` for twenty seconds. Other conversations in the same workspace appear as one count, `+2 running · 1 idle` (shortened to `+3 others` when the row is tight), read from the small liveness record each conversation's hooks keep; a start-work that just finished counts as done for a minute. agy repaints the line when it chooses, so no look waits on a repaint to make sense: the labels hold between repaints, only the scene moves while they come, and `NO_COLOR` keeps the labels in plain text.

### The LIT card in Tern

The Tern app shows its own chat when you run `agy` in it, so neither agy's status line nor the LIT card is on the screen there. `litgravity tern install` puts both inside the chat:

- The card stands above the input: the `🔥 LIT` mark with the plan or route, the state (READY, PLAN, WORK, REVIEW, DONE), the stages with the current one lit, the task count and the next task, the last tool, up to three helpers, the skills, and on the bottom edge the context, the 5-hour and weekly limits when agy shows them, the branch, the model, other conversations here and the version. The card and the status line look as on agy's own screen and use the font and the size you set in Tern. While agy works it moves as in the terminal: the badge of the stage breathes, a light sweeps over it and over the skill in use, a comet runs along the edges, stars twinkle and the sea rolls. At rest, after half an hour without news from the chat, with `config motion off` or `config look still`, or when your system or Tern reduces motion, it holds still, and `config motion subtle` slows it. When something waits for you the card turns amber and says YOUR TURN and what it is.
- The last row of the card tells whose turn it is. While agy works: `usually 4–8 min`, or `about 13–19 min left` in a plan. These come from the last twenty times on this computer, and nothing is said before the fifth. After the turn: `still runs: Run the release gate` for a command that goes on in the background, `helpers still work`, or `nothing runs · nothing for you`. agy tells at the end of a turn whether anything still runs, but not always what; then the card says `something still runs`. An older agy does not tell it at all, so nothing is said there.
- A list below Tern's side tabs shows all agy chats of the window, whichever tab they are in: `?` waits for you, a dot works, `✓` finished while you looked elsewhere, `!` failed. Under each chat stand up to six helpers with their task, last tool and time. A chat that waits shows its question, the last one of its answer in up to 80 letters, or `it asks you something` when none is found; a step that waits for `lit approve` shows that instead. Beside the name stands how long a chat has waited, or since when it is finished or failed, and an amber percent once its context is 80% full. A click on a chat goes to it, and one on the head folds the list. `Next agy chat that needs me` in Tern's command palette goes to the chats that wait, failed or finished, one after the other. The marks stay when Tern reloads its plugins, and go when you look at the chat or it works again. The head says `1 for you`, `3 at work` or `nothing runs`; the last means that agy reported so for every chat in this window. With the tabs at the top Tern has no such place, and the list is not there. When the list cannot be drawn it goes away and is tried once more after a minute. When it fails again within ten minutes, Tern shows the error with a `Reload` button in its place.
- The status line stands below the input: version, model, context, the 5-hour and weekly limits with the time until each starts anew (`↻ 2h5m`), the branch, and under it your last request.
- A chat nobody has typed in shows the big LIT picture above the card, with the name and version of LitGravity under it. After a prompt that starts a `lit` workflow the picture is back for six seconds and says `LIT IGNITED` and which one. A chat less than 560 px high leaves it out.

Every chat has its own, also side by side, and both move with the input, so they cover nothing. A chat that has not used `lit` shows READY. A status line too long for one row goes on in the next one, and on a phone the stages do too. A narrow chat leaves out the picture and the last facts, and one less than 460 px high keeps one row of each. In a crowded split, two chats that touch the same edges of the window (the middle ones of four in a column) cannot be told apart, so neither of them shows a card.

| Command | What it does |
|---|---|
| `npx @litfamily/litgravity tern install` | Shows the plan and asks y/N, then lets Tern copy the plugin into its plugin folder. Without a terminal it only shows the plan; `--yes` goes ahead |
| `npx @litfamily/litgravity tern status` | Says whether the card is in Tern and where |
| `npx @litfamily/litgravity tern remove` | Takes it out again, after y/N or with `--yes`. `uninstall` does the same |

- `install` and `update` ask once when Tern is here and remember a No. An `update` renews a card you already have without asking.
- LitGravity looks for `tern` on `PATH` first and then where Tern installs itself: `Tern.app` in `/Applications` or `~/Applications` on macOS, `~/.local/bin/tern` on Linux, `%LOCALAPPDATA%\Programs\Tern` on Windows. Without Tern, `install`, `update`, `doctor` and `help` say nothing about it, and `litgravity tern` tells you that it was not found. If you get Tern later, the next `install` or `update` asks.
- In a WSL tab of Tern for Windows, `agy` opens Tern's chat when Tern is installed inside WSL as well. That window loads only the plugins of Windows, so `tern install` in WSL puts the card into both Terns, and an update brings it to Tern for Windows if you already have the card. WSL tabs you open from then on show it. `tern status`, `tern remove` and `uninstall` cover both. A card you took out in Tern for Windows stays out until you run `tern install` again, and the phone's part does not go there this way. Without a Tern inside WSL, agy shows its own screen, with LitGravity's status line if you turned it on, and LitGravity leaves Tern for Windows alone.
- A plugin named `litgravity` that you wrote, linked or edited is never replaced or removed; the command names its place.
- Use Tern on your phone with this computer and the card and the status line are there too, with nothing to install on the phone. A phone runs no plugins of your computer, but it takes their style files, so a second small plugin, `litgravity-phone`, goes in and out together with the first and carries the cards. They follow within about ten seconds and hold still, without the last tool and the times, in Tern's own font. The status line goes on in as many rows as it needs, over the keyboard one row of each is left, and about eight chats, the latest ones, have a card. The context and the limits come through an open Tern window on this computer; without one they read `--%`. On Windows the phone's part needs Developer Mode or an administrator, because it is a file link; without it the card shows on the computer only, and the installer says so.
- The card shows only chats that run on this computer. A chat in a pane on another machine (ssh) shows none, and neither does a Tern window on another computer.
- agy tells context, quota and cost to its own status line and to no hook. The context is read from the chat's input, where Tern shows it, and so are the limits if they stand there. A number that is not there reads `--%`. The cost is left out. A tool is named once it came back, also a helper's; only the call that sends out a helper shows while it runs. A helper itself shows from its start until agy reports its end.
- The hooks keep one small file per pane in `~/.local/state/litgravity/tern/` (`$XDG_STATE_HOME/litgravity/tern/`): the names, counts and times on the card and in the list, the short names of the helpers' tasks and of background commands, the next task's title and the first 120 characters of your last request, with secrets masked and full paths shortened. Only you can read it. One more file there, `times.json`, keeps how many seconds each kind of work took. The cards for a phone stand in `phone.css` beside them, and while a phone or another computer is connected to this Tern they go to it over Tern's own connection. Tern removes a pane's file when the chat ends, and files older than a day go at the next new conversation.
- If agy runs another agy inside your chat, the card can show that one until your chat's next step.
- The automatic handoff does not start in agy's Tern chat, because agy tells its hooks no window size there. `tern plain agy` runs agy's own screen, where it works with the status line on. So the line in the chat names no `handoff@N%`.
- The idea of the list comes from [`mmnavarr/overseer`](https://github.com/mmnavarr/overseer) (MIT, commit `0edc0536b278e274a0db3763c32674f79b5b21e8`): one place for the state of each agent, helpers under the one that sent them out, who waits first, and a click that leads there. No code or text was taken.

## How a lit turn runs

agy still runs the conversation and picks the model. LitGravity adds a routine in plain files you can read, so you stop re-explaining where you were and checking by hand what really works:

| What agy does | What lit adds |
|---|---|
| Starts fast from one typed line | A plan in `plans/` before the first edit |
| Forgets the last conversation once a long one fills its context | A handoff in `.litgravity/` the next turn reads |
| Calls it done when the model says so | Checks against the plan, marks the unchecked as unverified |

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/litgravity/diagrams/lit-route.en.dark.png">
    <img src="./assets/litgravity/diagrams/lit-route.en.light.png" width="900" alt="Flowchart of one lit turn in agy. You type lit plan a tiny todo app. The PreInvocation hook reads the prompt from the transcript and injects one step: read lit-plan/SKILL.md. After the model call, the PreToolUse hook checks invoke_subagent and may start one of 11 child agent types, only read-only ones during lit-plan. After each tool call, the PostToolUse hook appends a line to .litgravity/ledger/<conversation>.jsonl. The PostInvocation hook runs boundary and prose checks and tells the model to name files changed outside plans/ to you and leave them as they are, at most twice per turn. The Stop hook asks whether work is left open: held, the turn continues for up to three holds and pause releases it; released, the turn ends. Below, the next turns: lit start on plans/<slug>.md, lit review with five lanes (goal, qa, quality, security, context), lit handoff writing .litgravity/handoff/latest.md, and the SessionStart hook putting that note's text into the next conversation.">
  </picture>
</p>

agy gives a plugin no hook on the prompt itself, so the PreInvocation hook steers from the first model call and the other hooks each watch one moment of the turn. Each moment leaves a file you can open afterwards (the plan, the ledger, the handoff note), and the next turns pick up from those files:

- **`lit start`** builds the plan, checked with tests and a look at the real surface. Whatever nobody could check is marked as unverified.
- **`lit review`** checks the result in five lanes.
- **`lit handoff`** writes `.litgravity/handoff/latest.md` with what was built, how it was checked and what is left. The SessionStart hook of your next conversation puts the note into that conversation, marked as untrusted notes to check against the repository.

### Five things a turn does for you

A single prompt often asks for more than one kind of work. `lit explain the export code and draw its data flow` needs the explainer and the diagram. lit-loop is the base loop, and every skill whose words match joins it as a companion, in order; only more than 8 companions or a note over 3,000 bytes is cut, and each cut is named. A deliverable you refuse (`but no slide deck`, `don't make slides`) or only ask about stays out. Each planned skill is settled once: the model's `Skills: <id> use` line says it follows the key steps the note carried, or it reads the SKILL.md, or it writes `SKIP <id>: <reason>`. The Stop hook holds the turn once when none of these happened. The plan lasts for that turn, and for your answer when the turn ended on a question. A skill that moved to wjgoarxiv-skills is listed only when you installed it; otherwise the note carries the one line that installs it. When the router guesses wrong, name the skills yourself: `lit +comprehend +diagram <task>`.

Some questions deserve more than one head. `ultra-brainstorm <topic>` first prints what the run will cost in quota and asks how many idea agents to start (100 is the floor it suggests). On your number it writes one `run_workflow` script: hundreds of small agents on agy's cheapest model tier each look at the topic through a different lens, reducers fold their ideas into clusters, and one judge scores the clusters. You get a top list and one question. On a build without `run_workflow` it says it is blocked and offers `lit brainstorm`.

`lit team <goal>` makes this conversation the team lead. It splits the goal, decides by itself whether the slices run as subagents, as one workflow, as herdr panes (only inside herdr, with `herdr` on PATH) or in separate worktrees when they touch the same files, then briefs, watches, merges, verifies and gives you one short report. Members never commit.

A plan now says when it is done in a form a machine can check: a `## Done when` block with one command such as `npm test`. At approval lit-plan compiles it into a goal sentence, refuses vague words and outward-only steps, and asks `Approve plan and start work? (yes / yes goal / no)`, with the goal it would set on the next line. `yes` starts start-work on that plan with no goal; `yes goal` starts it and arms the goal. A plan with a `goal: native` line is asked `Approve plan, start work and set goal: /goal <cond>? (yes / edit / no)` instead, and its `yes` does both. Only the conversation that asked can answer. Before you answer, `review-plan plans/<slug>.md` (or `lit plan review`) gives the plan a read-only review that also audits who runs each row. When the check cannot become a goal, the question shrinks to `Approve plan and start work? (yes / no)` with one line saying why. If the start is refused (the plan is gone, or this conversation already runs start-work), no goal is armed either. A hook cannot type agy's own `/goal`, so the reply gives you that line to paste, and LitGravity checks the same condition at every turn end and tells you when it is met. Nothing from your project runs until you answer; a plan with no open row gets only the start question. `lit cancel` clears a goal LitGravity armed and never one you set yourself.

`lit now` tells you where the work stands and what you do now; [See where things stand](#see-where-things-stand) has the whole answer. A route word inside a path or file name (`lit continue plans/2026-12-19-export.md`, `lit-loop.md`) picks no route.

### What a planning turn may do

`lit plan` turns are planning only. Most of that is asked, then checked afterwards, because agy offers no safe way to stop a write before it happens (see [the limits](#what-agy-limits-today-in-detail)):

- The router tells the model to write only under `plans/` and `.litgravity/` and to keep the shell to plain read-only commands. Your own approval prompts still decide whether a write or command runs.
- After every model call and at the end of the turn, the boundary check compares the workspace with its state at the start of the turn. A file changed or removed outside `plans/` is reported and the model is asked to name it to you and leave it as it is, at most twice per turn. A command that changed nothing on disk leaves no trace for this check.
- Child agents are refused before they start unless they are read-only: lit-planner, librarian-researcher, lit-verifier, quality-reviewer and the Korean prose agents.

Route state lives outside the project, under `~/.local/state/litgravity/`, away from the files a planning turn is asked to touch. If that state is damaged, the child-agent limit and the plan gate stay on; if it goes missing, the hooks fall back to the route journal kept beside it.

### Held turns and the ledger

If you think in process plants, here is the same routine as one. Your prompt is the feed, the PreInvocation router is the header, and each route word opens the line to its vessel. I drew the stages as one train to keep it readable; in agy each of them is a separate `lit` prompt, usually in a later turn.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="./assets/litgravity/schematic/lit-plant.en.dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="./assets/litgravity/schematic/lit-plant.en.png">
    <source media="(prefers-color-scheme: dark)" srcset="./assets/litgravity/schematic/lit-plant-loop.en.dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./assets/litgravity/schematic/lit-plant-loop.en.webp">
    <img src="./assets/litgravity/schematic/lit-plant-loop.en.webp" width="900" alt="Process flow diagram of the lit workflow in agy. A lit prompt and the last handoff feed the PreInvocation router. A header runs along the top and drops into three vessels by route word: lit plan into lit-plan, lit start into start-work, lit review into review-work, and lit handoff into a lit-handoff unit. Between lit-plan and start-work, analyser AIC-101 (Stop: plan file yet?) drives a three-way valve that either releases the turn or sends it back; between start-work and review-work, AIC-102 (Stop: rows open?) does the same. Each vessel sends a sample line down to the PostToolUse ledger, .litgravity/ledger/<conversation>.jsonl. The lit-handoff unit sends latest.md off the sheet. A stream table lists, for each route, the skill, what leaves (plans/<slug>.md, plan rows ticked and tests run, findings with file:line first, .litgravity/handoff/latest.md) and whether the Stop hook holds it. In the animated version, dashes move along every stream.">
  </picture>
</p>

Every vessel bleeds a sample line into the ledger, and the handoff note leaves on the right for whichever conversation comes next. Between the vessels, the Stop hook's two analysers hold a turn while its work is open:

| Route | Held at the end while |
|---|---|
| lit-plan | no `plans/<slug>.md` exists yet |
| start-work | an approved plan has open rows |
| litgoal, lit-loop | a goal record has an open criterion |

A planning or goal turn is held at most three times in a row without progress. Say `pause`, or write `BLOCKED at row N:`, `PAUSED at row N:` or `CANCELLED:` in the ledger, to release a hold. The capture below is the real hold from a planning turn that wrote nothing.

<p align="center"><img src="./assets/litgravity/handoff-hold.webp" width="960" alt="Terminal capture. After the prompt lit plan a tiny todo app with no plan file written, the Stop hook answers decision continue with the lit-plan gate reason asking for the plan file. A second block shows a ledger line recording a read_file tool call." /></p>

## A start-work run that finishes while you are away

Once you approve a plan, start-work is meant to reach its end without you. At each turn end the Stop hook looks at the plan and gives the model one push toward the next open row. When every row is ticked and the plan's `## Done when` check (`` check: `npm test` ``, for example) passes, the run closes itself with one line. If nothing changes for two pushes, the run wraps up: with the one report below in the default form, or with one inbox in the asking form. A plain `stop here` or `멈춰` pauses it, and `lit pause` and `lit resume` pause it and wake it again.

**The default: nobody is asked.** A run you start by typing is zero-touch. Before row 1 the hook saves a restore point of your workspace files in a private git store, `.litgravity/snapshots.git`. Files such as `.env`, keys, `node_modules` and anything over 5 MB stay out. When the workspace holds more than 500 MB or 50,000 files, its largest folders are left out until the rest fits. The start note and the end report name them: a change or a delete in there cannot be undone, and the run may not delete such a folder. The model then runs every local step itself. It sets aside only these: a push, a tag, a publish, a version bump or a release; a write to agy's own settings; git commands that change history; a commit the plan's Run charter does not allow; secrets and settings files; a write inside `.git` or outside the project and the temp folders; a download piped into a shell; `sudo`; and any command that prints a stored credential. Each set-aside step is recorded as "did not run", and nobody waits for an answer.

When no more rows can be done, the run ends with one report: the rows done, each row left and why, the skipped steps as commands you can run yourself, and the line that puts your files back:

```bash
node <plugin folder>/hooks/lib/restore.mjs <run id> --workspace <folder>
```

Add `--exact` to take away the files the run created as well. A restore deletes nothing: what it replaces or takes away is moved to `.litgravity/restored-over/<run id>-<time>/`, and the answer names that folder. Every file the restore point holds goes back to its saved content, including one you edited after the run; a file created after the run stays unless you add `--exact`. The newest five restore points are kept. With no git, or when the restore point cannot be saved, the run says so once and uses the asking form below. agy gives a hook no way to stop a shell command before it runs, so the refuse list reaches the model as instructions and as the check on what it parks. For a command the model runs without parking, the restore point is the safety net.

**The asking form.** To be asked instead, run `npx @litfamily/litgravity config autonomy ask` (`zero-touch` switches back, and with no value the command shows the mode). A value saved there wins over the default. The model then parks each step outside the run's grants, and the inbox shows them. In both forms a row that needs you gets a `BLOCKED:` line and a row nobody can finish gets `IMPOSSIBLE:`. Parking is up to the model, because agy cannot stop the command first. What the hooks do control is what happens to a parked step afterwards. A plain read is never parked, and the model is told to run it. The inbox numbers the runnable steps, up to 8 per tier, local `[B]` first, and folds the steps it cannot check into one held line with their reasons. A step that carried a secret is stored and shown with `[secret]` in its place and never runs. You answer by typing one of these:

| Type | What happens |
|---|---|
| `lit approve` | runs the parked local steps the last inbox showed: new files and folders, `git add` of named files |
| `lit approve x` | typed exactly and alone; runs the `[X]` steps the last inbox showed, each through `/bin/sh` with a time limit |
| `lit deny` | drops every parked step and refuses the same ones for the rest of the run |
| `lit clear` | empties the parked list without refusing anything; the same steps may be parked again |
| `lit skip-row [N]` | ticks the blocked rows (or row N) as skipped |
| `lit pause`, `lit resume` | silence the run, then wake it again |

agy shows the inbox only to the model, so you read it as the model relays it. `lit approve x` then runs those steps outside agy's own approval prompts. Before you type it, run `npx @litfamily/litgravity inbox` in the project folder: it prints the hooks' own list of what each answer would run, with no model in between. The reply to `lit approve x` opens with how many of the listed steps it ran. `lit cancel` ends the open run in either form. `go` as the whole prompt answers a saved plan's approval question like `yes` when you type it within 2 hours.

A plan line `Run charter: commit on <branch> in <repo>` lets the run commit on that branch once you say `yes`, in a repository outside the workspace too. A goal is armed only by `yes goal`, or by `yes` to a plan with a `goal: native` line, and it ends itself when the run waits on you or after 30 turns. A child lane counts as running from its `invoke_subagent` call until that call returns, and a finished run waits for it. [Autopilot and parking](#autopilot-and-parking) has the tiers, the limits and what agy cannot do here.

A prompt without `lit` stays quiet, with two exceptions. A message that only asks where things stand gets [the `lit now` answer](#see-where-things-stand). A request such as "plot this csv", when you have installed the extension that fits, gets a hint: the hook names that extension and lets the model decide, with "none" always offered. A core skill is never offered without `lit`, and when nothing fits, nothing is added.

### What the run shows

During a planned run (`lit plan`, then `yes`) the agent keeps going without you, and by default nobody is asked anything. Before row 1 LitGravity saves a restore point of your workspace files. The model then runs every local step itself and sets aside only the few steps that cannot be undone or leave your machine, such as a push, a tag, a publish or a version bump. When the run has done what it can, one report says what was done, what is left and why, which steps were set aside, and the line that puts your files back.

If you would rather decide each of those steps yourself, switch to the asking form with `npx @litfamily/litgravity config autonomy ask`. The run then parks each such step, notes it through the hooks, and shows one list of every parked step in full with the answers that settle it. The first two pictures below show that asking form; the third is the zero-touch end report. (agy has no hook that draws text for you, so these messages go to the model, which repeats the list to you.)

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/run-park.webp" width="860" alt="A hook message: parked steps are noted while row 3 of the plan is still open." /><br /><b>start-work</b> · parked steps noted while a row is still open</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/run-end.webp" width="860" alt="Two hook messages in order: the end-of-run list with the waiting row, four parked steps and the answers lit approve x, lit deny, lit skip-row and lit pause; and the closing line that the plan is complete because every row is ticked and node ok.mjs passed." /><br /><b>start-work</b> · the list at the end, then the closing line</td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/run-end-report.webp" width="860" alt="The zero-touch end report: the plan has 3 of 4 rows done and row 4 left BLOCKED, two skipped steps listed with their refusal rule (git push and npm publish, neither ran), the restore point line with its restore.mjs command, and the closing line that nothing here waits for an answer." /><br /><b>start-work</b> · the zero-touch end report, nothing waiting</td></tr>
</table>

## Autopilot and parking

A start-work run on an approved plan is driven by the Stop hook until the plan says it is done. The full contract is in `plugin/skills/start-work/references/autopilot.md`; this is the short version.

- **Closing.** Every row ticked and the `## Done when` line `` check: `<cmd>` `` exiting 0 closes the run with one line. The check must be a plain test command (`npm test`, `npm run <script>`, `node --test …`, `pytest`, `cargo test`, `go test`, `make test`, …). It runs with no shell and stops after 20 seconds, because Stop has 30 seconds and may spend 7 on a goal check. A check over that limit leaves the run "not proven done"; if it times out again with the plan unchanged, the run closes and says the check is not proven, so you run it yourself. A child lane still running keeps the run open: a lane opens at its `invoke_subagent` PreToolUse and ends when that call returns, and a running lane is never dropped from the lane file. The closing line is one sentence; it names up to three set-aside steps and otherwise gives their count and points to `.litgravity/ledger/`.
- **Pushes and the inbox.** At most two pushes per unchanged plan state, then one inbox, then quiet. A ticked row, a new parked step or a lane gone quiet for 30 minutes is a new state.
- **Premortem and mid-run check.** `lit crucible` no longer insists on writing a packet when a plan already exists. If every row of the plan is open, you get a premortem of at most 25 lines: up to five likely causes of failure, each tied to a plan row with one small check, the points where the run would stop for you, and the signs that should make you stop. `Nothing serious found.` is an allowed result. For this conversation's run, or a plan that has a ticked row, you get exactly one of `CONTINUE`, `FIX` or `STOP`. A new read-only `lit-verifier` child decides it, given file paths and unedited `git` output and never the conversation's own account; if no child can start, the reply says the conversation judged itself. `FIX` rewrites plan lines only, and the goal, the scope, a `Run charter:` line or the `## Done when` check wait for your answer first. `STOP` puts `BLOCKED: <decision>` under the row. The check ends no run and ticks no row. Which plan is judged: the path you typed, then this conversation's run, then the plan whose approval question is waiting, then the only open plan; with several open and no path you get one question, and a path that names no readable plan is reported as not found rather than swapped for another. A name such as `lit crucible.test.ts is failing` is a file name and does not start the route. It is not a lit-plan turn, so a running start-work run keeps its route, its Stop hold and its place on the workflow stack, and the next `lit plan` gets its whole contract. The Stop hook mentions the check once per row, in the second nudge for a row that has not changed; it stays silent in the first nudge, at a new run's first nudge and while rows are being ticked. That mention is text for the model, since agy has no prompt-time hook that shows you text and Stop is the only hook that sees the nudge. start-work's own text names the two cases no hook can see: right before a step that is hard to undo, and the point where something the plan relied on is wrong. lit-plan suggests `lit crucible plans/<slug>.md` under a plan with eight or more rows or a push, publish, migration or delete row.
- **Rows.** `BLOCKED: <what is needed>` under a row means a user answer can unblock it; `IMPOSSIBLE: <reason>` means none can. A reply starting `WAITING-ON-USER:` brings the inbox.
- **Zero-touch (the default for a typed start).** `config.json` in LitGravity's data folder takes `"autonomy": "zero-touch"` or `"ask"`; a value there wins. `npx @litfamily/litgravity config autonomy ask` (or `zero-touch`) sets it, and with no value it shows the mode. In zero-touch the hook records a restore point of your workspace files before row 1 (a private git store in `.litgravity/snapshots.git`; `.env*`, keys, `node_modules` and files over 5 MB stay out, and above 500 MB or 50,000 files the largest folders are left out and named), the model runs every local step itself, and it parks only what is on the refuse list: a push, tag, publish, version bump or release; a host-config write; history-changing git (`reset`, `clean`, `rebase`, `branch -D`, `stash drop`); a commit outside the Run charter; secrets and settings files; a write inside `.git` or outside the workspace and the temp folders; a download piped into a shell; `sudo`. A command that prints a credential (`gh auth token`, `git credential fill`, `git var -l`, `printenv`, a bare `env` and the like) is refused in ask mode too, and no answer runs it. A parked step of that kind is recorded as "did not run" and nobody is asked. When no more rows can be done the run ends by itself with one report: rows done, each row left with its reason, the skipped steps as commands you can run, and the restore command (`node <plugin folder>/hooks/lib/restore.mjs <run id> --workspace <folder>`, with `--exact` to take away the files the run created; what it replaces or takes away is kept in `.litgravity/restored-over/`). Your next prompt is an ordinary one. With no git, or when the restore point fails, the run says so once and runs in ask mode. agy cannot stop a `run_command`, so the list is applied to the steps the model parks and stated in its instructions; for a command it runs without parking, the restore point is the only safety net.
- **Parked steps.** The model writes `ledger-append.mjs --kind park --command "<cmd>" --cwd <dir>` instead of running a step outside its grants. `[B]` steps are local (new files and folders, `git add` of named files inside the project), `[X]` steps are everything else, held steps are ones the reader cannot follow, and steps that name secrets or agy's home are refused. Park lines reach the workspace root ledger from any folder (`--workspace <root>` wins). A plain read (`git -C <dir> log|show|diff|status|grep`, and the like, with every operand inside the workspace) is answered "run it, do not park" and never keeps a finished run open; a git read with `--ext-diff` or `--textconv` is not plain. The project's own test, check, lint, build and typecheck scripts (also as `npm --prefix <folder with package.json> <script>`) and `node|bash|sh|zsh <script file inside the project>` are answered "run it yourself" too, so the model never hands you a check it can run; a release, publish or bump script, `-c`, a shell with no script and a folder outside the project still park. Any other script the `package.json` declares runs the same way, unless its name looks like a release (publish, release, deploy, version, push, tag, bump) or it, its `pre`/`post` script or a script it calls through `npm run` (three levels deep) publishes, tags, pushes or bumps. A flat wait loop over reads (`until grep -q done logs/run.log; do sleep 30; done`) and plain `date` (`-u`, `-R`, `+<format>`) are plain reads, and a `;` may end readers before the first `cd` (`date; cd src && ls`). A step that carried a secret is stored with `[secret]` in its place, held with the reason "it carried a secret", and never runs. The inbox numbers runnable steps, up to 8 per tier, shows a folder only when it is not the workspace root, lists the answers one per line under "Answer with one of:", and counts held steps on one line with their reasons; held steps never count toward the `[B]` or `[X]` cap.
- **Answers.** `lit approve` runs the shown `[B]` steps without a shell; `lit approve x`, typed exactly and alone, also runs the `[X]` steps through `/bin/sh` in their own process group. Both run only the steps the last inbox showed, in the order they were parked (the inbox lists each tier newest first), re-check each one first and stop within 25 seconds. A step that fails holds back only the later steps parked under the same prompt (they stay parked); the others still run, and the reply names every failed step. If a step of that kind was parked after the list you answered, or the list was shown more than 30 minutes ago, nothing runs and the list is shown again (an old list still counts when it is the whole queue and only pushes or tags what it showed); a step nobody parked again for 12 hours drops off the list; a step whose named file changed (or whose copy, move or redirect destination appeared) since it was parked is dropped unrun and named; parked again, it is shown once more and then runs. A file you name by its full path in a prompt you type may be read for the run without parking: that file only, never a folder, a secret or a path from a paste. With no run open, both answers and `lit deny` start nothing and say so in one line; `lit approve x` runs outside agy's own approval prompts. The reply to `lit approve x` opens with "ran N of M listed [X] steps". `npx @litfamily/litgravity inbox` prints the hooks' own list of what each answer would run, with no model in between, so you can check the inbox the model relayed. `lit deny` says how many steps it cleared and refuses the same command in the same folder for the rest of the run; `lit cancel` closes the open run it finds in this folder or one above, in any conversation, clears its parked steps unrun, removes the goal LitGravity armed for it (agy's own `/goal` you clear yourself with `/goal clear`) and says in one line what it closed or where it looked; `lit skip-row [N]`, `lit pause` and `lit resume` do what they say. `lit clear` empties the parked list, held steps too, says how many, and refuses nothing, so the same step may be parked again. Korean forms work too: `lit 승인`, `lit 거절`, `lit 비우기`, `lit 멈춤`, `lit 재개`. If the run's own state file is damaged, every answer runs nothing; type `lit cancel` to end that run, and the damaged file is kept beside it as `<conversation>.run.json.unreadable`.
- **Charter.** `Run charter: commit on <branch> in <repo>` lets the run commit on that branch, also in a repository outside the workspace (`git -C <repo> add|commit`, or `cd <repo> && …`); `git add <folder>` is checked file by file and refused when the folder holds a credential file; another branch, amend, push and tag stay parked, and a `-F` message file must lie in the repo or the run's scratch folder. An edit to that line between lit-plan's question and your `yes` or `yes goal` voids it.
- **Native goal.** A goal is armed by `yes goal`, or by `yes` to a plan with a `goal: native` line, and the condition ends itself: `…, or the latest reply starts with WAITING-ON-USER:, or after 30 turns`.
- **What agy does not allow (BLOCKED).** PreToolUse cannot abstain, so nothing stops the model from running a step it should have parked; parking is guidance. Stop's text reaches only the model, so the model has to repeat the inbox to you. No hook can type `/goal`.

**Without `lit`.** A message that only asks where things stand gets [the `lit now` answer](#see-where-things-stand). Any other prompt that does not start with `lit` may get a short note naming an installed extension that fits (figures, decks, Word documents, motion) plus "none"; a core skill such as debugging is never offered without `lit`, and when no rule fires or no fitting extension is installed, nothing is added at all. A slash command gets nothing.

## The skill plan, the goal files and the adhd cursor

- **Skill plan.** The activation note starts with the route's lead: lit-loop for a plain `lit <task>`, and the workflow routes (`lit plan`, `lit review`, `start-work`) keep their own. Every skill the words of the task match joins it as a companion (a schematic, a film, a deck, a web page, a figure, a diagram, an explainer, a crucible pass); only more than 8 companions or a note over 3,000 bytes is cut, and each cut is named with its reason. A deliverable that is refused (a negation before the deliverable word), quoted or only asked about is left out. Each planned skill is settled once: a `Skills: <id> use` line before the first file change says the model follows the key steps the note carried (seven skills carry them: debugging, refactor, review-work, litresearch, structural-search, lit-humanizer and lit-crucible), or the model reads the SKILL.md, or it writes `SKIP <id>: <reason>`. A Stop that finds none of these holds the turn once and names the skill. `use` settles all of those except review-work, whose lanes need the skill itself; review-work and a moved skill (it has no key steps here) still need a read or a SKIP line. For a moved skill, reading the installed copy counts and reading the stub does not. The plan lasts for its own turn and carries into the next one only when that turn ended on a question. A start-work run is never held by this check. An extension that is missing from `.agents/skills/<id>` and `~/.gemini/config/skills/<id>` is shown with its install line. `lit +a +b <task>` replaces the guess with your names, in your order; a name that is no skill is dropped with a note.
- **Goal files.** `.litgravity/goal/consent.json` holds the asked condition for 2 hours; `owner.json` records a goal LitGravity armed on your `yes goal` (or `yes` to a `goal: native` plan), which also starts start-work on the plan (a refused start arms no goal); a plan whose check cannot be a goal is asked as `Approve plan and start work? (yes / no)`. A question is stamped with the conversation that asked it and only that conversation can answer it. `go` answers it exactly as `yes` (never as `yes goal`), also when the question was asked from a folder inside the workspace; a refused start keeps the question, and `go` with nothing waiting starts nothing and names the plan to type. Only the question of lit-plan or of a run route (lit-loop, litwork, lit-hijack) arms one, and the read-only skills never do. `lit cancel` and a met check remove `owner.json`; a new conversation drops one that is older than seven days or whose plan is gone, and says so once.
- **The adhd cursor.** The card of `lit now` keeps one small file per folder under the LitGravity state root (`adhd/<hash>.cursor.json`): when the card was drawn, the finishes you saw and the action it showed. Only the default card moves it. A damaged cursor reads as a first look.

## See where things stand

`lit now` tells you where this conversation stands. You get each stage of the work, what is happening now, and what you have to do, which may be nothing. In a new conversation it shows the card of your recent ones instead, or the full board with `lit now detail`. `lit adhd`, `lit 지금`, `lit 현황` and `lit 어디까지` are the same.

You can also just ask. "What should I do now?" or "현재 상황은?" gets the same answer without `lit` when it is the whole message; words about language or form may stand beside it ("Current status? in English"). Any other word makes it an ordinary prompt, and `lit now <task>` is an ordinary lit task.

It only reads. A run that was going on goes on after the answer, and a question or an approval list waiting for you stays open. The prompt hook makes this work: agy lets it read the conversation and add a note for the model. agy gives a plugin no commands of its own beside its skills, so there is no `/lit-now`.

The card of a new conversation reads your conversations, plans and Git and answers in a few lines: what changed since you last looked, the one thing to do now, what to type and why. A claimed finish never counts as done; only a commit or a fully ticked plan does. `lit now detail` shows the full board with every recent conversation, also from a conversation at work. `--here` (this folder only), `--since 7d` and `--max 5` always show the card. Words in your message pick the language, as in `lit now en`; without any, it is the one agy answers you in.

<table>
<tr><td valign="top"><img src="./assets/litgravity/showcase/adhd-verdict-en.webp" width="860" alt="The card in English: Since 04:35: 1 finished, 1 waiting on you; Do now: in payments-api: answer: Answer lit approve to publish the payments release, or lit deny… #6c712f; Type: nothing — answer in payments-api; Why: that conversation waits for your answer · If not: that conversation keeps waiting; Read 1/1 sessions." /><br /><b>lit now</b> · the card in English<br /><code>lit now en</code></td></tr>
<tr><td valign="top"><img src="./assets/litgravity/showcase/adhd-verdict-ko.webp" width="860" alt="The same card in Korean: 04:35 이후: 1개 끝남, 1개가 너를 기다림; 지금 할 일: payments-api 에서 질문에 답하기: Answer lit approve to publish the payments release, or lit deny… #6c712f; 입력: 없음 — payments-api에서 직접; 이유: 그 대화가 네 답을 기다림 · 안 하면: 그 대화가 계속 기다림; 읽음 1/1 세션." /><br /><b>lit now</b> · the card in Korean<br /><code>lit 지금</code></td></tr>
</table>

## Extensions

LitGravity is the LitFamily core for agy, and it is complete on its own: planning, building, checking, research, handoffs and the `lit` router all ship in this package. The skills that make files (slides, Word documents, Excel workbooks, diagrams, schematics, figures, interfaces, films and README covers) each pull in their own engines, and together they used to be most of the package, while most people use one or two of them. They are now LitFamily extensions on one extension shelf, the wjgoarxiv-skills repository, where each skill has a folder written for agy.

These 33 core skills ship in the npm package, and they need no extension to plan, build, check, research or hand off. Install the extensions you use alongside LitGravity for the full LitFamily experience; leave the rest out and nothing in the core is missing.

| Core skills | Ids |
|---|---|
| Loop and goals | `lit-loop`, `litgoal`, `litwork`, `autoresearch` |
| Ideas and planning | `lit-plan`, `lit-brainstorm`, `ultra-brainstorm`, `deep-interview`, `lit-crucible`, `lit-hijack` |
| Building | `start-work`, `lit-code`, `debugging`, `refactor`, `lit-commit` |
| Review and cleanup | `review-work`, `comment-checker`, `lit-burnoff`, `lit-burnoff-file` |
| Research and knowledge | `litresearch`, `wikify`, `lit-comprehend`, `autoconference` |
| Teams | `lit-team` |
| Prose | `lit-humanizer` |
| Continuity and guidance | `lit-handoff`, `lit-adhd`, `lit-init`, `rules` |
| Tools | `structural-search`, `browser-drive`, `lsp`, `lsp-setup` |

| Family in wjgoarxiv-skills | Extensions |
|---|---|
| `decks` | `lit-pptx` |
| `documents` | `lit-docx` |
| `sheets` | `lit-xlsx` |
| `figures` | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| `design` | `frontend-ui-ux`, `visual-qa` |
| `video-covers` | `lit-typographic-motion`, `readme-studio` |
| `3dscenes` (3D scenes) | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

LitGravity keeps a short stub under the old name of the ten extensions that moved out of it. The seven 3D skills were never in LitGravity, so they have no stub, no `lit` word and no suggestion: they are installed from the pack's y/N, `extensions install --all` or `extensions install --family 3dscenes`, and rendering needs Blender, which the pack does not install. The stub of a moved extension so `lit deck …`, `lit motion …`, `/litgravity:lit-pptx` and the rest still land somewhere useful. The stub hands the turn to your installed copy. When the extension is not installed yet, the agent asks you one y/N question (No is the default), runs the install command itself on a clear yes and carries on with your request; on a no it installs nothing and does not ask again in that conversation. At the end of an interactive `install` or `update` the same offer comes once for the whole pack, a No is remembered so the next update stays quiet, and a run without a terminal prints one line and asks nothing.

The easiest way in is LitGravity's own `extensions` command. Every verb that changes anything prints its plan first. In a terminal, `install`, `update` and `remove` then ask `Install now? [y/N]` (Enter is No); without a terminal, or with `--dry-run` or `--json`, they stop after the plan, and `--yes` does it without asking. Either way you read exactly which folder moves where before it happens:

```bash
npx @litfamily/litgravity extensions install lit-pptx          # the plan, then Install now? [y/N] in a terminal
npx @litfamily/litgravity extensions install lit-pptx --yes    # do it without asking (--project: this workspace only)
```

| Verb | What it does |
|---|---|
| `install` | Backs up any old copy, then copies in the new one and its receipt |
| `list` | Shows each as installed (with receipt), not installed, receipt-less, or shadowed by a same-name skill |
| `update` | Fetches the source and reinstalls only the ones whose files changed |
| `remove` | Moves its own copy into the backups; a folder without a receipt is yours, so it refuses |
| `check` | Changes nothing; prints one fix line per duplicate, receipt-less copy or missing source |
| `prune-backups` | Shows the backups with their sizes and deletes them only with `--yes` |

A few rules keep the command safe and easy to drive:

- **Same-name check.** Before copying, `install` looks in every folder agy loads and stops with the path of any skill sharing the name. Your skill is never moved, and `--allow-shadow` installs anyway with a warning.
- **Backups.** An existing copy at the destination goes whole into a dated folder under `~/.gemini/extension-backups/` before the new copy goes in.
- **Source.** It keeps its own shallow clone of just the agy folders of wjgoarxiv-skills in `~/.cache/litgravity/extensions-src` (or reads a clone you already have with `--from <path>`), so there is nothing to clone by hand.
- **Several at once.** `--family <name>` and `--all` pick several. `npx @litfamily/litgravity extensions help` has the details, and `doctor` runs `check` and prints its summary.

Start a new conversation (or type `/skills reload`), and the skill answers as `/<id>`. [Install an extension by hand](#install-an-extension-by-hand) gives the four shell lines, the workspace-only version, and how to update and remove a copy.

## Install an extension by hand

The `extensions` command [above](#extensions) runs these same four steps.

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

The ten moved skills took their pinned engines (`office`, `diagram`, `readme`, `sciviz`, `motion`) with them, and `litgravity runtime` and the hook that held a film turn until its render passed went too. The agy copies in wjgoarxiv-skills carry their own engine installers, keep their own engine cache and run their checks as commands, so they need nothing from LitGravity's internals.

## What agy limits today, in detail

These are the facts of agy 1.4.3, probed on a real install. LitGravity works inside them and says so where it matters.

- **No blocking before a write.** agy's PreToolUse hook has to decide every call it sees; an empty answer counts as a denial, and an `allow` may lift your own approval prompts. So LitGravity leaves file writes and shell commands alone before they happen. A lit-plan turn in which anything outside `plans/` changed is told right after to name those files to you and leave them as they are, and prose that stacks negations or hedges is reported after it is written. The one hard stop is a child agent that could write during a lit-plan turn.
- **Headless runs cannot ask.** Whether an `agy -p` run may run a command or write a file depends on the account's agy permission settings (both were denied by default on 1.4.3, and both ran on 1.5.20 in the maintainer's setup). When one is denied, the denial ends the run with an empty answer (the JSON lists it under `denied_actions`). `read_file` inside the workspace works. The skills read first and report `BLOCKED` with the permission they need. For scripted use add allow rules to agy's settings or pass `--dangerously-skip-permissions`, at your own risk. Use a project-scope install (`--scope project`) when a headless run has to read the skill files, because a plugin whose real path lies outside the workspace was denied its `read_file` in the same probe.
- **Seeing images.** agy's model reads a PNG through `read_file`. Every look step in the visual skills relies on that, and it was proven with a picture whose only content was a word the prompt never mentioned.
- **Starter Quota.** Every model call counts against your account's quota, so tests and probes use `agy plugin validate` and `/hooks`, `/skills`, `/agents`, which cost nothing, and a build of LitGravity spends only a handful of real calls.
- **No compaction event, no slash-command folder, no MCP server from a plugin here.** `lit-handoff` writes `.litgravity/handoff/latest.md` and a new conversation is pointed at it. Skills are the commands (`/litgravity:<skill-id>`). `wikify` runs as script subcommands inside the skill.
- **No lsp tool.** The `lsp` and `lsp-setup` skills drive language checkers from the command line instead.
- **`/goal` and `run_workflow` (1.5.10).** agy's own `/goal` lives in the interactive prompt only, and a hook cannot type a slash command, so an armed plan goal is checked by LitGravity's Stop hook at every turn end (at most 7 seconds) and the reply hands you `/goal <cond>` to paste. `run_workflow` runs a Python script of agents (`agent`, `parallel`, `pipeline`, a model tier per agent, `workspace="branch"` for an isolated clone); `ultra-brainstorm` and `lit team` use it, and workflow agents cannot ask you anything.

## About the pictures

Every terminal picture on this page is LitGravity's own output, captured from a throwaway project: the status card, the installer, the hooks and the lit-adhd collector. None of them is a live agy session. The status card is drawn from recorded state files, and the installer ran against this repository's test double of agy.

The cover is drawn and animated brand artwork, with no agy session recorded in it. If your system asks for reduced motion, you see a still frame instead.
