/** Gamepads and steering wheels, as the browser reports them, and what the game makes of them. */
import { describe, expect, it } from 'vitest';
import { canShare, DEFAULT_KEYS, type Action, type Bindings } from '../../src/config/controls';
import { AS_GAMEPAD, padActions, WHEELS } from '../../src/config/wheels';
import { Controls } from '../../src/input/Controls';
import { Devices, type Device } from '../../src/input/Devices';
import { makeOf, nameOf, numbering, soundsLikeWheel } from '../../src/input/identity';
import { read, wayOf } from '../../src/input/parts';
import { act, CHROME, CHROME_LINUX, FakePad, FakeWheel, SAFARI, type Pretended, type WheelHabits } from './pretendedPads';

const readings = (axes: number[], buttons: number[] = []) => ({ axes, buttons: buttons.map((value) => ({ value, pressed: value > 0.5 })) });
const ACTIONS = Object.keys(DEFAULT_KEYS) as Action[];

describe('parts of a device', () => {
  it('buttons and triggers give how far they are pressed', () => {
    const pad = readings([], [0, 1, 0.3]);
    expect(['b0', 'b1', 'b2', 'b9'].map((part) => read(pad, part))).toEqual([0, 1, 0.3, 0]);
  });

  it('a stick has two halves', () => {
    expect([-1, -0.4, 0, 0.4, 1].map((v) => [read(readings([v]), 'a0-'), read(readings([v]), 'a0+')])).toEqual([[1, 0], [0.4, 0], [0, 0], [0, 0.4], [0, 1]]);
  });

  it('a pedal goes from one end of its axis to the other, whichever way round, or as far as it was found to go', () => {
    expect([1, 0.5, 0, -1].map((v) => read(readings([0, 0, v]), 'A2-'))).toEqual([0, 0.25, 0.5, 1]);
    expect([-1, 0, 1].map((v) => read(readings([0, 0, v]), 'A2+'))).toEqual([0, 0.5, 1]);
    const ends = { A2: [0.9, -0.7] } as const;
    expect([1, 0.9, 0.1, -0.7, -1].map((v) => Math.round(read(readings([0, 0, v]), 'A2-', ends) * 1000) / 1000)).toEqual([0, 0, 0.5, 1, 1]);
  });

  it('a wheel whose middle is off has each half measured from there', () => {
    const ends = { 'a0-': [0.1, -1], 'a0+': [0.1, 1] } as const;
    expect([0.1, 0.55, 1, -0.45, -1].map((v) => read(readings([v]), 'a0+', ends) - read(readings([v]), 'a0-', ends)).map((v) => Math.round(v * 1000) / 1000 || 0)).toEqual([0, 0.5, 1, -0.5, -1]);
  });

  it('a direction pad that is one axis has four ways, and two at once between them', () => {
    const pressed = (v: number) => ['u', 'r', 'd', 'l'].filter((way) => read(readings([...Array(9).fill(0), v]), `h9${way}`) > 0).join('');
    const round = Array.from({ length: 8 }, (_, k) => pressed(-1 + (2 * k) / 7));
    expect(round).toEqual(['u', 'ur', 'r', 'rd', 'd', 'dl', 'l', 'ul']);
    for (const idle of [9 / 7, 1.2857142686843872, 3.2857141494750977]) expect(pressed(idle)).toBe('');
    expect([pressed(0), wayOf(0)], 'before its first word').toEqual(['', null]);
  });

  it('what is not there is never pressed', () => {
    for (const part of ['b3', 'a7+', 'A7-', 'h9u', 'x', '']) expect(read(readings([]), part), part).toBe(0);
  });
});

