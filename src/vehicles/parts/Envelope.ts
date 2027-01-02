/**
 * What uneven ground does to a tyre: rocks, ledges and ruts.
 *
 * A tyre on a road touches one plane. On a rock it wraps itself round it, and at the foot of a ledge it touches two things at once. So rays go out from the hub like spokes, in three fans beside each
 * other. Each finds a piece of the ground. Where two pieces cross there is an edge, and together they make the outline of the ground beside each fan: straight lines and corners, exact however the
 * spokes happen to stand.
 *
 * The part of the ground that lies inside the round of the tyre pushes the hub away, the more the larger it is and the nearer it comes: the push is the same as that of a cushion whose pressure rises
 * from nothing at the tread towards the hub. Such a push only depends on where the hub is, so nothing can gain speed from a rock. It is then read as: on which plane would the tyre be squashed as
 * much? For level ground that is the ground itself.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { clamp } from '../../core/math';
import { COLLIDES, type PhysicsWorld } from '../../physics/PhysicsWorld';
import { RayCaster } from '../../physics/RayCaster';

export interface EnvelopeNumbers {
  /** Spokes in each fan, an odd number: from straight back to straight ahead. */
  spokes: number;
  /** Where the rim begins, metres from the hub, and how hard it is, N/m. */
  rim: number;
  rimSpring: number;
  /** How hard the side of the tyre is when something stands beside it, N/m. */
  sideSpring: number;
}

/** Half the width of the tyre is 1. The fans stand where three samples tell most about a width, and count as much. */
const FANS = [[0, 0.444], [0.775, 0.278], [-0.775, 0.278]] as const;
/** The spokes reach this much further than the tread, in radii, so that what the wheel meets within the next tick is known. */
const REACH = 1.28;
/** Ground that is steeper than this against the side of the wheel is a wall beside it: cosine of the angle between its normal and the plane of the wheel. */
const SIDEWAYS = 0.34;
/** Ground that falls away to the side pushes the tyre sideways by no more than this share of its push in the plane of the wheel. */
const STEEPEST = 1;
/** What faces down more than this is the underside of the ground: cosine against straight down. */
const UNDERSIDE = 0.3;
/** Edges are looked for as far out as this, in radii. */
const WITHIN = 1.04;
/** An edge is felt for so far under the surface that ends there, metres. */
const UNDER = 0.003;
/** So far from the place where an edge was met it may lie beside that, in the plane of an outer fan, metres. */
const NEAR = 0.05;
/** Two pieces meet at a spoke if one over their distance differs by less than this there, 1/m: about a millimetre. */
const MEET = 0.006;
/** An edge that sticks out this much further than what both spokes beside it have met is looked at once more, metres. */
const SHARP = 0.03;
/** Two pieces of ground are one if they differ by less than this, in metres at the tread. */
const SAME = 2e-4;
const MOST = 72;
/** Numbers kept for every piece of outline: normal (3), direction along the outline (3), distance, two ends, cosine against the plane of the wheel, which fan. */
const SIZE = 11;

/**
 * A straight piece of ground as one fan sees it: its normal, how much of that points forwards and down in the plane of the wheel, both together, and how far it is from the middle of the fan, metres.
 * Then the spoke that has met it: which way that points, forwards and down, and how far it got, in radii.
 */
interface Line { x: number; y: number; z: number; f: number; d: number; c: number; away: number; sine: number; cosine: number; r: number; ok: boolean }
const line = (sine = 0, cosine = 1): Line => ({ x: 0, y: 0, z: 0, f: 0, d: 0, c: 1, away: 0, sine, cosine, r: 0, ok: false });

export class Envelope {
  /** The plane that stands for the ground: its normal, how far the tyre is squashed against it, and how far to the left the load sits, metres. */
  readonly normal = new Vector3(0, 1, 0);
  squash = 0;
  shift = 0;
  /** How far the rim is in the ground, metres, and where that pushes it. */
  bang = 0;
  readonly blow = new Vector3();
  /** How deep a wall beside the tyre is in it, metres, and where that pushes. */
  aside = 0;
  readonly nudge = new Vector3();
  /** Handle of the collider that is nearest to the hub. */
  on = -1;
  /** The nearest thing any spoke has found, in radii from the hub. */
  nearest = Infinity;
  /** Rays used in the last tick. */
  rays = 0;
  /** Pieces of outline. */
  n = 0;
  private readonly kept = new Float64Array(MOST * SIZE);
  private readonly lines: Line[];
  /** While it looks: who is asked, where the hub is, which fan, and how far to the left its spokes lead, metres. */
  private physics!: PhysicsWorld;
  private body!: RAPIER.RigidBody;
  private readonly hub = new Vector3();
  private fan = 0;
  private out = 0;
  private readonly way = new Vector3();
  private readonly left = new Vector3();

