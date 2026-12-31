#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';
import { install, update } from '../lib/install.mjs';
import { runAgentFileProject } from '../lib/agent-file.mjs';
import { runConfig } from '../lib/settings-command.mjs';
import { evidence, invite, prune, publicRead, sessions, workflowCheck, workflowStage } from '../lib/commands.mjs';
import { uninstall } from '../lib/uninstall.mjs';
import { doctor } from '../lib/doctor.mjs';
import { models } from '../lib/models.mjs';
import { list } from '../lib/list.mjs';
import { inbox } from '../lib/inbox.mjs';
import { why } from '../lib/why.mjs';
import { extensions, EXTENSION_HELP } from '../lib/extension-manager.mjs';
import { ternBar, ternFiles } from '../lib/tern-bar.mjs';
import { packageVersion, destState } from '../lib/bundle.mjs';
import { paths } from '../lib/paths.mjs';
import { agyVersion } from '../lib/agy.mjs';
import { checkUpdate } from '../lib/update-check.mjs';
import { printMark } from '../lib/mark.mjs';
import { openCards, plainDial } from '../lib/cards.mjs';
import { parse } from '../lib/args.mjs';
import { AGENT_POINTER, COMMAND, agentGuide } from '../lib/agent-guide.mjs';
import { printPath, runHost } from '../lib/host-run.mjs';

