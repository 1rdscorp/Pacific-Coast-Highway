/** The places beside the road where traffic can stop: gravel or asphalt beyond the edge line, wide and long enough. Found in the shape of the road, so that every map has them. */
import { clamp } from '../core/math';
import type { Chance } from './Chance';
import { LONG, type Driver } from './Driver';
import { WAYS, type Highway } from './Highway';
import type { Lane } from './Lane';
import type { SideRoads } from './SideRoads';

/** The line at the edge of the lane, metres from the centreline. */
const LINE = 3.7;
/** Somebody who stands keeps so far from that line, and from the edge of the ground, metres. */
const FROM_LINE = 0.7;
const FROM_EDGE = 0.4;
/** With more room than that nobody uses all of it. */
const DEEP = 2.2;
/** Half the width of a car, and of something large. A place that is long enough for one of these, with the way into it, metres. */
const CAR = { half: 1.03, length: 38 };
const LARGE = { half: 1.3, length: 75 };
/** Nobody stops so close to the ends of the map, metres. */
const ENDS = 60;
/** Room to drive out: behind the back of the one in front, for a car, for something long and with a trailer, and before the end of the place; and what one leaves to the one behind. Metres. */
const OUT = { car: 11, long: 19, trailer: 23 };
const END = { car: 8, long: 18 };
const BEHIND = 3;
/** Nobody stands in the mouth of a side road, nor so close to it, metres. */
const MOUTH = 4;

export interface Pullout {
  readonly lane: Lane;
  /** From where to where cars can stand, along the lane. Everything long needs more width. */
  readonly from: number;
  readonly to: number;
  readonly wide: { readonly from: number; readonly to: number } | null;
  /** Those who are in it, or on the way into it. */
  readonly guests: Driver[];
}

/** Where to swing out of the lane, where to stop, and how far to the right of the centreline. */
export interface Spot { enter: number; stop: number; y: number }

export class Pullouts {
  readonly all: Record<1 | -1, Pullout[]>;
  /** Nobody stops in this one: it is kept free for the player. */
  private kept: Pullout | null = null;

  constructor(road: Highway, sideRoads: SideRoads) {
    this.all = { [1]: find(road.south, sideRoads), [-1]: find(road.north, sideRoads) };
  }

  /** The next one that begins between these two places of the lane. */
  next(way: 1 | -1, from: number, to: number): Pullout | null {
    for (const p of this.all[way]) {
      if (p.from >= to) break;
      if (p.from >= from && p !== this.kept) return p;
    }
    return null;
  }

  /** From now on the one at this place along the route is kept free, on the right (d above 0) or on the left. With null all of them are for everybody again. */
  keepFree(at: { s: number; d: number } | null): void {
    const way = at && at.d < 0 ? -1 : 1;
    this.kept = at && (this.all[way].find(({ lane, from, to }) => lane.s(at.s) >= from && lane.s(at.s) <= to) ?? null);
  }

  /** The one that somebody stands in whose front bumper is at this place of the lane, or null. */
  at(way: 1 | -1, x: number): Pullout | null {
    return this.all[way].find(({ from, to }) => x > from && x < to + END.car) ?? null;
  }

  /** Room for this vehicle in it, that swings into it over so many metres. `eager` drives far into it, and far away from the road, 0 to 1. Null if there is none. */
  spot(place: Pullout, c: Driver, swing: number, eager: number): Spot | null {
    const size = c.long > LONG ? 'long' : 'car';
    const part = size === 'long' ? place.wide : place;
    if (!part) return null;
    let best: Spot | null = null;
    let from = part.from;
    const { guests } = place;
    for (let k = 0; k <= guests.length; k++) {
      const guest = guests[k];
      const until = guest ? guest.standsAt - guest.long - OUT[c.trailer ? 'trailer' : size] : part.to - END[size];
      const first = from + swing * 0.75 + c.long;
      if (until >= first && (!best || until - first > best.stop - best.enter)) best = { enter: from, stop: first + (until - first) * eager, y: 0 };
      if (guest) from = Math.max(from, guest.standsAt + BEHIND);
    }
    if (best) best.y = beside(place.lane, best.enter + swing / 2, best.stop, c, eager);
    return best;
  }

  /** Puts somebody there who has stood there for a while: behind the last one. Tells whether there was room. */
  park(place: Pullout, c: Driver, chance: Chance): boolean {
    if (place === this.kept) return false;
    const size = c.long > LONG ? 'long' : 'car';
    const part = size === 'long' ? place.wide : place;
    if (!part) return false;
    const last = place.guests[0];
    const until = last ? last.standsAt - last.long - OUT[c.trailer ? 'trailer' : size] : part.to - END[size];
    const first = part.from + c.long + 2;
    if (until < first) return false;
    c.x = c.standsAt = first + (until - first) * (last ? 1 - 0.4 * chance.next() : chance.next());
    c.y = beside(place.lane, c.x - c.long, c.x, c, chance.next());
    this.enter(place, c);
    return true;
  }

  clear(): void {
    for (const way of WAYS) for (const { guests } of this.all[way]) guests.length = 0;
  }

  enter(place: Pullout, c: Driver): void {
    c.pullout = place;
    let k = place.guests.length;
    while (k > 0 && place.guests[k - 1]!.standsAt > c.standsAt) k--;
    place.guests.splice(k, 0, c);
  }

  leave(c: Driver): void {
    const guests = c.pullout?.guests;
    const k = guests ? guests.indexOf(c) : -1;
    if (k >= 0) guests!.splice(k, 1);
    c.pullout = null;
  }
}

/** How far from the centreline a vehicle stands there that drives over the gravel from one place to another: a `share` of the way from the line to the edge. */
function beside(lane: Lane, from: number, stop: number, c: Driver, share: number): number {
  const least = LINE + FROM_LINE + c.half;
  let edge = Infinity;
  for (let x = from; x <= stop + END.car; x += lane.road.spacing) edge = Math.min(edge, lane.edge(x));
  return least + clamp(edge - FROM_EDGE - c.half - least, 0, DEEP) * share;
}

function find(lane: Lane, sideRoads: SideRoads): Pullout[] {
  const mouths = sideRoads.all.map((road) => road.mouth(lane)).filter((mouth) => mouth !== null);
  const cars = runs(lane, CAR, mouths);
  const large = runs(lane, LARGE, mouths);
  return cars.map(([from, to]) => {
    const wide = large.find(([a, b]) => a >= from - 1 && b <= to + 1);
    return { lane, from, to, wide: wide ? { from: wide[0], to: wide[1] } : null, guests: [] };
  });
}

/** Stretches with enough room beside the lane all the way. */
function runs(lane: Lane, { half, length }: { half: number; length: number }, mouths: readonly (readonly [from: number, to: number])[]): [from: number, to: number][] {
  const out: [number, number][] = [];
  const step = lane.road.spacing;
  const needs = LINE + FROM_LINE + 2 * half + FROM_EDGE;
  let from = -1;
  for (let x = ENDS; x <= lane.length - ENDS; x += step) {
    const fits = lane.edge(x) >= needs && !lane.road.isBridge(lane.s(x)) && !mouths.some(([a, b]) => x > a - MOUTH && x < b + MOUTH);
    if (fits && from < 0) from = x;
    if (!fits || x + step > lane.length - ENDS) {
      if (from >= 0 && x - step - from >= length) out.push([from, x - step]);
      from = -1;
    }
  }
  return out;
}