describe('who made it', () => {
  it.each([
    ['G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', '046d-c24f', 'G29 Driving Force Racing Wheel'],
    ['Logitech G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', '046d-c24f', 'Logitech G29 Driving Force Racing Wheel'],
    ['046d-c24f-G29 Driving Force Racing Wheel', '046d-c24f', 'G29 Driving Force Racing Wheel'],
    ['46d-c24f-G29 Driving Force Racing Wheel', '046d-c24f', 'G29 Driving Force Racing Wheel'],
    ['eb7-20-FANATEC Wheel', '0eb7-0020', 'FANATEC Wheel'],
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', '054c-0ce6', 'DualSense Wireless Controller'],
    ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', null, 'Xbox 360 Controller'],
    ['Xbox Wireless Controller Extended Gamepad', null, 'Xbox Wireless Controller'],
    ['xinput', null, 'xinput'],
    ['', null, 'Unknown controller'],
  ])('%s', (id, make, name) => {
    expect([makeOf(id), nameOf(id)]).toEqual([make, name]);
  });

  it('things that call themselves wheels are taken for wheels, gamepads are not', () => {
    for (const id of ['Xbox 360 Controller (XInput STANDARD WHEEL)', 'PXN V9 Racing Wheel', 'HE SIM PEDALS', 'FANATEC Wheel']) expect(soundsLikeWheel(id), id).toBe(true);
    for (const id of ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Wireless Controller', 'USB Gamepad', 'xinput', 'Joy-Con (L)']) expect(soundsLikeWheel(id), id).toBe(false);
  });

  it('browsers number the axes in different ways', () => {
    const firefox = (system: string) => `Mozilla/5.0 (${system}; rv:162.0) Gecko/20100101 Firefox/162.0`;
    expect([CHROME, `${CHROME} Edg/160.0.0.0`, firefox('Windows NT 10.0; Win64; x64'), CHROME.replace('Windows NT 10.0; Win64; x64', 'Macintosh; Intel Mac OS X 10_15_7')].map(numbering)).toEqual(Array(4).fill('usage'));
    expect([CHROME_LINUX, firefox('X11; Linux x86_64')].map(numbering)).toEqual(['linux', 'linux']);
    expect([SAFARI, firefox('Macintosh; Intel Mac OS X 10.15'), ''].map(numbering)).toEqual(['other', 'other', 'other']);
  });
});

describe('the table of wheels', () => {
  const rows = Object.entries(WHEELS);

  it.each(rows)('%s makes sense', (id, w) => {
    expect(id).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}$/);
    expect(w.rotation ?? 900).toBeGreaterThanOrEqual(180);
    for (const axes of [w.usage, w.linux]) {
      if (!axes) continue;
      const parts = [axes.throttle, axes.brake].filter((p) => p !== undefined);
      expect(parts.length, 'both pedals or none').not.toBe(1);
      for (const part of parts) expect(part).toMatch(/^A\d[+-]$/);
      expect(new Set(parts.map((p) => p.slice(1, -1))).size, 'on different axes').toBe(parts.length);
      if (w.steers) expect(parts.some((p) => p.startsWith('A0'))).toBe(false);
      if (axes.pad) expect(new Set(axes.pad).size).toBe(4);
    }
    for (const part of Object.values(w.does ?? {}).flat()) expect(w.names, part).toHaveProperty(part);
  });

  it.each([...rows.map(([id, w]) => [id, { ...(w.usage?.pad ? padActions(w.usage.pad, w.does) : {}), ...w.does }] as const), ['as a gamepad', AS_GAMEPAD] as const])('%s: no button does two things at once', (_id, does: Partial<Bindings>) => {
    for (const a of ACTIONS) for (const b of ACTIONS) if (a < b && !canShare(a, b)) expect((does[a] ?? []).filter((part) => does[b]?.includes(part)), `${a} and ${b}`).toEqual([]);
  });

  it('wheels with enough buttons have everything that a drive needs', () => {
    for (const id of ['046d-c24f', '046d-c266', '046d-c262', '046d-c26e', '046d-c276', '044f-b677']) {
      const w = WHEELS[id]!;
      const does = { ...padActions(w.usage!.pad!, w.does), ...w.does };
      for (const a of ['shiftUp', 'shiftDown', 'handbrake', 'camera', 'reset', 'pause', 'map', 'engineBrake', 'trailer', 'gearbox', 'autodrive', 'stability', 'lookLeft', 'lookRight', 'lookBack'] as const) {
        expect(does[a], `${w.name}: ${a}`).toHaveLength(1);
      }
    }
  });
});

