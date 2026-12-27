/** Auto-drive gets into its lane from beside it: it looks first, waits with the turn signal on, and nobody has to brake hard for it. With the real car and the real trucks on the real road. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Lookout } from '../../src/vehicles/Joining';
import { Rehearsal } from '../../src/vehicles/Rehearsal';
import { createSedan } from '../../src/vehicles/Sedan';
import { createTruck } from '../../src/vehicles/Truck';
import { idle, LONG_MS, report, Rig, SETUP_MS, TestSection } from './physicsRig';
import { pullOut, type Joined, type Start } from './pullOut';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

/** Nobody is hurt, the others brake gently, and the signal is on for as long as it is needed. */
function expectCalm(r: Joined, side: 'left' | 'right'): void {
  expect(r.blows).toEqual([]);
  expect(r.wrecks).toBe(0);
  expect(r.braked).toBeLessThan(4);
  expect([...r.waiting]).toEqual([side]);
  expect([...r.going]).toEqual([side]);
  expect([...r.after]).toEqual(['off']);
  expect(r.stops).toBe(false);
}

describe('out of a pullout, among others', () => {
  // the first ones are places where auto-drive that does not look has hit somebody
  it.each<Start>([
    { vehicle: 'car', s: 10499, d: -6, way: 1, level: 'normal', seed: 45, stood: 22 },
    { vehicle: 'car', s: 14614, d: 6, way: -1, level: 'normal', seed: 47, stood: 36 },
    { vehicle: 'car', s: 15254, d: 5.8, way: -1, level: 'busy', seed: 3 },
    { vehicle: 'car', s: 7968, d: -5.7, way: 1, level: 'full', seed: 4 },
    { vehicle: 'full', s: 3925, d: 6.6, way: -1, level: 'busy', seed: 5 },
  ])('$vehicle at $s m, from the far side, $level', async (start) => {
    const r = await pullOut(section, start);
    expectCalm(r, 'right');
    expect(r.setsOff).toBeLessThan(60);
  }, LONG_MS);

  it.each<Start>([
    { vehicle: 'car', s: 14614, d: 6, way: 1, level: 'busy', seed: 55, stood: 21 },
    { vehicle: 'car', s: 15254, d: 5.8, way: 1, level: 'full', seed: 59 },
    { vehicle: 'full', s: 10818, d: 6.6, way: 1, level: 'full', seed: 6 },
    { vehicle: 'empty', s: 3925, d: 6.6, way: 1, level: 'busy', seed: 7, weather: 'rain' },
  ])('$vehicle at $s m, from its own side, $level', async (start) => {
    const r = await pullOut(section, start);
    expectCalm(r, 'left');
    expect(r.setsOff).toBeLessThan(45);
  }, LONG_MS);
});

describe('from elsewhere', () => {
  it.each<[string, Start, 'left' | 'right']>([
    ['half on the shoulder', { vehicle: 'car', s: 4438, d: 3.6, way: 1, level: 'busy', seed: 501 }, 'left'],
    ['in the wrong lane, with somebody right in front of it', { vehicle: 'car', s: 5743, d: -2.6, way: 1, level: 'busy', seed: 511, stood: 10 }, 'right'],
    ['across the road', { vehicle: 'car', s: 18091, d: -0.8, way: 1, turn: -1.3, level: 'busy', seed: 507, stood: 14 }, 'right'],
  ])('%s', async (_, start, side) => {
    const r = await pullOut(section, start);
    expectCalm(r, side);
    expect(r.setsOff).toBeLessThan(80);
  }, LONG_MS);
});

describe('out of the mouth of a side road', () => {
  /** Puts it into the side road with the nose towards the highway, and its middle so many metres down that, and lets auto-drive take over. */
  async function comeOut(kind: 'car' | 'full', index: number, way: 1 | -1) {
    const { points } = section.features.sideRoads![index]!;
    const [p, q] = [points[0]!, points[1]!];
    const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [ux, uz] = [(q[0] - p[0]) / far, (q[1] - p[1]) / far];
    const on = (metres: number) => ({ x: p[0] + ux * metres, z: p[1] + uz * metres });
    const at = on(10);
    section.stream(at.x, at.z);
    const rig = await Rig.create(section, kind === 'car' ? createSedan : (physics, ctx) => createTruck(physics, ctx, kind));
    const { ground } = rig.ctx;
    const up = (metres: number) => { const { x, z } = on(metres); return { x, y: ground.height(x, z), z }; };
    rig.putAt(at.x, ground.height(at.x, at.z), at.z, Math.atan2(-ux, uz), 0, (metres) => up(10 + metres));
    rig.autopilot.others = { room: () => 'nobody', ahead: () => null };
    rig.run(4, { ...idle(), handbrake: true });
    rig.autopilot.begin(way);
    const input = idle();
    const from = section.road.nearest(rig.x, rig.z);
    let [least, inLane] = [Infinity, 0];
    const rails = section.features.guardrails.filter(({ side }) => side === section.features.sideRoads![index]!.side);
    for (let k = 0; k < 15 * 60 && !(inLane && k > inLane + 120); k++) {
      rig.autodrive(1 / 60, input);
      const here = section.road.nearest(rig.x, rig.z);
      // the way it drives is far enough from the rail, wherever one stands beside it
      if (rails.some(({ s0, s1 }) => here.s > s0 && here.s < s1)) least = Math.min(least, section.road.edge(here.s, here.d) - Math.abs(here.d) - rig.car.handling.half);
      if (!inLane && Math.abs(here.d * way - 1.8) < 0.7) inLane = k;
    }
    const { s, d } = section.road.nearest(rig.x, rig.z);
    report(`${kind} out of side road ${index}, way ${way}: in its lane after ${inLane ? (inLane / 60).toFixed(1) : '-'} s, now ${Math.hypot(s - from.s, d - from.d).toFixed(0)} m further; ${least.toFixed(1)} m beside the guardrail`);
    return { inLane, least, moved: Math.hypot(s - from.s, d - from.d), waits: rig.autopilot.waits };
  }

  // the third one is the place where a guardrail begins right behind the corner
  it.each([[0, 1], [1, 1], [2, -1], [3, 1], [3, -1], [4, -1], [5, 1], [6, -1], [7, 1], [8, -1]] as const)('the car gets into its lane from side road %i, way %i, and touches no guardrail', async (index, way) => {
    const { inLane, least } = await comeOut('car', index, way);
    expect(inLane).toBeGreaterThan(0);
    expect(least).toBeGreaterThan(0.5);
  }, LONG_MS);

  it('does not set off with the truck where every way ends in the guardrail, and says so', async () => {
    const { moved, waits } = await comeOut('full', 3, 1);
    expect(moved).toBeLessThan(0.3);
    expect(waits).toBe('way');
  }, LONG_MS);
});

