import type { RoadPath } from '../../src/map/RoadPath';
import { beforeEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { random } from '../../src/core/math';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import { bareBeside } from '../../src/map/roadEdge';
import type { PackInfo } from '../../src/map/types';
import { GRAVEL } from '../../src/map/vergeShape';
import { idle, LANE, LONG_MS, report, Rig, SETUP_MS, TestSection } from './physicsRig';

const RIDE = PHYSICS.sedan.centerOfMassHeight;
let map: TestSection;
beforeAll(async () => { map = await TestSection.read(); }, SETUP_MS);
beforeEach(() => { for (const p of [...map.loaded]) map.drop(p); });

/** Makes everything in range solid, not just the ground next to the car. */
function finish(rig: Rig): void {
  for (let k = 0; k < 400; k++) rig.colliders.update(rig.x, rig.z);
  rig.physics.step();
}
const count = () => new Map<string, number>();
const packs = (ring: PackInfo['ring']) => map.manifest.terrain.packs.filter((p) => p.ring === ring);

/** How far a place lies outside the gravel of a road, metres. */
const beyond = (road: RoadPath, x: number, z: number): number => {
  const at = road.locate(x, z);
  return at ? Math.abs(at.d) - road.edge(at.s, at.d) : 99;
};

describe('solid ground', () => {
  it('feels like what one sees beside the asphalt: gravel where people stop, and else a strip of dirt and then grass', () => {
    map.loadAll();
    const ground = new Ground(map as unknown as MapSection);
    const { road } = map;
    const seen = { stops: { shoulder: count(), near: count(), past: count() }, grown: { strip: count(), shoulder: count(), near: count(), past: count() } };
    const add = (list: Map<string, number>, s: number, d: number) => {
      const p = road.offset(s, d);
      const { surface } = ground.sample(p.x, p.z)!;
      list.set(surface, (list.get(surface) ?? 0) + 1);
    };
    for (let s = 40; s < road.length - 40; s += 25) {
      if (road.isBridge(s)) continue;
      for (const side of [-1, 1]) {
        const [paved, edge] = [road.value(side < 0 ? 'paved_l' : 'paved_r', s), road.edge(s, side)];
        if (road.value(side < 0 ? 'hard_l' : 'hard_r', s) > 0) continue; // asphalt all the way
        const bare = bareBeside(road, s, side);
        if (Math.abs(bare - 0.5) < 0.05) continue;
        const { shoulder, near, past } = bare > 0.5 ? seen.stops : seen.grown;
        if (bare < 0.5) add(seen.grown.strip, s, side * (paved + 0.2));
        if (edge > paved + 0.7) add(shoulder, s, side * (edge - 0.1));
        add(near, s, side * (edge + 0.9));
        add(past, s, side * (edge + GRAVEL.edge + 0.1));
      }
    }
    const share = (list: Map<string, number>, surface: string) => (list.get(surface) ?? 0) / [...list.values()].reduce((a, b) => a + b, 0);
    const told = (all: Record<string, Map<string, number>>) => Object.entries(all).map(([where, list]) => `${where} ${JSON.stringify(Object.fromEntries(list))}`).join(', ');
    report(`where people stop: ${told(seen.stops)}; where plants grow up to the asphalt: ${told(seen.grown)}`);
    for (const list of [seen.stops.shoulder, seen.stops.near]) expect(share(list, 'gravel')).toBeGreaterThan(0.98);
    expect(share(seen.grown.strip, 'dirt')).toBeGreaterThan(0.98);
    for (const list of [seen.grown.shoulder, seen.grown.near]) expect(share(list, 'grass')).toBeGreaterThan(0.98);
    for (const list of [seen.stops.past, seen.grown.past]) expect(share(list, 'gravel')).toBeLessThan(0.02);
    expect(Math.min(...[seen.stops, seen.grown].flatMap((all) => Object.values(all).map((list) => [...list.values()].reduce((a, b) => a + b, 0)))), 'places').toBeGreaterThan(100);
  });

  it('has the same height whether only that is asked for or everything', () => {
    map.loadAll();
    const ground = new Ground(map as unknown as MapSection);
    const { road } = map;
    const rnd = random(3);
    let [onRoad, onDeck, underDeck, beside] = [0, 0, 0, 0];
    for (let s = 2; s < road.length; s += 3.7) {
      const deck = road.isBridge(s);
      const p = road.offset(s, (rnd() - 0.5) * (rnd() < 0.5 ? 16 : 80));
      for (const y of [Infinity, p.y + 1, p.y - 1, p.y - 12]) {
        const all = ground.sample(p.x, p.z, y);
        expect(ground.height(p.x, p.z, y), `at ${s}, from ${y}`).toBe(all?.height ?? 0);
        if (all?.bridge) onDeck++;
        else if (all?.onRoad) onRoad++;
        else if (deck && y < p.y - 5) underDeck++;
        else beside++;
      }
    }
    for (const count of [onRoad, onDeck, underDeck, beside]) expect(count).toBeGreaterThan(100);
  });

  it('is exactly the ground the rest of the game knows, on and off the road', async () => {
    map.loadAll();
    const rig = await Rig.create(map);
    const { road, ctx } = rig;
    const rnd = random(11);
    let checked = 0;
    for (const s of [900, 5380, 7300, 10180, 13300, 15150, 17290, 18650, 21500]) {
      rig.put(s, LANE);
      finish(rig);
      let onRoad = 0;
      let offRoad = 0;
      for (let k = 0; k < 1500; k++) {
        const x = rig.x + (rnd() - 0.5) * 420;
        const z = rig.z + (rnd() - 0.5) * 420;
        const g = ctx.ground.sample(x, z, Infinity)!;
        const solid = rig.solidHeight(x, z, g.height + 30)!;
        const past = beyond(road, x, z);
        const small = Math.min(...map.byways.map((byway) => beyond(byway, x, z)));
        if (past < 0) onRoad = Math.max(onRoad, Math.abs(solid - g.height));
        else if (Math.min(past, small) > 2.2) offRoad = Math.max(offRoad, Math.abs(solid - g.height));
        checked++;
      }
      expect(onRoad, `road near s ${s}`).toBeLessThan(0.02);
      expect(offRoad, `terrain near s ${s}`).toBeLessThan(0.02);
    }
    expect(checked).toBeGreaterThan(10000);
  }, LONG_MS);

  it('is the same along the smaller roads, but for a few centimetres where they leave the highway', async () => {
    map.loadAll();
    const rig = await Rig.create(map);
    const { road, ctx } = rig;
    const rnd = random(12);
    for (const byway of map.byways) {
      for (const s of [20, byway.length * 0.35, byway.length * 0.7]) {
        const p = byway.at(s);
        rig.putAt(p.x, byway.height(s, 0), p.z, p.heading, 0);
        finish(rig);
        const worst = { mouth: 0, road: 0, land: 0 };
        const wide = byway.net ? 33 : 60; // the fine net of a trail is solid close to the vehicle only
        for (let k = 0; k < 1500; k++) {
          const x = p.x + (rnd() - 0.5) * wide;
          const z = p.z + (rnd() - 0.5) * wide;
          const g = ctx.ground.sample(x, z, Infinity)!;
          const off = Math.abs(rig.solidHeight(x, z, g.height + 30)! - g.height);
          const at = byway.locate(x, z);
          const on = at !== null && beyond(byway, x, z) < 0 && at.s > 0.5 && at.s < byway.length - 0.5;
          const others = Math.min(beyond(road, x, z), ...map.byways.filter((b) => b !== byway).map((b) => beyond(b, x, z)));
          if (on) worst[others < 12 ? 'mouth' : 'road'] = Math.max(worst[others < 12 ? 'mouth' : 'road'], off);
          else if (Math.min(others, beyond(byway, x, z)) > 2.2) worst.land = Math.max(worst.land, off);
        }
        const where = `${byway.id} near ${s.toFixed(0)}`;
        expect(worst.mouth, `${where}: mouth`).toBeLessThan(0.12);
        expect(worst.road, `${where}: road`).toBeLessThan(0.02);
        expect(worst.land, `${where}: land`).toBeLessThan(0.02);
      }
    }
  }, LONG_MS);

  it('waits for the detailed terrain instead of letting coarse hills stick up through the road', async () => {
    map.load(...packs('base'));
    const rig = await Rig.create(map);
    const p = map.road.offset(9302, LANE); // the coarsest terrain is 12 m above the road here
    rig.origin.focus(p.x, p.z);
    rig.car.place(p.x, p.y, p.z, map.road.at(9302).heading);
    let solid = true;
    for (let k = 0; k < 60; k++) solid = rig.colliders.update(p.x, p.z);
    rig.physics.step();
    expect(solid).toBe(false);
    expect(Math.abs(rig.solidHeight(p.x, p.z, p.y + 40)! - p.y)).toBeLessThan(0.02);
    map.load(...packs('mid'), ...packs('near'));
    for (let k = 0; k < 200 && !solid; k++) solid = rig.colliders.update(p.x, p.z);
    expect(solid).toBe(true);
  });

  it('does not keep the player waiting for ever when a download fails', async () => {
    map.load(...packs('base'), ...packs('mid'));
    const rig = await Rig.create(map);
    const p = map.road.offset(9302, LANE);
    const clock = vi.spyOn(performance, 'now');
    let now = 1000;
    clock.mockImplementation(() => now);
    let solid = false;
    for (; now < 60000 && !solid; now += 16) solid = rig.colliders.update(p.x, p.z);
    clock.mockRestore();
    expect(now).toBeGreaterThan(8000);
    expect(now).toBeLessThan(20000);
  });

  it('swaps coarse squares for fine ones under a moving car without a bump, and never overlaps them', async () => {
    map.load(...packs('base'), ...packs('mid'));
    const rig = await Rig.create(map);
    const { road } = rig;
    const s0 = 16900;
    const p = road.offset(s0, LANE);
    rig.origin.focus(p.x, p.z);
    rig.car.place(p.x, p.y, p.z, road.at(s0).heading, 18);
    for (let k = 0; k < 400; k++) rig.colliders.update(p.x, p.z);
    rig.physics.step();
    rig.car.place(p.x, p.y, p.z, road.at(s0).heading, 18);
    const beside = road.offset(s0 + 90, 40);
    const coarse = rig.solidHeight(beside.x, beside.z, beside.y + 200)!;
    let climb = 0;
    let jolt = 0;
    let ticks = 0;
    rig.onTick = () => {
      const v = rig.body.linvel().y;
      if (++ticks > 30) jolt = Math.max(jolt, (Math.abs(v - climb) * PHYSICS.world.ticksPerSecond) / PHYSICS.world.gravity);
      climb = v;
      expect(rig.car.wheelsDown).toBe(4);
    };
    const input = idle();
    for (let k = 0; k < 240; k++) {
      if (k === 90) map.load(...packs('near'));
      rig.autodrive(1 / 60, input);
    }
    rig.onTick = null;
    finish(rig);
    const fine = rig.solidHeight(beside.x, beside.z, beside.y + 200)!;
    expect(jolt).toBeLessThan(0.3);
    expect(Math.abs(fine - rig.ctx.ground.terrain(beside.x, beside.z)!.height)).toBeLessThan(0.02);
    expect(Math.abs(fine - coarse)).toBeGreaterThan(0.05); // it really did change
  });

  it('keeps holding the car when the land around it goes away with a camera that flies off, and when it comes back', async () => {
    map.loadAll();
    const rig = await Rig.create(map);
    rig.put(20000, LANE);
    finish(rig);
    const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 20000); // so long it takes to fly there
    for (const p of [...packs('near'), ...packs('mid')]) map.drop(p);
    const { x, z } = rig.road.offset(20000, LANE);
    const beside = rig.road.offset(20000, 25);
    const [y, solid] = [rig.solidHeight(beside.x, beside.z, 500), rig.colliders.update(x, z)];
    clock.mockRestore();
    expect(solid, 'the car could be put back into its lane at once, as when the picture quality changes').toBe(true);
    let lowest = Infinity;
    let wheels = 4;
    rig.onTick = () => {
      const at = rig.road.locate(rig.x, rig.z)!;
      lowest = Math.min(lowest, rig.y - RIDE - rig.road.height(at.s, at.d));
      wheels = Math.min(wheels, rig.car.wheelsDown);
    };
    const input = idle();
    for (let k = 0; k < 120; k++) {
      if (k === 60) map.loadAll();
      rig.autodrive(1 / 60, input);
      if (k === 59) expect(rig.solidHeight(beside.x, beside.z, 500), 'the hillside is as it was').toBe(y);
    }
    expect(lowest).toBeGreaterThan(-0.03);
    expect(wheels).toBe(4);
  });

  it('lets go of ground far behind, so the world does not fill up on a long drive', async () => {
    map.loadAll();
    const rig = await Rig.create(map);
    const count = () => rig.physics.world.bodies.len();
    rig.put(3000, LANE);
    finish(rig);
    const before = count();
    for (const s of [6000, 9000, 12000, 15000, 18000, 21000, 3000]) { rig.put(s, LANE); finish(rig); }
    report(`${before} solid pieces around the car`);
    expect(before).toBeLessThan(140);
    expect(Math.abs(count() - before)).toBeLessThan(12);
  });
});

