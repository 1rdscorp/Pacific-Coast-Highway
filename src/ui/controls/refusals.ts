/** Keys and buttons that the game cannot have, or should not take away from the player, and why. */
import type { Action } from '../../config/controls';
import type { Command } from '../menuButtons';

const BROWSER = 'Ctrl, Alt and Cmd belong to the browser: Ctrl+W would close the game.';
const COMPUTER = 'The computer keeps this key for itself.';
const REASONS: [codes: RegExp, why: string][] = [
  [/^(Control|Alt)(Left|Right)$/, BROWSER],
  [/^(Meta|OS)(Left|Right)$|^(PrintScreen|Power|Sleep|WakeUp|Fn|FnLock)$|^(Audio|Media|Browser|Launch|Bright)/, COMPUTER],
  [/^Tab$/, 'Tab moves from one thing to the next on the page.'],
  [/^F5$/, 'F5 reloads the page.'],
  [/^F11$/, 'F11 is for the full screen.'],
  [/^F12$/, 'F12 opens the tools of the browser.'],
  [/^CapsLock$/, 'Caps Lock stays on after you have let it go.'],
  [/^NumLock$/, 'Num Lock changes what the number pad does.'],
  [/^ContextMenu$/, 'This key opens a menu.'],
  [/^(Unidentified)?$/, 'The browser does not know this key.'],
];

/** These work in the menus as well, so they need keys and buttons that do nothing else there. */
const EVERYWHERE = new Set<Action>(['pause', 'map', 'help', 'sound']);
/** What presses buttons, moves about and takes keys away in the menus. */
const MENU_KEYS = /^(Enter|NumpadEnter|Space|Arrow(Up|Down|Left|Right)|Delete|Backspace)$/;
const NEEDED = 'The menus need this one.';

/** Null if this action can have this key. */
export function whyNotKey(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>, action: Action): string | null {
  const why = REASONS.find(([codes]) => codes.test(e.code))?.[1];
  if (why) return why;
  if (e.ctrlKey || e.metaKey || e.altKey) return BROWSER;
  return EVERYWHERE.has(action) && MENU_KEYS.test(e.code) ? NEEDED : null;
}

/** Null if this action can have a button that does this in the menus. */
export const whyNotPart = (action: Action, command: Command | null): string | null => (EVERYWHERE.has(action) && command ? NEEDED : null);
