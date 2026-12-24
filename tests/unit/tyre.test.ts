import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { Surface } from '../../src/map/types';
import { Tyre } from '../../src/vehicles/parts/Tyre';

const { tires } = PHYSICS.sedan;
const tyre = new Tyre(tires);
const out = { force: 0, slope: 0 };
/** Side force for each newton of load, at a slip angle in degrees. */
const across = (degrees: number, load: number, on: Surface = 'asphalt'): number => {
  const most = tyre.mostAcross(load, on);
  tyre.curve((tyre.stiffAcross(load, on) * Math.tan((degrees * Math.PI) / 180)) / most, on, out);
  return (out.force * most) / load;
};
const along = (slip: number, load: number, on: Surface = 'asphalt'): number => {
  const most = tyre.mostAlong(load, on);
  tyre.curve((tyre.stiffAlong(load, on) * slip) / most, on, out);
  return (out.force * most) / load;
};

/**
 * Force over load of a 215/55R17 all-season tyre: the Magic Formula fitted to a tyre that the US Federal Highway Administration
 * measured (docs/CAR.md), at 2, 4 and 6 kN.
 */
const ANGLES = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20];
const MEASURED: Record<number, number[]> = {
  2000: [0.376, 0.69, 0.904, 1.021, 1.072, 1.085, 1.065, 1.031, 0.96, 0.916],
  4000: [0.306, 0.576, 0.778, 0.904, 0.97, 0.996, 0.991, 0.963, 0.896, 0.853],
  6000: [0.234, 0.449, 0.629, 0.761, 0.845, 0.891, 0.915, 0.9, 0.842, 0.798],
};

describe('the tyre', () => {
  it('pulls sideways like the measured one, lightly and heavily loaded', () => {
    const better = tires.grip.across; // that tyre has 1.0
    for (const [load, row] of Object.entries(MEASURED)) {
      row.forEach((force, k) => expect(Math.abs(across(ANGLES[k]!, Number(load)) / better - force), `${load} N, ${ANGLES[k]} degrees`).toBeLessThan(0.085));
    }
  });

  it('brakes best with the wheel turning about a tenth slower than it rolls, and a quarter worse when locked', () => {
    const slips = Array.from({ length: 100 }, (_, k) => (k + 1) / 100);
    const best = slips.reduce((a, b) => (along(b, 4000) > along(a, 4000) ? b : a));
    expect(best).toBeGreaterThan(0.09);
    expect(best).toBeLessThan(0.17);
    expect(along(1, 4000) / along(best, 4000)).toBeGreaterThan(0.68);
    expect(along(1, 4000) / along(best, 4000)).toBeLessThan(0.82);
  });

  it('on loose ground the force keeps growing with slip, so a locked wheel stops best', () => {
    for (const on of ['gravel', 'sand'] as const) {
      for (let slip = 0.05; slip < 0.95; slip += 0.05) expect(along(slip + 0.05, 4000, on), `${on}, ${slip}`).toBeGreaterThanOrEqual(along(slip, 4000, on));
    }
  });

  it('knows how steep its curve is', () => {
    for (const on of ['asphalt', 'gravel', 'grass'] as const) {
      for (const slip of [0.1, 0.7, 1.5, 2.2, 4, 9]) {
        tyre.curve(slip + 1e-4, on, out);
        const after = out.force;
        tyre.curve(slip - 1e-4, on, out);
        const before = out.force;
        tyre.curve(slip, on, out);
        expect(out.slope, `${on}, ${slip}`).toBeCloseTo((after - before) / 2e-4, 4);
      }
    }
  });
});
