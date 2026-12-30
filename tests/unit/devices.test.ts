/** Gamepads and steering wheels, as the browser reports them, and what the game makes of them. */
import { describe, expect, it } from 'vitest';
import { canShare, DEFAULT_KEYS, type Action, type Bindings } from '../../src/config/controls';
import { AS_GAMEPAD, padActions, WHEELS } from '../../src/config/wheels';
import { Controls } from '../../src/input/Controls';
import { Devices, type Device } from '../../src/input/Devices';
import { makeOf, nameOf, numbering, soundsLikeWheel } from '../../src/input/identity';
import { read, wayOf } from '../../src/input/parts';
import { act, CHROME, CHROME_LINUX, FakePad, FakeWheel, SAFARI, stamp, tread, type Pretended, type WheelHabits } from './pretendedPads';
import { withDocument } from './pretendedPage';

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
    for (const id of ['Xbox 360 Controller (XInput STANDARD WHEEL)', 'PXN V9 Racing Wheel', 'HE SIM PEDALS', 'FANATEC Wheel', 'MOZA R25 Base (Vendor: 346e Product: 0099)', 'MOZA R5 Base']) expect(soundsLikeWheel(id), id).toBe(true);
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
    // from those with the most buttons to those with the fewest: what is not on the last ones is on the keyboard, and the map has a button in the menu
    const all: readonly Action[] = ['shiftUp', 'shiftDown', 'handbrake', 'camera', 'reset', 'pause', 'engineBrake', 'stability', 'autodrive', 'lookLeft', 'lookRight', 'lookBack', 'signalLeft', 'signalRight', 'horn'];
    const [more, most]: Action[][] = [['map', 'trailer'], ['gearbox', 'mirrors', 'instruments']];
    for (const [ids, actions] of [
      [['046d-c24f', '046d-c266'], [...all, ...more!, ...most!]], [['046d-c276', '046d-c268', '046d-c29a', '044f-b677', '044f-b66e'], [...all, ...more!]], [['046d-c262', '046d-c26e'], all],
    ] as const) {
      for (const id of ids) {
        const w = WHEELS[id]!;
        const does = { ...padActions(w.usage!.pad!, w.does), ...w.does };
        for (const a of actions) expect(does[a], `${w.name}: ${a}`).toHaveLength(1);
      }
    }
    for (const a of all) expect(AS_GAMEPAD[a], `a wheel like a gamepad: ${a}`).toHaveLength(1);
  });

  it('have the turn signals on buttons that lie on their sides', () => {
    for (const { name, names = {}, does = {} } of Object.values(WHEELS)) {
      const [left, right] = [does.signalLeft, does.signalRight].map((parts) => names[parts?.[0] ?? '']);
      if (left || right) expect([['L2', 'R2'], ['LT', 'RT'], ['LSB', 'RSB']], name).toContainEqual([left, right]);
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
    ['Logitech G920, whose throttle stops three quarters of the way', CHROME, { id: 'G920 (Vendor: 046d Product: c262)', gas: [1, 1, -0.45], brake: [2, 1, -1] }, 'Logitech G920'],
    ['Logitech RS50', CHROME, { id: 'RS50 (Vendor: 046d Product: c276)', gas: [3, -1, 1], brake: [4, -1, 1] }, 'Logitech RS50'],
    ['Thrustmaster T150', CHROME, { id: 'T150 (Vendor: 044f Product: b677)', gas: [5, 1, -1], brake: [1, 1, -1], stuck: { 6: -1 } }, 'Thrustmaster T150'],
    ['Fanatec DD in Safari\'s spelling', `${CHROME}`, { id: 'eb7-20-FANATEC Wheel' }, 'Fanatec DD'],
    ['MOZA R5', CHROME, { id: 'MOZA R5 Base (Vendor: 346e Product: 0004)', gas: [2, -1, 1], brake: [5, -1, 1], axes: 8 }, 'MOZA R5'],
    ['MOZA R5 with its other number', CHROME, { id: 'MOZA R5 Base (Vendor: 346e Product: 0014)', gas: [2, -1, 1], brake: [5, -1, 1], axes: 8 }, 'MOZA R5'],
  ])('%s works without being set up', (_name, browser, habits, name) => {
    const w = new FakeWheel({ asleep: 0, ...habits });
    const r = room(browser, w);
    expect(r.only()).toMatchObject({ kind: 'wheel', name, ready: true, note: null });
    expect(['throttle', 'brake', 'left', 'right'].map((a) => r.way(r.only(), a as Action)), 'before it is touched').toEqual([0, 0, 0, 0]);
    act(w, { angle: 90 }, 0.3, r.frame);
    expect(r.way(r.only(), 'right')).toBeCloseTo(0.2, 2);
    for (let k = 0; k < 3; k++) stamp(w, 'gas', r.frame);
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
  /** What the game takes the pedals for: gas and brake. */
  const feet = (r: ReturnType<typeof room>) => [r.way(r.only(), 'throttle'), r.way(r.only(), 'brake')];

  it('a wheel that has said nothing yet presses nothing', () => {
    const w = g29();
    const r = room(CHROME, w);
    expect(r.devices.raw(r.only())!.axes[2]).toBe(0); // which would be half pressed
    r.run(3);
    expect(feet(r)).toEqual([0, 0]);
  });

  it('one that has a foot on it when it is plugged in works at once, but all the way down it may just not be there: then once it moves', () => {
    for (const foot of [0.3, 0.6, 1]) {
      const w = g29({ asleep: undefined, trembles: 0.01 });
      w.gas = foot;
      const r = room(CHROME, w);
      r.run(5);
      expect(feet(r), `${foot}`).toEqual([foot < 1 ? expect.closeTo(foot, 1) : 0, 0]);
      act(w, { gas: foot - 0.1 }, 0.1, r.frame);
      expect(feet(r)).toEqual([expect.closeTo(foot - 0.1, 1), 0]);
      act(w, { gas: 0 }, 0.2, r.frame);
      expect(feet(r)[0]).toBeLessThan(0.02);
    }
  });

  it('the first press counts, however quick it is and however few pictures there are', () => {
    for (const fps of [120, 60, 30, 15, 5]) {
      const w = g29();
      const r = room(CHROME, w);
      act(w, { gas: 1 }, 0.1, r.frame, fps); // before that the wheel has said nothing
      act(w, { gas: 0.93 }, 0.2, r.frame, fps);
      expect(feet(r), `${fps} pictures a second`).toEqual([expect.closeTo(0.93, 2), 0]);
      act(w, { gas: 0 }, 0.1, r.frame, fps);
      r.run(6);
      expect(feet(r)).toEqual([0, 0]);
    }
  });

  it('pedals that are not there, and read all the way down for ever, do nothing, and do not keep others from working', () => {
    const base = new FakeWheel({ id: 'T300 (Vendor: 044f Product: b66e)', gas: null, brake: null, stuck: { 1: -1, 5: -1, 6: -1 } });
    const pedals = new FakeWheel({ id: 'MOZA CRP Pedals (Vendor: 346e Product: 0001)', index: 1, steers: null, gas: [3, -1, 1], brake: [4, -1, 1], buttons: 0 });
    const one = room(CHROME, g29({ asleep: undefined, brake: null, stuck: { 5: -1 } }));
    one.run(20);
    expect(feet(one)).toEqual([0, 0]);
    const r = room(CHROME, base, pedals);
    r.run(20);
    expect(feet(r)).toEqual([0, 0]);
    act(pedals, { gas: 1 }, 0.2, r.frame);
    expect([...feet(r), r.way(r.devices.list[1]!, 'throttle')]).toEqual([0, 0, 1]);
  });

  it('on Linux Chrome hides a pedal until it has been pressed to its middle once: from there on it works', () => {
    const w = g29({ asleep: 'mask', axes: 6, brake: [3, 1, -1], hat: undefined });
    const r = room(CHROME_LINUX, w);
    act(w, { gas: 0.4 }, 0.3, r.frame);
    expect(feet(r)).toEqual([0, 0]);
    act(w, { gas: 0.48 }, 0.3, r.frame); // and if the foot stops there
    expect(feet(r)).toEqual([expect.closeTo(0.48, 2), 0]);
    act(w, { gas: 0.8 }, 0.3, r.frame);
    expect(feet(r)).toEqual([expect.closeTo(0.8, 2), 0]);
    act(w, { gas: 1, brake: 1 }, 0.1, r.frame); // with the other foot, before the gas is let go
    act(w, { gas: 0 }, 0.1, r.frame);
    expect(feet(r)).toEqual([0, 1]);
    act(w, { gas: 0, brake: 0 }, 0.3, r.frame);
    expect(feet(r)).toEqual([0, 0]);
  });

  it('a brake that is seen for the first time while the gas is down works at once, and for as long as it is held', () => {
    const w = g29({ asleep: 'mask', axes: 6, brake: [3, 1, -1], hat: undefined });
    const r = room(CHROME_LINUX, w);
    act(w, { gas: 1 }, 0.3, r.frame);
    act(w, { brake: 1 }, 0.2, r.frame);
    for (let second = 0; second < 20; second++) {
      expect(feet(r)[1]).toBe(1);
      r.run(1);
    }
    act(w, { gas: 0, brake: 0 }, 0.1, r.frame);
    act(w, { gas: 0.6 }, 0.1, r.frame);
    expect(feet(r)).toEqual([expect.closeTo(0.6, 2), 0]);
  });

  it('nor does it matter how quick that first press is: all the way down between two pictures', () => {
    for (const hidden of [false, true]) {
      withDocument((hide) => {
        const w = g29({ asleep: 'mask', axes: 6, brake: [3, 1, -1], hat: undefined });
        const r = room(CHROME_LINUX, w);
        r.run(1);
        if (hidden) hide(true); // and even if the player has been away meanwhile
        hide(false);
        for (const at of [0.5, 1]) {
          w.brake = at;
          void w.pad; // the browser sees more of it than the game
        }
        r.run(1);
        expect(feet(r)).toEqual([0, 1]);
      });
    }
  });

  it('a foot on one pedal from the beginning does not turn the pedals round, for however long it is there', () => {
    for (const [pedal, other] of [['brake', 'gas'], ['gas', 'brake']] as const) {
      const w = new FakeWheel({ id: 'T300 (Vendor: 044f Product: b66e)', gas: [5, 1, -1], brake: [1, 1, -1], trembles: 0.01 });
      w[pedal] = 1;
      const r = room(CHROME, w);
      r.run(20);
      const now = () => ({ gas: feet(r)[0]!, brake: feet(r)[1]! });
      expect(Math.max(...feet(r))).toBeLessThan(0.02);
      act(w, { [pedal]: 0.7 }, 0.1, r.frame);
      expect(now()[pedal]).toBeCloseTo(0.7, 1);
      act(w, { [pedal]: 0 }, 0.1, r.frame);
      r.run(6);
      expect(now()[pedal]).toBeLessThan(0.02);
      act(w, { [other]: 0.6 }, 0.1, r.frame);
      expect([now()[other], now()[pedal]]).toEqual([expect.closeTo(0.6, 1), expect.closeTo(0, 1)]);
    }
  });

  it('with two feet on them from the beginning the brake counts from when it moves, and the gas after both have been lifted', () => {
    const w = g29({ asleep: undefined });
    Object.assign(w, { gas: 1, brake: 0.95 });
    const r = room(CHROME, w);
    r.run(3);
    expect(feet(r)).toEqual([0, 0]);
    act(w, { gas: 0.9, brake: 0.7 }, 0.1, r.frame);
    expect(feet(r)).toEqual([0, expect.closeTo(0.7, 2)]);
    act(w, { gas: 0, brake: 1 }, 0.1, r.frame);
    r.run(10);
    expect(feet(r)).toEqual([0, 1]);
    act(w, { brake: 0 }, 0.1, r.frame);
    act(w, { gas: 0.3, brake: 0.6 }, 0.1, r.frame);
    expect(feet(r)).toEqual([expect.closeTo(0.3, 2), expect.closeTo(0.6, 2)]);
  });

  it('once they are known, both may be pressed together for as long as anybody likes', () => {
    const w = g29();
    const r = room(CHROME, w);
    act(w, { angle: 10 }, 0.1, r.frame);
    act(w, { gas: 1, brake: 1 }, 0.1, r.frame);
    r.run(20);
    expect(feet(r)).toEqual([1, 1]);
    act(w, { gas: 0, brake: 0 }, 0.1, r.frame);
    expect(feet(r)).toEqual([0, 0]);
  });

  /** As above, but the software of its maker has turned the pedals round. */
  const turned = () => g29({ gas: [2, -1, 1], brake: [5, -1, 1] });

  it('pedals that are turned round are noticed, because all of them lie at the wrong end', () => {
    const w = turned();
    const r = room(CHROME, w);
    act(w, { angle: 20 }, 0.2, r.frame);
    expect(feet(r)).toEqual([0, 0]);
    r.run(6);
    expect(feet(r)).toEqual([0, 0]);
    act(w, { gas: 1 }, 0.3, r.frame);
    r.run(20); // up a long hill
    expect(feet(r)).toEqual([1, 0]);
    act(w, { gas: 0, brake: 0.4 }, 0.3, r.frame);
    expect(feet(r)).toEqual([0, expect.closeTo(0.4, 2)]);
  });

  it('or as soon as one of them has been pressed and let go', () => {
    const w = turned();
    const r = room(CHROME, w);
    act(w, { gas: 1 }, 0.2, r.frame);
    expect(feet(r), 'this may still be one of two feet that has been lifted').toEqual([0, 0]);
    act(w, { gas: 0 }, 0.2, r.frame);
    const seen: number[] = [];
    act(w, {}, 1.2, (dt) => { r.frame(dt); seen.push(...feet(r)); });
    expect(Math.max(...seen), 'without a foot on them nothing happens').toBe(0);
    act(w, { gas: 0.7 }, 0.2, r.frame);
    expect(feet(r)).toEqual([expect.closeTo(0.7, 2), 0]);
  });

  it('even if there was a foot on one of them when they were first seen: at worst the brake is on until then', () => {
    for (const pedal of ['gas', 'brake'] as const) {
      const w = Object.assign(turned(), { [pedal]: 1 });
      w.how.asleep = undefined;
      const r = room(CHROME, w);
      r.run(3);
      expect(feet(r)).toEqual([0, 0]);
      act(w, { [pedal]: 0 }, 0.1, r.frame);
      r.run(20);
      expect(feet(r)[0], 'no gas without a foot').toBe(0);
      act(w, { gas: 1 }, 0.2, r.frame);
      act(w, { gas: 0 }, 0.2, r.frame);
      r.run(1.2);
      expect(feet(r)).toEqual([0, 0]);
      act(w, { gas: 0.4, brake: 0.7 }, 0.1, r.frame);
      expect(feet(r)).toEqual([expect.closeTo(0.4, 2), expect.closeTo(0.7, 2)]);
    }
  });

  it('and if that was a mistake, it is taken back when the pedals have been left alone for a while', () => {
    const w = g29({ asleep: undefined });
    Object.assign(w, { gas: 1, brake: 1 });
    const r = room(CHROME, w);
    r.run(6); // who holds both of them down that long?
    act(w, { gas: 0, brake: 0 }, 0.1, r.frame);
    r.run(6);
    expect(feet(r)).toEqual([0, 0]);
    act(w, { gas: 0.5 }, 0.2, r.frame);
    expect(feet(r)).toEqual([expect.closeTo(0.5, 2), 0]);
  });

  it('after the page was hidden a pedal has to be seen let go or moving again', () => {
    withDocument((hide) => {
      const w = g29({ asleep: undefined });
      const r = room(CHROME, w);
      act(w, { gas: 0.8 }, 0.2, r.frame);
      expect(feet(r)[0]).toBeCloseTo(0.8, 2);
      hide(true); // the foot is taken away meanwhile, but the browser goes on saying 0.8
      hide(false);
      r.run(2);
      expect(feet(r)[0]).toBe(0);
      act(w, { gas: 0 }, 0.1, r.frame);
      act(w, { gas: 0.5 }, 0.1, r.frame);
      expect(feet(r)[0]).toBeCloseTo(0.5, 2);
      hide(true);
      act(w, { gas: 0.7 }, 0.05, r.frame); // and if it is still there, that is seen as soon as it moves
      expect(feet(r)[0]).toBeCloseTo(0.7, 2);
    });
  });
});

describe('how far a gas pedal goes', () => {
  /** The one that somebody has measured: it lies on its stop at 65 to 77 of 255. The harder it is pressed, the further. */
  const g920 = () => new FakeWheel({ id: 'G920 (Vendor: 046d Product: c262)', gas: [1, 1, -0.45], brake: [2, 1, -0.7], trembles: 0.008 });
  const usual = () => new FakeWheel({ id: 'G920 (Vendor: 046d Product: c262)', gas: [1, 1, -1], brake: [2, 1, -1], trembles: 0.008 });

  it.each([144, 60, 30, 15])('is learned once it has been stamped on a few times, at %i pictures a second', (fps) => {
    const w = g920();
    const r = room(CHROME, w);
    const gas = () => r.way(r.only(), 'throttle');
    act(w, { gas: 1 }, 0.3, r.frame, fps);
    expect(gas()).toBeCloseTo(0.725, 1);
    act(w, { gas: 0 }, 0.3, r.frame, fps);
    let before = gas();
    for (let k = 0; k < 4; k++) stamp(w, 'gas', (dt) => { r.frame(dt); expect(Math.abs(gas() - before), 'nothing leaps under the foot').toBeLessThan(1.3 * Math.max(dt / 0.15, 0.05)); before = gas(); }, fps);
    act(w, { gas: 1 }, 0.3, r.frame, fps);
    expect(gas()).toBeGreaterThan(0.97);
    act(w, { gas: 0.5 }, 0.3, r.frame, fps);
    expect(gas()).toBeCloseTo(0.5, 1);
    w.plugged = false;
    r.frame();
    w.plugged = true;
    w.gas = 0;
    r.frame();
    act(w, { gas: 1 }, 0.3, r.frame, fps);
    expect(gas(), 'the next one may be another').toBeCloseTo(0.725, 1);
  });

  it('and not from a foot that only goes so far', () => {
    for (const [far, rise] of [[0.5, 0.2], [0.65, 0.25], [0.75, 0.3], [0.75, 0.5], [0.85, 0.4]] as const) {
      const w = usual();
      const r = room(CHROME, w);
      for (let k = 0; k < 12; k++) {
        tread(w, 'gas', far + 0.01 * ((k % 3) - 1), r.frame, { rise });
        tread(w, 'gas', 0, r.frame, { hold: 0.2 });
      }
      tread(w, 'gas', far, r.frame, { rise, hold: 20 });
      expect(r.way(r.only(), 'throttle'), `${far} in ${rise} s`).toBeLessThan(far + 0.02);
    }
  });

  it('half of the way is never the end, not even if somebody stamps on it there', () => {
    const w = new FakeWheel({ id: 'G920 (Vendor: 046d Product: c262)', gas: [1, 1, 0], brake: [2, 1, -1] });
    const r = room(CHROME, w);
    for (let k = 0; k < 10; k++) stamp(w, 'gas', r.frame);
    act(w, { gas: 1 }, 0.2, r.frame);
    expect(r.way(r.only(), 'throttle')).toBeCloseTo(0.5, 2);
  });

  it('if it goes further than that after all, the end is there', () => {
    const w = usual();
    const r = room(CHROME, w);
    const gas = () => r.way(r.only(), 'throttle');
    const block = (to: number) => { act(w, { gas: to }, 0.12, r.frame); r.run(0.3); act(w, { gas: 0 }, 0.2, r.frame); }; // something lies under the pedal
    for (let k = 0; k < 3; k++) block(0.7);
    act(w, { gas: 0.7 }, 0.2, r.frame);
    expect(gas()).toBeCloseTo(1, 1);
    act(w, { gas: 1 }, 0.2, r.frame);
    act(w, { gas: 0.7 }, 0.2, r.frame);
    expect(gas()).toBeCloseTo(0.7, 1);
    for (let k = 0; k < 5; k++) block(0.7);
    act(w, { gas: 0.7 }, 0.2, r.frame);
    expect(gas(), 'and stays there').toBeCloseTo(0.7, 1);
  });

  it.each<[string, WheelHabits, string]>([
    ['an axis', { gas: [1, 1, -1], brake: [2, 1, -1] }, 'A1-'], ['a trigger', { mapping: 'standard', gas: null, brake: null, triggers: { gas: [7, 1], brake: [6, 1] } }, 'b7'],
  ])('if the player has shown only a part of it to the game, the end moves on once the pedal stands further down, and not when it crackles: %s', (_what, habits, part) => {
    const w = new FakeWheel({ id: 'Some Racing Wheel', ...habits });
    const r = room(CHROME, w);
    const brake = part === 'b7' ? 'b6' : 'A2-';
    const ends: [number, number] = part === 'b7' ? [0, 0.3] : [1, 0.4];
    r.controls.setDevice('Some Racing Wheel', { found: { throttle: [part], brake: [brake] }, ends: { [part]: ends, [brake]: ends } });
    r.run(0.1);
    const press = (pedal: 'gas' | 'brake', to: number) => { act(w, { [pedal]: to }, 0.2, r.frame); r.run(0.3); return Math.round(r.way(r.only(), pedal === 'gas' ? 'throttle' : 'brake') * 20) / 20; };
    expect([press('gas', 0.15), press('gas', 0.3), press('gas', 0)]).toEqual([0.5, 1, 0]);
    w.gas = 1;
    r.frame();
    w.gas = 0.3;
    r.frame();
    expect(press('gas', 0.3), 'one moment is not enough').toBe(1);
    expect([press('gas', 1), press('gas', 0.3), press('gas', 0.5)]).toEqual([1, 0.3, 0.5]);
    expect([press('brake', 1), press('brake', 0.3)], 'for the brake it has been shown what an emergency is').toEqual([1, 1]);
  });

  it('a brake is not judged like that: it would brake harder than the foot means', () => {
    const w = g920();
    const r = room(CHROME, w);
    for (let k = 0; k < 10; k++) stamp(w, 'brake', r.frame);
    act(w, { brake: 1 }, 0.2, r.frame);
    expect(r.way(r.only(), 'brake')).toBeCloseTo(0.85, 1);
    r.controls.setDevice('046d-c262', { ends: { 'A2-': [1, -0.7] } }); // that is what the step-by-step set-up finds out
    r.run(0.1);
    expect(r.way(r.only(), 'brake')).toBeCloseTo(1, 1);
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
    expect(r.devices.list.map((d) => [d.kind, d.board, d.ready]), 'at once').toEqual([['wheel', 'Thing (STANDARD GAMEPAD)', true], ['pad', 'pad', true]]);
    expect(r.controls.of('Thing (STANDARD GAMEPAD)')).toMatchObject({ left: ['a0-'], throttle: ['b7'], brake: ['b6'] });
    r.controls.bind('Thing (STANDARD GAMEPAD)', 'camera', 0, 'b7');
    expect(r.controls.of('pad').throttle).toEqual(['b7']);
    r.devices.declare(r.only(), 'pad');
    expect(r.only()).toMatchObject({ kind: 'pad', board: 'pad' });
  });

  it('while the player sets it up as a wheel it counts as one, and if nothing is kept, nothing has changed', () => {
    const r = room(CHROME, new FakePad(0, { id: 'Thing (STANDARD GAMEPAD)' }), new FakePad(1));
    const list = () => r.devices.list.map((d) => [d.kind, d.board]);
    const before = list();
    expect(r.devices.settle(), 'there is nothing to settle').toBe(false);
    r.devices.suppose(r.only());
    expect(list()).toEqual([['wheel', 'Thing (STANDARD GAMEPAD)'], ['pad', 'pad']]);
    expect(r.controls.device('Thing (STANDARD GAMEPAD)')).toEqual({});
    expect([r.devices.settle(), list()]).toEqual([true, before]);
    r.devices.suppose(r.only());
    r.controls.setDevice(r.only().id, { kind: 'wheel', measured: 270 }); // it has been kept
    expect([r.devices.settle(), list()]).toEqual([false, [['wheel', 'Thing (STANDARD GAMEPAD)'], ['pad', 'pad']]]);
    r.devices.suppose(r.only());
    r.devices.declare(r.only(), 'pad'); // what the player says counts at once
    expect(list()).toEqual(before);
  });

  it('pedals with a plug of their own do not steer, as far as their names tell', () => {
    const steers = (id: string) => { const r = room(CHROME, new FakeWheel({ id })); return r.devices.steers(r.only()); };
    for (const id of ['HE (Vendor: 10c4 Product: 8b02)', 'Sprint Pedals (Vendor: 1111 Product: 4444)', '346e-0001-MOZA']) expect(steers(id), id).toBe(false);
    for (const id of ['G29 (Vendor: 046d Product: c24f)', 'Racing Wheel with Pedals (Vendor: 1111 Product: 4444)', 'Unheard Of', 'T818']) expect(steers(id), id).toBe(true);
  });

  it('a wheel that looks like a gamepad is recognised by its maker or by its name', () => {
    for (const id of ['HORI RACING WHEEL APEX (STANDARD GAMEPAD Vendor: 0f0d Product: 00a4)', 'Xbox 360 Controller (XInput STANDARD WHEEL)']) {
      const r = room(CHROME, new FakePad(0, { id }));
      expect(r.only(), id).toMatchObject({ kind: 'wheel', ready: true });
      expect(r.controls.of(r.only().board).throttle).toEqual(['b7']);
    }
  });

  it('what the assistant has found on it goes before what such wheels usually do with their buttons', () => {
    const pad = new FakePad(0, { id: 'Racing Wheel (STANDARD GAMEPAD)' });
    const r = room(CHROME, pad);
    const { board } = r.only();
    r.controls.setDevice(board, { kind: 'wheel', found: { shiftUp: ['b0'], shiftDown: ['b2'] } });
    r.frame();
    expect(r.controls.of(board)).toMatchObject({ shiftUp: ['b0'], shiftDown: ['b2'], handbrake: [], engineBrake: [], stability: [], camera: ['b1'] });
  });

  it('it keeps the names of its buttons, and counts as one that does not turn far until the player says so', () => {
    const r = room(CHROME, new FakePad(0, { id: 'Thing (STANDARD GAMEPAD)' }));
    r.devices.declare(r.only(), 'wheel');
    r.frame();
    const { board } = r.only();
    expect(['b0', 'b3', 'b5', 'b6', 'b7', 'b8', 'b14', 'a0-', 'b16'].map((part) => r.devices.partName(board, part))).toEqual(['A', 'Y', 'RB', 'Brake', 'Throttle', 'View', 'Pad left', 'Wheel left', null]);
    expect(r.devices.rotation(board)).toBe(270);
    r.controls.setDevice(board, { rotation: 900 });
    expect(r.devices.rotation(board)).toBe(900);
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

  /** Both press the same button three times, and the second one lags behind by so many frames. */
  const presses = (r: ReturnType<typeof room>, one: (on: boolean) => void, two: (on: boolean) => void) => {
    const from = r.down.length;
    for (const lag of [0, 1, 4]) {
      for (const on of [true, false]) {
        one(on);
        for (let k = 0; k < lag; k++) r.frame();
        two(on);
        r.run(0.5);
      }
    }
    return r.down.slice(from);
  };
  const button = (pad: FakePad, k: number) => (on: boolean) => { pad.buttons[k] = Number(on); };

  it('a wheel that the browser shows twice presses each button once, even if the second one lags behind', () => {
    const [one, two] = [0, 1].map((index) => new FakeWheel({ id: 'FANATEC Wheel (Vendor: 0eb7 Product: 0020)', index })) as [FakeWheel, FakeWheel];
    const r = room(CHROME, one, two);
    const fifth = (w: FakeWheel) => (on: boolean) => { if (on) w.down.add(5); else w.down.delete(5); };
    expect([r.devices.boards.length, ...presses(r, fifth(one), fifth(two))]).toEqual([1, 'b5', 'b5', 'b5']);
  });

  it('so does a gamepad of which a program makes a second one', () => {
    const real = new FakePad(0, { id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', trembles: 0.02 });
    const made = new FakePad(1, { trembles: 0.02 });
    for (const [first, second] of [[real, made], [made, real]] as const) {
      const r = room(CHROME, real, made);
      for (const x of [0.6, -0.9, 0]) { first.x = x; r.frame(); r.frame(); second.x = x * 0.9; r.run(0.5); } // its dead zone may be another
      expect(r.down.splice(0)).toEqual(['a0+', 'a0-']);
      for (const k of [0, 12]) expect(presses(r, button(first, k), button(second, k))).toEqual([`b${k}`, `b${k}`, `b${k}`]);
    }
  });

  it('two gamepads are two as soon as one of them has done something without the other', () => {
    const [one, two] = [new FakePad(0), new FakePad(1)];
    const r = room(CHROME, one, two);
    one.x = 1; // one player steers, or it lies on its stick
    r.run(0.5);
    expect(r.down.splice(0)).toEqual(['a0+']);
    expect(presses(r, button(one, 0), button(two, 0))).toEqual(Array(6).fill('b0'));
    two.plugged = false;
    r.frame();
    Object.assign(one, { x: 0 });
    Object.assign(two, { plugged: true });
    r.frame();
    expect(presses(r, button(one, 0), button(two, 0)), 'but something that is plugged in anew is not known yet').toEqual(['b0', 'b0', 'b0']);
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
  const hear = (browser: string, thing: Pretended, kind: Device['kind'], go: (run: (seconds: number) => void, frame: () => void) => void, turns = false): string[] => {
    const r = room(browser, thing);
    r.run(0.2);
    const heard: string[] = [];
    r.devices.listen(kind, (_, part) => heard.push(part), turns);
    go(r.run, r.frame);
    r.run(1.5);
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
    ['the direction pad where it is two axes', { cross: 6, asleep: 0 }, (w, f) => { w.hatAt = 0; act(w, {}, 0.2, f); w.hatAt = null; }, 'a7-'],
    ['a button', {}, (w, f) => { w.down.add(12); act(w, {}, 0.1, f); }, 'b12'],
  ])('on an unknown wheel hears %s', (_name, habits, move, part) => {
    const w = new FakeWheel({ id: 'Unheard Of Wheel (Vendor: 1111 Product: 2222)', ...habits });
    expect(hear(CHROME, w, 'wheel', (_run, frame) => move(w, frame))).toEqual([part]);
  });

  it.each<[string, WheelHabits]>([['of 270 degrees', { rotation: 270 }], ['of 900 degrees', {}], ['of 1080 degrees', { rotation: 1080 }], ['that trembles', { rotation: 540, trembles: 0.015 }]])(
    'a quarter turn is enough for a wheel %s, if the wheel is meant, and pedals do not count then', (_name, habits) => {
      const w = () => new FakeWheel({ id: 'Unheard Of Wheel (Vendor: 1111 Product: 2222)', ...habits });
      const [left, right, known] = [w(), w(), g29(habits)];
      expect(hear(CHROME, left, 'wheel', (_run, frame) => { act(left, { gas: 1 }, 0.3, frame); act(left, { gas: 0 }, 0.3, frame); act(left, { angle: -85 }, 1.5, frame); }, true)).toEqual(['a0-']);
      expect(hear(CHROME, right, 'wheel', (_run, frame) => act(right, { angle: 85 }, 0.5, frame), true)).toEqual(['a0+']);
      expect(hear(CHROME, known, 'wheel', (_run, frame) => { act(known, { gas: 1 }, 0.3, frame); act(known, { gas: 0 }, 0.3, frame); act(known, { angle: -85 }, 0.5, frame); }, true)).toEqual(['a0-']);
    });

  it('a direction pad that is held at first does not count, nor does a pedal that has just told where it rests', () => {
    const w = new FakeWheel({ id: 'Unheard Of Wheel (Vendor: 1111 Product: 2222)', cross: 6, asleep: 0 });
    w.hatAt = 2;
    expect(hear(CHROME, w, 'wheel', (run) => { run(0.2); w.hatAt = null; run(0.3); w.hatAt = 6; run(0.2); w.hatAt = null; })).toEqual(['a6-']);
    const pedal = new FakeWheel({ id: 'Unheard Of Wheel (Vendor: 1111 Product: 2222)', asleep: 0 });
    expect(hear(CHROME, pedal, 'wheel', (run) => { pedal.angle = 1; run(0.5); })).toEqual([]);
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
