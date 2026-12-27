/** The loaded truck runs into others, into rails and off the road: it never stops for no reason, and every blow is told as hard as it is. */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import { obstacle, type Obstacle } from '../../src/physics/obstacle';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LANE, MPH, Rig, SETUP_MS, TestSection } from './physicsRig';
import { Meeting, SteadyTraffic } from './steadyTraffic';

let rig: Rig;
let meeting: Meeting;
beforeAll(async () => {
  rig = await Rig.create((await TestSection.read()).loadAll(), (physics, ctx) => new Truck(physics, ctx, 'full', { tractor: new THREE.Group(), trailer: new THREE.Group() }));
  meeting = new Meeting(rig, new SteadyTraffic(rig.road));
}, SETUP_MS);

const speeds = (): number[] => rig.car.bodies.map(({ rigid }) => { const { x, y, z } = rigid.linvel(); return Math.hypot(x, y, z) / MPH; });

describe('the nose dips when the truck has hit somebody', () => {
  it.each<[TrafficModelId, number, 'from behind' | 'half head-on']>([
    ['suv-large', 3920, 'from behind'], ['suv', 8000, 'half head-on'], ['van', 8000, 'half head-on'], ['pickup', 8000, 'half head-on'], ['suv', 12000, 'from behind'],
  ])('%s at %i m, %s at 60 mph: the bumper does not catch on the level road', (model, s, how) => {
    meeting.begin(s, LANE, 0, 60);
    if (how === 'from behind') meeting.traffic.add(model, s + 15, LANE, 0);
    else meeting.traffic.add(model, s + 40, LANE - 1.4, -60);
    let last = speeds();
    let worst = 0;
    const input = idle();
    // after the crash itself, while the truck brakes on the road
    const step = rig.physics.step.bind(rig.physics);
    let ticks = 0;
    rig.physics.step = () => {
      step();
      const now = speeds();
      if (meeting.blows.length && ++ticks > 6) worst = Math.max(worst, ...now.map((v, k) => last[k]! - v));
      last = now;
    };
    meeting.run(1.5, input, () => { if (meeting.blows.length) input.brake = 0.4; });
    rig.physics.step = step;
    expect(meeting.blows[0]?.what).toBe('traffic');
    expect(ticks).toBeGreaterThan(60);
    expect(worst).toBeLessThan(6); // mph within one tick
  });
});

describe('somebody who is hit from behind at 35 mph more', () => {
  it.each<[TrafficModelId, number, number, number, number]>([
    ['hatch', 9738.33, 1.627, 47.15, 5.21], ['hatch', 18405.92, 1.891, 45.25, 7.72], ['hatch', 11899.87, 1.756, 49.25, 5.78], ['pickup', 20845.36, 1.567, 49.35, 5.62], ['van', 13417.55, 1.858, 44.17, 4.22],
  ])('%s at %f m: may roll over, but is not thrown high into the air', (model, s, d, mph, gap) => {
    meeting.begin(s, d, 0, mph + 35);
    const { length, ahead } = TRAFFIC_MODELS[model];
    const v = meeting.traffic.add(model, s + rig.car.handling.nose + length - ahead + gap, LANE, mph);
    const input = idle();
    let high = 0;
    meeting.run(9, input, () => {
      if (meeting.blows.length) input.brake = 0.7;
      const { x, y, z } = v.position;
      const on = rig.road.nearest(x, z);
      if (Math.abs(on.d) < 6) high = Math.max(high, y - rig.road.at(on.s).y);
    });
    expect(v.held).toBe('physics');
    expect(high).toBeLessThan(3.5); // of the middle between its wheels: on its roof that is as high as the vehicle by itself
  });
});

describe('the energy of a blow', () => {
  it('is never much less than what its change of speed means, wherever the truck leaves the road', () => {
    const mass = rig.car.bodies.reduce((sum, { rigid }) => sum + rigid.mass(), 0);
    let blows = 0;
    for (const s of [1500, 5000, 8000, 11000, 15500, 19500]) for (const mph of [35, 55]) {
      meeting.begin(s, LANE, 0.35, mph);
      meeting.run(8, idle());
      for (const { impulse, energy, closing, what } of meeting.blows) {
        if (impulse / mass < 1.3) continue; // 3 mph
        blows++;
        expect(energy, `${what} at ${s} m, ${mph} mph: ${(impulse / mass).toFixed(1)} m/s, closing ${closing.toFixed(1)} m/s`).toBeGreaterThan(0.25 * (impulse * impulse) / mass);
      }
    }
    expect(blows).toBeGreaterThan(8);
  });
});

describe('the trailer that the player has left in the lane', () => {
  it('is in the way of the others also when the truck is far away and its body is switched off', () => {
    const s = 3920;
    meeting.begin(s, LANE);
    meeting.run(1, { ...idle(), brake: 1 });
    rig.car.command('trailer');
    meeting.run(4, { ...idle(), brake: 1 });
    const [tractor, trailer] = rig.car.bodies.map(({ rigid }) => rigid) as [RAPIER.RigidBody, RAPIER.RigidBody];
    const there = obstacle(rig.car.bodies[1]!, rig.road, rig.physics, {} as Obstacle)!;
    const far = rig.road.offset(s + 300, LANE);
    tractor.setTranslation({ x: rig.physics.toLocalX(far.x), y: far.y + 1.1, z: rig.physics.toLocalZ(far.z) }, true);
    meeting.run(2, { ...idle(), brake: 1 });
    expect(trailer.isEnabled()).toBe(false);
    const { things } = meeting.traffic;
    expect(things).toHaveLength(2);
    const it = things.find(({ from }) => from < s + 100)!;
    for (const key of ['from', 'to', 'left', 'right'] as const) expect(it[key]).toBeCloseTo(there[key], 1);
    trailer.setLinvel({ x: 9, y: 0, z: 0 }, false); // switched off on the move, it stands all the same
    expect(obstacle(rig.car.bodies[1]!, rig.road, rig.physics, {} as Obstacle)!).toMatchObject({ along: 0, across: 0 });
  });
});
