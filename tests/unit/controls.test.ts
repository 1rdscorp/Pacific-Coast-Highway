/** What the player can set on the controls screen, and how it is kept. */
import { describe, expect, it } from 'vitest';
import { canShare, DEFAULT_KEYS, DEFAULT_PAD, DIALS, meant, suits, type Action, type Bindings, type DialName } from '../../src/config/controls';
import type { VehicleKind } from '../../src/vehicles/Vehicle';
import { Controls, MENU_KEY, SLOTS, type Storage } from '../../src/input/Controls';

const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];
const KINDS: VehicleKind[] = ['car', '4x4', 'truck'];
/** All pairs that have a key in common and must not. One question about the whole list takes a hundredth of the time that one for each pair would take. */
const clashes = (keys: Bindings): string[] => ACTIONS.flatMap((a) => ACTIONS
  .filter((b) => a < b && keys[a].some((code) => keys[b].includes(code)) && !canShare(a, b)).map((b) => `${a} and ${b}`));
/** Stands in for the browser's storage. */
function shelf(content: string | null = null): Storage & { content: string | null } {
  return {
    content, getItem() { return this.content; }, setItem(_key: string, value: string) { this.content = value; }, removeItem() { this.content = null; },
  };
}

describe('default keys and buttons', () => {
  it.each([['keys', DEFAULT_KEYS], ['pad', DEFAULT_PAD]] as const)('%s: nothing does two things at once', (_name, board) => {
    for (const a of ACTIONS) expect(board[a].length, a).toBeLessThanOrEqual(SLOTS);
    expect(clashes(board)).toEqual([]);
  });

  it('a gamepad has everything that driving needs', () => {
    for (const a of [
      'throttle', 'brake', 'left', 'right', 'handbrake', 'shiftUp', 'shiftDown', 'stability', 'engineBrake', 'mirrors', 'autodrive', 'camera', 'reset', 'pause', 'map',
      'signalLeft', 'signalRight', 'horn', 'lookLeft', 'lookRight', 'lookUp', 'lookDown', 'lookBack', 'zoomIn', 'zoomOut',
      'driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch', 'cableIn', 'cableOut',
    ] as const) expect(DEFAULT_PAD[a], a).toHaveLength(1);
    const pressed = ACTIONS.filter((a) => DEFAULT_PAD[a].includes('b10'));
    expect(pressed, 'the left stick is pressed by accident: that may honk, and do nothing else').toEqual(['horn']);
    expect([DEFAULT_PAD.signalLeft, DEFAULT_PAD.signalRight], 'left and right on the direction pad').toEqual([['b14'], ['b15']]);
  });

  it('two actions share a button only if they never meet: driving and flying, one for the car and one for the truck, or zooming and what can wait', () => {
    expect([canShare('shiftUp', 'flyUp'), canShare('stability', 'mirrors'), canShare('stability', 'antiLock'), canShare('trailer', 'flyDown'), canShare('autodrive', 'zoomIn'), canShare('zoomOut', 'mirrors'), canShare('driveMode', 'engineBrake'), canShare('lockers', 'trailer')]).toEqual(Array(8).fill(true));
    for (const needed of ['camera', 'viewChase', 'reset', 'pause', 'map', 'lookLeft', 'throttle', 'left', 'handbrake', 'shiftUp', 'gearbox', 'zoomOut'] as const) expect(canShare('zoomIn', needed), needed).toBe(false);
    expect([canShare('shiftUp', 'shiftDown'), canShare('engineBrake', 'mirrors'), canShare('gearbox', 'trailer'), canShare('camera', 'flyUp'), canShare('reset', 'pause'), canShare('driveMode', 'stability'), canShare('winch', 'lockers'), canShare('cableIn', 'horn')]).toEqual(Array(8).fill(false));
    for (const a of ACTIONS) {
      expect(KINDS.some((v) => suits(a, v)), a).toBe(true);
      for (const b of ACTIONS) {
        expect(canShare(a, b), `${a} and ${b}`).toBe(canShare(b, a));
        if (!canShare(a, b) || /^(fly|zoom)/.test(a) || /^(fly|zoom)/.test(b)) continue;
        expect(KINDS.filter((v) => suits(a, v) && suits(b, v)), `${a} and ${b}`).toEqual([]);
      }
    }
  });

  it('of those that share a button, zooming is meant in the view from all around, and nowhere else', () => {
    const up: Action[] = ['autodrive', 'zoomIn'];
    const down: Action[] = ['stability', 'mirrors', 'zoomOut'];
    expect([meant(up, 'car', false), meant(up, 'car', true), meant(down, 'car', false), meant(down, 'truck', false), meant(down, 'truck', true)])
      .toEqual([['autodrive'], ['zoomIn'], ['stability'], ['mirrors'], ['zoomOut']]);
    expect([meant(['shiftUp', 'flyUp'], 'car', true), meant(['zoomIn'], 'car', false), meant(['engineBrake'], 'car', true)], 'alone it always does what it does').toEqual([['shiftUp', 'flyUp'], ['zoomIn'], ['engineBrake']]);
  });

  it('V, G and Z are for the truck and for the 4x4s, and in the car one of the two answers, not both', () => {
    const on = (code: string) => ACTIONS.filter((a) => DEFAULT_KEYS[a].includes(code));
    const all = ['KeyV', 'KeyG', 'KeyZ'].map((code) => KINDS.map((vehicle) => meant(on(code), vehicle, false).join()).join(' '));
    expect(all).toEqual(['engineBrake driveMode engineBrake', 'trailer lockers trailer', 'mirrors hillDescent mirrors']);
  });

  it('every dial starts inside its range and on one of its steps', () => {
    for (const [name, { least, most, step, start }] of Object.entries(DIALS)) {
      expect(start, name).toBeGreaterThanOrEqual(least);
      expect(start, name).toBeLessThanOrEqual(most);
      expect(Math.abs((start - least) / step - Math.round((start - least) / step)), name).toBeLessThan(1e-6);
    }
  });
});

