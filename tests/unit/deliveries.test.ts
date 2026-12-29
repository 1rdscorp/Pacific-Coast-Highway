/** Every delivery can be made: auto-drive takes the truck there, a driver pulls it in between the cones, and there is time enough, but not too much. */
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { STARS } from '../../src/config/modes';
import { clamp } from '../../src/core/math';
import { BIG_SUR } from '../../src/modes/courses/bigSur';
import { Delivery, timeFor } from '../../src/modes/Delivery';
import { Chauffeur } from './chauffeur';
import { LANE, LONG_MS, report } from './physicsRig';

const OUTSIDE = { weather: 'clear', traffic: 'none' } as const;

/** Auto-drive as far as the place, then by hand. */
export async function deliver(id: string): Promise<{ c: Chauffeur; allowed: number }> {
  const job = BIG_SUR.jobs.find((j) => j.id === id)!;
  let allowed = 0;
  const c = await Chauffeur.in(job.vehicle, ({ road, car }) => new Delivery(job, road, (allowed = timeFor(job, road, car.handling.manner, OUTSIDE))), new Conditions('clear', 12));
  const { rig, session } = c;
  const { direction } = job.start;
  const { bay } = job;
  const from = bay.s - direction * (bay.length / 2);
  rig.autopilot.begin(direction);
  while (!session!.over && (from - c.where().s) * direction > 260 && c.seconds < 3600) {
    rig.plan(1 / 60, c.input);
    c.frame();
  }
  const ramp = (s: number) => { const t = clamp(((s - from) * direction + 60) / 48, 0, 1); return LANE * direction + (bay.d - LANE * direction) * t * t * (3 - 2 * t); };
  const end = bay.s + direction * (bay.length / 2 - 8);
  const slow = (s: number, at: number, speed: number, brakes: number) => Math.sqrt(speed ** 2 + 2 * brakes * Math.max(0, (at - s) * direction));
  c.along(ramp, (s) => Math.min(20, slow(s, from - direction * 70, 6, 0.8), slow(s, end, 0.3, 0.5)), (s) => (end - s) * direction < 0.5, 200);
  c.stop();
  return { c, allowed };
}

describe.each(BIG_SUR.jobs.map(({ id }) => id))('%s', (id) => {
  it('gets there in time and in one piece', async () => {
    const { c, allowed } = await deliver(id);
    const { over, live } = c.session!;
    report(`${id}: ${over ? `${over.headline}, ${over.score} points, ${(over.seconds / 60).toFixed(1)} of ${(allowed / 60).toFixed(1)} min: ${over.lines.map((l) => `${l.what} -${l.lost}`).join(', ')}` : JSON.stringify({ live, where: c.where(), facts: (c.session as unknown as { card: { lines: unknown } }).card.lines })}; told: ${[...new Set(c.told)].join(' | ')}`);
    expect(over).toMatchObject({ passed: true, headline: 'Delivered' });
    expect(over!.score).toBeGreaterThanOrEqual(STARS.three);
    expect(over!.seconds).toBeGreaterThan(0.6 * allowed); // or there would be no hurry at all
  }, LONG_MS);
});
