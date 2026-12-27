/** The player runs into traffic, and traffic into the player: on the real road, with the real car. */
import { Vector3 } from 'three';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { TrafficModelId } from '../../src/config/trafficModels';
import { obstacle, type Obstacle } from '../../src/physics/obstacle';
import { allRails, railDistance } from '../../src/physics/solidGround';
import type { TrafficBody } from '../../src/physics/TrafficBody';
import { idle, LANE, MPH, Rig, SETUP_MS, TestSection } from './physicsRig';
import { Meeting, SteadyTraffic } from './steadyTraffic';

/** A straight and level piece of road. */
const S = 3920;
let rig: Rig;
let meeting: Meeting;
beforeEach(() => { meeting.traffic.goesOn = true; });

beforeAll(async () => {
  rig = await Rig.create((await TestSection.read()).loadAll());
  meeting = new Meeting(rig, new SteadyTraffic(rig.road));
}, SETUP_MS);

/** Somebody who drives there, against the route if `mph` is below 0, and his body as soon as he is solid. */
function drive(model: TrafficModelId, s: number, d: number, mph: number): { v: ReturnType<Meeting['traffic']['add']>; body: () => TrafficBody } {
  const v = meeting.traffic.add(model, s, d, mph);
  return { v, body: () => meeting.body(v)! };
}
const massOf = (id: TrafficModelId): number => PHYSICS.traffic.vehicles[id].mass;
/** Along the road there. */
const ahead = (s: number): Vector3 => { const { tx, tz } = rig.road.at(s); return new Vector3(tx, 0, tz); };
/** How high the origin of its model is above the ground there, metres. */
const above = ({ position: { x, y, z } }: { position: { x: number; y: number; z: number } }): number => y - rig.ctx.ground.height(x, z, y);

