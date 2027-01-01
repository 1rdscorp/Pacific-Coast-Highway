/**
 * The shape of a trail on top of its smooth path: a little roughness everywhere, two worn tracks, and the obstacles that trails.json lists. A pure function of the place, so that what is drawn, what is solid
 * and what a tyre asks for are one and the same: TrailGrid.ts takes it at the corners of a fine net, and everybody uses that net.
 */
import { clamp, lerp, smoothstep } from '../../core/math';
import type { TrailShape } from '../types';
import { insideOf, noise, SHAPES, TRACK, wander, type Relief, type Stretch } from './obstacles';

/** Deeper and higher than this nothing gets, metres. tools/map sinks the land under a trail by more than `deepest`. */
export const LIMITS = { deepest: 0.6, highest: 1.1 } as const;
/** Where it leaves a road, and where it comes back to one, a trail is as smooth as that for so many metres. */
const JOINS = 12;
/** There it has the gravel of that road on it, up to the first number and then less and less, metres. Tyres have dragged it along, in tongues that are as long as the third number. */
const GRAVEL = { full: 3, gone: 12, tongues: 9 };
/** All of it dies away beyond the edge within so many metres. */
const FADES = 0.9;
/** Obstacles are looked up by stretches of so many metres. */
const STRETCH = 4;
/** Half the width of a wheel track, metres, and how much deeper it lies than the ground beside it, as a share of the roughness. */
const TRACKS = { wide: 0.3, deep: 0.35 };
/** Where a trail is as wide as this to both sides, metres, everybody goes his own way: from the first number on the tracks fade, and from the second on there are none. */
const SPREADS = [2.8, 4.5] as const;
/** What wheels push aside lies along both edges: so far inside them, half as wide as the second number, metres, and as high as this share of the roughness. */
const SPOIL = { inside: 0.3, wide: 0.28, high: 0.5, loose: 0.75 };
/** Share of the ground beside the tracks that grass covers if nobody says otherwise. */
const GRASS = 0.35;

const pow2 = (v: number): number => v * v;

export class TrailRelief {
  private readonly rough: number;
  private readonly grass: number;
  private readonly stretches: Stretch[][];

  /** `length` is that of the trail. It `returns` if its end lies on a road as well. */
  constructor({ rough, grass = GRASS, obstacles }: TrailShape, private readonly length: number, private readonly returns = false) {
    this.rough = rough;
    this.grass = grass;
    this.stretches = Array.from({ length: Math.ceil(length / STRETCH) + 1 }, () => []);
    for (const o of obstacles) {
      if (o.kind === 'boulder') continue;
      for (let k = Math.max(0, Math.floor(o.from / STRETCH)); k <= Math.min(this.stretches.length - 1, Math.floor(o.to / STRETCH)); k++) this.stretches[k]!.push(o);
    }
  }

  /** The ground at a place on the trail. `edge` is how far it reaches to that side, and `least` how far to the side where it is narrower. */
  at(s: number, d: number, edge: number, least: number, out: Relief): Relief {
    out.high = out.rock = out.loose = out.worn = out.leaves = 0;
    out.grown = 1;
    out.grass = this.grass;
    const ends = smoothstep(0, JOINS, s) * (this.returns ? smoothstep(0, JOINS, this.length - s) : 1);
    const near = this.returns ? Math.min(s, this.length - s) : s;
    const earth = near > GRAVEL.gone + GRAVEL.tongues ? 1 : smoothstep(GRAVEL.full, GRAVEL.gone, near + GRAVEL.tongues * (0.7 * noise(2, s / 3, d, 23) + 0.3 * noise(1, s / 2, d, 9) - 0.5));
    const across = 1 - smoothstep(edge, edge + FADES, Math.abs(d));
    const share = ends * across;
    if (across <= 0) return out;
    for (const o of this.stretches[clamp(Math.floor(s / STRETCH), 0, this.stretches.length - 1)]!) {
      const inside = insideOf(o, s, d);
      if (inside > 0) SHAPES[o.kind](o, s, d, inside, out);
    }
    // everybody drives in the same two tracks. Loose stuff gathers along the edges, and grass grows where nobody drives
    const spread = smoothstep(...SPREADS, least);
    const track = (1 - spread) * Math.exp(-pow2((Math.abs(d - wander(s)) - TRACK) / TRACKS.wide));
    const spoil = Math.exp(-pow2((edge - SPOIL.inside * (0.2 + 1.8 * noise(1, s, d < 0 ? 17 : 23, 37)) - Math.abs(d)) / SPOIL.wide)) * (1 - out.rock);
    const coarse = noise(2, s, d, 9);
    const blotch = 0.5 + 0.85 * (noise(1, s, d, 31) - 0.5) + 0.75 * (noise(0, s, d + 11, 53) - 0.5); // two that do not repeat together, or one would see the same tufts every 31 m
    const lumps = 0.75 * (noise(0, s, 1.3 * d, 27) - 0.5) + 0.45 * (noise(0, s, d, 11) - 0.5) + 0.25 * (coarse - 0.5) + 0.1 * (noise(3, s, d, 15) - 0.5);
    out.high += this.rough * (lumps * (1 - TRACKS.deep * track) - TRACKS.deep * track + SPOIL.high * spoil * blotch);
    out.worn = Math.max(Math.max(out.worn, track * out.grown) * (0.5 + 0.7 * noise(1, s, Math.sign(d) * 5, 41)), 0.6 * spread * smoothstep(0.4, 0.7, blotch)) * (1 - out.rock);
    out.loose = Math.max(out.loose, SPOIL.loose * spoil * smoothstep(0.3, 0.6, 0.6 * coarse + 0.4 * blotch));
    const bare = lerp(1.05, 0, out.grass);
    out.grown *= (1 - track) * smoothstep(bare, bare + 0.22, blotch + 0.35 * noise(2, s, d, 13) - 0.1);
    out.high = clamp(out.high, -LIMITS.deepest, LIMITS.highest) * share;
    out.rock *= share;
    out.loose = lerp(1, out.loose, earth) * across;
    out.worn *= share;
    out.leaves *= share * (1 - out.rock);
    out.grown *= share;
    return out;
  }
}
