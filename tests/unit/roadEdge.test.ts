import { describe, expect, it } from 'vitest';
import { bareBeside, growsFrom } from '../../src/map/roadEdge';
import { loadRoad } from './helpers';

describe('the ground beside the asphalt', () => {
  it('is bare at every wide pullout, overgrown along most of the road, and changes gently', async () => {
    const road = await loadRoad();
    let [grown, all, pullouts] = [0, 0, 0];
    for (let s = 60; s < road.length - 60; s += 2) {
      if ([-20, 0, 20].some((q) => road.isBridge(s + q))) continue;
      for (const side of [-1, 1]) {
        const left = side < 0;
        const width = (q: number): number => road.edge(q, side) - road.value(left ? 'paved_l' : 'paved_r', q);
        const bare = bareBeside(road, s, side);
        expect(bare).toBeGreaterThanOrEqual(0);
        expect(bare).toBeLessThanOrEqual(1);
        expect(Math.abs(bareBeside(road, s + 2, side) - bare), `s ${s}`).toBeLessThan(0.13);
        if ([-10, -5, 0, 5, 10].every((q) => width(s + q) > 3)) {
          expect(bare, `pullout at ${s}, side ${side}`).toBeGreaterThan(0.95);
          expect(growsFrom(road, s, side)).toBe(Infinity);
          pullouts++;
        }
        if (bare < 0.5) {
          grown++;
          // no plant may stand on the asphalt, and there is room for a wheel that strays from it
          expect(growsFrom(road, s, side)).toBeGreaterThan(road.value(left ? 'paved_l' : 'paved_r', s) + 0.3);
        }
        all++;
      }
    }
    expect(pullouts).toBeGreaterThan(1000);
    expect(grown / all).toBeGreaterThan(0.45);
    expect(grown / all).toBeLessThan(0.75);
  });
});
