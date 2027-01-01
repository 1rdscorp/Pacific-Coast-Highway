import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import type { RoadPath } from '../../src/map/RoadPath';
import { sampleTile } from '../../src/map/tileMesh';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { deckDistance } from '../../src/world/road/decks';
import { Ground } from '../../src/map/Ground';
import { drawnGround } from '../../src/world/road/drawnGround';
import { Road } from '../../src/world/road/Road';
import { LOOK } from '../../src/world/road/roadLook';
import { buildRoadStrip, type RoadStrip } from '../../src/world/road/RoadMesher';
import type { Terrain } from '../../src/world/terrain/Terrain';
import { features, finestTerrain, loadRoad } from './helpers';

const PIECE = 128;
const CELLS = 128;

interface Point { x: number; y: number; z: number; d: number; out: number; deck: number }

/** Three points inside every triangle, in map coordinates. */
function* pointsOn(strip: RoadStrip): Generator<Point> {
  const { position: P, road: R, flags: F, index, origin } = strip;
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [index[k]!, index[k + 1]!, index[k + 2]!];
    for (const [u, v] of [[1 / 3, 1 / 3], [0.45, 0.45], [0.1, 0.45]] as const) {
      const at = (A: Float32Array, size: number, n: number) => A[a * size + n]! * (1 - u - v) + A[b * size + n]! * u + A[c * size + n]! * v;
      yield { x: at(P, 3, 0) + origin.x, y: at(P, 3, 1), z: at(P, 3, 2) + origin.z, d: at(R, 4, 0), out: at(F, 4, 2), deck: at(F, 4, 3) };
    }
  }
}

/** Largest error of the drivable part against RoadPath: height, and sideways against the painted position. */
function errors(road: RoadPath, build: (s0: number) => RoadStrip): { height: number; sideways: number } {
  let height = 0;
  let sideways = 0;
  for (let s0 = 0; s0 + PIECE < road.length; s0 += PIECE) {
    for (const q of pointsOn(build(s0))) {
      if (q.out > 0) continue;
      const at = road.locate(q.x, q.z)!;
      if (at.s < 1 || at.s > road.length - 1) continue; // the road stops there, so there is nothing to compare with
      height = Math.max(height, Math.abs(q.y - road.height(at.s, at.d)));
      sideways = Math.max(sideways, Math.abs(q.d - at.d));
    }
  }
  return { height, sideways };
}

