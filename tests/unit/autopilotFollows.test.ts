/** Auto-drive behind somebody else: keeps its distance, brakes in time, waits, and goes on. With the real car and trucks on the real road, uphill, downhill and in the rain. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { clamp } from '../../src/core/math';
import { idle, LANE, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';
import { createSedan } from '../../src/vehicles/Sedan';
import { createTruck } from '../../src/vehicles/Truck';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import type { WorldContext } from '../../src/world/context';
import type { PhysicsWorld } from '../../src/physics/PhysicsWorld';

type Kind = 'car' | 'truck-empty' | 'truck-full';
const KINDS: Kind[] = ['car', 'truck-empty', 'truck-full'];
const make = (kind: Kind) => (physics: PhysicsWorld, ctx: WorldContext): Promise<Vehicle> =>
  (kind === 'car' ? createSedan(physics, ctx) : createTruck(physics, ctx, kind === 'truck-full' ? 'full' : 'empty'));

let section: TestSection;
beforeAll(async () => { section = (await TestSection.read()).loadAll(); }, SETUP_MS);

/** Somebody ahead whose rear bumper is at `s`, and who does what the test wants. */
class Leader {
  speed = 0;
  acceleration = 0;
  constructor(public s: number, private readonly way: 1 | -1) {}
  /** Changes the speed towards this one, no harder than that. */
  go(dt: number, speed: number, most: number): void {
    this.acceleration = clamp((speed - this.speed) / dt, -most, most);
    this.speed += this.acceleration * dt;
    this.s += this.way * this.speed * dt;
  }
}

async function follow(kind: Kind, s: number, way: 1 | -1, gap: number, mph: number, seconds: number, drives: (t: number, leader: Leader) => [mph: number, hardest: number], rain = false) {
  const conditions = new Conditions(rain ? 'rain' : 'clear', 12);
  const rig = await Rig.create(section, make(kind), conditions);
  rig.put(s, LANE * way, way > 0 ? 0 : Math.PI, mph * MPH);
  rig.autopilot.begin(way);
  const { nose } = rig.car.handling;
  const leader = new Leader(s + way * (nose + gap), way);
  leader.speed = drives(0, leader)[0] * MPH;
  rig.autopilot.others = {
    room: () => 'free',
    ahead: (at, d, direction, reach) => {
      expect(direction).toBe(way);
      expect(d * way).toBeCloseTo(LANE, 1);
      const far = (leader.s - at) * way;
      return far > -2 && far < reach ? { gap: Math.max(0, far), speed: leader.speed, acceleration: leader.acceleration } : null;
    },
  };
  const input = idle();
  const seen = { least: Infinity, hardest: 0, gap: 0, speed: 0, stood: 0, backwards: 0 };
  /** Its speed in the last tenth of a second. */
  const speeds: number[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const [speed, most] = drives(t, leader);
    leader.go(1 / 60, speed * MPH, most);
    rig.autodrive(1 / 60, input);
    const place = rig.road.nearest(rig.x, rig.z);
    seen.gap = (leader.s - place.s) * way - nose;
    seen.least = Math.min(seen.least, seen.gap);
    seen.speed = rig.car.speed / MPH;
    speeds.push(rig.car.speed);
    if (speeds.length > 6) seen.hardest = Math.max(seen.hardest, (speeds.shift()! - rig.car.speed) * 10);
    if (Math.abs(seen.speed) < 0.05) seen.stood += 1 / 60;
    seen.backwards = Math.min(seen.backwards, seen.speed);
  }
  return seen;
}

/** Places without sharp bends: level, 6 percent down, 6 percent up. */
const PLACES = [['on the level', 3700, 1], ['downhill', 17990, 1], ['uphill', 18440, -1]] as const;

describe('auto-drive behind somebody else', () => {
  it.each(KINDS)('%s keeps a safe distance to somebody who drives slower', async (kind) => {
    for (const rain of [false, true]) {
      for (const [where, s, way] of PLACES) {
        const seen = await follow(kind, s, way, 90, 30, 40, () => [25, 2], rain);
        const time = seen.gap / (25 * MPH);
        report(`${kind} ${where}${rain ? ' in the rain' : ''}: ${seen.speed.toFixed(0)} mph, ${seen.gap.toFixed(1)} m = ${time.toFixed(1)} s behind; hardest braking ${seen.hardest.toFixed(1)}`);
        expect(seen.speed).toBeGreaterThan(20);
        expect(seen.speed).toBeLessThan(27);
        expect(time).toBeGreaterThan(kind === 'car' ? 1.6 : 2.6);
        expect(time).toBeLessThan(kind === 'car' ? 4 : 7);
        expect(seen.least).toBeGreaterThan(12);
        expect(seen.hardest).toBeLessThan(2.5);
      }
    }
  }, LONG_MS);

  it.each(KINDS)('%s stops behind somebody who stops as hard as a car can, and goes on when he does', async (kind) => {
    for (const rain of [false, true]) {
      for (const [where, s, way] of PLACES) {
        const start = kind === 'car' ? 22 : 38;
        const seen = await follow(kind, s, way, start, 30, 30, (t) => (t < 3 ? [30, 2] : t < 18 ? [0, rain ? 5.5 : 8] : [20, 1.5]), rain);
        report(`${kind} ${where}${rain ? ' in the rain' : ''}: stopped ${seen.least.toFixed(1)} m behind, braked ${seen.hardest.toFixed(1)}, stood ${seen.stood.toFixed(0)} s, then ${seen.speed.toFixed(0)} mph`);
        expect(seen.least).toBeGreaterThan(1.4);
        expect(seen.stood).toBeGreaterThan(2);
        expect(seen.backwards).toBeGreaterThan(-0.5);
        expect(seen.speed).toBeGreaterThan(8);
      }
    }
  }, LONG_MS);

  it.each(KINDS)('%s stops for a wreck in its lane, gently', async (kind) => {
    for (const [where, s, way] of PLACES) {
      const seen = await follow(kind, s, way, 160, 40, 45, () => [0, 1]);
      report(`${kind} ${where}: stands ${seen.gap.toFixed(1)} m before it, braked ${seen.hardest.toFixed(1)}`);
      expect(seen.gap).toBeGreaterThan(2.5);
      expect(seen.gap).toBeLessThan(12);
      expect(seen.hardest).toBeLessThan(5);
      expect(seen.stood).toBeGreaterThan(10);
    }
  }, LONG_MS);
});
