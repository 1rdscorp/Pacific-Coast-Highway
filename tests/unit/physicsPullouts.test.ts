import { beforeAll, expect, it } from 'vitest';
import { LANE, LONG_MS, report, Rig, SETUP_MS, TestSection } from './physicsRig';
import { followLine } from './physicsRoute';

let rig: Rig;
beforeAll(async () => { rig = await Rig.create((await TestSection.read()).loadAll()); }, SETUP_MS);

it('rolls through every pullout and back into the lane without a knock', () => {
  const { road, section } = rig;
  let count = 0;
  let worst = 0;
  for (const p of section.features.pullouts) {
    if (p.s0 < 90 || p.s1 > road.length - 90) continue;
    const side = p.side === 'l' ? -1 : 1;
    /** Eases out to the far edge and back in good time, like a driver who sees where the pullout narrows. */
    const line = (s: number) => {
      let d = LANE + 0.2 * (Math.min(s - p.s0, p.s1 - s) - 4);
      for (let ahead = 0; ahead <= 70; ahead += 5) d = Math.min(d, road.edge(s + ahead * side, side) - 1.6 + Math.max(0, ahead - 15) * 0.12);
      return Math.max(LANE, d);
    };
    const r = followLine(rig, p.s0, p.s1, side, line);
    const what = `pullout ${p.side} ${p.s0}-${p.s1}`;
    expect(r.jolt, `${what}: knock`).toBeLessThan(0.3);
    expect(r.height, `${what}: height`).toBeLessThan(0.1);
    expect(r.wheels, `${what}: wheels`).toBe(4);
    expect(Math.abs(r.end - LANE), `${what}: back in lane`).toBeLessThan(0.3);
    worst = Math.max(worst, r.jolt);
    count++;
  }
  report(`${count} pullouts driven, hardest knock ${worst.toFixed(2)} g`);
  expect(count).toBeGreaterThan(125);
}, LONG_MS);
