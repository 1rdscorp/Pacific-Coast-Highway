import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FloatingOrigin } from '../../src/core/origin';
import type { MapSection, TileData } from '../../src/map/MapSection';
import { CragColliders } from '../../src/physics/CragColliders';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { addTerrainSquare } from '../../src/physics/solidGround';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { buildCrag, OUT, STEP, type CragMesh } from '../../src/world/rocks/crag';
import { Crags } from '../../src/world/rocks/Crags';
import { cutUp } from '../../src/world/rocks/pieces';
import { RELIEF, type Relief } from '../../src/world/rocks/relief';
import { kindAt, kindsOf, MOST_STOPS, writeStops } from '../../src/world/terrain/rockKinds';
import { ROCK_GLSL } from '../../src/world/terrain/rockShader';
import { Roadside } from '../../src/world/terrain/roadside';
import type { Terrain } from '../../src/world/terrain/Terrain';
import { loadRoad, manifest } from './helpers';
import { CELLS, Land } from './land';
import { relief, rockOf as shape, TestFaces } from './pretendedRock';
import { functionsOf } from './runShader';

const rockOf = (t: TileData, quarter: number, beside: Uint8Array | null): CragMesh | null => shape(t, CELLS, quarter, beside);

/** Corner `k` of a mesh as it is drawn: on the map, and the place on the smooth surface that it belongs to. */
function corner(m: CragMesh, t: TileData, quarter: number, k: number) {
  const x = t.x0 + (quarter & 1) * 64 + m.base[k * 4]! * STEP;
  const y = m.middle + m.base[k * 4 + 1]! * STEP;
  const z = t.z0 + (quarter >> 1) * 64 + m.base[k * 4 + 2]! * STEP;
  const out = m.base[k * 4 + 3]! * STEP;
  const [nx, nz] = [m.face[k * 4]! / 127, m.face[k * 4 + 1]! / 127];
  const ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
  return { x, y, z, out, at: [x + nx * out, y + ny * out, z + nz * out] as const };
}

describe('how far rock stands out', () => {
  it('stays between its limits, varies, and is the same every time', () => {
    const all = Array.from({ length: 4000 }, (_, k) => relief.out([0.4, 0.3, 0.3], k * 0.37, (k % 90) * 0.4, k * 0.11, 0.7, 0.5, 0.51));
    expect(Math.min(...all)).toBeGreaterThanOrEqual(RELIEF.least);
    expect(Math.max(...all)).toBeLessThan(OUT);
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.5);
    expect(relief.out([0, 0, 1], 5, 6, 7, 1, 0, 0)).toBe(relief.out([0, 0, 1], 5, 6, 7, 1, 0, 0));
  });
});

describe('kinds of rock', () => {
  it('go from one to the next along the coast, always as shares of one whole', async () => {
    const stops = kindsOf(manifest(), await loadRoad());
    expect(stops.length).toBeLessThanOrEqual(MOST_STOPS);
    for (let z = stops[0]!.z - 500; z < stops.at(-1)!.z + 500; z += 37) expect(kindAt(stops, z).reduce((a, b) => a + b)).toBeCloseTo(1, 6);
    expect(kindAt(stops, stops[0]!.z)[1]).toBeGreaterThan(0.4); // slabs of granite in the north
    expect(kindsOf({}, await loadRoad())).toHaveLength(1);
    const numbers = new Float32Array(MOST_STOPS * 4);
    writeStops(stops, 1024, numbers);
    expect(numbers[0]).toBeCloseTo(stops[0]!.z - 1024, 3);
    for (let k = 1; k < MOST_STOPS; k++) expect(numbers[k * 4]!).toBeGreaterThan(numbers[k * 4 - 4]!);
  });
});

