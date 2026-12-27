import { expect, it } from 'vitest';
import { FloatingOrigin } from '../../src/core/origin';

it('the origin stays where it is when a place is no number, or nothing would ever be in its place again', () => {
  const origin = new FloatingOrigin();
  let shifts = 0;
  origin.events.on('shift', () => { shifts++; });
  for (const [x, z] of [[NaN, 0], [0, NaN], [Infinity, 5]] as const) for (const force of [false, true]) expect(origin.focus(x, z, force)).toBe(false);
  expect([origin.x, origin.z, shifts]).toEqual([0, 0, 0]);
  expect(origin.focus(5000, 0)).toBe(true);
  expect(shifts).toBe(1);
});
