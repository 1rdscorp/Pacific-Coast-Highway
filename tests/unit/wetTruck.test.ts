/** The truck on wet roads and in puddles. Where real trucks have been measured, tools/truck/report.ts says what they did. */
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { LoadName } from '../../src/vehicles/truckSpec';
import { fill } from '../../tools/car/report';
import { KEYS, REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';
import { brakeInBend } from '../../tools/truck/measure';
import { WET_SHEETS } from '../../tools/truck/report';
import { MPH, report } from './physicsRig';

const G = PHYSICS.world.gravity;
const DEG = 180 / Math.PI;

describe('the test sheet for the rain', () => {
  for (const sheet of WET_SHEETS) {
    it(`${sheet.title}: like real trucks`, async () => {
      for (const { what, unit, value, real: [low, high] } of await fill(sheet)) {
        expect(value, `${what}, ${unit}`).toBeGreaterThanOrEqual(low);
        expect(value, `${what}, ${unit}`).toBeLessThanOrEqual(high);
      }
    });
  }
});

/** What the water lifts, 0 to 1, of the front tires, the drive tires and those of the trailer: at a steady speed on a road that is under water everywhere. */
async function lifted(load: LoadName, mph: number, water: number) {
  const t = await TestTrack.truck(load, { wet: 1, water });
  t.put(mph * MPH);
  Object.assign(t.input, REAL);
  t.run(1.5, () => { t.input.throttle = Math.max(0, Math.min(1, mph * MPH - t.car.speed + 0.2)); });
  const mean = (wheels: { water: { lifted: number } }[]) => wheels.reduce((sum, w) => sum + w.water.lifted, 0) / wheels.length;
  const { wheels } = t.car.chassis;
  return { front: mean(wheels.slice(0, 2)), drive: mean(wheels.slice(2)), trailer: mean(t.car.trailer.chassis.wheels) };
}

describe('standing water', () => {
  it('lifts the empty truck first, and its drive and trailer tires before those that steer', async () => {
    const [empty, full] = [await lifted('empty', 55, 3), await lifted('full', 55, 3)];
    const say = (q: typeof empty) => `front ${(q.front * 100).toFixed(0)}%, drive ${(q.drive * 100).toFixed(0)}%, trailer ${(q.trailer * 100).toFixed(0)}%`;
    report(`3 mm of water at 55 mph lifts of the empty truck ${say(empty)}; of the full one ${say(full)}`);
    expect(empty.drive).toBeGreaterThan(empty.front + 0.05);
    expect(empty.trailer).toBeGreaterThan(empty.front + 0.05);
    expect(empty.drive).toBeGreaterThan(full.drive + 0.05);
    expect(empty.trailer).toBeGreaterThan(full.trailer + 0.05);
    expect(full.drive).toBeLessThan(0.45);
  });

  it('makes the empty truck jackknife from still less braking, but not while its anti-lock control works', async () => {
    const wet = { wet: 1, water: 1 };
    expect(await brakeInBend('empty', 50, 220, 30, false)).toBeLessThan(10);
    expect(await brakeInBend('empty', 50, 220, 30, false, wet)).toBeGreaterThan(80);
    expect(await brakeInBend('empty', 50, 220, 45, true, wet)).toBeLessThan(5);
    expect(await brakeInBend('empty', 45, 220, 100, true, { wet: 1, water: 3 })).toBeLessThan(8);
  });
});

it('anti-lock control lets go sooner than on a dry road, at every axle', async () => {
  const slip = async (wet: number) => {
    const t = await TestTrack.truck('empty', { wet });
    t.put(55 * MPH);
    Object.assign(t.input, REAL, { brake: 1 });
    const wheels = [...t.car.chassis.wheels, ...t.car.trailer.chassis.wheels];
    const sums = [0, 0, 0];
    let ticks = 0;
    t.until(() => t.mph < 20, 12, () => {
      if (t.time < 1.2) return; // the air has to arrive first
      ticks++;
      wheels.forEach((w, i) => { sums[i < 2 ? 0 : i < 6 ? 1 : 2]! -= w.spinSlip / (i < 2 ? 2 : 4); });
    });
    return sums.map((sum) => sum / ticks);
  };
  const [onDry, onWet] = [await slip(0), await slip(1)];
  report(`mean slip under full braking, empty: dry ${onDry.map((s) => s.toFixed(3)).join(', ')}, wet ${onWet.map((s) => s.toFixed(3)).join(', ')}`);
  onWet.forEach((s, axle) => expect(s, `axle group ${axle}`).toBeLessThan(0.19));
  expect(onWet[1]! + onWet[2]!).toBeLessThan(onDry[1]! + onDry[2]! - 0.01);
});

describe('a key that is held down in the rain', () => {
  async function held(load: LoadName, mph: number, road: TrackOptions) {
    const t = await TestTrack.truck(load, road);
    t.put(mph * MPH);
    Object.assign(t.input, KEYS);
    const feet = () => { t.input.throttle = Math.max(0, Math.min(0.8, (mph * MPH - t.car.speed) * 0.5 + 0.3)); };
    t.run(1, feet);
    t.input.steer = 1;
    let [pull, ticks, drift, fold] = [0, 0, 0, 0];
    t.run(8, () => {
      feet();
      const { chassis, hitch } = t.car;
      if (t.time > 4) { pull += Math.abs(chassis.cornering) / G; ticks++; }
      drift = Math.max(drift, Math.abs(Math.atan2(chassis.leftward, chassis.forward)) * DEG);
      fold = Math.max(fold, Math.abs(hitch.angle) * DEG);
    });
    return { pull: pull / ticks, drift, fold, over: t.car.upset };
  }

  it('makes the empty truck turn less sharply than on a dry road, and it neither slides nor folds', async () => {
    for (const mph of [35, 45]) {
      const [onDry, onWet] = [await held('empty', mph, {}), await held('empty', mph, { wet: 1 })];
      expect(onWet.pull).toBeLessThan(onDry.pull * 0.9);
      expect(onWet.pull).toBeGreaterThan(onDry.pull * 0.7);
      expect(onWet.drift).toBeLessThan(4);
      expect(onWet.fold).toBeLessThan(20);
      expect(onWet.over).toBe(false);
    }
  });

  it('still tips the full truck over at 45 mph: a wet road is no protection', async () => {
    expect((await held('full', 45, { wet: 1 })).over).toBe(true);
    expect((await held('full', 25, { wet: 1 })).over).toBe(false);
  });
});

it('the driver of the truck is told too when its front tires float', async () => {
  const t = await TestTrack.truck('empty', { wet: 1, water: 12 });
  t.put(68 * MPH);
  Object.assign(t.input, KEYS);
  t.run(4, () => { t.input.throttle = 1; });
  expect(t.said.filter((text) => text.includes('floating'))).toHaveLength(1);
});
