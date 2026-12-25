/** The assistant that finds out how an unknown steering wheel works: many kinds of devices, and people who do not do what they are asked. */
import { describe, expect, it } from 'vitest';
import { Controls } from '../../src/input/Controls';
import { Devices } from '../../src/input/Devices';
import { WheelSetup, type SetupStep } from '../../src/input/WheelSetup';
import { repeat } from './helpers';
import { act, CHROME, CHROME_LINUX, FakePad, FakeWheel, shelf, type Pretended, type WheelHabits } from './pretendedPads';

const BASE = 'Some Wheel (Vendor: abcd Product: 1234)';

/** Somebody in front of a screen with a wheel. */
class Scene {
  readonly storage = shelf();
  readonly controls = new Controls(this.storage);
  readonly devices: Devices;
  readonly setup: WheelSetup;
  readonly troubles: string[] = [];
  readonly steps: SetupStep[] = ['rest'];
  readonly wheel: FakeWheel;

  constructor(habits: WheelHabits, readonly others: Pretended[] = [], readonly fps = 60, needed?: ConstructorParameters<typeof WheelSetup>[2], browser = CHROME) {
    this.wheel = new FakeWheel(habits);
    this.devices = new Devices(this.controls, () => [this.wheel, ...others].map((d) => (d.plugged ? d.pad : null)), browser);
    this.setup = new WheelSetup(this.devices, this.controls, needed);
    this.frame(0.02);
  }

  readonly frame = (dt: number): void => {
    this.devices.poll(dt);
    this.setup.update(dt);
    if (this.setup.step !== this.steps.at(-1)) this.steps.push(this.setup.step);
    if (this.setup.trouble && this.setup.trouble !== this.troubles.at(-1)) this.troubles.push(this.setup.trouble);
    expect(this.setup.amount).toBeGreaterThanOrEqual(0);
    expect(this.setup.amount).toBeLessThanOrEqual(1);
    expect(this.setup.ask.length).toBeGreaterThan(10);
  };

  /** Waits, trembling a little like any hand that holds something. */
  wait(seconds: number): void { act(this.wheel, {}, seconds, this.frame, this.fps); }

  move(to: Partial<Record<'angle' | 'gas' | 'brake', number>>, seconds = 0.6, thing: FakeWheel = this.wheel): void { act(thing, to, seconds, this.frame, this.fps); }

  press(button: number, thing: FakeWheel = this.wheel): void {
    thing.down.add(button);
    this.wait(0.15);
    thing.down.delete(button);
    this.wait(0.2);
  }

  /** What is asked for at first: every pedal once, then rest. */
  rest(pedals: FakeWheel = this.wheel): void {
    for (const pedal of ['gas', 'brake'] as const) {
      this.move({ [pedal]: 1 }, 0.3, pedals);
      this.move({ [pedal]: 0 }, 0.3, pedals);
    }
    this.move({ angle: 25 }, 0.3);
    this.move({ angle: 0 }, 0.3);
    this.wait(2);
  }

  /** Turns it as a hand does, gently at first and at the end, holds it there and trembles a little. */
  guide(to: number, seconds: number, hold = 1.3): void {
    const { wheel, fps } = this;
    const from = wheel.angle;
    const n = Math.round((seconds + hold) * fps);
    for (let k = 1; k <= n; k++) {
      const x = Math.min(1, k / (seconds * fps));
      wheel.angle = from + (to - from) * x ** 3 * (10 - 15 * x + 6 * x * x) + 0.6 * Math.sin((7 * k) / fps);
      this.frame(1 / fps);
    }
  }

  /** The direction pad, by its eight ways clockwise from up. */
  direction(way: number): void {
    this.wheel.hatAt = way;
    this.wait(0.2);
    this.wheel.hatAt = null;
    this.wait(0.6);
  }

  /** What has been found out for these actions. */
  found(...actions: ('left' | 'right' | 'throttle' | 'brake' | 'shiftUp' | 'shiftDown' | 'pause')[]): string[] {
    this.setup.save();
    this.devices.poll();
    return actions.map((a) => this.devices.boards.flatMap(({ board }) => this.controls.of(board)[a]).join());
  }

  /** By how much a quarter turn misses 90 degrees is up to the caller. */
  turn(left = -90, right = 90): void {
    this.move({ angle: left });
    this.wait(1.2);
    this.move({ angle: right }, 1);
    this.wait(1.2);
    this.move({ angle: 0 }, 0.6);
  }

  /** All the way down, or as far as somebody presses it who does not think that this matters. */
  pedal(which: 'gas' | 'brake', thing: FakeWheel = this.wheel, far = 1): void {
    this.move({ [which]: far }, 0.4, thing);
    this.wait(0.8);
    this.move({ [which]: 0 }, 0.3, thing);
    this.wait(0.6);
  }

  /** Both paddles, and a button for the menu. */
  buttons(up = 4, down = 5, menu = 9): void {
    this.press(up);
    this.press(down);
    this.press(menu);
  }

  /** Does everything as it should be, and keeps it. */
  all(pedals: FakeWheel = this.wheel): this {
    this.rest(pedals);
    this.turn();
    this.pedal('gas', pedals);
    this.pedal('brake', pedals);
    this.buttons();
    return this;
  }