/** The devices of one computer, and what the game was told. */
function room(browser: string, ...things: Pretended[]) {
  const controls = new Controls(null);
  const devices = new Devices(controls, () => things.map((t) => (t.plugged ? t.pad : null)), browser);
  const told: string[] = [];
  const down: string[] = [];
  devices.events.on('found', (d) => told.push(`found ${d.name}`));
  devices.events.on('lost', (d) => told.push(`lost ${d.name}`));
  devices.events.on('down', ({ part }) => down.push(part));
  const frame = (dt = 1 / 60) => devices.poll(dt);
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) frame(); };
  frame();
  const way = (d: Device, action: Action) => Math.max(0, ...controls.of(d.board)[action].map((part) => devices.read(d.board, part)));
  return { controls, devices, told, down, frame, run, way, only: () => devices.list[0]! };
}
/** A G29 as Chrome on Windows shows it. */
const g29 = (more: WheelHabits = {}) => new FakeWheel({ id: 'G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', hat: [9, 1.2857142686843872], asleep: 0, ...more });

describe('wheels that are known', () => {
  it.each<[string, string, WheelHabits, string]>([
    ['Logitech G29', CHROME, { id: 'G29 (Vendor: 046d Product: c24f)' }, 'Logitech G29'],
    ['Logitech G29 on Linux', CHROME_LINUX, { id: '046d-c24f-G29', axes: 6, brake: [3, 1, -1] }, 'Logitech G29'],
    ['Logitech G920, whose throttle stops halfway', CHROME, { id: 'G920 (Vendor: 046d Product: c262)', gas: [1, 1, -1], brake: [2, 1, -1] }, 'Logitech G920'],
    ['Logitech RS50', CHROME, { id: 'RS50 (Vendor: 046d Product: c276)', gas: [3, -1, 1], brake: [4, -1, 1] }, 'Logitech RS50'],
    ['Thrustmaster T150', CHROME, { id: 'T150 (Vendor: 044f Product: b677)', gas: [5, 1, -1], brake: [1, 1, -1], stuck: { 6: -1 } }, 'Thrustmaster T150'],
    ['Fanatec DD in Safari\'s spelling', `${CHROME}`, { id: 'eb7-20-FANATEC Wheel' }, 'Fanatec DD'],
    ['MOZA R5', CHROME, { id: 'MOZA R5 Base (Vendor: 346e Product: 0004)', gas: [2, -1, 1], brake: [5, -1, 1], axes: 8 }, 'MOZA R5'],
  ])('%s works without being set up', (_name, browser, habits, name) => {
    const w = new FakeWheel({ asleep: 0, ...habits });
    const r = room(browser, w);
    expect(r.only()).toMatchObject({ kind: 'wheel', name, ready: true, note: null });
    expect(['throttle', 'brake', 'left', 'right'].map((a) => r.way(r.only(), a as Action)), 'before it is touched').toEqual([0, 0, 0, 0]);
    act(w, { angle: 90 }, 0.3, r.frame);
    expect(r.way(r.only(), 'right')).toBeCloseTo(0.2, 2);
    act(w, { gas: 1 }, 0.3, r.frame);
    expect([r.way(r.only(), 'throttle'), r.way(r.only(), 'brake')]).toEqual([1, 0]);
    act(w, { gas: 0, brake: 0.5, angle: -45 }, 0.3, r.frame);
    expect(r.way(r.only(), 'throttle')).toBe(0);
    expect(r.way(r.only(), 'brake')).toBeCloseTo(0.5, 2);
    expect([r.way(r.only(), 'left'), r.way(r.only(), 'right')]).toEqual([expect.closeTo(0.1, 2), 0]);
  });

  it('in Safari only their buttons are sure: they have to be shown to the game', () => {
    const r = room(SAFARI, g29({ id: '46d-c24f-G29 Driving Force Racing Wheel', axes: 4 }));
    expect(r.only()).toMatchObject({ name: 'Logitech G29', ready: false });
    expect(r.controls.of('046d-c24f')).toMatchObject({ throttle: [], left: [], shiftUp: ['b4'], pause: ['b9'] });
  });

  it('say what is wrong with them', () => {
    expect(room(CHROME, new FakeWheel({ id: 'x (Vendor: 046d Product: c260)' })).only()).toMatchObject({ ready: false, note: expect.stringMatching(/G HUB/) });
    expect(room(CHROME_LINUX, new FakeWheel({ id: 'x (Vendor: 044f Product: b677)', axes: 6, gas: [2, 1, -1], brake: [1, 1, -1] })).only()).toMatchObject({ ready: true, note: expect.stringMatching(/Firefox/) });
    expect(room(CHROME_LINUX, g29({ axes: 6, brake: [3, 1, -1] })).only().note).toBe(null);
  });

  it('have names for their parts', () => {
    const { devices } = room(CHROME, g29());
    expect(['b4', 'b0', 'h9l', 'A2-', 'A5-', 'a0-', 'b17'].map((part) => devices.partName('046d-c24f', part))).toEqual(['Right paddle', 'Cross', 'Pad left', 'Throttle', 'Brake', 'Wheel left', null]);
    expect(devices.partName('pad', 'b0')).toBe(null);
    expect(devices.rotation('046d-c24f')).toBe(900);
  });
});

