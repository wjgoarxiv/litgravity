import { askedSquare, drawsCaps, hasIconFont, keptIconFont } from '../plugin/hud/glyphs.mjs';
import { colorDepth, lightGround } from '../plugin/hud/render.mjs';
import { COMMAND } from './agent-guide.mjs';
import { statusLineOn } from './statusline.mjs';

const square = (reason, fix) => `square (${reason}; ${fix})`;
const check = (why, fix) => `check (${why}; ${fix})`;

// What this window says about itself. An agent's shell is no window, so this counts only when stdout is a terminal.
function windowReason(env) {
  if (Object.hasOwn(env, 'NO_COLOR')) return ['NO_COLOR is set', 'unset NO_COLOR'];
  if (/^dumb$/i.test(env.TERM ?? '')) return ['TERM=dumb', 'use a full-colour terminal'];
  if (env.LITGRAVITY_HUD_ASCII === '1') return ['LITGRAVITY_HUD_ASCII is set', 'unset LITGRAVITY_HUD_ASCII'];
  if (colorDepth(env) !== 'truecolor') return ['fewer colours than truecolor', 'use a truecolor terminal, or set LITGRAVITY_HUD_COLOR=truecolor if this one has it'];
  if (lightGround(env)) return ['light background', 'use a dark background'];
  return null;
}

/** Do pills and gauges end round on the status line? The install and update add the icon font, so there is nothing to ask
 *  or save: `fontProblem` is why that font was not added. A font file proves that it is installed and no more: the
 *  terminal may still draw a box, so that answer is `check`. With no font nothing draws a cap, and no gauge a bracket. */
export function roundState({ env, p, tty = false, fontProblem = null, font = {} }) {
  const platform = font.platform ?? process.platform;
  if (!statusLineOn(p)) return square('no surface enabled', `${COMMAND} install --yes --status-line`);
  if (askedSquare(env)) return square('LITGRAVITY_HUD_GLYPHS=square', 'unset LITGRAVITY_HUD_GLYPHS');
  const window = tty ? windowReason(env) : null;
  if (window) return square(...window);
  if (drawsCaps(env)) return `ready${tty ? '' : ' in a dark full-colour terminal'}`;
  if (env.SSH_CONNECTION) return square('SSH', 'the fonts here are not the ones on screen; run agy in a terminal that draws round ends itself');
  const here = keptIconFont(env) ?? hasIconFont(env, { platform, ...(font.folders ? { folders: font.folders } : {}) });
  if (here) return check('an icon font is here, and only your user can see whether this terminal uses it', `show the pill of step 7 in ${COMMAND} install --agent; if it shows boxes, set the terminal's own font to a full Nerd Font`);
  if (platform === 'win32') return square('Windows console', 'open agy in Windows Terminal or VS Code');
  if (fontProblem) return square(`font not installed (${fontProblem})`, `run ${COMMAND} update --yes again once that is solved`);
  return square('no icon font', `${COMMAND} update --yes adds it, and a session start tries once a day`);
}

export const roundEnds = (options) => `ROUND_ENDS: ${roundState(options)}`;
