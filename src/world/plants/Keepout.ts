/** Where plants must not stand: on the road and on the small roads that traffic uses, in creeks, through rails, under bridges, in houses or in front of signs. */
import type { Byway } from '../../map/Byway';
import { growsFrom } from '../../map/roadEdge';
import type { RoadPath, RoadPoint } from '../../map/RoadPath';
import type { Creek } from '../../map/trail/Creeks';
import type { BuildingInfo, Features, SignInfo } from '../../map/types';
import { GROWING } from './species';

const LANE_CENTRE = 1.8;
const EYE_HEIGHT = 1.15; // of a driver in a low car, above the road
const PANEL_BOTTOM = 0.8; // of the lowest signs, above their ground
const SIGHT_STEP = 7; // metres between the eye positions checked along the way to a sign
const ROAD_REACH = 34; // further than the widest pullout plus the largest tree
const SIDE_ROAD = 2.4; // half the width of a small road that leaves the highway
const BYWAY_REACH = 14; // a smaller road counts for spots up to this far from its middle
const BYWAY_CLEAR = 0.5; // so much free ground there is beside it
const TUFT = 0.25; // grass between the wheel tracks of a trail is as low as that on a shoulder so far beyond the bare strip
const PAST_END = 0.1; // where a smaller road ends, its ground counts for spots up to this far further on
const BANK = 0.3; // and beside the water of a creek
const TRUNK = 0.8; // more than this of a tree may not reach over such a road: only its leaves do

/** A straight piece of a side road: where it begins, which way it goes, and how far. */
interface Piece { x: number; z: number; ux: number; uz: number; length: number }
/** Something that shall be seen: where it stands, the height of the ground there, and the eyes that look at it from the road. */
export interface Sight { x: number; z: number; foot: number; eyes: readonly { x: number; y: number; z: number }[] }
interface House { x: number; z: number; cos: number; sin: number; halfW: number; halfL: number }

/** How a spot relates to the road. */
export interface RoadSide {
  /** Metres from the middle of the road. Infinity when no road is near. */
  across: number;
  /** Metres beyond the gravel edge, or beyond the clear strip behind a guardrail. Infinity when no road is near. */
  gap: number;
  /** Metres beyond the gravel edge where the strip that joins it to the ground covers the terrain. Else Infinity. */
  past: number;
  /** Heights at the two edges of that strip, how wide it is, metres, and by how much the ground on it is rougher than smooth: beside a trail. */
  inner: number;
  outer: number;
  reach: number;
  rough: number;
  /** Metres beyond the bare strip along the asphalt, for weeds that grow on the shoulder. Then `gap` is less than 0, and `inner` the height of the ground there. */
  grown?: number;
}

export class Keepout {
  private readonly railed: Uint8Array;
  private readonly sights: Sight[];
  private readonly houses: House[];
  /** Road stations close to the current square. Searching these few is much quicker than asking the whole road. */
  private readonly stations: number[] = [];
  private nearSights: Sight[] = [];
  private nearHouses: House[] = [];
  private readonly pieces: Piece[];
  private nearPieces: Piece[] = [];

  /** The finished smaller roads, and those of them that come near the current square. */
  private nearByways: Byway[] = [];
  private nearCreeks: Creek[] = [];

  /** `sights` are signs that are not in the list of the map: those of the trails. */
  constructor(private readonly road: RoadPath, features: Features, private readonly byways: readonly Byway[] = [], private readonly creeks: readonly Creek[] = [], sights: readonly Sight[] = []) {
    // one byte per road station: 1 = guardrail on the left, 2 = on the right
    this.railed = new Uint8Array(road.count);
    for (const g of features.guardrails) {
      for (let i = Math.floor(g.s0 / road.spacing); i <= Math.ceil(g.s1 / road.spacing); i++) if (i >= 0 && i < road.count) this.railed[i]! |= g.side === 'l' ? 1 : 2;
    }
    this.sights = [...features.signs.map((q) => sightLine(road, q)), ...sights];
    this.houses = features.buildings.map(house);
    this.pieces = (features.sideRoads ?? []).flatMap(({ points }) => points.slice(1).map(([bx, bz], k) => {
      const [x, z] = points[k]!;
      const length = Math.hypot(bx - x, bz - z);
      return { x, z, ux: (bx - x) / length, uz: (bz - z) / length, length };
    }));
  }

