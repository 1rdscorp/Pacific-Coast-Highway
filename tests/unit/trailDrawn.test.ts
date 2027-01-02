/** What is drawn of a trail: no gap and no line between two pieces, near or far, and always something there. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import type { Byway } from '../../src/map/Byway';
import type { MapSection } from '../../src/map/MapSection';
import { TRACK, wander, type Stretch } from '../../src/map/trail/obstacles';
import { COLUMNS, PIECE, ROW, SIDE } from '../../src/map/trail/TrailGrid';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { farStrip, PARTS, STRIP, STRIP_ROWS, tilesUnder } from '../../src/world/trails/farStrip';
import { netPatches } from '../../src/world/trails/netPatches';
import type { Patch } from '../../src/world/trails/patch';
import { Trails } from '../../src/world/trails/Trails';
import { LOOK } from '../../src/world/terrain/groundLook';
import { makeTileUniforms, type TileUniforms } from '../../src/world/terrain/TerrainMaterial';
import { furthest } from '../../src/world/rocks/farShadows';
import { repeat, trailShapes } from './helpers';
import { CELLS, Land } from './land';
import { report, SETUP_MS } from './physicsRig';

let land: Land;
let section: MapSection;
let trails: Byway[];
/** So many near pieces are looked at, one after the other from the start of each trail on. */
const MANY = 24;
/** And slabs of rock up to so many metres from there. */
const SLABS = 500;

beforeAll(async () => {
  land = await Land.open();
  section = await land.section();
  trails = section.byways.filter(({ net }) => net);
  const shapes = trailShapes();
  for (const { id, net } of trails) {
    const further = shapes[id]!.obstacles.flatMap((o) => (o.kind === 'ford' || (o.kind === 'slab' && o.to < SLABS) ? [[o.from - 2 * PIECE, o.to + 3 * PIECE] as const] : []));
    for (const level of [0, 1]) for (const [from, to] of [[0, MANY * PIECE + 20] as const, ...further]) for (const [l, i, j] of tilesUnder(net!, from, to, CELLS, level)) await land.tile(l, i, j);
  }
}, SETUP_MS);

function drawn({ net }: Byway, k: number): Patch[] {
  const out: Patch[] = [];
  for (const step of netPatches(section, net!.piece(k), k ? net!.piece(k - 1) : null, k + 1 < net!.count ? net!.piece(k + 1) : null, out)) void step;
  return out;
}
/** The patch on which most of a corner's triangles lie, and where the graphics card puts that corner. */
const placed = ({ tile, position }: Patch, v: number): [x: number, z: number] => [tile.x0 + position[v * 3]! * tile.size, tile.z0 + position[v * 3 + 2]! * tile.size];