  /** What the game reads now: how far it steers to the right, and the pedals. */
  reads(): [steer: number, throttle: number, brake: number] {
    this.devices.poll();
    const boards = [...new Set(this.devices.list.map((d) => d.board))];
    const way = (action: 'left' | 'right' | 'throttle' | 'brake') => Math.max(0, ...boards.map((b) => Math.max(0, ...this.controls.of(b)[action].map((part) => this.devices.read(b, part)))));
    return [way('right') - way('left'), way('throttle'), way('brake')];
  }
}

/** After it has been set up: the wheel steers the right way and both pedals work, all the way. */
function expectWorks(s: Scene, pedals: FakeWheel = s.wheel): void {
  expect([s.setup.step, s.steps.join()], `asked again: ${s.troubles.join(' | ')}`).toEqual(['done', 'rest,left,right,throttle,brake,shiftUp,shiftDown,pause,done']);
  s.setup.save();
  s.devices.poll();
  const half = (s.wheel.how.rotation ?? 900) / 2;
  for (const [turn, gas, brake] of [[0, 0, 0], [-0.5, 0, 0], [0.3, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0.5, 0]] as const) {
    Object.assign(s.wheel, { angle: turn * half });
    Object.assign(pedals, { gas, brake });
    const [steer, throttle, brakes] = s.reads();
    const at = `turned ${turn}, gas ${gas}, brake ${brake}`;
    expect(Math.abs(steer - turn), `${at}: steers ${steer}`).toBeLessThan(0.09);
    expect(Math.abs(throttle - gas), `${at}: throttle ${throttle}`).toBeLessThan(0.09);
    expect(Math.abs(brakes - brake), `${at}: brake ${brakes}`).toBeLessThan(0.09);
  }
  Object.assign(s.wheel, { angle: 0 });
  Object.assign(pedals, { gas: 0, brake: 0 });
  expect(s.devices.list.find((d) => d.index === s.wheel.how.index || d.index === 0)?.ready).toBe(true);
  // and still after the page has been loaded again
  const again = new Controls(shelf(s.storage.content));
  const devices = new Devices(again, () => [s.wheel, ...s.others].map((d) => (d.plugged ? d.pad : null)), CHROME);
  devices.poll();
  for (const d of devices.list.filter((q) => q.kind === 'wheel')) for (const a of ['left', 'throttle', 'brake', 'shiftUp'] as const) expect(again.of(d.board)[a], `${d.board} ${a}`).toEqual(s.controls.of(d.board)[a]);
}

const DEVICES: [string, WheelHabits, number][] = [
  ['pedals that rest at the upper end', {}, 900],
  ['pedals that rest at the lower end', { gas: [2, -1, 1], brake: [5, -1, 1] }, 900],
  ['one pedal each way, on other axes', { gas: [1, 1, -1], brake: [6, -1, 1] }, 900],
  ['a wheel that turns 270 degrees', { rotation: 270 }, 270],
  ['a wheel that turns 200 degrees', { rotation: 200 }, 200],
  ['a wheel that turns seven times round', { rotation: 2520 }, 2520],
  ['a throttle that stops halfway, and a brake just before the end', { gas: [1, 1, -0.45], brake: [2, 1, -0.97] }, 900],
  ['pedals that do not quite come back', { gas: [2, 0.93, -1], brake: [5, 0.96, -0.9] }, 900],
  ['a sensor that trembles', { rotation: 270, trembles: 0.02 }, 270],
  ['pedals of eight bits and a wheel of eight bits', { rotation: 540, bits: [8, 8] }, 540],
  ['a wheel whose middle is off', { rotation: 360, offset: 0.06 }, 360],
  ['a direction pad and a clutch that is not there', { hat: [9, 3.2857142857], stuck: { 6: -1 } }, 900],
  ['both pedals on one axis', { combined: [1, -1, 1] }, 900],
  ['both pedals on one axis, the other way round', { combined: [2, 1, -1] }, 900],
  ['nothing but 0 until something moves', { asleep: 0 }, 900],
  ['nonsense until something moves', { asleep: -1 }, 900],
  ['the guard of Chrome on Linux', { asleep: 'mask', axes: 6, brake: [3, 1, -1] }, 900],
  ['an axis that never lies still', { restless: 7 }, 900],
  ['two sticks and the wheel on another axis', { steers: 3, gas: [0, 1, -1], brake: [1, 1, -1], stuck: { 4: 0.004, 5: -0.004 } }, 900],
];

