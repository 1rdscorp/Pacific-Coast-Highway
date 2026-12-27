import { it } from 'vitest';
import { expectNoTouch, freeDrive, type Outing } from './freeDrive';
import { LONG_MS } from './physicsRig';

it('auto-drives the whole route south in busy traffic, and nobody touches anybody', async () => {
  const outing: Outing = { vehicle: 'car', way: 1, from: 60, to: 23300, level: 'busy' };
  expectNoTouch(await freeDrive(outing), outing);
}, LONG_MS);
