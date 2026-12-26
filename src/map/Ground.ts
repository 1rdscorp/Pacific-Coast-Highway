/** "What is under this point?" for physics, cameras and placing things. Map coordinates. */
import { lerp, smoothstep } from '../core/math';
import type { MapSection } from './MapSection';
import { besideAsphalt } from './roadEdge';
import type { RoadLocation } from './RoadPath';
import { sampleTile } from './tileMesh';
import type { Surface } from './types';
import { besideRoad, GRAVEL } from './vergeShape';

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

/** The road counts for points up to this far from its centreline, metres. */
const REACH = 30;
/** From further below a bridge deck than this, you get the canyon floor. */
const UNDER_DECK = 2.5;

export class Ground {
  constructor(readonly section: MapSection) {}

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
    const at = road.locate(x, z, REACH);
    if (at) {
      const top = road.surface(at.s, at.d);
      if (top && (!top.bridge || y > top.height - UNDER_DECK)) {
        const surface = top.kind ?? besideAsphalt(road, at.s, at.d);
        return { height: top.height, nx: top.nx, ny: top.ny, nz: top.nz, surface, onRoad: true, bridge: top.bridge, s: at.s, d: at.d };
      }
    }
    const land = this.terrain(x, z);
    if (!land) return null;
    const len = Math.hypot(land.gx, 1, land.gz);
    const over = at ? this.overEdge(at) : Infinity;
    const height = this.withVerge(at, over, land.height);
    let surface: Surface | null = null;
    if (at && over < road.verge) {
      const p = road.at(at.s);
      const rise = (land.gz * p.tx - land.gx * p.tz) * Math.sign(at.d); // of the ground away from the road
      if (over < lerp(GRAVEL.edge, GRAVEL.atBank, smoothstep(GRAVEL.bank[0], GRAVEL.bank[1], rise))) surface = besideAsphalt(road, at.s, at.d);
    }
    surface ??= this.surfaceAt(x, z, Math.hypot(land.gx, land.gz), height);
    return { height, nx: -land.gx / len, ny: 1 / len, nz: -land.gz / len, surface, onRoad: false, bridge: false, s: at?.s ?? null, d: at?.d ?? null };
  }

  /** Only the height of that, for a third of the work. 0 where nothing is loaded. */
  height(x: number, z: number, y = Infinity): number {
    const road = this.section.road;
    const at = road.locate(x, z, REACH);
    if (at && Math.abs(at.d) <= road.edge(at.s, at.d)) {
      const height = road.height(at.s, at.d);
      if (!road.isBridge(at.s) || y > height - UNDER_DECK) return height;
    }
    const land = this.terrain(x, z);
    return land ? this.withVerge(at, at ? this.overEdge(at) : Infinity, land.height) : 0;
  }

  /** Metres from the outer edge of the drivable strip. There is no verge beside a bridge. */
  private overEdge(at: RoadLocation): number {
    const { road } = this.section;
    return road.isBridge(at.s) ? Infinity : Math.abs(at.d) - road.edge(at.s, at.d);
  }

  /** The terrain is sunk under the road's rim; the verge strip bridges from the gravel to the ground. */
  private withVerge(at: RoadLocation | null, over: number, land: number): number {
    const { road } = this.section;
    return at && over < road.verge ? Math.max(land, besideRoad(road, at.s, Math.sign(at.d), Math.max(0, over), land)) : land;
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