// The Tern line shows only where a file of Tern is.
const help = (env) => `LitGravity ${packageVersion()}: LitFamily workflows for Google's Antigravity CLI (agy)

Usage: litgravity <command> [options]

Are you an agent? Run ${COMMAND} install --agent and follow what it prints.

Commands
  install      Copy the plugin into agy's plugin folder (user scope by default) and validate it
  update       Asks the npm registry, then installs like install (keeps your settings); an older copy points to @latest
  doctor       Check install state, agy version, hooks, skills, agents and host tools
  status       Short version of doctor plus an update check
  models       List the models and efforts your agy offers
  list         Every skill with the words that reach it and its purpose, and where a moved skill went (--json for tools)
  why          why "<prompt>": the route the prompt hook would take, the rule that chose it and the runner-up
  inbox        Show, from the hooks' own state, what each start-work run here has parked and what an approval would run
  extensions   extensions list|check|install|update|remove|prune-backups|prune-versions: manage the LitFamily extensions in agy's
               skill folders (check first, move an old copy aside, copy, write a receipt). In a terminal install, update and remove
               show their plan and ask y/N; without a terminal they are a dry run until --yes.
               litgravity extensions help explains each verb${ternFiles(env).length ? `
  tern         tern install|remove|status: the LIT card and the status line inside agy's chats in the Tern app
               (asks y/N; a dry run without a terminal until --yes)` : ''}
  config       config: list every setting; config <key> <value>: change one (agentFile, autonomy, mark, look,
               motion, accent, appearance, spinner, club, style, autoUpdate, receiptGate, verifyNudge, autoHandoff, autoHandoffDefault, permissionMode; notice and attribution are host-no)
               config agentFile on|off: keep or remove the LitGravity rule in agy's global rules folder
               config autonomy [zero-touch|ask]: show or set how start-work runs (zero-touch: nobody is asked)
  evidence     Read-only view of criteria & evidence, helper lanes (with quiet warnings) and gates (--session ID, --json)
  prune        Read-only report on the memory and rule files agy loads here: token estimates, lines that restate
               the repo, an A/B/C check for the rest (--json, --root <dir>); changes no file
  sessions     The lit conversations of this folder that are alive or waiting, newest first, with run and goal (--json)
  invite       invite @<github-id>: record who invited you (this machine only; the card's club look); bare: the line to share
  public-read  public-read <https-url>: read one public page; a login wall, challenge or error is a STOP, never content
  workflow-check  Report agy's readiness for workflows and agents, one gate per line (--json); changes nothing
  workflow-stage  workflow-stage <main|research|loop> <stage> [--n N --total M --session ID]: move the card's map stage
  agent-file   agent-file project [--dir <path>]: write the LitGravity block into a repo's AGENTS.md
  uninstall    Remove the copies this installer wrote (both scopes unless --scope is given)
  path         Print the installed plugin folder
  run          run -- <agy args>: start agy after LitGravity is installed (--dry-run prints the command)
  help         This text

Options
  --dry-run        Show every destination and command; write nothing (--dry-run=true, =1 or =yes; any other value stops)
  --no-agent-file  install: skip the global rule file for this run (stored setting untouched)
  --yes, -y        Allow writes from a shell without a terminal (agents, CI)
  --scope <s>      user (default): ~/.gemini/config/plugins/litgravity, or project: ./.agents/plugins/litgravity
  --status-line    install: also set the LitGravity status line in agy's user settings (opt-in, user scope only);
                   install and update also add the icon font for round ends when none is here (macOS and Linux)
  --replace-status-line  install: replace a status line LitGravity did not write (saved first; uninstall puts it back)
  --auto-handoff <p>  install, update: the context percent (1-99) at which LitGravity writes a handoff note, or off; kept for every
                   project (the installer asks when you give none; a folder's own lit-handoff auto setting wins)
  --permission-mode <m>  install, update: safe (default), balanced or yolo: what LitGravity tells you about agy's
                   permissions (it writes no agy permission rule); --yolo is short for yolo; a re-install keeps the pick
  --agent          Print the install guide for coding agents and do nothing else
  --json           Machine-readable output (doctor, models, list, extensions list|check)
  --project        extensions: ./.agents/skills in this workspace instead of ~/.gemini/config/skills
  --from <path>    extensions install|update: use this wjgoarxiv-skills clone instead of LitGravity's own
  --family <name>, --all, --allow-shadow, --older-than <days>   see: litgravity extensions help
  --allow-downgrade  install: put this copy in place even when a newer LitGravity is installed
  --offline        Skip the npm update check
  --discard-modified  uninstall: also remove a copy edited after install
  --version        Print the version`;

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim());
  } finally {
    rl.close();
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--agent')) {
    process.stdout.write(`${agentGuide()}\n`);
    return 0;
  }
  const { command, args, flags, error, code: parseCode } = parse(argv);
  const env = process.env;
  const cwd = process.cwd();
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY && !env.CI);
  const print = (line) => process.stdout.write(`${line}\n`);
  const banner = () => {
    printMark(print, env);
    if (!interactive && !flags.json) print(AGENT_POINTER);
  };
  const tty = Boolean(process.stdout.isTTY);
  if (error) {
    print(`${error}\nRun ${COMMAND} help for every option.`);
    return parseCode ?? 2;
  }
  if (flags.version) {
    print(packageVersion());
    return 0;
  }
  if (flags.help || command === 'help') {
    if (command !== 'extensions') printMark(print, env);
    print(command === 'extensions' ? EXTENSION_HELP : help(env));
    return 0;
  }
  switch (command) {
    case 'install': {
      const cards = openCards({ env, flags });
      return install({ env, flags, interactive, ask: cards?.ask ?? ask, dial: cards?.dial ?? plainDial, cwd, print, banner, cards, tty });
    }
    case 'update': {
      const cards = openCards({ env, flags });
      return update({ env, flags, interactive, ask: cards?.ask ?? ask, dial: cards?.dial ?? plainDial, cwd, print, banner, cards, tty });
    }
    case 'uninstall': {
      const cards = openCards({ env, flags });
      return uninstall({ env, flags, interactive, ask: cards?.ask ?? ask, cwd, print, cards });
    }
    case 'path':
      return printPath({ env, cwd, print });
    case 'run':
      return runHost({ env, cwd, args, flags, print });
    case 'doctor':
      return doctor({ env, flags, cwd, print, banner, tty });
    case 'models':
      return models({ env, flags, print });
    case 'list':
      return list({ flags, print });
    case 'why':
      return why({ args, env, print });
    case 'inbox':
      return inbox({ env, cwd, flags, print });
    case 'extensions':
      return extensions({ env, args, flags, cwd, print, interactive, ask });
    case 'tern':
      return ternBar({ env, args, flags, print, interactive, ask });
    case 'config':
      return runConfig({ env, args, cwd, print });
    case 'prune':
      return prune({ env, cwd, flags, print });
    case 'sessions':
      return sessions({ env, cwd, flags, print });
    case 'invite':
      return invite({ env, args, print });
    case 'public-read':
      return publicRead({ args, flags, print });
    case 'workflow-check':
      return workflowCheck({ env, cwd, flags, print });
    case 'workflow-stage':
      return workflowStage({ env, cwd, args, flags, print });
    case 'evidence':
      return evidence({ env, cwd, flags, print });
    case 'agent-file':
      return runAgentFileProject({ env, args, cwd, flags, print });
    case 'status': {
      const p = paths(env, cwd);
      const user = destState(p.userPlugin);
      const project = destState(p.projectPlugin);
      const label = (st) => (st.state === 'absent' ? 'not installed' : `${st.state}${st.version ? ` ${st.version}` : ''}`);
      print(`LitGravity ${packageVersion()} · host ${agyVersion(env) ? `agy ${agyVersion(env)}` : 'agy not found'}`);
      print(`user scope ${label(user)} · project scope ${label(project)}`);
      if (!flags.offline) {
        const u = await checkUpdate(env);
        if (u.latest && u.latest !== packageVersion()) print(`update: ${u.latest} available (npx @litfamily/litgravity@latest install)`);
      }
      print('Run `npx @litfamily/litgravity doctor` for every check.');
      return 0;
    }
    default:
      print(`Unknown command: ${command}\n\n${help(env)}`);
      return 2;
  }
}

main().then((code) => { process.exitCode = code ?? 0; }, (err) => {
  process.stderr.write(`litgravity: ${err.message}\n`);
  process.exitCode = 1;
});
