/** What becomes of traffic that has been hit: who goes on, who stays as a wreck and for how long, and what the other drivers are told. */
import { Vector3 } from 'three';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { MIX } from '../../src/config/traffic';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import { DRY } from '../../src/conditions/Wetness';
import { SolidTraffic } from '../../src/physics/SolidTraffic';
import type { Driven } from '../../src/traffic/Traffic';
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

/** Where a point of a model is, MAP coordinates. */
const on = ({ position, quaternion }: Driven, y: number, z: number): Vector3 => new Vector3(0, y, z).applyQuaternion(quaternion).add(position);

describe('a light touch', () => {
  it('on the way takes nobody far off the path, and the driver goes on without a jump', () => {
    meeting.begin(S, LANE - 1.86, 0, 42);
    const v = meeting.traffic.add('sedan2', S + 1, LANE + 0.05, 42);
    const input = { ...idle(), steer: 0 };
    const before = v.position.clone();
    let [lost, aside, jump] = [0, 0, 0];
    meeting.run(5, input, () => {
      input.steer = meeting.blows.length ? -0.02 : 0.02; // the player drifts over to it, and away again
      const { x, z } = v.position;
      jump = Math.max(jump, Math.hypot(x - before.x, z - before.z) - 42 * MPH / 60);
      before.copy(v.position);
      if (v.held === 'physics') lost++;
      aside = Math.max(aside, Math.abs(rig.road.nearest(x, z).d - LANE));
    });
    expect(meeting.blows.length).toBeGreaterThan(0);
    expect(meeting.blows[0]!.closing).toBeLessThan(1.2);
    expect(lost).toBeGreaterThan(5);
    expect(lost).toBeLessThan(120);
    expect(v.held).toBe('driver');
    expect(v.signal).toBe('off');
    expect(aside).toBeLessThan(1.2);
    expect(jump).toBeLessThan(0.08);
  });

  it('in a queue is felt for a moment, and then all go on', () => {
    meeting.begin(S, LANE, 0, 3);
    const v = meeting.traffic.add('suv', S + 6.5, LANE, 0);
    meeting.run(2, { ...idle(), brake: 0 });
    expect(meeting.blows).toHaveLength(1);
    expect(v.held).toBe('physics');
    meeting.run(PHYSICS.traffic.goesOn.standing + 2, { ...idle(), brake: 1 });
    expect(v.held).toBe('driver');
    expect(v.flash).toBe(false);
  });

  it('is too much for a driver who cannot go on from there', () => {
    meeting.begin(S, LANE, 0, 3);
    meeting.traffic.goesOn = false;
    const v = meeting.traffic.add('suv', S + 6.5, LANE, 0);
    meeting.run(8, idle());
    expect(v.held).toBe('physics');
    expect(v.signal).toBe('both');
  });
});

