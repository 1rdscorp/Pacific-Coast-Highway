/**
 * Rocks that lie on a trail on purpose: fields of them, and single boulders. They are half buried and solid for wheels, so that one climbs over them or picks a way between them. rocks/Rocks.ts draws them
 * with the loose rocks of the land, and physics/RockColliders.ts makes them solid. They are the same on all picture settings, or a trail would drive differently on each. Only the small stones between them
 * are for the eye alone.
 */
import { dice } from '../../core/dice';
import { clamp, lerp } from '../../core/math';
import { noise, TRACK, type Boulder, type Obstacle, type Relief, type Stretch } from '../../map/trail/obstacles';
import type { RoadPoint } from '../../map/RoadPath';
import { PIECE, type TrailGrid, type TrailSpot } from '../../map/trail/TrailGrid';
import { lying, SHAPES, type Rock } from '../rocks/scatter';

/** How high and how deep rocks reach from their middle where their models are missing, for each metre of half their width: they are about two thirds as high as they are wide. */
const FLAT = 0.66;
/** At most so much of a rock stands out of the ground, as a share of all its height. */
const OUT = 0.8;
const FIELD = {
  /** One spot for a rock every so many times the largest half width, and how many of them are taken. */
  apart: 2, taken: 0.8,
  /** Half the width of the smallest, as a share of that of the largest. */
  least: 0.35,
  /** They lie up to so far beyond the edge, metres. */
  beyond: 0.5,
  /** Tipped over by up to this share of what a loose stone is. */
  tilt: 0.3,
  /** The better line: two lanes wind through the field as far apart as the wheels, by so many metres to either side. Rocks in them are so much smaller, and no larger one beside them reaches so far into them, metres. */
  swing: 0.9, smaller: 0.45, reaches: 0.12,
  /** In a ford the water has turned and worn them: no flatter than this, half the width for each metre that they stand out, and none that stands out less than the second number, metres. They would look like stains. */
  washed: { flat: 4.5, least: 0.016 },
};
/** Of rock that lies in the sun, of what a creek has washed, and of small stones on dry ground and in water, which are paler because nothing grows on them. Red, green and blue, 0 to 255. */
export const COLOURS = { rock: [158, 142, 118], washed: [134, 131, 124], stone: [184, 166, 140], pebble: [160, 156, 146] } as const;
/** Small stones: half their width, metres, those out of a hole so many times as large, and how many of them lie on a square metre, or have been thrown out of one. */
const CRUMBS = { size: [0.035, 0.11], dug: 1.35, many: { rocks: 2.2, ford: 5, gully: 1.2, stones: 2.6, holes: 9 } as Partial<Record<Stretch['kind'], number>> };

/** Corners of the solid shape of a rock one metre to each side, x, y, z, x, y, z..., or null if its model is missing: RockGround.corners(). */
export type Corners = (shape: number) => ArrayLike<number> | null;

/** The ground round a hole is so bare, as a share. */
const RIM = 0.3;

const spot = {} as TrailSpot;
const here = {} as Relief;
const point = {} as RoadPoint;

/**
 * A rock at a place on the trail whose highest corner stands so many metres out of the ground. It leans as the ground does, or on a side slope its lower side would hang in the air. If it `grows`, one that is too
 * flat for that is made larger; others stand out less.
 */
function seated(net: TrailGrid, s: number, d: number, size: number, stands: number, shape: number, [tilt, turn, way]: readonly [number, number, number], colour: Rock['colour'], corners: Corners | null, grows = false): Rock | null {
  if (!net.sample(s, d, spot)) return null;
  const { path } = net;
  const along = path.height(s + 0.5, d) - path.height(s - 0.5, d), across = path.height(s, d + 0.5) - path.height(s, d - 0.5);
  const { x: x0, z: z0, tx, tz } = path.at(s, point);
  const [x, z] = [x0 - tz * d, z0 + tx * d];
  const lean: Rock['lean'] = [along * tx - across * tz, along * tz + across * tx];
  const lies = lying(tilt, turn, way, lean);
  const [low, high] = reaches(corners?.(shape) ?? null, lies, lean);
  if (grows) size = Math.max(size, stands / (OUT * (high - low)));
  const y = spot.height + (Math.min(stands, OUT * (high - low) * size) - high * size) * Math.hypot(1, ...lean);
  return { x, y, z, size, shape, turn: lies, ground: spot.height, lean, from: { x, z }, climb: true, colour };
}