  constructor(private readonly numbers: EnvelopeNumbers, private readonly radius: number, private readonly width: number) {
    const { spokes } = numbers;
    caster ??= new RayCaster();
    this.lines = Array.from({ length: spokes }, (_, k) => {
      const angle = (Math.PI * k) / (spokes - 1) - Math.PI / 2;
      return line(Math.sin(angle), Math.cos(angle));
    });
  }

  /**
   * Feels round the tyre. `hub` is given from `zero`, the place in the physics world that everything here is measured from; `left` is the way the axle points, `up` the way the spring does. Returns
   * whether there is ground within reach.
   */
  look(physics: PhysicsWorld, body: RAPIER.RigidBody, zero: Vector3, hub: Vector3, left: Vector3, up: Vector3): boolean {
    const { width, lines } = this;
    this.turn(left, up);
    this.physics = physics;
    this.body = body;
    this.n = this.rays = this.aside = 0;
    this.nearest = Infinity;
    from.copy(zero).add(hub);
    this.hub.copy(hub);
    for (let fan = 0; fan < FANS.length; fan++) {
      const beside = (FANS[fan]![0] * width) / 2;
      this.fan = fan;
      this.out = fan === 0 ? 0 : (Math.sign(beside) * width) / 2;
      middle.copy(hub).addScaledVector(left, beside);
      for (const l of lines) this.probe(l);
      // The first piece and the last go on as far as the tyre reaches.
      let start = -Infinity;
      for (let k = 1; k < lines.length; k++) start = this.join(lines[k - 1]!, lines[k]!, start, true);
      const last = lines.at(-1)!;
      if (last.ok) this.keep(last, start, Infinity);
    }
    return this.nearest < Infinity;
  }

  private turn(left: Vector3, up: Vector3): void {
    this.left.copy(left);
    down.copy(up).addScaledVector(left, -up.dot(left)).normalize().negate();
    ahead.crossVectors(down, left);
  }

  /** Where a spoke of this fan points, `far` radii long. The outer ones lead to the shoulders of the tyre. */
  private spoke(out: Vector3, l: Line, far = 1): Vector3 {
    return out.copy(ahead).multiplyScalar(l.sine * this.radius * far).addScaledVector(down, l.cosine * this.radius * far).addScaledVector(this.left, this.out * far);
  }

  /** What one spoke meets. */
  private probe(l: Line): void {
    const { hub, left, width, radius, out } = this;
    l.ok = false;
    l.r = Infinity;
    const hit = this.cast(from, this.spoke(this.way, l), REACH);
    if (!hit || down.dot(hit.normal) > UNDERSIDE) return; // from below, a mesh looks as solid as from above
    found.copy(this.way).multiplyScalar(hit.far).add(hub);
    l.r = hit.far;
    if (l.r < this.nearest) {
      this.nearest = l.r;
      this.on = hit.on;
    }
    this.trace(l, hit.normal, found);
    if (l.ok) {
      if (l.away < 1e-3) l.away = 1e-3; // the outer fans may stand a little behind a steep side
      l.ok = nearness(l, l.sine, l.cosine) * radius * REACH > 0.7; // or not reach what their spokes have met further out
      return;
    }
    // A wall beside the wheel, that an outer spoke has met on its way to the shoulder. The nearer it stands, the sooner that is.
    const faces = -Math.sign(out) * left.dot(hit.normal);
    const deep = faces > 0 && l.r < 1 ? 2 * (1 - l.r * l.r) * (width / 2 - Math.abs(found.sub(hub).dot(left))) : 0;
    if (deep > this.aside) {
      this.aside = deep;
      this.nudge.copy(hit.normal);
    }
  }

  private cast(origin: Vector3, way: Vector3, far: number): RayCaster | null {
    this.rays++;
    return caster!.cast(this.physics, origin, way, far, COLLIDES.wheels, this.body) ? caster : null;
  }

  /** How the plane of this fan cuts a piece of ground with this normal through the point `at`. */
  private trace(l: Line, normal: Vector3, at: Vector3): void {
    l.x = normal.x; l.y = normal.y; l.z = normal.z;
    l.f = ahead.x * l.x + ahead.y * l.y + ahead.z * l.z;
    l.d = down.x * l.x + down.y * l.y + down.z * l.z;
    l.c = Math.hypot(l.f, l.d);
    l.away = l.x * (middle.x - at.x) + l.y * (middle.y - at.y) + l.z * (middle.z - at.z);
    l.ok = l.c > SIDEWAYS;
  }

