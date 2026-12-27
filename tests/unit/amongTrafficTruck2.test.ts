import { it } from 'vitest';
import { expectNoTouch, freeDrive, type Outing } from './freeDrive';
import { LONG_MS } from './physicsRig';

it('auto-drives the northern half of the route south in busy traffic, and nobody touches anybody', async () => {
  const outing: Outing = { vehicle: 'empty', way: 1, from: 60, to: 12000, level: 'busy' };
  expectNoTouch(await freeDrive(outing), outing);
}, LONG_MS);
