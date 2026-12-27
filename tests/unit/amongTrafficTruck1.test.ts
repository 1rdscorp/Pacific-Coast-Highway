import { it } from 'vitest';
import { expectNoTouch, freeDrive, type Outing } from './freeDrive';
import { LONG_MS } from './physicsRig';

it('auto-drives the southern half of the route north in busy traffic, and nobody touches anybody', async () => {
  const outing: Outing = { vehicle: 'full', way: -1, from: 23500, to: 12000, level: 'busy' };
  expectNoTouch(await freeDrive(outing), outing);
}, LONG_MS);
