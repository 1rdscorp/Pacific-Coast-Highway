/** Keys that the game cannot have, or should not take away from the player, and why. */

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

/** Null if the game can have this key. */
export function whyNotKey(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>): string | null {
  const why = REASONS.find(([codes]) => codes.test(e.code))?.[1];
  return why ?? (e.ctrlKey || e.metaKey || e.altKey ? BROWSER : null);
}

/** What moves around in the menus: direction pad, left stick, A, B and the bumpers. */
const MENU_PARTS = /^(b(0|1|4|5|12|13|14|15)|a[01][-+]|h\d+[urdl])$/;
/** These work in the menus as well, so they need buttons that do nothing else there. */
const EVERYWHERE = new Set<string>(['pause', 'map', 'help']);

/** Null if this action can have this button of a gamepad or a wheel. */
export const whyNotPart = (action: string, part: string): string | null =>
  (EVERYWHERE.has(action) && MENU_PARTS.test(part) ? 'This one is for moving around in the menus.' : null);