describe('sets up a wheel with', () => {
  it.each(DEVICES)('%s', (_name, habits, rotation) => {
    const s = new Scene(habits);
    if (habits.restless !== undefined) s.wait(5); // it takes a while until that is given up
    s.all();
    expect(s.setup.rotation).toBe(rotation);
    expectWorks(s);
  });

  it('pedals from another maker, with a plug of their own, beside a gamepad that lies there', () => {
    const pedals = new FakeWheel({ id: '10c4-8b02-HE SIM PEDALS', index: 2, steers: null, gas: [4, -1, 1], brake: [3, -1, 1], buttons: 0 });
    const s = new Scene({ gas: null, brake: null }, [new FakePad(1, { rests: [0.05, -0.03], trembles: 0.02 }), pedals]);
    s.all(pedals);
    expectWorks(s, pedals);
    expect(s.controls.of('abcd-1234').throttle).toEqual([]);
    expect(s.controls.of('10c4-8b02')).toMatchObject({ throttle: ['A4+'], brake: ['A3+'], shiftUp: [], pause: [] });
  });

  it('a wheel that the browser takes for a gamepad: its pedals are triggers, and may stop before the end of what they can tell', () => {
    for (const [gas, brake] of [[1, 1], [0.8, 0.7]] as const) {
      const s = new Scene({
        mapping: 'standard', id: 'Racing Wheel (STANDARD GAMEPAD)', rotation: 270, gas: null, brake: null, triggers: { gas: [7, gas], brake: [6, brake] }, axes: 4, buttons: 17,
      });
      s.pedal('gas');
      s.pedal('brake');
      expect(s.setup.step).toBe('rest'); // until everything has been let go for a while
      s.wait(1.5);
      expect(s.setup.step).toBe('left');
      s.pedal('gas');
      expect(s.setup.trouble).toBe('That was a pedal. Turn the wheel.');
      s.turn();
      s.pedal('gas');
      s.pedal('gas');
      expect([s.setup.step, s.setup.trouble]).toEqual(['brake', 'That is the gas pedal already. Press the brake pedal.']);
      s.pedal('brake');
      s.buttons(5, 4);
      expect([s.setup.step, s.setup.rotation]).toEqual(['done', 270]);
      s.setup.save();
      s.devices.poll();
      const [device] = s.devices.list;
      expect(device).toMatchObject({ kind: 'wheel', board: 'Racing Wheel (STANDARD GAMEPAD)', ready: true });
      expect(s.controls.of(device!.board)).toMatchObject({ left: ['a0-'], right: ['a0+'], throttle: ['b7'], brake: ['b6'], shiftUp: ['b5'], shiftDown: ['b4'], handbrake: ['b0'] });
      const way = (now: Partial<Record<'gas' | 'brake', number>>) => { Object.assign(s.wheel, { gas: 0, brake: 0, ...now }); return s.reads().slice(1).map((v) => Math.round(v * 100)); };
      expect([way({}), way({ gas: 0.5 }), way({ gas: 1 }), way({ brake: 0.5 }), way({ brake: 1 })], `gas ${gas}, brake ${brake}`).toEqual([[0, 0], [50, 0], [100, 0], [0, 50], [0, 100]]);
    }
  });

  it('a wheel that is in the list of the browser twice, one of the two a little late', () => {
    const said: Gamepad[] = [];
    const twin: Pretended & { of: FakeWheel | null } = {
      of: null, get plugged() { return !!this.of; }, get pad() { said.push({ ...this.of!.pad, index: 1 }); return said.length > 2 ? said.shift()! : said[0]!; },
    };
    const s = new Scene({ rotation: 270 }, [twin]);
    twin.of = s.wheel;
    s.all();
    expect([s.setup.step, s.setup.rotation, s.troubles]).toEqual(['done', 270, []]);
    expect(s.found('left', 'throttle', 'brake', 'shiftUp', 'shiftDown')).toEqual(['a0-', 'A2-', 'A5-', 'b4', 'b5']);
  });

  /** What Chrome on Linux tells of a wheel: it keeps the middle of every axis to itself. */
  const onLinux = (rotation: number, trembles = 0) => new Scene({ rotation, trembles, coarse: true, asleep: 'mask', axes: 6, brake: [3, 1, -1] }, [], 60, undefined, CHROME_LINUX);

  it.each([['good', 0], ['cheap', 0.008]])('Chrome on Linux, which hides the middle of every axis, with %s sensors', (_what, trembles) => {
    for (const rotation of [270, 540, 900, 1080]) {
      for (const [left, right] of [[-90, 90], [-80, 88], [-97, 84]] as const) {
        const s = onLinux(rotation, trembles);
        expect(s.devices.list[0]).toMatchObject({ ready: false, note: null }); // first things first
        s.rest();
        s.turn(left, right);
        s.pedal('gas');
        s.pedal('brake');
        s.buttons();
        expect([s.setup.step, s.setup.rotation, s.troubles], `${rotation}: ${left}, ${right}`).toEqual(['done', rotation, []]);
        s.setup.save();
        s.devices.poll();
        expect(s.devices.list[0]).toMatchObject({ ready: true, note: expect.stringMatching(/Firefox/) });
      }
    }
  });

  it('Chrome on Linux and a wheel that turns so far that a quarter turn is hidden: the player is told to turn it further, and can go on', () => {
    const s = onLinux(2520);
    s.rest();
    s.move({ angle: -90 });
    s.wait(15);
    expect([s.setup.step, s.setup.trouble]).toEqual(['left', 'Chrome on Linux does not see small movements of this wheel. Turn it further, or use Firefox.']);
    s.move({ angle: -200 });
    s.wait(1.2);
    s.move({ angle: 200 }, 1.5);
    s.wait(1.2);
    expect(s.setup.step).toBe('throttle');
  });

  it('nothing but pedals: neither the wheel nor its buttons are asked for', () => {
    for (const id of ['10c4-8b02-HE SIM PEDALS', 'Sprint Pedals (Vendor: 1111 Product: 4444)']) {
      const s = new Scene({ id, steers: null, gas: [0, -1, 0.9], brake: [1, -1, 0.2], buttons: 0 }, [new FakePad(1)]);
      expect(s.setup.ask).not.toMatch(/straight/);
      s.rest();
      expect([s.setup.step, s.setup.back(), s.setup.step]).toEqual(['throttle', true, 'rest']);
      s.rest();
      s.pedal('gas');
      s.pedal('brake');
      expect([s.setup.step, s.setup.steers, s.setup.missing, s.troubles]).toEqual(['done', false, null, []]);
      s.setup.save();
      s.devices.poll();
      expect(s.controls.of(s.devices.list[0]!.board)).toMatchObject({ left: [], throttle: ['A0+'], brake: ['A1+'] });
      Object.assign(s.wheel, { gas: 1, brake: 1 });
      expect(s.reads()).toEqual([0, 1, 1]);
    }
  });

  it('pedals first, and then a wheel that the browser had not noticed: it begins again with everything', () => {
    const wheel = new FakeWheel({ index: 1, gas: null, brake: null });
    wheel.plugged = false;
    const s = new Scene({ id: '10c4-8b02-HE SIM PEDALS', steers: null, gas: [4, -1, 1], brake: [3, -1, 1], buttons: 0 }, [wheel]);
    s.rest();
    expect([s.setup.step, s.setup.steps.length]).toEqual(['throttle', 4]);
    wheel.plugged = true;
    s.wait(0.1);
    expect([s.setup.step, s.setup.steps.length]).toEqual(['rest', 9]);
  });

  it('few pictures a second', () => {
    const s = new Scene({ asleep: 0 }, [], 20);
    s.all();
    expectWorks(s);
  });
});