/** How far into the ground and out of it a shape reaches from its middle when it is turned like this, for ground that leans like that. */
function reaches(corners: ArrayLike<number> | null, [i, j, k, w]: Rock['turn'], [gx, gz]: Rock['lean']): [low: number, high: number] {
  if (!corners) return [-FLAT, FLAT];
  const up = 1 / Math.hypot(gx, 1, gz);
  const [nx, ny, nz] = [-gx * up, up, -gz * up];
  // the way out of the ground, as the rock sees it
  const a = nx * (1 - 2 * (j * j + k * k)) + ny * 2 * (i * j + k * w) + nz * 2 * (i * k - j * w);
  const b = nx * 2 * (i * j - k * w) + ny * (1 - 2 * (i * i + k * k)) + nz * 2 * (j * k + i * w);
  const c = nx * 2 * (i * k + j * w) + ny * 2 * (j * k - i * w) + nz * (1 - 2 * (i * i + j * j));
  let [low, high] = [Infinity, -Infinity];
  for (let q = 0; q < corners.length; q += 3) {
    const out = a * corners[q]! + b * corners[q + 1]! + c * corners[q + 2]!;
    if (out < low) low = out;
    if (out > high) high = out;
  }
  return [low, high];
}

/** Metres to the right of the middle of the trail at which the middle between the two wheels is on the better line through a field of rocks. */
export const betterLine = (o: Stretch, s: number): number => FIELD.swing * 2 * (noise(0, s, (o.seed ?? 0) * 131 + 17, 70) - 0.5);

function field(net: TrailGrid, o: Stretch, corners: Corners | null): Rock[] {
  const { path } = net;
  const most = o.size ?? 0.45;
  const cell = FIELD.apart * most;
  const seed = (o.seed ?? 0) * 131 + 17;
  const out: Rock[] = [];
  const widest = Math.max(path.edge(o.from, -1), path.edge(o.to, -1), path.edge(o.from, 1), path.edge(o.to, 1)) + FIELD.beyond;
  for (let i = 0; i * cell < o.to - o.from; i++) {
    for (let j = Math.floor(-widest / cell); j * cell < widest; j++) {
      const roll = (k: number): number => dice(i, j + 512, seed + k);
      const s = o.from + (i + roll(1)) * cell, d = (j + roll(2)) * cell;
      if (s > o.to || roll(3) > FIELD.taken || Math.abs(d) > path.edge(s, d) + FIELD.beyond) continue;
      const beside = Math.abs(Math.abs(d - betterLine(o, s)) - TRACK);
      const wanted = most * lerp(FIELD.least, 1, roll(0) ** 1.8);
      let size = Math.min(wanted, Math.max(FIELD.smaller * wanted, beside + FIELD.reaches));
      const stands = o.high * (0.35 + 0.65 * roll(5)) * Math.min(1, size / (0.85 * most));
      if (o.kind === 'ford') {
        if (stands < FIELD.washed.least) continue;
        size = Math.min(size, FIELD.washed.flat * stands);
      }
      const rock = seated(net, s, d, size, stands, Math.floor(roll(6) * SHAPES), [roll(4) * FIELD.tilt, roll(7), roll(8)], o.kind === 'ford' ? COLOURS.washed : COLOURS.rock, corners);
      if (rock) out.push(rock);
    }
  }
  return out;
}

function single(net: TrailGrid, { at, d, size, high, shape, turn }: Boulder, corners: Corners | null): Rock | null {
  const key = Math.round(at * 10), side = Math.round(d * 10) + 512;
  const which = shape ? clamp(shape, 1, SHAPES) - 1 : Math.floor(dice(key, side, 1) * SHAPES);
  return seated(net, at, d, size, high, which, [0, turn === undefined ? dice(key, side, 2) * 2 : turn / 180, 0], COLOURS.rock, corners, true);
}