  /**
   * Finds out where the outline goes from one spoke to the next, and remembers it up to where the piece begins that the second one is on. Returns that place. `start` is where the piece of the first
   * one begins; `closer`: one more spoke may be cast in between.
   */
  private join(l: Line, next: Line, start: number, closer: boolean): number {
    const { radius } = this;
    if (!l.ok && !next.ok) return start;
    if (l.ok && next.ok && Math.abs(l.away - next.away) < SAME && Math.abs(l.f - next.f) * radius < SAME && Math.abs(l.d - next.d) * radius < SAME) return start; // the same piece
    const g = !l.ok ? -1 : !next.ok ? 1 : nearness(l, l.sine, l.cosine) - nearness(next, l.sine, l.cosine);
    const g2 = !l.ok ? -1 : !next.ok ? 1 : nearness(l, next.sine, next.cosine) - nearness(next, next.sine, next.cosine);
    // closer to the hub than this no corner between them is to be believed
    const least = Math.min(l.ok ? 1 / nearness(l, l.sine, l.cosine) : REACH, next.ok ? 1 / nearness(next, next.sine, next.cosine) : REACH) - SHARP;
    if (g * g2 <= 0 || Math.min(Math.abs(g), Math.abs(g2)) < MEET) { // they cross between the two spokes, or right at one of them
      corner(l, next);
      const r = Math.hypot(cross.f, cross.d);
      if (r > least) {
        this.keep(l, start, along(l));
        return along(next);
      }
      // An edge that sticks out towards the hub, or a round rock with more faces in between? One more spoke tells.
      if (closer) {
        between.sine = cross.f / r;
        between.cosine = cross.d / r;
        this.probe(between);
        if (between.ok) return this.join(between, next, this.join(l, between, start, false), false);
      }
      this.keep(l, start, halfway(l, next, least));
      return halfway(next, l, least);
    }
    // The nearer one ends here, and the other lies behind it. If nothing better is found, half way between the two spokes.
    const mine = g > 0;
    const one = mine ? l : next, other = mine ? next : l;
    let a = l.ok ? halfway(l, next, least) : 0;
    let b = next.ok ? halfway(next, l, least) : 0;
    // does that end lie within the tyre? The surface may come closer to the hub between the two spokes than where its own has met it
    if (Math.min(one.r, 1 / Math.max(nearness(one, other.sine, other.cosine) * radius, 1e-6)) < WITHIN) {
      const way = mine ? 1 : -1;
      if (this.edge(one, other, way)) {
        // the ray along the surface has met the edge here; seen from this fan it is where the two planes cross, if they do so near by
        const f = found.sub(middle).dot(ahead), d = found.dot(down);
        corner(one, hidden);
        if (Math.hypot(cross.f - f, cross.d - d) > NEAR) {
          cross.f = f;
          cross.d = d;
        }
      } else {
        const at = mine ? a : b;
        place(one, Number.isFinite(at) ? at : way * REACH * radius);
        hidden.c = 0;
      }
      if (mine) a = along(one);
      else b = along(one);
      // A face that leads back under the edge is out of the tyre's reach. Then the ground ends along the spoke through the edge.
      const r = Math.hypot(cross.f, cross.d);
      if (hidden.c === 0 || -hidden.d * cross.d - hidden.f * cross.f < 0) this.wall(cross.f / r, cross.d / r, way);
      const turn = along(hidden);
      // it goes on as far as the tyre reaches, but not past the other spoke, which has not met it
      let foot = reaches(hidden, other.sine, other.cosine);
      if (foot === Infinity || (foot - turn) * way <= 0) foot = way * Infinity;
      if (other.ok && crosses(other, hidden)) {
        // the foot of that face, where the other piece begins: behind the edge, and before the place that the other spoke has met
        corner(other, hidden);
        const low = along(hidden), at = along(other), met = reaches(other, other.sine, other.cosine);
        const inside = cross.f * l.cosine > cross.d * l.sine && next.sine * cross.d > next.cosine * cross.f; // between the two spokes
        if (inside && Math.hypot(cross.f, cross.d) > least && (low - turn) * way > 0 && (met - at) * way > 0) {
          foot = low;
          if (mine) b = at;
          else a = at;
        }
      }
      const reach = Math.sqrt(Math.max(0, Math.min(least, r) ** 2 - (hidden.away / hidden.c) ** 2)) - 1e-6; // nor closer to the hub than the edge itself
      if (Math.abs(turn) < reach) foot = turn;
      else if (turn > 0) foot = Math.max(foot, reach);
      else foot = Math.min(foot, -reach);
      this.keep(hidden, mine ? turn : foot, mine ? foot : turn);
    }
    if (l.ok) this.keep(l, start, a);
    return b;
  }

