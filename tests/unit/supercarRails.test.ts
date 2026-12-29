/** The supercar is lower than the sedan and gets much faster: do guardrails and bridge railings hold it, too? Real ones are tested at 62 mph and 25 degrees. At 140 mph and 20
 * degrees either car climbs over some of these, as it would over real ones, so here the angles are flatter at that speed. */
import { expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { allRails, railDistance } from '../../src/physics/solidGround';
import { createSupercar } from '../../src/vehicles/Supercar';
import { idle, LONG_MS, MPH, report, Rig, TestSection } from './physicsRig';

const CAR = PHYSICS.supercar;

it('rails stop it everywhere on the route, at 60 and 100 mph up to 20 degrees, and at 140 mph up to 12', async () => {
  const rig = await Rig.create((await TestSection.read()).loadAll(), createSupercar);
  const rails = allRails(rig.road, rig.section.features);
  const { width, length } = CAR.size;
  const worst = { through: -Infinity, kept: 1, lift: 0 };
  const wrong: string[] = [];
  let hit = 0;
  let runs = 0;
  let rolled = 0;
  rails.forEach((rail, k) => [60, 100, 140].forEach((mph, n) => {
    const degrees = (mph > 100 ? [5, 8, 12] : [5, 12, 20])[(n + k) % 3]!;
    const way = (n + k) % 2 ? 1 : -1;
    const [angle, speed, span] = [(degrees * Math.PI) / 180, mph * MPH, rail.s1 - rail.s0];
    const start = (way > 0 ? rail.s0 : rail.s1) + way * Math.min(span * 0.2, 20);
    const d = Math.max(0, railDistance(rail, start) - ((width / 2) * Math.cos(angle) + (length / 2) * Math.sin(angle) + 0.35));
    rig.put(start, rail.side * d, (way > 0 ? 0 : Math.PI) + angle * rail.side * way, speed);
    const input = idle();
    const r = { through: -Infinity, kept: 1, lift: 0 };
    for (let f = 0; f < 90; f++) {
      rig.frame(1 / 60, input);
      const at = rig.road.locate(rig.x, rig.z, 60);
      if (!at || at.s < rail.s0 + 4 || at.s > rail.s1 - 4) break;
      const beyond = at.d * rail.side - railDistance(rail, at.s) + width / 2;
      if (beyond < -4) break; // it is on its way to the other side of the road
      const p = rig.road.at(at.s);
      const v = rig.body.linvel();
      r.through = Math.max(r.through, beyond);
      r.kept = Math.min(r.kept, ((v.x * p.tx + v.z * p.tz) * way) / (speed * Math.cos(angle)));
      r.lift = Math.max(r.lift, Math.abs(rig.y - CAR.centerOfMassHeight - rig.road.height(at.s, at.d)));
    }
    runs++;
    if (r.through > -0.15) hit++;
    if (r.through > 0.4 || r.kept < 0.4 || r.lift > 1) wrong.push(`rail ${rail.s0}-${rail.s1} at ${mph} mph, ${degrees} degrees: ${JSON.stringify(r)}`);
    if (rig.car.upset) rolled++;
    worst.through = Math.max(worst.through, r.through);
    worst.kept = Math.min(worst.kept, r.kept);
    worst.lift = Math.max(worst.lift, r.lift);
  }));
  report(`supercar: ${runs} crashes into ${rails.length} rails, ${hit} hit: at most ${worst.through.toFixed(2)} m past the face, at least ${(worst.kept * 100).toFixed(0)}% of its speed kept, ${worst.lift.toFixed(2)} m of hop, ${rolled} rolled over`);
  expect(wrong).toEqual([]);
  expect(rolled / runs, 'rolled over').toBeLessThan(0.05);
  expect(hit / runs).toBeGreaterThan(0.85);
}, LONG_MS);
