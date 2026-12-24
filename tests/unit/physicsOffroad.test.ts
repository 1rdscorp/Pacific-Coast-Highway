import { beforeAll, describe, expect, it } from 'vitest';
import { idle, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';
import { followLine } from './physicsRoute';

let rig: Rig;
beforeAll(async () => { rig = await Rig.create((await TestSection.read()).loadAll()); }, SETUP_MS);

describe('leaving the road', () => {
  it('straddles the edge of the gravel and comes back wherever the ground beside it is gentle', () => {
    const { road, section, ctx } = rig;
    /** No rail, bank or drop beside the road from s0 to s1. */
    const gentle = (s0: number, s1: number, side: 1 | -1) => {
      for (let s = s0; s <= s1; s += 5) {
        const edge = road.edge(s, side);
        if (road.isBridge(s) || edge > 9) return false;
        let last = road.height(s, side * edge);
        for (let d = edge + 1; d <= edge + 4; d++) {
          const p = road.offset(s, side * d);
          const h = ctx.ground.height(p.x, p.z, p.y + 1);
          if (Math.abs(h - last) > 0.35) return false;
          last = h;
        }
      }
      return !section.features.guardrails.some((g) => (g.side === 'l' ? -1 : 1) === side && g.s1 > s0 && g.s0 < s1);
    };
    let count = 0;
    let worst = 0;
    for (let s = 120; s < road.length - 160; s += 35) {
      for (const side of [-1, 1] as const) {
        if (!(side > 0 ? gentle(s - 5, s + 70, side) : gentle(s - 35, s + 40, side))) continue;
        const r = followLine(rig, s, s + 35, side, (q) => road.edge(q, side) + 0.9);
        expect(r.jolt, `verge at ${s}, side ${side}`).toBeLessThan(1.2);
        expect(r.height, `verge at ${s}, side ${side}`).toBeLessThan(0.15);
        worst = Math.max(worst, r.jolt);
        count++;
      }
    }
    report(`${count} stretches of verge driven, hardest knock ${worst.toFixed(2)} g`);
    expect(count).toBeGreaterThan(10);
  }, LONG_MS);

  it('never sinks through the ground, whatever bank or cliff it runs into', () => {
    const { road, ctx } = rig;
    let runs = 0;
    let rolled = 0;
    for (let s = 60; s < road.length - 60; s += 131) {
      for (const side of [-1, 1] as const) {
        if (road.isBridge(s) || road.isBridge(s + 40)) continue;
        const mph = [20, 35, 55][runs % 3]!;
        rig.put(s, side * 2.5, ([8, 15, 22][(runs >> 2) % 3]! * side * Math.PI) / 180, mph * MPH);
        const input = { ...idle(), throttle: 0.3 };
        runs++;
        for (let k = 0; k < 210; k++) {
          rig.frame(1 / 60, input);
          const ground = ctx.ground.sample(rig.x, rig.z, rig.y);
          if (ground) expect(rig.y - ground.height, `left the road at ${s}, side ${side}, ${mph} mph`).toBeGreaterThan(0.05);
          expect(rig.body.isEnabled()).toBe(true);
        }
        if (rig.car.upset) rolled++;
      }
    }
    report(`${runs} runs off the road, ${rolled} ended on their side or roof, none went through the ground`);
    expect(runs).toBeGreaterThan(300);
  }, LONG_MS);
});