describe('changing them', () => {
  it('gives an action another key, keeps it, and saves only what differs', () => {
    const place = shelf();
    const c = new Controls(place);
    const seen: unknown[] = [];
    c.events.on('change', (board) => seen.push(board));
    expect(c.bind('keys', 'reset', 0, 'Backspace')).toEqual([]);
    expect(c.of('keys').reset).toEqual(['Backspace']);
    expect(c.of('keys').throttle).toEqual(DEFAULT_KEYS.throttle);
    expect(JSON.parse(place.content!).boards).toEqual({ keys: { reset: ['Backspace'] } });
    expect(seen).toEqual(['keys']);
    expect(new Controls(place).of('keys').reset).toEqual(['Backspace']);
    c.bind('keys', 'reset', 0, 'KeyR');
    expect(c.isChanged('keys')).toBe(false);
  });

  it('takes a key away from the action that had it, unless the two never meet', () => {
    const c = new Controls(null);
    expect(c.bind('keys', 'mirrors', 0, 'KeyT')).toEqual(['gearbox']);
    expect(c.of('keys').gearbox).toEqual([]);
    expect(c.bind('keys', 'handbrake', 1, 'KeyE')).toEqual(['shiftUp']); // but not flyUp
    expect(c.of('keys').flyUp).toEqual(['KeyE']);
    expect(c.of('keys').handbrake).toEqual(['Space', 'KeyE']);
  });

  it('knows two keys for one action, in the order that the player wants', () => {
    const c = new Controls(null);
    c.bind('keys', 'throttle', 0, 'ArrowUp'); // the second becomes the first
    expect(c.of('keys').throttle).toEqual(['ArrowUp', 'KeyW']);
    c.bind('keys', 'throttle', 0, null);
    expect(c.of('keys').throttle).toEqual(['KeyW']);
    c.bind('keys', 'throttle', 1, 'KeyW');
    expect(c.of('keys').throttle).toEqual(['KeyW']);
    c.bind('keys', 'throttle', 1, 'Numpad8');
    expect(c.of('keys').throttle).toEqual(['KeyW', 'Numpad8']);
  });

  it('never gives the menu key away', () => {
    const c = new Controls(null);
    c.bind('keys', 'reset', 0, MENU_KEY);
    c.bind('keys', 'pause', 0, 'Slash');
    c.bind('keys', 'pause', 0, null);
    expect([c.of('keys').reset, c.of('keys').pause]).toEqual([['KeyR'], [MENU_KEY]]);
    c.bind('keys', 'pause', 1, 'Slash');
    expect(c.of('keys').pause).toEqual([MENU_KEY, 'Slash']);
    const again = new Controls(shelf(JSON.stringify({ format: 1, boards: { keys: { pause: ['Slash'] } } })));
    expect(again.of('keys').pause).toEqual([MENU_KEY, 'Slash']);
  });

  it('puts one action or everything back', () => {
    const c = new Controls(shelf());
    c.bind('keys', 'mirrors', 0, 'KeyT');
    c.bind('keys', 'map', 0, 'KeyZ');
    c.reset('keys', 'mirrors');
    expect([c.of('keys').mirrors, c.of('keys').map, c.of('keys').gearbox]).toEqual([['KeyZ'], [], []]);
    c.reset('keys');
    expect(c.of('keys')).toEqual(DEFAULT_KEYS);
    expect(c.isChanged('keys')).toBe(false);
  });

  it('keeps every action reachable or empty, whatever is pressed in whatever order', () => {
    const c = new Controls(null);
    const codes = ['KeyW', 'KeyE', 'Space', 'KeyT', 'Digit1', 'KeyQ', 'Escape', 'ShiftLeft'];
    for (let k = 0; k < 2000; k++) {
      c.bind('keys', ACTIONS[(k * 7) % ACTIONS.length]!, k % 3, k % 5 ? codes[(k * 13) % codes.length]! : null);
      const keys = c.of('keys');
      expect(ACTIONS.filter((a) => new Set(keys[a]).size < keys[a].length || keys[a].length > SLOTS), `step ${k}`).toEqual([]);
      expect(clashes(keys), `step ${k}`).toEqual([]);
    }
  });
});

