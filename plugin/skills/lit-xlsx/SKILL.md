---
name: lit-xlsx
description: "Excel workbooks (.xlsx) with live formulas, recalculated, audited and rendered before hand-over. A LitFamily extension in wjgoarxiv-skills: this stub loads the installed copy, or gives the agy install line."
---

# lit-xlsx: a LitFamily extension in wjgoarxiv-skills

lit-xlsx builds, fixes and checks Excel workbooks (financial models, budgets with scenarios, report tables, KPI dashboards, CSV imports and edits to an existing file) with live formulas, then recalculates them in LibreOffice, audits the formulas and looks at a PNG of every sheet before hand-over. It is a LitFamily extension, and the whole skill folder lives in the separate wjgoarxiv-skills repository at `variants/litgravity/lit-xlsx/`, a copy written for agy, so a LitGravity install stays small and anyone who wants a workbook copies in this one folder.

This file keeps the id. `lit xlsx …`, `lit lit-xlsx …`, and `/litgravity:lit-xlsx` land here, and the steps below take it from there.

## Install it in agy

The user never types a command. With no installed copy, ask one question and do the rest yourself.

1. Ask once, in the user's language, with `ask_question` (a typed y/N if it is missing): what `lit-xlsx` adds (Excel workbooks with live formulas), that it is copied from wjgoarxiv-skills (https://github.com/wjgoarxiv/wjgoarxiv-skills) into `~/.gemini/config/skills/lit-xlsx`, and `[y/N]`, No by default. Several missing extensions: ask once for all of them. Run `npx @litfamily/litgravity extensions install lit-xlsx --dry-run` first (it writes nothing and never waits): a `move` line means an old copy goes whole into `~/.gemini/extension-backups/` (nothing is deleted), so say so; a `STOP` line goes to the user as printed. Never add `--allow-shadow` without asking.
2. Only an explicit yes counts: run `npx @litfamily/litgravity extensions install lit-xlsx --yes` yourself (`--project` for one workspace) and show its output. On a failure show the error with one way forward, and never call it installed.
3. Then carry on: `read_file` the installed `SKILL.md` (`~/.gemini/config/skills/lit-xlsx/SKILL.md` with the home folder written out, `.agents/skills/lit-xlsx/SKILL.md` for `--project`) and follow it. If that read is refused, say in one line that a new conversation or `/skills reload` is needed.
4. On no, or an answer that is not a clear yes: install nothing, do not ask again in this conversation, and keep the rules below (no stand-in).

### By hand (fallback)

The same steps by hand, if a terminal is the better route. wjgoarxiv-skills is public at https://github.com/wjgoarxiv/wjgoarxiv-skills. Clone it (`git clone https://github.com/wjgoarxiv/wjgoarxiv-skills`), then paste these four lines one at a time (zsh or bash) in the workspace you use agy in. They put the skill in agy's user skills, which every workspace sees:

```bash
find .agents/skills _agents/skills ~/.gemini/config/skills ~/.gemini/skills -maxdepth 2 -name SKILL.md -exec grep -l -E '^name: *"?lit-xlsx"? *$' {} + 2>/dev/null
if [ -e ~/.gemini/config/skills/lit-xlsx ] || [ -L ~/.gemini/config/skills/lit-xlsx ]; then b=~/.gemini/extension-backups/$(date +%Y%m%d-%H%M%S); mkdir -p "$b" && mv ~/.gemini/config/skills/lit-xlsx "$b/" && echo "moved to $b/lit-xlsx"; fi
mkdir -p ~/.gemini/config/skills && [ ! -e ~/.gemini/config/skills/lit-xlsx ] && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/lit-xlsx" ~/.gemini/config/skills/lit-xlsx
printf '{"id":"%s","source":"%s","variant":"litgravity","installed_at":"%s"}\n' lit-xlsx "<path to your wjgoarxiv-skills clone>/variants/litgravity/lit-xlsx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > ~/.gemini/config/skills/lit-xlsx/.litfamily-extension.json
```

Line one only looks: it prints every `SKILL.md` named lit-xlsx that agy could load, and nothing when there is none. agy keeps one same-name skill without a word, a workspace copy first, so move any other one it names aside too. Line two moves an existing copy whole into a dated folder under `~/.gemini/extension-backups/`, which agy never loads; line three copies into the emptied place; line four writes the receipt `.litfamily-extension.json` inside the copy.

For one workspace only, run line one, then these three in the workspace root:

```bash
if [ -e .agents/skills/lit-xlsx ] || [ -L .agents/skills/lit-xlsx ]; then b=~/.gemini/extension-backups/$(date +%Y%m%d-%H%M%S)-project; mkdir -p "$b" && mv .agents/skills/lit-xlsx "$b/" && echo "moved to $b/lit-xlsx"; fi
mkdir -p .agents/skills && [ ! -e .agents/skills/lit-xlsx ] && cp -R "<path to your wjgoarxiv-skills clone>/variants/litgravity/lit-xlsx" .agents/skills/lit-xlsx
printf '{"id":"%s","source":"%s","variant":"litgravity","installed_at":"%s"}\n' lit-xlsx "<path to your wjgoarxiv-skills clone>/variants/litgravity/lit-xlsx" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > .agents/skills/lit-xlsx/.litfamily-extension.json
```

The folder is the whole skill, with its own scripts, references and templates. Start a new conversation, or type `/skills reload`; the skill then answers as `/lit-xlsx`, and `lit` prompts that reach this stub hand over to it. To update it, run the same lines again: the old copy moves to a new dated backup and the receipt is rewritten. To remove it, run the second line alone. Nothing is deleted; clear old backups out of `~/.gemini/extension-backups/` when you no longer need them. The LitGravity installer writes only its own plugin folder, so upgrading or removing LitGravity leaves the copy alone, and the names never clash: this stub is `litgravity:lit-xlsx`, the copy is `lit-xlsx`.

## When this stub is read

1. Look for the installed copy with `read_file`: first `.agents/skills/lit-xlsx/SKILL.md` in the workspace, then `~/.gemini/config/skills/lit-xlsx/SKILL.md`, the order agy loads them.
2. **Found.** Read it and follow it for this task; its folder is the root for every relative path it names. It was written for agy and needs no LitGravity hook: every check it names is a command it tells you to run.
3. **Not found, asked directly.** Ask the one y/N from "Install it in agy"; on a yes, install it and go on from its step 3. On no, or an unclear answer, reply in a few lines: what lit-xlsx did, that it is a LitFamily extension now, kept in wjgoarxiv-skills (`variants/litgravity/lit-xlsx/`), the `extensions install` command (the by-hand lines above are the fallback), and that you made nothing yet. Do not produce the .xlsx another way in its place (openpyxl, pandas, a CSV renamed).
4. **Not found, inside a workflow.** Inside a lit workflow (lit-loop, litwork, start-work, review-work) that reached this skill, write `lit-xlsx not installed` once in the ledger and ask the one y/N above once (a yes installs it and the work goes on) and give the command in the reply, finish the parts that need no workbook, and mark the part that needs it BLOCKED, not done.

## Hard stops

- Give the by-hand lines with the placeholder; never a path from this machine.
- Never say a workbook exists unless the installed copy made it and you looked at the result.
- A headless run (`agy -p`) has nobody to answer: ask nothing, install nothing, give the one command and stop.