describe('pedals are not believed at once', () => {
  it('a wheel that has said nothing yet presses nothing', () => {
    const w = g29();
    const r = room(CHROME, w);
    expect(r.devices.raw(r.only())!.axes[2]).toBe(0); // which would be half pressed
    r.run(3);
    expect(r.way(r.only(), 'throttle')).toBe(0);
  });

  it('nor one that has a foot on it when it is plugged in, until that is taken away once', () => {
    const w = g29({ asleep: undefined });
    w.gas = 0.6;
    const r = room(CHROME, w);
    r.run(5);
    expect(r.way(r.only(), 'throttle')).toBe(0);
    act(w, { gas: 0 }, 0.2, r.frame);
    act(w, { gas: 0.6 }, 0.2, r.frame);
    expect(r.way(r.only(), 'throttle')).toBeCloseTo(0.6, 2);
  });

  it('a pedal that is not there, and reads all the way down for ever, does nothing', () => {
    const r = room(CHROME, g29({ asleep: undefined, brake: null, stuck: { 5: -1 } }));
    r.run(5);
    expect(r.way(r.only(), 'brake')).toBe(0);
  });

  it('on Linux Chrome hides a pedal until it has been pressed through its middle once: the second time it works', () => {
    const w = g29({ asleep: 'mask', axes: 6, brake: [3, 1, -1], hat: undefined });
    const r = room(CHROME_LINUX, w);
    act(w, { gas: 1 }, 0.3, r.frame);
    expect(r.way(r.only(), 'throttle')).toBe(0);
    act(w, { gas: 0 }, 0.3, r.frame);
    act(w, { gas: 1 }, 0.3, r.frame);
    expect(r.way(r.only(), 'throttle')).toBe(1);
  });

  it('pedals that the maker\'s software has turned round are noticed, because they lie at the other end from the beginning', () => {
    const w = g29({ gas: [2, -1, 1], brake: [5, -1, 1] });
    const r = room(CHROME, w);
    act(w, { angle: 20 }, 0.2, r.frame);
    expect(r.way(r.only(), 'throttle')).toBe(0);
    r.run(2);
    expect(r.way(r.only(), 'throttle')).toBe(0);
    act(w, { gas: 1 }, 0.3, r.frame);
    expect([r.way(r.only(), 'throttle'), r.way(r.only(), 'brake')]).toEqual([1, 0]);
    act(w, { gas: 0 }, 0.3, r.frame);
    expect(r.way(r.only(), 'throttle')).toBe(0);
  });

  it('but a foot that presses hard is not mistaken for that', () => {
    const w = g29();
    const r = room(CHROME, w);
    act(w, { gas: 1 }, 0.1, r.frame);
    r.run(6);
    act(w, { gas: 0 }, 0.1, r.frame);
    expect(r.way(r.only(), 'throttle')).toBe(0);
    act(w, { gas: 1 }, 0.1, r.frame);
    expect(r.way(r.only(), 'throttle')).toBe(1);
  });

  it('after the page was hidden a pedal has to be seen let go again', () => {
    const page = new EventTarget();
    (globalThis as { document?: unknown }).document = page;
    try {
      const w = g29({ asleep: undefined });
      const r = room(CHROME, w);
      act(w, { gas: 0.8 }, 0.2, r.frame);
      expect(r.way(r.only(), 'throttle')).toBeCloseTo(0.8, 2);
      page.dispatchEvent(new Event('visibilitychange')); // the foot is taken away meanwhile, but the browser goes on saying 0.8
      r.run(2);
      expect(r.way(r.only(), 'throttle')).toBe(0);
      act(w, { gas: 0 }, 0.1, r.frame);
      act(w, { gas: 0.5 }, 0.1, r.frame);
      expect(r.way(r.only(), 'throttle')).toBeCloseTo(0.5, 2);
    } finally { delete (globalThis as { document?: unknown }).document; }
  });
});

