/** "What is under this point?" for physics, cameras and placing things. Map coordinates. */
import { lerp, smoothstep } from '../core/math';
import type { Byway } from './Byway';
import type { MapSection } from './MapSection';
import { besideAsphalt } from './roadEdge';
import type { RoadLocation, RoadPath, RoadPoint } from './RoadPath';
import { sampleTile, type Slope } from './tileMesh';
import type { WaterHere } from './trail/Creeks';
import type { TrailSpot } from './trail/TrailGrid';
import type { Surface } from './types';
import { besideRoad, GRAVEL } from './vergeShape';

export interface GroundSample {
  height: number;
  nx: number; ny: number; nz: number;
  surface: Surface;
  /** On the asphalt, a bridge deck or the shoulder. */
  onRoad: boolean;
  bridge: boolean;
  /** Position along the highway, when near that. */
  s: number | null;
  d: number | null;
  /** Metres of water over it, in a creek. */
  water: number;
}

/** A place on the map, or above it. */
export interface Place { x: number; y: number; z: number }

/** The road counts for points up to this far from its centreline, metres. */
const REACH = 30;
/** From further below a bridge deck than this, you get the canyon floor. */
const UNDER_DECK = 2.5;
/** Whether something is hidden is looked at so often on the way there, metres, and what is so close to either end does not count. */
const LOOKS = 5;
const CLOSE = 3;
/** A byway counts for points up to this far from its centreline, and no further than this beyond its ends, metres. */
const BESIDE = 12;
const PAST_END = 0.05;

/** The net of a trail reaches so many times further beyond its edge than the strip beside a road, whose last part it hides under the land. */
const NET = 1.3;
/** So far beyond the edge of a trail, metres, the ground is that of the land. */
const TRODDEN = 0.35;
/** On a smaller road one is always further inside of that than of a trail, by so many metres. */
const ON_TOP = 100;

/** A smaller road near a place, where on it that is, and metres from its outer edge. */
interface Beside { byway: Byway; at: OnRoad; over: number }
type OnRoad = Pick<RoadLocation, 's' | 'd'>;

// Written anew for every question: hundreds of them are asked in a frame, and the browser would have to clean up what each one makes.
const stream = {} as WaterHere;
const spot = {} as TrailSpot;
const point = {} as RoadPoint;
const bareLand: Slope = { height: 0, gx: 0, gz: 0 };
const onHighway: RoadLocation = { s: 0, d: 0, distance: 0 };
const onByway: RoadLocation = { s: 0, d: 0, distance: 0 };
const beside = { at: { s: 0, d: 0 }, over: 0 } as Beside;

export class Ground {
  constructor(readonly section: MapSection) {}

  /** Bare terrain height, ignoring the road. Null where nothing is loaded. */
  terrain(x: number, z: number, out?: Slope): Slope | null {
    const t = this.section.finestTile(x, z);
    if (!t) return null;
    return sampleTile(this.section.manifest.terrain.cells, t.spacing, t.heights, (x - t.x0) / t.spacing, (z - t.z0) / t.spacing, out);
  }

