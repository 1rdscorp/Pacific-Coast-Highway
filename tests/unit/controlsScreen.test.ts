/** What the controls screen does with keys and buttons, and what it says. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, DEFAULT_PAD, DIALS, type Action, type DialName } from '../../src/config/controls';
import { Controls } from '../../src/input/Controls';
import { ACTION_NAMES } from '../../src/ui/actionNames';
import { Bindings, type Said } from '../../src/ui/controls/Bindings';
import { DIAL_TEXTS, dialsOn } from '../../src/ui/controls/dialTexts';
import { whyNotKey, whyNotPart } from '../../src/ui/controls/refusals';

/** The line as a player reads it, with keys and buttons in square brackets. */
const text = (said: Said): string => said.map((part) => (typeof part === 'string' ? part : `[${part.code.replace('Key', '')}]`)).join('');
const key = (code: string) => ({ board: 'keys', code });
const keyboard = () => {
  const controls = new Controls(null);
  return { controls, keys: new Bindings(controls, 'key', () => ['keys'], ['keySteering', 'keyPedals']) };
};

describe('giving keys away', () => {
  it('says what an action has now', () => {
    const { controls, keys } = keyboard();
    expect(text(keys.give('camera', 0, key('KeyY')))).toBe('Next view is now [Y].');
    expect(text(keys.give('camera', 1, key('KeyC')))).toBe('Next view is now [Y] or [C].');
    expect(controls.of('keys').camera).toEqual(['KeyY', 'KeyC']);
    expect(text(keys.give('camera', 0, key('KeyY')))).toBe('Next view is [Y] already.');
    expect(text(keys.give('map', 1, key('KeyM')))).toBe('Route map is [M] already.');
  });

  it('says what has lost it, and takes it back', () => {
    const { controls, keys } = keyboard();
    keys.give('flyUp', 0, key('KeyY'));
    expect(text(keys.give('camera', 0, key('KeyE')))).toBe('[E] was Shift up. Shift up has no key now.');
    expect([keys.isBare('shiftUp'), keys.isBare('camera'), keys.isChanged('shiftUp'), keys.canUndo]).toEqual([true, false, true, true]);
    keys.undo();
    expect([controls.of('keys').camera, controls.of('keys').shiftUp, controls.of('keys').flyUp, keys.canUndo]).toEqual([['KeyC'], ['KeyE'], ['KeyY'], false]);
    expect(text(keys.give('camera', 0, key('KeyW')))).toBe('[W] was Accelerate. Accelerate still has [ArrowUp].');
    keys.undo();
    expect(controls.of('keys').throttle).toEqual(['KeyW', 'ArrowUp']);
  });

  it('lets a key do two things that never meet, and names both when it is taken', () => {
    const { controls, keys } = keyboard();
    expect(text(keys.give('flyFast', 0, key('KeyT')))).toBe('Fly faster is now [T] or [ShiftRight].'); // T changes the gearbox, but not in the air
    expect(controls.of('keys').gearbox).toEqual(['KeyT']);
    expect(text(keys.give('camera', 0, key('KeyE')))).toBe('[E] was Shift up and Fly up. Both have no key now.');
  });

  it('takes a key away, but never the way out', () => {
    const { controls, keys } = keyboard();
    expect(text(keys.take('brake', 1))).toBe('Brake still has [S].');
    expect(text(keys.take('brake', 0))).toBe('Brake has no key now.');
    expect(text(keys.take('pause', 0))).toBe('[Escape] always opens the menu, so that there is a way out.');
    expect([controls.of('keys').pause, keys.canUndo]).toEqual([['Escape'], false]);
  });

  it('puts one action back, and says who pays for it', () => {
    const { controls, keys } = keyboard();
    keys.give('mirrors', 0, key('KeyM'));
    expect(text(keys.reset('map'))).toBe('Route map is [M] again. Mirrors has no key now.');
    expect(controls.of('keys').mirrors).toEqual([]);
    expect(text(keys.reset('mirrors'))).toBe('Mirrors is [Z] again.');
    expect(keys.changed).toBe(false);
  });

  it('puts the whole page back with its sliders, and can take that back as well', () => {
    const { controls, keys } = keyboard();
    keys.give('camera', 0, key('KeyE'));
    controls.turn('keyPedals', 1.5);
    controls.turn('seatView', 70); // on another page
    expect(text(keys.resetAll())).toBe('Everything on this page is as it was at first.');
    expect([controls.of('keys'), controls.dial('keyPedals'), controls.dial('seatView'), keys.changed]).toEqual([DEFAULT_KEYS, 1, 70, false]);
    keys.undo();
    expect([controls.of('keys').camera, controls.of('keys').shiftUp, controls.dial('keyPedals')]).toEqual([['KeyE'], [], 1.5]);
  });

  it('undoes anything', () => {
    const { controls, keys } = keyboard();
    const actions = Object.keys(DEFAULT_KEYS) as Action[];
    const codes = ['KeyW', 'KeyE', 'Space', 'KeyT', 'KeyY', 'KeyQ', 'ShiftLeft', 'ArrowUp'];
    for (let k = 0; k < 400; k++) {
      const before = JSON.stringify(controls.of('keys'));
      const action = actions[(k * 7) % actions.length]!;
      if (k % 5 === 0) keys.take(action, k % 2);
      else if (k % 7 === 0) keys.reset(action);
      else keys.give(action, k % 2, key(codes[(k * 3) % codes.length]!));
      if (!keys.canUndo) expect(JSON.stringify(controls.of('keys')), `${k}`).toBe(before);
      else if (k % 3 === 0) {
        keys.undo();
        expect(JSON.stringify(controls.of('keys')), `${k}`).toBe(before);
      }
    }
  });
});