  /** Makes `hidden` a face along the spoke that points this way, forwards and down. The ground lies behind it (`way` 1) or ahead of it (-1). */
  private wall(sine: number, cosine: number, way: 1 | -1): void {
    const l = hidden;
    l.f = cosine * way;
    l.d = -sine * way;
    l.c = 1;
    l.away = 0;
    l.ok = true;
    normal.copy(ahead).multiplyScalar(l.f).addScaledVector(down, l.d);
    l.x = normal.x; l.y = normal.y; l.z = normal.z;
  }

  /** Feels for the end of a surface along it, just underneath, from where the spoke beside it would meet it back to where its own did. What ends it is put into `hidden`. */
  private edge(one: Line, beside: Line, side: 1 | -1): boolean {
    const { way, hub, radius } = this;
    const away = one.away / one.c;
    const own = reaches(one, one.sine, one.cosine);
    // no further than the spokes reach
    const end = side * Math.sqrt(Math.max(0, (REACH * radius) ** 2 - away * away));
    const met = reaches(one, beside.sine, beside.cosine);
    const far = met !== Infinity && Math.abs(met) < Math.abs(end) ? met : end;
    if ((far - own) * side <= 0 || (met !== Infinity && nearness(one, beside.sine, beside.cosine) * radius * beside.r < 1)) return false; // it would begin inside the ground
    way.copy(ahead).multiplyScalar(-one.d / one.c).addScaledVector(down, one.f / one.c); // along the surface
    normal.set(one.x, one.y, one.z);
    this.spoke(begin, one, one.r).addScaledVector(way, far - own).addScaledVector(normal, -UNDER);
    way.multiplyScalar(own - far);
    const hit = this.cast(offset.copy(from).add(begin), way, 1);
    if (!hit) return false;
    this.trace(hidden, hit.normal, found.copy(way).multiplyScalar(hit.far).add(begin).add(hub));
    return hidden.ok && crosses(one, hidden);
  }

  /** One plane under the whole tyre, where nothing finer is needed or the spokes cannot see. `at` is a point on it. */
  plain(hub: Vector3, left: Vector3, up: Vector3, face: Vector3, at: Vector3): void {
    this.turn(left, up);
    this.n = this.aside = 0;
    this.nearest = 1;
    this.rays = 1;
    for (let fan = 0; fan < FANS.length; fan++) {
      this.fan = fan;
      middle.copy(hub).addScaledVector(left, (FANS[fan]![0] * this.width) / 2);
      this.trace(hidden, face, at);
      this.keep(hidden, -Infinity, Infinity);
    }
  }

  /** Remembers a piece of outline from `a` to `b`, metres along it from the foot of the plumb line from the middle of the fan. */
  private keep(l: Line, a: number, b: number): void {
    const { kept, radius } = this;
    if (!(b > a) || this.n >= MOST || l.away > radius * REACH * l.c) return;
    const o = this.n++ * SIZE;
    const f = -l.d / l.c, d = l.f / l.c; // along the outline, towards the next spoke
    const x = ahead.x * f + down.x * d, y = ahead.y * f + down.y * d, z = ahead.z * f + down.z * d;
    kept[o] = l.x; kept[o + 1] = l.y; kept[o + 2] = l.z;
    kept[o + 3] = x; kept[o + 4] = y; kept[o + 5] = z;
    kept[o + 6] = l.x * middle.x + l.y * middle.y + l.z * middle.z - l.away;
    const at = x * middle.x + y * middle.y + z * middle.z;
    kept[o + 7] = a + at; kept[o + 8] = b + at;
    kept[o + 9] = l.c; kept[o + 10] = this.fan;
  }

