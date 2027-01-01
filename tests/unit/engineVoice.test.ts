import { describe, expect, it } from 'vitest';
import { ENGINES, OPEN_V6, SEDAN, SUV_V6, TRUCK, V_TWIN } from '../../src/config/engineSounds';
import type { EngineSpec, EngineState } from '../../src/sound/engine/EngineSpec';
import { makeLoop } from '../../src/sound/engine/EngineLoops';
import { EngineVoice } from '../../src/sound/engine/EngineVoice';
import { bandLevel, tone } from '../../tools/sounds/levels';

const RATE = 48000;
const STILL: EngineState = { rpm: 1500, load: 0.3, brake: 0, inside: 1, boost: -1, cut: 0 };

/** So many seconds in steps of 128 samples, both outputs together, without the first half second. */
function sound(spec: EngineSpec, seconds: number, state: (t: number) => Partial<EngineState>, seed = 1): Float32Array {
  const voice = new EngineVoice(spec, RATE, seed);
  const n = Math.round((seconds + 0.5) * RATE);
  const [front, rear] = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i += 128) voice.render(front, rear, i, Math.min(n, i + 128), { ...STILL, ...state(Math.max(0, i / RATE - 0.5)) });
  return front.map((x, i) => x + rear[i]!).slice(RATE / 2);
}
const loudness = (x: Float32Array): number => 94 + 10 * Math.log10(x.reduce((a, b) => a + b * b, 0) / x.length);
/** Level of one frequency, dB. */
const level = (x: Float32Array, hertz: number): number => 94 + tone(x, RATE, hertz);
const noHunt = (spec: EngineSpec): EngineSpec => ({ ...spec, hunt: 0 });

