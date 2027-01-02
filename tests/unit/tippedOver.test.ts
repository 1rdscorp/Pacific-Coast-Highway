/** A 4x4 that has tipped over on a trail: it comes to rest where it lies, and its winch turns it back onto its wheels, wherever that is. */
import { Quaternion, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { Trailside } from '../../src/game/Trailside';
import { VEHICLES, type Which } from './ladder';
import { idle, LONG_MS, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

/** Lets it fall onto its side or roof from one metre up. `turned`: to the right, quarters of a turn. `said` gets what the vehicle says. */
async function fallen(vehicle: Which, id: string, s: number, turned: -1 | 1 | 2, said: string[] = []): Promise<Rig> {
  const trail = section.byways.find((b) => b.id === id)!;
  const { x, y, z, heading } = trail.at(s);
  section.stream(x, z);
  const rig = await Rig.create(section, (physics, ctx) => VEHICLES[vehicle](physics, Object.assign(ctx, { say: (text: string) => said.push(text) })));
  rig.putAt(x, y, z, heading);
  const { body } = rig;
  const at = body.translation();
  body.setTranslation({ x: at.x, y: at.y + 1, z: at.z }, true);
  body.setRotation(new Quaternion().copy(body.rotation() as Quaternion).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (turned * Math.PI) / 2)), true);
  return rig;
}

// without an end to it the first of them rocked for minutes, at up to 15 degrees a second
it.each([['open', 'fog-meadow', 100, -1], ['open', 'fog-meadow', 1756, -1], ['suv', 'fog-meadow', 376, -1], ['suv', 'fog-meadow', 1204, 2], ['open', 'condor-ladder', 700, 1]] as const)('%s on %s at %i m, turned by %i quarters', async (vehicle, id, s, turned) => {
  const rig = await fallen(vehicle, id, s, turned);
  const input = { ...idle(), brake: 0.5 };
  rig.run(8, input);
  input.brake = 0; // nobody presses anything any more
  rig.run(7, input);
  expect(rig.car.upset).toBe(true);
  expect(rig.body.isSleeping()).toBe(true);
  const at = new Vector3().copy(rig.body.translation() as Vector3);
  rig.run(5, input);
  expect(at.distanceTo(rig.body.translation() as Vector3)).toBe(0);
  input.throttle = 0.5;
  rig.run(0.2, input);
  expect(rig.body.isSleeping(), 'but it is not frozen').toBe(false);
}, LONG_MS);

it.each([
  ['suv', 'condor-ladder', 345, -1], ['open', 'condor-ladder', 470, -1], ['suv', 'condor-ladder', 620, 2], ['open', 'condor-ladder', 800, 1], ['open', 'condor-ladder', 1095, 2],
  ['suv', 'fog-meadow', 700, -1], ['open', 'fog-meadow', 1500, 2], ['suv', 'steelhead-crossing', 1300, 1],
] as const)('the winch turns it back: %s on %s at %i m, turned by %i quarters', async (vehicle, id, s, turned) => {
  const rig = await fallen(vehicle, id, s, turned);
  const { car } = rig;
  const input = { ...idle(), brake: 0.5, cable: 0 };
  rig.run(5, input);
  expect(car.upset).toBe(true);
  expect(car.winchReaches!()).toBe(true);
  const says = car.command('winch');
  expect(says).toMatch(/back onto its wheels/);
  Object.assign(input, { brake: 0, cable: 1 });
  let seconds = 0;
  for (; seconds < 75 && car.dash.offroad!.winch.hooked; seconds += 0.5) rig.run(0.5, input);
  rig.run(3, { ...idle(), brake: 0.5 });
  report(`${vehicle} on ${id} at ${s}: ${says} Up after ${seconds} s`);
  expect(car.upset).toBe(false);
  expect(car.wheelsDown).toBeGreaterThan(2);
}, LONG_MS);

it('whoever lets go of the key too early is told to go on pulling until the winch lets go by itself, and hears nothing about gears', async () => {
  const said: string[] = [];
  const rig = await fallen('open', 'condor-ladder', 470, -1, said);
  const { car } = rig;
  const trail = section.byways.find((b) => b.id === 'condor-ladder')!;
  const side = new Trailside();
  side.begin(trail, 470);
  const input = { ...idle(), brake: 0.5, cable: 0 };
  const run = (seconds: number, until = () => false): void => {
    for (let t = 0; t < seconds && !until(); t += 0.1) {
      rig.run(0.1, input);
      side.look(0.1, car, rig.origin, { byway: trail, s: trail.nearest(rig.x, rig.z).s, way: 1, onRoad: true }, input.throttle, false);
    }
  };
  run(5);
  car.command('winch');
  car.setUp!('4H');
  Object.assign(input, { brake: 0, cable: 1 });
  run(75, () => !car.upset);
  expect(car.dash.offroad!.winch.hooked, 'nearly up, and it still hangs in the cable').toBe(true);
  Object.assign(input, { cable: 0, throttle: 1 });
  run(10);
  expect(car.dash.offroad!.winch.hooked).toBe(true);
  expect(side.hint).toMatch(/^Hold \{cableIn\} to pull it over/);
  expect(said).toEqual([]);
  Object.assign(input, { cable: 1, throttle: 0 });
  run(75, () => !car.dash.offroad!.winch.hooked);
  run(1);
  expect(said).toEqual(['Back on its wheels. The winch is off.']);
  expect([car.upset, side.hint]).toEqual([false, null]);
}, LONG_MS);