  /**
   * The surface a thing at height `y` would land on. Give `y` near bridges: from well below the deck
   * you get the canyon floor, otherwise the deck.
   */
  sample(x: number, z: number, y = Infinity): GroundSample | null {
    const road = this.section.road;
    const at = road.locate(x, z, REACH, onHighway);
    const side = this.byway(x, z);
    const trail = side && this.onNet(side, at);
    if (trail) {
      const { byway, at: { s }, over } = side;
      const { tx, tz } = byway.at(s, point);
      const gx = trail.along * tx - trail.across * tz, gz = trail.along * tz + trail.across * tx;
      const len = Math.hypot(gx, 1, gz);
      const height = this.orLand(trail, x, z);
      return { height, nx: -gx / len, ny: 1 / len, nz: -gz / len, surface: this.trodden(byway, trail, x, z), onRoad: over <= 0, bridge: false, s: at?.s ?? null, d: at?.d ?? null, water: this.water(x, z, height) };
    }
    if (side && side.over <= 0 && !(at && Math.abs(at.d) <= road.value(at.d < 0 ? 'paved_l' : 'paved_r', at.s))) {
      const { byway } = side;
      const { height, nx, ny, nz } = byway.surface(side.at.s, side.at.d)!;
      const paved = Math.abs(side.at.d) <= byway.value(side.at.d < 0 ? 'paved_l' : 'paved_r', side.at.s);
      return { height, nx, ny, nz, surface: byway.kind === 'dirt' ? 'packed' : paved ? 'asphalt' : 'gravel', onRoad: true, bridge: false, s: at?.s ?? null, d: at?.d ?? null, water: this.water(x, z, height) };
    }
    if (at) {
      const top = road.surface(at.s, at.d);
      if (top && (!top.bridge || y > top.height - UNDER_DECK)) {
        const surface = top.kind ?? besideAsphalt(road, at.s, at.d);
        return { height: top.height, nx: top.nx, ny: top.ny, nz: top.nz, surface, onRoad: true, bridge: top.bridge, s: at.s, d: at.d, water: 0 };
      }
    }
    const land = this.terrain(x, z, bareLand);
    if (!land) return null;
    const len = Math.hypot(land.gx, 1, land.gz);
    const over = at ? this.overEdge(at) : Infinity;
    let height = this.withVerge(road, at, over, land.height);
    if (side) height = this.withVerge(side.byway, side.at, side.over, height);
    let surface: Surface | null = null;
    if (at && over < road.verge) {
      const p = road.at(at.s);
      const rise = (land.gz * p.tx - land.gx * p.tz) * Math.sign(at.d); // of the ground away from the road
      if (over < lerp(GRAVEL.edge, GRAVEL.atBank, smoothstep(GRAVEL.bank[0], GRAVEL.bank[1], rise))) surface = besideAsphalt(road, at.s, at.d);
    }
    surface ??= this.surfaceAt(x, z, Math.hypot(land.gx, land.gz), height);
    return { height, nx: -land.gx / len, ny: 1 / len, nz: -land.gz / len, surface, onRoad: false, bridge: false, s: at?.s ?? null, d: at?.d ?? null, water: this.water(x, z, height) };
  }

  /** The water of a creek at this place, or null: its level, and how fast it runs and which way. Whether it covers the ground there is another question. */
  creek(x: number, z: number, out: WaterHere): WaterHere | null {
    for (const creek of this.section.creeks) if (creek.at(x, z, out)) return out;
    return null;
  }
  private water(x: number, z: number, height: number): number {
    return Math.max(0, (this.creek(x, z, stream)?.level ?? -Infinity) - height);
  }

  /** Only the height of that, for a third of the work. 0 where nothing is loaded. */
  height(x: number, z: number, y = Infinity): number {
    const road = this.section.road;
    const at = road.locate(x, z, REACH, onHighway);
    const side = this.byway(x, z);
    const trail = side && this.onNet(side, at);
    if (trail) return this.orLand(trail, x, z);
    if (side && side.over <= 0 && !(at && Math.abs(at.d) <= road.value(at.d < 0 ? 'paved_l' : 'paved_r', at.s))) return side.byway.height(side.at.s, side.at.d);
    if (at && Math.abs(at.d) <= road.edge(at.s, at.d)) {
      const height = road.height(at.s, at.d);
      if (!road.isBridge(at.s) || y > height - UNDER_DECK) return height;
    }
    const land = this.terrain(x, z, bareLand);
    if (!land) return 0;
    const height = this.withVerge(road, at, at ? this.overEdge(at) : Infinity, land.height);
    return side ? this.withVerge(side.byway, side.at, side.over, height) : height;
  }

