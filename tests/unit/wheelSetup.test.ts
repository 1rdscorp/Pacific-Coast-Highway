/** The assistant that finds out how an unknown steering wheel works: many kinds of devices, and people who do not do what they are asked. */
import { describe, expect, it } from 'vitest';
import { Controls } from '../../src/input/Controls';
import { Devices } from '../../src/input/Devices';
import { WheelSetup, type SetupStep } from '../../src/input/WheelSetup';
import { act, CHROME, FakePad, FakeWheel, shelf, type Pretended, type WheelHabits } from './pretendedPads';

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

  constructor(habits: WheelHabits, readonly others: Pretended[] = [], readonly fps = 60) {
    this.wheel = new FakeWheel(habits);
    this.devices = new Devices(this.controls, () => [this.wheel, ...others].map((d) => (d.plugged ? d.pad : null)), CHROME);
    this.setup = new WheelSetup(this.devices, this.controls);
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

  /** By how much a quarter turn misses 90 degrees is up to the caller. */
  turn(left = -90, right = 90): void {
    this.move({ angle: left });
    this.wait(1.2);
    this.move({ angle: right }, 1);
    this.wait(1.2);
    this.move({ angle: 0 }, 0.6);
  }

  pedal(which: 'gas' | 'brake', thing: FakeWheel = this.wheel): void {
    this.move({ [which]: 1 }, 0.4, thing);
    this.wait(0.8);
    this.move({ [which]: 0 }, 0.3, thing);
    this.wait(0.6);
  }

  paddles(up = 4, down = 5): void {
    this.press(up);
    this.press(down);
  }

  /** Does everything as it should be, and keeps it. */
  all(pedals: FakeWheel = this.wheel): this {
    this.rest(pedals);
    this.turn();
    this.pedal('gas', pedals);
    this.pedal('brake', pedals);
    this.paddles();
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
  expect([s.setup.step, s.steps.join()], `asked again: ${s.troubles.join(' | ')}`).toEqual(['done', 'rest,left,right,throttle,brake,shiftUp,shiftDown,done']);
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
    expect(s.controls.of('10c4-8b02')).toMatchObject({ throttle: ['A4+'], brake: ['A3+'], shiftUp: [] });
  });

  it('a wheel that the browser takes for a gamepad, with triggers for pedals', () => {
    const s = new Scene({ mapping: 'standard', id: 'Racing Wheel (STANDARD GAMEPAD)', rotation: 270, gas: null, brake: null, axes: 4, buttons: 17 });
    const trigger = (k: number) => {
      const real = Object.getOwnPropertyDescriptor(FakeWheel.prototype, 'pad')!.get!;
      let way = 0;
      Object.defineProperty(s.wheel, 'pad', { configurable: true, get() { const pad = real.call(this) as { buttons: { value: number }[] }; pad.buttons[k]!.value = way; return pad; } });
      for (const v of [0.2, 0.4, 0.6, 0.8, 1, 1, 0.6, 0.2, 0]) { way = v; s.wait(0.05); }
      s.wait(0.5);
    };
    s.wait(8); // nobody presses anything at first
    s.turn();
    trigger(7);
    trigger(6);
    s.paddles(5, 4);
    expect([s.setup.step, s.setup.rotation]).toEqual(['done', 270]);
    s.setup.save();
    s.devices.poll();
    const [device] = s.devices.list;
    expect(device).toMatchObject({ kind: 'wheel', board: 'Racing Wheel (STANDARD GAMEPAD)', ready: true });
    expect(s.controls.of(device!.board)).toMatchObject({ left: ['a0-'], right: ['a0+'], throttle: ['b7'], brake: ['b6'], shiftUp: ['b5'], shiftDown: ['b4'], handbrake: ['b0'] });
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
    s.paddles();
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
    s.paddles();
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
    expect([s.setup.step, s.setup.trouble]).toEqual(['brake', expect.stringMatching(/same as before/)]);
    s.pedal('brake');
    s.press(4);
    s.press(4);
    expect([s.setup.step, s.setup.trouble]).toEqual(['shiftDown', expect.stringMatching(/same as before/)]);
    s.press(5);
    s.setup.save();
    s.devices.poll();
    expect(s.controls.of('abcd-1234')).toMatchObject({ throttle: ['A2-'], brake: ['A5-'], shiftUp: ['b4'], shiftDown: ['b5'] });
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
    s.setup.skip();
    s.setup.skip();
    s.setup.save();
    s.devices.poll();
    expect(s.controls.of('abcd-1234')).toMatchObject({ throttle: ['A2-'], brake: ['A5-'], shiftUp: [], shiftDown: [] });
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
    s.paddles();
    expect(s.setup.step).toBe('done');
    s.setup.save();
    s.devices.poll();
    expect(s.controls.of('abcd-1234')).toMatchObject({ left: ['a0-'], throttle: [], brake: [], shiftUp: ['b4'] });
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
    s.paddles();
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
    expect(s.setup).toMatchObject({ step: 'rest', trouble: expect.stringMatching(/pulled out/) });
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
    s.paddles();
    s.setup.save();
    s.devices.poll();
    expect(s.devices.list.map((d) => d.kind)).toEqual(['wheel', 'pad']);
  });

  it('start over', () => {
    const s = new Scene({});
    s.rest();
    s.turn();
    s.setup.restart();
    expect(s.setup).toMatchObject({ step: 'rest', wheel: null, trouble: null });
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
  expect(s.controls.device('abcd-1234')).toMatchObject({ kind: 'wheel', rotation: 900 });
});
