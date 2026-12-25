/**
 * What stands between the vehicle and a camera that goes round it: the land, the road, houses, and a trailer that was left behind. It says how high
 * the camera has to be to look over all of that.
 *
 * A hill must not take the camera by surprise, or it would have to rush. So this also looks at what will be in the way in a moment, further along the
 * road, and at what has just been in the way. The camera is on its way up long before a hill is there, and comes down slowly behind it.
 * It works in MAP coordinates.
 */
import { clamp, damp, lerp, smoothstep } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { RoadPoint } from '../map/RoadPath';
import type { Vehicle } from '../vehicles/Vehicle';
import { within, yawOf } from './common';

/**
 * Space kept above the ground, metres: right beside the vehicle, more for every metre further away because bushes grow there, and at most. And above
 * the sea.
 */
const CLEARANCE = { least: 0.35, perMetre: 0.05, most: 1.5, sea: 1.2 };
/** Space above the roof of a house or a trailer, and over how many metres beside it the camera rises to that. */
const ROOF = { above: 0.6, beside: 2 };
/** The map knows how high the walls of a house are. Its gables are so much higher, metres. */
const GABLE = 2;
/** Houses further away than this are never in the way, metres. */
const HOUSES = 220;
/**
 * Places on the way from the vehicle to the camera where the land is checked. The first is so far from the bodywork, metres, and each is by the same factor
 * further away than the one before: a kerb close by hides as much as a hill far away. While the vehicle stands there is time for more of them. Where the
 * camera gets to the land, it looks `closer` so many times.
 */
const CHECKS = { first: 0.9, factor: 1.35, standing: 1.15, closer: 2 };
/**
 * Places along the road from where the same is done. They are so far apart for every metre that the camera is away, or for every metre per second that the
 * vehicle goes, whatever is more; and at least, and at most, metres.
 */
const APART = { perMetre: 0.2, perSpeed: 0.2, least: 3.5, most: 8 };
/**
 * A hill ahead counts less than one that is here, by an angle that grows by `ahead` with every second until it is here, radians. So that is how fast the
 * camera goes up. For a hill that has been passed it is `passed`. Both begin gently, within `soft` seconds.
 */
const PACE = { ahead: 0.3, passed: 0.25, soft: 0.7 };
/**
 * The camera follows all this so many seconds late, see OrbitCamera.ts. So it has to go by where the vehicle will be then. On the way to there it also
 * looks at these shares of it: a bank may be so narrow that it is between two of the places along the road.
 */
const LATE = 0.3;
const CLOSER = [0.35, 0.7, 1];
/** A trailer that stands alone is looked at from where the vehicle will be in the next `seconds`, once `every` so many. */
const AHEAD = { seconds: 4.5, every: 0.1 };
/** Between two hills that are nearly as high as one another there is a bend instead of a kink, so high, radians. */
const BLEND = 0.035;
/** The steepest that it looks down to see over a hill that is not here, radians. */
const HIGHEST = 1.2;
/** From beside the road the vehicle is expected to be back on it after so many metres. */
const BACK = 12;
/**
 * Off the road by more than the first number, metres, a vehicle is down on the land, and it counts less and less where the road goes. From the second on
 * that counts nothing.
 */
const BESIDE = [2, 12] as const;
/** Half-life of the speed that it goes by, seconds: when that grows, and when it falls. After a crash the camera has time to come down. */
const EASE = { faster: 0.3, slower: 1 };
/** Slower than this nothing new will be in the way, m/s. */
const STANDS = 0.05;
/** Where the map has no land it is this high, metres. */
const NOWHERE = -1000;

/** A place that the camera looks at. */
export interface Aim { x: number; y: number; z: number }

/** A house or a trailer, seen from above: its middle, the way it points, half its width and length, and how high its roof is. */
interface Block { x: number; z: number; sin: number; cos: number; aside: number; along: number; top: number }

/** What can be in the way: all that is there now, the land that comes up, or only the trailer. */
type What = 'now' | 'soon' | 'trailer';

