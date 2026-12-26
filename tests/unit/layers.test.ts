/** What clouds and fog make of the light, and where eyes are used to it. */
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { WEATHERS, type Weather } from '../../src/config/conditions';
import { belowLayers, INSIDE, luminance } from '../../src/world/atmosphere/layers';
import type { Rgb } from '../../src/world/atmosphere/skyModel';

const DIRECT: Rgb = [4, 3.8, 3.1];
const SKY: Rgb = [0.36, 0.47, 0.75];
const UP = Math.sin((38 * Math.PI) / 180);
const clearDay = luminance(DIRECT) * UP + luminance(SKY);
/** Below a layer of fog that is even up to its top. */
const below = (weather: Weather, height = 50) => belowLayers(DIRECT, UP, SKY, weather, weather.fog * Math.max(0, weather.fogTop - height));
const onGround = (b: ReturnType<typeof below>) => luminance(b.sunlight) * UP + luminance(b.skylight);

describe('light below clouds and fog', () => {
  it('is that of sun and sky on a clear day, also when a few clouds stand about', () => {
    const b = below(WEATHERS.clear);
    expect(b.sunlight).toEqual(DIRECT);
    b.skylight.forEach((v, k) => expect(v).toBeCloseTo(SKY[k]!, 9));
  });

  it('comes from everywhere in rain, and there is a quarter of it', () => {
    const b = below(WEATHERS.rain, 200);
    expect(b.sunlight).toEqual([0, 0, 0]);
    expect(b.covered).toBe(1);
    expect(onGround(b) / clearDay).toBeGreaterThan(0.12);
    expect(onGround(b) / clearDay).toBeLessThan(0.3);
    // a deck that is so bright overhead, and a third of that at the horizon, gives this much light
    expect((luminance(b.deck) * 7 * Math.PI) / 9 / onGround(b)).toBeCloseTo(1 / Math.exp(-1.5 * b.fogDepth), 1);
  });

  it('loses its shadows in fog, but little of its strength; and the fog is as bright as the light that it gives', () => {
    const { fog, fogTop } = WEATHERS.fog;
    const b = below(WEATHERS.fog, 20);
    expect(b.fogDepth).toBeCloseTo(fog * (fogTop - 20), 6);
    expect(onGround(b) / clearDay).toBeGreaterThan(0.75);
    expect(luminance(b.sunlight)).toBeLessThan(0.2 * luminance(DIRECT));
    // its brightness, summed up over the sky, is the light on level ground
    let sum = 0;
    for (let k = 0; k < 200; k++) {
      const h = ((k + 0.5) / 200) * (Math.PI / 2);
      sum += luminance(b.fog) * (INSIDE.ahead + INSIDE.up * Math.sin(h)) * Math.sin(h) * Math.cos(h) * 2 * Math.PI * (Math.PI / 400);
    }
    expect(sum).toBeCloseTo(Math.PI * luminance(b.fog), 1);
  });

  it('changes without a step on the way up out of the fog, and above it the sun shines over a white sea', () => {
    let before = below(WEATHERS.fog, 0);
    for (let height = 0.5; height <= 170; height += 0.5) {
      const b = below(WEATHERS.fog, height);
      expect(luminance(b.sunlight)).toBeGreaterThanOrEqual(luminance(before.sunlight));
      for (const what of ['sunlight', 'skylight', 'mist'] as const) {
        expect(Math.abs(luminance(b[what]) - luminance(before[what])), `${what} at ${height} m`).toBeLessThan(0.03 * luminance(DIRECT));
      }
      before = b;
    }
    expect(before.sunlight).toEqual(DIRECT);
    expect(before.above.sunlight).toEqual(DIRECT);
    expect(before.fogDepth).toBe(0);
    const white = clearDay / Math.PI; // a white sheet of paper on the ground
    expect(luminance(before.mist) / white).toBeGreaterThan(0.45);
    expect(luminance(before.mist) / white).toBeLessThan(0.8);
  });

  it('mist under clouds and fog are as bright as the light in them, however low the sun, and have its colour', () => {
    // light of a clear sky for some heights of the sun, as in skyModel: on a surface facing it, and from the sky
    const evening: [up: number, direct: Rgb, sky: Rgb][] = [
      [-0.03, [0, 0, 0], [0.004, 0.0065, 0.014]], [0.016, [0.08, 0.023, 0.001], [0.05, 0.053, 0.07]], [0.087, [1.1, 0.72, 0.19], [0.12, 0.15, 0.2]], [0.17, [2.2, 1.8, 0.9], [0.18, 0.25, 0.37]], [UP, DIRECT, SKY],
    ];
    for (const [up, direct, sky] of evening) {
      for (const depth of [0.05, 0.4, 1]) {
        const b = belowLayers(direct, up, sky, WEATHERS.rain, depth); // under an open sky far things fade into the sky behind them instead
        const ahead = (luminance(b.fog) * INSIDE.ahead) / luminance(b.mist);
        const where = `sine ${up}, depth ${depth}: ${ahead}`;
        expect(ahead, where).toBeGreaterThan(0.6);
        expect(ahead, where).toBeLessThan(1.5);
      }
      // under clouds the light is a little cooler than that of sun and sky together, and has no other colour
      const all = direct.map((v, k) => v * Math.max(0, up) + sky[k]!);
      const deck = belowLayers(direct, up, sky, WEATHERS.rain, 0).deck;
      expect(deck[2] / deck[0] / (all[2]! / all[0]!)).toBeCloseTo(1.08 / 0.95, 6);
    }
  });

  it('never gives or takes more than there is, from noon to night and in every weather on the way to another', () => {
    const conditions = new Conditions('clear', 12);
    for (const to of ['rain', 'fog', 'clear'] as const) {
      conditions.setWeather(to);
      let before = onGround(below(conditions.now));
      for (let k = 0; k < 26 * 4; k++) {
        conditions.update(0.25);
        const b = below(conditions.now);
        const now = onGround(b);
        expect(now).toBeLessThanOrEqual(clearDay * 1.0001);
        expect(Math.abs(now / before - 1), `on the way to ${to}, after ${(k + 1) / 4} s`).toBeLessThan(0.12);
        for (const v of [...b.sunlight, ...b.skylight, ...b.deck, ...b.fog, ...b.mist]) expect(v >= 0 && Number.isFinite(v)).toBe(true);
        before = now;
      }
    }
  });
});