  /** What the outline does to a tyre whose hub is here, from the same zero as in `look`. In every small step, so without a list that would be thrown away at once. */
  press(hub: Vector3): void {
    const { kept, radius, width, left, normal: n, numbers: { rim } } = this;
    let px = 0, py = 0, pz = 0, aside = 0, total = 0;
    this.bang = 0;
    for (let i = 0, o = 0; i < this.n; i++, o += SIZE) {
      const fan = FANS[kept[o + 10]!]!;
      const s = (fan[0] * width) / 2;
      const x = hub.x + left.x * s, y = hub.y + left.y * s, z = hub.z + left.z * s;
      const c = kept[o + 9]!;
      const away = (kept[o]! * x + kept[o + 1]! * y + kept[o + 2]! * z - kept[o + 6]!) / c;
      const a2 = radius * radius - away * away;
      if (a2 <= 0) continue;
      const half = Math.sqrt(a2);
      const at = kept[o + 3]! * x + kept[o + 4]! * y + kept[o + 5]! * z;
      const a = Math.max(-half, kept[o + 7]! - at);
      const b = Math.min(half, kept[o + 8]! - at);
      if (b <= a) continue;
      // pressure along the chord: half of (radius^2 - distance^2)
      const push = (fan[1] * (a2 * (b - a) - (b * b * b - a * a * a) / 3)) / 2;
      // in the plane of the wheel, and to the side as much as the ground leans that way; but what is steep is narrower than the part of the tyre that this fan stands for
      const leans = kept[o]! * left.x + kept[o + 1]! * left.y + kept[o + 2]! * left.z;
      const side = push * (clamp(leans / c, -STEEPEST, STEEPEST) - leans / c);
      px += (kept[o]! * push) / c + left.x * side; py += (kept[o + 1]! * push) / c + left.y * side; pz += (kept[o + 2]! * push) / c + left.z * side;
      aside += s * push;
      total += push;
      const off = a > 0 ? a : b < 0 ? b : 0;
      const near = Math.hypot(away, off);
      if (rim - near > this.bang && near > 1e-6) {
        this.bang = rim - near;
        // from the nearest point of it to the middle
        this.blow.set((kept[o]! / c) * away, (kept[o + 1]! / c) * away, (kept[o + 2]! / c) * away);
        const lean = this.blow.dot(left);
        this.blow.addScaledVector(left, -lean);
        this.blow.x -= kept[o + 3]! * off; this.blow.y -= kept[o + 4]! * off; this.blow.z -= kept[o + 5]! * off;
        this.blow.divideScalar(near);
      }
    }
    const size = Math.hypot(px, py, pz);
    if (size < 1e-12) {
      this.squash = this.shift = 0;
      return;
    }
    n.set(px / size, py / size, pz / size);
    this.shift = aside / total;
    // the plane on which the push would be as large: two thirds of the cube of half the chord
    const half2 = Math.cbrt(1.5 * size) ** 2;
    this.squash = half2 >= radius * radius ? radius : radius - Math.sqrt(radius * radius - half2);
  }
}

/** One over the distance of a line from the middle of the fan, in the direction (forwards, down). */
const nearness = (l: Line, f: number, d: number): number => -(l.f * f + l.d * d) / l.away;
/** How far along a line that direction meets it. */
function reaches(l: Line, f: number, d: number): number {
  const q = nearness(l, f, d);
  return q > 1e-6 ? (l.f * d - l.d * f) / l.c / q : Infinity;
}
/** How far along itself a piece goes from its own spoke towards another one: up to half way, but no closer to the hub than `least`. */
function halfway(l: Line, to: Line, least: number): number {
  const on = reaches(l, l.sine + to.sine, l.cosine + to.cosine);
  if (on === Infinity) return to.sine * l.cosine > l.sine * to.cosine ? Infinity : -Infinity;
  const away = l.away / l.c;
  if (Math.hypot(on, away) >= least) return on;
  return Math.sign(on) * Math.sqrt(Math.max(0, least * least - away * away));
}
const crosses = (a: Line, b: Line): boolean => Math.abs(a.f * b.d - a.d * b.f) > 0.02;

/** Where two lines cross, in the plane of the wheel, from the middle of the fan: forwards and down. */
function corner(a: Line, b: Line): void {
  const det = a.f * b.d - a.d * b.f;
  cross.f = (-a.away * b.d + a.d * b.away) / det;
  cross.d = (-a.f * b.away + a.away * b.f) / det;
}
/** Makes that the place so far along a line. */
function place(l: Line, at: number): void {
  const away = l.away / (l.c * l.c), c2 = at / l.c;
  cross.f = -l.f * away - l.d * c2;
  cross.d = -l.d * away + l.f * c2;
}
/** How far along a line that is. */
const along = (l: Line): number => (-l.d * cross.f + l.f * cross.d) / l.c;

let caster: RayCaster | null = null;
const cross = { f: 0, d: 0 };
const hidden = line();
const between = line();
const ahead = new Vector3();
const down = new Vector3();
const from = new Vector3();
const middle = new Vector3();
const found = new Vector3();
const begin = new Vector3();
const offset = new Vector3();
const normal = new Vector3();