describe('road surface mesh', () => {
  it('close up, matches road.height() within 2 cm and puts the paint within 2 cm sideways', async () => {
    const road = await loadRoad();
    const ground = drawnGround(await finestTerrain());
    const e = errors(road, (s0) => buildRoadStrip(road, s0, s0 + PIECE, 1, { ground }));
    expect(e.height).toBeLessThan(0.02);
    expect(e.sideways).toBeLessThan(0.02);
  });

  it('as used by the physics engine, matches road.height() within 2 cm', async () => {
    const road = await loadRoad();
    expect(errors(road, (s0) => buildRoadStrip(road, s0, s0 + PIECE, 2)).height).toBeLessThan(0.02);
  });

  it('faces up everywhere and keeps its 13 columns in order from left to right', async () => {
    const road = await loadRoad();
    const m = buildRoadStrip(road, 5120, 5120 + PIECE, 2);
    expect(m.across).toBe(13);
    expect(m.position.length / 3).toBe(13 * (PIECE / 2 + 1));
    for (let c = 1; c < m.across; c++) expect(m.road[c * 4]!).toBeGreaterThan(m.road[(c - 1) * 4]!);
    const P = m.position;
    for (let k = 0; k < m.index.length; k += 3) {
      const [a, b, c] = [m.index[k]! * 3, m.index[k + 1]! * 3, m.index[k + 2]! * 3];
      const up = (P[b + 2]! - P[a + 2]!) * (P[c]! - P[a]!) - (P[b]! - P[a]!) * (P[c + 2]! - P[a + 2]!);
      expect(up).toBeGreaterThanOrEqual(0);
    }
  });

  it('joins neighbouring pieces without a crack or a change of light', async () => {
    const road = await loadRoad();
    const ground = drawnGround(await finestTerrain());
    for (let s = PIECE; s + PIECE < road.length; s += PIECE) {
      const one = buildRoadStrip(road, s - PIECE, s, 1, { ground });
      const two = buildRoadStrip(road, s, s + PIECE, 1, { ground });
      const last = one.position.length - one.across * 3;
      for (let k = 0; k < one.across * 3; k += 3) {
        const gap = Math.hypot(
          one.position[last + k]! + one.origin.x - two.position[k]! - two.origin.x, one.position[last + k + 1]! - two.position[k + 1]!,
          one.position[last + k + 2]! + one.origin.z - two.position[k + 2]! - two.origin.z,
        );
        expect(gap, `at ${s}`).toBeLessThan(0.001);
        for (let n = 0; n < 3; n++) expect(Math.abs(one.normal[last + k + n]! - two.normal[k + n]!), `light at ${s}`).toBeLessThan(0.001);
      }
    }
  });

  it('covers the trench beside the road: no terrain pokes through the verge', async () => {
    const road = await loadRoad();
    const section = await finestTerrain();
    const ground = drawnGround(section);
    let checked = 0;
    let through = 0;
    let worst = 0;
    for (let s0 = 0; s0 + PIECE < road.length; s0 += PIECE) {
      for (const q of pointsOn(buildRoadStrip(road, s0, s0 + PIECE, 1, { ground }))) {
        if (q.out <= 0 || q.deck > 0) continue;
        const h = ground(q.x, q.z);
        if (h === null) continue;
        checked++;
        if (h > q.y) through++;
        worst = Math.max(worst, h - q.y);
      }
    }
    expect(checked).toBeGreaterThan(100000);
    expect(through / checked).toBeLessThan(0.005);
    expect(worst).toBeLessThan(0.15); // a stray triangle corner at the faded outer rim
  });

  it('lies where Ground.sample() says, so plants and shadows beside the road lie on it', async () => {
    const road = await loadRoad();
    const section = await finestTerrain();
    const drawn = drawnGround(section);
    const ground = new Ground(Object.assign(section, { road, byways: [], creeks: [], finestTile: (x: number, z: number) => section.tile(0, Math.floor(x / CELLS), Math.floor(z / CELLS)) }));
    let checked = 0;
    let off = 0;
    let high = 0;
    for (let s0 = 0; s0 + PIECE < road.length; s0 += PIECE) {
      for (const q of pointsOn(buildRoadStrip(road, s0, s0 + PIECE, 1, { ground: drawn }))) {
        const h = drawn(q.x, q.z);
        const at = road.locate(q.x, q.z);
        if (h === null || !at || road.isBridge(at.s) || q.out <= 0 || q.out > road.verge - 0.05 || q.deck > 0) continue;
        const above = ground.sample(q.x, q.z)!.height - Math.max(q.y, h);
        checked++;
        if (Math.abs(above) > 0.08) off++; // the mesh is raised a little over bumps between its corners
        if (above > 0.12) high++;
      }
    }
    expect(checked).toBeGreaterThan(100000);
    expect(off / checked).toBeLessThan(0.02);
    expect(high / checked).toBeLessThan(0.002);
  });

  it('ends the verge at every bridge, with its end closed off below the ground', async () => {
    const road = await loadRoad();
    const ground = drawnGround(await finestTerrain());
    for (const b of features().bridges) {
      expect(deckDistance(road, b.s0)).toBeCloseTo(0, 5);
      expect(deckDistance(road, b.s1)).toBeCloseTo(0, 5);
      expect(deckDistance(road, b.s0 - 10)).toBeCloseTo(-10, 3);
      const m = buildRoadStrip(road, b.s0 - 20, b.s0 + 20, 1, { ground });
      const drawn = new Set(m.index);
      for (let v = 0; v < m.position.length / 3; v++) {
        if (m.flags[v * 4 + 2]! === 0 || m.flags[v * 4 + 3]! <= 0) continue;
        if (m.flags[v * 4 + 3]! > 1.01) expect(drawn.has(v), `${b.id}: verge on the deck`).toBe(false);
        else {
          const h = ground(m.position[v * 3]! + m.origin.x, m.position[v * 3 + 2]! + m.origin.z)!;
          expect(m.position[v * 3 + 1]!, `${b.id}: open end`).toBeLessThan(h);
        }
      }
    }
  });
});