describe('a wreck', () => {
  const crash = (): Driven => {
    meeting.begin(S, LANE, 0, 35);
    const v = meeting.traffic.add('van', S + 12, LANE, 0);
    meeting.run(9, { ...idle(), brake: 0.8 });
    expect(v.held).toBe('physics');
    return v;
  };

  it('brakes, stands with its hazard lights flashing and its engine off, and is in the way of the others', () => {
    meeting.begin(S, LANE, 0, 35);
    const v = meeting.traffic.add('van', S + 12, LANE, 0);
    let [braked, flashes, was] = [false, 0, false];
    meeting.run(9, { ...idle(), brake: 0.8 }, () => { braked ||= v.brake; if (v.flash && !was) flashes++; was = v.flash; });
    expect(braked).toBe(true);
    expect(v.brake).toBe(false);
    expect(v.signal).toBe('both');
    expect(flashes).toBeGreaterThan(8);
    expect(flashes).toBeLessThan(12);
    expect(v.rpm).toBe(0);
    expect(v.speed).toBe(0);
    const { things } = meeting.traffic;
    expect(things).toHaveLength(2); // the player is the other one
    const { s, d } = rig.road.nearest(v.position.x, v.position.z);
    expect(things[1]!.from).toBeGreaterThan(s - 3.2);
    expect(things[1]!.to).toBeLessThan(s + 3.2);
    expect(things[1]!.left).toBeLessThan(d - 0.8);
    expect(things[1]!.right).toBeGreaterThan(d + 0.8);
  });

  it('stays as long as somebody could see it go, and is solid whenever the player is near', () => {
    const v = crash();
    meeting.follows = false;
    const see = (metres: number) => Object.assign(meeting.traffic.eye, rig.road.offset(S + metres, LANE));
    see(-300);
    rig.put(S - 300, LANE);
    meeting.run(1);
    expect(meeting.traffic.vehicles).toContain(v);
    expect(meeting.body(v)!.state).toBe('off');
    expect(meeting.traffic.things.length).toBe(2); // others still have to drive around it
    rig.put(S - 10, LANE, 0, 25 * MPH);
    meeting.run(4);
    expect(meeting.body(v)!.state).not.toBe('off');
    expect(meeting.blows.length).toBeGreaterThan(1);
    see(-500);
    rig.put(S - 500, LANE);
    meeting.run(1);
    expect(meeting.traffic.vehicles).toContain(v);
    see(-1000);
    meeting.run(1);
    expect(meeting.traffic.vehicles).not.toContain(v);
    expect(meeting.body(v)).toBeNull();
  });

  it('of a motorcycle lies there, and stays down when it is pushed again', () => {
    meeting.begin(S, LANE, 0, 45);
    const v = meeting.traffic.add('motorcycle', S + 12, LANE, 25);
    const input = idle();
    meeting.run(9, input, () => { if (meeting.blows.length) input.brake = 0.7; });
    const leans = () => new Vector3(0, 1, 0).applyQuaternion(v.quaternion).y;
    expect(v.held).toBe('physics');
    expect(v.occupied, 'with nobody in the saddle').toBe(false);
    expect(leans()).toBeLessThan(0.8);
    expect(Math.abs(v.speed)).toBeLessThan(0.05);
    meeting.body(v)!.comeLoose();
    meeting.run(0.3);
    expect(v.velocity.length()).toBeLessThan(0.6);
  });

  it.each([
    [S, 45, 0.3, 25], [S, 60, 0, 20], [S, 30, 0, 0.1], [S, 45, -0.3, -30], [S, 70, -0.6, 25], [6801, 38, -0.37, -27], [8529, 41, 0.52, -27], [20287, 27, -0.22, -35],
  ])('of a motorcycle lies on its side with both tires on the road, hit at %i m, %i mph, %f m beside its middle', (s, mph, aside, theirs) => {
    meeting.begin(s, LANE + aside, 0, mph);
    const v = meeting.traffic.add('motorcycle', s + (theirs < 0 ? 35 : 12), LANE, theirs);
    const input = idle();
    let climbs = 0;
    meeting.run(12, input, () => {
      if (meeting.blows.length) input.brake = 0.7;
      climbs = Math.max(climbs, rig.y - rig.ctx.ground.height(rig.x, rig.z, rig.y) - PHYSICS.sedan.centerOfMassHeight);
    });
    const lean = (Math.acos(new Vector3(0, 1, 0).applyQuaternion(v.quaternion).y) * 180) / Math.PI;
    expect(lean).toBeGreaterThan(60); // the road may slope by a few degrees; it lies at 66
    expect(lean).toBeLessThan(85);
    const { axles, wheel: { radius, width } } = TRAFFIC_MODELS.motorcycle;
    for (const z of axles) {
      let lowest = Infinity;
      for (let k = 0; k < 24; k++) for (const x of [-width / 2, width / 2]) {
        const at = new Vector3(x, radius - radius * Math.cos((k * Math.PI) / 12), z + radius * Math.sin((k * Math.PI) / 12)).applyQuaternion(v.quaternion).add(v.position);
        lowest = Math.min(lowest, at.y - rig.ctx.ground.height(at.x, at.z, at.y + 0.5));
      }
      expect(Math.abs(lowest)).toBeLessThan(0.06);
    }
    expect(climbs).toBeLessThan(0.3); // the car pushes it along and does not drive over it
  });

  it('is run into by whoever does not look, and both are wrecks then', () => {
    const v = crash();
    const { s } = rig.road.nearest(v.position.x, v.position.z);
    rig.put(s - 40, -LANE - 1.2);
    const next = meeting.traffic.add('hatch', s - 45, rig.road.nearest(v.position.x, v.position.z).d, 40);
    meeting.run(9);
    expect(next.held).toBe('physics');
    expect(next.signal).toBe('both');
    const gap = next.position.distanceTo(v.position);
    expect(gap).toBeGreaterThan(1.7); // beside each other, or one behind the other
    expect(gap).toBeLessThan(60);
  });
});

