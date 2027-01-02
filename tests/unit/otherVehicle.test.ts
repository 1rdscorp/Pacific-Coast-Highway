/** Another vehicle in place of the one on the road, on a trail: it stands where that one has stood, on its wheels, and not in the middle of the trail on a ledge. */
import { Quaternion, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import type { Game } from '../../src/game/Game';
import { Garage } from '../../src/game/Garage';
import type { Pose } from '../../src/game/LastGood';
import type { VehicleId } from '../../src/vehicles/catalog';
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import { idle, LONG_MS, report, Rig, TestSection } from './physicsRig';

/** Changes from one vehicle to another on a trail, and tells where the other one is put down. */
async function change(from: VehicleId, to: VehicleId): Promise<unknown[]> {
  const byway = { level: 'difficult' };
  const pose = { s: 870 };
  const game = {
    vehicle: {}, modes: { stop: () => {} }, shadeVehicle: () => {}, goTo: vi.fn(), where: () => ({ s: 5, direction: -1 }),
    whereabouts: { place: () => ({ s: 870, direction: 1, byway, pose }) },
  };
  const garage = new Garage(game as unknown as Game, { get: async () => null } as unknown as ModelLibrary, from);
  Object.assign(garage, { fetch: async () => ({ dispose: () => {} }), fit: () => {} });
  expect(await garage.choose(to)).toBe(to);
  expect(game.goTo).toHaveBeenCalledOnce();
  const [s, direction, , , road, stood] = game.goTo.mock.calls[0]!;
  return [s, direction, road, stood && stood === pose];
}

it('is put down exactly where the other one has stood', async () => {
  for (const [from, to] of [['open4x4', 'suv'], ['suv', 'open4x4'], ['car', 'suv']] as const) {
    const [s, , road, stood] = await change(from, to);
    expect([s, stood]).toEqual([870, true]);
    expect(road).not.toBeNull();
  }
});

it('comes to the highway if it is a truck, and to the middle of the trail after one', async () => {
  expect(await change('suv', 'truck-full')).toEqual([5, -1, null, undefined]);
  expect((await change('truck-full', 'suv'))[3]).toBeUndefined();
});

/** How far a vehicle leans, whichever way, degrees. */
const leans = (turn: Quaternion): number => 57.3 * up.set(0, 1, 0).applyQuaternion(turn).angleTo(new Vector3(0, 1, 0));
const up = new Vector3();

it.each([['the SUV', createOpen4x4, createSuv], ['the open 4x4', createSuv, createOpen4x4]] as const)('%s stands on ledges where the other 4x4 has stood', async (what, first, second) => {
  const section = (await TestSection.read()).loadAll();
  const [before, after] = [await Rig.create(section, first), await Rig.create(section, second)];
  const input = idle();
  input.handbrake = true;
  let most = 0, moved = 0, places = 0;
  for (const [id, all] of [['condor-ladder', [371, 585, 704, 730, 855, 870, 886, 1014, 1038, 1054, 1072, 1092]], ['steelhead-crossing', [649, 1192, 1241]]] as const) {
    const trail = section.byways.find((b) => b.id === id)!;
    for (const s of all) {
      const mid = trail.offset(s, 0);
      before.putAt(mid.x, mid.y, mid.z, trail.at(s).heading).run(2.5, input);
      const { car, x, z } = before;
      before.run(0.5, input);
      if (car.upset || Math.hypot(before.x - x, before.z - z) > 0.01) continue; // it has slid off the ledge itself
      const pose: Pose = { x: before.x, y: before.y, z: before.z, turn: new Quaternion().copy(car.object.quaternion), s, way: 1 };
      after.putAt(pose.x, pose.y, pose.z, 0);
      after.car.place(pose.x, pose.y, pose.z, 0, 0, undefined, pose.turn);
      after.run(2, input);
      most = Math.max(most, leans(after.car.object.quaternion) - leans(pose.turn));
      moved = Math.max(moved, Math.hypot(after.x - pose.x, after.z - pose.z));
      places++;
      expect(after.car.upset, `${id} ${s}`).toBe(false);
    }
  }
  report(`${what} in place of the other at ${places} places: leans by up to ${most.toFixed(0)} degrees more, and moves ${(100 * moved).toFixed(0)} cm`);
  expect(places).toBeGreaterThan(9);
  expect(most).toBeLessThan(8);
  expect(moved).toBeLessThan(0.3);
}, LONG_MS);