describe('people', () => {
  it('turn it by eye, not by exactly a quarter', () => {
    for (const [left, right] of [[-82, 97], [-96, 95], [-85, 84]] as const) {
      for (const rotation of [270, 540, 900, 1080]) {
        const s = new Scene({ rotation });
        s.rest();
        s.turn(left, right);
        expect(s.setup.rotation, `${rotation}: ${left}, ${right}`).toBe(rotation);
      }
    }
  });

  it.each([0.4, 1, 2.5, 5])('turn it as hands do, by a quarter in %s s', (seconds) => {
    for (const [rotation, offset, trembles] of [[270, 0.01, 0.01], [540, -0.03, 0.002], [900, 0.004, 0], [900, -0.02, 0.003], [1080, 0.008, 0], [2520, 0.002, 0]] as const) {
      for (const fps of [30, 60, 144]) {
        const s = new Scene({ rotation, offset, trembles }, [], fps);
        s.rest();
        s.guide(-88, seconds);
        s.guide(91, seconds * 1.6);
        expect([s.setup.step, s.setup.rotation, s.troubles], `${rotation} degrees, ${fps} pictures a second`).toEqual(['throttle', rotation, []]);
      }
    }
  });

  it('lay it down not quite straight: the middle between the two turns tells that it has not moved', () => {
    const s = new Scene({});
    s.rest();
    s.setup.restart();
    s.wheel.angle = 14;
    s.move({ gas: 1 }, 0.3);
    s.move({ gas: 0 }, 0.3);
    s.wait(2.5);
    s.turn();
    s.pedal('gas');
    s.pedal('brake');
    s.buttons();
    s.setup.save();
    expect(Object.keys(s.controls.device('abcd-1234').ends!).sort()).toEqual(['A2-', 'A5-']);
  });

  it('turn it all the way at first', () => {
    const s = new Scene({ rotation: 270 });
    s.rest();
    s.move({ angle: -135 });
    s.wait(1.5);
    expect(s.setup.trouble).toMatch(/all the way/);
    s.move({ angle: 0 });
    s.wait(1);
    s.turn();
    expect([s.setup.step, s.setup.rotation]).toEqual(['throttle', 270]);
  });

  it('or have a wheel that turns only a quarter', () => {
    const s = new Scene({ rotation: 180 });
    s.rest();
    for (let k = 0; k < 2; k++) {
      s.move({ angle: -90 });
      s.wait(1.5);
      if (k === 0) s.move({ angle: 0 });
      s.wait(0.5);
    }
    s.move({ angle: 90 }, 1);
    s.wait(1.2);
    expect([s.setup.step, s.setup.rotation]).toEqual(['throttle', 180]);
  });

  it('turn it to the right first', () => {
    const s = new Scene({});
    s.rest();
    s.move({ angle: 90 });
    s.wait(1.5);
    expect([s.setup.step, s.setup.trouble]).toEqual(['left', expect.stringMatching(/to the right/)]);
    s.move({ angle: 0 });
    s.wait(0.5);
    s.turn();
    s.pedal('gas');
    s.pedal('brake');
    s.buttons();
    s.setup.save();
    s.wheel.angle = 225;
    expect(s.reads()[0]).toBeCloseTo(0.5, 1);
  });

  it('or have one that counts the other way round, and insist', () => {
    const s = new Scene({ inverted: true });
    s.rest();
    s.move({ angle: -90 });
    s.wait(1.5);
    s.move({ angle: 0 });
    s.wait(0.5);
    s.turn();
    s.pedal('gas');
    s.pedal('brake');
    s.buttons();
    expect(s.setup.step).toBe('done');
    s.setup.save();
    s.wheel.angle = 225;
    expect(s.reads()[0]).toBeCloseTo(0.5, 1);
    expect(s.controls.of('abcd-1234')).toMatchObject({ left: ['a0+'], right: ['a0-'] });
  });

  it('press a pedal when the wheel is asked for, and turn the wheel when a pedal is asked for', () => {
    const s = new Scene({});
    s.rest();
    s.move({ gas: 1 });
    s.wait(1);
    expect([s.setup.step, s.setup.trouble]).toEqual(['left', expect.stringMatching(/pedal/)]);
    s.move({ gas: 0 });
    s.turn();
    expect(s.setup.trouble).toBe(null);
    s.move({ angle: -300 }, 1);
    s.wait(1);
    expect([s.setup.step, s.setup.trouble]).toEqual(['throttle', expect.stringMatching(/That was the wheel/)]);
    s.move({ angle: 0 }, 1);
    s.press(2);
    expect([s.setup.step, s.setup.trouble]).toEqual(['throttle', expect.stringMatching(/That was a button/)]);
    s.pedal('gas');
    s.pedal('gas');
    expect([s.setup.step, s.setup.trouble]).toEqual(['brake', 'That is the gas pedal already. Press the brake pedal.']);
    s.pedal('brake');
    s.press(4);
    s.press(4);
    expect([s.setup.step, s.setup.trouble]).toEqual(['shiftDown', 'That one shifts up already. Pull the left paddle.']);
    s.press(5);
    s.press(4);
    expect([s.setup.step, s.setup.trouble]).toEqual(['pause', 'That one shifts up already. Press a button for the menu.']);
    s.pedal('gas');
    expect(s.setup.trouble).toBe('That was a pedal. Press a button for the menu.');
    s.press(9);
    s.setup.save();
    s.devices.poll();
    expect(s.controls.of('abcd-1234')).toMatchObject({ throttle: ['A2-'], brake: ['A5-'], shiftUp: ['b4'], shiftDown: ['b5'], pause: ['b9'] });
  });

  it('only tap the pedals: they are asked once more, and then it is taken as it is, because some brakes hardly give way', () => {
    const s = new Scene({});
    for (const pedal of ['gas', 'brake'] as const) s.pedal(pedal, s.wheel, 0.2);
    s.wait(2);
    s.turn();
    for (const [pedal, next] of [['gas', 'brake'], ['brake', 'shiftUp']] as const) {
      const { step } = s.setup;
      s.pedal(pedal, s.wheel, 0.25);
      expect([s.setup.step, s.setup.trouble]).toEqual([step, 'That was only a little of its way. Press it as far as it goes.']);
      s.pedal(pedal, s.wheel, 0.4);
      expect([s.setup.step, s.setup.trouble]).toEqual([next, null]);
    }
    s.buttons();
    s.setup.save();
    s.wait(0.1);
    Object.assign(s.wheel, { gas: 0.4, brake: 0.4 });
    expect(s.reads().slice(1).map((v) => Math.round(v * 100))).toEqual([100, 100]);
  });

  it('press a pedal all the way only once, be it at first or at the end: that is how far it goes', () => {
    const s = new Scene({ gas: [2, 1, -0.6], brake: [5, 1, -0.8] });
    s.pedal('gas');
    s.pedal('brake', s.wheel, 0.3);
    s.wait(2);
    s.turn();
    s.pedal('gas', s.wheel, 0.3);
    s.pedal('brake', s.wheel, 0.6);
    s.buttons();
    expect([s.setup.step, s.troubles]).toEqual(['done', []]);
    s.pedal('brake'); // to see whether the one in the picture does the same
    s.setup.save();
    s.wait(0.1);
    const at = (gas: number, brake: number) => { Object.assign(s.wheel, { gas, brake }); return s.reads().slice(1).map((v) => Math.round(v * 20) / 20); };
    expect([at(0, 0), at(0.5, 0.5), at(1, 1)]).toEqual([[0, 0], [0.5, 0.5], [1, 1]]);
  });

  it('go to the brake as soon as the gas pedal is up, and are there before they are asked', () => {
    const s = new Scene({});
    s.rest();
    s.turn();
    s.move({ gas: 1 }, 0.3);
    s.move({ gas: 0 }, 0.2);
    s.move({ brake: 1 }, 0.3);
    s.wait(0.5);
    s.move({ brake: 0 }, 0.3);
    s.wait(0.5);
    expect([s.setup.step, s.setup.trouble]).toEqual(['shiftUp', null]);
    s.buttons();
    expectWorks(s);
  });

  it('let the wheel go after the last turn: that is no mistake, but turning it once more is', () => {
    const s = new Scene({ rotation: 270 });
    s.rest();
    s.turn();
    s.wait(1);
    expect([s.setup.step, s.setup.trouble]).toEqual(['throttle', null]);
    s.move({ angle: 90 });
    s.wait(0.5);
    expect(s.setup.trouble).toBe('That was the wheel. Press the gas pedal.');
  });

  it('turn it back to straight ahead and think that this was the quarter turn to the right, or hold it where it is', () => {
    const s = new Scene({});
    s.rest();
    s.move({ angle: -90 });
    s.wait(7);
    expect([s.setup.step, s.setup.trouble]).toEqual(['right', expect.stringMatching(/still turned to the left/)]);
    s.move({ angle: 0 });
    s.wait(6);
    expect([s.setup.step, s.setup.trouble]).toEqual(['right', expect.stringMatching(/straight ahead/)]);
    s.move({ angle: 90 });
    s.wait(1);
    expect([s.setup.step, s.setup.rotation]).toEqual(['throttle', 900]);
  });

  it.each<[string, WheelHabits]>([['one axis', { hat: [9, 1.2857142857] }], ['two axes', { cross: 6 }]])('walk over the menu with a direction pad that is %s: that is no wheel and no pedal', (_what, habits) => {
    const s = new Scene(habits);
    s.rest();
    for (const way of [6, 2, 4]) s.direction(way);
    expect([s.setup.step, s.setup.trouble]).toEqual(['left', null]);
    s.turn();
    for (const way of [4, 0, 2]) s.direction(way);
    expect([s.setup.step, s.setup.trouble]).toEqual(['throttle', null]);
    s.pedal('gas');
    s.direction(4);
    s.pedal('brake');
    s.buttons();
    expect(s.found('left', 'throttle', 'brake')).toEqual(['a0-', 'A2-', 'A5-']);
  });

  it('press buttons that work the menu meanwhile: those are no mistakes', () => {
    const s = new Scene({}, [], 60, (_device, part) => part === 'b0');
    s.rest();
    s.press(0);
    expect(s.setup.trouble).toBe(null);
    s.press(3);
    expect(s.setup.trouble).toBe('That was a button. Turn the wheel.');
    s.turn();
    s.press(0);
    expect(s.setup.trouble).toBe(null);
    s.press(3);
    expect(s.setup.trouble).toBe('That was a button. Press the gas pedal.');
    s.pedal('gas');
    s.pedal('brake');
    s.press(0); // but this is an answer
    expect(s.setup.step).toBe('shiftDown');
    s.setup.back();
    s.press(4);
    s.press(5);
    s.press(0); // it cannot open the menu as well
    expect([s.setup.step, s.setup.trouble]).toEqual(['pause', 'The menus need that one. Press another button.']);
    s.press(3);
    expect(s.setup.step).toBe('done');
    expect(s.found('shiftUp', 'shiftDown', 'pause')).toEqual(['b4', 'b5', 'b3']);
  });

  it('press both pedals together, or hold one for long', () => {
    const s = new Scene({});
    s.rest();
    s.turn();
    s.move({ gas: 1, brake: 0.3 }, 0.4);
    s.wait(4); // a foot that stays down does not count yet
    expect(s.setup.step).toBe('throttle');
    s.move({ gas: 0, brake: 0 }, 0.3);
    s.wait(0.6);
    expect(s.setup.step).toBe('brake');
    s.pedal('brake');
    for (let k = 0; k < 3; k++) s.setup.skip();
    s.setup.save();
    s.devices.poll();
    expect(s.controls.of('abcd-1234')).toMatchObject({ throttle: ['A2-'], brake: ['A5-'], shiftUp: [], shiftDown: [] });
  });

  it('hold a pedal down and wait', () => {
    const s = new Scene({});
    s.rest();
    s.turn();
    s.move({ gas: 1 }, 0.4);
    s.wait(4);
    expect([s.setup.step, s.setup.trouble]).toEqual(['throttle', 'Now let it go.']);
    s.move({ gas: 0 }, 0.4);
    s.wait(0.6);
    expect(s.setup.step).toBe('brake');
  });

  it('do not hold the wheel still at first, or turn it further one way than the other', () => {
    const s = new Scene({});
    s.rest();
    for (let k = 0; k < 6; k++) s.move({ angle: k % 2 ? -60 : -120 }, 0.4);
    expect(s.setup.step).toBe('left');
    s.move({ angle: -90 }, 0.3);
    s.wait(1);
    s.move({ angle: 35 });
    s.wait(1);
    expect([s.setup.step, s.setup.trouble]).toEqual(['left', expect.stringMatching(/not alike/)]);
    s.move({ angle: 0 });
    s.wait(1);
    s.turn();
    expect([s.setup.step, s.setup.rotation]).toEqual(['throttle', 900]);
  });

  it('have no pedals: they can be left out, but the wheel cannot', () => {
    const s = new Scene({ gas: null, brake: null });
    s.setup.skip();
    expect(s.setup.step).toBe('rest');
    s.rest();
    s.setup.skip();
    expect(s.setup.step).toBe('left');
    s.turn();
    s.setup.skip();
    s.setup.skip();
    s.buttons();
    expect(s.setup.step).toBe('done');
    s.setup.save();
    s.devices.poll();
    expect(s.controls.of('abcd-1234')).toMatchObject({ left: ['a0-'], throttle: [], brake: [], shiftUp: ['b4'] });
  });

  it('have nothing but the wheel in hand, and no button left to say that there are no pedals and no paddles: it goes on by itself', () => {
    const s = new Scene({ gas: null, brake: null, buttons: 0 });
    s.rest();
    s.turn();
    expect(s.setup.wait).toBeCloseTo(29, 0);
    s.wait(28);
    expect(s.setup.step).toBe('throttle');
    s.wait(3);
    expect([s.setup.step, s.setup.trouble]).toEqual(['brake', 'Went on without the gas pedal.']);
    for (let k = 0; k < 4; k++) s.wait(31);
    expect([s.setup.step, s.setup.wait, s.setup.missing]).toEqual(['done', null, 'the gas pedal, the brake pedal, shifting up, shifting down, and the menu button']);
    expect(s.found('left', 'throttle', 'shiftUp')).toEqual(['a0-', '', '']);
  });

  it('take their time while they are busy: whatever they do, it waits all over again', () => {
    const pedals = new FakeWheel({ id: '10c4-8b02-HE SIM PEDALS', index: 2, steers: null, gas: [4, -1, 1], brake: [3, -1, 1], buttons: 0 });
    pedals.plugged = false;
    const s = new Scene({ gas: null, brake: null }, [pedals]);
    s.rest();
    s.turn();
    s.wait(25);
    expect(s.setup.trouble).toMatch(/plug of their own/);
    pedals.plugged = true;
    s.wait(25);
    expect(s.setup.step).toBe('throttle');
    s.pedal('gas', pedals);
    s.pedal('brake', pedals);
    expect([s.setup.step, s.setup.missing]).toEqual(['shiftUp', 'shifting up, shifting down, and the menu button']);
  });

  it('want to do a step once more, from anywhere', () => {
    const s = new Scene({});
    expect(s.setup.back()).toBe(false);
    s.all();
    expect(s.setup.missing).toBe(null);
    const way: string[] = [];
    repeat(() => way.push(s.setup.step), () => !s.setup.back(), 20);
    expect(way).toEqual(['pause', 'shiftUp', 'brake', 'throttle', 'left', 'rest']);
    s.rest();
    s.move({ angle: -90 });
    s.wait(1);
    expect([s.setup.back(), s.setup.step, s.setup.trouble]).toEqual([true, 'left', 'Put the wheel straight first.']);
    s.wait(3); // it is still turned to the left, and that does not count
    expect(s.setup.step).toBe('left');
    s.move({ angle: 0 });
    s.wait(1);
    s.turn();
    s.pedal('brake'); // the wrong one
    s.setup.back();
    s.pedal('gas');
    s.pedal('brake');
    s.press(5); // the wrong way round
    s.press(4);
    s.setup.back();
    s.buttons();
    expect(s.found('left', 'throttle', 'brake', 'shiftUp', 'shiftDown')).toEqual(['a0-', 'A2-', 'A5-', 'b4', 'b5']);
  });

  it('do nothing at all, or pull it out: they are told, and can go on', () => {
    const s = new Scene({});
    expect(s.setup.ask).toMatch(/pedal/);
    s.wait(8);
    expect(s.setup.step).toBe('left');
    s.wait(16);
    expect(s.setup.trouble).toMatch(/PC mode/);
    s.move({ angle: -90 });
    s.wait(1.2);
    expect(s.setup.step).toBe('right');
    s.wheel.plugged = false;
    s.wait(0.5);
    expect(s.setup.ask).toMatch(/Press any button/);
    s.wheel.angle = 0;
    s.wheel.plugged = true;
    s.wait(0.2);
    s.all();
    expect(s.setup.step).toBe('done');
  });

  it.each<[string, WheelHabits]>([
    ['0', { asleep: 0 }], ['nonsense', { asleep: -1 }], ['0 for each axis until that comes past its middle', { asleep: 'mask', axes: 6, brake: [3, 1, -1] }],
  ])('touch nothing at first, so that the wheel still says %s when they are asked to turn it', (_what, habits) => {
    const s = new Scene(habits);
    s.wait(8);
    expect(s.setup.step).toBe('left');
    s.turn();
    s.pedal('gas');
    s.pedal('brake');
    s.buttons();
    expect(s.setup.rotation).toBe(900);
    expectWorks(s);
  });

  it('start the software of its maker meanwhile, and the wheel comes back as another one', () => {
    const s = new Scene({ id: 'Driving Force (Vendor: 046d Product: c294)', combined: [1, -1, 1], rotation: 270 });
    s.rest();
    s.turn();
    expect(s.setup.step).toBe('throttle');
    Object.assign(s.wheel.how, { id: 'G29 Driving Force Racing Wheel (Vendor: 046d Product: c24f)', combined: undefined, rotation: 900 });
    s.wait(0.2);
    expect(s.setup).toMatchObject({ step: 'rest', trouble: expect.stringMatching(/unplugged/) });
    s.steps.splice(0, Infinity, 'rest');
    s.all();
    expect(s.setup.rotation).toBe(900);
    s.setup.save();
    s.devices.poll();
    expect(s.controls.of('046d-c24f')).toMatchObject({ throttle: ['A2-'], brake: ['A5-'], handbrake: ['b0'] });
    expect(s.controls.device('046d-c294')).toEqual({});
  });

  it('press a button of a gamepad that lies beside the wheel: that is none of its business', () => {
    const pad = new FakePad(1);
    const s = new Scene({}, [pad]);
    s.rest();
    s.turn();
    pad.buttons[7] = 0.7;
    s.wait(0.3);
    pad.buttons[7] = 0;
    s.pedal('gas');
    s.pedal('brake');
    pad.buttons[0] = 1;
    s.wait(0.3);
    expect(s.setup.step).toBe('shiftUp');
    s.buttons();
    s.setup.save();
    s.devices.poll();
    expect(s.devices.list.map((d) => d.kind)).toEqual(['wheel', 'pad']);
  });

  it('start over', () => {
    const s = new Scene({});
    s.rest();
    s.turn();
    s.setup.restart();
    expect(s.setup).toMatchObject({ step: 'rest', trouble: null });
    s.steps.splice(0, Infinity, 'rest');
    s.all();
    expectWorks(s);
  });
});

