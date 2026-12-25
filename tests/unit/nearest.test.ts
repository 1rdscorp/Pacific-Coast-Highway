/** Moving about in the menus with a direction pad. */
import { describe, expect, it } from 'vitest';
import { nearest, type Box, type Way } from '../../src/ui/nearest';

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });
/** Rows of keys as on the controls screen: three columns, two keys in each row. */
const KEYS = [0, 1, 2].flatMap((column) => Array.from({ length: 6 }, (_, row) => [0, 1].map((k) => ({ name: `${column}${row}${k}`, box: box(column * 350 + 220 + k * 50, 100 + row * 31, 46, 28) }))).flat());
const walk = (things: { name: string; box: Box }[], from: string, ...ways: Way[]): string => {
  let at = things.find((t) => t.name === from)!;
  for (const way of ways) at = things.filter((t) => t !== at)[nearest(at.box, things.filter((t) => t !== at).map((t) => t.box), way)] ?? at;
  return at.name;
};

describe('the next thing in a direction', () => {
  it('goes from key to key, and from one column to the next in the same row', () => {
    expect(walk(KEYS, '000', 'down')).toBe('010');
    expect(walk(KEYS, '000', 'right')).toBe('001');
    expect(walk(KEYS, '001', 'right')).toBe('100');
    expect(walk(KEYS, '131', 'down', 'down', 'up')).toBe('141');
    expect(walk(KEYS, '230', 'left', 'left', 'left')).toBe('031');
  });

  it('goes back the way it came', () => {
    const back: Record<Way, Way> = { up: 'down', down: 'up', left: 'right', right: 'left' };
    for (const { name } of KEYS) for (const way of ['up', 'down', 'left', 'right'] as const) {
      const there = walk(KEYS, name, way);
      if (there !== name) expect(walk(KEYS, there, back[way]), `${name} ${way}`).toBe(name);
    }
  });

  it('stays at the end, and never picks what lies beside or behind', () => {
    expect(walk(KEYS, '000', 'up')).toBe('000');
    expect(walk(KEYS, '000', 'left')).toBe('000');
    expect(nearest(box(0, 0, 100, 40), [box(200, 0, 100, 40), box(0, -80, 100, 40)], 'down')).toBe(-1);
    expect(nearest(box(0, 0, 100, 40), [], 'down')).toBe(-1);
  });

  it('prefers what is straight ahead to what is a little nearer but far to the side', () => {
    expect(nearest(box(0, 0, 100, 40), [box(400, 45, 100, 40), box(0, 90, 100, 40)], 'down')).toBe(1);
    expect(nearest(box(0, 0, 100, 40), [box(400, 45, 100, 40)], 'down')).toBe(0); // but takes that rather than nothing
  });

  it('puts up with boxes that overlap a little', () => {
    expect(nearest(box(0, 0, 100, 40), [box(0, 36, 100, 40)], 'down')).toBe(0);
    expect(nearest(box(0, 0, 100, 40), [box(5, 4, 100, 40)], 'down')).toBe(-1);
  });
});
