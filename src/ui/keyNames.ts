/**
 * What is printed on the keys. The game knows a key by its place on the keyboard: "KeyW" is the second letter of the upper row. In America
 * that key says W, in France it says Z. Some browsers tell what it says. The others do not, and neither does any browser inside a frame
 * on somebody else's page. There this guesses from the language of the browser, and learns from every key that is pressed.
 */

const NAMES: Record<string, string> = {
  Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'Shift', PageUp: 'Page Up', PageDown: 'Page Down', Insert: 'Ins', Delete: 'Del', ContextMenu: 'Menu key',
  Backquote: '~', Minus: '-', Equal: '+', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  IntlBackslash: '<', IntlRo: '\\', IntlYen: '¥', ArrowUp: 'Up arrow', ArrowRight: 'Right arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadComma: 'Num ,', NumpadEqual: 'Num =',
};
/** Keys that are there twice. Next to each other they need to be told apart. */
const TWINS: Record<string, string> = { ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift' };

/** Keyboards on which letters have changed places. One of these keys is enough to know which keyboard it is. */
const FRENCH: Record<string, string> = {
  KeyQ: 'A', KeyW: 'Z', KeyA: 'Q', KeyZ: 'W', Semicolon: 'M', KeyM: ',', Comma: ';', Period: ':', Minus: ')', Quote: 'Ù', BracketLeft: '^',
};
const GERMAN: Record<string, string> = { KeyY: 'Z', KeyZ: 'Y' };
/** Languages whose readers mostly have such a keyboard. Canada writes French on an American one, Switzerland on a German one. */
const USUAL: [languages: RegExp, keyboard: Record<string, string>][] = [
  [/^(de|cs|sk|hu|hr|sl|bs|lb|fr-ch|it-ch)\b/i, GERMAN],
  [/^(fr(?!-ca)|nl-be)\b/i, FRENCH],
];

/** Only letters of our own alphabet and signs. Russian, Greek or Hebrew keyboards have the American letters printed beside their own. */
const PRINTED = /^[\p{Script=Latin}\p{P}\p{S}]$/u;
const LETTER = /^\p{L}$/u;
/** Of two signs on a key, the one that says what it is for in the game. */
const UPPER_SIGN: Record<string, string> = { 'Equal=': '+', 'Backquote`': '~' };

export class KeyNames {
  /** What keys of this keyboard have typed, or what the browser says is printed on them. */
  private readonly known = new Map<string, string>();
  private readonly guess: Record<string, string>;

  constructor(language = '') {
    this.guess = USUAL.find(([languages]) => languages.test(language))?.[1] ?? {};
  }

  /** "W", "Esc", "Num 8". With `exact`, the left Shift key is told apart from the right one. */
  of(code: string, exact = false): string {
    return (exact && TWINS[code]) || (this.known.get(code) ?? this.keyboard[code] ?? NAMES[code] ?? plain(code));
  }

  /** What has been learned so far, to be kept. */
  get learned(): Record<string, string> {
    return Object.fromEntries(this.known);
  }

  /** The kind of keyboard, as far as it can be told by now. */
  private get keyboard(): Record<string, string> {
    const fits = (k: Record<string, string>) => Object.entries(k).every(([code, sign]) => (this.known.get(code) ?? sign) === sign);
    const proven = [FRENCH, GERMAN].find((k) => fits(k) && Object.entries(k).some(([code, sign]) => this.known.get(code) === sign));
    return proven ?? (fits(this.guess) ? this.guess : {});
  }

  /** The key `code` types `sign`, without Shift or anything else. Returns whether some key has another name now. */
  learn(code: string, sign: string): boolean {
    if (!/^(Key.|Backquote|Minus|Equal|Bracket\w+|Backslash|Semicolon|Quote|Comma|Period|Slash|Intl\w+)$/.test(code) || !PRINTED.test(sign)) return false;
    const upper = sign.toUpperCase(); // but the German ß would become two letters
    const printed = UPPER_SIGN[code + sign] ?? ([...upper].length === 1 ? upper : sign);
    if (this.known.get(code) === printed) return false;
    const before = this.of(code);
    this.known.set(code, printed);
    this.forget(code, printed);
    return before !== printed;
  }

  /** What was learned earlier and speaks for another keyboard than this key does is out of date: the player has changed it. */
  private forget(code: string, printed: string): void {
    for (const keyboard of [FRENCH, GERMAN]) {
      if (!(code in keyboard)) continue;
      const speaksFor = keyboard[code] === printed;
      for (const [other, sign] of Object.entries(keyboard)) if (this.known.has(other) && (this.known.get(other) === sign) !== speaksFor) this.known.delete(other);
    }
  }

  /** Learns from a key that the player has pressed. `afterAccent`: the key before it was an accent, which changes the letter. */
  hear(e: Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey' | 'isComposing' | 'getModifierState'>, afterAccent: boolean): boolean {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || afterAccent || e.getModifierState('AltGraph')) return false;
    if ((e.shiftKey || e.getModifierState('CapsLock')) && !LETTER.test(e.key)) return false; // that is the upper one of two signs
    return this.learn(e.code, e.key);
  }
}

/** "KeyW" is W, "Digit1" is 1, "Numpad8" is Num 8, "ScrollLock" is Scroll Lock. */
const plain = (code: string): string => code.replace(/^(Key|Digit)(?=.$)/, '').replace(/^Numpad(?=.)/, 'Num ').replace(/([a-z])([A-Z])/g, '$1 $2');

/** The keyboard of whoever is playing. */
export const keyNames = new KeyNames(globalThis.navigator?.language);

const PLACE = 'pch.keyboard';

/**
 * Asks the browser what is printed on the keys, and listens to the keys. Calls `changed` whenever that gives a key another name. What has
 * been learned is kept, so that the next time the first screen has it right.
 */
export function learnKeys(changed: () => void): void {
  const learnAll = (signs: Iterable<[code: string, sign: string]>): void => {
    let news = false;
    for (const [code, sign] of signs) news = keyNames.learn(code, sign) || news;
    if (news) changed();
  };
  try {
    learnAll(Object.entries(JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Record<string, string>).filter(([, sign]) => typeof sign === 'string'));
  } catch { /* nothing there, or nothing that can be read */ }
  const { keyboard } = navigator as Navigator & { keyboard?: { getLayoutMap?(): Promise<Iterable<[string, string]>> } };
  keyboard?.getLayoutMap?.().then(learnAll, () => { /* not for a page inside another one */ });
  let accent = false;
  window.addEventListener('keydown', (e) => {
    const news = keyNames.hear(e, accent);
    accent = e.key === 'Dead' || (accent && e.key.length > 1); // Shift may come between the accent and its letter
    if (!news) return;
    changed();
    try {
      localStorage.setItem(PLACE, JSON.stringify(keyNames.learned));
    } catch { /* private window or sandboxed frame: it has to learn them again the next time */ }
  }, { capture: true });
}
