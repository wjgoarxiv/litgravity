<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><source media="(prefers-reduced-motion: no-preference)" srcset="./docs/assets/cover-motion.webp" /><img src="./docs/assets/cover.webp" width="100%" alt="LitFamily cover: a terminal in a sunset look. LitGravity's round-cornered status card frames the screen with its stage map, plan gauge, skill pills, and context and quota gauges, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights LITGRAVITY, and an agy prompt types a request at the bottom." /></picture></p>

<h1 align="center">LitGravity</h1>
<p align="center"><strong>Keep the work lit.</strong></p>

<p align="center">LitGravity is an add-on for the Antigravity CLI (<code>agy</code>), Google's coding agent for the terminal. Write <code>lit</code> before a request, and agy tests its work and tells you what it checked. Before it runs a plan, your project files are saved.</p>

## Install

```bash
npx @litfamily/litgravity@latest install
```

Run it once, from any folder. You need Node.js 20 or newer, and the Antigravity CLI, signed in once.

- **Look first:** `npx @litfamily/litgravity@latest install --dry-run` prints the plan and writes nothing.
- **Take it out:** `npx @litfamily/litgravity@latest uninstall` removes what LitGravity added to agy.

**Then do this:**

1. **Press `y` at the question "Install".** Enter means **No** there, and then nothing is installed. One question comes
   before it: how full a chat may get before agy writes a handoff note. Enter leaves that as it is, which is off at first.
2. Answer up to three more questions. Enter means **No** to each: a short rule file for agy, 17 extra skills, and a card for
   the Tern app if you have it. On macOS and Linux the installer adds a small icon font without asking, if you have none.
3. Quit agy and start it again. agy loads the add-on by itself, so there is nothing to approve.
4. Open a project and put `lit` in front of your next request.

**Would you like the status card** from the pictures below? It is off until you ask for it. Add `--status-line` to the end of
the install line.

