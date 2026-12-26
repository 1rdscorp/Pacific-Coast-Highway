/**
 * Shapes of rock: how far it stands out at a place of a cliff. The heights of three scans of real rock faces are laid onto the cliff from three sides, large blocks and
 *smaller ones, so that a wall gets ledges, joints and hollows instead of being a smooth cloth. Which kind of rock is where goes by the stretch of coast (terrain/rockKinds.ts).
 */
import { dice } from '../../core/dice';
import { clamp, lerp, smoothstep } from '../../core/math';
import type { Kind } from '../terrain/rockKinds';

export const RELIEF = {
  /** Metres of one repeat of each scan, for the large shapes and for the small ones. */
  large: [17.3, 14.9, 12.1],
  small: [6.1, 5.3, 4.3],
  /** How far out the highest places of the large and of the small shapes stand, metres. */
  out: [1.5, 0.42],
  /** The lowest places of the rock lie in the surface that the map knows, and this much further out than their own height says. */
  lift: -0.42,
  /** It is nowhere flatter than this in front of that surface, metres. */
  least: 0.05,
  /** Between rough and smoother places it takes about so many metres; the smoothest have this share of the relief. */
  calm: { size: 23, least: 0.6 },
  /** One kind of rock goes on for about so many metres. */
  patch: 11,
} as const;

/** Heights 0 to 1 of the three scans, `size` by `size` each, that repeat without a seam. */
export class Relief {
  constructor(private readonly planes: readonly Float32Array[], private readonly size: number) {}

  /** From the pixels of relief.webp. */
  static of(rgba: Uint8ClampedArray, size: number): Relief {
    const planes = [0, 1, 2].map((channel) => Float32Array.from({ length: size * size }, (_, k) => rgba[k * 4 + channel]! / 255));
    return new Relief(planes, size);
  }

  /** Height of one scan at a place given in repeats. */
  private at(plane: Float32Array, u: number, v: number): number {
    const { size } = this;
    const x = (u - Math.floor(u)) * size;
    const y = (v - Math.floor(v)) * size;
    const c = Math.floor(x);
    const r = Math.floor(y);
    const c1 = c + 1 >= size ? 0 : c + 1;
    const r0 = (r >= size ? 0 : r) * size;
    const r1 = (r + 1 >= size ? 0 : r + 1) * size;
    const fx = x - c;
    const fy = y - r;
    const top = plane[r0 + c]! * (1 - fx) + plane[r0 + c1]! * fx;
    const low = plane[r1 + c]! * (1 - fx) + plane[r1 + c1]! * fx;
    return top * (1 - fy) + low * fy;
  }

  /** The three scans mixed by these shares, seen along one axis at (a, b) metres. */
  private face(shares: readonly number[], tiles: readonly number[], a: number, b: number): number {
    let sum = 0;
    for (let k = 0; k < 3; k++) if (shares[k]! > 0.01) sum += shares[k]! * this.at(this.planes[k]!, a / tiles[k]!, -b / tiles[k]!);
    return sum;
  }

  /** Metres that rock stands out from the surface of the map at a map position, where that surface faces (nx, ny, nz). */
  out(kind: Kind, x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const [wx, wy, wz] = [nx ** 4, ny ** 4, nz ** 4];
    const all = wx + wy + wz;
    let large = 0;
    let small = 0;
    const shares = here(kind, x, y, z);
    const add = (weight: number, a: number, b: number) => {
      if (weight < 0.04 * all) return;
      large += weight * this.face(shares, RELIEF.large, a, b);
      small += weight * this.face(shares, RELIEF.small, a + 1.7, b + 3.1);
    };
    add(wx, z, y);
    add(wy, x, z);
    add(wz, x, y);
    const [far, near] = RELIEF.out;
    const calm = lerp(RELIEF.calm.least, 1, smoothstep(0.25, 0.75, swell(x, y, z, RELIEF.calm.size)));
    return Math.max(RELIEF.least, ((large * far + small * near) / all + RELIEF.lift) * calm);
  }
}

/** Rock is mostly of one kind at a place, and the shares of the kinds say how often each comes: the edges between them are a metre or two wide. */
function here([blocks, slabs]: Kind, x: number, y: number, z: number): [number, number, number] {
  const dice = smoothstep(0.18, 0.82, swell(x + 311, y, z - 97, RELIEF.patch));
  const past = (edge: number) => smoothstep(edge - 0.07, edge + 0.07, dice);
  const [a, b] = [blocks > 0.98 ? 0 : past(blocks), blocks + slabs > 0.98 ? 0 : past(blocks + slabs)];
  return [1 - a, a * (1 - b), a * b];
}

/** Smooth random hills from 0 to 1, about `size` metres apart, in space. */
function swell(x: number, y: number, z: number, size: number): number {
  const [u, v, w] = [x / size, y / size, z / size];
  const [i, j, k] = [Math.floor(u), Math.floor(v), Math.floor(w)];
  const [fu, fv, fw] = [smoothstep(0, 1, u - i), smoothstep(0, 1, v - j), smoothstep(0, 1, w - k)];
  const row = (b: number, c: number) => lerp(dice(i, b, c), dice(i + 1, b, c), fu);
  return clamp(lerp(lerp(row(j, k), row(j + 1, k), fv), lerp(row(j, k + 1), row(j + 1, k + 1), fv), fw), 0, 1);
}