describe('a trail that is drawn', () => {
  it('has each of its triangles once, whether it lies on one tile of land or on several', () => {
    let several = 0;
    for (const b of trails) for (let k = 0; k < MANY; k++) {
      const patches = drawn(b, k);
      const all = patches.flatMap(({ index }) => Array.from({ length: index.length / 3 }, (_, t) => `${index[t * 3]} ${index[t * 3 + 1]} ${index[t * 3 + 2]}`));
      expect(all.length).toBe(b.net!.piece(k).rows * (COLUMNS - 1) * 2);
      expect(new Set(all).size).toBe(all.length);
      if (patches.length < 2) continue;
      several++;
      for (let v = 0; v < patches[0]!.height.length / 2; v++) for (const other of patches.slice(1)) expect(placed(other, v)).toEqual(placed(patches[0]!, v));
    }
    expect(several).toBeGreaterThan(0);
  });

  it('shows no line where two pieces meet: same height, and lit alike', () => {
    let turned = 0;
    for (const b of trails) {
      let before = drawn(b, 0)[0]!;
      for (let k = 1; k < MANY; k++) {
        const here = drawn(b, k)[0]!;
        const last = before.height.length / 2 - COLUMNS;
        for (let c = 0; c < COLUMNS; c++) {
          for (const o of [0, 1]) expect(here.height[c * 2 + o]).toBe(before.height[(last + c) * 2 + o]);
          for (let o = 0; o < 4; o++) turned = Math.max(turned, Math.abs(here.normal[c * 4 + o]! - before.normal[(last + c) * 4 + o]!) / 32767);
        }
        before = here;
      }
    }
    expect(turned).toBeLessThan(0.0001);
  });

  it('holds water in its ruts when it rains, and none between them', () => {
    const shapes = trailShapes();
    for (const b of trails) {
      const ruts = shapes[b.id]!.obstacles.filter((o): o is Stretch => o.kind === 'ruts' && o.high >= 0.1 && o.to < MANY * PIECE);
      const found = { rut: [0, 0], middle: [0, 0] };
      for (const { from, to } of ruts) for (let k = Math.ceil(from / PIECE); k < Math.floor(to / PIECE); k++) {
        const { d, rows } = b.net!.piece(k);
        const { sky } = drawn(b, k)[0]!;
        for (let v = 0; v < rows * COLUMNS; v++) {
          const aside = Math.abs(d[v]! - wander(k * PIECE + Math.floor(v / COLUMNS) * ROW));
          const where = Math.abs(aside - TRACK) < 0.12 ? found.rut : aside < 0.25 ? found.middle : null;
          if (!where) continue;
          where[0]!++;
          if ((128 - sky[v * 4 + 2]!) / 127 > (LOOK.trail.puddle[0] + LOOK.trail.puddle[1]) / 2) where[1]!++;
        }
      }
      if (!found.rut[0]) continue;
      const share = (w: number[]): number => w[1]! / w[0]!;
      report(`${b.id}: ${(100 * share(found.rut)).toFixed(0)}% of the ruts are deep enough for a puddle, and ${(100 * share(found.middle)).toFixed(0)}% of the ground between them`);
      expect(share(found.rut), b.id).toBeGreaterThan(0.12);
      expect(share(found.middle), b.id).toBeLessThan(0.03);
    }
  });

  it('shows holes as dark places: damp at the bottom, and with little light from the sky', () => {
    const shapes = trailShapes();
    let holes = 0;
    for (const b of trails) for (const o of shapes[b.id]!.obstacles) {
      if (o.kind !== 'holes' || o.high < 0.3 || o.to > MANY * PIECE) continue;
      for (let k = Math.ceil(o.from / PIECE); k < Math.floor(o.to / PIECE) + 1; k++) {
        const { y, plain, past } = b.net!.piece(k);
        const { trodden, sky } = drawn(b, k)[0]!;
        for (let v = 0; v < y.length; v++) {
          if (past[v]! > -0.2 || plain[v]! - y[v]! < 0.3) continue;
          holes++;
          expect(trodden[v]!, `${b.id} ${k}`).toBeLessThan(-1.7);
          expect(sky[v * 4]!).toBeLessThan(0.75 * sky[v * 4 + 1]!);
        }
      }
    }
    expect(holes).toBeGreaterThan(50);
  });

  it('has wet ground round a ford that dries within a few metres, and nowhere along a line', () => {
    let fords = 0;
    for (const b of trails) for (const o of trailShapes()[b.id]!.obstacles) {
      if (o.kind !== 'ford') continue;
      fords++;
      // for every column how far the wet ground reaches, metres along the trail
      const wet = Array.from({ length: COLUMNS }, () => [Infinity, -Infinity] as [number, number]);
      for (let k = Math.floor(o.from / PIECE) - 1; k <= Math.floor(o.to / PIECE) + 1; k++) {
        const { trodden } = drawn(b, k)[0]!;
        const { s0, past } = b.net!.piece(k);
        for (let v = 0; v < trodden.length; v++) {
          const s = s0 + Math.floor(v / COLUMNS) * ROW;
          if (s < o.from - 8 || s > o.to + 8) expect(trodden[v]!, `${b.id} at ${s.toFixed(1)}`).toBeGreaterThanOrEqual(-1);
          if (trodden[v]! > -1.5 || past[v]! > 0) continue;
          const column = wet[v % COLUMNS]!;
          column[0] = Math.min(column[0], s);
          column[1] = Math.max(column[1], s);
        }
      }
      for (const end of [0, 1] as const) {
        const ends = wet.map((column) => column[end]).filter((s) => Number.isFinite(s));
        expect(ends.length).toBeGreaterThan(20);
        expect(Math.max(...ends) - Math.min(...ends), `${b.id} at ${o.from}`).toBeGreaterThan(0.5);
      }
    }
    expect(fords).toBe(3);
  });

  it('shows rock with a ragged border and earth lying on it, and not as a mat that ends along the edge of the trail', () => {
    const b = trails.find(({ level }) => level === 'difficult')!;
    let [rock, covered] = [0, 0];
    const borders = new Set<number>();
    for (const o of trailShapes()[b.id]!.obstacles) {
      if (o.kind !== 'slab' || o.to >= SLABS) continue;
      for (let k = Math.floor(o.from / PIECE); k <= Math.floor(o.to / PIECE); k++) {
        const piece = b.net!.piece(k);
        const { ground } = drawn(b, k)[0]!;
        for (let r = 0; r <= piece.rows; r++) {
          let last = 0;
          for (let c = 0; c < COLUMNS; c++) {
            const v = r * COLUMNS + c;
            if (piece.rock[v]! < 0.95) continue;
            rock++;
            if (ground[v * 4]! < 60) covered++;
            if (ground[v * 4]! > 128) last = c;
          }
          borders.add(last);
        }
      }
    }
    expect(rock).toBeGreaterThan(500);
    expect(covered / rock).toBeGreaterThan(0.08);
    expect(covered / rock).toBeLessThan(0.45);
    expect(borders.size).toBeGreaterThan(5);
  });

  it('has turned into the plain strip where that takes over', () => {
    let worst = 0;
    for (const b of trails) for (let q = 0; q * PARTS + PARTS < MANY; q++) {
      const strips = farStrip(section, b.net!, q * STRIP, (x, z) => section.finestTile(x, z) ? land.heightAt(x, z) : null);
      const middle = strips[0]!;
      const across = middle.position.length / 3 / (PARTS * STRIP_ROWS + 1);
      const line = Array.from({ length: PARTS * STRIP_ROWS + 1 }, (_, r) => middle.height[(r * across + (across - 1) / 2) * 2]!);
      for (let k = 0; k < PARTS; k++) {
        const { height } = drawn(b, q * PARTS + k)[0]!;
        for (let r = 0; r <= 80; r++) {
          const at = (k * PIECE + r * 0.2) / (PIECE / STRIP_ROWS), i = Math.min(Math.floor(at), line.length - 2);
          const apart = Math.abs(height[(r * COLUMNS + SIDE) * 2 + 1]! - (line[i]! + (line[i + 1]! - line[i]!) * (at - i)));
          if (q || k) worst = Math.max(worst, apart);
          else expect(apart).toBeLessThan(0.3); // where it dives under the road that it leaves
        }
      }
      for (const { parts, index } of strips) expect(parts.reduce((n, p) => n + p.length, 0)).toBe(index.length);
    }
    report(`the flat net and the plain strip are at most ${(worst * 1000).toFixed(1)} mm apart`);
    expect(worst).toBeLessThan(0.04);
  });
});