describe('the rehearsal', () => {
  /** Nobody is there, or somebody who never lets it go. */
  const lookout = (room: 'nobody' | 'wait' | 'blocked'): Lookout & { ahead(): null } => ({ room: () => room, ahead: () => null });

  it.each([['car', 1], ['car', -1], ['empty', -1], ['full', 1], ['full', -1]] as const)('knows where the %s will be, going %i', async (kind, way) => {
    const [s, d] = [3925, 6.6];
    const { road } = section;
    section.stream(road.at(s).x, road.at(s).z);
    const rig = await Rig.create(section, kind === 'car' ? createSedan : (physics, ctx) => createTruck(physics, ctx, kind));
    rig.put(s, d, way > 0 ? 0 : Math.PI);
    rig.run(1, { ...idle(), handbrake: true });
    const { returnAngle, joins } = rig.car.handling.manner;
    const plan = new Rehearsal(road, rig.car.handling, section.features.guardrails).run(s, d, 0, 0, way, way > 0 ? returnAngle : joins.angles[0]!);
    rig.autopilot.others = lookout('nobody');
    rig.autopilot.begin(way);
    const input = idle();
    let [along, aside] = [0, 0];
    for (let k = 0; k <= plan.settled * 15; k++) { // steps of a quarter of a second, 60 frames a second
      if (k % 15 === 0) {
        const step = (k / 15) * plan.parts;
        const nose = way > 0 ? Math.max(plan.to[step]!, plan.to[step + 1]!) : Math.min(plan.from[step]!, plan.from[step + 1]!);
        const [left, right] = [Math.min(plan.left[step]!, plan.left[step + 1]!), Math.max(plan.right[step]!, plan.right[step + 1]!)];
        const here = road.nearest(rig.x, rig.z);
        along = Math.max(along, Math.abs((nose - here.s) * way - rig.car.handling.nose));
        aside = Math.max(aside, Math.abs((left + right) / 2 - here.d));
      }
      rig.autodrive(1 / 60, input);
    }
    const took = plan.settled * plan.step;
    report(`${kind}, ${way > 0 ? 'from its own side' : 'across the other lane'}: ${took.toFixed(1)} s; ${along.toFixed(1)} m ahead or behind the plan at most, and ${aside.toFixed(1)} m beside it`);
    expect(took).toBeGreaterThan(kind === 'car' ? 3 : 8);
    expect(along).toBeLessThan(kind === 'car' ? 4 : 7);
    expect(aside).toBeLessThan(1.2);
  }, LONG_MS);

  it('stands where it is for as long as there is no room, with the foot on the brake, also on a hill', async () => {
    for (const s of [18440, 17990]) {
      const { road } = section;
      section.stream(road.at(s).x, road.at(s).z);
      const rig = await Rig.create(section);
      for (const [room, waits] of [['wait', 'gap'], ['blocked', 'way']] as const) {
        rig.put(s, 4.4);
        rig.autopilot.others = lookout(room);
        rig.autopilot.begin(1);
        const input = idle();
        for (let k = 0; k < 600; k++) rig.autodrive(1 / 60, input);
        const { s: at, d } = road.nearest(rig.x, rig.z);
        expect(Math.hypot(at - s, d - 4.4)).toBeLessThan(0.25); // until the brakes have closed
        expect(input.brake).toBeGreaterThan(0.05);
        expect(rig.autopilot.waits).toBe(waits);
        expect(rig.autopilot.signal).toBe('left');
      }
    }
  }, LONG_MS);

  it.each([['car', 300, 6], ['car', 3700, 5], ['full', 300, 6.6]] as const)('%s comes to a stop beside its lane when it already rolls there, at %i m', async (kind, s, d) => {
    const { road } = section;
    section.stream(road.at(s).x, road.at(s).z);
    const rig = await Rig.create(section, kind === 'car' ? createSedan : (physics, ctx) => createTruck(physics, ctx, kind));
    rig.put(s, d, 0, 12);
    rig.autopilot.others = lookout('wait');
    rig.autopilot.begin(1);
    const input = idle();
    const { half } = rig.car.handling;
    for (let k = 0; k < 900; k++) {
      rig.autodrive(1 / 60, input);
      const here = road.nearest(rig.x, rig.z);
      const wants = Math.min(d, road.edge(here.s, 1) - half);
      expect(Math.abs(here.d - wants), `at ${here.s.toFixed(0)} m`).toBeLessThan(k < 120 ? 1.2 : 0.6);
    }
    expect(Math.abs(rig.car.speed)).toBeLessThan(0.05);
  }, LONG_MS);
});
