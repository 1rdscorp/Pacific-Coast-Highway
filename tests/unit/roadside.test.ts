import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeHeights, openPack, type PackFile } from '../../src/map/decode';
import type { RoadPath } from '../../src/map/RoadPath';
import { sampleTile } from '../../src/map/tileMesh';
import { pulloutBoulders } from '../../src/world/structures/RoadsideBoulders';
import { roadClosures } from '../../src/world/structures/RoadsideClosures';
import { HOUSE_MODELS, houseWings, MOST_WINGS } from '../../src/world/structures/RoadsideHouses';
import { markerSpots } from '../../src/world/structures/RoadsideMarkers';
import { besideRoad } from '../../src/map/vergeShape';
import { RAIL, railLine, railSpans } from '../../src/world/structures/RoadsideRail';
import { features, loadByways, loadRoad, manifest, readBuffer, SECTION_DIR } from './helpers';

let road: RoadPath;
const f = features();
/** Post centres stand this far behind the face of the steel and reach this far below its foot (see guardrail.mjs). */
const POST = { behind: 0.39, depth: 1.35 };

/** The finest terrain of the whole route, for placing things on the ground. */
const tiles = new Map<string, Float32Array>();
const CELLS = 128;
beforeAll(async () => {
  road = await loadRoad();
  for (const info of manifest().terrain.packs) {
    if (info.ring !== 'near') continue;
    const p: PackFile = openPack(readBuffer(resolve(SECTION_DIR, info.file)));
    for (const t of p.tiles) tiles.set(`${t.l}/${t.i}/${t.j}`, await decodeHeights(p, t, CELLS));
  }
}, 120000);
function ground(x: number, z: number): number {
  for (let l = 0; l < 3; l++) {
    const size = CELLS << l;
    const [i, j] = [Math.floor(x / size), Math.floor(z / size)];
    const h = tiles.get(`${l}/${i}/${j}`);
    if (h) return sampleTile(CELLS, 1 << l, h, (x - i * size) / (1 << l), (z - j * size) / (1 << l)).height;
  }
  return NaN;
}

describe('guardrails', () => {
  it('are carried on to meet every bridge corner exactly, but where a smaller road turns off right there', async () => {
    const spans = railSpans(f);
    const mouths = (await loadByways()).flatMap((b) => (b.returns ? [0, b.length] : [0]).map((s) => road.nearest(b.at(s).x, b.at(s).z)));
    const open = (at: number, side: string) => mouths.some(({ s, d }) => Math.abs(s - at) < 25 && (d < 0 ? 'l' : 'r') === side);
    expect(f.bridges.filter((b) => ['l', 'r'].some((side) => open(b.s0, side) || open(b.s1, side))).map((b) => b.id)).toEqual(['bixby-creek']);
    for (const b of f.bridges) for (const side of ['l', 'r']) {
      if (open(b.s0, side) || open(b.s1, side)) continue;
      const north = spans.find((s) => s.side === side && s.s1 === b.s0 - RAIL.shoe && s.ends[1] === 'bridge')!;
      const south = spans.find((s) => s.side === side && s.s0 === b.s1 + RAIL.shoe && s.ends[0] === 'bridge')!;
      expect(north, `${b.id} ${side} north`).toBeDefined();
      expect(south, `${b.id} ${side} south`).toBeDefined();
      // the face of the steel lies just outside the kerb there, clear of the lane
      for (const [p, end] of [[railLine(road, north).at(-1)!, b.s0], [railLine(road, south)[0]!, b.s1]] as const) {
        const d = Math.abs(road.locate(p.x, p.z)!.d);
        expect(d - road.edge(end, side === 'l' ? -1 : 1), `${b.id} ${side}`).toBeCloseTo(RAIL.bridgeGap, 1);
        expect(d).toBeGreaterThan(3.7);
      }
    }
  });

  it('are smooth, evenly jointed and stand 0.3 m behind the gravel', () => {
    for (const span of railSpans(f)) {
      const line = railLine(road, span);
      const name = `${span.side} ${span.s0}`;
      expect(line.length % 2, name).toBe(1);
      expect(line[0]!.s).toBeCloseTo(span.s0, 6);
      expect(line.at(-1)!.s).toBeCloseTo(span.s1, 6);
      const panel = (k: number) => Math.hypot(line[k + 2]!.x - line[k]!.x, line[k + 2]!.y - line[k]!.y, line[k + 2]!.z - line[k]!.z);
      const dir = (k: number) => Math.atan2(line[k + 1]!.x - line[k]!.x, line[k + 1]!.z - line[k]!.z);
      for (let k = 0; k + 2 < line.length; k += 2) {
        expect(Math.abs(panel(k) - panel(0)), name).toBeLessThan(0.02);
        expect(Math.abs(panel(k) / RAIL.panel - 1), name).toBeLessThan(0.1);
      }
      const swings = (s: number) => span.ends.some((e, k) => e === 'bridge' && Math.abs(s - [span.s0, span.s1][k]!) < RAIL.swing + RAIL.panel);
      for (let k = 0; k + 2 < line.length; k++) {
        const turn = dir(k + 1) - dir(k);
        expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), `${name} point ${k}`).toBeLessThan(swings(line[k]!.s) ? 0.07 : 0.045);
      }
      for (const p of line) {
        if (swings(p.s)) continue;
        const at = road.locate(p.x, p.z)!;
        expect(Math.abs(Math.abs(at.d) - road.edge(at.s, at.d) - RAIL.setback), `${name} at ${p.s}`).toBeLessThan(0.06);
      }
    }
  });

  it('have the right height and every post is buried', () => {
    let shallowest = Infinity;
    for (const span of railSpans(f)) {
      const sign = span.side === 'l' ? -1 : 1;
      const line = railLine(road, span);
      for (let k = 0; k + 1 < line.length; k++) {
        const s = (line[k]!.s + line[k + 1]!.s) / 2; // posts stand halfway between the points
        const base = (line[k]!.y + line[k + 1]!.y) / 2;
        const out = Math.abs(road.locate((line[k]!.x + line[k + 1]!.x) / 2, (line[k]!.z + line[k + 1]!.z) / 2)!.d) - road.edge(s, sign);
        const surface = (beyond: number) => (beyond > 0 ? besideRoad(road, s, sign, beyond) : road.height(s, sign * (road.edge(s, sign) + beyond)));
        expect(Math.abs(base - surface(out)), `${span.side} ${s}`).toBeLessThan(0.2);
        const soil = surface(out + POST.behind);
        shallowest = Math.min(shallowest, soil - (base - POST.depth));
      }
    }
    console.log(`      shallowest post: ${shallowest.toFixed(2)} m in the ground`);
    expect(shallowest).toBeGreaterThan(0.6);
  });
});

