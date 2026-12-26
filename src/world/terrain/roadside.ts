/**
 * Marks the ground beside the road, which is kicked-up gravel and dirt rather than grass or clean rock.
 * It also hides the line where the road's own gravel strip meets the terrain.
 */
import { lerp, smoothstep } from '../../core/math';
import { bareBeside } from '../../map/roadEdge';
import type { RoadPath } from '../../map/RoadPath';
import { gridLayout } from '../../map/tileMesh';
import { LOOK } from './groundLook';

/** A square of ground with a grid of points on it. */
interface Plot { x0: number; z0: number; size: number }

const BLOCK = 128; // metres; stations are looked up by the block they are in
const key = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

export class Roadside {
  private readonly blocks = new Map<number, number[]>();
  /** Furthest any marked ground is from the centreline. */
  private readonly reach: number;

  constructor(private readonly road: RoadPath) {
    const { x, z, bridge, gravel_l, gravel_r } = road.ch;
    let widest = 0;
    for (let k = 0; k < road.count; k++) {
      if (bridge[k]! > 0.5) continue; // no ground next to a bridge deck
      widest = Math.max(widest, gravel_l[k]!, gravel_r[k]!);
      const b = key(Math.floor(x[k]! / BLOCK), Math.floor(z[k]! / BLOCK));
      const list = this.blocks.get(b);
      if (list) list.push(k);
      else this.blocks.set(b, [k]);
    }
    this.reach = widest + road.verge + LOOK.roadside.fadesOver;
  }

  /**
   * One byte per vertex of the tile's grid, 255 = gravel, 0 = natural ground. Null if the road does not come near. With `drivable` all that vehicles may use counts as
   * gravel, even where plants have grown over it.
   */
  mark(t: Plot, cells: number, drivable = false): Uint8Array | null {
    const n = cells + 1;
    let out: Uint8Array | null = null;
    const lo = (v: number) => Math.floor((v - this.reach) / BLOCK);
    const hi = (v: number) => Math.floor((v + t.size + this.reach) / BLOCK);
    for (let i = lo(t.x0); i <= hi(t.x0); i++) {
      for (let j = lo(t.z0); j <= hi(t.z0); j++) {
        for (const k of this.blocks.get(key(i, j)) ?? []) {
          out ??= new Uint8Array(gridLayout(cells).vertexCount);
          this.markStation(k, t, n, out, drivable);
        }
      }
    }
    if (out) {
      const { row, col, vertexCount } = gridLayout(cells);
      for (let v = n * n; v < vertexCount; v++) out[v] = out[row[v]! * n + col[v]!]!;
    }
    return out;
  }

  /** Marks the grid points level with one road station. */
  private markStation(k: number, t: Plot, n: number, out: Uint8Array, drivable: boolean): void {
    const { ch, spacing: gap, verge, count } = this.road;
    const { solid, fadesOver } = LOOK.roadside;
    const a = Math.max(0, k - 1);
    const b = Math.min(count - 1, k + 1);
    const len = Math.hypot(ch.x[b]! - ch.x[a]!, ch.z[b]! - ch.z[a]!) || 1;
    const tx = (ch.x[b]! - ch.x[a]!) / len;
    const tz = (ch.z[b]! - ch.z[a]!) / len;
    const px = ch.x[k]! - t.x0;
    const pz = ch.z[k]! - t.z0;
    // where plants grow close to the asphalt the road's own strip has no more gravel at its outer edge
    const [bareLeft, bareRight] = drivable ? [1, 1] : [bareBeside(this.road, k * gap, -1), bareBeside(this.road, k * gap, 1)];
    const left = lerp(ch.paved_l[k]!, ch.gravel_l[k]! + verge + solid, bareLeft);
    const right = lerp(ch.paved_r[k]!, ch.gravel_r[k]! + verge + solid, bareRight);
    const r = Math.max(left, right) + fadesOver;
    const s = t.size / (n - 1);
    const c0 = Math.max(0, Math.ceil((px - r) / s));
    const c1 = Math.min(n - 1, Math.floor((px + r) / s));
    const r0 = Math.max(0, Math.ceil((pz - r) / s));
    const r1 = Math.min(n - 1, Math.floor((pz + r) / s));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const dx = col * s - px;
        const dz = row * s - pz;
        if (Math.abs(dx * tx + dz * tz) > gap * 0.75) continue; // the neighbouring stations take care of it
        const d = dz * tx - dx * tz;
        const past = d < 0 ? -d - left : d - right;
        const w = Math.round(255 * Math.min(1, Math.max(0, 1 - past / fadesOver)) * smoothstep(0.2, 0.8, d < 0 ? bareLeft : bareRight));
        const v = row * n + col;
        if (w > out[v]!) out[v] = w;
      }
    }
  }
}
