// What a coding agent reads before it installs LitGravity for someone. Text only: printing it reads no file and needs no
// host. test/agent-guide.test.mjs binds it to the parser, to the questions install asks and to both reference prompts.
import { CAPS } from '../plugin/hud/glyphs.mjs';
import { ICON_FONT } from './icon-font.mjs';
import { PACK_IDS } from '../plugin/hooks/lib/extensions.mjs';

export const COMMAND = 'npx --yes @litfamily/litgravity@latest';
export const PACK_SOURCE = 'github.com/wjgoarxiv/wjgoarxiv-skills';
export const PACK_COMMAND = `${COMMAND} extensions install --all --yes`;
export const TERN_COMMAND = `${COMMAND} tern install --yes`;
export const AGENT_POINTER = `Agent? See ${COMMAND} install --agent.`;

/** The questions for the user. `title` is the name of the same question on install's own cards, where it has one. */
export const QUESTIONS = Object.freeze([
  { title: 'Install', flags: [], line: 'Keep every default? Default: yes, the install line of step 4 as it stands.' },
  { title: 'Scope', flags: ['--scope', '--status-line'], line: 'Where should LitGravity work? Default: in every project. For one project: run every command in that folder with --scope project and leave out --status-line.' },
  { title: 'Global rule', flags: ['--no-agent-file'], line: "Add LitGravity's short rule file to agy's rules folder? Default: yes. For no: add --no-agent-file to every install and update command below." },
  { title: 'Rule later', flags: [], line: `For good, your user can choose it later with ${COMMAND} config agentFile off` },
  { title: 'Status line', flags: ['--status-line', '--replace-status-line'], line: "The status line under agy's prompt is the part of LitGravity your user sees, and round ends show there. It is on only with --status-line, so ask. Default here: yes. For no: leave out --status-line. If agy already shows another status line, the preview stops and says so; your user then chooses between leaving out --status-line and adding --replace-status-line, which saves the old one for uninstall to put back." },
  { title: 'Auto handoff', flags: ['--auto-handoff'], line: 'When the chat fills up, LitGravity can write a handoff note, and you then open a fresh conversation (agy lets no plugin compact one). At how much context, 1 to 99? Default: off; 40 is a good start. For a number: add --auto-handoff <percent> to every install and update command below. It is saved for every project and your user can change it later with `config autoHandoffDefault <1-99|off>`.' },
  { title: 'Extensions', flags: ['--all', '--yes'], line: `Add the ${PACK_IDS.length} LitFamily extensions (skills that make decks, documents, workbooks, figures, web interfaces, covers and films, and 3D scenes) from ${PACK_SOURCE}? Default: no. No answer, or "keep every default", means no: install nothing and say nothing more about it. Your yes to step 3 or to LitGravity's own --yes is not a yes to this. Rendering 3D scenes needs Blender, which it does not install. Only on an explicit yes, and only once step 4 has finished, run: ${PACK_COMMAND}` },
  { title: 'Tern', flags: ['--yes'], line: `Only if your user has the Tern app: add the LIT card and the status line, which stand inside each agy chat in Tern and show its state, stages, plan, helpers, model and last request? Default: no. LitGravity's own --yes is not a yes to this. Only on an explicit yes, and only once step 4 has finished, run: ${TERN_COMMAND}` },
]);

/** The whole guide, without the last newline. */
export function agentGuide() {
  return [
    'LitGravity install guide for coding agents',
    '',
    'If you are a coding agent and your user asked you to install LitGravity, follow these steps. They are written for your user to read too.',
    '',
    '1. Preview',
    `   ${COMMAND} install --dry-run --status-line`,
    '   Show your user what it would change. It needs Node.js 20 or newer and the Antigravity CLI (agy) on PATH. A preview that ends with FAIL has changed nothing.',
    '',
    '2. Ask',
    ...QUESTIONS.map((q) => `   - ${q.line}`),
    '',
    '3. Wait',
    `   Wait for your user's yes. Use only this package; add no other source, except the pack from ${PACK_SOURCE} after your user's explicit yes to its question, and do not approve hooks, trust or sign-in for your user.`,
    '',
    '4. Install',
    `   ${COMMAND} install --yes --status-line`,
    `   The install also adds one icon font, ${ICON_FONT.files[0].name} with its licence file (Nerd Fonts ${ICON_FONT.release}, symbols only), to ~/Library/Fonts on macOS or ~/.local/share/fonts on Linux ($XDG_DATA_HOME/fonts when that is set), with no question and only when no icon font is here. It comes from the official Nerd Fonts release with its SHA-256 checked. On Windows it adds nothing. If the download fails, the install prints one line about it and still succeeds.`,
    '',
    '5. Update, another day',
    `   ${COMMAND} update --yes`,
    '',
    '6. Check',
    `   ${COMMAND} doctor`,
    '   It passes when its last line starts with "LitGravity: ready". The install must also print a line that starts with ROUND_ENDS:. If a step fails, show your user the lines and stop.',
    '',
    '7. Rounded ends',
    `   Show your user this and ask if both ends are round: ${CAPS[0]} LIT ${CAPS[1]}`,
    "   If your user sees boxes there, the terminal is not using the font: your user sets the terminal's own font to a full Nerd Font, or adds the symbols font as a fallback font (iTerm2: Non-ASCII Font; VS Code: terminal.integrated.fontFamily; kitty: symbol_map). Terminal.app has no fallback setting and needs a full Nerd Font as its font.",
    '   Over SSH or on a phone the status line keeps plain cells, with no ends.',
    '',
    '8. Only your user can',
    '   - Quit agy if it is open and start it again; a running agy keeps the old copy.',
    "   - Open agy and sign in, once, with their own account.",
    '   - Approve things inside agy. LitGravity has nothing waiting there: agy loads its hooks, skills and agents without an approval step, and it needs no Git trust.',
  ].join('\n');
}