describe('the edge of a rock face', () => {
  it('is a line on the ground, and not a saw with teeth as wide as the squares of the map', () => {
    // a slope of 45 degrees that is rock on the one side of a line across the squares, and sand on the other
    const [dx, dz] = [Math.cos(0.5), Math.sin(0.5)];
    const off = (x: number, z: number) => (x - 32) * dx + (z - 32) * dz;
    const wide = CELLS + 3;
    const heights = Float32Array.from({ length: wide * wide }, (_, k) => 60 + (k % wide));
    const ground = new Uint8Array((CELLS + 1) ** 2 * 4).map((_, k) => {
      const at = Math.floor(k / 4);
      const rock = off(at % (CELLS + 1), Math.floor(at / (CELLS + 1))) > 0;
      return k % 4 === (rock ? 0 : 1) ? 255 : 0;
    });
    const sky = new Uint8Array(ground.length).fill(255);
    // the same rock everywhere: what is left of teeth comes from the squares
    const even = { out: () => 0.5 } as unknown as Relief;
    const m = buildCrag({ cells: CELLS, quarter: 0, x0: 0, z0: 0, heights, ground, sky, beside: null }, even, () => [1, 0, 0])!;
    const at = (k: number) => [m.base[k * 4]! * STEP, m.base[k * 4 + 2]! * STEP, m.base[k * 4 + 3]! * STEP] as const;
    const edge: number[] = [];
    for (let t = 0; t < m.fineCount; t += 3) {
      for (const [p, q] of [[0, 1], [1, 2], [2, 0]] as const) {
        const [a, b] = [at(m.index[t + p]!), at(m.index[t + q]!)];
        if (a[2] > 0 === b[2] > 0) continue;
        const way = a[2] / (a[2] - b[2]); // to where rock dives into the ground
        edge.push(off(a[0] + (b[0] - a[0]) * way, a[1] + (b[1] - a[1]) * way));
      }
    }
    expect(edge.length).toBeGreaterThan(100);
    const middle = edge.reduce((a, b) => a + b) / edge.length;
    const teeth = Math.sqrt(edge.reduce((sum, v) => sum + (v - middle) ** 2, 0) / edge.length);
    expect(middle, 'metres from where the map says').toBeGreaterThan(-0.5);
    expect(teeth, 'metres to each side').toBeLessThan(0.15);
  });
});