describe('what a thing is', () => {
  it('a standard gamepad is a gamepad, and needs nothing', () => {
    const r = room(CHROME, new FakePad());
    expect(r.only()).toEqual({ board: 'pad', id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', kind: 'pad', name: 'Gamepad', index: 0, ready: true, note: null });
  });

  it('the player can declare it a wheel, and back, without touching the buttons of other gamepads', () => {
    const wheel = new FakePad(0, { id: 'Thing (STANDARD GAMEPAD)' });
    const r = room(CHROME, wheel, new FakePad(1));
    r.devices.declare(r.only(), 'wheel');
    r.frame();
    expect(r.devices.list.map((d) => [d.kind, d.board, d.ready])).toEqual([['wheel', 'Thing (STANDARD GAMEPAD)', true], ['pad', 'pad', true]]);
    expect(r.controls.of('Thing (STANDARD GAMEPAD)')).toMatchObject({ left: ['a0-'], throttle: ['b7'], brake: ['b6'] });
    r.controls.bind('Thing (STANDARD GAMEPAD)', 'camera', 0, 'b7');
    expect(r.controls.of('pad').throttle).toEqual(['b7']);
    r.devices.declare(r.only(), 'pad');
    r.frame();
    expect(r.only()).toMatchObject({ kind: 'pad', board: 'pad' });
  });

  it('a wheel that looks like a gamepad is recognised by its maker or by its name', () => {
    for (const id of ['HORI RACING WHEEL APEX (STANDARD GAMEPAD Vendor: 0f0d Product: 00a4)', 'Xbox 360 Controller (XInput STANDARD WHEEL)']) {
      const r = room(CHROME, new FakePad(0, { id }));
      expect(r.only(), id).toMatchObject({ kind: 'wheel', ready: true });
      expect(r.controls.of(r.only().board).throttle).toEqual(['b7']);
    }
  });

  it('something unknown is not ready until it has been shown to the game', () => {
    const r = room(CHROME, new FakeWheel({ id: 'Unheard Of (Vendor: 1111 Product: 2222)' }));
    expect(r.only()).toMatchObject({ kind: 'pad', board: '1111-2222', ready: false, name: 'Unheard Of' });
    r.controls.setDevice('1111-2222', { kind: 'wheel', rotation: 540, ends: { 'A2-': [1, -0.8] }, found: { left: ['a0-'], right: ['a0+'], throttle: ['A2-'] } });
    r.frame();
    expect(r.only()).toMatchObject({ kind: 'wheel', ready: true });
    expect([r.devices.rotation('1111-2222'), r.controls.of('1111-2222').throttle]).toEqual([540, ['A2-']]);
  });
});

describe('plugging in and pulling out', () => {
  it('is noticed, once each time, and what comes back works at once', () => {
    const w = g29();
    const pad = new FakePad(1);
    const r = room(CHROME, w, pad);
    r.run(0.5);
    act(w, { gas: 1 }, 0.2, r.frame);
    w.plugged = false;
    r.run(0.5);
    expect(r.devices.list.map((d) => d.name)).toEqual(['Gamepad']);
    expect(r.devices.read('046d-c24f', 'A2-')).toBe(0);
    w.gas = 0;
    w.plugged = true;
    r.run(0.1);
    act(w, { gas: 1 }, 0.2, r.frame);
    expect(r.devices.read('046d-c24f', 'A2-')).toBe(1);
    expect(r.told).toEqual(['found Logitech G29', 'found Gamepad', 'lost Logitech G29', 'found Logitech G29']);
  });

  it('a wheel that comes back as another one when its software starts is a new one', () => {
    const w = new FakeWheel({ id: 'x (Vendor: 046d Product: c294)' });
    const r = room(CHROME, w);
    Object.assign(w.how, { id: 'x (Vendor: 046d Product: c24f)' });
    r.frame();
    expect(r.told).toEqual(['found Logitech wheel', 'lost Logitech wheel', 'found Logitech G29']);
  });

  it('a wheel that the browser shows twice presses each button once, even if the second one lags behind. Two gamepads are two', () => {
    const presses = ([one, two]: { down(on: boolean): void; thing: Pretended }[]) => {
      const r = room(CHROME, one!.thing, two!.thing);
      for (const lag of [0, 1, 4]) {
        for (const on of [true, false]) {
          one!.down(on);
          for (let k = 0; k < lag; k++) r.frame();
          two!.down(on);
          r.frame();
          r.frame();
        }
      }
      return [r.devices.boards.length, ...r.down];
    };
    const wheels = [0, 1].map((index) => new FakeWheel({ id: 'FANATEC Wheel (Vendor: 0eb7 Product: 0020)', index }));
    expect(presses(wheels.map((thing) => ({ thing, down: (on) => { if (on) thing.down.add(5); else thing.down.delete(5); } })))).toEqual([1, 'b5', 'b5', 'b5']);
    const pads = [0, 1].map((index) => new FakePad(index));
    expect(presses(pads.map((thing) => ({ thing, down: (on) => { thing.buttons[0] = Number(on); } })))).toEqual([1, ...Array.from({ length: 6 }, () => 'b0')]);
  });

  it('a browser that shows none, or forbids it, is no trouble', () => {
    const r = new Devices(new Controls(null), () => []);
    r.poll();
    expect(r.list).toEqual([]);
    const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
    try {
      for (const [navigator, allowed] of [
        [{ getGamepads() { throw new Error('SecurityError'); } }, false], [{}, false], [{ getGamepads: () => [null, null] }, true], [{ getGamepads: () => [new FakePad().pad, null] }, true],
      ] as const) {
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigator });
        const devices = new Devices(new Controls(null));
        devices.poll();
        devices.poll();
        expect(devices.allowed).toBe(allowed);
      }
    } finally { Object.defineProperty(globalThis, 'navigator', before); }
  });
});