describe('buttons of several devices at once', () => {
  it('moves an action from the wheel to pedals that have a plug of their own', () => {
    const controls = new Controls(null);
    controls.introduce('wheel', { left: ['a0-'], right: ['a0+'], brake: ['A5-'], camera: ['b2'] });
    controls.introduce('pedals', { throttle: ['A0-'] });
    const buttons = new Bindings(controls, 'button', () => ['wheel', 'pedals'], []);
    expect(text(buttons.give('brake', 0, { board: 'pedals', code: 'A1-' }))).toBe('Brake is now [A1-].');
    expect([controls.of('wheel').brake, controls.of('pedals').brake]).toEqual([[], ['A1-']]);
    expect(text(buttons.give('reset', 0, { board: 'wheel', code: 'b2' }))).toBe('[b2] was Next view. Next view has no button now.');
    expect(buttons.isBare('mirrors')).toBe(false); // it never had one
    buttons.undo();
    expect(controls.of('wheel').camera).toEqual(['b2']);
    expect(text(buttons.reset('brake'))).toBe('Brake is [A5-] again.');
    expect(controls.of('pedals').brake).toEqual([]);
  });
});

describe('what the game does not take', () => {
  const press = (code: string, held: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => whyNotKey({ code, ctrlKey: false, metaKey: false, altKey: false, ...held });

  it('gives a reason for keys that belong to the browser or the computer', () => {
    for (const code of ['F5', 'F11', 'F12', 'Tab', 'CapsLock', 'MetaLeft', 'MetaRight', 'OSLeft', 'ControlLeft', 'AltRight', 'NumLock', 'PrintScreen', 'AudioVolumeUp', 'BrowserBack', 'ContextMenu', 'Unidentified', '']) {
      expect(press(code), code).toMatch(/^[A-Z].{8,75}\.$/);
    }
    expect(press('KeyW', { ctrlKey: true })).toMatch(/Ctrl/);
    expect(press('KeyR', { metaKey: true })).toMatch(/Cmd/);
  });

  it('takes everything else, and every key that it has given out itself', () => {
    for (const code of [...Object.values(DEFAULT_KEYS).flat(), 'Enter', 'Backspace', 'Delete', 'Numpad5', 'F1', 'F6', 'IntlBackslash', 'PageUp', 'Quote']) expect(press(code), code).toBeNull();
  });

  it('keeps the buttons that move about in the menus free from what works there as well', () => {
    for (const action of ['pause', 'map', 'help'] as const) {
      for (const part of ['b0', 'b1', 'b4', 'b5', 'b12', 'b13', 'b14', 'b15', 'a0-', 'a1+', 'h9u']) expect(whyNotPart(action, part), `${action} ${part}`).toMatch(/menus/);
      for (const part of ['b2', 'b3', 'b8', 'b9', 'b10', 'b16', 'a2+']) expect(whyNotPart(action, part), `${action} ${part}`).toBeNull();
      expect(DEFAULT_PAD[action].filter((part) => whyNotPart(action, part)), action).toEqual([]);
    }
    expect(whyNotPart('camera', 'b0')).toBeNull();
  });
});

describe('texts', () => {
  it('every action has a name of its own that fits its row', () => {
    const names = Object.values(ACTION_NAMES);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[A-Z][a-z',-].{1,25}$/);
  });

  it('every slider says what is at its ends, and has a page', () => {
    for (const [name, { on, name: title, ends, says, show }] of Object.entries(DIAL_TEXTS)) {
      const { least, most, start } = DIALS[name as DialName];
      const isSwitch = least === 0 && most === 1 && DIALS[name as DialName].step === 1;
      expect(on.length, name).toBeGreaterThan(0);
      expect(title.length, name).toBeLessThan(31);
      expect(!!ends, name).toBe(!isSwitch);
      if (says) expect(says, name).toMatch(/^[A-Z].{10,75}\.$/);
      expect([least, start, most].map(show).join(), name).toMatch(isSwitch ? /^Off,(On|Off),On$/ : /^\d+[%°],\d+[%°],\d+[%°]$/);
    }
    expect((['keyboard', 'gamepad', 'wheel', 'view'] as const).map((page) => dialsOn(page).length)).toEqual([2, 5, 3, 5]);
  });
});
