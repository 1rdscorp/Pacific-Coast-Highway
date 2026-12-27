/** What the page calls the keys, whatever country the keyboard comes from, and the buttons of gamepads and wheels. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, DEFAULT_PAD, type Action } from '../../src/config/controls';
import { KeyNames } from '../../src/ui/keyNames';
import { otherPart, padPart, printsOn, type Prints } from '../../src/ui/partNames';

/** A key press as the browser tells of it. */
const press = (code: string, key: string, held: { shift?: boolean; ctrl?: boolean; caps?: boolean; altGraph?: boolean } = {}) => ({
  code, key, ctrlKey: !!held.ctrl, altKey: false, metaKey: false, shiftKey: !!held.shift, isComposing: false,
  getModifierState: (name: string) => (name === 'CapsLock' && !!held.caps) || (name === 'AltGraph' && !!held.altGraph),
});
const names = (keys: KeyNames, ...codes: string[]) => codes.map((code) => keys.of(code)).join(' ');
const DRIVING = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];

describe('names of keys', () => {
  it('are short, and every key of the game has one', () => {
    const keys = new KeyNames('en-US');
    expect(names(keys, ...DRIVING, 'Space', 'Escape', 'ShiftLeft', 'Digit1', 'Backquote', 'Equal', 'Minus', 'NumpadAdd', 'F3', 'ArrowUp', 'PageDown', 'Numpad8', 'Semicolon', 'NumpadEnter'))
      .toBe('W A S D Space Esc Shift 1 ~ + - Num + F3 Up arrow Page Down Num 8 ; Num Enter');
    for (const code of Object.values(DEFAULT_KEYS).flat()) expect(keys.of(code), code).toMatch(/^.{1,11}$/);
  });

  it('are words where they are read aloud, on every keyboard: screen readers pass over signs', () => {
    const keys = new KeyNames('en-US');
    const aloud = (...codes: string[]) => codes.map((code) => keys.aloud(code, true)).join(', ');
    expect(aloud('Comma', 'Period', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Slash')).toBe('Comma, Period, Plus, Minus, Num Plus, Num Minus, Slash');
    expect(aloud('KeyW', 'Digit5', 'ShiftLeft', 'ArrowUp', 'F3')).toBe('W, 5, Left Shift, Up arrow, F3');
    for (const language of ['en-US', 'fr-FR', 'de-DE', 'de-CH', 'es']) {
      const theirs = new KeyNames(language);
      for (const code of Object.values(DEFAULT_KEYS).flat()) expect(theirs.aloud(code), `${language}: ${code}`).toMatch(/[\p{L}\p{N}]$/u);
    }
  });

  it('tell the two Shift keys apart where that matters', () => {
    const keys = new KeyNames();
    expect([keys.of('ShiftLeft'), keys.of('ShiftLeft', true), keys.of('ShiftRight', true), keys.of('KeyW', true)]).toEqual(['Shift', 'Left Shift', 'Right Shift', 'W']);
  });

  it('begin with the keyboard that is usual in the language of the browser', () => {
    const drive = (language: string) => names(new KeyNames(language), ...DRIVING, 'KeyY', 'KeyZ', 'KeyM');
    expect(drive('en-US')).toBe('W A S D Y Z M');
    expect(drive('fr-FR')).toBe('Z Q S D Y W ,');
    expect(drive('de')).toBe('W A S D Z Y M');
    expect(drive('de-CH')).toBe('W A S D Z Y M');
    expect(drive('fr-CH')).toBe('W A S D Z Y M'); // the French part of Switzerland types on the same keyboards as the German one
    expect(drive('fr-CA')).toBe('W A S D Y Z M');
    expect(drive('')).toBe('W A S D Y Z M');
  });

  it('never call a key by a sign that stands on another one', () => {
    const zoom = (language: string) => names(new KeyNames(language), 'Equal', 'Minus');
    expect([zoom('en-US'), zoom('en-GB'), zoom('pl'), zoom('pt-BR')]).toEqual(Array(4).fill('+ -'));
    expect([zoom('de-DE'), zoom('de'), zoom('de-AT')]).toEqual(Array(3).fill('´ ß'));
    expect(zoom('fr-FR')).toBe('+ )');
    // these have + and - elsewhere, and what they have here nobody can tell from the language alone
    expect(['de-CH', 'cs-CZ', 'es-ES', 'it', 'pt-PT', 'sv'].map(zoom)).toEqual(Array(6).fill('2nd key after 0 Key after 0'));
    const keys = new KeyNames('en-US');
    keys.hear(press('Slash', '-'), false);
    expect(names(keys, 'Equal', 'Slash', 'Minus')).toBe('+ - Key after 0');
    keys.hear(press('BracketRight', '+'), false);
    expect(names(keys, 'Equal', 'BracketRight', 'Backslash')).toBe('2nd key after 0 + \\');
    expect(names(keys, ...DRIVING, 'KeyY', 'KeyZ')).toBe('W A S D Y Z'); // that tells nothing about the letters
  });

  it('are right for all keys of a Swiss keyboard, in whatever order the browser lists them', () => {
    const swiss = Object.entries({ KeyY: 'z', KeyZ: 'y', Minus: "'", Equal: '^', BracketRight: '¨', Slash: '-', KeyW: 'w', Semicolon: 'ö' });
    for (let k = 0; k < swiss.length; k++) {
      const keys = new KeyNames('en-US');
      for (const [code, sign] of [...swiss.slice(k), ...swiss.slice(0, k)]) keys.learn(code, sign);
      expect(names(keys, 'KeyY', 'KeyZ', 'Minus', 'Equal', 'Slash', 'KeyW'), `beginning with ${swiss[k]![0]}`).toBe("Z Y ' ^ - W");
    }
  });

  it('are learned from what a key types, and one key can tell the whole keyboard', () => {
    const keys = new KeyNames('en-US');
    expect(keys.hear(press('KeyW', 'z'), false)).toBe(true);
    expect(names(keys, ...DRIVING, 'KeyM', 'Semicolon')).toBe('Z Q S D , M');
    expect(keys.hear(press('KeyW', 'z'), false)).toBe(false); // nothing new
    const other = new KeyNames('en-US');
    other.hear(press('KeyZ', 'Y', { shift: true }), false);
    expect(names(other, 'KeyY', 'KeyZ', 'KeyW')).toBe('Z Y W');
  });

  it('call the keys for the turn signals by their arrows as well, where these are on them', () => {
    const arrows = (language: string) => [new KeyNames(language).of('Comma'), new KeyNames(language).of('Period')];
    expect([arrows('en-US'), arrows('en-GB')]).toEqual([['< ,', '> .'], ['< ,', '> .']]);
    expect([arrows('de-DE'), arrows('es-ES'), arrows('fr-FR')]).toEqual([[',', '.'], [',', '.'], [';', ':']]);
    const keys = new KeyNames('en-US');
    expect(keys.hear(press('Comma', ','), false), 'that is nothing new').toBe(false);
    expect(keys.of('Comma')).toBe('< ,');
    keys.hear(press('KeyY', 'z'), false); // a German keyboard after all
    expect(keys.of('Comma')).toBe(',');
  });

  it('give up a wrong guess, and follow somebody who changes the keyboard', () => {
    const keys = new KeyNames('fr-FR');
    keys.hear(press('KeyW', 'w'), false);
    expect(names(keys, ...DRIVING)).toBe('W A S D');
    keys.hear(press('KeyQ', 'a'), false); // French after all
    expect(names(keys, ...DRIVING, 'KeyQ')).toBe('Z Q S D A');
    keys.hear(press('KeyA', 'a'), false); // and back again
    expect(names(keys, ...DRIVING, 'KeyQ')).toBe('W A S D Q');
  });

  it('are not learned from accents, shifted signs, shortcuts or other alphabets', () => {
    const keys = new KeyNames('en-US');
    const heard = [
      keys.hear(press('KeyE', 'ê'), true), keys.hear(press('Equal', '±', { shift: true }), false), keys.hear(press('KeyM', '?', { caps: true }), false),
      keys.hear(press('KeyW', '∑', { altGraph: true }), false), keys.hear(press('KeyA', 'x', { ctrl: true }), false), keys.hear(press('Equal', 'Dead'), false),
      keys.hear(press('KeyW', 'ц'), false), keys.hear(press('Digit1', '&'), false), keys.hear(press('Enter', 'Enter'), false), keys.hear(press('Numpad1', 'End'), false),
    ];
    expect(heard).not.toContain(true);
    expect(names(keys, 'KeyE', 'Equal', 'KeyM', 'KeyW', 'KeyA', 'Digit1')).toBe('E + M W A 1');
  });

  it('keep one letter for one key', () => {
    const keys = new KeyNames('de-DE');
    keys.hear(press('Minus', 'ß'), false);
    keys.hear(press('Semicolon', 'ö'), false);
    expect(names(keys, 'Minus', 'Semicolon', 'KeyZ')).toBe('ß Ö Y');
    expect(keys.learned).toEqual({ Minus: 'ß', Semicolon: 'Ö' });
  });
});

describe('names of buttons', () => {
  it('are what stands on the gamepad', () => {
    const says = (action: Action, prints: Prints) => padPart(DEFAULT_PAD[action][0]!, prints).says;
    const list = (prints: Prints) => (['handbrake', 'shiftUp', 'shiftDown', 'reset', 'throttle', 'camera'] as const).map((a) => says(a, prints));
    expect(list('letters')).toEqual(['A button', 'B button', 'X button', 'Y button', 'right trigger', 'right bumper']);
    expect(list('words')).toEqual(['cross button', 'circle button', 'square button', 'triangle button', 'right trigger', 'right bumper']);
    expect(list('swapped')).toEqual(['B button', 'A button', 'Y button', 'X button', 'right trigger', 'right bumper']);
    expect(list('words and Create')).toEqual(list('words'));
    expect(['b5', 'b6', 'b8', 'b9', 'b11'].map((part) => padPart(part, 'words').print)).toEqual(['R1', 'L2', 'Share', 'Options', 'R3']);
    expect(['b5', 'b6', 'b8', 'b9', 'b11'].map((part) => padPart(part, 'words and Create').print)).toEqual(['R1', 'L2', 'Create', 'Options', 'R3']);
    expect(['a0-', 'a1+', 'a2+', 'a3-', 'b11', 'b12', 'b15'].map((part) => padPart(part, 'letters').says))
      .toEqual(['left stick left', 'left stick down', 'right stick right', 'right stick up', 'right stick pressed', 'direction pad up', 'direction pad right']);
  });

  it('every part of a gamepad has a name and something to be seen', () => {
    const parts = [...Array.from({ length: 22 }, (_, k) => `b${k}`), 'a0-', 'a0+', 'a1-', 'a1+', 'a2-', 'a2+', 'a3-', 'a3+', 'a5+', 'h9u'];
    for (const prints of ['letters', 'swapped', 'words', 'words and Create'] as const) {
      const all = parts.map((part) => padPart(part, prints));
      for (const [i, { says, print, icon }] of all.entries()) expect([says.length > 2, !!print !== !!icon], `${prints} ${parts[i]}`).toEqual([true, true]);
      expect(new Set(all.map(({ says }) => says)).size, prints).toBe(parts.length - 1); // some direction pads are one axis: the last one here
    }
  });

  it('the maker of a gamepad is known from what the browser calls it', () => {
    const made = (...ids: string[]) => ids.map(printsOn).join();
    expect(made('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', '054c-09cc-Sony Interactive Entertainment Wireless Controller',
      'DUALSHOCK 4 Wireless Controller Extended Gamepad')).toBe('words,words,words');
    expect(made('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)', '54c-ce6-Wireless Controller',
      'DualSense Wireless Controller Extended Gamepad')).toBe(Array(4).fill('words and Create').join());
    expect(made('Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'xinput', 'Xbox Wireless Controller Extended Gamepad', ''))
      .toBe('letters,letters,letters,letters,letters');
    expect(made('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('swapped');
  });

  it('those of a wheel are known, or have a number, or are called after what they are for', () => {
    const says = (part: string, name: string | null, action?: string) => otherPart(part, name, action).says;
    expect([says('b4', 'Right paddle'), says('b0', 'Cross'), says('b3', 'Y'), says('b4', null), says('h9u', null), says('a5-', 'Pad up')])
      .toEqual(['Right paddle', 'cross button', 'Y button', 'Button 5', 'direction pad up', 'direction pad up']);
    expect([says('A2-', 'Throttle'), says('A2-', null, 'throttle'), says('A5-', null, 'brake'), says('A1-', null), says('a0-', null, 'left'), says('a0+', 'Wheel right')])
      .toEqual(['Gas pedal', 'Gas pedal', 'Brake pedal', 'Pedal 2', 'steering wheel to the left', 'steering wheel to the right']);
    expect(says('b7', 'Throttle')).toBe('Gas pedal'); // some wheels say that their pedals are the triggers of a gamepad
    expect(says('b7', null, 'throttle')).toBe('Button 8');
  });
});
