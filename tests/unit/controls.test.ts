/** What the player can set on the controls screen, and how it is kept. */
import { describe, expect, it } from 'vitest';
import { canShare, DEFAULT_KEYS, DEFAULT_PAD, DIALS, meant, suits, type Action, type DialName } from '../../src/config/controls';
import { Controls, MENU_KEY, SLOTS, type Storage } from '../../src/input/Controls';

const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];
/** Stands in for the browser's storage. */
function shelf(content: string | null = null): Storage & { content: string | null } {
  return {
    content, getItem() { return this.content; }, setItem(_key: string, value: string) { this.content = value; }, removeItem() { this.content = null; },
  };
}

describe('default keys and buttons', () => {
  it.each([['keys', DEFAULT_KEYS], ['pad', DEFAULT_PAD]] as const)('%s: nothing does two things at once', (_name, board) => {
    for (const a of ACTIONS) {
      expect(board[a].length, a).toBeLessThanOrEqual(SLOTS);
      for (const b of ACTIONS) {
        if (a === b || canShare(a, b)) continue;
        expect(board[a].filter((c) => board[b].includes(c)), `${a} and ${b}`).toEqual([]);
      }
    }
  });

  it('a gamepad has everything that driving needs', () => {
    for (const a of [
      'throttle', 'brake', 'left', 'right', 'handbrake', 'shiftUp', 'shiftDown', 'gearbox', 'stability', 'engineBrake', 'trailer', 'mirrors', 'autodrive', 'camera', 'reset', 'pause', 'map',
      'lookLeft', 'lookRight', 'lookUp', 'lookDown', 'lookBack', 'zoomIn', 'zoomOut',
    ] as const) expect(DEFAULT_PAD[a], a).toHaveLength(1);
    expect(Object.values(DEFAULT_PAD).flat(), 'the left stick is pressed by accident').not.toContain('b10');
  });

  it('two actions share a button only if they never meet: driving and flying, one for the car and one for the truck, or zooming and what can wait', () => {
    expect([canShare('shiftUp', 'flyUp'), canShare('stability', 'mirrors'), canShare('stability', 'antiLock'), canShare('trailer', 'flyDown'), canShare('autodrive', 'zoomIn'), canShare('zoomOut', 'mirrors')]).toEqual(Array(6).fill(true));
    for (const needed of ['camera', 'viewChase', 'reset', 'pause', 'map', 'lookLeft', 'throttle', 'left', 'handbrake', 'shiftUp', 'gearbox', 'zoomOut'] as const) expect(canShare('zoomIn', needed), needed).toBe(false);
    expect([canShare('shiftUp', 'shiftDown'), canShare('engineBrake', 'mirrors'), canShare('gearbox', 'trailer'), canShare('camera', 'flyUp'), canShare('reset', 'pause')]).toEqual([false, false, false, false, false]);
    for (const a of ACTIONS) {
      expect(suits(a, 'car') || suits(a, 'truck'), a).toBe(true);
      for (const b of ACTIONS) {
        expect(canShare(a, b), `${a} and ${b}`).toBe(canShare(b, a));
        if (!canShare(a, b) || /^(fly|zoom)/.test(a) || /^(fly|zoom)/.test(b)) continue;
        expect((['car', 'truck'] as const).filter((v) => suits(a, v) && suits(b, v)), `${a} and ${b}`).toEqual([]);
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
    c.bind('keys', 'pause', 0, 'KeyY');
    c.bind('keys', 'pause', 0, null);
    expect([c.of('keys').reset, c.of('keys').pause]).toEqual([['KeyR'], [MENU_KEY]]);
    c.bind('keys', 'pause', 1, 'KeyY');
    expect(c.of('keys').pause).toEqual([MENU_KEY, 'KeyY']);
    const again = new Controls(shelf(JSON.stringify({ format: 1, boards: { keys: { pause: ['KeyY'] } } })));
    expect(again.of('keys').pause).toEqual([MENU_KEY, 'KeyY']);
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
      for (const a of ACTIONS) {
        const own = c.of('keys')[a];
        expect(new Set(own).size).toBe(own.length);
        expect(own.length).toBeLessThanOrEqual(SLOTS);
        for (const b of ACTIONS) if (a < b && !canShare(a, b)) expect(own.some((code) => c.of('keys')[b].includes(code)), `${a} and ${b}`).toBe(false);
      }
    }
  }, 60000);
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
    const mine = (old: Controls) => old.bind('keys', 'autodrive', 0, 'KeyY');
    const { c, place } = later(mine, { nextLandmark: ['KeyY'] });
    expect([c.of('keys').autodrive, c.of('keys').nextLandmark]).toEqual([['KeyY'], []]);
    expect(later(mine, { stats: ['KeyY', 'F3'] }).c.of('keys').stats, 'the other key is still there').toEqual(['F3']);
    expect(later(mine, { flyFast: ['KeyY'] }).c.of('keys').flyFast, 'these two never meet').toEqual(['KeyY']);
    c.bind('keys', 'camera', 0, 'KeyK'); // whatever is changed next
    const again = new Controls(place);
    again.introduce('keys', c.first('keys'));
    expect(again.of('keys')).toEqual(c.of('keys'));
    c.reset('keys', 'nextLandmark'); // unless the player wants it otherwise
    expect([c.of('keys').autodrive, c.of('keys').nextLandmark]).toEqual([[], ['KeyY']]);
    c.reset('keys');
    expect(c.of('keys').nextLandmark).toEqual(['KeyY']);
  });

  it('never makes one key do two things at once, whatever has been set', () => {
    const actions = ACTIONS.filter((a) => a !== 'pause');
    for (let round = 0; round < 200; round++) {
      const pick = (k: number) => actions[(round * 7 + k * 11) % actions.length]!;
      const code = (k: number) => `Key${String.fromCharCode(65 + ((round * 5 + k * 3) % 26))}`;
      const { c } = later((old) => { for (let k = 0; k < 6; k++) old.bind('keys', pick(k), k % 2, code(k)); }, { [pick(9)]: [code(1), code(2)], [pick(10)]: [code(4)] });
      for (const a of ACTIONS) for (const b of ACTIONS) if (a < b && !canShare(a, b)) expect(c.of('keys')[a].filter((k) => c.of('keys')[b].includes(k)), `${round}: ${a} and ${b}`).toEqual([]);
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
    '{"format":1,"boards":{"keys":{"throttle":"KeyW","brake":[1,2],"nothing":["KeyY"]}},"dials":{"seatView":"wide","nothing":3},"devices":{"x":{"kind":"boat","rotation":-3,"ends":{"a1":[1]}}}}',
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
