/** "What is under this point?" for physics, cameras and placing things. Map coordinates. */
import type { MapSection } from './MapSection';
import { sampleTile } from './tileMesh';
import type { Surface } from './types';
import { besideRoad } from './vergeShape';

export interface GroundSample {
  height: number;
  nx: number; ny: number; nz: number;
  surface: Surface;
  /** On the asphalt, a bridge deck or the shoulder. */
  onRoad: boolean;
  bridge: boolean;
  /** Road position, when near the road. */
  s: number | null;
  d: number | null;
}

export class Ground {
  constructor(private readonly section: MapSection) {}

  /** Bare terrain height, ignoring the road. Null where nothing is loaded. */
  terrain(x: number, z: number): { height: number; gx: number; gz: number } | null {
    const t = this.section.finestTile(x, z);
    if (!t) return null;
    return sampleTile(this.section.manifest.terrain.cells, t.spacing, t.heights, (x - t.x0) / t.spacing, (z - t.z0) / t.spacing);
  }

  /**
   * The surface a thing at height `y` would land on. Give `y` near bridges: from well below the deck
   * you get the canyon floor, otherwise the deck.
   */
  sample(x: number, z: number, y = Infinity): GroundSample | null {
    const road = this.section.road;
    const at = road.locate(x, z, 30);
    const land = this.terrain(x, z);
    if (at) {
      const top = road.surface(at.s, at.d);
      if (top && (!top.bridge || y > top.height - 2.5)) {
        return { height: top.height, nx: top.nx, ny: top.ny, nz: top.nz, surface: top.kind, onRoad: true, bridge: top.bridge, s: at.s, d: at.d };
      }
    }
    if (!land) return null;
    const len = Math.hypot(land.gx, 1, land.gz);
    let height = land.height;
    if (at) {
      // the terrain is sunk under the road's rim; the verge strip bridges from the gravel to the ground
      const over = Math.abs(at.d) - road.edge(at.s, at.d);
      if (over < road.verge && !road.isBridge(at.s)) {
        height = Math.max(height, besideRoad(road, at.s, Math.sign(at.d), Math.max(0, over), land.height));
      }
    }
    return {
      height, nx: -land.gx / len, ny: 1 / len, nz: -land.gz / len, surface: this.surfaceAt(x, z, Math.hypot(land.gx, land.gz), height),
      onRoad: false, bridge: false, s: at?.s ?? null, d: at?.d ?? null,
    };
  }

  height(x: number, z: number, y = Infinity): number {
    return this.sample(x, z, y)?.height ?? 0;
  }

  private surfaceAt(x: number, z: number, slope: number, height: number): Surface {
    if (height < 0) return 'water';
    const t = this.section.finestTile(x, z)!;
    const cells = this.section.manifest.terrain.cells;
    const c = Math.min(cells, Math.max(0, Math.round((x - t.x0) / t.spacing)));
    const r = Math.min(cells, Math.max(0, Math.round((z - t.z0) / t.spacing)));
    const k = (r * (cells + 1) + c) * 4;
    const g = t.attributes.ground;
    if (slope > 1.1 || g[k]! > 140) return 'rock';
    if (g[k + 1]! > 120) return 'sand';
    if (g[k + 2]! > 130) return 'dirt';
    return 'grass';
  }
}
