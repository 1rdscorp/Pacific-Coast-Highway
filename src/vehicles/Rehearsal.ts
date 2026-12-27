/**
 * The way back into the lane, as auto-drive expects to drive it: worked out in advance with the same steering that it uses on the road, and with the speed that the vehicle gets up. With this it can ask
 * whether anybody else will be there at that time.
 */
import { PHYSICS } from '../config/physics';
import { clamp } from '../core/math';
import type { RoadPath, RoadPoint } from '../map/RoadPath';
import type { GuardrailSpan } from '../map/types';
import type { Plan } from '../traffic/types';
import type { Handling } from './Vehicle';

const G = PHYSICS.world.gravity;
/** Seconds from one step to the next, parts of a step in which the steering is worked out, and the most steps. */
const STEP = 0.25;
const FINE = 2;
const STEPS = 120;
/** So many seconds after it is in its lane the rehearsal ends. Those who drive behind have slowed down until then, if they had to. */
const AFTER = 6;
/** Until brakes have let go and the engine pulls, seconds. */
const STARTS = 0.3;
/** Of what a hill takes away or gives this share counts, because the gearbox makes up for some of it; and so much pull is always left, m/s^2. */
const HILLS = 0.5;
const LEAST = 0.25;
/** It is in its lane when no part of it reaches further to the sides than that, metres to the right of the centreline. */
const INSIDE = [-0.4, 4] as const;
/** So far a corner of it may reach over the edge of the ground, metres. That is where the guardrails stand. */
const EDGE = 0.3;
/** Further off the ground than that, and than it is at the beginning, it would not come back, metres: the coast is steep there. */
const FALLS = 0.5;
/** And it keeps so far away from the end of a guardrail that is ahead, if there is another way. The real vehicle needs a little more room than the rehearsal. */
const CLEAR = 1;
/** A vehicle that stands at an angle takes up less of the road than the box around it. So its length is cut into two pieces, that of a trailer into three. */
const PIECES = 2;
const OF_TRAILER = 3;
const MOST = PIECES + OF_TRAILER;

/** It turns no tighter than that at this speed, 1 / metres, or it would pull more to the side than `sideways`, m/s^2. */
export const gently = (sideways: number, speed: number): number => sideways / Math.max(speed * speed, 1);
/** What it adds to the bend of the road to get back to the middle of its lane, from which it is `off` metres to the right while it is `turned` to the right, radians: 1 / metres. It is a critically damped line. */
export const steersBack = (off: number, turned: number, firm: number, angle: number): number => 2 * firm * (clamp((-off * firm) / 2, -angle, angle) - turned);
/** How firmly that is, 1 / metres, for a speed. */
export const firmness = (response: number, speed: number): number => response / Math.max(speed, 4);
/** Well outside its lane, metres, or across it, radians, it goes slowly; and while it still has to turn around so far, only at this share of that speed. */
const ASTRAY = 2.5;
const ACROSS = 0.6;
const TURNS = 0.5;
/** The most that it goes on the way back to its lane, m/s. `among`: others are on the road. */
export const returnsAt = (returnSpeed: number, off: number, turned: number, among: boolean): number =>
  (Math.abs(turned) > ACROSS ? (among ? TURNS : 1) * returnSpeed : Math.abs(off) > ASTRAY ? returnSpeed : Infinity);

export class Rehearsal implements Plan {
  readonly step = STEP;
  parts = PIECES;
  steps = 0;
  settled = 0;
  /** On the way it gets further off the ground beside the road than it is at the beginning, or comes close to the end of a guardrail. */
  leaves = false;
  /** It would run into the guardrail, or get so far off the ground that it does not come back. */
  fails = false;
  readonly from = new Float64Array(MOST * STEPS);
  readonly to = new Float64Array(MOST * STEPS);
  readonly left = new Float32Array(MOST * STEPS);
  readonly right = new Float32Array(MOST * STEPS);
  readonly speed = new Float32Array(STEPS);
  readonly across = new Float32Array(STEPS);

  constructor(private readonly road: RoadPath, private readonly handling: Handling, private readonly rails: readonly GuardrailSpan[]) {}

