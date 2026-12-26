/** Auto-drive at full speed on a long straight of the real road when the weather changes from one moment to the next, or when it takes the wheel. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { PHYSICS } from '../../src/config/physics';
import { createSedan, type Sedan } from '../../src/vehicles/Sedan';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LANE, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

/** Near the end of the map the road runs nearly straight for more than a mile. */
const START = 21000;
const G = PHYSICS.world.gravity;
/** High beams reach far enough for this speed, mph, and low beams do not. */
const BY_HIGH_BEAMS = 50;
/** Whoever sits in a vehicle that slows down no harder than this does not mind, g. */
const CALM = 0.22;
const CHANGES: [what: string, change: (c: Conditions, rig: Rig) => void][] = [
  ['a cloudburst', (c) => c.setWeather('rain', true)],
  ['rain that comes as it does in the game', (c) => c.setWeather('rain')],
  ['night, all at once', (c) => c.setTime(23)],
  ['night with somebody ahead', (c, rig) => { c.setTime(23); rig.alone = false; }],
  ['night and fog, all at once', (c) => { c.setTime(23); c.setWeather('fog', true); }],
  ['night and rain, all at once', (c) => { c.setTime(23); c.setWeather('rain', true); }],
  ['a wall of thick fog', (c) => { c.now.fog = 0.06; }],
];

let section: TestSection;
beforeAll(async () => {
  section = await TestSection.read();
  const p = section.road.at(START);
  section.stream(p.x, p.z);
}, SETUP_MS);

const vehicle = (what: string, conditions: Conditions): Promise<Rig> => Rig.create(section, what === 'car' ? createSedan
  : (physics, ctx) => new Truck(physics, ctx, 'empty', { tractor: new THREE.Group(), trailer: new THREE.Group() }), conditions);

describe.each(['car', 'empty truck'])('the %s', (what) => {
  it.each(CHANGES)('slows down calmly for %s', async (name, change) => {
    const conditions = new Conditions('clear', 13);
    const rig = await vehicle(what, conditions);
    rig.put(START, LANE, 0, 52 * MPH);
    const { chassis } = rig.car as Sedan | Truck;
    const input = idle();
    const r = { before: 0, after: 0, hardest: 0, lateral: 0 };
    let braking = 0;
    for (let k = 0; k < 50 * 60; k++) {
      if (k === 10 * 60) {
        r.before = rig.car.speed / MPH;
        change(conditions, rig);
      }
      rig.autodrive(1 / 60, input);
      if (k % 20 === 0) section.stream(rig.x, rig.z);
      if (k < 10 * 60) continue;
      braking += (-chassis.accelerating / G - braking) * 0.1; // without the jitter of the road
      r.hardest = Math.max(r.hardest, braking);
      r.lateral = Math.max(r.lateral, Math.abs(section.road.locate(rig.x, rig.z, 50)!.d - LANE));
    }
    r.after = rig.car.speed / MPH;
    report(`${what}, ${name}: from ${r.before.toFixed(0)} to ${r.after.toFixed(0)} mph, braking at most ${r.hardest.toFixed(2)} g, ${r.lateral.toFixed(2)} m from the middle of the lane`);
    expect(r.before).toBeGreaterThan(50);
    if (name === 'night, all at once') {
      expect(rig.car.outside.headlights).toBe('high');
      expect(r.after).toBeGreaterThan(BY_HIGH_BEAMS - 4);
    } else {
      expect(rig.car.outside.headlights).not.toBe('high');
      expect(r.after).toBeLessThan(BY_HIGH_BEAMS);
    }
    expect(r.after).toBeGreaterThan(20);
    expect(r.hardest).toBeLessThan(CALM);
    expect(r.lateral).toBeLessThan(what === 'car' ? 0.35 : 0.8);
  }, SETUP_MS);

  it.each([['a rainy night', 23, BY_HIGH_BEAMS - 10], ['a rainy day', 13, BY_HIGH_BEAMS]])('goes slower on %s, and gets there calmly whenever auto-drive takes the wheel, whoever has driven before', async (name, hour, most) => {
    const conditions = new Conditions('rain', hour);
    const rig = await vehicle(what, conditions);
    const { chassis } = rig.car as Sedan | Truck;
    const input = idle();
    /** The hardest braking, g, and the highest speed, mph, in so many seconds. */
    const go = (seconds: number) => {
      let [braking, hardest, fastest] = [0, 0, 0];
      for (let k = 0; k < seconds * 60; k++) {
        rig.autodrive(1 / 60, input);
        if (k % 20 === 0) section.stream(rig.x, rig.z);
        braking += (-chassis.accelerating / G - braking) * 0.1;
        hardest = Math.max(hardest, braking);
        fastest = Math.max(fastest, rig.car.speed / MPH);
      }
      return { hardest, fastest, after: rig.car.speed / MPH };
    };
    for (const time of ['first', 'second']) { // the second time from somebody who has driven faster than it did
      rig.put(START, LANE, 0, 52 * MPH);
      rig.autopilot.begin(1);
      const { hardest, after } = go(20);
      report(`${what}, auto-drive takes over on ${name} for the ${time} time: from 52 to ${after.toFixed(0)} mph in 20 s, braking at most ${hardest.toFixed(2)} g`);
      expect(after).toBeLessThan(most);
      expect(hardest).toBeLessThan(CALM);
    }
    const before = rig.car.speed / MPH;
    rig.autopilot.begin(1); // switched off and on again, it knows that the road is wet
    const { fastest } = go(10);
    report(`${what}, switched off and on again on ${name}: ${before.toFixed(1)} mph, then at most ${fastest.toFixed(1)}`);
    expect(fastest).toBeLessThan(before + 1);
  }, SETUP_MS);
});