describe('solid traffic', () => {
  it('drives on its path without a touch, however long', () => {
    meeting.begin(S - 15, LANE);
    const all = [drive('hatch', S, -LANE, -40), drive('box-truck', S + 30, LANE, 50), drive('motorcycle', S + 50, LANE, 50)];
    meeting.run(1);
    for (const { body } of all) expect(body().state).toBe('guided');
    meeting.run(3);
    for (const { v } of all) {
      expect(v.held).toBe('driver');
      expect(above(v)).toBeLessThan(0.05);
    }
    expect(meeting.blows).toHaveLength(0);
    expect(meeting.scraped.force).toBe(0);
  });

  it.each([['hatch', 30], ['rv-c', 40], ['box-truck', 30]] as const)('shares the momentum of a rear-end crash with a %s by weight, bounces a little, and comes to rest', (model, mph) => {
    meeting.begin(S, LANE, 0, mph);
    const { v, body } = drive(model, S + 12, LANE, 0);
    meeting.run(1);
    const [c] = meeting.blows;
    expect(c!.what).toBe('traffic');
    expect(c!.other).toBe(body());
    expect(c!.closing / MPH).toBeGreaterThan(mph - 1.5);
    const [mine, theirs] = [rig.body.mass(), massOf(model)];
    const wanted = (e: number) => ((1 + e) * c!.closing * theirs) / (mine + theirs);
    expect(c!.deltaV).toBeGreaterThan(wanted(0.02) * 0.97);
    expect(c!.deltaV).toBeLessThan(wanted(0.25) * 1.03);
    expect((c!.otherDeltaV * theirs) / c!.impulse).toBeCloseTo(1, 1);
    expect(v.held).toBe('physics');
    expect(body().state).toBe('loose');
    meeting.run(7, { ...idle(), brake: 0.8 });
    expect(body().state).toBe('resting');
    expect(Math.abs(above(v))).toBeLessThan(0.15);
  });

  it('is told how fast the two came together where they touched, and not how fast the middle of the player moved', () => {
    meeting.begin(S, LANE);
    drive('suv', S, LANE + 2.2, 0);
    rig.body.setAngvel({ x: 0, y: 2.5, z: 0 }, true); // it spins on the spot, and its corner swings into the one beside it
    meeting.run(1);
    const [first] = meeting.blows;
    expect(first!.what).toBe('traffic');
    expect(first!.closing).toBeGreaterThan(3);
    expect(first!.closing).toBeLessThan(6.5);
    expect(first!.energy).toBeGreaterThan(0.25 * first!.impulse * first!.closing);
  });

  it('stays out of the player and near the ground at 100 mph head-on', () => {
    meeting.begin(S, LANE, 0, 50);
    const { v, body } = drive('sedan2', S + 40, LANE, -50);
    let [deep, high] = [0, 0];
    meeting.run(3, idle(), () => {
      deep = Math.max(deep, -(rig.body.collider(0).contactCollider(body().rigid.collider(0), 0)?.distance ?? 0));
      high = Math.max(high, above(v));
    });
    expect(meeting.blows[0]!.closing / MPH).toBeGreaterThan(98);
    expect(deep).toBeLessThan(0.1);
    expect(high).toBeLessThan(0.7);
  });

  it('pushes a parked car that has fallen asleep as hard as one that is awake', () => {
    const { dt } = rig.physics;
    // it depends on where in a tick the two meet, and on how long it has slept: only after some seconds is a sleeping body like a wall
    for (let part = 0; part < 1; part += 0.35) {
      meeting.begin(S, LANE);
      meeting.run(2);
      expect(rig.body.isSleeping()).toBe(true);
      drive('hatch', S - 9 + part * 2 * MPH * dt, LANE, 2);
      let most = 0;
      meeting.run(5.7, idle(), () => { most = Math.max(most, rig.car.speed); });
      expect(most / MPH, `${part} of a tick later`).toBeGreaterThan(0.9);
    }
  });

  it('hears nothing while the player drives alone', () => {
    meeting.begin(S - 60, LANE);
    const input = { ...idle(), throttle: 0.7 };
    let k = 0;
    meeting.run(4, input, () => { input.steer = Math.sin(++k / 20) * 0.1; });
    expect(rig.car.speed).toBeGreaterThan(8);
    expect(meeting.scraped.force).toBe(0);
    expect(meeting.blows).toHaveLength(0);
  });

  it('hears a car fall on its roof, and nothing more when it lies there with the wheels turning', () => {
    const { x, z, y } = rig.road.offset(S, LANE);
    meeting.begin(S, LANE);
    rig.body.setTranslation({ x: rig.physics.toLocalX(x), y: y + 2.5, z: rig.physics.toLocalZ(z) }, true);
    rig.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
    const input = { ...idle(), throttle: 0.5 };
    meeting.run(4, input);
    expect(rig.car.upset).toBe(true);
    expect(meeting.blows.length).toBeGreaterThan(0);
    expect(meeting.blows[0]!.what).toBe('ground');
    expect(meeting.blows[0]!.deltaV).toBeGreaterThan(2);
    meeting.blows.length = 0;
    meeting.run(8, input);
    expect(meeting.blows).toHaveLength(0);
  });

  it('is not disturbed by a jump of the origin', () => {
    meeting.begin(S - 60, LANE);
    const [a, b] = [drive('hatch', S, -LANE, -40), drive('suv', S + 10, 5, 0)];
    meeting.traffic.goesOn = false;
    meeting.run(0.1);
    b.body().comeLoose();
    meeting.run(2);
    expect(b.body().state).toBe('resting');
    const { x, y } = b.body().at.clone();
    const { focus } = rig.origin;
    rig.origin.focus = () => false; // it stays where it is put here
    for (const way of [1024, -1024]) {
      rig.origin.x += way;
      meeting.run(0.2);
      expect(a.v.held).toBe('driver');
      expect(b.body().state).toBe('resting');
    }
    rig.origin.focus = focus;
    expect(Math.hypot(b.body().at.y - y, b.body().at.x - x)).toBeLessThan(0.002);
  });

  it('hears how hard one hits a guardrail, and how fast one slides along it', () => {
    const rail = allRails(rig.road, rig.section.features).find((r) => r.s1 - r.s0 > 90)!;
    const s = rail.s0 + 25;
    const angle = (15 * Math.PI) / 180;
    const d = railDistance(rail, s) - rig.car.bodies[0]!.width / 2 - 1.2;
    meeting.begin(s, rail.side * d, angle * rail.side, 45);
    meeting.run(1.5);
    const [first] = meeting.blows;
    expect(first!.what).toBe('barrier');
    expect(first!.other).toBeNull();
    expect(first!.closing / MPH).toBeGreaterThan(45 * Math.sin(angle) * 0.8);
    expect(first!.closing / MPH).toBeLessThan(45 * Math.sin(angle) * 1.35);
    expect(first!.push.dot(ahead(s))).toBeLessThan(0.3); // to the side, not back
    expect(meeting.scraped.speed / MPH).toBeGreaterThan(30);
    expect(meeting.scraped.speed / MPH).toBeLessThan(46);
  });

  it('knows where the player stands on the road', () => {
    rig.put(S, LANE, 0.5, 0);
    const o = obstacle(rig.car.bodies[0]!, rig.road, rig.physics, {} as Obstacle)!;
    const { width, length } = rig.car.bodies[0]!;
    expect(o.right - o.left).toBeCloseTo(width * Math.cos(0.5) + length * Math.sin(0.5), 1);
    expect(o.to - o.from).toBeCloseTo(length * Math.cos(0.5) + width * Math.sin(0.5), 1);
    expect((o.left + o.right) / 2).toBeCloseTo(LANE, 0);
  });
});
