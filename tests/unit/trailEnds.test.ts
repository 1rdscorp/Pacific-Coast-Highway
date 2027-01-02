/** Where a trail ends at a place to turn round: one can drive on over its end, whatever its length is. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Byway } from '../../src/map/Byway';
import { TrailRelief } from '../../src/map/trail/relief';
import { ROW, TrailGrid, type TrailSpot } from '../../src/map/trail/TrailGrid';
import { trailFixtures } from '../../src/physics/solidTrail';
import { createOpen4x4 } from '../../src/vehicles/Open4x4';
import { createSuv } from '../../src/vehicles/Suv';
import { drawnGround } from '../../src/world/road/drawnGround';
import { farStrip, PARTS, STRIP, tilesUnder } from '../../src/world/trails/farStrip';
import { netPatches } from '../../src/world/trails/netPatches';
import type { Patch } from '../../src/world/trails/patch';
import { CELLS, Land } from './land';
import { idle, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
let open: Byway[];
beforeAll(async () => {
  section = await TestSection.read();
  open = section.byways.filter((b) => b.net && !b.returns);
}, SETUP_MS);

/** Stands so many metres before the end, facing it. */
async function atEnd(b: Byway, before: number, make: typeof createSuv = createSuv): Promise<Rig> {
  const p = b.offset(b.length - before, 0);
  section.stream(p.x, p.z);
  return (await Rig.create(section, make)).putAt(p.x, p.y + 0.3, p.z, b.at(b.length - before).heading);
}

describe('the end of a trail that does not come back to a road', () => {
  it('has solid ground without a slot across it, and the ground says the same', async () => {
    expect(open.length).toBeGreaterThan(0);
    for (const b of open) {
      const rig = await atEnd(b, 10);
      const { x, y, z, tx, tz } = b.at(b.length);
      let [deepest, apart] = [0, 0];
      for (let d = -4; d <= 4; d += 0.5) {
        const places = Array.from({ length: 140 }, (_, k) => -2 + k * 0.05).map((on) => ({ x: x + tx * on - tz * d, z: z + tz * on + tx * d }));
        const heights = places.map((q) => rig.solidHeight(q.x, q.z, y + 20)!);
        for (const [k, q] of places.entries()) {
          deepest = Math.max(deepest, Math.min(Math.max(...heights.slice(0, k + 1)), Math.max(...heights.slice(k))) - heights[k]!);
          apart = Math.max(apart, Math.abs(rig.ctx.ground.height(q.x, q.z) - heights[k]!));
        }
      }
      report(`${b.id}: nothing behind its end lies more than ${(100 * deepest).toFixed(0)} cm deeper than what is before and behind it, and the ground is ${(1000 * apart).toFixed(0)} mm off at most`);
      expect(deepest, b.id).toBeLessThan(0.16);
      expect(apart, b.id).toBeLessThan(0.03);
    }
  });

  it('can be driven over at a walking pace with all four wheels, forwards and back again', async () => {
    for (const b of open) for (const make of [createSuv, createOpen4x4]) {
      const rig = await atEnd(b, 6, make);
      const { x, z, tx, tz } = b.at(b.length);
      const on = (): number => (rig.x - x) * tx + (rig.z - z) * tz;
      const input = idle();
      rig.car.setUp!('4H');
      let least = Infinity;
      for (const way of [1, -1]) {
        rig.car.command(way > 0 ? 'shiftUp' : 'shiftDown');
        for (let t = 0; t < 12 && on() * way < 3; t += 1 / 60) {
          input.throttle = rig.car.speed * way < 1.5 ? 0.3 : 0;
          rig.frame(1 / 60, input);
          if (Math.abs(on()) < 2) least = Math.min(least, rig.car.speed * way);
        }
        expect(on() * way, `${b.id}, ${way}`).toBeGreaterThanOrEqual(3);
        rig.run(2, { ...idle(), brake: 1 });
      }
      report(`${b.id}: never slower than ${least.toFixed(1)} m/s`);
      expect(least, `${b.id}: it is not held up`).toBeGreaterThan(0.6);
    }
  });
});

it('the end of a trail is drawn as far as its net goes, near by and from afar, and its last corners are hidden under the land', async () => {
  const land = await Land.open();
  const map = await land.section();
  for (const b of map.byways.filter(({ net, returns }) => net && !returns)) {
    const net = b.net!, from = (Math.ceil(net.count / PARTS) - 1) * STRIP;
    for (const level of [0, 1]) for (const [l, i, j] of tilesUnder(net, from, net.length, CELLS, level)) await land.tile(l, i, j);
    const near: Patch[] = [];
    for (const step of netPatches(map, net.piece(net.count - 1), net.piece(net.count - 2), null, near)) void step;
    const far = farStrip(map, net, from, (x, z) => (map.finestTile(x, z) ? land.heightAt(x, z) : null));
    const { x, z, tx, tz } = b.at(b.length);
    for (const [what, { tile, position, height }] of [['near', near[0]!], ['far', far[0]!]] as const) {
      let last = 0;
      for (let v = 0; v < position.length / 3; v++) {
        const at = { x: tile.x0 + position[v * 3]! * tile.size, z: tile.z0 + position[v * 3 + 2]! * tile.size };
        const on = (at.x - x) * tx + (at.z - z) * tz;
        expect(on).toBeLessThan(net.length - b.length + 0.01);
        if (on < net.length - b.length - 0.01) continue;
        last++;
        const over = height[v * 2 + 1]! - land.heightAt(at.x, at.z);
        expect(over, `${b.id}, ${what}`).toBeLessThan(0);
        expect(over, `${b.id}, ${what}`).toBeGreaterThan(-0.5);
      }
      expect(last, `${b.id}, ${what}: corners across the end`).toBeGreaterThan(8);
    }
  }
});

it('a trail may be of any length: all of it is solid and has a height, to the last centimetre', async () => {
  const from = open.find(({ level }) => level === 'difficult')!;
  const info = section.manifest.byways!.find(({ id }) => id === from.id)!;
  const rig = await atEnd(from, 10);
  for (const returns of [false, true]) for (const length of [1244.05, 1243.95, 1232.05, 1232.11, 1231.9, 1232, 1229.67]) {
    const trail = new Byway({ ...info, returns, road: { ...info.road, spacing: length / (from.count - 1) } }, from.ch, section.road, section.road);
    const net = new TrailGrid(trail, new TrailRelief({ rough: 0.04, obstacles: [] }, trail.length, returns), drawnGround(section as never));
    for (const fixture of trailFixtures(rig.physics, net).slice(-3)) expect(fixture.make().isValid()).toBe(true);
    for (let s = length - 9; s < net.length; s += 0.07) expect(net.sample(s, 0.3, {} as TrailSpot)!.height, `${length} at ${s}`).toBeGreaterThan(300);
    expect(net.length, 'as far as the trail itself, within half a row').toBeGreaterThan(length - ROW / 2);
    expect(net.piece(net.count - 1).rows).toBeGreaterThan(0);
  }
});