it('nothing changes before it is kept, and what was set before gives way to it', () => {
  const s = new Scene({ id: BASE });
  s.controls.bind('abcd-1234', 'throttle', 0, 'b9');
  s.controls.bind('abcd-1234', 'camera', 0, 'b4');
  s.all();
  s.devices.poll();
  expect(s.controls.of('abcd-1234')).toMatchObject({ throttle: ['b9'], left: [], camera: ['b4'] });
  s.setup.save();
  s.devices.poll();
  expect(s.controls.of('abcd-1234')).toMatchObject({ throttle: ['A2-'], left: ['a0-'], shiftUp: ['b4'], camera: [] });
  s.controls.bind('abcd-1234', 'throttle', 0, 'b9');
  s.controls.reset('abcd-1234'); // the player wants the defaults back: those are what has been found
  expect(s.controls.of('abcd-1234')).toMatchObject({ throttle: ['A2-'], left: ['a0-'], shiftUp: ['b4'] });
  expect(s.controls.device('abcd-1234')).toMatchObject({ kind: 'wheel', measured: 900 });
});

it('at the end a drawing can follow the wheel and its pedals, even before that is kept, and nothing is lost when the plug comes out', () => {
  const s = new Scene({ rotation: 540, gas: [2, 0.9, -0.5] });
  s.all();
  Object.assign(s.wheel, { angle: -44, gas: 1, brake: 0.5 });
  s.wait(0.1);
  const { turned, gas, brake } = s.setup.now;
  expect([Math.round(turned), gas, brake].map((v) => Math.round(v * 10) / 10)).toEqual([-44, 1, 0.5]);
  s.setup.rotation = 270; // the player puts that right
  expect(Math.round(s.setup.now.turned)).toBe(-22);
  s.wheel.plugged = false;
  s.wait(0.5);
  expect([s.setup.step, s.setup.now]).toEqual(['done', { turned: 0, gas: 0, brake: 0 }]);
  s.wheel.plugged = true;
  expect(s.found('throttle')).toEqual(['A2-']);
});

