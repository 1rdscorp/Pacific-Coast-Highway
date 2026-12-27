/** Nobody meets a vehicle that cannot be drawn: who comes along while the models are still arriving, and how an empty road fills when the first of them is there. */
import { beforeAll, describe, expect, it } from 'vitest';
import { TRAFFIC } from '../../src/config/traffic';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driven } from '../../src/traffic/Traffic';
import { loadRoad } from './helpers';
import { Watch } from './trafficWatch';

let road: RoadPath;
beforeAll(async () => { road = await loadRoad(); });

/** Traffic on the real road, of which only some can be drawn. */
function only(models: TrafficModelId[], changes = {}): { watch: Watch; there: Set<TrafficModelId>; seen: () => Set<TrafficModelId> } {
  const watch = new Watch(road, 'full', 9000, { seed: 4, changes });
  const there = new Set(models);
  watch.traffic.only((model) => there.has(model));
  watch.traffic.begin(9000, 1);
  return { watch, there, seen: () => new Set(watch.traffic.vehicles.map(({ model }) => model)) };
}

describe('a road for which not all models have arrived', () => {
  it('has nobody on it who cannot be drawn, now or later, and all kinds when all are there', () => {
    const { watch, there, seen } = only(['suv', 'pickup', 'motorcycle', 'semi']);
    expect(watch.traffic.vehicles.length).toBeGreaterThan(20);
    const come = (seconds: number) => {
      const all = seen();
      watch.run(seconds, () => { for (const model of seen()) all.add(model); }, 1e9);
      return all;
    };
    expect([...come(60)].sort(), 'no tractor without its trailer, and no trailer behind a pickup').toEqual(['motorcycle', 'pickup', 'suv']);
    for (const model of Object.keys(TRAFFIC_MODELS) as TrafficModelId[]) there.add(model);
    watch.traffic.begin(9000, 1);
    expect(seen().size).toBeGreaterThan(8);
  });

  it('stays empty as long as there is no model, and waits for nobody who fits on a side road if there are only larger ones', () => {
    const { watch, there, seen } = only([]);
    watch.run(5, undefined, 1e9);
    expect(seen().size).toBe(0);
    for (const model of ['bus', 'rv-a'] as const) there.add(model);
    watch.traffic.begin(9000, 1);
    expect([...seen()].sort()).toEqual(['bus', 'rv-a']);
  });

  it('stays empty in the rain if there are only those who do not drive in the rain', () => {
    const { watch, seen } = only(['convertible'], { wet: 1 });
    watch.run(2, undefined, 1e9);
    expect(seen().size).toBe(0);
  });

  it('fills as soon as the first model is there, and nobody appears where the player would see it', () => {
    const { watch, there } = only([]);
    watch.run(3, undefined, 1e9);
    there.add('suv');
    const { eye } = watch.around;
    const before = new Set<Driven>();
    const first: number[] = [];
    let met = 0;
    for (let k = 0; k < 90 * 60; k++) {
      watch.frame();
      for (const v of watch.traffic.vehicles) {
        const far = Math.hypot(v.position.x - eye.x, v.position.z - eye.z);
        if (!before.has(v)) first.push(far);
        before.add(v);
        if (far < 60 && !met) met = k / 60;
      }
    }
    expect(Math.min(...first)).toBeGreaterThan(TRAFFIC.reach.open - 40);
    expect(before.size).toBeGreaterThan(15);
    expect(met, 'seconds until the first one passes').toBeGreaterThan(5);
    expect(met).toBeLessThan(75);
  });
});
