/** What a steering wheel that pushes back lets the hands feel, and what it does when they let go: with a pretended wheel, as late and as strong as real ones. */
import { describe, expect, it } from 'vitest';
import { Controls } from '../../src/input/Controls';
import type { Device } from '../../src/input/Devices';
import { stopOf, wheelOf } from '../../src/input/feel';
import { WheelForce } from '../../src/input/WheelForce';
import type { Car, CarKind } from '../../src/vehicles/Car';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SEDAN } from '../../src/vehicles/Sedan';
import { SUPERCAR } from '../../src/vehicles/Supercar';
import { SUV } from '../../src/vehicles/Suv';
import { REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';
import { Bench } from '../../tools/offroad/Bench';
import { ledge, net, range, rocks, type Height } from '../../tools/offroad/shapes';
import { MPH } from './physicsRig';
import { BASE, PretendedRim } from './pretendedRim';

const R5 = { id: '346e-0004', board: '346e-0004', kind: 'wheel', name: 'MOZA R5', index: 0, ready: true, note: null } as Device;
const HALF = 1.25 * 2 * Math.PI;
const MAKE = {
  sedan: (road: TrackOptions = {}) => TestTrack.create({ kind: SEDAN, ...road }), supercar: (road: TrackOptions = {}) => TestTrack.create({ kind: SUPERCAR, ...road }),
  SUV: (road: TrackOptions = {}) => TestTrack.create({ kind: SUV, line: 9, ...road }), 'open 4x4': (road: TrackOptions = {}) => TestTrack.create({ kind: OPEN_4X4, line: 9, ...road }),
  'full truck': (road: TrackOptions = {}) => TestTrack.truck('full', road), 'empty truck': (road: TrackOptions = {}) => TestTrack.truck('empty', road),
};
type Name = keyof typeof MAKE;

/** N m at the rim, against the bend, with the wheel held at so many degrees; and the pull in g. */
async function held(name: Name, mph: number, degrees: number, road: TrackOptions = {}) {
  const t = await MAKE[name](road);
  t.put(mph * MPH);
  Object.assign(t.input, REAL, { steer: ((degrees / 180) * Math.PI) / t.car.steeringLock });
  let [sum, n] = [0, 0];
  t.run(2.5, () => {
    t.input.throttle = t.mph < mph ? 0.5 : 0;
    if (t.time > 1.5) [sum, n] = [sum + t.car.rim.torques.at(-1)!, n + 1];
  });
  return { back: -sum / n, pull: Math.abs(t.car.chassis.cornering) / 9.81 };
}

describe('held in a bend', () => {
  it.each([['sedan', 1.2, 5], ['supercar', 3, 8], ['SUV', 1.2, 5], ['open 4x4', 1, 5]] as const)('the %s pushes back the harder the more it is turned, and goes light when the front tyres let go', async (name, least, most) => {
    const [little, more, much, over] = [await held(name, 60, 10), await held(name, 60, 25), await held(name, 60, name === 'sedan' ? 50 : 60), await held(name, 60, name === 'SUV' || name === 'open 4x4' ? 290 : 230)]; // these two have to be turned further for the same bend
    expect(little.back).toBeGreaterThan(0.3);
    expect(more.back).toBeGreaterThan(little.back * 1.35);
    expect(more.back).toBeGreaterThan(least);
    expect(much.back).toBeGreaterThan(more.back);
    expect(much.back).toBeLessThan(most);
    expect(over.back, `${over.pull.toFixed(2)} g`).toBeLessThan(much.back * 0.87);
  });

  it('is the same to the left, but the other way round; heavier in the supercar when it is driven hard, and the truck is no toy either', async () => {
    const [right, left, heavy, truck] = [await held('sedan', 45, 30), await held('sedan', 45, -30), await held('supercar', 60, 60), await held('full truck', 45, 60)];
    expect(left.back).toBeCloseTo(-right.back, 1);
    expect(heavy.back).toBeGreaterThan(1.2 * (await held('sedan', 60, 60)).back);
    expect(truck.back).toBeGreaterThan(0.6);
    expect(truck.back).toBeLessThan(6);
  });

  it.each(['SUV', 'open 4x4'] as const)('the %s is as heavy on level dirt as it is on asphalt: only what is not level kicks and pulls', async (name) => {
    for (const [mph, degrees] of [[20, 60], [30, 40], [45, 20]] as const) for (const surface of ['packed', 'dirt'] as const) {
      const [asphalt, dirt] = [await held(name, mph, degrees), await held(name, mph, degrees, { surface })];
      expect(Math.abs(dirt.back - asphalt.back), `${surface}, ${mph} mph: ${dirt.back.toFixed(2)} N m, asphalt ${asphalt.back.toFixed(2)}`).toBeLessThan(0.5);
    }
  });
});

it('smooth asphalt is hardly felt and an idling engine not at all, but gravel, sliding tyres and anti-lock brakes are', async () => {
  const shaking = async (how: { surface?: 'asphalt' | 'gravel'; mph?: number; steer?: number; brake?: number; kind?: CarKind }) => {
    const { surface = 'asphalt', mph = 35, steer = 0, brake = 0, kind = SEDAN } = how;
    const t = await TestTrack.create({ surface, kind });
    t.put(mph * MPH);
    Object.assign(t.input, REAL, { steer, brake });
    const all: number[] = [];
    t.run(brake ? 1.2 : 4, () => {
      t.input.throttle = !brake && t.mph < mph ? 0.4 : 0;
      if (t.time > (brake ? 0.3 : 1)) all.push(t.car.rim.shakes.at(-1)!);
    });
    return Math.sqrt(all.reduce((sum, v) => sum + v * v, 0) / all.length);
  };
  const [parked_, slow, road, heavy, suv, open, gravel, slides, abs] = await Promise.all([shaking({ mph: 0 }), shaking({ mph: 8 }), shaking({}), shaking({ kind: SUPERCAR }), shaking({ kind: SUV }), shaking({ kind: OPEN_4X4 }), shaking({ surface: 'gravel' }), shaking({ steer: 0.45, mph: 45 }), shaking({ brake: 1, mph: 60 })]);
  expect(parked_).toBeLessThan(0.001);
  expect(slow).toBeLessThan(0.05);
  for (const smooth of [road, heavy, suv, open]) {
    expect(smooth).toBeGreaterThan(0.01);
    expect(smooth).toBeLessThan(0.1);
  }
  expect(gravel).toBeGreaterThan(1);
  expect(slides).toBeGreaterThan(0.5);
  expect(abs).toBeGreaterThan(0.5);
  const t = await TestTrack.create();
  Object.assign(t.input, REAL);
  t.run(0.5);
  t.input.steer = 0.7; // and nothing pushes while it stands, wherever the wheel is
  t.run(1);
  expect(Math.abs(t.car.rim.torques.at(-1)!)).toBeLessThan(0.02);
  expect(t.car.rim.friction).toBeLessThan(0.8);
});

it('a front tyre on the double yellow line makes the wheel rumble, the left as well as the right one, and beside it there is nothing', async () => {
  const on: Record<Name, (line: number) => ReturnType<typeof MAKE[Name]>> = {
    sedan: (line) => TestTrack.create({ kind: SEDAN, line }), supercar: (line) => TestTrack.create({ kind: SUPERCAR, line }), SUV: (line) => TestTrack.create({ kind: SUV, line }), 'open 4x4': (line) => TestTrack.create({ kind: OPEN_4X4, line }),
    'full truck': (line) => TestTrack.truck('full', { line }), 'empty truck': (line) => TestTrack.truck('empty', { line }),
  };
  for (const [name, make] of Object.entries(on)) for (const mph of [15, 55]) {
    const shaking = async (line: number) => {
      const t = await make(line);
      t.put(mph * MPH);
      Object.assign(t.input, REAL);
      let most = 0;
      t.run(1.2, () => {
        t.input.throttle = t.mph < mph ? 0.4 : 0;
        if (t.time > 0.4) most = Math.max(most, Math.abs(t.car.rim.shakes.at(-1)!));
      });
      return most;
    };
    const { x } = ((await make(9)).car as unknown as { chassis: { wheels: { spec: { x: number } }[] } }).chassis.wheels[0]!.spec;
    for (const beside of [0, x + 0.5]) expect(await shaking(beside), `${name} ${mph}`).toBeLessThan(0.6);
    for (const line of [x, -x, x + 0.2]) expect(await shaking(line), `${name} ${mph} ${line}`).toBeGreaterThan(1.5);
  }
});

describe('on a trail', () => {
  /** N m at the rim in every tick, without what only shakes it, of a 4x4 that crawls over this ground. */
  const feels = async (kind: CarKind, build: Parameters<typeof Bench.create>[1], { pace = 0.9, turn = 0, steer = 0, seconds = 8 } = {}): Promise<number[]> => {
    const b = await Bench.create(kind, build);
    b.put(0, 0, { lockers: 1, tires: 'trail', turn });
    b.run(0.5);
    b.car.gearbox.select('D');
    const all: number[] = [];
    b.run(seconds, () => {
      b.creep(pace);
      b.input.steer = steer;
      if (b.time > 1.5) all.push(b.car.rim.torques.at(-1)!);
    });
    return all;
  };
  const most = (all: readonly number[]): number => Math.max(...all.map(Math.abs));
  const jump = (all: readonly number[]): number => Math.max(...all.slice(1).map((v, k) => Math.abs(v - all[k]!)));

  it('rocks kick the wheel, but never harder than a motor can follow and hands can hold', async () => {
    for (const kind of [SUV, OPEN_4X4]) for (const pace of [0.9, 2.5]) {
      const all = await feels(kind, { build: (p) => rocks(p, { many: 90, length: 24, sizes: [0.1, 0.3], seed: 2 }) }, { pace, seconds: 10 });
      expect(most(all), `${kind.id} ${pace}`).toBeGreaterThan(1.5);
      expect(most(all), `${kind.id} ${pace}`).toBeLessThan(8);
      expect(jump(all), `${kind.id} ${pace}`).toBeLessThan(3);
    }
  });

  it('a ledge that it meets at an angle turns the wheel away, one that it meets squarely does not', async () => {
    let top: Height = () => 0;
    const place = { build: (p: Parameters<typeof ledge>[0]) => { top = ledge(p, { at: 3, height: 0.2 }); }, height: (x: number, z: number) => top(x, z) };
    expect(most(await feels(SUV, place, { turn: 0.45 }))).toBeGreaterThan(1);
    expect(most(await feels(SUV, place))).toBeLessThan(0.7);
  });

  it('a rut out of which one steers pulls at the wheel, and on level dirt there is next to nothing', async () => {
    const rut: Height = (x) => -0.15 * Math.min(1, Math.max(0, (0.24 - Math.abs(Math.abs(x) - 0.8)) / 0.14 + 1));
    const flat = { build: (p: Parameters<typeof net>[0]) => net(p, range(-6, 6), range(-6, 20), () => 0), surface: 'dirt' as const };
    const how = { steer: -0.25, pace: 1.2, seconds: 6 };
    const [away, turned] = [await feels(SUV, { build: (p) => net(p, range(-3, 3, 0.08), range(-6, 14, 0.5), rut), height: rut, surface: 'dirt' }, how), await feels(SUV, flat, how)];
    expect(most(away.map((v, k) => v - turned[k]!))).toBeGreaterThan(2);
    expect(most(await feels(SUV, flat))).toBeLessThan(0.7);
  });
});

/** Turns the wheel so far in one second, holds it for another, lets go, and tells where it is from then on, degrees. */
async function letGo(name: Name, mph: number, degrees: number, { fps = 60, strength = 1, motor = 1 as 1 | -1, base = BASE, road = 0, stiff = 1, on = {} as TrackOptions, low = false } = {}) {
  const t = await MAKE[name](on);
  t.put(mph * MPH);
  if (low) (t.car as Car).setUp('4L');
  Object.assign(t.input, REAL);
  const controls = new Controls(null as never);
  controls.turn('wheelForce', strength);
  controls.turn('roadFeel', road);
  controls.turn('wheelStiffness', stiff);
  controls.setDevice(R5.id, { motor, pushed: 0 });
  const rim = new PretendedRim(motor, 1.25, base);
  const game = new WheelForce(controls, () => {}, rim);
  game.update(1 / fps, t.car, R5);
  rim.say('open Pretended R5');
  const after: number[] = [];
  let [most, beyond] = [0, 0];
  for (let f = 0; f < fps * 7; f++) {
    const time = f / fps;
    rim.hands = time < 2 ? ((degrees / 360) * Math.min(1, time) - rim.at) * 90 - rim.speed * 8 : 0;
    t.input.steer = wheelOf(rim.seen, HALF, t.car.steeringLock, 1);
    t.input.throttle = t.mph < mph ? 0.4 : 0;
    t.input.brake = low && t.mph > mph + 0.3 ? 0.15 : 0;
    t.run(1 / fps);
    game.update(1 / fps, t.car, R5, { at: rim.seen, half: HALF });
    rim.run(1 / fps);
    if (time > 2) after.push(rim.at * 360);
    if (time > 2.4) most = Math.max(most, Math.abs(rim.at * 360));
    beyond = Math.max(beyond, -rim.at * 360 * Math.sign(degrees));
  }
  return { swings: most, beyond, end: Math.max(...after.slice(-fps).map(Math.abs)) };
}

describe('when nobody holds it', () => {
  const FAST: [Name, number][] = [['sedan', 45], ['sedan', 80], ['sedan', 125], ['supercar', 45], ['supercar', 80], ['supercar', 130], ['supercar', 180], ['full truck', 55], ['empty truck', 60], ['SUV', 45], ['SUV', 80], ['open 4x4', 45], ['open 4x4', 80]];
  it.each(FAST)('the wheel of the %s comes back to the middle at %i mph and stays there', async (name, mph) => {
    const { swings, end } = await letGo(name, mph, 15);
    expect(end).toBeLessThan(1.5);
    expect(swings).toBeLessThan(15);
  });

  it.each(FAST)('the road hardly moves it in the %s at %i mph', async (name, mph) => {
    const { end } = await letGo(name, mph, 15, { road: 1 });
    expect(end).toBeLessThan(1.5);
  });

  it.each(FAST)('nor does it swing up in the %s at %i mph after somebody has torn it round', async (name, mph) => {
    const { swings, end } = await letGo(name, mph, 72);
    expect(end).toBeLessThan(8);
    expect(swings).toBeLessThan(75);
  });

  it.each([['SUV', 25, 60], ['SUV', 45, 45], ['SUV', 65, 30], ['open 4x4', 25, 60], ['open 4x4', 45, 45], ['open 4x4', 65, 30]] as const)('nor does it swing through the middle in the %s on a dirt road at %i mph', async (name, mph, degrees) => {
    for (const base of [BASE, { ...BASE, late: 0.03, read: 0.016 }]) {
      const { beyond, end } = await letGo(name, mph, degrees, { on: { surface: 'packed' }, base });
      expect(beyond).toBeLessThan(5);
      expect(end).toBeLessThan(1.5);
    }
  });

  it.each([
    ['a slow computer', { fps: 30 }], ['a slow wire', { base: { ...BASE, late: 0.04, read: 0.016 } }], ['a motor of 12 N m', { base: { ...BASE, most: 12, weight: 0.04 }, strength: 0.6 }],
    ['a weak motor', { base: { ...BASE, most: 2.2, weight: 0.025 } }], ['a motor that works the other way round', { motor: -1 as const }], ['a stiff wheel', { stiff: 2 }],
  ])('with %s it calms down as well', async (_, how) => {
    for (const [name, mph] of [['sedan', 70], ['supercar', 110]] as const) {
      expect((await letGo(name, mph, 15, how)).end, name).toBeLessThan(2);
      expect((await letGo(name, mph, 72, how)).end, name).toBeLessThan(10);
    }
  });
});

/** Hands that push with so many N m until the end: where the vehicle's wheel is at its end, where the real one stops, and whether it trembles there. Degrees. */
async function against(push: number, rotation: number, base = BASE) {
  const t = await MAKE.sedan();
  t.put(0);
  Object.assign(t.input, REAL);
  const controls = new Controls(null as never);
  controls.setDevice(R5.id, { motor: 1, pushed: 0 });
  const [turns, half] = [rotation / 720, (rotation / 360) * Math.PI];
  const rim = new PretendedRim(1, turns, base);
  const game = new WheelForce(controls, () => {}, rim);
  game.update(1 / 60, t.car, R5);
  rim.say('open Pretended R5');
  const stop = stopOf(half, t.car.steeringLock, 1);
  const rests: number[] = [];
  let end = 0;
  for (let f = 0; f < 360; f++) {
    rim.hands = f < 60 ? 0 : push;
    t.input.steer = wheelOf(rim.seen, half, t.car.steeringLock, 1);
    t.run(1 / 60);
    game.update(1 / 60, t.car, R5, { at: rim.seen, half, stop });
    rim.run(1 / 60);
    if (!end && t.input.steer > 0.995) end = rim.at * 360;
    if (f > 300) rests.push(rim.at * 360);
  }
  return { end, wall: stop * turns * 360, rests: rests.at(-1)!, trembles: Math.max(...rests) - Math.min(...rests) };
}

it.each([['sedan', 5, 270], ['sedan', 15, 200], ['sedan', 30, 100], ['supercar', 10, 270], ['full truck', 5, 270], ['full truck', 15, 200], ['SUV', 5, 270], ['SUV', 20, 200], ['open 4x4', 5, 270], ['open 4x4', 20, 200]] as const)(
  'after a turn the wheel of the %s comes back by itself at %i mph, also in a base that is hard to turn', async (name, mph, degrees) => {
    const { end } = await letGo(name, mph, degrees, { strength: 0.8, base: { ...BASE, rubs: 0.45 } });
    expect(end).toBeLessThan(14);
  });

describe('at the pace of 4L', () => {
  it.each([['SUV', 1], ['SUV', 2], ['SUV', 4], ['open 4x4', 1], ['open 4x4', 2], ['open 4x4', 4]] as const)('the wheel of the %s comes back by itself at %i mph as well', async (name, mph) => {
    const { end } = await letGo(name, mph, 270, { low: true, strength: 0.8, on: { surface: 'dirt' }, base: { ...BASE, rubs: 0.3 } });
    expect(end).toBeLessThan(25);
  });

  it.each(['SUV', 'open 4x4'] as const)('on a side slope of 19 degrees the wheel of the %s turns a little downhill, and no further', async (name) => {
    const { end } = await letGo(name, 3, 1, { low: true, on: { surface: 'dirt', bank: 0.35 } });
    expect(end).toBeLessThan(30);
  });

  it.each(['SUV', 'open 4x4'] as const)('standing still nothing moves the wheel of the %s, wherever it is, with the engine running and on a side slope, too', async (name) => {
    for (const bank of [0, 0.35]) {
      const t = await MAKE[name]({ surface: 'dirt', bank });
      (t.car as Car).setUp('4L');
      Object.assign(t.input, REAL, { brake: 0.5, steer: 0.5 });
      t.run(1);
      t.car.gearbox.select('D');
      t.run(2);
      t.run(2, () => { for (const what of [t.car.rim.torques, t.car.rim.shakes]) expect(what.at(-1)).toBeCloseTo(0, 9); });
    }
  });
});

describe('where the steering wheel of the vehicle is at its end', () => {
  it.each([[900, 'as far as many'], [1080, 'further than the vehicle'], [1260, 'much further']])('a real one that turns %i degrees, %s, stops as well, and lies still', async (rotation) => {
    for (const base of [BASE, { ...BASE, late: 0.03 }, { ...BASE, most: 12, weight: 0.045 }]) {
      const { end, wall, rests, trembles } = await against(base.most > 6 ? 7 : 3, rotation, base);
      expect(Math.abs(end - wall)).toBeLessThan(16); // it runs into it, and hands push on
      expect(Math.abs(rests - wall)).toBeLessThan(10);
      expect(trembles).toBeLessThan(0.5);
    }
  });

  it('one that turns less gets there all the same, just before its own stop', () => {
    const lock = 8.5;
    for (const half of [Math.PI, 5, HALF]) {
      const stop = stopOf(half, lock, 1);
      expect(stop).toBeLessThan(1);
      expect(wheelOf(stop, half, lock, 1)).toBeCloseTo(1, 6);
      expect(wheelOf(-stop, half, lock, 1)).toBeCloseTo(-1, 6);
      expect(wheelOf(stop - 0.1, half, lock, 1)).toBeLessThan(0.99);
      expect(wheelOf(0.2, half, lock, 1)).toBeCloseTo((0.2 * half) / lock, 6); // around the middle it turns along, one to one
    }
  });
});
