import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeHeights, decodeMaterials, decodeShore, openPack, shoreMetres, type PackFile, type TileBlock } from '../../src/map/decode';
import { buildTileAttributes, gridIndices, gridLayout, sampleTile } from '../../src/map/tileMesh';
import { features, loadRoad, manifest, readBuffer, readBytes, SECTION_DIR } from './helpers';

const CELLS = 128;

async function loadHeights(levels: number[]) {
  const out = new Map<string, { t: TileBlock; p: PackFile; h: Float32Array }>();
  for (const info of manifest().terrain.packs) {
    if (!info.tiles.some((t) => levels.includes(t[0]))) continue;
    const p = openPack(readBuffer(resolve(SECTION_DIR, info.file)));
    for (const t of p.tiles) if (levels.includes(t.l)) out.set(`${t.l}/${t.i}/${t.j}`, { t, p, h: await decodeHeights(p, t, CELLS) });
  }
  return out;
}

describe('terrain grid', () => {
  it('has the right triangle counts, all facing up', () => {
    const g = gridLayout(CELLS);
    const full = gridIndices(CELLS, 15);
    expect(full.length / 3).toBe(CELLS * CELLS * 2 + 4 * 4 * 64 * 2);
    expect(Math.max(...gridIndices(CELLS, 8))).toBeLessThan(g.vertexCount);
    const flat = gridIndices(CELLS, 5, 2);
    for (let k = 0; k < flat.length; k += 3) {
      const [a, b, c] = [flat[k]! * 3, flat[k + 1]! * 3, flat[k + 2]! * 3];
      const P = g.position;
      if (P[a + 1]! + P[b + 1]! + P[c + 1]! > 0) continue; // skirts hang vertically
      const up = (P[b + 2]! - P[a + 2]!) * (P[c]! - P[a]!) - (P[b]! - P[a]!) * (P[c + 2]! - P[a + 2]!);
      expect(up).toBeGreaterThan(0);
    }
  });

  it('sampleTile() is exact at samples and continuous across the diagonal', () => {
    const w = CELLS + 3;
    const h = new Float32Array(w * w).map((_, k) => Math.sin(k * 12.9898) * 3);
    expect(sampleTile(CELLS, 2, h, 5, 9).height).toBeCloseTo(h[10 * w + 6]!, 5);
    const a = sampleTile(CELLS, 2, h, 5.5 - 1e-6, 9.5 - 1e-6).height;
    const b = sampleTile(CELLS, 2, h, 5.5 + 1e-6, 9.5 + 1e-6).height;
    expect(Math.abs(a - b)).toBeLessThan(1e-3);
  });
});

