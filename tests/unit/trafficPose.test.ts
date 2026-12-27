/** Vehicles of traffic stand on the road the way they drive, and every kind of them fits its settings. */
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MANNERS, MIX } from '../../src/config/traffic';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import type { Driver } from '../../src/traffic/Driver';
import { lean, PARKED } from '../../src/traffic/move';
import { poseOnRoad } from '../../src/traffic/poseOnRoad';
import { TestSection } from './physicsRig';

const { road } = await TestSection.read();
const [at, turn, wheel] = [new Vector3(), new Quaternion(), new Vector3()];

describe('a vehicle on the road', () => {
  it.each([1, -1] as const)('looks along its lane and rests on the asphalt with all wheels, way %d', (way) => {
    for (const id of ['hatch', 'bus'] as TrafficModelId[]) {
      const { axles, track } = TRAFFIC_MODELS[id];
      for (let s = 200; s < road.length - 200; s += 487) {
        poseOnRoad(road, id, s, way * 1.8, way, at, turn);
        const { tx, tz } = road.at(s);
        expect(wheel.set(0, 0, 1).applyQuaternion(turn).dot(new Vector3(tx, 0, tz)) * way).toBeGreaterThan(0.98);
        for (const z of [axles[0]!, axles.at(-1)!]) for (const side of [1, -1]) {
          wheel.set((side * track[0]) / 2, 0, z).applyQuaternion(turn).add(at);
          const place = road.nearest(wheel.x, wheel.z);
          expect(Math.abs(wheel.y - road.height(place.s, place.d))).toBeLessThan(0.12);
          expect(place.d * way).toBeGreaterThan(0);
        }
      }
    }
  });
});

it('a motorcycle leans to the left on its kickstand while nobody is on it, and a car does not', () => {
  const standing = (model: TrafficModelId) => ({
    rig: { roll: () => {}, steer: 0 }, kind: TRAFFIC_MODELS[model], manner: { leans: 3, dips: 1 }, mass: 300, speed: 0, curve: 0, drift: 0, drifted: 0, accel: 0, spin: 0, steer: 0, roll: 0, rolling: 0, pitch: 0, pitching: 0, occupied: false,
  }) as unknown as Driver;
  const [motorcycle, car] = [standing('motorcycle'), standing('hatch')];
  const pass = (seconds: number) => { for (let k = 0; k < seconds * 60; k++) for (const one of [motorcycle, car]) lean(one, 1 / 60); };
  pass(3);
  expect(PARKED, 'below 0 is to the left').toBeLessThan(0);
  expect([motorcycle.roll, car.roll]).toEqual([expect.closeTo(PARKED, 3), 0]);
  (motorcycle as { occupied: boolean }).occupied = true;
  pass(3);
  expect(motorcycle.roll).toBeCloseTo(0, 3);
});

describe('the settings of traffic', () => {
  it('give every model that drives a manner, and about 1,000 vehicles in the mix', () => {
    for (const { drives } of Object.values(TRAFFIC_MODELS)) if (drives) expect(MANNERS[drives]).toBeDefined();
    expect(Object.values(MIX).reduce((a, b) => a + b)).toBeCloseTo(1000, -1);
    for (const id of Object.keys(MIX)) expect(TRAFFIC_MODELS[id as TrafficModelId].drives).not.toBeNull();
  });
});