  /** Call before asking about spots in a square: picks out the few things that matter there. */
  enter(x0: number, z0: number, size: number): void {
    const cx = x0 + size / 2;
    const cz = z0 + size / 2;
    const r = size * 0.71;
    this.stations.length = 0;
    if (this.road.locate(cx, cz, r + ROAD_REACH)) {
      const { x, z } = this.road.ch;
      for (let i = 0; i < this.road.count; i++) if (Math.abs(x[i]! - cx) < size / 2 + ROAD_REACH && Math.abs(z[i]! - cz) < size / 2 + ROAD_REACH) this.stations.push(i);
    }
    this.nearSights = this.sights.filter((q) => Math.hypot(q.x - cx, q.z - cz) < r + GROWING.signSight + 5);
    this.nearHouses = this.houses.filter((q) => Math.hypot(q.x - cx, q.z - cz) < r + Math.hypot(q.halfW, q.halfL) + 4);
    this.nearByways = this.byways.filter((b) => b.mayReach(cx, cz) && b.locate(cx, cz, r + BYWAY_REACH));
    this.nearCreeks = this.creeks.filter((creek) => creek.near(cx, cz, r + TRUNK));
    this.nearPieces = this.pieces.filter((q) => far(q, cx, cz) < r + SIDE_ROAD + TRUNK);
  }

  /** Whether the road comes near the current square. */
  get nearRoad(): boolean {
    return this.stations.length > 0 || this.nearByways.length > 0;
  }

  /** Metres from a spot to the edge of the gravel beside the road, less than 0 on it. Infinity where no road is near. */
  beyond(x: number, z: number): number {
    const at = this.locate(x, z);
    return Math.min(at ? Math.abs(at.d) - this.road.edge(at.s, at.d) : Infinity, this.besideByway(x, z));
  }

  /** The same for the smaller roads. */
  private besideByway(x: number, z: number): number {
    let least = Infinity;
    for (const byway of this.nearByways) {
      const at = byway.locate(x, z, BYWAY_REACH);
      if (at) least = Math.min(least, at.distance - byway.edge(at.s, at.d));
    }
    return least;
  }

  /** For weeds: where they are left standing on a trail, or null. */
  private onTrail(x: number, z: number, out: RoadSide): RoadSide | null {
    for (const { net } of this.nearByways) {
      const at = net?.path.locate(x, z, BYWAY_REACH);
      if (!at || at.distance > Math.abs(at.d) + PAST_END || Math.abs(at.d) > net!.path.edge(at.s, at.d)) continue;
      const height = net!.grass(at.s, at.d);
      if (height === null) return null;
      out.gap = -TUFT;
      out.grown = TUFT;
      out.inner = height;
      return out;
    }
    return null;
  }

  /** Beside a trail a strip joins it to the land, like that of the highway. */
  private besideTrail(x: number, z: number, out: RoadSide): void {
    for (const { net } of this.nearByways) {
      const at = net?.path.locate(x, z, BYWAY_REACH);
      if (at && net!.beside(at.s, at.d, out)) return;
    }
  }

  private readonly place = { s: 0, d: 0, station: 0 };
  /** Position along and across the road, or null where none of it is near. */
  private locate(x: number, z: number): { s: number; d: number; station: number } | null {
    const { road, place } = this;
    const { x: px, z: pz } = road.ch;
    let nearest = -1;
    let least = ROAD_REACH * ROAD_REACH;
    for (const i of this.stations) {
      const q = (px[i]! - x) ** 2 + (pz[i]! - z) ** 2;
      if (q < least) {
        least = q;
        nearest = i;
      }
    }
    if (nearest < 0) return null;
    // measured from the nearest station
    const a = Math.max(0, nearest - 1);
    const b = Math.min(road.count - 1, nearest + 1);
    const length = Math.hypot(px[b]! - px[a]!, pz[b]! - pz[a]!);
    const tx = (px[b]! - px[a]!) / length;
    const tz = (pz[b]! - pz[a]!) / length;
    const dx = x - px[nearest]!;
    const dz = z - pz[nearest]!;
    place.s = nearest * road.spacing + dx * tx + dz * tz;
    place.d = dz * tx - dx * tz;
    place.station = nearest;
    return place;
  }

