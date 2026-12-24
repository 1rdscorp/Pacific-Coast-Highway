import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeHeights, decodeMaterials, openPack, type PackFile, type TileBlock } from '../../src/map/decode';
import { buildTileAttributes, gridLayout } from '../../src/map/tileMesh';
import { lattice, SCANS, LOOK, PATTERN_PERIOD } from '../../src/world/terrain/groundLook';
import { Roadside } from '../../src/world/terrain/roadside';
import { halve, meetThinParent } from '../../src/world/terrain/tileShape';
import { loadRoad, manifest, readBuffer, SECTION_DIR } from './helpers';

describe('ground look', () => {
  it('patterns repeat a whole number of times when the origin moves, and keep their size', () => {
    for (const s of Object.values(SCANS)) for (const [tile, turn] of [[s.tile, s.turn], [s.farTile, s.turn + 50]] as const) {
      const [a, b] = lattice(tile, turn);
      expect(Number.isInteger(a) && Number.isInteger(b)).toBe(true);
      const real = PATTERN_PERIOD / Math.hypot(a, b);
      expect(Math.abs(real / tile - 1), `tile ${tile} became ${real}`).toBeLessThan(0.03);
    }
    expect(LOOK.shore.wetSand).toBeLessThan(LOOK.shore.wetRock);
  });
});

describe('roadside gravel', () => {
  it('covers the ground at the road\'s edge on both sides, fades out, and skips bridges', async () => {
    const road = await loadRoad();
    const side = new Roadside(road);
    const marks = new Map<string, Uint8Array | null>();
    let checked = 0;
    const at = (x: number, z: number, gap: number) => {
      const size = 128 * gap, i = Math.floor(x / size), j = Math.floor(z / size), k = gap + '/' + i + '/' + j;
      if (!marks.has(k)) marks.set(k, side.mark({ x0: i * size, z0: j * size, size }, 128));
      const m = marks.get(k);
      return m ? m[Math.round((z - j * size) / gap) * 129 + Math.round((x - i * size) / gap)]! : 0;
    };
    for (let s = 40; s < road.length - 40; s += 7.3) {
      const nearBridge = [-24, -12, 0, 12, 24].some((q) => road.isBridge(s + q));
      for (const sign of [-1, 1]) for (const gap of [1, 2]) {
        const edge = road.edge(s, sign);
        const p = road.offset(s, sign * (edge + road.verge - 0.8));
        const far = road.offset(s, sign * (edge + road.verge + LOOK.roadside.solid + LOOK.roadside.fadesOver + 6));
        const w = at(p.x, p.z, gap);
        const q = road.locate(far.x, far.z, 60)!;
        const clear = Math.abs(q.d) - road.edge(q.s, q.d) > road.verge + LOOK.roadside.solid + LOOK.roadside.fadesOver + 2 * gap;
        if (!nearBridge) { expect(w, `s ${s} side ${sign} gap ${gap}`).toBeGreaterThan(150); checked++; }
        if (clear) expect(at(far.x, far.z, gap)).toBe(0);
      }
      if (road.isBridge(s) && road.isBridge(s + 30) && road.isBridge(s - 30)) { const p = road.offset(s, road.edge(s, 1) + 1); expect(at(p.x, p.z, 1), 'bridge at ' + s).toBe(0); }
    }
    expect(checked).toBeGreaterThan(5000);
  });
});

describe('Low quality shapes', () => {
  it('are thinned out, except the finest, and blend onto exactly what the parent draws', async () => {
    const m = manifest();
    const p: PackFile = openPack(readBuffer(resolve(SECTION_DIR, m.terrain.packs.find((q) => q.ring === 'near')!.file)));
    const make = async (t: TileBlock) => ({ t, h: await decodeHeights(p, t, 128), a: buildTileAttributes(128, 1 << t.l, await decodeHeights(p, t, 128), await decodeMaterials(p, t, 128), t.base, t.step, null) });
    const S = 131;
    let worst = 0;
    for (const t of p.tiles.filter((q) => q.l <= 1)) {
      const ut = p.tiles.find((q) => q.l === t.l + 1 && q.i === t.i >> 1 && q.j === t.j >> 1)!;
      const [own, up] = [await make(t), await make(ut)];
      const [south, east] = [t.j & 1, t.i & 1];
      // the finest level keeps all its vertices; the others are thinned out
      const step = t.l === 0 ? 1 : 2;
      const shape = (t.l === 0 ? meetThinParent : halve)(own.a, up.a, 128, !!south, !!east);
      const g = gridLayout(128 / step);
      for (let v = 0; v < g.vertexCount; v++) {
        const [r, c] = [g.row[v]! * step, g.col[v]! * step];
        expect(Math.abs(shape.base + shape.height[v * 2]! * shape.unit - own.h[(r + 1) * S + c + 1]!)).toBeLessThanOrEqual(shape.unit * 0.51);
        // the parent's drawn surface at the same spot: its grid thinned to every other height, split NE-SW
        const [pr, pc] = [south * 64 + r / 2, east * 64 + c / 2];
        const [R, C] = [Math.min(Math.floor(pr / 2), 63), Math.min(Math.floor(pc / 2), 63)];
        const [fu, fv, o] = [pc / 2 - C, pr / 2 - R, (R * 2 + 1) * S + C * 2 + 1];
        const nw = up.h[o]!, ne = up.h[o + 2]!, sw = up.h[o + 2 * S]!, se = up.h[o + 2 * S + 2]!;
        const drawn = fu + fv <= 1 ? nw + (ne - nw) * fu + (sw - nw) * fv : se + (sw - se) * (1 - fu) + (ne - se) * (1 - fv);
        worst = Math.max(worst, Math.abs(shape.base + shape.height[v * 2 + 1]! * shape.unit - drawn));
      }
    }
    expect(worst).toBeLessThan(0.05);
  });
});