it('where the middle was once is forgotten when it is found somewhere else', () => {
  const s = new Scene({ rotation: 360, offset: 0.06 });
  s.all();
  s.setup.save();
  expect(Object.keys(s.controls.device('abcd-1234').ends!)).toContain('a0-');
  Object.assign(s.wheel.how, { offset: 0 });
  s.setup.restart();
  s.all();
  s.setup.save();
  expect(Object.keys(s.controls.device('abcd-1234').ends!).sort()).toEqual(['A2-', 'A5-']);
});

it('the last button that is asked for presses nothing in the menu, also if it is pressed twice, but soon every button works again', () => {
  const s = new Scene({});
  const wants: boolean[] = [s.setup.wantsButtons];
  s.rest();
  s.turn();
  s.pedal('gas');
  s.pedal('brake');
  wants.push(s.setup.wantsButtons);
  s.press(4);
  s.press(5);
  s.wheel.down.add(9);
  s.wait(0.1);
  wants.push(s.setup.wantsButtons);
  s.wheel.down.delete(9);
  s.wait(1);
  expect([s.setup.step, ...wants, s.setup.wantsButtons]).toEqual(['done', false, true, true, false]);
});

it('how far the wheel turns is what was measured, until the player sets something else, and from then on until it is measured again', () => {
  const s = new Scene({ rotation: 540 });
  s.controls.setDevice('abcd-1234', { rotation: 1080 });
  expect([s.devices.rotation('abcd-1234'), s.devices.firstRotation('abcd-1234')]).toEqual([1080, 900]); // most wheels turn that far
  s.all();
  s.setup.save();
  expect([s.devices.rotation('abcd-1234'), s.devices.firstRotation('abcd-1234')]).toEqual([540, 540]);
  s.controls.setDevice('abcd-1234', { rotation: 720 });
  expect([s.devices.rotation('abcd-1234'), s.devices.firstRotation('abcd-1234')]).toEqual([720, 540]);
  const again = new Devices(new Controls(shelf(s.storage.content)), () => [], CHROME);
  expect([again.rotation('abcd-1234'), again.firstRotation('abcd-1234'), again.firstRotation('044f-b66e')]).toEqual([720, 540, 1080]);
});