describe('road streaming', () => {
  /** Stretches of road on screen, as [from, to] in metres along the route. */
  const onScreen = (road: Road): [number, number][] => road.group.children
    .filter((m): m is THREE.Mesh => m.visible && /^road \d+$/.test(m.name))
    .map((m): [number, number] => {
      const start = Number(m.name.slice(5));
      const along = (m as THREE.Mesh<THREE.BufferGeometry>).geometry.getAttribute('aRoad');
      return [start, start + along.getY(along.count - 1)];
    })
    .sort((a, b) => a[0] - b[0]);

  it('never leaves a hole or draws a stretch twice, even on a computer that can build only one piece per frame', async () => {
    const path = await loadRoad();
    const section = Object.assign(await finestTerrain(), { road: path, byways: [], refs: new Map(), finestTile: () => undefined });
    const root = new THREE.Group();
    const textures = { load: () => new Promise<THREE.Texture>(() => {}) }; // still downloading
    const lamps = { glints: { add: () => {} } }; // where the reflectors on the road go
    const land = { style: { uniforms: {} } } as unknown as Terrain; // lends its scans
    const atmosphere = { map: { uniforms: {} } }; // the sky that a wet road mirrors
    const road = new Road({ section, root, textures, lamps, atmosphere, graphics: GRAPHICS.high } as unknown as WorldContext, land);
    const look = (s: number) => {
      const p = path.at(s);
      road.update({ x: p.x, y: p.y + 1.2, z: p.z, dt: 1 / 60, time: 0 } as ViewInfo);
    };
    const check = (s: number, reach: number) => {
      const seen = onScreen(road);
      for (let k = 1; k < seen.length; k++) expect(seen[k]![0], `twice near ${seen[k]![0]}, camera at ${s}`).toBeGreaterThanOrEqual(seen[k - 1]![1] - 0.01);
      for (let q = Math.max(1, s - reach); q < Math.min(path.length - 1, s + reach); q += 32) {
        expect(seen.some(([a, b]) => q >= a && q <= b), `hole at ${q}, camera at ${s}`).toBe(true);
      }
    };
    let clock = 0;
    const slow = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
    for (let k = 0; k < 120; k++) look(3000); // starting up takes a second or two
    const step = 25; // metres per frame: the flying camera, or a computer that stutters. Slower never strains it.
    for (let s = 3000; s < 9000; s += step) {
      look(s);
      check(s, 900);
    }
    for (let s = 9000; s > 5000; s -= step) { // and back again
      look(s);
      check(s, 900);
    }
    for (const s of [20000, 500, 13216]) {
      for (let k = 0; k < 120; k++) look(s);
      check(s, 900);
    }
    slow.mockRestore();
    road.dispose();
    expect(root.children.length).toBe(0);
  });
});

describe('ground lookup for the verge', () => {
  it('gives the drawn terrain', async () => {
    const section = await finestTerrain();
    const road = await loadRoad();
    for (let s = 50; s < road.length; s += 411) {
      const p = road.offset(s, 9.3);
      const t = section.tile(0, Math.floor(p.x / CELLS), Math.floor(p.z / CELLS));
      if (!t) continue;
      expect(drawnGround(section)(p.x, p.z)).toBeCloseTo(sampleTile(CELLS, 1, t.heights, p.x - t.x0, p.z - t.z0).height, 5);
    }
    expect(drawnGround(section)(1e6, 1e6)).toBeNull();
  });
});

describe('road textures', () => {
  it('repeat a whole number of times in a piece, so nothing jumps where pieces meet', () => {
    for (const tile of [LOOK.asphalt.tile, LOOK.asphalt.turnedTile, LOOK.gravel.tile, LOOK.concrete.tile, LOOK.cracks.long]) expect(Math.abs(PIECE / tile - Math.round(PIECE / tile))).toBeLessThan(1e-6);
    expect((PIECE / LOOK.concrete.jointEvery) % 1).toBeCloseTo(0, 6);
  });
});
