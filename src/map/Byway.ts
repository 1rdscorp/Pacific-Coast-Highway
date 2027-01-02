/**
 * A real road that leaves the highway and can be driven like it: up to a lighthouse, over the mountains, into a canyon. tools/map/pch_map/byways.py makes them.
 *
 * It is a RoadPath of its own, with its own `s` and `d`. Where it leaves another road, and where it comes back to one, it takes on the shape of that one, so that no wheel feels a step.
 */
import { lerp, smoothstep } from '../core/math';
import { RoadPath } from './RoadPath';
import { noise } from './trail/obstacles';
import type { TrailGrid } from './trail/TrailGrid';
import type { BywayInfo, Difficulty, RoadChannel } from './types';

/** So far along itself it looks whether the other road is still near, metres; and so far beyond the edge of that one it goes over into its own shape. */
const NEAR = 45;
const JOINS = 4;
/** The same where it leaves another byway, because the two may go on right beside each other at different heights. */
const FORKS = 0.5;
/** On the asphalt of the other road it lies this far below that, and beside it this far above, metres: so one drives on only one of them, and feels no edge. RoadMaterial.ts sees to it that one also sees only one. */
const UNDER = -0.04;
const OVER = 0.006;
/** A trail dives further under the asphalt, because it is drawn with the net of the land and nothing else hides it there: so deep, metres, and from there on out to the edge of it. The others go over from just inside the edge to this far out. */
const DIVES = { deep: -0.3, from: -0.3, to: -0.05 };
const MEETS = { deep: UNDER, from: -0.1, to: 0.5 };
/** Its earth lies on the gravel beside the asphalt where the wheels drag it, and thins out in patches over so many metres, towards its own edges and the asphalt: there it goes under the gravel, by so much. */
const THINS = { within: 1.5, under: -0.015, over: 0.015 };
/** Where the other road is of dirt, it keeps off all of that but so much along its edge, metres. */
const LIP = 1.2;

export class Byway extends RoadPath {
  readonly id: string;
  readonly name: string;
  /** What it is made of. */
  readonly kind: BywayInfo['kind'];
  /** How difficult it is, if it is a trail. */
  readonly level: Difficulty | null;
  /** It comes back to the highway at its end. Others stop there. */
  readonly returns: boolean;
  /** It leaves the highway, and not another one of these roads. */
  readonly joins: boolean;
  /** Its name where there is little room. */
  readonly short: string;
  /** The net of its ground, if it is a trail. */
  net: TrailGrid | null = null;
  /** A square around it, and a little more, map metres. */
  private readonly box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  /** Where on the other road a place lies: used again, because heights are asked for hundreds of times in a frame. */
  private readonly there = { s: 0, d: 0, distance: 0 };

  constructor(info: BywayInfo, channels: Record<RoadChannel, Float32Array>, private readonly from: RoadPath, private readonly highway: RoadPath) {
    super(channels, info.road.spacing, info.road.verge);
    ({ id: this.id, name: this.name, kind: this.kind, returns: this.returns } = info);
    this.joins = !info.from;
    this.level = info.level ?? null;
    this.short = info.short ?? info.name;
    const { box } = this;
    for (let k = 0; k < this.count; k++) {
      box.x0 = Math.min(box.x0, channels.x[k]! - NEAR);
      box.x1 = Math.max(box.x1, channels.x[k]! + NEAR);
      box.z0 = Math.min(box.z0, channels.z[k]! - NEAR);
      box.z1 = Math.max(box.z1, channels.z[k]! + NEAR);
    }
  }

  /** Quickly says no for most places on the map. */
  mayReach(x: number, z: number): boolean {
    const { x0, z0, x1, z1 } = this.box;
    return x > x0 && x < x1 && z > z0 && z < z1;
  }

  /** The highway, or the byway, that it touches at this place, or null along the way. */
  private other(s: number): RoadPath | null {
    return s < NEAR ? this.from : this.returns && s > this.length - NEAR ? this.highway : null;
  }

  override height(s: number, d: number): number {
    const own = super.height(s, d);
    const other = this.other(s);
    if (!other) return own;
    const p = this.at(s, here);
    const at = other.locate(p.x - p.tz * d, p.z + p.tx * d, 30, this.there);
    if (!at) return own;
    const across = Math.abs(at.d);
    const share = 1 - smoothstep(0, this.joins ? JOINS : FORKS, across - other.edge(at.s, at.d));
    if (share <= 0) return own;
    const trail = this.kind === 'trail';
    const paved = other.value(at.d < 0 ? 'paved_l' : 'paved_r', at.s) || (trail ? other.edge(at.s, at.d) - LIP : 0);
    const { deep, from, to } = trail ? DIVES : MEETS;
    const over = trail ? lerp(THINS.under, THINS.over, this.covers(s, d, across - paved)) : OVER;
    return lerp(own, other.height(at.s, at.d) + lerp(deep, over, smoothstep(from, to, across - paved)), share);
  }

  /** Whether the earth of a trail lies on the gravel of the other road, 0 to 1. `out` is how far the asphalt is away. */
  private covers(s: number, d: number, out: number): number {
    const thick = Math.min(this.edge(s, d) - Math.abs(d), out) / THINS.within;
    return smoothstep(0.1, 0.85, thick + 0.9 * (noise(2, s, d, 21) - 0.5) + 0.5 * (noise(1, s, d, 9) - 0.5));
  }
}

const here = {} as ReturnType<RoadPath['at']>;
