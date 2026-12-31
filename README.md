<p align="center"><picture><source media="(prefers-reduced-motion: reduce)" srcset="./docs/assets/cover-motion-still.webp" /><source media="(prefers-reduced-motion: no-preference)" srcset="./docs/assets/cover-motion.webp" /><img src="./docs/assets/cover.webp" width="100%" alt="LitFamily cover: a terminal in a sunset look. LitGravity's round-cornered status card frames the screen with its stage map, plan gauge, skill pills, and context and quota gauges, a pixel LITFAMILY wordmark and a striped half-sunk sun fill the middle, the row of eight product names lights LITGRAVITY, and an agy prompt types a request at the bottom." /></picture></p>

<h1 align="center">LitGravity</h1>
<p align="center"><strong>Keep the work lit.</strong></p>

<p align="center">LitGravity is an add-on for Google's Antigravity CLI (<code>agy</code>). It makes agy check its own work before it says "done", and leaves a note so the next session starts where this one stopped.</p>

<p align="center">
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/v/@litfamily/litgravity?color=FF6337&amp;label=npm" alt="npm version" /></a>
<a href="https://www.npmjs.com/package/@litfamily/litgravity"><img src="https://img.shields.io/npm/dm/@litfamily/litgravity?color=D7F75B" alt="npm downloads per month" /></a>
<a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
<a href="https://github.com/wjgoarxiv/litgravity/stargazers"><img src="https://img.shields.io/github/stars/wjgoarxiv/litgravity?style=flat" alt="GitHub stars" /></a>
</p>

You ask agy for a feature. It writes the code and says it is finished, and a day later you find the tests
never ran. You open a new conversation and explain the whole project again.

With LitGravity you start the same request with `lit`. agy first writes down what "finished" means for this
task, adds a test that fails, makes it pass, and ends by telling you what it checked and what it could not.
When you stop, type `lit handoff`. agy saves a note, and the next conversation finds it and carries on.

<p align="center"><a href="#install"><img src="./docs/assets/readme/icon-book.svg" width="16" alt="" /> Install</a> &nbsp; <a href="#quick-start"><img src="./docs/assets/readme/icon-play.svg" width="16" alt="" /> Quick start</a> &nbsp; <a href="#what-you-can-see">What you can see</a> &nbsp; <a href="#what-agy-limits-today">agy limits</a> &nbsp; <a href="#check-update-remove"><img src="./docs/assets/readme/icon-shield.svg" width="16" alt="" /> Update &amp; remove</a> &nbsp; <a href="./docs/reference.md">Reference</a> &nbsp; <a href="./README_ko-KR.md">한국어</a></p>

<!-- demo-gif --><p align="center"><img src="./docs/assets/litgravity/demo-ignition.webp" width="960" alt="A silent loop of an agy session with LitGravity, in eight captioned steps. The prompt &quot;lit fix the --shout flag so it prints capitals, with a test&quot; makes the status card say lit-loop IGNITED and draw the PIN to RECORD map. The goal is set at criterion 0/1, then the agent asks a question and the card turns amber with YOUR TURN. After the answer, each evidence file ticks one more stop: the new test fails at RED and passes at GREEN, node greet.js --shout Ada prints HELLO, ADA!, and lit-verifier checks the criterion. The card ends with every stop ticked and DONE." /></p>

The loop above is one request in agy. The status card names the route and draws its map, turns amber when agy asks you something, and ticks one stop for each piece of evidence the work leaves behind.

<p align="center"><sub>The status card is LitGravity's own output; the agy screen around it is redrawn. The last scene is 20 seconds later.</sub></p>

## Install

You need Node.js 20 or newer, and the Antigravity CLI signed in once. Run this from any folder:

```bash
npx @litfamily/litgravity@latest install
```