describe('when the player is put down again', () => {
  it('nothing moves on by itself until he stands there, and what was still on the move settles down', () => {
    meeting.begin(S, LANE, 0, 35);
    const v = meeting.traffic.add('van', S + 12, LANE, 0);
    const passes = meeting.traffic.add('hatch', S + 40, -LANE, -30);
    meeting.run(0.8);
    expect(v.held).toBe('physics');
    const at = v.position.clone();
    meeting.near.jump();
    for (let k = 0; k < 120; k++) rig.physics.step(); // the land is on its way
    rig.put(S - 60, LANE);
    meeting.near.present(1, 0);
    expect(v.position.distanceTo(at)).toBeLessThan(0.3);
    meeting.run(4);
    expect(meeting.blows.filter((b) => b.what === 'traffic')).toHaveLength(1);
    expect(passes.held).toBe('driver');
    expect(v.signal).toBe('both');
    expect(Math.abs(v.position.y - rig.ctx.ground.height(v.position.x, v.position.z, v.position.y))).toBeLessThan(0.1);
  });

  it('whoever stands there goes, with his trailer', () => {
    meeting.begin(S, LANE);
    const v = meeting.traffic.add('pickup', S + 12, LANE, 0);
    meeting.traffic.add('trailer-travel', S + 4.5, LANE, 0, v);
    const far = meeting.traffic.add('hatch', S + 90, LANE, 0);
    const { x, z } = rig.road.at(S);
    meeting.near.makeRoom(x, z, 45);
    expect(meeting.traffic.vehicles).toEqual([far]);
  });
});

describe('the bodies that are made while the game loads', () => {
  it('are a few of each kind, however large the numbers of the mix are', () => {
    const count = (): number => {
      const solid = new SolidTraffic(rig.physics, rig.ctx.ground, DRY);
      solid.prepare();
      return [...(solid as unknown as { waiting: Map<string, unknown[]> }).waiting.values()].reduce((sum, { length }) => sum + length, 0);
    };
    const usual = { ...MIX };
    const ready = count();
    expect(ready).toBeGreaterThan(Object.keys(MIX).length);
    expect(ready).toBeLessThan(40);
    for (const id of Object.keys(MIX) as TrafficModelId[]) MIX[id]! *= 1000;
    expect(count()).toBe(ready);
    Object.assign(MIX, usual);
  });
});

describe('somebody who pulls a trailer', () => {
  it.each([
    ['semi', 30, 'head-on'], ['semi', 60, 'head-on'], ['pickup', 30, 'head-on'], ['pickup', 60, 'head-on'],
    ['semi', 45, 'in the side of the trailer'], ['pickup', 45, 'in the side of the trailer'],
  ] as const)('%s, hit by the player at %d mph %s, keeps hold of it, and both come to rest together', (model, mph, where) => {
    const { tows, hitch } = TRAFFIC_MODELS[model];
    const behind = TRAFFIC_MODELS[tows!];
    const back = behind.hitch!.z - hitch!.z; // from the middle of the one to that of the other
    const across = where !== 'head-on';
    const angle = across ? -0.35 : 0;
    meeting.begin(S, across ? LANE : -LANE + 0.5, angle, mph);
    // the player crosses over into the other lane, and meets the trailer there
    const s = across ? S + 21 + behind.length / 2 - behind.ahead - back : S + 30;
    const v = meeting.traffic.add(model, s, -LANE, -mph);
    const trailer = meeting.traffic.add(tows!, s + back, -LANE, -mph, v);
    let [apart, sinks, flies] = [0, 0, 0];
    meeting.run(12, { ...idle(), brake: 0 }, () => {
      if (v.held === 'driver') return;
      apart = Math.max(apart, on(v, hitch!.y, hitch!.z).distanceTo(on(trailer, behind.hitch!.y, behind.hitch!.z)));
      for (const p of [v, trailer]) {
        const height = p.position.y - rig.ctx.ground.height(p.position.x, p.position.z, p.position.y);
        sinks = Math.min(sinks, height);
        flies = Math.max(flies, height);
      }
    });
    expect(meeting.blows[0]!.what).toBe('traffic');
    expect(v.held).toBe('physics');
    expect(trailer.held).toBe('physics');
    expect(trailer.signal).toBe('both');
    expect(apart).toBeLessThan(0.35);
    expect(sinks).toBeGreaterThan(-0.4);
    expect(flies).toBeLessThan(2.6);
    expect(meeting.body(v)!.state).toBe(meeting.body(v, true)!.state);
    expect(Number.isFinite(v.position.x + trailer.position.y + v.quaternion.w)).toBe(true);
  });
});