export class Skyline {
  /** Of the vehicle, m/s, softened. */
  private vx = 0;
  private vz = 0;
  /** How far it has come from one of the places along the road to the next, 0 to 1. They stay where they are while it drives past. */
  private gone = 0;
  private dt = 0;
  private houses: Block[] | null = null;
  /** Those that can be in the way of the camera now or in a moment, and of these the ones within its reach from the place that it looks at. */
  private readonly near: Block[] = [];
  private readonly close: Block[] = [];
  private trailer: Block | null = null;
  /** How much of the trailer counts, 0 to 1. */
  private left = 0;

  constructor(private readonly origin: FloatingOrigin, private readonly ground: Ground) {}

  /** Call at every frame, before the others. `left` is how much of a trailer that has come off is in the way, 0 to 1. */
  watch(dt: number, { bodies }: Vehicle, left: number, jump: boolean): void {
    const [front, rear] = [bodies[0]!, bodies[1]];
    const v = front.rigid.linvel();
    const ease = jump ? 1 : damp(Math.hypot(v.x, v.z) > Math.hypot(this.vx, this.vz) ? EASE.faster : EASE.slower, dt);
    this.vx += (v.x - this.vx) * ease;
    this.vz += (v.z - this.vz) * ease;
    this.dt = dt;
    this.houses ??= this.ground.section.features.buildings.map(({ x, y, z, w, l, h, yaw }) => (
      { x, z, sin: Math.sin(yaw), cos: Math.cos(yaw), aside: w / 2, along: l / 2, top: y + h + GABLE }));
    const [x, z] = [this.origin.toMapX(front.object.position.x), this.origin.toMapZ(front.object.position.z)];
    this.near.length = 0;
    for (const h of this.houses) if (Math.hypot(h.x - x, h.z - z) < HOUSES) this.near.push(h);
    this.left = left;
    this.trailer = null;
    if (!rear || !left) return;
    const { object: { position }, middle, width, height, length } = rear;
    const yaw = yawOf(rear, 0);
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    this.trailer = {
      x: this.origin.toMapX(position.x + sin * middle.z), z: this.origin.toMapZ(position.z + cos * middle.z), sin, cos,
      aside: width / 2, along: length / 2, top: position.y + middle.y + height / 2,
    };
  }

  /**
   * How steeply a camera that is `reach` metres away in the direction `yaw` has to look down at a place so that nothing hides it, now and in a
   * moment, radians. `body` is how far the bodywork reaches from there.
   */
  over(aim: Aim, yaw: number, reach: number, body: number): number {
    const checks: number[] = [];
    const factor = Math.hypot(this.vx, this.vz) < STANDS ? CHECKS.standing : CHECKS.factor;
    for (let far = body + CHECKS.first; far < reach; far *= factor) checks.push(far);
    checks.push(reach);
    const crest = new Crest();
    crest.add(this.steepest(aim, yaw, reach, 'now', checks));
    const { road } = this.ground.section;
    const at = road.locate(aim.x, aim.z);
    if (!at) return crest.top;
    road.at(at.s, here);
    const along = this.vx * here.tx + this.vz * here.tz;
    const speed = Math.abs(along);
    if (speed < STANDS) return crest.top;
    const apart = clamp(Math.max(APART.perMetre * reach, APART.perSpeed * speed), APART.least, APART.most);
    this.gone = (this.gone + (speed * this.dt) / apart) % 1;
    const away = HIGHEST * smoothstep(BESIDE[0], BESIDE[1], Math.abs(at.d) - road.edge(at.s, at.d));
    const level = this.level(at.s, at.d, aim.x, aim.z);
    /** From where the vehicle is so many metres further on; what is there counts less by an angle. */
    const from = (metres: number, less: number): void => {
      const s = at.s + metres * Math.sign(along);
      const edge = road.edge(s, at.d);
      const d = lerp(at.d, clamp(at.d, -edge, edge), Math.min(1, Math.abs(metres) / BACK));
      road.at(s, there);
      const [x, z] = [there.x - there.tz * d, there.z + there.tx * d];
      const turn = Math.atan2(here.tz * there.tx - here.tx * there.tz, here.tx * there.tx + here.tz * there.tz);
      const place = { x, y: aim.y + this.level(s, d, x, z) - level, z };
      crest.add(Math.min(HIGHEST, this.steepest(place, yaw + turn, reach, 'soon', checks)) - less);
    };
    for (const share of CLOSER) from(share * LATE * speed, away);
    for (const way of [1, -1] as const) {
      for (let k = way > 0 ? 1 : 0; ; k++) {
        const metres = (k - way * this.gone) * apart;
        const seconds = metres / speed - way * LATE;
        const less = away + (way > 0 ? PACE.ahead : PACE.passed) * (Math.hypot(seconds, PACE.soft) - PACE.soft);
        if (seconds > 0 && crest.highest + less > HIGHEST) break; // and so does everything further away
        from(way * metres, less);
      }
    }
    return crest.top;
  }