  /** From this place on the road, `turned` to the right of the way it wants to go, radians, and at this speed; it swings out by no more than `angle`, radians. */
  run(s: number, d: number, turned: number, speed: number, way: 1 | -1, angle: number): this {
    const { road, handling: { manner, nose, tail, half, rearAxle, sharpest, steers, pulls, wide } } = this;
    const { laneCenter, returnSpeed, joins } = manner;
    const towed = this.handling.towed();
    const parts = (this.parts = towed ? MOST : PIECES);
    let y = d * way;
    let folded = turned + (towed?.turned ?? 0);
    let clock = speed > 0.5 ? STARTS : 0;
    let turns = 0; // 1 / metres to the right
    let ends = STEPS;
    speed = Math.max(0, speed);
    this.settled = STEPS;
    this.leaves = this.fails = false;
    let least = 0;
    let beside = false;
    for (let k = 0; k < ends; k++) {
      const { curvature, grade } = road.at(s, point);
      const bend = curvature * way;
      this.box(parts * k, PIECES, s, y, bend, way, 0, 0, turned, nose, tail, half);
      if (towed) this.box(parts * k + PIECES, OF_TRAILER, s, y, bend, way, -towed.pin * Math.cos(turned), -towed.pin * Math.sin(turned), folded, towed.ahead, towed.behind, towed.half);
      this.speed[k] = speed * Math.cos(turned) * way;
      this.across[k] = speed * Math.sin(turned) * way;
      this.steps = k + 1;
      const beyond = this.beyond(k);
      if (k === 0) least = Math.max(0, beyond) + EDGE;
      else {
        this.leaves ||= beyond > least;
        this.fails ||= beyond > least + FALLS;
      }
      if (this.settled === STEPS && this.inside(k, way)) {
        this.settled = k;
        ends = Math.min(STEPS, k + AFTER / STEP);
      }
      if (!beside && this.settled === STEPS) {
        const room = this.atRail(k);
        if (k === 0) beside = room < CLEAR; // whoever stands beside one already gets away from it, or does not
        else {
          this.leaves ||= room < CLEAR;
          this.fails ||= room < 0;
        }
      }
      const pull = Math.max(LEAST, pulls - HILLS * G * grade * way);
      for (let n = 0; n < FINE; n++) {
        const dt = STEP / FINE;
        clock += dt;
        const off = y - laneCenter + Math.sign(bend) * wide(bend);
        const limit = returnsAt(returnSpeed, off, turned, true);
        if (clock > STARTS) speed = speed > limit ? Math.max(limit, speed - manner.braking * dt) : Math.min(limit, speed + pull * dt);
        const metres = speed * dt;
        const most = gently(joins.sideways, speed);
        const wants = clamp(bend + clamp(steersBack(off, turned + bend * rearAxle, firmness(joins.response, speed), angle), -most, most), -sharpest, sharpest);
        turns += clamp(wants - turns, -steers * dt, steers * dt);
        const slants = turned + turns * rearAxle; // the middle of a vehicle that turns moves a little outwards from where its nose points
        const along = (metres * Math.cos(slants)) / (1 - bend * y);
        if (towed) folded += (Math.sin(turned - folded) / towed.base) * metres - bend * along;
        turned += turns * metres - bend * along;
        y += metres * Math.sin(slants);
        s = clamp(s + along * way, 0, road.length);
      }
    }
    return this;
  }

  /** Metres that a part of it reaches over the edge of the ground beside the road, below 0 if none does. */
  private beyond(k: number): number {
    const { road, parts, from, to, left, right } = this;
    let most = -Infinity;
    for (let i = parts * k; i < parts * (k + 1); i++) {
      const s = (from[i]! + to[i]!) / 2;
      most = Math.max(most, right[i]! - road.edge(s, 1), -left[i]! - road.edge(s, -1));
    }
    return most;
  }

  /** Metres that are left between it and a guardrail beside it, below 0 if a part of it would be on the other side of that. Infinite where none stands. */
  private atRail(k: number): number {
    const { road, parts, from, to, left, right, rails } = this;
    let least = Infinity;
    for (let i = parts * k; i < parts * (k + 1); i++) {
      for (const { side, s0, s1 } of rails) {
        if (from[i]! > s1 || to[i]! < s0) continue;
        const s = clamp((from[i]! + to[i]!) / 2, s0, s1);
        least = Math.min(least, side === 'r' ? road.edge(s, 1) + EDGE - right[i]! : road.edge(s, -1) + EDGE + left[i]!);
      }
    }
    return least;
  }

  private inside(k: number, way: 1 | -1): boolean {
    for (let i = this.parts * k; i < this.parts * (k + 1); i++) {
      const [left, right] = way > 0 ? [this.left[i]!, this.right[i]!] : [-this.right[i]!, -this.left[i]!];
      if (left < INSIDE[0] || right > INSIDE[1]) return false;
    }
    return true;
  }

  /**
   * Where the pieces of a box are on the road that is turned like this, and whose middle line goes through a point so far along the road and to the right of the centre of mass. In a bend the road leaves the straight
   * side of the box: more and more, with the square of the distance.
   */
  private box(i: number, pieces: number, s: number, y: number, bend: number, way: 1 | -1, along: number, aside: number, turned: number, ahead: number, behind: number, half: number): void {
    const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
    for (let n = 0; n < pieces; n++, i++) {
      let [near, far, left, right] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let end = n; end <= n + 1; end++) {
        const l = ahead - (end / pieces) * (ahead + behind);
        for (let side = -half; side <= half; side += 2 * half) {
          const a = along + l * cos - side * sin;
          const e = y + aside + l * sin + side * cos - (bend * a * a) / 2;
          const p = a / (1 - bend * y);
          near = Math.min(near, p);
          far = Math.max(far, p);
          left = Math.min(left, e);
          right = Math.max(right, e);
        }
      }
      this.from[i] = s + (way > 0 ? near : -far);
      this.to[i] = s + (way > 0 ? far : -near);
      this.left[i] = way > 0 ? left : -right;
      this.right[i] = way > 0 ? right : -left;
    }
  }
}

const point = {} as RoadPoint;