  /** Room between a spot and the road, or null where nothing may stand at all. `creeps` is for weeds: they also grow on shoulders where nobody stops. */
  roadside(x: number, z: number, radius: number, out: RoadSide, creeps = false): RoadSide | null {
    out.across = out.gap = out.past = Infinity;
    out.grown = out.rough = 0;
    for (const piece of this.nearPieces) if (far(piece, x, z) < SIDE_ROAD + Math.min(radius, TRUNK)) return null;
    if (this.nearByways.length && this.besideByway(x, z) < (creeps ? 0.15 : BYWAY_CLEAR) + Math.min(radius, TRUNK)) return creeps ? this.onTrail(x, z, out) : null;
    for (const creek of this.nearCreeks) if (creek.beside(x, z) < BANK + Math.min(radius, TRUNK) / 2) return null;
    const { road } = this;
    const at = this.locate(x, z);
    this.besideTrail(x, z, out);
    if (!at) return out;
    const { s, d, station } = at;
    const across = (out.across = Math.abs(d));
    if (road.isBridge(s)) return across < GROWING.bridgeHalfWidth + radius ? null : out;
    const edge = road.edge(s, d);
    out.gap = across - edge;
    const open = s > 0 && s < road.length && !road.isBridge(s - GROWING.offBridge) && !road.isBridge(s + GROWING.offBridge);
    const weeds = creeps && open ? across - growsFrom(road, s, d) : 0;
    if (out.gap < 0) {
      if (weeds <= 0) return null;
      out.grown = weeds;
      out.inner = road.height(s, d);
      return out;
    }
    if (out.gap < road.verge) {
      out.past = out.gap;
      out.inner = road.height(s, Math.sign(d) * edge);
      out.outer = road.value(d < 0 ? 'verge_l' : 'verge_r', s);
      out.reach = road.verge;
      out.rough = 0;
    }
    if (weeds <= 0 && this.railed[station]! & (d < 0 ? 1 : 2)) {
      out.gap -= GROWING.railGap;
      if (out.gap < 0) return null;
    }
    return out;
  }

  /** True when a plant with this foot, radius and height would stand in a house or hide a sign. */
  blocks(x: number, y: number, z: number, radius: number, height: number): boolean {
    for (const h of this.nearHouses) {
      const dx = x - h.x;
      const dz = z - h.z;
      const margin = 0.6 + Math.min(radius, 2.5);
      if (Math.abs(dx * h.cos - dz * h.sin) < h.halfW + margin && Math.abs(dx * h.sin + dz * h.cos) < h.halfL + margin) return true;
    }
    const top = y + height;
    for (const q of this.nearSights) {
      if (top > q.foot + 0.35 && Math.hypot(x - q.x, z - q.z) < radius + 1.1) return true;
      for (const e of q.eyes) {
        // nearest point of the line from the sign to the driver's eye
        const ex = e.x - q.x;
        const ez = e.z - q.z;
        const t = ((x - q.x) * ex + (z - q.z) * ez) / (ex * ex + ez * ez);
        if (t < 0 || t > 1) continue;
        const line = q.foot + PANEL_BOTTOM + (e.y - q.foot - PANEL_BOTTOM) * t;
        if (top > line && Math.hypot(x - q.x - ex * t, z - q.z - ez * t) < radius + 0.5) return true;
      }
    }
    return false;
  }
}

/** Metres from a spot to a piece of a side road. */
function far({ x, z, ux, uz, length }: Piece, px: number, pz: number): number {
  const along = Math.min(length, Math.max(0, (px - x) * ux + (pz - z) * uz));
  return Math.hypot(px - x - ux * along, pz - z - uz * along);
}

/** Where drivers are when they should be able to read a sign. */
function sightLine(road: RoadPath, { x, y, z, s, face }: SignInfo): Sight {
  const p = {} as RoadPoint;
  const steps = Math.round(GROWING.signSight / SIGHT_STEP);
  return {
    x, z, foot: y,
    eyes: Array.from({ length: steps }, (_, k) => {
      road.at(s - face * (k + 1) * SIGHT_STEP, p);
      return { x: p.x - p.tz * LANE_CENTRE * face, y: p.y + EYE_HEIGHT, z: p.z + p.tx * LANE_CENTRE * face };
    }),
  };
}

function house(b: BuildingInfo): House {
  return { x: b.x, z: b.z, cos: Math.cos(b.yaw), sin: Math.sin(b.yaw), halfW: b.w / 2, halfL: b.l / 2 };
}
