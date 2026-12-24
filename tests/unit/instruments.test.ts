import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS } from '../../src/config/controls';
import { ALL_CONTROLS, FIRST_CONTROLS } from '../../src/ui/keyList';
import { Afterglow, latch, steady } from '../../src/ui/steady';

/** What is on display after each of the readings. */
function run<T>(readings: number[], start: T, next: (reading: number, shown: T) => T): T[] {
  let shown = start;
  return readings.map((r) => (shown = next(r, shown)));
}
const changes = (list: unknown[]) => list.filter((v, i) => i > 0 && v !== list[i - 1]).length;

describe('readings on the display', () => {
  it('shows the nearest whole number and does not flicker between two of them', () => {
    for (const mph of [0, 0.3, 7.2, 44.38, 44.62, 99.7, 130]) expect(steady(mph, 20)).toBe(Math.round(mph));
    const trembling = Array.from({ length: 200 }, (_, k) => 44.5 + 0.09 * Math.sin(k * 1.7));
    expect(changes(trembling.map(Math.round))).toBeGreaterThan(50); // this is what it is for
    expect(changes(run(trembling, 44, steady))).toBe(0);
    const pullingAway = Array.from({ length: 600 }, (_, k) => k / 10);
    expect(new Set(run(pullingAway, 0, steady)).size).toBe(61); // every number from 0 to 60 has its turn
    expect(run(pullingAway.reverse(), 60, steady).at(-1)).toBe(0);
  });

  it('switches a light on and off at two different levels', () => {
    const level = { on: 0.9, off: 0.86 };
    const light = run([0.5, 0.89, 0.9, 0.88, 0.91, 0.87, 0.85, 0.89], false, (v, lit) => latch(v, lit, level));
    expect(light).toEqual([false, false, true, true, true, true, false, false]);
  });

  it('keeps a lamp lit long enough to be seen, however short its cause and however slow the frames', () => {
    for (const fps of [15, 60, 144]) {
      const lamp = new Afterglow(0.72);
      expect(lamp.update(false, 1 / fps)).toBe(false);
      expect(lamp.update(true, 1 / fps)).toBe(true);
      let frames = 0;
      while (lamp.update(false, 1 / fps)) frames++;
      expect(Math.abs(frames / fps - 0.72)).toBeLessThan(1.01 / fps);
    }
    const atOnce = new Afterglow(0);
    expect([true, false, true, false].map((on) => atOnce.update(on, 1 / 60))).toEqual([true, false, true, false]);
  });
});

describe('lists of controls', () => {
  it('names every key in the controls panel', () => {
    const listed = ALL_CONTROLS.flatMap((group) => group.rows.flatMap((row) => row.actions ?? []));
    expect([...listed].sort()).toEqual(Object.keys(DEFAULT_KEYS).sort()); // each of them once
  });

  it('keeps the list on the start screen short', () => {
    expect(FIRST_CONTROLS.length).toBeLessThanOrEqual(10);
  });
});