describe('rock faces on the real map', () => {
  let land: Land;
  let section: MapSection;
  let side: Roadside;
  beforeAll(async () => {
    land = await Land.open();
    section = await land.section();
    side = new Roadside(section.road);
  });
  const tileAt = async (s: number) => {
    const { x, z } = section.road.at(s);
    const tile = await land.tile(0, Math.floor(x / CELLS), Math.floor(z / CELLS));
    return { tile, beside: side.mark(tile, CELLS, true) };
  };

  it('stand in front of the ground, face outwards, and come in two levels of detail', async () => {
    const { tile, beside } = await tileAt(9310);
    const m = rockOf(tile, 2, beside)!;
    const count = m.base.length / 4;
    expect(m.fineCount / 3).toBeGreaterThan(20000);
    expect((m.index.length - m.fineCount) / 3).toBeLessThan(m.fineCount / 3 / 2.5);
    let largest = 0;
    for (const k of m.index) largest = Math.max(largest, k);
    expect(largest).toBe(count - 1);
    // the coarse level gets by with the first corners
    let last = 0;
    for (let k = m.fineCount; k < m.index.length; k++) last = Math.max(last, m.index[k]!);
    expect(last).toBeLessThan(count / 2);
    let turned = 0;
    for (let t = 0; t < m.fineCount; t += 3) {
      const [a, b, c] = [0, 1, 2].map((q) => corner(m, tile, 2, m.index[t + q]!)) as [ReturnType<typeof corner>, ReturnType<typeof corner>, ReturnType<typeof corner>];
      expect(a.out).toBeGreaterThan(-0.11);
      expect(a.out).toBeLessThanOrEqual(OUT);
      const [u, v] = [b.at.map((q, k) => q - a.at[k]!), c.at.map((q, k) => q - a.at[k]!)] as [number[], number[]];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const k = m.index[t]! * 4;
      if (n[0]! * m.normal[k]! + n[1]! * m.normal[k + 1]! + n[2]! * m.normal[k + 2]! < 0) turned++;
    }
    expect(turned / (m.fineCount / 3)).toBeLessThan(0.01);
  });

  it('neighbouring quarters meet, on one tile and across the border of two', async () => {
    const { tile, beside } = await tileAt(9310);
    const places = (m: CragMesh, t: TileData, quarter: number, x: number) => {
      const found = new Map<string, readonly number[]>();
      for (let k = 0; k < m.base.length / 4; k++) {
        const c = corner(m, t, quarter, k);
        if (Math.abs(c.x - x) < STEP / 2) found.set(`${c.y.toFixed(2)} ${c.z.toFixed(2)}`, c.at);
      }
      return found;
    };
    const next = await land.tile(0, tile.i + 1, tile.j);
    let met = 0;
    for (const quarter of [0, 2]) {
      const pairs = [
        [rockOf(tile, quarter, beside), tile, quarter, rockOf(tile, quarter + 1, beside), tile, quarter + 1, tile.x0 + 64],
        [rockOf(tile, quarter + 1, beside), tile, quarter + 1, rockOf(next, quarter, side.mark(next, CELLS, true)), next, quarter, next.x0],
      ] as const;
      for (const [a, ta, qa, b, tb, qb, x] of pairs) {
        if (!a || !b) continue;
        const [one, other] = [places(a, ta, qa, x), places(b, tb, qb, x)];
        for (const [key, at] of one) {
          const same = other.get(key);
          if (!same) continue;
          expect(Math.hypot(...at.map((v, k) => v - same[k]!)), `corner ${key} at x ${x}`).toBeLessThan(0.02);
          met++;
        }
      }
    }
    expect(met).toBeGreaterThan(40);
  });

  it('keep off the road and its shoulders all along the route', async () => {
    const { road } = section;
    let corners = 0;
    for (let s = 300; s < road.length; s += 590) {
      const { tile, beside } = await tileAt(s);
      for (let quarter = 0; quarter < 4; quarter++) {
        const m = rockOf(tile, quarter, beside);
        if (!m) continue;
        for (let k = 0; k < m.base.length / 4; k += 3) {
          const c = corner(m, tile, quarter, k);
          if (c.out <= 0) continue;
          corners++;
          const at = road.locate(c.at[0], c.at[2], 20);
          if (!at || road.isBridge(at.s)) continue;
          expect(Math.abs(at.d) - road.edge(at.s, at.d), `rock at s ${at.s.toFixed(0)}, d ${at.d.toFixed(1)}`).toBeGreaterThan(0.6);
        }
      }
    }
    expect(corners).toBeGreaterThan(100000);
  });

  it('show their pictures as they are, also on the flanks of ribs, which face another way than the wall', async () => {
    const { lookedAtFrom, pointOfCompass, sharesOf } = functionsOf(ROCK_GLSL);
    /** So many times longer than it is the picture looks on rock that faces `up` and is looked at from this side; of several pictures, each by what it adds. */
    const drawnOut = (from: number, up: number[]): number => {
      const shares = (sharesOf!(from, up) as number[]).map((share) => share * share);
      const across = [0, 1].map((k) => ((Math.floor(from) + k) * Math.PI) / 4).map((way) => up[0]! * Math.cos(way) + up[2]! * Math.sin(way));
      return [...across, up[1]!].reduce((sum, towards, k) => sum + shares[k]! / Math.max(Math.abs(towards), 1e-3), 0) / shares.reduce((a, b) => a + b);
    };
    const [now, byTheWall]: [number[], number[]] = [[], []];
    for (const s of [3800, 6700, 9310]) {
      const { tile, beside } = await tileAt(s);
      for (const quarter of [0, 1, 2, 3]) {
        const m = rockOf(tile, quarter, beside);
        for (let k = 0; m && k < m.base.length / 4; k += 11) {
          if (m.base[k * 4 + 3]! <= 0) continue; // under the ground
          const up = [0, 1, 2].map((q) => m.normal[k * 4 + q]! / 127);
          const [x, z] = [m.face[k * 4]! / 127, m.face[k * 4 + 1]! / 127];
          const face = [x, Math.sqrt(Math.max(0, 1 - x * x - z * z)), z];
          now.push(drawnOut(lookedAtFrom!(up, face) as number, up));
          byTheWall.push(drawnOut(pointOfCompass!(face) as number, up));
        }
      }
    }
    expect(now.length).toBeGreaterThan(5000);
    const share = (all: number[]) => all.filter((times) => times > 2).length / all.length;
    expect(share(now), 'of the rock, more than twice').toBeLessThan(0.005);
    expect(share(byTheWall), 'if only the wall counted').toBeGreaterThan(0.03);
  });

  it('go to the physics as the very triangles that are drawn close to the camera, in small pieces', async () => {
    const { tile, beside } = await tileAt(9310);
    const m = rockOf(tile, 2, beside)!;
    const [x0, z0] = [tile.x0, tile.z0 + 64];
    const name = (corners: (readonly number[])[]) => corners.map((c) => c.map((v) => v.toFixed(2)).join()).join(' ');
    const drawn = new Map<string, number>();
    for (let t = 0; t < m.fineCount; t += 3) {
      const key = name([0, 1, 2].map((q) => corner(m, tile, 2, m.index[t + q]!).at));
      drawn.set(key, (drawn.get(key) ?? 0) + 1);
    }
    const { middle, pieces } = cutUp(m);
    expect(pieces.length).toBeGreaterThan(100);
    for (const { place, index, low, high } of pieces) {
      expect(index.length / 3).toBeLessThan(600); // they are made solid while one drives
      const at = (k: number) => [x0 + place[k * 3]!, middle + place[k * 3 + 1]!, z0 + place[k * 3 + 2]!];
      for (let t = 0; t < index.length; t += 3) {
        const key = name([0, 1, 2].map((q) => at(index[t + q]!)));
        const left = drawn.get(key);
        if (!left) throw new Error(`nobody draws a triangle at ${key}`);
        if (left === 1) drawn.delete(key);
        else drawn.set(key, left - 1);
      }
      for (const axis of [0, 1, 2] as const) {
        const all = place.filter((_, k) => k % 3 === axis);
        expect([low[axis], high[axis]]).toEqual([Math.min(...all), Math.max(...all)]);
      }
      expect(Math.max(high[0] - low[0], high[2] - low[2]), 'metres across').toBeLessThan(7);
    }
    expect(drawn.size, 'triangles that are left out').toBe(0);
  });

  it('are solid where they are drawn, as high as a truck and around every part of a vehicle, and let go of behind it', async () => {
    const { road } = section;
    const from = road.at(9322);
    const origin = new FloatingOrigin();
    origin.focus(from.x, from.z);
    const [physics, picture] = [await PhysicsWorld.create(origin), await PhysicsWorld.create(origin)];
    const { tile, beside } = await tileAt(9322);
    addTerrainSquare(physics, tile, CELLS, tile.x0, tile.z0, { x: new Int32Array(0), z: new Int32Array(0), y: new Float32Array(0) });
    for (const quarter of [0, 1, 2, 3]) {
      const m = rockOf(tile, quarter, beside);
      if (!m) continue;
      const seen = Float32Array.from({ length: (m.base.length / 4) * 3 }, (_, k) => corner(m, tile, quarter, Math.floor(k / 3)).at[k % 3]! - [origin.x, 0, origin.z][k % 3]!);
      picture.world.createCollider(RAPIER.ColliderDesc.trimesh(seen, Uint32Array.from(m.index.subarray(0, m.fineCount))), picture.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
    }
    const solid = new CragColliders(physics, origin, new TestFaces(section));
    const bodyAt = (s: number) => {
      const { x, y, z } = road.offset(s, -2);
      const object = new THREE.Object3D();
      object.position.set(origin.toLocalX(x), y + 1, origin.toLocalZ(z));
      return { object };
    };
    const triangles = () => {
      let sum = 0;
      physics.world.forEachCollider((c) => (sum += (c.indices()?.length ?? 0) / 3));
      return sum;
    };
    /** How far drawn rock stands in front of what is solid, seen from the edge of the gravel, for all places where one looks at rock near `s`. */
    const inFront = (s: number): number[] => {
      const found: number[] = [];
      for (const [k, up] of [0.3, 0.7, 1.2, 2, 3, 4].entries()) {
        for (let on = -8 + 0.2 * k; on <= 8; on += 1) {
          const [p, t] = [road.offset(s + on, -road.edge(s + on, -1)), road.at(s + on)];
          const ray = new RAPIER.Ray({ x: origin.toLocalX(p.x), y: p.y + up, z: origin.toLocalZ(p.z) }, { x: t.tz, y: 0, z: -t.tx });
          const see = picture.world.castRay(ray, 9, true);
          if (see) found.push((physics.world.castRay(ray, 30, true, undefined, COLLIDES.wheels)?.timeOfImpact ?? 30) - see.timeOfImpact);
        }
      }
      return found;
    };
    for (const w of [physics, picture]) w.step();
    const soft = inFront(9322);
    expect(soft.length).toBeGreaterThan(40);
    expect(Math.max(...soft), 'the smooth land alone would let a car into the rock').toBeGreaterThan(0.6);

    const [car, tractor, trailer] = [bodyAt(9322), bodyAt(9335), bodyAt(9322)];
    let before = 0;
    let updates = 0;
    for (let calm = 0; calm < 30; updates++) {
      solid.update([car]);
      const now = triangles();
      expect(now - before, 'triangles made solid at once').toBeLessThan(600);
      calm = now === before ? calm + 1 : 0;
      before = now;
    }
    expect(updates).toBeLessThan(120);
    physics.step();
    expect(Math.max(...inFront(9322))).toBeLessThan(0.03);

    // the trailer still stands there when the tractor has gone on
    for (let k = 0; k < 60; k++) solid.update([tractor, trailer]);
    physics.step();
    expect(Math.max(...inFront(9322))).toBeLessThan(0.03);
    expect(Math.max(...inFront(9335))).toBeLessThan(0.03);

    car.object.position.x += 1e5;
    solid.update([car]);
    physics.step();
    expect(triangles(), 'nothing but the smooth land is left').toBe(0);
    for (const w of [physics, picture]) w.dispose();
  });
});

describe('the worker that makes the faces', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** One piece of land around the camera, and a worker that never answers. `relief` lets the picture arrive that it needs. */
  const start = () => {
    const asked: object[] = [];
    let worker = {} as { onerror(e: object): void };
    vi.stubGlobal('Worker', class {
      constructor() { worker = this as unknown as typeof worker; }
      postMessage(what: object): void { asked.push(what); }
      terminate(): void {}
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let relief = (_: object): void => {};
    const land = { x0: 0, z0: 0, i: 0, j: 0, min: 0, max: 20, attributes: {} } as unknown as TileData;
    const ctx = {
      root: new THREE.Group(), graphics: { shadows: null }, textures: { bitmap: () => new Promise((done) => { relief = done; }) },
      section: { events: { on: () => () => {} }, manifest: { terrain: { cells: 128 } }, tile: (_: number, i: number, j: number) => (i || j ? null : land) },
    } as unknown as WorldContext;
    const terrain = { rocks: [], style: { kind: 'full', uniforms: {} }, uniformsOf: () => ({}), gravelOf: () => null } as unknown as Terrain;
    const crags = new Crags(ctx, terrain, { fine: 100, coarse: 300 });
    return {
      crags, asked, fails: () => worker.onerror({ message: 'gone' }),
      arrives: async () => { relief({ close: () => {} }); await new Promise((r) => { setTimeout(r); }); crags.update({ x: 64, y: 10, z: 64 } as ViewInfo); },
    };
  };

  it('is waited for as long as it works', async () => {
    const { crags, asked, arrives } = start();
    await arrives();
    expect([asked.length, crags.missing, crags.left]).toEqual([3, true, 4]); // the relief and two pieces of land, of four
  });

  it('is not waited for when it fails, neither before the relief arrives nor after', async () => {
    for (const early of [true, false]) {
      const { crags, fails, arrives } = start();
      if (early) fails();
      await arrives();
      if (!early) fails();
      expect([crags.missing, crags.left]).toEqual([false, 0]);
      crags.dispose();
    }
  });
});
