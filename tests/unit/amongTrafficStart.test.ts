import { expect, it } from 'vitest';
import { freeDrive } from './freeDrive';
import { LONG_MS } from './physicsRig';

// a start that a player can choose: 220 m further on everybody who comes south has to turn left, across his lane
it.each([1271, 1302, 1426, 1550])('the first minute north from Point Sur with the loaded truck, in full traffic (%i): nobody makes auto-drive brake', async (seed) => {
  const r = await freeDrive({ vehicle: 'full', way: -1, from: 23350, to: 22900, level: 'full', seed });
  expect(r.blows).toEqual([]);
  expect(r.wrecks).toEqual([]);
  expect(r.braked).toBeLessThan(2.5);
}, LONG_MS);
