import { describe, expect, it } from 'vitest';
import { STORED } from '../../src/config/sound';
import { noiseSamples, OCTAVES, type Spectrum } from '../../src/sound/noise';
import { lufs, bandLevel, seam } from '../../tools/sounds/levels';

/** Tyres as they are heard in a cabin: falling steeply, so that a mistake in any octave shows. */
const TYRES: Spectrum = [9, 6, 3, -3, -7, -13, -20, -28];
const RISING: Spectrum = [-20, -18, -15, -12, -9, -6, -5, -5];

describe('noise', () => {
  it.each([[48000, TYRES], [48000, RISING], [44100, TYRES]])('at %i samples per second has the spectrum that was asked for', (rate, spectrum) => {
    const [x] = noiseSamples(rate, spectrum);
    const levels = OCTAVES.map((hertz) => bandLevel(x!, rate, hertz));
    levels.forEach((level, i) => expect(Math.abs(level - levels[4]! - (spectrum[i]! - spectrum[4]!)), `${OCTAVES[i]} Hz`).toBeLessThan(1.5));
  });
  it('is as loud as all loops are, in mono and in stereo, whatever its spectrum', () => {
    for (const spectrum of [TYRES, RISING]) for (const channels of [1, 2] as const) expect(lufs(noiseSamples(48000, spectrum, { channels, seconds: 2 }), 48000)).toBeCloseTo(STORED, 0);
  });
  it('joins its end to its beginning', () => {
    const [x] = noiseSamples(48000, TYRES, { seconds: 1 });
    expect(seam(x!)).toBeLessThan(1);
    expect(seam(x!.slice(0, -400))).toBeGreaterThan(1.5); // the test would find one that does not
  });
  it('lasts as long as it was asked to, and is another one with another number', () => {
    const [a, again, b] = [1, 1, 2].map((seed) => noiseSamples(48000, TYRES, { seconds: 2, seed })[0]!);
    expect(a!.length / 48000).toBeGreaterThanOrEqual(2);
    expect(a).toEqual(again);
    expect(Math.abs(likeness(a!, b!))).toBeLessThan(0.15);
  });
  it('has two sides that differ', () => {
    const [left, right] = noiseSamples(48000, TYRES, { channels: 2 });
    expect(Math.abs(likeness(left!, right!))).toBeLessThan(0.15);
  });
});

/** 1 for the same sound, 0 for two that have nothing in common. */
function likeness(a: Float32Array, b: Float32Array): number {
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) { ab += a[i]! * b[i]!; aa += a[i]! ** 2; bb += b[i]! ** 2; }
  return ab / Math.sqrt(aa * bb);
}