describe('Trails', () => {
  const view = (x: number, z: number): ViewInfo => ({ x, y: 0, z, dt: 1 / 60, time: 0 }) as ViewInfo;
  function world() {
    const uniforms = new Map<unknown, TileUniforms>();
    const terrain = {
      style: { kind: 'full', uniforms: { uShadowReach: { value: 100 } }, anisotropy: 1 },
      uniformsOf: (tile: unknown) => { if (!uniforms.has(tile)) uniforms.set(tile, makeTileUniforms()); return uniforms.get(tile)!; },
    };
    const ctx = { root: new THREE.Group(), section, ground: { terrain: (x: number, z: number) => ({ height: land.heightAt(x, z) }) }, graphics: { trails: GRAPHICS.high.trails, shadows: { mapSize: 1, distance: 1 } } } as unknown as WorldContext;
    return { trails: new Trails(ctx, terrain as never), uniforms, root: ctx.root };
  }
  const visible = (group: THREE.Group) => group.children.filter((m) => m.visible) as THREE.Mesh[];

  it('makes what is near first, covers every metre once, and lets go of what is left behind', () => {
    const { trails: drawing, uniforms } = world();
    const b = trails.find(({ returns }) => !returns)!;
    const { x, z } = b.at(150);
    drawing.update(view(x, z));
    expect(drawing.missing).toBe(true);
    repeat(() => drawing.update(view(x, z)), () => !drawing.missing);
    repeat(() => drawing.update(view(x, z)), () => !(drawing as unknown as { next: unknown }).next);
    // one sees each triangle of net and strip once: along every cross-section there is exactly one of the two
    const all = visible(drawing.group);
    const near = all.filter(({ name }) => name.startsWith('trail')), far = all.filter(({ name }) => name.startsWith('strip'));
    expect(near.length).toBeGreaterThan(8);
    expect(far.length).toBeGreaterThan(1);
    // ruts and ledges throw a shadow, but not into the picture for what is far away
    const everywhere = () => new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6)));
    const [close, distant] = [everywhere(), everywhere()];
    furthest.add(distant);
    for (const mesh of near) expect([mesh.castShadow, mesh.intersectsFrustum(close), mesh.intersectsFrustum(distant)]).toEqual([true, true, false]);
    const triangles = (meshes: THREE.Mesh[]) => meshes.reduce((n, { geometry }) => n + Math.min(geometry.drawRange.count, geometry.index!.count) / 3, 0);
    const strips = new Set(all.map(({ name }) => { const [what, index] = name.split(' '); return what === 'strip' ? Number(index) : Math.floor(Number(index) / PARTS); })).size;
    expect(triangles(near) / (80 * (COLUMNS - 1) * 2) + triangles(far) / (STRIP_ROWS * 8 * 2)).toBe(strips * PARTS);
    // a tile of land that is drawn anew has another photo: whatever lies on it is made again
    const before = near[0]!;
    uniforms.clear();
    drawing.update(view(x, z));
    expect(drawing.group.children).not.toContain(before);
    drawing.update(view(x + 5000, z));
    expect(drawing.group.children).toHaveLength(0);
    drawing.dispose();
  });
});