/** Wheels have thrown them out of the holes: they lie where the ground round those is bare. */
function onRim({ path, relief }: TrailGrid, s: number, d: number): boolean {
  const edge = path.edge(s, d);
  return relief.at(s, d, edge, edge, here).worn > RIM;
}

/** Small stones, which nobody feels. `share` is how many of them are wanted, 0 to 1. */
function crumbs(net: TrailGrid, o: Stretch, share: number): Rock[] {
  const many = CRUMBS.many[o.kind];
  if (!many) return [];
  const out: Rock[] = [];
  const seed = (o.seed ?? 0) * 131 + 57;
  const [least, most] = CRUMBS.size as [number, number];
  // those of a gully lie in it and have been carried down
  const middle = o.kind === 'gully' ? (o.from + o.to) / 2 : null;
  const long = middle === null ? o.to - o.from : 2.4;
  const wide = net.path.edge((o.from + o.to) / 2, 1) * 2;
  const count = Math.round(many * long * wide * share);
  for (let k = 0; k < count; k++) {
    const roll = (q: number): number => dice(k, q, seed);
    const d = (roll(0) - 0.5) * wide;
    const s = middle === null ? o.from + roll(1) * long : middle + (o.skew ?? 0) * d + (roll(1) + roll(2) - 1) * long * 0.5;
    const size = lerp(least, most, roll(3) ** 2.2) * (o.kind === 'holes' ? CRUMBS.dug : 1);
    const rock = seated(net, s, d, size, size * lerp(0.35, 1, roll(4)), Math.floor(roll(5) * SHAPES), [roll(6), roll(7), roll(8)], o.kind === 'ford' ? COLOURS.pebble : COLOURS.stone, null);
    if (rock && (o.kind !== 'holes' || onRim(net, s, d))) out.push({ ...rock, climb: undefined });
  }
  return out;
}

/** All the rocks of one obstacle, with this share of the small stones. Its net must have been made, or that takes some milliseconds more. */
export function trailRocks(net: TrailGrid, o: Obstacle, corners: Corners | null, share = 1): Rock[] {
  if (o.kind === 'boulder') return [single(net, o, corners)].filter((r) => r !== null);
  return [...(o.kind === 'rocks' || o.kind === 'ford' ? field(net, o, corners) : []), ...crumbs(net, o, share)];
}

/** An obstacle, and the pieces of the net that it lies on. */
interface Site { net: TrailGrid; o: Obstacle; first: number; last: number }
/** Calls to rest after looking through all that is left without finding anything. */
const REST = 15;

/** Hands out the rocks of one obstacle after the other, as soon as the net under it is there. */
export class TrailRocks {
  private readonly left: Site[] = [];
  private rest = 0;

  /** `share` is how many of the small stones are wanted, 0 to 1. */
  constructor(trails: readonly { net: TrailGrid; obstacles: readonly Obstacle[] }[], private readonly corners: Corners, private readonly share: number) {
    for (const { net, obstacles } of trails) {
      for (const o of obstacles) {
        const [from, to] = o.kind === 'boulder' ? [o.at, o.at] : [o.from, o.to];
        const piece = (s: number): number => clamp(Math.floor(s / PIECE), 0, net.count - 1);
        this.left.push({ net, o, first: piece(from - 1), last: piece(to + 1) });
      }
    }
  }

  /** Null while there is nothing to put in place. */
  next(): Rock[] | null {
    if (this.rest > 0) {
      this.rest--;
      return null;
    }
    for (let k = 0; k < this.left.length; k++) {
      const { net, o, first, last } = this.left[k]!;
      if (!laid(net, first, last)) continue;
      this.left.splice(k, 1);
      return trailRocks(net, o, this.corners, this.share);
    }
    this.rest = REST;
    return null;
  }
}

function laid(net: TrailGrid, first: number, last: number): boolean {
  for (let k = first; k <= last; k++) if (!net.known(k)?.landed) return false;
  return true;
}
