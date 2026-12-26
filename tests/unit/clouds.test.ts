/** Low clouds: close overhead they have shreds and lumps, where the noise that is good enough for miles away would show the straight lines between its numbers. */
import { describe, expect, it } from 'vitest';
import { random } from '../../src/core/math';
import { CLOUD_CLOSE_GLSL, CLOUD_FIELD_GLSL, cloudShader } from '../../src/world/atmosphere/clouds.glsl';
import { NOISE_SIZE } from '../../src/world/atmosphere/cloudNoise';
import { functionsOf, type Value } from './runShader';

/** A cube of noise like that of cloudNoise.ts: lumps of several sizes, read with straight lines between its numbers, as a graphics card does. */
const cube = (() => {
  const rnd = random(4);
  const n = NOISE_SIZE;
  const octaves = [4, 8, 16, 32].map((cells, k) => ({ cells, much: [0.45, 0.28, 0.17, 0.1][k]!, numbers: Float32Array.from({ length: cells ** 3 * 4 }, () => rnd()) }));
  const read = (numbers: Float32Array, size: number, x: number, y: number, z: number, channel: number, ease: (f: number) => number): number => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
      const at = ((((k + d) % size + size) % size) * size + (((j + b) % size + size) % size)) * size + (((i + a) % size + size) % size);
      sum += numbers[at * 4 + channel]! * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
    }
    return sum;
  };
  const numbers = new Float32Array(n ** 3 * 4);
  for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let channel = 0; channel < 4; channel++, o++) {
    let sum = 0;
    for (const { cells, much, numbers: coarse } of octaves) sum += much * read(coarse, cells, (x * cells) / n, (y * cells) / n, (z * cells) / n, channel, (f) => f * f * (3 - 2 * f));
    numbers[o] = Math.min(1, Math.max(0, 0.55 + 1.3 * (sum - 0.5)));
  }
  return ([x, y, z]: number[]) => [0, 1, 2, 3].map((channel) => read(numbers, n, x! * n - 0.5, y! * n - 0.5, z! * n - 0.5, channel, (f) => f));
})();

describe('low clouds', () => {
  const { cloudThick, cloudClose } = functionsOf(`${CLOUD_FIELD_GLSL}${CLOUD_CLOSE_GLSL}`, {
    cloudNoise: 0, cloudLayer: [1150, 2150, 0.5, 0.02], cloudDrift: [0, 0, 0, 0], cloudKinds: [0, 0],
    hillHeight: () => 500, textureLod: (_: Value, at: Value) => cube(at as number[]),
  });
  /** Walks 5 m at a time through the clouds: how often one gets in or out of them per kilometre, and how much of them there is. */
  const walk = (thick: (at: number[]) => number) => {
    let [edges, much, steps] = [0, 0, 0];
    for (let z = 300; z < 17_000; z += 900) {
      let before = 0;
      for (let x = 0; x < 6000; x += 5, steps++) {
        const now = thick([x, 1300, z]);
        if (before > 0.3 !== now > 0.3) edges++;
        much += now;
        before = now;
      }
    }
    return { edges: edges / ((steps * 5) / 1000), much: much / steps };
  };

  it('have ragged edges close overhead, and are as large there as further away', () => {
    const far = walk((at) => cloudThick!(at, 0.15, 1, 1) as number);
    const close = walk((at) => cloudClose!(at, 0.15, 1) as number);
    expect(far.much).toBeGreaterThan(0.05);
    expect(close.edges / far.edges, `${close.edges} edges per kilometre against ${far.edges}`).toBeGreaterThan(1.8);
    expect(close.much / far.much, `${close.much} of them against ${far.much}`).toBeGreaterThan(0.6);
    expect(close.much / far.much).toBeLessThan(1.6);
  });

  it('cost nothing more on Low', () => {
    expect(cloudShader(16, 2, true)).toContain('cloudClose');
    expect(cloudShader(16, 2, false)).not.toContain('cloudClose');
  });
});