describe('listening for a part', () => {
  const hear = (browser: string, thing: Pretended, kind: Device['kind'], go: (run: (seconds: number) => void, frame: () => void) => void): string[] => {
    const r = room(browser, thing);
    r.run(0.2);
    const heard: string[] = [];
    r.devices.listen(kind, (_, part) => heard.push(part));
    go(r.run, r.frame);
    r.run(1);
    return heard;
  };

  it('hears buttons, triggers and sticks of a gamepad at once, but not what was held before', () => {
    const pad = new FakePad(0, { trembles: 0.02 });
    pad.buttons[0] = 1; // whoever opened the dialog with A still holds it
    expect(hear(CHROME, pad, 'pad', (run) => { run(0.5); pad.buttons[0] = 0; run(0.1); pad.buttons[7] = 0.8; run(0.03); })).toEqual(['b7']);
    const stick = new FakePad(0, { trembles: 0.02 });
    expect(hear(CHROME, stick, 'pad', (_run, frame) => act(stick, { rightY: -0.9 }, 0.1, frame))).toEqual(['a3-']);
    const flick = new FakePad(); // pushed all the way between two slow frames, from exactly 0
    expect(hear(CHROME, flick, 'pad', (_run, frame) => { flick.y = -1; frame(); flick.y = 0; frame(); })).toEqual(['a1-']);
    const again = new FakePad();
    again.buttons[0] = 1;
    expect(hear(CHROME, again, 'pad', (run) => { again.buttons[0] = 0; run(0.1); again.buttons[0] = 1; run(0.1); })).toEqual(['b0']);
  });

  it.each<[string, WheelHabits, (w: FakeWheel, frame: () => void) => void, string]>([
    ['a pedal that rests at +1', {}, (w, f) => { act(w, { gas: 1 }, 0.3, f); act(w, { gas: 0 }, 0.3, f); }, 'A2-'],
    ['a pedal that rests at -1', { brake: [5, -1, 1] }, (w, f) => { act(w, { brake: 1 }, 0.3, f); act(w, { brake: 0 }, 0.3, f); }, 'A5+'],
    ['a pedal that has said nothing yet', { asleep: 0 }, (w, f) => { act(w, { gas: 1 }, 0.3, f); act(w, { gas: 0 }, 0.3, f); }, 'A2-'],
    ['a pedal behind the guard of Chrome on Linux', { asleep: 'mask' }, (w, f) => { act(w, { gas: 1 }, 0.3, f); act(w, { gas: 0 }, 0.3, f); }, 'A2-'],
    ['a pedal that shares its axis', { combined: [1, -1, 1] }, (w, f) => { act(w, { brake: 1 }, 0.3, f); act(w, { brake: 0 }, 0.3, f); }, 'a1+'],
    ['the wheel, which stays where it is', {}, (w, f) => act(w, { angle: -400 }, 0.8, f), 'a0-'],
    ['the direction pad', { hat: [9, 3.2857142857], asleep: 0 }, (w, f) => { w.hatAt = 2; act(w, {}, 0.2, f); w.hatAt = null; }, 'h9r'],
    ['a button', {}, (w, f) => { w.down.add(12); act(w, {}, 0.1, f); }, 'b12'],
  ])('on an unknown wheel hears %s', (_name, habits, move, part) => {
    const w = new FakeWheel({ id: 'Unheard Of Wheel (Vendor: 1111 Product: 2222)', ...habits });
    expect(hear(CHROME, w, 'wheel', (_run, frame) => move(w, frame))).toEqual([part]);
  });

  it('only hears the kind that was asked for, and can be stopped', () => {
    const pad = new FakePad();
    expect(hear(CHROME, pad, 'wheel', (run) => { pad.buttons[3] = 1; run(0.2); })).toEqual([]);
    const r = room(CHROME, pad);
    const heard: string[] = [];
    r.devices.listen('pad', (_, part) => heard.push(part))();
    pad.buttons[2] = 1;
    r.run(0.1);
    expect(heard).toEqual([]);
  });

  it('tells which parts go down, with their right names', () => {
    const w = g29({ asleep: undefined });
    const r = room(CHROME, w);
    w.hatAt = 0;
    r.run(0.1);
    w.hatAt = null;
    r.run(0.1);
    act(w, { gas: 1 }, 0.2, r.frame);
    act(w, { gas: 0.4 }, 0.2, r.frame); // not let go yet
    act(w, { gas: 1 }, 0.2, r.frame);
    expect(r.down).toEqual(['h9u', 'A2-']);
  });
});
