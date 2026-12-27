/** What the controls screen does with keys and buttons, and what it says. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, DEFAULT_PAD, DIALS, type Action, type Bindings as Buttons, type DialName } from '../../src/config/controls';
import { AS_GAMEPAD, WHEELS } from '../../src/config/wheels';
import { Controls } from '../../src/input/Controls';
import { ACTION_NAMES } from '../../src/ui/actionNames';
import { Bindings, type News } from '../../src/ui/controls/Bindings';
import { DIAL_TEXTS, dialsOn } from '../../src/ui/controls/dialTexts';
import { whyNotKey, whyNotPart } from '../../src/ui/controls/refusals';
import { PAD, wheel, type Command } from '../../src/ui/menuButtons';

/** The line as a player reads it, with keys and buttons in square brackets. */
const text = ({ says }: News): string => says.map((part) => (typeof part === 'string' ? part : `[${part.code.replace('Key', '')}]`)).join('');
const key = (code: string) => ({ board: 'keys', code });
const keyboard = () => {
  const controls = new Controls(null);
  return { controls, keys: new Bindings(controls, 'key', () => ['keys'], ['keySteering', 'keyPedals']) };
};

describe('giving keys away', () => {
  it('says what an action has now', () => {
    const { controls, keys } = keyboard();
    expect(text(keys.give('camera', 0, key('Slash')))).toBe('Next view is now [Slash].');
    expect(text(keys.give('camera', 1, key('KeyC')))).toBe('Next view is now [Slash] or [C].');
    expect(controls.of('keys').camera).toEqual(['Slash', 'KeyC']);
    expect(text(keys.give('camera', 0, key('Slash')))).toBe('Next view is [Slash] already.');
    expect(text(keys.give('map', 1, key('KeyM')))).toBe('Route map is [M] already.');
  });

  it('says what has lost it, and takes it back', () => {
    const { controls, keys } = keyboard();
    keys.give('flyUp', 0, key('Slash'));
    const first = keys.give('camera', 0, key('KeyE'));
    expect(text(first)).toBe('[E] was Shift up. Shift up has no key now.');
    expect([keys.isBare('shiftUp'), keys.isBare('camera'), keys.isChanged('shiftUp')]).toEqual([true, false, true]);
    first.undo!();
    expect([controls.of('keys').camera, controls.of('keys').shiftUp, controls.of('keys').flyUp]).toEqual([['KeyC'], ['KeyE'], ['Slash']]);
    const second = keys.give('camera', 0, key('KeyW'));
    expect(text(second)).toBe('[W] was Accelerate. Accelerate still has [ArrowUp].');
    second.undo!();
    expect(controls.of('keys').throttle).toEqual(['KeyW', 'ArrowUp']);
  });

  it('takes back what it has changed, and nothing that was set afterwards', () => {
    const { controls, keys } = keyboard();
    const { undo } = keys.give('camera', 0, key('Slash'));
    controls.turn('keySteering', 1.5);
    undo!();
    expect([controls.of('keys').camera, controls.dial('keySteering')]).toEqual([['KeyC'], 1.5]);
  });

  it('lets a key do two things that never meet, and names both when it is taken', () => {
    const { controls, keys } = keyboard();
    expect(text(keys.give('flyFast', 0, key('KeyT')))).toBe('Fly faster is now [T] or [ShiftRight].'); // T changes the gearbox, but not in the air
    expect(controls.of('keys').gearbox).toEqual(['KeyT']);
    expect(text(keys.give('camera', 0, key('KeyE')))).toBe('[E] was Shift up and Fly up. Both have no key now.');
  });

  it('shows what has lost its key to one that the player had given away before as if that had just happened', () => {
    const { controls, keys } = keyboard();
    keys.give('autodrive', 0, key('Slash'));
    controls.introduce('keys', { ...DEFAULT_KEYS, nextLandmark: ['Slash'] }); // as a later version of the game may do
    expect([keys.placesOf('nextLandmark'), keys.isBare('nextLandmark'), keys.isChanged('nextLandmark'), keys.isBare('autodrive')]).toEqual([[], true, true, false]);
    expect(text(keys.reset('nextLandmark'))).toBe('Next landmark is [Slash] again. Auto-drive has no key now.');
  });

  it('takes a key away, but never the way out', () => {
    const { controls, keys } = keyboard();
    expect(text(keys.take('brake', 1))).toBe('Brake still has [S].');
    expect(text(keys.take('brake', 0))).toBe('Brake has no key now.');
    const { undo, ...news } = keys.take('pause', 0);
    expect(text(news)).toBe('[Escape] always opens the menu, so that there is a way out.');
    expect([controls.of('keys').pause, undo]).toEqual([['Escape'], undefined]);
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
    const news = keys.resetAll();
    expect(text(news)).toBe('Everything on this page is as it was at first.');
    expect([controls.of('keys'), controls.dial('keyPedals'), controls.dial('seatView'), keys.changed]).toEqual([DEFAULT_KEYS, 1, 70, false]);
    news.undo!();
    expect([controls.of('keys').camera, controls.of('keys').shiftUp, controls.dial('keyPedals')]).toEqual([['KeyE'], [], 1.5]);
  });

  it('counts what is no key and no dial, such as how far a wheel turns', () => {
    const controls = new Controls(null);
    let degrees = 1080;
    const buttons = new Bindings(controls, 'button', () => [], ['brakePressure'], () => [{ now: () => degrees, first: () => 1080, set: (value) => { degrees = value; } }]);
    expect(buttons.changed).toBe(false);
    degrees = 540;
    expect(buttons.changed).toBe(true);
    const { undo } = buttons.resetAll();
    expect([degrees, buttons.changed]).toEqual([1080, false]);
    undo!();
    expect(degrees).toBe(540);
  });

  it('undoes anything', () => {
    const { controls, keys } = keyboard();
    const actions = Object.keys(DEFAULT_KEYS) as Action[];
    const codes = ['KeyW', 'KeyE', 'Space', 'KeyT', 'Slash', 'KeyQ', 'ShiftLeft', 'ArrowUp'];
    for (let k = 0; k < 400; k++) {
      const before = JSON.stringify(controls.of('keys'));
      const action = actions[(k * 7) % actions.length]!;
      const { undo } = k % 5 === 0 ? keys.take(action, k % 2) : k % 7 === 0 ? keys.reset(action) : keys.give(action, k % 2, key(codes[(k * 3) % codes.length]!));
      if (undo && k % 3) continue;
      undo?.();
      expect(JSON.stringify(controls.of('keys')), `${k}`).toBe(before);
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
    const news = buttons.give('reset', 0, { board: 'wheel', code: 'b2' });
    expect(text(news)).toBe('[b2] was Next view. Next view has no button now.');
    expect(buttons.isBare('mirrors')).toBe(false); // it never had one
    news.undo!();
    expect(controls.of('wheel').camera).toEqual(['b2']);
    expect(text(buttons.reset('brake'))).toBe('Brake is [A5-] again.');
    expect(controls.of('pedals').brake).toEqual([]);
  });
});

describe('what the game does not take', () => {
  const press = (code: string, held: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}, action: Action = 'camera') =>
    whyNotKey({ code, ctrlKey: false, metaKey: false, altKey: false, ...held }, action);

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

  it('keeps what works the menus free from what is there in the menus as well', () => {
    for (const action of ['pause', 'map', 'help'] as const) {
      for (const code of ['Enter', 'NumpadEnter', 'Space', 'ArrowUp', 'ArrowRight', 'Delete', 'Backspace']) expect(press(code, {}, action), `${action} ${code}`).toMatch(/menus/);
      for (const code of ['Numpad8', 'Slash', 'PageUp', 'F1']) expect(press(code, {}, action), `${action} ${code}`).toBeNull();
      for (const command of ['press', 'back', 'clear', 'next', 'up', 'left'] as const) expect(whyNotPart(action, command), `${action} ${command}`).toMatch(/menus/);
      expect(whyNotPart(action, null), action).toBeNull();
    }
    expect([press('Space', {}, 'handbrake'), press('ArrowUp', {}, 'throttle'), whyNotPart('camera', 'press'), whyNotPart('shiftDown', 'clear')]).toEqual([null, null, null, null]);
  });

  it('would take every key and button for the map, help and the menu that they have at first', () => {
    const boards: [string, Partial<Buttons>, Readonly<Record<string, Command>>][] = [
      ['gamepad', DEFAULT_PAD, PAD], ['a wheel like a gamepad', AS_GAMEPAD, PAD],
      ...Object.values(WHEELS).map(({ name, does = {}, names = {} }): [string, Partial<Buttons>, Readonly<Record<string, Command>>] => [name, does, wheel((part) => names[part] ?? null)]),
    ];
    for (const action of ['pause', 'map', 'help'] as const) {
      expect(DEFAULT_KEYS[action].map((code) => press(code, {}, action)), action).toEqual([null]);
      for (const [name, does, commands] of boards) for (const part of does[action] ?? []) expect(whyNotPart(action, commands[part] ?? null), `${name}: ${action}`).toBeNull();
    }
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
    expect((['keyboard', 'gamepad', 'wheel', 'view'] as const).map((page) => dialsOn(page).length)).toEqual([2, 5, 3, 6]);
  });
});
