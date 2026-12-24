import { describe, expect, it } from 'vitest';
import { hazePhase, SkyTable, sunThroughAir, type HazeAmount, type Rgb } from '../../src/world/atmosphere/skyModel';

const CLEAR: HazeAmount = { density: 5.5e-5, height: 1200 };
const WHITE: Rgb = [1, 1, 1];
const sine = (degrees: number) => Math.sin((degrees * Math.PI) / 180);
const sky = (degrees: number, haze = CLEAR): SkyTable => {
  const t = new SkyTable();
  t.build(sine(degrees), haze, WHITE);
  return t;
};
const brightness = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('sun, sky and haze', () => {
  it('makes the sun weaker and redder as it sinks, and dark below the horizon', () => {
    const [noon, afternoon, evening, sunset] = [75, 38, 10, 2].map((d) => sunThroughAir(100, sine(d), CLEAR)) as [Rgb, Rgb, Rgb, Rgb];
    expect(brightness(noon)).toBeGreaterThan(brightness(afternoon));
    expect(brightness(afternoon)).toBeGreaterThan(brightness(evening));
    expect(brightness(evening)).toBeGreaterThan(brightness(sunset));
    expect(afternoon[2] / afternoon[0]).toBeGreaterThan(0.6); // warm white
    expect(evening[2] / evening[0]).toBeLessThan(0.5); // golden
    expect(sunset[2] / sunset[0]).toBeLessThan(0.1); // orange
    expect(brightness(sunThroughAir(100, sine(-6), CLEAR))).toBeLessThan(1e-6);
  });

  it('is deep blue overhead and brighter and paler at the horizon', () => {
    const t = sky(38);
    const top = t.radiance(Math.PI / 2, Math.PI, sine(38));
    const low = t.radiance(0.03, Math.PI, sine(38));
    expect(top[2] / top[0]).toBeGreaterThan(2.5);
    expect(low[2] / low[0]).toBeLessThan(2);
    expect(brightness(low) / brightness(top)).toBeGreaterThan(2);
  });

  it('splits daylight between sun and sky about as measured on clear days', () => {
    const t = sky(38);
    const direct = brightness(t.sun) * sine(38);
    const share = brightness(t.sky) / (direct + brightness(t.sky));
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.25);
  });

  it('gives distant haze the colour of the sky just above the horizon, so ridges fade into it', () => {
    for (const [degrees, tolerance] of [[70, 0.03], [38, 0.03], [8, 0.06], [2, 0.13]] as const) {
      const t = sky(degrees);
      for (const azimuth of [0, 0.4, 1.2, 2, Math.PI]) {
        const c = Math.cos(azimuth) * Math.cos((degrees * Math.PI) / 180);
        const behind = t.radiance(0.0065, azimuth, sine(degrees));
        for (let k = 0; k < 3; k++) {
          const haze = t.hazeLight.base[k]! + t.hazeLight.side[k]! * (1 + c * c) + t.hazeLight.glow[k]! * hazePhase(c);
          expect(Math.abs(haze / behind[k]! - 1), `sun ${degrees}, azimuth ${azimuth}, colour ${k}`).toBeLessThan(tolerance);
        }
      }
    }
  });

  it('whitens with more haze', () => {
    const ratio = (density: number) => {
      const c = sky(38, { density, height: 1200 }).radiance(0.2, 2, sine(38));
      return c[2] / c[0];
    };
    expect(ratio(2e-4)).toBeLessThan(ratio(5e-5) * 0.85);
  });

  it('stays finite from noon to midnight and in dense fog', () => {
    for (const degrees of [90, 45, 5, 0, -1, -8, -60]) {
      for (const haze of [CLEAR, { density: 0.02, height: 60 }]) {
        const t = sky(degrees, haze);
        expect(t.data.every((v) => Number.isFinite(v) && v >= 0), `sun ${degrees}, haze ${haze.density}`).toBe(true);
        const { base, side, glow } = t.hazeLight;
        expect([...base, ...side, ...glow, ...t.sun, ...t.sky].every(Number.isFinite)).toBe(true);
      }
    }
  });
});
