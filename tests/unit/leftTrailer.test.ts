/** The trailer that the truck has left somewhere is no longer part of the vehicle: neither the legs on which it stands nor the ground under its wheels are felt or heard in the tractor. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LANE, Rig, SETUP_MS, TestSection } from './physicsRig';
import { Meeting, SteadyTraffic } from './steadyTraffic';

const S = 4980;
const brakes = { ...idle(), brake: 1 };
let truck: Truck;
let meeting: Meeting;
beforeAll(async () => {
  const rig = await Rig.create((await TestSection.read()).loadAll(), (physics, ctx) => new Truck(physics, ctx, 'full', { tractor: new THREE.Group(), trailer: new THREE.Group() }));
  truck = rig.car as Truck;
  meeting = new Meeting(rig, new SteadyTraffic(rig.road));
}, SETUP_MS);

/** Stops, and lets go of the trailer. */
function leave(): void {
  meeting.begin(S, LANE);
  meeting.run(1, brakes);
  truck.command('trailer');
  meeting.run(PHYSICS.trailer.legs.seconds + 1, brakes);
  expect(truck.dash.truck.trailer).toBe('off');
}

describe('a trailer that has been left', () => {
  it('stands on its legs without a single blow, while the tractor stands under it, pulls away and comes back', () => {
    leave();
    meeting.run(10, brakes);
    expect(meeting.blows).toEqual([]);
    expect(meeting.near.crashes.scraping.force).toBe(0);
    meeting.run(4, { ...idle(), throttle: 0.6, steer: 0.2 });
    meeting.run(4, brakes);
    meeting.run(0.5);
    meeting.scraped = { force: 0, speed: 0 };
    meeting.run(9, brakes); // S held: back until the tractor is beside its nose, which wakes it
    expect(truck.dash.truck.trailer).toBe('off');
    expect(meeting.blows).toEqual([]);
    expect(meeting.scraped.force).toBe(0);
  });

  it('is not among the bodies and tyres that roll, until its legs are up again', () => {
    leave();
    expect([truck.joined.length, truck.rolling.length]).toEqual([1, 6]);
    expect([truck.bodies.length, truck.tyres.length]).toEqual([2, 10]); // it is still there for whoever has to drive around it
    meeting.run(0.5);
    meeting.run(1, brakes); // S pressed at once locks the jaws again
    meeting.run(PHYSICS.trailer.legs.seconds + 1);
    expect(truck.dash.truck.trailer).toBe('on');
    expect([truck.joined.length, truck.rolling.length]).toEqual([2, 10]);
  });

  it('is hit by somebody else without the player having had a crash', () => {
    leave();
    meeting.run(3, { ...idle(), throttle: 1 });
    meeting.run(4, brakes);
    meeting.blows.length = meeting.others.length = 0;
    meeting.traffic.add('suv', S - 45, LANE, 40);
    meeting.run(2.5, brakes);
    expect(meeting.others.length).toBeGreaterThan(0);
    expect(meeting.others[0]!.energy).toBeGreaterThan(50000);
    expect(meeting.blows).toEqual([]);
  });
});
