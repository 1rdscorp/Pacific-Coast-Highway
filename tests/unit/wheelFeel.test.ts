/** What a steering wheel that pushes back lets the hands feel, and what it does when they let go: with a pretended wheel, as late and as strong as real ones. */
import { describe, expect, it } from 'vitest';
import { Controls } from '../../src/input/Controls';
import type { Device } from '../../src/input/Devices';
import { wheelOf } from '../../src/input/feel';
import { WheelForce } from '../../src/input/WheelForce';
import { SEDAN } from '../../src/vehicles/Sedan';
import { SUPERCAR } from '../../src/vehicles/Supercar';
import { REAL, TestTrack } from '../../tools/car/TestTrack';
import { MPH } from './physicsRig';
import { BASE, PretendedRim } from './pretendedRim';

const R5 = { id: '346e-0004', board: '346e-0004', kind: 'wheel', name: 'MOZA R5', index: 0, ready: true, note: null } as Device;
const HALF = 1.25 * 2 * Math.PI;
const MAKE = {
  sedan: () => TestTrack.create({ kind: SEDAN }), supercar: () => TestTrack.create({ kind: SUPERCAR }), 'full truck': () => TestTrack.truck('full'), 'empty truck': () => TestTrack.truck('empty'),
};
type Name = keyof typeof MAKE;

/** N m at the rim, against the bend, with the wheel held at so many degrees; and the pull in g. */
async function held(name: Name, mph: number, degrees: number) {
  const t = await MAKE[name]();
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
  it.each([['sedan', 1.2, 5], ['supercar', 3, 8]] as const)('the %s pushes back the harder the more it is turned, and goes light when the front tyres let go', async (name, least, most) => {
    const [little, more, much, over] = [await held(name, 60, 10), await held(name, 60, 25), await held(name, 60, 70), await held(name, 60, 230)];
    expect(little.back).toBeGreaterThan(0.3);
    expect(more.back).toBeGreaterThan(little.back * 1.8);
    expect(more.back).toBeGreaterThan(least);
    expect(much.back).toBeGreaterThan(more.back);
    expect(much.back).toBeLessThan(most);
    expect(over.back, `${over.pull.toFixed(2)} g`).toBeLessThan(much.back * 0.85);
  });

  it('is the same to the left, but the other way round; heavier in the supercar, and the truck is no toy either', async () => {
    const [right, left, heavy, truck] = [await held('sedan', 45, 30), await held('sedan', 45, -30), await held('supercar', 45, 30), await held('full truck', 45, 60)];
    expect(left.back).toBeCloseTo(-right.back, 1);
    expect(heavy.back).toBeGreaterThan(1.5 * right.back);
    expect(truck.back).toBeGreaterThan(0.6);
    expect(truck.back).toBeLessThan(6);
  });
});

it('gravel shakes it, asphalt does not, and standing still it is hard to turn', async () => {
  const shaking = async (surface: 'asphalt' | 'gravel') => {
    const t = await TestTrack.create({ surface });
    t.put(35 * MPH);
    Object.assign(t.input, REAL);
    const all: number[] = [];
    t.run(3, () => { if (t.time > 1) all.push(t.car.rim.torques.at(-1)!); });
    return Math.sqrt(all.reduce((sum, v) => sum + v * v, 0) / all.length);
  };
  expect(await shaking('asphalt')).toBeLessThan(0.05);
  expect(await shaking('gravel')).toBeGreaterThan(0.25);
  const t = await TestTrack.create();
  Object.assign(t.input, REAL);
  t.run(0.5);
  const parked = t.car.rim.friction;
  t.put(30 * MPH);
  t.run(0.5);
  expect(parked).toBeGreaterThan(4 * t.car.rim.friction);
});

/** Turns the wheel so far in one second, holds it for another, lets go, and tells where it is from then on, degrees. */
async function letGo(name: Name, mph: number, degrees: number, { fps = 60, strength = 1, motor = 1 as 1 | -1, base = BASE } = {}) {
  const t = await MAKE[name]();
  t.put(mph * MPH);
  Object.assign(t.input, REAL);
  const controls = new Controls(null as never);
  controls.turn('wheelForce', strength);
  controls.setDevice(R5.id, { motor });
  const rim = new PretendedRim(motor, 1.25, base);
  const game = new WheelForce(controls, () => {}, rim);
  game.update(1 / fps, t.car, R5);
  rim.say('open Pretended R5');
  const after: number[] = [];
  let most = 0;
  for (let f = 0; f < fps * 7; f++) {
    const time = f / fps;
    rim.hands = time < 2 ? ((degrees / 360) * Math.min(1, time) - rim.at) * 90 - rim.speed * 8 : 0;
    t.input.steer = wheelOf(rim.seen, HALF, t.car.steeringLock, 1);
    t.input.throttle = t.mph < mph ? 0.4 : 0;
    t.run(1 / fps);
    game.update(1 / fps, t.car, R5, { at: rim.seen, half: HALF });
    rim.run(1 / fps);
    if (time > 2) after.push(rim.at * 360);
    if (time > 2.4) most = Math.max(most, Math.abs(rim.at * 360));
  }
  return { swings: most, end: Math.max(...after.slice(-fps).map(Math.abs)) };
}

describe('when nobody holds it', () => {
  const FAST: [Name, number][] = [['sedan', 45], ['sedan', 80], ['sedan', 125], ['supercar', 45], ['supercar', 80], ['supercar', 130], ['supercar', 180], ['full truck', 55], ['empty truck', 60]];
  it.each(FAST)('the wheel of the %s comes back to the middle at %i mph and stays there', async (name, mph) => {
    const { swings, end } = await letGo(name, mph, 15);
    expect(end).toBeLessThan(1.5);
    expect(swings).toBeLessThan(15);
  });

  it.each(FAST)('nor does it swing up in the %s at %i mph after somebody has torn it round', async (name, mph) => {
    const { swings, end } = await letGo(name, mph, 72);
    expect(end).toBeLessThan(8);
    expect(swings).toBeLessThan(75);
  });

  it.each([
    ['a slow computer', { fps: 30 }], ['a slow wire', { base: { ...BASE, late: 0.04, read: 0.016 } }], ['a motor of 12 N m', { base: { ...BASE, most: 12, weight: 0.04 }, strength: 0.6 }],
    ['a weak motor', { base: { ...BASE, most: 2.2, weight: 0.025 } }], ['a motor that works the other way round', { motor: -1 as const }],
  ])('with %s it calms down as well', async (_, how) => {
    for (const [name, mph] of [['sedan', 70], ['supercar', 110]] as const) {
      expect((await letGo(name, mph, 15, how)).end, name).toBeLessThan(2);
      expect((await letGo(name, mph, 72, how)).end, name).toBeLessThan(10);
    }
  });
});