describe('the sound of an engine', () => {
  it.each([[SEDAN, 2], [TRUCK, 3], [SUV_V6, 3], [OPEN_V6, 3]])('is loudest at the note of its firings', (spec, order) => {
    for (const rpm of [1200, 1800]) {
      const x = sound(noHunt(spec), 1, () => ({ rpm }));
      const turns = rpm / 60;
      const main = level(x, order * turns);
      for (const other of [order + 0.27, order - 0.27, order + 0.73]) expect(main - level(x, other * turns)).toBeGreaterThan(15);
    }
  });
  it('has notes between those of the firings, because no two cylinders are alike', () => {
    const x = sound(noHunt(TRUCK), 1, () => ({ rpm: 1500 }));
    expect(level(x, 2.5 * 25) - level(x, 2.75 * 25)).toBeGreaterThan(8);
  });
  it('fires a V-twin unevenly: its note is that of one full turn and less', () => {
    const x = sound(noHunt(V_TWIN), 1, () => ({ rpm: 1800, inside: 0 }));
    expect(level(x, 45)).toBeGreaterThan(level(x, 33) + 10);
  });
  it('of a V6 has a growl an octave below its firings, because its two banks are not alike: hidden at idle, and never louder than the firings', () => {
    for (const spec of [SUV_V6, OPEN_V6]) {
      const growl = (rpm: number, load: number): number => {
        const x = sound(noHunt(spec), 1, () => ({ rpm, load, inside: 0 }));
        return level(x, 1.5 * (rpm / 60)) - level(x, 3 * (rpm / 60));
      };
      expect(growl(spec.idleRpm, 0)).toBeLessThan(-15);
      for (const rpm of [2500, 3500, 4500]) {
        expect(growl(rpm, 1), `${rpm} rpm`).toBeGreaterThan(-25);
        expect(growl(rpm, 1), `${rpm} rpm`).toBeLessThan(-1);
      }
    }
  });
  it('of the two V6 is calm and deep in the SUV, and rasps in the open 4x4', () => {
    /** The pitch above which lies as much of the sound as below it, hertz, as a small loudspeaker plays it. */
    const middle = (spec: EngineSpec, rpm: number, load: number): number => {
      const x = sound(noHunt(spec), 1, () => ({ rpm, load, inside: 0 }));
      const thirds = Array.from({ length: 16 }, (_, k) => 160 * 2 ** (k / 3));
      const powers = thirds.map((hertz) => 10 ** (bandLevel(x, RATE, hertz) / 10));
      const half = powers.reduce((a, b) => a + b, 0) / 2;
      let sum = 0;
      return thirds[powers.findIndex((p) => (sum += p) > half)]!;
    };
    for (const [rpm, load] of [[1500, 0.3], [3000, 1], [5000, 1]] as const) expect(middle(OPEN_V6, rpm, load), `${rpm} rpm`).toBeGreaterThan(1.2 * middle(SUV_V6, rpm, load));
  });
  it('gets louder with the load and quieter while it only rolls', () => {
    for (const spec of Object.values(ENGINES)) {
      const at = (load: number): number => loudness(sound(spec, 1, () => ({ rpm: spec.topRpm * 0.6, load, inside: spec.inside ? 1 : 0 })));
      expect(at(1)).toBeGreaterThan(at(0.3) + 2);
      expect(at(0.3)).toBeGreaterThan(at(-1) + 3);
    }
  });
  it('bangs with the engine brake, louder with every step, and not below pulling hard by much', () => {
    const at = (brake: number): number => loudness(sound(TRUCK, 1, () => ({ rpm: 1900, load: -1, brake, inside: 0 })));
    const steps = [0, 1 / 3, 2 / 3, 1].map(at);
    expect(steps[1]!).toBeGreaterThan(steps[0]! + 6);
    expect(steps[2]!).toBeGreaterThan(steps[1]!);
    expect(steps[3]!).toBeGreaterThan(steps[2]! - 0.5);
  });
  it('beats evenly at its limiter, like a hammer, and is not much weaker for that', () => {
    const { beats, burns } = SEDAN.limiter!;
    const x = sound(SEDAN, 2, () => ({ rpm: 6700, load: 1, cut: 1 }));
    const step = RATE / 100;
    const course = Array.from({ length: 200 }, (_, k) => loudness(x.slice(k * step, (k + 1) * step)));
    const middle = (Math.max(...course) + Math.min(...course)) / 2;
    const begins = course.flatMap((l, k) => (k && l > middle && course[k - 1]! <= middle ? [k] : []));
    expect(begins.length / 2).toBeCloseTo(beats, -0.5);
    const gaps = begins.slice(1).map((k, i) => (k - begins[i]!) / 100);
    for (const gap of gaps) expect(gap).toBeCloseTo(1 / beats, 1);
    expect(Math.max(...course) - Math.min(...course)).toBeGreaterThan(6);
    const full = loudness(sound(SEDAN, 1, () => ({ rpm: 6700, load: 1 })));
    expect(full - loudness(x)).toBeLessThan(-10 * Math.log10(burns) + 2);
    expect(loudness(sound(TRUCK, 1, () => ({ rpm: 2000, load: 1, cut: 1 }))), 'a diesel has none').toBeCloseTo(loudness(sound(TRUCK, 1, () => ({ rpm: 2000, load: 1 }))), 5);
  });
  it('is the same with the same seed and another with another', () => {
    const [a, b, c] = [1, 1, 2].map((seed) => sound(SEDAN, 0.1, () => ({}), seed));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
  it('stays finite and quiet enough whatever it is told', () => {
    const x = sound(TRUCK, 3, (t) => (t < 1 ? { rpm: 0, load: 0 } : t < 2 ? { rpm: 1e6, load: 9, brake: 7 } : { rpm: 700, load: -9, inside: 0 }));
    expect(x.every((v) => Number.isFinite(v) && Math.abs(v) < 20)).toBe(true);
  });
  it('is silent once the engine stands', () => {
    const x = sound(SEDAN, 2, () => ({ rpm: 0, load: 0 }));
    expect(loudness(x.slice(RATE))).toBeLessThan(0);
  });
  it('makes loops that keep one note from beginning to end', () => {
    const { front } = makeLoop(SEDAN, RATE, 2500, 1, 0, 1, 1);
    const part = front.length >> 2;
    for (const from of [0, part, 3 * part]) expect(level(front.slice(from, from + part), 2 * (2500 / 60))).toBeGreaterThan(loudness(front) - 6);
  });
});