describe('marker posts, boulders and closures', () => {
  it('marker posts keep off rails, pullouts and bridges, and stand on the outside of bends', () => {
    const spots = markerSpots(road, f);
    expect(spots.length).toBeGreaterThan(100);
    for (const { side, s } of spots) {
      expect([...f.guardrails, ...f.pullouts].some((q) => q.side === side && s >= q.s0 && s <= q.s1)).toBe(false);
      expect(road.isBridge(s)).toBe(false);
    }
    const right = spots.filter((q) => q.side === 'r').map((q) => q.s);
    for (let k = 1; k < right.length; k++) expect(right[k]! - right[k - 1]!).toBeGreaterThanOrEqual(24);
  });

  it('boulders stand outside the gravel, at a drop, and are the same every time', () => {
    let count = 0;
    for (const q of f.pullouts) {
      const list = pulloutBoulders(road, q, ground);
      expect(pulloutBoulders(road, q, ground)).toEqual(list);
      for (const b of list) {
        const at = road.locate(b.x, b.z)!;
        expect(Math.abs(at.d) - road.edge(at.s, at.d), `pullout ${q.s0}`).toBeGreaterThan(0.2);
        expect(b.size).toBeLessThan(0.7);
        count++;
      }
    }
    console.log(`      ${count} boulders at ${f.pullouts.length} pullouts`);
    expect(count).toBeGreaterThan(400);
  });

  it('both ends of the road are closed before it runs out', () => {
    const [north, south] = roadClosures(road);
    expect(north!.barrier).toBeGreaterThan(5);
    expect(south!.barrier).toBeLessThan(road.length - 5);
  });
});

describe('houses', () => {
  it('fill their footprints, stand on the ground and have no floating corners', () => {
    let tallest = 0;
    let deck = 0;
    for (const b of f.buildings) {
      if (b.kind === 'lighthouse' || Number.isNaN(ground(b.x, b.z))) continue;
      const wings = houseWings(b, ground);
      expect(wings.length).toBeGreaterThan(0);
      expect(wings.length).toBeLessThanOrEqual(MOST_WINGS);
      for (const w of wings) {
        const [nw, nl] = HOUSE_MODELS[w.model];
        for (const stretch of [w.w / nw, w.l / nl]) {
          expect(stretch, `${w.model} in ${b.w} x ${b.l}`).toBeGreaterThan(0.55);
          expect(stretch, `${w.model} in ${b.w} x ${b.l}`).toBeLessThan(1.8);
        }
        const at = (u: number, v: number) => [w.x + u * Math.cos(w.turn) + v * Math.sin(w.turn), w.z - u * Math.sin(w.turn) + v * Math.cos(w.turn)] as const;
        for (const a of [-0.5, -0.25, 0, 0.25, 0.5]) for (const c of [-0.5, 0, 0.5]) {
          const p = at(a * w.w, c * w.l);
          expect(w.foot, `${b.x}, ${b.z}`).toBeLessThan(ground(...p) - 0.2);
          // still inside the footprint, give or take a metre
          const [dx, dz] = [p[0] - b.x, p[1] - b.z];
          const [u, v] = [dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw), dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)];
          expect(Math.abs(u), `${b.x}, ${b.z}`).toBeLessThan(b.w / 2 + 1);
          expect(Math.abs(v), `${b.x}, ${b.z}`).toBeLessThan(b.l / 2 + 1);
        }
        tallest = Math.max(tallest, w.floor - w.foot);
        if (w.model === 'house-view') for (const a of [-0.49, 0.49]) deck = Math.max(deck, w.floor - ground(...at(a * w.w, w.l / 2 + (2.5 * w.l) / 8)));
      }
    }
    console.log(`      tallest foundation ${tallest.toFixed(1)} m, highest deck ${deck.toFixed(1)} m above ground`);
    expect(tallest).toBeLessThan(9);
    expect(deck).toBeLessThan(8);
  });
});
