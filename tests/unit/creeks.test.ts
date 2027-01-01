/** Small creeks: where their water stands, how it runs, how it is drawn, and that nothing grows in it. */
import { describe, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import { RoadPath } from '../../src/map/RoadPath';
import { Creek, type WaterHere } from '../../src/map/trail/Creeks';
import type { CreekInfo, Features, RoadChannel } from '../../src/map/types';
import { Keepout, type RoadSide } from '../../src/world/plants/Keepout';
import { creekRocks } from '../../src/world/trails/creekRocks';
import { creekStrip } from '../../src/world/trails/creekStrip';

/** Runs to the east, level for the first 20 m and then down by 1 in 10, 4 m wide. */
const points = Array.from({ length: 41 }, (_, k): CreekInfo['points'][number] => [100 + k, 200, 50 - Math.max(0, k - 20) * 0.1, 4, 0.4]);
const creek = new Creek({ id: 'made-up', points });
const at = (x: number, z: number): WaterHere | null => creek.at(x, z, {} as WaterHere);
/** A bed 0.4 m deep in the middle with banks that rise by 1 in 2. */
const ground = (x: number, z: number): number => 50 - Math.max(0, x - 120) * 0.1 - 0.4 + 0.5 * Math.max(0, Math.abs(z - 200) - 1.2);

describe('a creek', () => {
  it('has water where it runs, at its own height, and none beside it', () => {
    expect(at(110, 201)).toMatchObject({ level: 50, tx: 1, tz: 0 });
    expect(at(130.5, 199)!.level).toBeCloseTo(48.95, 6);
    expect(at(110, 203.5)).toBeNull();
    expect(at(90, 200)).toBeNull();
    expect(creek.beside(110, 205)).toBeCloseTo(Infinity);
    expect(creek.beside(110, 202.5)).toBeCloseTo(0.5, 6);
    expect(creek.near(110, 210, 9)).toBe(true);
    expect(creek.near(110, 210, 7)).toBe(false);
  });

  it('runs faster where it falls, and the clock of its water goes with that', () => {
    expect(at(140, 200)!.speed).toBeGreaterThan(2 * at(110, 200)!.speed);
    expect(creek.time[10]!).toBeGreaterThan(creek.time[40]! - creek.time[30]!);
    for (let k = 1; k < points.length; k++) expect(creek.time[k]!).toBeGreaterThan(creek.time[k - 1]!);
  });

  it('is drawn level from bank to bank, knows its depth, foams where it falls and behind stones, and has no triangles deep under the banks', () => {
    const stone = { x: 110, y: 50, z: 200, size: 0.4 } as never;
    const steps = creekStrip(creek, { x: 120, z: 200 }, ground, [stone]);
    let step = steps.next();
    while (!step.done) step = steps.next();
    const g = step.value;
    const { position, aCreek, aFlow } = g.attributes as Record<string, { count: number; getX(k: number): number; getY(k: number): number; getZ(k: number): number; getW(k: number): number }>;
    let [foamAbove, foamBelow, steep] = [0, 0, 0];
    for (let v = 0; v < position!.count; v++) {
      const [x, y, z] = [position!.getX(v) + 120, position!.getY(v), position!.getZ(v) + 200];
      expect(y).toBeCloseTo(Math.min(50, 50 - (x - 120) * 0.1), 1);
      if (x > 104 && x < 136) expect(aCreek!.getZ(v)).toBeCloseTo(y - ground(x, z), 5);
      expect([aFlow!.getX(v), aFlow!.getY(v)]).toEqual([1, 0]);
      const foam = aCreek!.getW(v);
      if (x > 110.3 && x < 111) foamBelow = Math.max(foamBelow, foam);
      if (x > 109 && x < 109.7) foamAbove = Math.max(foamAbove, foam);
      if (x > 125 && x < 135 && Math.abs(z - 200) < 1) steep = Math.max(steep, foam);
    }
    expect(foamBelow).toBeGreaterThan(foamAbove + 0.2);
    expect(steep).toBeGreaterThan(0.05);
    const index = g.index!;
    for (let t = 0; t < index.count; t += 3) {
      const deepest = Math.max(...[0, 1, 2].map((c) => aCreek!.getZ(index.getX(t + c))));
      expect(deepest).toBeGreaterThan(-0.45);
    }
    // at both ends it seeps away
    expect(aCreek!.getZ(6)).toBe(0);
    expect(aCreek!.getZ(position!.count - 7)).toBe(0);
  });

  it('has stones in its bed and along its banks, always the same ones, none of them floating, and none on a trail', () => {
    const part = { creek, from: 0, to: points.length };
    const land = (x: number, z: number) => ({ height: ground(x, z), gx: 0, gz: 0 });
    const stones = creekRocks(part, land, []);
    expect(stones.length).toBeGreaterThan(30);
    expect(creekRocks(part, land, [])).toEqual(stones);
    for (const { x, y, z, size, climb } of stones) {
      expect(Math.abs(z - 200)).toBeLessThan(2.6);
      expect(y - 0.6 * size).toBeLessThan(ground(x, z));
      expect(y + 0.6 * size).toBeGreaterThan(ground(x, z));
      expect(climb).toBe(true); // or wheels would go through what stops the body
    }
    const trail = { mayReach: () => true, locate: (x: number, z: number) => ({ s: z, d: x - 115, distance: Math.abs(x - 115) }), edge: () => 2 } as unknown as Byway;
    const beside = creekRocks(part, land, [trail]);
    expect(beside.length).toBeGreaterThan(15);
    for (const { x, size } of beside) expect(Math.abs(x - 115) - size).toBeGreaterThan(3);
  });

  it('keeps plants out of its water', () => {
    const channels = Object.fromEntries((['x', 'y', 'z'] as RoadChannel[]).map((c, k) => [c, Float32Array.from({ length: 10 }, (_, i) => (k === 0 ? i * 2 - 5000 : 0))]));
    const none = new Proxy(channels, { get: (all, name: string) => all[name] ?? new Float32Array(10) }) as never;
    const road = new RoadPath(none, 2, 2);
    const features = { guardrails: [], signs: [], buildings: [] } as unknown as Features;
    const [wet, dry] = [new Keepout(road, features, [], [creek]), new Keepout(road, features)];
    for (const keepout of [wet, dry]) keepout.enter(96, 192, 32);
    const allowed = (keepout: Keepout, x: number, z: number) => !!keepout.roadside(x, z, 0.2, {} as RoadSide);
    expect(allowed(dry, 110, 200.5)).toBe(true);
    expect(allowed(wet, 110, 200.5)).toBe(false);
    expect(allowed(wet, 110, 202.1)).toBe(false);
    expect(allowed(wet, 110, 203)).toBe(true);
  });
});