describe('a later version of the game', () => {
  /** What the player has set with the keys of today, in a game that begins with other ones. */
  const later = (set: (c: Controls) => void, keys: Partial<Record<Action, string[]>>) => {
    const place = shelf();
    set(new Controls(place));
    const c = new Controls(place);
    c.introduce('keys', { ...DEFAULT_KEYS, ...keys });
    return { c, place };
  };

  it('may give a key to something new that the player has given away: it stays where the player has put it', () => {
    const mine = (old: Controls) => old.bind('keys', 'autodrive', 0, 'Slash');
    const { c, place } = later(mine, { nextLandmark: ['Slash'] });
    expect([c.of('keys').autodrive, c.of('keys').nextLandmark]).toEqual([['Slash'], []]);
    expect(later(mine, { stats: ['Slash', 'F3'] }).c.of('keys').stats, 'the other key is still there').toEqual(['F3']);
    expect(later(mine, { flyFast: ['Slash'] }).c.of('keys').flyFast, 'these two never meet').toEqual(['Slash']);
    c.bind('keys', 'camera', 0, 'KeyK'); // whatever is changed next
    const again = new Controls(place);
    again.introduce('keys', c.first('keys'));
    expect(again.of('keys')).toEqual(c.of('keys'));
    c.reset('keys', 'nextLandmark'); // unless the player wants it otherwise
    expect([c.of('keys').autodrive, c.of('keys').nextLandmark]).toEqual([[], ['Slash']]);
    c.reset('keys');
    expect(c.of('keys').nextLandmark).toEqual(['Slash']);
  });

  it('leaves the buttons and keys alone that somebody has chosen before there were turn signals and a horn', () => {
    // as the version before has saved them: what each action had at first there is not in the list
    const saved = {
      keys: { camera: ['KeyY'], autodrive: ['Comma'], instruments: ['Digit8', 'Digit0'], wipers: [] },
      pad: { trailer: ['b15'], gearbox: [], instruments: ['b10'], camera: ['b14'] },
    };
    const c = new Controls(shelf(JSON.stringify({ format: 1, boards: saved, dials: {}, devices: {} })));
    for (const [board, own] of Object.entries(saved)) for (const [action, codes] of Object.entries(own)) expect(c.of(board)[action as Action], `${board}: ${action}`).toEqual(codes);
    const { signalLeft, signalRight, hazards, horn, sound } = c.of('keys');
    expect({ signalLeft, signalRight, hazards, horn, sound }, 'they get what is left').toEqual({ signalLeft: [], signalRight: ['Period'], hazards: [], horn: [], sound: [] });
    expect([c.of('pad').signalLeft, c.of('pad').signalRight, c.of('pad').horn]).toEqual([[], [], []]);
    expect([clashes(c.of('keys')), clashes(c.of('pad'))]).toEqual([[], []]);
    c.reset('pad');
    expect([c.of('pad').signalLeft, c.of('pad').horn, c.of('pad').trailer], 'until the page is reset').toEqual([['b14'], ['b10'], []]);
    const untouched = new Controls(shelf(JSON.stringify({ format: 1, boards: { pad: { reset: ['b16'] } }, dials: {}, devices: {} })));
    expect([untouched.of('pad').reset, untouched.of('pad').signalLeft, untouched.of('pad').horn]).toEqual([['b16'], ['b14'], ['b10']]);
  });

  it('never makes one key do two things at once, whatever has been set', () => {
    const actions = ACTIONS.filter((a) => a !== 'pause');
    for (let round = 0; round < 200; round++) {
      const pick = (k: number) => actions[(round * 7 + k * 11) % actions.length]!;
      const code = (k: number) => `Key${String.fromCharCode(65 + ((round * 5 + k * 3) % 26))}`;
      const { c } = later((old) => { for (let k = 0; k < 6; k++) old.bind('keys', pick(k), k % 2, code(k)); }, { [pick(9)]: [code(1), code(2)], [pick(10)]: [code(4)] });
      expect(clashes(c.of('keys')), `round ${round}`).toEqual([]);
    }
  });
});