  /**
   * The same for a trailer that has come off, and nothing else. In a moment: from where the vehicle will be if it goes on like this, as far as it can. It reaches
   * so many metres `back` from the place.
   */
  overTrailer({ x, y, z }: Aim, yaw: number, reach: number, body: number, back: number): number {
    const { trailer, vx, vz } = this;
    if (!trailer) return -Infinity;
    const seconds = Math.hypot(vx, vz) < STANDS ? 0 : AHEAD.seconds;
    let steep = -HIGHEST;
    for (let t = 0; t <= seconds; t += AHEAD.every) {
      const place = { x: x + vx * t, y, z: z + vz * t };
      const [left, ahead] = seenFrom(trailer, place.x, place.z);
      if (t && Math.abs(left) < trailer.aside + body && Math.abs(ahead) < trailer.along + back) break;
      const less = PACE.ahead * (Math.hypot(Math.max(0, t - LATE), PACE.soft) - PACE.soft);
      steep = Math.max(steep, Math.min(HIGHEST, this.trailerHides(place, yaw, reach, body)) - less);
    }
    return steep;
  }

  /** The same here and now. Without `sight` the trailer may hide the place, and only the camera itself has to be above it. */
  trailerHides(aim: Aim, yaw: number, reach: number, body: number, sight = true): number {
    return this.trailer ? this.steepest(aim, yaw, reach, 'trailer', [Math.min(body + CHECKS.first, reach), reach], sight) : -Infinity;
  }

  /** The lowest that a camera may be at a place, metres above the sea. `y` is about where it is, on a bridge or below it, and `far` how far from the vehicle. */
  floor(x: number, z: number, y: number, far = 0): number {
    const low = roofs(this.near, x, z, this.ground.height(x, z, y) + clearance(far));
    return this.trailer ? roof(this.trailer, x, z, low, this.left) : low;
  }

  /** Looks at the `checks`, from the nearest to the furthest, and at every place between them where a house or the trailer may be highest. */
  private steepest({ x, y, z }: Aim, yaw: number, reach: number, what: What, checks: readonly number[], sight = true): number {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    this.close.length = 0;
    for (const h of what === 'trailer' ? [this.trailer!] : this.near) {
      if (Math.hypot(h.x - x, h.z - z) < reach + h.aside + h.along + ROOF.beside) this.close.push(h);
    }
    const edges = this.close.flatMap((h) => crossing(h, x, z, sin, cos)).filter((far) => far > checks[0]! && far < reach);
    const places = edges.length ? [...checks, ...edges].sort((p, q) => p - q) : checks;
    /** How high something is so many metres away, and how high the camera is when it is above that place: both over what it looks at. */
    const high = (far: number): number => this.top(what, x + sin * far, z + cos * far, y, far, reach) - y;
    const camera = (far: number): number => Math.sqrt(Math.max(0, reach * reach - far * far));
    let slope = -Infinity;
    let [a, highA] = [0, 0];
    for (const far of places) {
      let [b, highB] = [far, high(far)];
      if (!a) highA = highB;
      if (highA >= reach) return Math.PI / 2;
      if (highB < camera(b)) {
        slope = Math.max(slope, highB / b);
        [a, highA] = [b, highB];
        continue;
      }
      // The land comes up to the camera between these two places. What is further away is behind it.
      for (let k = 0; ; k++) {
        const [under, over] = [camera(a) - highA, highB - camera(b)];
        const m = Math.max(lerp(a, b, under / (under + over)), 0.01);
        if (k === CHECKS.closer) return Math.atan(sight ? Math.max(slope, camera(m) / m) : camera(m) / m);
        const highM = high(m);
        if (highM < camera(m)) {
          slope = Math.max(slope, highM / m);
          [a, highA] = [m, highM];
        } else [b, highB] = [m, highM];
      }
    }
    return sight ? Math.atan(slope) : -Infinity;
  }

