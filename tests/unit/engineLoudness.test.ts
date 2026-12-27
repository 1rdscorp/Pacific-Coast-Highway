import { describe, expect, it } from 'vitest';
import { ENGINE_LOUDNESS } from '../../src/config/engineLoudness';
import { ENGINES, type EngineName } from '../../src/config/engineSounds';
import type { EngineSpec } from '../../src/sound/engine/EngineSpec';
import { As, loudness, STATES } from '../../src/sound/engine/loudness';
import { measure, speedsOf } from '../../tools/sounds/measureEngines';

const names = Object.keys(ENGINES) as EngineName[];

describe('the list of how loud the engines are', () => {
  it.each(names)('is that of the %s as it sounds. If not, run: npm run engines', (name) => {
    const spec: EngineSpec = ENGINES[name];
    const { rpm, outside, inside } = ENGINE_LOUDNESS[name];
    expect(rpm).toEqual(speedsOf(spec));
    // two corners and the middle are enough to notice a change
    for (const [row, state] of [[0, 1], [2, 2], [4, 3]] as const) {
      const { load, brake } = STATES[state];
      for (const [there, table] of [[0, outside], [1, inside]] as const) {
        if (!table) continue;
        const [dBA, lufs] = measure(spec, rpm[row]!, load, brake, there);
        expect(Math.abs(table[row]![state]![0] - dBA)).toBeLessThan(0.3);
        expect(Math.abs(table[row]![state]![1] - lufs)).toBeLessThan(0.3);
      }
    }
  });
  it('is read between its points', () => {
    const truck = ENGINE_LOUDNESS.truck;
    const [first, second] = [truck.outside[1]!, truck.outside[2]!];
    expect(loudness(truck, As.dBA, truck.rpm[1]!, 1, 0, 0)).toBeCloseTo(first[3]![0], 5);
    expect(loudness(truck, As.dBA, (truck.rpm[1]! + truck.rpm[2]!) / 2, 0, 0, 0)).toBeCloseTo((first[1]![0] + second[1]![0]) / 2, 5);
    expect(loudness(truck, As.lufs, truck.rpm[1]!, 0.15, 0, 0)).toBeCloseTo((first[1]![1] + first[2]![1]) / 2, 5);
    for (const [k, brake] of [[4, 1 / 3], [5, 2 / 3], [6, 1]] as const) expect(loudness(truck, As.dBA, truck.rpm[1]!, -1, brake, 0)).toBeCloseTo(first[k]![0], 5);
    // half of the first step lies between rolling and that step
    expect(loudness(truck, As.dBA, truck.rpm[1]!, -1, 1 / 6, 0)).toBeCloseTo((first[0]![0] + first[4]![0]) / 2, 5);
  });
  it('ends where it ends', () => {
    const { sedan } = ENGINE_LOUDNESS;
    expect(loudness(sedan, As.dBA, 100, -1, 0, 1)).toBe(sedan.inside![0]![0]![0]);
    expect(loudness(sedan, As.dBA, 9000, 1, 0, 1)).toBe(sedan.inside!.at(-1)![3]![0]);
  });
});
