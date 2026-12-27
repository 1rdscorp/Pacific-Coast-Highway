/** Crashes of the others, which the player only hears: a car that he has struck runs into the next one, or into a guardrail. On the real road, with the real car. */
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { allRails, railDistance } from '../../src/physics/solidGround';
import { idle, LANE, MPH, Rig, SETUP_MS, TestSection } from './physicsRig';
import { Meeting, SteadyTraffic } from './steadyTraffic';

/** A straight and level piece of road. */
const S = 3920;
let rig: Rig;
let meeting: Meeting;

beforeAll(async () => {
  rig = await Rig.create((await TestSection.read()).loadAll());
  meeting = new Meeting(rig, new SteadyTraffic(rig.road));
  meeting.traffic.goesOn = false;
}, SETUP_MS);

describe('blows among the others', () => {
  it('are told when a struck car is pushed into the next one, and the blow of the player is none of them', () => {
    meeting.begin(S, LANE, 0, 40);
    meeting.traffic.add('hatch', S + 12, LANE, 0);
    const next = meeting.traffic.add('van', S + 19, LANE, 0);
    meeting.run(0.05);
    let first = 0;
    const van = new Vector3();
    meeting.run(3, { ...idle(), brake: 1 }, () => {
      if (meeting.others.length) return;
      first = meeting.blows.length;
      van.copy(next.position);
    });
    expect(first, 'the player hits first').toBeGreaterThan(0);
    const [blow] = meeting.others;
    expect(blow!.what).toBe('traffic');
    expect(blow!.at.distanceTo(van)).toBeLessThan(6);
    // the hatchback had about half of the 40 mph of the player, and gives about half of that to the van
    const { mass } = PHYSICS.traffic.vehicles.hatch;
    expect(blow!.energy).toBeGreaterThan((mass * (4 * MPH) ** 2) / 2);
    expect(blow!.energy).toBeLessThan((mass * (30 * MPH) ** 2) / 2);
    expect(meeting.others.length).toBeLessThan(8);
  });

  it('are told of a guardrail, once and not at every touch while a car slides along it', () => {
    const rail = allRails(rig.road, rig.section.features).find((r) => r.s1 - r.s0 > 90)!;
    const s = rail.s0 + 25;
    meeting.begin(s - 40, LANE);
    const v = meeting.traffic.add('suv', s, rail.side * (railDistance(rail, s) - 2), 0);
    meeting.run(0.1);
    const body = meeting.body(v)!;
    body.comeLoose();
    const { tx, tz } = rig.road.at(s);
    const { x, z } = rig.road.offset(s, rail.side);
    const { x: x0, z: z0 } = rig.road.offset(s, 0);
    const aside = 9;
    body.rigid.setLinvel(new Vector3(tx, 0, tz).multiplyScalar(14).add(new Vector3(x - x0, 0, z - z0).normalize().multiplyScalar(aside)), true);
    meeting.run(3);
    const hits = meeting.others.filter(({ what }) => what === 'barrier');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThan(6);
    const { mass } = PHYSICS.traffic.vehicles.suv;
    expect(Math.max(...hits.map(({ energy }) => energy)) / ((mass * aside ** 2) / 2)).toBeGreaterThan(0.4);
    expect(Math.max(...hits.map(({ energy }) => energy)) / ((mass * aside ** 2) / 2)).toBeLessThan(1.8);
    expect(meeting.blows).toHaveLength(0);
  });

  it('there are none while everybody drives, brakes, or stands as a wreck', () => {
    meeting.begin(S - 15, LANE);
    meeting.traffic.add('hatch', S, -LANE, -40);
    meeting.traffic.add('box-truck', S + 30, LANE, 50);
    const wreck = meeting.traffic.add('suv', S + 10, 5, 0);
    meeting.run(0.1);
    meeting.body(wreck)!.comeLoose();
    meeting.run(3);
    expect(meeting.body(wreck)!.state).toBe('resting');
    expect(meeting.others).toEqual([]);
  });
});