describe('dials and devices', () => {
  it('stay inside their range and come back after a reload', () => {
    const place = shelf();
    const c = new Controls(place);
    c.turn('seatView', 500);
    c.turn('vibration', 0.25);
    c.turn('headMovement', NaN);
    const again = new Controls(place);
    expect(['seatView', 'vibration', 'headMovement', 'mouseLook'].map((n) => again.dial(n as DialName))).toEqual([DIALS.seatView.most, 0.25, DIALS.headMovement.start, 1]);
    again.turn('vibration', again.start('vibration'));
    expect(new Controls(place).dial('vibration')).toBe(DIALS.vibration.start);
  });

  it('remembers each wheel by itself', () => {
    const place = shelf();
    const c = new Controls(place);
    c.introduce('046d-c24f', { throttle: ['A2-'], shiftUp: ['b4'] });
    c.bind('046d-c24f', 'camera', 0, 'b3');
    c.setDevice('046d-c24f', { kind: 'wheel', rotation: 540, ends: { a2: [1, -0.9] } });
    const again = new Controls(place);
    again.introduce('046d-c24f', { throttle: ['A2-'], shiftUp: ['b4'] });
    expect([again.of('046d-c24f').throttle, again.of('046d-c24f').camera, again.of('046d-c24f').brake]).toEqual([['A2-'], ['b3'], []]);
    expect(again.device('046d-c24f')).toEqual({ kind: 'wheel', rotation: 540, ends: { a2: [1, -0.9] } });
    expect(again.device('something else')).toEqual({});
  });

  it('keeps what the assistant has found out about a wheel, but only what makes sense', () => {
    const place = shelf();
    new Controls(place).setDevice('1111-2222', { kind: 'wheel', found: { throttle: ['A2-'], left: ['a0-'] } });
    expect(new Controls(place).device('1111-2222').found).toEqual({ throttle: ['A2-'], left: ['a0-'] });
    const odd = new Controls(shelf('{"format":1,"devices":{"x":{"found":{"throttle":"A2-","brake":[7],"nothing":["b1"],"camera":["b1","b2","b3"]}},"y":{"found":3}}}'));
    expect([odd.device('x').found, odd.device('y').found]).toEqual([{ camera: ['b1', 'b2'] }, undefined]);
  });
});

describe('what was saved', () => {
  it.each([
    'nonsense', '[]', '7', '{"format":2}', '{"format":1,"boards":7,"dials":[],"devices":"x"}',
    '{"format":1,"boards":{"keys":{"throttle":"KeyW","brake":[1,2],"nothing":["Slash"]}},"dials":{"seatView":"wide","nothing":3},"devices":{"x":{"kind":"boat","rotation":-3,"ends":{"a1":[1]}}}}',
  ])('is ignored where it makes no sense: %s', (content) => {
    const c = new Controls(shelf(content));
    expect(c.of('keys')).toEqual(DEFAULT_KEYS);
    expect(c.dial('seatView')).toBe(DIALS.seatView.start);
    expect(c.device('x')).toEqual(content.includes('boat') ? { ends: {} } : {});
  });

  it('is done without where the browser keeps nothing', () => {
    const c = new Controls({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} });
    c.bind('keys', 'reset', 0, 'Backspace');
    expect(c.of('keys').reset).toEqual(['Backspace']);
  });
});