The installer asks up to four short questions, five when the Tern terminal is on your computer, and shows every place it will write before it copies anything. They are: at what context percent to write a handoff note (a dial that starts at off; 40 is a good place to begin), whether to install, whether to add a short LitGravity rule file for agy, whether to add the extension pack, and whether to put the card into Tern. All but the first default to no, also the one that installs, so press `y` for the ones you want. Put `--status-line` at the end of the command to turn on the status card in the pictures below as well. If agy is open, quit it and start it again afterwards.

Want to look first? Add `--dry-run`, and it shows the same plan and writes nothing. The reference has [every install option](./docs/reference.md#install-in-detail), including one that installs for a single project.

If you would rather have a coding agent do it, paste it [this install prompt](./docs/reference.md#let-a-coding-agent-install-it). It shows you what would change and waits for your yes.

## Quick start

Open agy in a project and write your request the way you always do. Put `lit` at the start or at the end:

```text
lit fix the date parsing bug in src/dates.js, with a test
```

The reply opens with `🔥 LIT IGNITED · lit-loop`. agy writes a test that fails, fixes the bug, runs the test again, and ends by telling you what it checked and what it could not. If your project has a test command, the first reply also offers a goal; answer `yes` and you get a `/goal` line to paste, or leave it and the work goes on.

To pause a run, type `stop here`. When you are done for the day, type `lit handoff`, and agy saves what was decided and what comes next. The next conversation in that folder opens with the note. Next time, or whenever you lose the thread, type `lit now`, and agy tells you where things stand and what you have to do.

A prompt without `lit` runs as plain agy. There are two exceptions. A message that only asks where things stand, such as "What should I do now?", gets the `lit now` answer. And when a prompt fits a skill from an extension you installed, agy is told that the skill is there.

## What you can type

Most days `lit <task>` is all you need. For a bigger job, go step by step; each step leaves a file the next one reads.

| When you want to… | Type | What you get |
| --- | --- | --- |
| Get a task done and checked | `lit <task>` | A failing test, the fix, the check, and a short report |
| Think before building | `lit plan <task>` | A written plan in `plans/`, then a question asking for your approval |
| Let a plan run on its own | `yes` to that question | The whole plan worked through, then one report |
| Check a plan before or during a run | `lit crucible plans/<name>.md` | Before the run, the likely ways it fails and the row each sits in; during it, one answer: `CONTINUE`, `FIX` or `STOP` |
| Clear up a vague idea | `lit interview <idea>` | Questions until the goal is clear, then a saved spec |
| Have work reviewed | `lit review` | A review from five angles, problems first |
| Research a question | `lit research <question>` | An answer with its sources |
| Stop for now | `lit handoff` | Decisions and the next step, saved to a file |
| See where things stand | `lit now` | What is done, what is running, and what you do now. In a new conversation, a card of your recent ones |

[Every way to type `lit`](./docs/reference.md#every-way-to-type-lit) · [every setting](./docs/reference.md#settings-and-small-commands)

## What you can see

Every terminal picture here is drawn by LitGravity's own code, from made-up projects.

**While it works,** the status card sits under the prompt. It shows the stage you are in, the helpers running beside it, and how much context and quota is used. It turns amber when agy is waiting for you.

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/card-lanes.webp" width="860" alt="The status card with three helper lanes, lit-executor, qa-runner and lit-verifier, each running, two of them with a step count, under lit-loop at GREEN." /><br /><b>Status card</b> · a run with three helpers</td></tr>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/card-states.webp" width="860" alt="Two status cards stacked. The top one is amber with YOUR TURN in the corner, a question waiting and criterion 1/2. The bottom one has PIN, RED, GREEN, VERIFY, REVIEW and RECORD all ticked and DONE in the corner." /><br /><b>YOUR TURN and DONE</b> · it asked you something, then every stage ticked</td></tr>
</table>

**If you use the Tern app,** running `agy` there opens Tern's own chat, which has no place for the usual status card. LitGravity can put a card inside that chat. Above the input you see the stage, the plan and what waits for you; below it the model, the context, the limits and your last request. A list below Tern's side tabs shows all your agy chats, their helpers and which one waits for you. When the installer finds Tern on your Mac, Linux or Windows computer, it asks once whether to add the card, and the default is no. If you get Tern later, the next `install` or `update` asks. To do it by hand, run `npx @litfamily/litgravity tern install`, and `npx @litfamily/litgravity tern remove` to take it out. If you use WSL in Tern for Windows and Tern is installed inside WSL too, run the install command in WSL, and the card goes into both. [More about the card in Tern](./docs/reference.md#the-lit-card-in-tern)

**When a long run ends,** you get one report: what is done, what is blocked and why, what was skipped, and the line that puts your files back. The hook hands this text to the model, and the model repeats it to you.

<table>
<tr><td valign="top"><img src="./docs/assets/litgravity/showcase/run-end-report.webp" width="860" alt="The zero-touch end report: the plan has 3 of 4 rows done and row 4 left BLOCKED, two skipped steps listed with their refusal rule (git push and npm publish, neither ran), the restore point line with its restore.mjs command, and the closing line that nothing here waits for an answer." /><br /><b>start-work</b> · the report at the end of a run</td></tr>
</table>

**When you lost track,** type `lit now`. It says where the work stands and what you do now. In a new conversation it shows a short card of your recent ones, and `lit now detail` shows the full board. `lit adhd` is the same.

More screens: [the installer](./docs/reference.md#what-the-installer-looks-like), [the status card up close](./docs/reference.md#the-status-line), [a run that asks first](./docs/reference.md#what-the-run-shows), [the card of your recent conversations](./docs/reference.md#see-where-things-stand)

## Let it run while you are away

Write a plan with `lit plan <task>` and answer `yes`. LitGravity first saves a copy of your project files, then agy works through the plan without asking you anything. It is told to leave out pushes, tags, publishing, version bumps, secrets, writes outside the project, and commits on a branch the plan does not name. Those steps are listed in the report, ready for you to run yourself.

If you don't like the result, run the restore line from the report. It brings the saved files back, so copy anything you changed after the run first. The copy leaves out `.env` files, keys, `node_modules` and files over 5 MB. Without git, or when no copy can be saved, the run says so once, and collects the risky steps for you to approve.

If you would rather decide on those steps every time, run `npx @litfamily/litgravity config autonomy ask`. [How a run works](./docs/reference.md#a-start-work-run-that-finishes-while-you-are-away)

## What agy limits today

agy gives a plugin no safe way to stop a command or a file write before it happens. The list of steps to leave out is an instruction the model follows, and the saved copy is your safety net. If a project holds something you cannot afford to lose, stay nearby or keep a backup.

A plugin also cannot shorten a long conversation or type for you. When one gets long, start a new conversation in the same folder and it opens with the latest note. In scripts, `agy -p` may be refused a command or a write by your account's permission settings, and that ends the run. LitGravity has not been tested in the Antigravity editor, on the web or on a phone.

[All the limits, with what was checked](./docs/reference.md#what-agy-limits-today-in-detail)

## Extensions

Slides, Word reports, Excel sheets, figures, web pages, short films and 3D scenes come from 17 extra skills on the [wjgoarxiv-skills](https://github.com/wjgoarxiv/wjgoarxiv-skills) shelf. You don't have to set anything up: type `lit deck` and your topic, agy asks once whether to install the skill, and after your `y` it installs it and makes the deck. The seven 3D skills have no `lit` word; add them with the pack's y/N at the end of `install`, or with `npx @litfamily/litgravity extensions install --family 3dscenes`.

<table>
<tr>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/deck-themes.webp" width="210" alt="The same Korean deck about a logistics platform in four tonalities: a dark night cover with an amber year, a navy cover with four KPI figures, a cobalt cover on cream, and a teal cover; below each, the matching chart slide with a native bar chart of monthly shipments, two bullet takeaways and a data table." /><br /><code>lit-pptx</code></td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/pid-reactor-feed.webp" width="210" alt="P&amp;ID of a reactor feed train with the equipment drawn in its real shape: feed tank TK-101, pump P-101, heater E-101, stirred reactor R-101, control valves TV-201 and LV-101, relief valve PSV-101, a legend and a title block." /><br /><code>lit-schematic</code> · pack example</td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/3d-lab-rig.webp" width="210" alt="Photoreal render of a gas hydrate lab rig: a red gas cylinder, a bench with a syringe pump, a gas chromatograph and a view cell in a glass water bath, and a chiller joined to the bath by two black hoses." /><br /><code>3d-plant</code> · from a P&amp;ID, pack example</td>
<td width="25%" valign="top"><img src="./docs/assets/litgravity/showcase/motion-film.webp" width="210" alt="Four frames of a 12-second film in one dark house style: a ring drawing on beside the Korean line 작게 시작해서 끝까지, a bar chart beside One clock for every frame, a line through points beside 한 화면에 한 가지 생각, and a grid of teal and amber tiles over Same house, every film." /><br /><code>lit-typographic-motion</code></td>
</tr>
</table>

| Family | What it makes | Skills |
| --- | --- | --- |
| `decks` | PowerPoint decks | `lit-pptx` |
| `documents` | Word reports, proposals and manuscripts | `lit-docx` |
| `sheets` | Excel workbooks with live formulas | `lit-xlsx` |
| `figures` | Diagrams, P&IDs and cutaways, journal figures | `lit-diagram-drawer`, `lit-schematic`, `lit-scientific-visualization` |
| `design` | Web pages, and a visual check of a finished one | `frontend-ui-ux`, `visual-qa` |
| `video-covers` | Short films and README covers | `lit-typographic-motion`, `readme-studio` |
| `3dscenes` | 3D scenes, renders and web viewers (rendering needs Blender, which is not installed) | `3d-director`, `3d-build`, `3d-lookdev`, `3d-assets`, `3d-web`, `3d-review`, `3d-plant` |

[Installing by hand, updating and removing them](./docs/reference.md#extensions)

## Check, update, remove

```bash
npx @litfamily/litgravity@latest doctor      # is everything in place?
npx @litfamily/litgravity@latest update      # get the newest release
npx @litfamily/litgravity@latest uninstall   # take out what LitGravity added
```

A healthy `doctor` ends in `LitGravity: ready`. A new conversation tells agy when a newer release is out, but it never installs one, so run `update` yourself. `uninstall` leaves the plans and notes in your projects where they are.

## Learn more

| Page | What it covers |
| --- | --- |
| [Install, in detail](./docs/reference.md#install-in-detail) | Every option, where files go, one project only |
| [Every command and what it may write](./docs/reference.md#every-command-and-what-it-may-write) | The commands, and what each part leaves on disk |
| [What you get](./docs/reference.md#what-you-get) | The 43 skills, 11 agents and 6 hooks |
| [How a lit turn runs](./docs/reference.md#how-a-lit-turn-runs) | What each hook does, with diagrams |
| [Autopilot and parking](./docs/reference.md#autopilot-and-parking) | Long runs, skipped steps and the answers that settle them |
| [Release history](./CHANGELOG.md) | What changed per version |

## LitFamily

LitGravity is one of eight. Each LitFamily product is made for its own coding agent and works on its own, so install only the one you use: [LitClaude](https://github.com/wjgoarxiv/litclaude), [LitHermes](https://github.com/wjgoarxiv/lithermes), [LitCodex](https://github.com/wjgoarxiv/litcodex), [LitOpenCode](https://github.com/wjgoarxiv/litopencode), [LitGrok](https://github.com/wjgoarxiv/litgrok), [LitMuse](https://github.com/wjgoarxiv/litmuse), LitGravity and [LitPi](https://github.com/wjgoarxiv/litpi) (for pi and oh-my-pi). The [LitFamily page](https://github.com/wjgoarxiv/litfamily) shows them side by side.

LitGravity is released under the [MIT license](./LICENSE). The LitGravity and LitFamily names and logos are covered by the [trademark policy](./TRADEMARK.md).