  /**
   * Whether hills and banks leave the view free from one place to the other. Only bare land counts: trees hide more than that, but nobody relies on them. Where no land has been loaded nothing is hidden.
   * Everybody asks here: drivers who want to know how far they see, the lamps that must not dazzle anybody, and whatever may only go when nobody sees it.
   */
  sees(from: Place, to: Place): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const far = Math.hypot(dx, dz);
    for (let m = CLOSE; m < far - CLOSE; m += LOOKS) {
      const t = m / far;
      if (this.bare(from.x + dx * t, from.z + dz * t) > from.y + dy * t) return false;
    }
    return true;
  }

  /** Height of the bare land, or far below the sea where none is loaded. */
  private bare(x: number, z: number): number {
    const tile = this.section.finestTile(x, z);
    if (!tile) return -Infinity;
    const { heights, spacing } = tile;
    const w = this.section.manifest.terrain.cells + 3;
    const u = (x - tile.x0) / spacing;
    const v = (z - tile.z0) / spacing;
    const c = Math.floor(u);
    const r = Math.floor(v);
    const k = (r + 1) * w + c + 1;
    return lerp(lerp(heights[k]!, heights[k + 1]!, u - c), lerp(heights[k + w]!, heights[k + w + 1]!, u - c), v - r);
  }

  /** Whether the net of a trail lies there, with its holes and steps. */
  onTrail(x: number, z: number): boolean {
    const side = this.byway(x, z);
    return !!side?.byway.net && !!this.onNet(side, this.section.road.locate(x, z, REACH, onHighway));
  }

  /** What the net of a trail says about this place, or null where there is none. The asphalt of the highway lies on top of it, and the shoulder on top of the strip beside it. */
  private onNet({ byway, at, over }: Beside, highway: RoadLocation | null): TrailSpot | null {
    if (!byway.net) return null;
    if (highway) {
      const { road } = this.section;
      const { s, d } = highway;
      if (Math.abs(d) <= (over > 0 ? road.edge(s, d) : road.value(d < 0 ? 'paved_l' : 'paved_r', s))) return null;
    }
    return byway.net.sample(at.s, at.d, spot);
  }

  /** Height of the net, or of the land where that comes through its outer edge. */
  private orLand({ height, past }: TrailSpot, x: number, z: number): number {
    return past > 0 ? Math.max(height, this.terrain(x, z, bareLand)?.height ?? -Infinity) : height;
  }

  private trodden({ level }: Byway, { height, rock, loose, grown, past }: TrailSpot, x: number, z: number): Surface {
    if (rock > 0.5) return 'rock';
    if (past > TRODDEN) {
      const land = this.terrain(x, z, bareLand);
      if (land) return this.surfaceAt(x, z, Math.hypot(land.gx, land.gz), height);
    }
    return loose > 0.5 ? 'gravel' : grown > 0.6 ? 'grass' : level === 'easy' ? 'packed' : 'dirt';
  }

  /** The smaller road at this place, or right beside it. Where a trail leaves one of dirt, that lies on top. */
  private byway(x: number, z: number): Beside | null {
    let least = Infinity;
    for (const byway of this.section.byways) {
      if (!byway.mayReach(x, z)) continue;
      const at = byway.locate(x, z, BESIDE, onByway);
      if (!at) continue;
      let over = Math.abs(at.d) - byway.edge(at.s, at.d);
      if (at.s === byway.length && byway.net && byway.net.length > byway.length) { // the net runs on, as if the trail did
        const further = Math.sqrt(Math.max(0, at.distance ** 2 - at.d ** 2));
        at.s += further;
        over = Math.max(over, further);
      } else if (at.distance > Math.abs(at.d) + PAST_END) continue; // it ends before that
      const rank = byway.net || over > 0 ? over : over - ON_TOP;
      if (over >= byway.verge * (byway.net ? NET : 1) || rank >= least) continue;
      least = rank;
      beside.byway = byway;
      beside.at.s = at.s;
      beside.at.d = at.d;
      beside.over = over;
    }
    return least < Infinity ? beside : null;
  }

  /** Metres from the outer edge of the drivable strip. There is no verge beside a bridge. */
  private overEdge(at: RoadLocation): number {
    const { road } = this.section;
    return road.isBridge(at.s) ? Infinity : Math.abs(at.d) - road.edge(at.s, at.d);
  }

  /** The terrain is sunk under the road's rim; the verge strip bridges from the gravel to the ground. */
  private withVerge(road: RoadPath, at: OnRoad | null, over: number, land: number): number {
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