describe('Big Sur terrain packs', () => {
  it('every pack in the manifest exists and lists the same tiles', () => {
    const seen = new Set<string>();
    for (const info of manifest().terrain.packs) {
      const file = resolve(SECTION_DIR, info.file);
      expect(existsSync(file), info.file).toBe(true);
      const buf = readBuffer(file);
      expect(buf.byteLength).toBe(info.bytes);
      const p = openPack(buf);
      expect(p.tiles.map((t) => `${t.l}/${t.i}/${t.j}`)).toEqual(info.tiles.map((t) => `${t[0]}/${t[1]}/${t[2]}`));
      for (const t of p.tiles) {
        const k = `${t.l}/${t.i}/${t.j}`;
        expect(seen.has(k)).toBe(false);
        seen.add(k);
        if (t.l > 0) expect(t.c).toBeDefined();
      }
    }
    for (const k of seen) {
      const [l, i, j] = k.split('/').map(Number) as [number, number, number];
      if (l < 6) expect(seen.has(`${l + 1}/${i >> 1}/${j >> 1}`), `parent of ${k}`).toBe(true);
    }
  });

  it('neighbouring tiles share identical edge heights (no cracks)', async () => {
    const all = await loadHeights([0, 1, 2, 3, 4, 5, 6]);
    const w = CELLS + 3;
    let checked = 0;
    for (const { t, h } of all.values()) {
      const e = all.get(`${t.l}/${t.i + 1}/${t.j}`);
      const s = all.get(`${t.l}/${t.i}/${t.j + 1}`);
      let gap = 0;
      for (let r = 1; r <= CELLS + 1; r++) {
        if (e) gap = Math.max(gap, Math.abs(h[r * w + CELLS + 1]! - e.h[r * w + 1]!));
        if (s) gap = Math.max(gap, Math.abs(h[(CELLS + 1) * w + r]! - s.h[w + r]!));
        checked++;
      }
      expect(gap, `tile ${t.l}/${t.i}/${t.j}`).toBeLessThan(0.001);
    }
    expect(checked).toBeGreaterThan(10000);
  });

  it('meets the coarser level exactly where fine tiles end', async () => {
    const all = await loadHeights([0, 1, 2, 3, 4, 5, 6]);
    const w = CELLS + 3;
    let checked = 0;
    for (const { t, h } of all.values()) {
      if (t.l === 6 || all.has(`${t.l}/${t.i + 1}/${t.j}`)) continue;
      const p = all.get(`${t.l + 1}/${t.i >> 1}/${t.j >> 1}`)!;
      const c = 1 + ((t.i & 1) + 1) * 64;
      const r0 = 1 + (t.j & 1) * 64;
      let gap = 0;
      for (let r = 0; r <= CELLS; r++) {
        const a = p.h[(r0 + (r >> 1)) * w + c]!;
        const b = p.h[(r0 + ((r + 1) >> 1)) * w + c]!;
        gap = Math.max(gap, Math.abs(h[(r + 1) * w + CELLS + 1]! - (a + b) / 2));
      }
      expect(gap, `tile ${t.l}/${t.i}/${t.j}`).toBeLessThanOrEqual(t.step * 0.51 + 1e-3);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('never rises above the road at any detail level, and meets its edge', async () => {
    const road = await loadRoad();
    for (const level of [0, 1, 2]) {
      const all = await loadHeights([level]);
      const size = CELLS << level;
      let worst = -Infinity;
      let samples = 0;
      for (let s = 6; s < road.length - 6; s += 1.7) {
        if (road.isBridge(s) || road.isBridge(s + 3) || road.isBridge(s - 3)) continue;
        for (const f of [-0.98, -0.7, -0.35, 0, 0.35, 0.7, 0.98]) {
          const d = f * road.edge(s, f);
          const p = road.offset(s, d);
          const tile = all.get(`${level}/${Math.floor(p.x / size)}/${Math.floor(p.z / size)}`);
          if (!tile) continue;
          const g = 1 << level;
          const q = sampleTile(CELLS, g, tile.h, (p.x - tile.t.i * size) / g, (p.z - tile.t.j * size) / g);
          worst = Math.max(worst, q.height - p.y);
          samples++;
        }
      }
      expect(samples).toBeGreaterThan(50000);
      expect(worst, `level ${level}`).toBeLessThan(-0.05);
    }
  });

  it('never sticks up through a bridge deck', async () => {
    const road = await loadRoad();
    for (const level of [0, 1, 2]) {
      const all = await loadHeights([level]);
      const size = CELLS << level;
      const g = 1 << level;
      for (const b of features().bridges) {
        let worst = -Infinity;
        for (let s = b.s0 - 3; s <= b.s1 + 3; s += 0.4) {
          for (let f = -1; f <= 1; f += 0.125) {
            const p = road.offset(s, f * road.edge(s, f));
            const tile = all.get(`${level}/${Math.floor(p.x / size)}/${Math.floor(p.z / size)}`);
            if (tile) worst = Math.max(worst, sampleTile(CELLS, g, tile.h, (p.x - tile.t.i * size) / g, (p.z - tile.t.j * size) / g).height - p.y);
          }
        }
        expect(worst, `${b.name}, level ${level}`).toBeLessThan(-0.05);
      }
    }
  });

  it('builds render data that round-trips the heights', async () => {
    const m = manifest();
    const p = openPack(readBuffer(resolve(SECTION_DIR, m.terrain.packs.find((q) => q.ring === 'near')!.file)));
    const t = p.tiles.find((q) => q.l === 1)!;
    const up = p.tiles.find((q) => q.l === 2 && q.i === t.i >> 1 && q.j === t.j >> 1)!;
    const h = await decodeHeights(p, t, CELLS);
    const a = buildTileAttributes(CELLS, 2, h, await decodeMaterials(p, t, CELLS), t.base, t.step,
      { heights: await decodeHeights(p, up, CELLS), spacing: 4, east: (t.i & 1) as 0 | 1, south: (t.j & 1) as 0 | 1 });
    const g = gridLayout(CELLS);
    let far = 0;
    for (let k = 0; k < g.vertexCount; k++) {
      const own = a.base + a.height[k * 2]! * a.unit;
      expect(Math.abs(own - h[(g.row[k]! + 1) * (CELLS + 3) + g.col[k]! + 1]!)).toBeLessThanOrEqual(a.unit);
      far = Math.max(far, Math.abs(a.height[k * 2]! - a.height[k * 2 + 1]!) * a.unit);
    }
    expect(far).toBeLessThan(12); // the coarser level is a similar surface
  });

  it('knows land from sea', async () => {
    const m = manifest();
    const shore = await decodeShore(readBytes(resolve(SECTION_DIR, m.shore.file)), m.shore);
    const at = (x: number, z: number) => shoreMetres(shore[Math.round((z - m.shore.z0) / 8) * m.shore.w + Math.round((x - m.shore.x0) / 8)]!);
    const road = await loadRoad();
    for (let s = 0; s < road.length; s += 500) {
      const p = road.at(s);
      expect(at(p.x, p.z), `road at ${s}`).toBeLessThan(0);
      expect(at(p.x - 3000, p.z), `offshore at ${s}`).toBeGreaterThan(0);
    }
  });

  it('has no false land in the open sea', async () => {
    const m = manifest();
    const shore = await decodeShore(readBytes(resolve(SECTION_DIR, m.shore.file)), m.shore);
    const all = await loadHeights([4, 5]);
    let water = 0;
    let wrong = 0;
    for (const { t, h } of all.values()) {
      const size = CELLS << t.l;
      const g = 1 << t.l;
      for (let r = 0; r < CELLS; r += 4) {
        for (let c = 0; c < CELLS; c += 4) {
          const x = t.i * size + c * g;
          const z = t.j * size + r * g;
          const i = Math.round((x - m.shore.x0) / 8);
          const j = Math.round((z - m.shore.z0) / 8);
          if (i < 0 || j < 0 || i >= m.shore.w || j >= m.shore.h || shoreMetres(shore[j * m.shore.w + i]!) < 60) continue;
          water++;
          if (h[(r + 1) * (CELLS + 3) + c + 1]! > -0.3) wrong++;
        }
      }
      // coarse surveys leave the sea as a flat plate just above zero: no large area may look like that
      let plate = 0;
      for (const v of h) if (v > -0.6 && v < 0.9) plate++;
      expect(plate / h.length, `tile ${t.l}/${t.i}/${t.j}`).toBeLessThan(0.12);
    }
    expect(water).toBeGreaterThan(5000);
    expect(wrong / water).toBeLessThan(0.002);
  });

  it('has one mainland: no strip of land runs along the coast out at sea', async () => {
    const { shore: frame } = manifest();
    const { w, h } = frame;
    const land = Uint8Array.from(await decodeShore(readBytes(resolve(SECTION_DIR, frame.file)), frame), (v) => Number(shoreMetres(v) < 0));
    // walks from the inland side of the map to wherever one gets on dry land
    const todo: number[] = [];
    const visit = (k: number) => {
      if (land[k] !== 1) return;
      land[k] = 2;
      todo.push(k);
    };
    for (let r = 0; r < h; r++) visit(r * w + w - 1);
    while (todo.length) {
      const k = todo.pop()!;
      if (k % w > 0) visit(k - 1);
      if (k % w < w - 1) visit(k + 1);
      if (k >= w) visit(k - w);
      if (k < w * (h - 1)) visit(k + w);
    }
    expect(land.filter((v) => v === 1).length, 'squares of 8 m that are not joined to it').toBeLessThan(100);
  });

  it('puts signs beside the road, never on it, and buildings on dry land', async () => {
    const road = await loadRoad();
    const f = features();
    for (const q of f.signs) {
      const at = road.locate(q.x, q.z)!;
      expect(Math.abs(at.d), `${q.plates[0]} at ${q.s}`).toBeGreaterThan(3.9);
      expect(Math.abs(q.y - q.road_y), `${q.plates[0]} at ${q.s}`).toBeLessThan(3.5);
    }
    for (const b of f.buildings) expect(b.y).toBeGreaterThan(1);
    expect(f.buildings.some((b) => b.kind === 'lighthouse')).toBe(true);
  });
});