  /** How high one has to be to look past a place, metres above the sea. `far` is how far that is from what one looks at, whose height is `y`. */
  private top(what: What, x: number, z: number, y: number, far: number, reach: number): number {
    if (what === 'trailer') return roof(this.trailer!, x, z, y - reach);
    return roofs(this.close, x, z, (what === 'now' ? this.ground.height(x, z, y + far) : this.land(x, z)) + clearance(far));
  }

  /** The bare land. That takes a tenth of the time of asking for the ground, and what is built on the road hides nothing. */
  private land(x: number, z: number): number {
    return this.ground.terrain(x, z)?.height ?? NOWHERE;
  }

  /** How high the ground is on the road or beside it, where the land is sunk under the road at first. */
  private level(s: number, d: number, x: number, z: number): number {
    const { road } = this.ground.section;
    const land = this.land(x, z);
    return land + Math.max(0, road.height(s, d) - land) * smoothstep(BESIDE[0], 0, Math.abs(d) - road.edge(s, d));
  }
}

/** The highest of many angles, with a bend where two are nearly the same. */
class Crest {
  highest = -Infinity;
  private sum = 0;

  add(angle: number): void {
    const before = this.highest;
    this.highest = Math.max(before, angle);
    this.sum = this.sum * Math.exp((before - this.highest) / BLEND) + Math.exp((angle - this.highest) / BLEND);
  }

  get top(): number {
    return this.highest + BLEND * Math.log(this.sum);
  }
}

const clearance = (far: number): number => Math.min(CLEARANCE.most, CLEARANCE.least + CLEARANCE.perMetre * far);

/** How high one has to be over houses at a place, where there are any, and otherwise `low`. The sea counts as well. */
const roofs = (houses: readonly Block[], x: number, z: number, low: number): number => (
  houses.reduce((high, house) => Math.max(high, roof(house, x, z, low)), Math.max(low, CLEARANCE.sea)));

/** How high one has to be over something there, and `low` further away from it. `share` is how much of it counts. */
function roof(block: Block, x: number, z: number, low: number, share = 1): number {
  const [left, ahead] = seenFrom(block, x, z);
  const beside = Math.hypot(Math.max(0, Math.abs(left) - block.aside), Math.max(0, Math.abs(ahead) - block.along));
  return beside < ROOF.beside ? Math.max(low, lerp(low, block.top + ROOF.above, smoothstep(ROOF.beside, 0, beside) * share)) : low;
}

/** How far a place is to the left of the middle of something, and ahead of it, metres. */
const seenFrom = ({ x: mx, z: mz, sin, cos }: Block, x: number, z: number): [number, number] => (
  [(x - mx) * cos - (z - mz) * sin, (x - mx) * sin + (z - mz) * cos]);

/**
 * How far one has to go from a place in the direction (dx, dz) to where the line goes into something and comes out again, and to where it passes each of its
 * corners, metres: nowhere else along the line one has to be higher because of it.
 */
function crossing(block: Block, x: number, z: number, dx: number, dz: number): number[] {
  const { sin, cos, aside, along } = block;
  const [left, ahead] = seenFrom(block, x, z);
  const [toLeft, toAhead] = [dx * cos - dz * sin, dx * sin + dz * cos];
  const [p, q] = [within(left, toLeft, aside), within(ahead, toAhead, along)];
  const [into, out] = [Math.max(p[0], q[0]), Math.min(p[1], q[1])];
  const corners = [aside, -aside].flatMap((a) => [along, -along].map((b) => (a - left) * toLeft + (b - ahead) * toAhead));
  return into < out ? [into, out, ...corners] : corners;
}

const here = {} as RoadPoint;
const there = {} as RoadPoint;
