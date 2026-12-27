/** What people do who have been hit by the player: real drivers and real physics together, on the real road. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import type { TrafficModelId } from '../../src/config/trafficModels';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import type { Driver } from '../../src/traffic/Driver';
import { Traffic } from '../../src/traffic/Traffic';
import { drivers } from './freeDrive';
import { idle, LANE, MPH, Rig, SETUP_MS, TestSection } from './physicsRig';
import { Meeting, type Movers } from './steadyTraffic';

let rig: Rig;
let traffic: Traffic;
let meeting: Meeting<Movers>;
beforeAll(async () => {
  const section = (await TestSection.read()).loadAll();
  rig = await Rig.create(section);
  traffic = new Traffic(rig.road, 1, new Ground(section as unknown as MapSection));
  traffic.level = 'none';
  meeting = new Meeting(rig, drivers(rig, traffic, new Conditions('clear', 13)));
}, SETUP_MS);

/** Somebody drives along there, and the player comes up behind him so many mph faster, and touches him. */
function tap(model: TrafficModelId, s: number, faster: number): Driver {
  rig.put(s, LANE);
  meeting.near.jump();
  for (const v of [...traffic.vehicles]) traffic.remove(v);
  meeting.traffic.look!(0);
  traffic.begin(s, 1);
  const v = traffic.place(model, s + 40, 1);
  for (let k = 0; k < 120; k++) traffic.tick(rig.physics.dt);
  traffic.present(1);
  rig.put(v.s - v.long + v.kind.ahead - 2.5, LANE, 0, v.speed + faster * MPH);
  meeting.near.jump();
  meeting.near.look(0, rig.car);
  meeting.blows.length = 0;
  const input = idle();
  meeting.run(3, input, () => { if (meeting.blows.length) input.brake = 0.5; });
  expect(meeting.blows[0]?.what).toBe('traffic');
  return v;
}
/** How far beside the road the middle of a vehicle is, metres: below 0 it is on it. */
const beside = ({ position: { x, z } }: Driver): number => {
  const { s, d } = rig.road.nearest(x, z);
  return Math.abs(d) - rig.road.edge(s, d);
};

describe('somebody whom the player bumps into from behind', () => {
  // in a bend, on a bridge approach, on the straight
  it.each<[TrafficModelId, number, number]>([['sedan2', 3500, 6], ['sedan2', 12600, 10], ['suv', 14700, 8], ['camper', 3500, 9], ['pickup', 12600, 6]])(
    '%s at %i m, %i mph faster: drives on to the next pullout with the hazard lights on, stops there, and leaves later', (model, s, faster) => {
      const v = tap(model, s, faster);
      expect(v.held).toBe('driver'); // within three seconds
      expect(v.signal).toBe('both');
      let [furthest, stood] = [beside(v), 0];
      meeting.follows = true;
      const input = { ...idle(), brake: 0.6 };
      for (let t = 0; t < 200 && (v.task !== 'drive' || !stood); t += 1 / 60) {
        meeting.frame(input);
        furthest = Math.max(furthest, beside(v));
        if (v.task !== 'stand') continue;
        stood += 1 / 60;
        expect(v.left).toBeGreaterThan(3.6); // beside the lane
        if (stood > 1) expect(v.signal).toBe('both');
      }
      expect(furthest).toBeLessThan(0);
      expect(stood).toBeGreaterThan(35);
      expect(v.task).toBe('drive');
      expect(v.signal).not.toBe('both');
    });

  it('at 3 mph more only shrugs', () => {
    const v = tap('suv', 14700, 3);
    expect(v.held).toBe('driver');
    expect(v.signal).toBe('off');
    expect(v.bumped).toBe(0);
  });

  it.each<[TrafficModelId, number]>([['suv', 3500], ['sedan2', 12600], ['pickup', 3500]])('and hard, %s at %i m: he brakes and steers along the bend, and the wreck stays on the road', (model, s) => {
    const v = tap(model, s, 20);
    const input = { ...idle(), brake: 0.6 };
    let furthest = beside(v);
    meeting.run(12, input, () => { furthest = Math.max(furthest, beside(v)); });
    expect(v.held).toBe('physics');
    expect(v.speed).toBe(0);
    expect(v.signal).toBe('both');
    expect(furthest).toBeLessThan(-1);
  });
});

describe('somebody who is parked in a pullout', () => {
  it('stays there when he is bumped, and does not drive off', () => {
    rig.put(3900, 5.4);
    meeting.near.jump();
    for (const v of [...traffic.vehicles]) traffic.remove(v);
    traffic.begin(3900, 1);
    const v = traffic.place('hatch', 3912, 1);
    Object.assign(v, { y: 5.4, tail: 5.4, claims: 5.4, speed: 0, stays: 300, getsOut: true, occupied: false, busy: 100 });
    v.begin('stand');
    v.busy = 100;
    v.rig.settle();
    traffic.present(1);
    rig.put(v.s - v.long + v.kind.ahead - 3.2, 5.4, 0, 3 * MPH);
    meeting.near.jump();
    meeting.blows.length = 0;
    meeting.run(8, idle());
    expect(meeting.blows.length).toBeGreaterThan(0);
    expect(v.held).toBe('driver');
    expect(v.task).toBe('stand');
    expect(v.occupied).toBe(false);
    meeting.run(20, { ...idle(), brake: 1 });
    expect(v.task).toBe('stand');
  });
});
