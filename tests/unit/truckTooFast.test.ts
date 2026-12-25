/** Real bends of the road, taken at a sensible speed and too fast, and what the truck tells its driver about them. */
import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { allRails, railDistance } from '../../src/physics/solidGround';
import { Truck } from '../../src/vehicles/Truck';
import type { LoadName } from '../../src/vehicles/truckSpec';
import { features } from './helpers';
import { idle, LANE, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

/** Bends south of Hurricane Point and before Bixby Creek: from, to. */
const BENDS = { sharp: [15070, 15185], long: [15900, 16015], wide: [12890, 13045] } as const;

let section: TestSection;
const said: string[] = [];
beforeAll(async () => { section = (await TestSection.read()).loadAll(); }, SETUP_MS);
const make = (load: LoadName) => Rig.create(section, (physics, ctx) => {
  const say = (text: string) => { said.push(text); };
  return new Truck(physics, { ...ctx, say }, load, { tractor: new THREE.Group(), trailer: new THREE.Group() });
});

it('the full truck gets round at 30 mph and tips over when it is driven too fast; the empty one stays up longer', async () => {
  const { road } = section;
  const input = idle();
  const lines: string[] = [];
  for (const [load, tries] of [
    ['full', [['sharp', 30, false], ['sharp', 50, true], ['long', 30, false], ['long', 47, true], ['wide', 40, false]]],
    ['empty', [['sharp', 45, false], ['long', 50, false], ['wide', 55, false]]],
  ] as [LoadName, [keyof typeof BENDS, number, boolean][]][]) {
    for (const [bend, mph, over] of tries) {
      const rig = await make(load); // a new one each time, because it warns once a minute only
      const truck = rig.car as Truck;
      const [from, to] = BENDS[bend];
      rig.put(from - 45, LANE, 0, mph * MPH);
      said.length = 0;
      let s: number = from;
      let pull = 0;
      let lifted = 0;
      for (let k = 0; k < 60 * 14 && s < to + 25 && !truck.upset; k++) {
        rig.autopilot.drive(rig.x, rig.z, rig.heading, truck.speed, input);
        input.brake = 0; // somebody steers well, but does not brake
        input.retarder = undefined;
        input.throttle = truck.speed < mph * MPH ? 0.6 : 0;
        rig.frame(1 / 60, input);
        s = road.locate(rig.x, rig.z, 80)?.s ?? to + 25;
        if (k > 60) pull = Math.max(pull, Math.abs(truck.trailer.chassis.cornering) / PHYSICS.world.gravity);
        lifted = Math.max(lifted, truck.trailer.chassis.wheels.filter((w) => w.load === 0).length);
      }
      lines.push(`${load}, ${bend} bend at ${mph} mph: ${truck.upset ? `over at s ${s.toFixed(0)}` : `round, ${pull.toFixed(2)} g`}, ${lifted} trailer wheels lifted`);
      expect(truck.upset, `${load}, ${bend} bend at ${mph} mph`).toBe(over);
      if (mph <= 30) expect(said).toEqual([]);
      if (!over) continue;
      expect(lifted, 'the inner wheels come up first').toBeGreaterThanOrEqual(2);
      expect(said).toEqual([expect.stringMatching(/^Too fast for this bend\. A full trailer/)]);
      rig.run(1, idle());
      expect(truck.hint).toBe('Too fast for that bend.');
    }
  }
  report(lines.join('\n'));
}, LONG_MS);

it('blames no bend when the truck runs into a guardrail beside a straight', async () => {
  const rig = await make('full');
  const truck = rig.car as Truck;
  const rails = allRails(section.road, section.features).filter((r) => r.s1 - r.s0 > 70 && [25, 45, 65].every((s) => Math.abs(section.road.at(r.s0 + s).curvature) < 1 / 300));
  for (const rail of rails.slice(0, 4)) {
    const s = rail.s0 + 25;
    const angle = 0.35;
    rig.put(s, rail.side * (railDistance(rail, s) - 3), angle * rail.side, 40 * MPH);
    said.length = 0;
    let hardest = 0;
    for (let k = 0; k < 8 * 60; k++) {
      rig.frame(1 / 60, idle());
      hardest = Math.max(hardest, Math.abs(truck.trailer.chassis.cornering) / PHYSICS.world.gravity);
    }
    expect(hardest, 'it has hit the rail').toBeGreaterThan(0.3);
    expect(said, `rail at s ${rail.s0.toFixed(0)}`).toEqual([]);
  }
}, LONG_MS);

it('blames no bend when nobody steers and the truck runs down the slope beside the road', async () => {
  const rig = await make('full');
  const truck = rig.car as Truck;
  let over = 0;
  for (const { id, start } of features().landmarks) {
    rig.put(start, LANE);
    said.length = 0;
    for (let k = 0; k < 40 && !truck.upset; k++) rig.run(1, { ...idle(), throttle: 1 });
    rig.run(1, idle());
    if (truck.upset) over++;
    expect(said, id).toEqual([]);
    expect(truck.hint, id).toBeNull();
  }
  expect(over, 'times it has tipped over there').toBeGreaterThan(2);
}, LONG_MS);