[Each question and what Enter does](./docs/reference.md#install-questions) ·
[every switch](./docs/reference.md#install-switches) ·
[each place LitGravity writes to](./docs/reference.md#every-command-and-what-it-may-write)

You can also hand the job to a coding agent with [this prompt](./docs/reference.md#let-a-coding-agent-install-it). It shows
you what would change and waits for your yes.

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/v/@litfamily/litgravity?color=FF6337&amp;label=npm" alt="npm version" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/dm/@litfamily/litgravity?color=D7F75B" alt="npm downloads per month" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litgravity/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litgravity?style=flat" alt="GitHub stars" /></a>
</p>

<p align="center"><a href="#install"><img src="./docs/assets/readme/icon-book.svg" width="16" alt="" /> Install</a> &nbsp; <a href="#what-you-can-see">What you can see</a> &nbsp; <a href="#quick-start"><img src="./docs/assets/readme/icon-play.svg" width="16" alt="" /> Quick start</a> &nbsp; <a href="#what-agy-limits-today">Limits</a> &nbsp; <a href="#check-update-remove"><img src="./docs/assets/readme/icon-shield.svg" width="16" alt="" /> Update &amp; remove</a> &nbsp; <a href="./docs/reference.md">Reference</a> &nbsp; <a href="./README_ko-KR.md">한국어</a></p>

## What you can see

**Before.** You ask agy for a feature. It writes the code and says it is finished, and a day later you find that the tests
never ran. You open a new conversation and explain the whole project again.

**With `lit`.** You send the same request with one word in front. agy first writes down what "finished" means for this task.
It adds a test that fails, changes the code, and runs the test again. The reply ends with what agy checked and what it could
not check.

Here is one whole request. The status card under the prompt names the way of working and draws its stages. It turns amber when
agy asks you something, and ticks one stage for each check that is done:

<!-- demo-gif --><p align="center"><img src="./docs/assets/litgravity/demo-ignition.webp" width="960" alt="A silent loop of an agy session with LitGravity, in eight captioned steps. The prompt &quot;lit fix the --shout flag so it prints capitals, with a test&quot; makes the status card say lit-loop IGNITED and draw the PIN to RECORD map. The goal is set at criterion 0/1, then the agent asks a question and the card turns amber with YOUR TURN. After the answer, each evidence file ticks one more stop: the new test fails at RED and passes at GREEN, node greet.js --shout Ada prints HELLO, ADA!, and lit-verifier checks the criterion. The card ends with every stop ticked and DONE." /></p>

<p align="center"><sub>The film shows an earlier release with the card switched on (<code>--status-line</code>). The card is LitGravity's own output. The agy screen around it is redrawn, and the last scene is 20 seconds later.</sub></p>

## Quick start

Open agy in a project and write your request the way you always do, with `lit` at the start or at the end:

```text
lit fix the date parsing bug in src/dates.js, with a test
```

The reply opens with `🔥 LIT IGNITED · lit-loop` and ends with a short report. If your project has a test command, the first
reply also offers a goal. Answer `yes` and you get a `/goal` line to paste. Leave it, and the work goes on.

<a id="what-you-can-type"></a>

Most days this is all you need. These are the other words worth knowing:

| Type this | What you get |
| --- | --- |
| `lit plan <task>` | A written plan in `plans/`, then a question. Answer `yes` and the plan runs |
| `lit review` | A review from five angles, problems first |
| `lit research <question>` | An answer with its sources |
| `lit handoff` | What was decided and what comes next, saved to a file |
| `lit now` | Where things stand and what you have to do |
| `stop here` | The work pauses. `lit resume` wakes a plan, and `lit cancel` ends it |

A prompt without `lit` runs as plain agy. There are two exceptions. Ask only "What should I do now?" and you get the `lit now`
answer. And if you installed one of the [extensions](#extensions), agy is told when it fits your request.

[Every way to type `lit`](./docs/reference.md#every-way-to-type-lit) ·
[every setting](./docs/reference.md#settings-and-small-commands)

## What it is good at

<a id="let-it-run-while-you-are-away"></a>

### Let a plan run, with your files saved first

Type `lit plan <task>`, read the plan, and answer `yes`. LitGravity first saves a copy of your project files. Then agy works
through the plan row by row, and LitGravity asks you nothing on the way.

Some steps should wait for you: a push, a tag, publishing, a new version number, secrets, and writing outside the project. agy
is told to leave these out and write them down. At the end you get one report. In this one, three of four rows are done, and
the release is left for you:

<p align="center"><img src="./docs/assets/litgravity/showcase/run-end-report.webp" width="820" alt="The zero-touch end report: the plan has 3 of 4 rows done and row 4 left BLOCKED, two skipped steps listed with their refusal rule (git push and npm publish, neither ran), the restore point line with its restore.mjs command, and the closing line that nothing here waits for an answer." /></p>

<p align="center"><sub>agy does not show a script's text to you. LitGravity hands the model this report, and the model repeats it.</sub></p>

If you do not like the result, paste the restore line of the report into a terminal. It puts the saved files back as they were
when the run began. What it replaces is kept in `.litgravity/restored-over/`.

Know this before you walk away:

- **The list of steps to leave out is an instruction.** agy gives an add-on no safe way to stop a command before it runs, so
  the model could still run one. The saved copy brings back files. It cannot take back a push.
- The copy needs Git. If none can be saved, the run says so once and collects the risky steps for you to approve.
- agy's own permission questions can still appear, and one of them can hold the run until you answer.
- The run commits only when the plan has the line `Run charter: commit on <branch> in <repo>`. This too is an instruction.
- Changed a file after the run? Copy it somewhere else before you restore, because it goes back to the saved version too.

Would you rather decide on those steps every time? Run `npx @litfamily/litgravity@latest config autonomy ask`.
[How a run works](./docs/reference.md#a-start-work-run-that-finishes-while-you-are-away)

### Stop today, go on tomorrow

Type `lit handoff` before you stop. agy writes down what was decided and what comes next. The next conversation you open in that
folder within three days starts with the note. If you forget, there is still a shorter one, because LitGravity saves the last
state after each turn of a `lit` conversation.

This also helps when a chat gets long. An add-on cannot shorten a conversation in agy, so you open a new one, and it starts from
the note. agy can also write the full note by itself when the chat is, say, 40% full. Choose the number at install, or later
with `npx @litfamily/litgravity@latest config autoHandoffDefault 40`. This needs the [status card](#see-whose-turn-it-is)
switched on, because agy tells only its status line how full a chat is.

Lost the thread? `lit now` tells you where things stand and what you have to do. In a new conversation it shows a short card of
your recent ones, and `lit now detail` shows the full board.
[What the card looks like](./docs/reference.md#see-where-things-stand)

### See whose turn it is

The status card sits under agy's prompt. It shows the stage, the next step, the helpers at work, how full the chat is, and how
much of your quota is used when agy reports it. The amber card waits for you, and the one below it is finished:

<p align="center"><img src="./docs/assets/litgravity/showcase/card-states.webp" width="820" alt="Two status cards stacked. The top one is amber with YOUR TURN in the corner, a question waiting and criterion 1/2. The bottom one has PIN, RED, GREEN, VERIFY, REVIEW and RECORD all ticked and DONE in the corner." /></p>

When agy sends out helpers, each one gets its own line:

<p align="center"><img src="./docs/assets/litgravity/showcase/card-lanes.webp" width="820" alt="The status card with three helper lanes, lit-executor, qa-runner and lit-verifier, each running, two of them with a step count, under lit-loop at GREEN." /></p>

The card is part of the install only with `--status-line`. It needs a dark terminal with 256 colours, 60 columns and 20 rows.
Anywhere else you get one row with the main facts, and macOS Terminal.app starts with that row too.
[More about the card](./docs/reference.md#the-status-line)

<p align="center"><sub>The terminal pictures are drawn by LitGravity's own code, from made-up projects and an earlier release. None is a recording of a real agy session.</sub></p>

## It also does this

- **Finds the weak spots of a plan.** `lit crucible plans/<name>.md` lists the likely ways it fails and the row each sits in.
  Once the run is under way, it answers `CONTINUE`, `FIX` or `STOP`.
- **Clears up a vague idea.** `lit interview <idea>` asks questions until the goal is clear, and saves what you agreed on.
- **Collects ideas.** `lit brainstorm <question>` gives you many options, scored and cut to a short list.
- **Smooths stiff text.** `lit humanize` reworks Korean or English prose and keeps the facts.

[All 43 skills, 11 agents and 6 hooks](./docs/reference.md#what-you-get) ·
[the installer's screens](./docs/reference.md#what-the-installer-looks-like) ·
[a run that asks first](./docs/reference.md#what-the-run-shows)

### Extensions

17 extra skills make slides, documents, pictures, films and 3D scenes. They come from
[wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills) in seven families. Type `lit deck` and your topic, and agy asks
once whether to install the skill. After your `y` it installs it and makes the deck.

<p align="center"><img src="./docs/assets/litgravity/showcase/deck-themes.webp" width="820" alt="The same Korean deck about a logistics platform in four tonalities: a dark night cover with an amber year, a navy cover with four KPI figures, a cobalt cover on cream, and a teal cover; below each, the matching chart slide with a native bar chart of monthly shipments, two bullet takeaways and a data table." /></p>

<p align="center"><img src="./docs/assets/litgravity/showcase/pid-reactor-feed.webp" width="265" alt="P&amp;ID of a reactor feed train with the equipment drawn in its real shape: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend and a title block." /> <img src="./docs/assets/litgravity/showcase/3d-lab-rig.webp" width="265" alt="Photoreal render of a gas hydrate lab rig: a red gas cylinder, a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, and a chiller joined to the bath by two black hoses." /> <img src="./docs/assets/litgravity/showcase/motion-film.webp" width="265" alt="Four frames of a 12-second film in one dark house style: a ring drawing on beside the Korean line 작게 시작해서 끝까지, a bar chart beside One clock for every frame, a line through points beside 한 화면에 한 가지 생각, and a grid of teal and amber tiles over Same house, every film." /><br /><sub>One deck in four styles from <code>lit-pptx</code>, a plant drawing from <code>lit-schematic</code>, a 3D render that <code>3d-plant</code> made from such a drawing, and a film from <code>lit-typographic-motion</code>. The drawing and the render are examples from the pack.</sub></p>

| Family | What it makes |
| --- | --- |
| `decks` | PowerPoint decks |
| `documents` | Word reports, proposals and manuscripts |
| `sheets` | Excel workbooks with live formulas |
| `figures` | Diagrams, plant drawings (P&IDs) and plots of your data |
| `design` | Web pages, and a visual check of a finished one |
| `video-covers` | Short films and README covers |
| `3dscenes` | 3D scenes, renders and web viewers. Rendering needs Blender, which you install yourself |

The 3D skills have no `lit` word. Say yes to the extensions at install, or run
`npx @litfamily/litgravity@latest extensions install --family 3dscenes`.
[Every skill by name, installing by hand, updating, removing](./docs/reference.md#extensions)

### If you use the Tern app

[Tern](https://docs.stencil.so/tern/) is a terminal app that opens `agy` in a chat window of its own. That window has no place
for agy's status line, so LitGravity can put its card inside the chat. Above the input you see the stage, the plan and what waits
for you. Below it are the model, the context, the limits and your last request. A list under Tern's side tabs shows all your agy
chats and what the waiting ones ask.

The installer asks about this when it finds Tern on macOS, Linux or Windows. You can also run
`npx @litfamily/litgravity@latest tern install`, and `npx @litfamily/litgravity@latest tern remove` to take it out.
[The card in Tern, also with WSL](./docs/reference.md#the-lit-card-in-tern)

<a id="what-agy-limits-today"></a>

## Limits

- **agy can still be wrong.** LitGravity makes it test and report. Read the report before you rely on the work.
- **LitGravity cannot stop a command or a file write before it happens.** If your project holds something you cannot afford to
  lose, or a push would do harm, stay nearby and keep a backup.
- **The saved copy leaves some files out:** `.env` files, keys, `node_modules` and files over 5 MB. In a project over 500 MB or
  50,000 files it also leaves out the largest folders. The run names them, because changes in there cannot be undone.
- **The model passes on what LitGravity says.** The report and the `lit now` answer reach you in agy's own reply.
- **Scripts can end early.** Your account's permission settings may refuse `agy -p` a command or a write, and that ends the run.
- **It is made for the terminal.** LitGravity has not been tested in the Antigravity editor, on the web or on a phone.

[All the limits, with what was checked](./docs/reference.md#what-agy-limits-today-in-detail)

## Check, update, remove

```bash
npx @litfamily/litgravity@latest doctor
```

A healthy `doctor` ends in `LitGravity: ready`. To get a new release, run `npx @litfamily/litgravity@latest update` and press `y`
at "Install" again. A new conversation tells agy when one is out, and you decide when to get it. To take LitGravity out, run
`npx @litfamily/litgravity@latest uninstall` and answer `y`. The plans and notes in your projects stay where they are.

## Learn more

| Page | What it covers |
| --- | --- |
| [Install, in detail](./docs/reference.md#install-in-detail) | Every question and switch, where files go, one project only |
| [Every command and what it may write](./docs/reference.md#every-command-and-what-it-may-write) | The commands, and what each part leaves on disk |
| [How a lit turn runs](./docs/reference.md#how-a-lit-turn-runs) | What each hook does, with diagrams |
| [Autopilot and parking](./docs/reference.md#autopilot-and-parking) | Long runs, skipped steps and the answers that settle them |
| [Release history](./CHANGELOG.md) | What changed per version |

## LitFamily

LitGravity is one of eight. Each LitFamily product is made for its own coding agent and works on its own, so install only the one
you use: [LitClaude](https://github.com/wjgoarxiv/litclaude), [LitHermes](https://github.com/wjgoarxiv/lithermes),
[LitCodex](https://github.com/wjgoarxiv/litcodex), [LitOpenCode](https://github.com/wjgoarxiv/litopencode),
[LitGrok](https://github.com/wjgoarxiv/litgrok), [LitMuse](https://github.com/wjgoarxiv/litmuse), LitGravity and
[LitPi](https://github.com/wjgoarxiv/litpi) (for pi and oh-my-pi). The [LitFamily page](https://github.com/wjgoarxiv/litfamily)
shows them side by side.

If LitGravity saves you from explaining the same project twice, a star on GitHub helps other agy users find it. Questions and bug
reports go to the [issues page](https://github.com/wjgoarxiv/litgravity/issues).

LitGravity is released under the [MIT license](./LICENSE). It is an independent project and is not affiliated with or endorsed by
Google. The LitGravity and LitFamily names and logos are covered by the [trademark policy](./TRADEMARK.md).