describe('the floating origin', () => {
  it('jumps without the car noticing', async () => {
    map.loadAll();
    const drive = async (jumps: boolean) => {
      const rig = await Rig.create(map);
      rig.put(19400, LANE, 0, 20);
      const track: number[][] = [];
      let wheels = 4;
      const body = rig.body;
      rig.onTick = () => {
        const t = body.translation();
        track.push([rig.physics.toMapX(t.x), t.y, rig.physics.toMapZ(t.z), body.linvel().y]);
        wheels = Math.min(wheels, rig.car.wheelsDown);
      };
      const input = idle();
      let shifts = 0;
      rig.origin.events.on('shift', () => { shifts++; });
      for (let k = 0; k < 600; k++) {
        rig.autodrive(1 / 60, input);
        if (jumps && k % 40 === 39) {
          const [x, z] = [rig.x, rig.z];
          const n = Math.floor(k / 40);
          rig.origin.focus(x + ((n % 3) - 1) * 1024, z + (n % 2) * 1024, true);
          rig.car.present(rig.alpha, 0);
          expect(Math.hypot(rig.x - x, rig.z - z)).toBeLessThan(0.001); // the picture does not jump either
        }
      }
      return { track, wheels, shifts };
    };
    const calm = await drive(false);
    const busy = await drive(true);
    expect(busy.shifts).toBeGreaterThan(8);
    expect(busy.wheels).toBe(4);
    let height = 0;
    let climb = 0;
    calm.track.forEach((a, k) => {
      height = Math.max(height, Math.abs(a[1]! - busy.track[k]![1]!));
      climb = Math.max(climb, Math.abs(a[3]! - busy.track[k]![3]!));
    });
    report(`${busy.shifts} origin jumps: height differs by ${(height * 1000).toFixed(2)} mm, vertical speed by ${(climb * 1000).toFixed(1)} mm/s`);
    expect(height).toBeLessThan(0.002);
    expect(climb).toBeLessThan(0.01);
  });
});
