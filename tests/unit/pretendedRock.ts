/** Rock faces for tests: of steps and slabs in place of the scans of real rock, which only a browser can read. */
import type * as THREE from 'three';
import { random } from '../../src/core/math';
import type { MapSection, TileData } from '../../src/map/MapSection';
import type { RockFaces } from '../../src/physics/CragColliders';
import { buildCrag, type CragMesh } from '../../src/world/rocks/crag';
import { cutUp, distanceTo, onMap, type SolidPiece } from '../../src/world/rocks/pieces';
import { Relief } from '../../src/world/rocks/relief';
import { Roadside } from '../../src/world/terrain/roadside';

const SIZE = 64;
export const relief = new Relief([0, 1, 2].map((plane) => {
  const rnd = random(plane + 1);
  const blocks = Float32Array.from({ length: 64 }, rnd);
  return Float32Array.from({ length: SIZE * SIZE }, (_, k) => blocks[(Math.floor(k / SIZE / 8) * 8 + Math.floor((k % SIZE) / 8)) % 64]!);
}), SIZE);

/** The face in one quarter of a tile. `beside` tells where the gravel beside the road lies. */
export function rockOf(t: TileData, cells: number, quarter: number, beside: Uint8Array | null): CragMesh | null {
  const { x0, z0, heights, attributes: { ground, sky = new Uint8Array(ground.length) } } = t;
  return buildCrag({ cells, quarter, x0, z0, heights, ground, sky, beside }, relief, () => [0.5, 0.3, 0.2]);
}

/** Stands in for world/rocks/Crags.ts, which has a worker make the faces: here they are there at once, wherever the finest land is. */
export class TestFaces implements RockFaces {
  private readonly made = new Map<string, SolidPiece[]>();
  private readonly side: Roadside;

  constructor(private readonly section: Pick<MapSection, 'road' | 'tile' | 'manifest'>) {
    this.side = new Roadside(section.road);
  }

  *near(at: THREE.Vector3, reach: number): Generator<SolidPiece> {
    const half = this.section.manifest.terrain.cells / 2;
    const [lo, hi] = [(v: number) => Math.floor((v - reach) / half), (v: number) => Math.floor((v + reach) / half)];
    for (let i = lo(at.x); i <= hi(at.x); i++) {
      for (let j = lo(at.z); j <= hi(at.z); j++) for (const piece of this.quarter(i, j, half)) if (distanceTo(piece, at) < reach) yield piece;
    }
  }

  private quarter(i: number, j: number, half: number): SolidPiece[] {
    const key = `${i}/${j}`;
    let pieces = this.made.get(key);
    if (!pieces) {
      const tile = this.section.tile(0, i >> 1, j >> 1);
      const mesh = tile && rockOf(tile, 2 * half, (i & 1) + 2 * (j & 1), this.side.mark(tile, 2 * half, true));
      this.made.set(key, (pieces = mesh ? onMap(key, i * half, j * half, cutUp(mesh)) : []));
    }
    return pieces;
  }
}
