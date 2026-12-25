/**
 * Goes all the way round the vehicle, from close enough to look at a wheel to far enough to see it small in the landscape, and stays where
 * the player leaves it, as seen from the vehicle.
 *
 * A truck with its trailer is 22 m long. A camera that only went round its middle would be inside it most of the time, or far away. So
 * close to the vehicle the point that it looks at slides along: the camera walks along the sides, past every wheel, and round the ends. The same
 * way it goes up and down along the walls and over the roof. From far away it looks at the middle.
 *
 * Hills, and a trailer that was left behind, are looked over from higher up. It works in MAP coordinates, so origin jumps pass unnoticed.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { Vehicle, VehicleBody } from '../vehicles/Vehicle';
import { atLeastZero } from './common';
import { Glide } from './Glide';
import { Outline } from './Outline';
import { Spring } from './Spring';
import type { Wish } from './Wish';

/**
 * Where the camera stands: how far round the vehicle, from straight ahead to the left, and how high above the level of what it looks
 * at, radians; and how far away from the bodywork, metres.
 */
interface Stand { round: number; above: number; far: number }

/**
 * The first picture of a car, and of a truck: from the front corner on the driver's side. In a window that is hardly wider than high, or less than
 * that, all of the vehicle only fits in from further away: from this far where it is as wide as high.
 */
const FIRST = { car: { round: 0.62, above: 0.13, far: 4.2 }, truck: { round: 0.52, above: 0.1, far: 9.5 } } satisfies Record<string, Stand>;
const NARROW = { below: 1.3, car: 6, truck: 26 };
/** How near it can come and how far it can go, metres; the longer the vehicle, the further. It goes up to straight above, and down to the ground. */
const NEAREST = 0.4;
const FURTHEST = { metres: 60, lengths: 2 };
const ABOVE = { least: -0.7, most: Math.PI / 2 };
/** Nearer to straight above than this it cannot tell any more which side it is on, metres. */
const OVERHEAD = 0.5;
/** Every notch of the mouse wheel takes it so much further away. A key that is held doubles the distance in so many seconds. */
const NOTCH = 1.13;
const DOUBLES = 0.7;
/** Right beside the vehicle the distance changes as if it were this much greater, or it would take for ever to leave, metres. */
const HEAD_START = 0.8;
/** How fast stick and keys take it round, and up and down, radians per second. */
const TURN = { round: 1.7, above: 1.1 };
/** So far to either side it looks how much further it gets by the same turn than round a ball, radians. */
const STEP = 0.02;
/** Half-lives in seconds: how softly it follows the player, and the vehicle's turns and jolts. Close by, it has to follow turns at once. */
const EASE = { hand: 0.045, turn: 0.28, height: 0.09, corner: 0.06 };
const SOFT_FROM = 10;
/** The point that it looks at slides all the way when it is closer than the first share of the vehicle's length, and not at all beyond the second. */
const SLIDES = [0.12, 0.8] as const;
/** It gets to the end of a side when the camera looks at that from so far off the square, radians. */
const SQUARE = 0.42;
/** It looks at the foot of a wall from about level, at its middle from so far above that, and at its top from twice as far, radians. */
const CLIMB = 0.2;
/** The lowest point that it looks at from close by: the middle of the wheels, metres above the road. */
const HUBS = 0.4;
/**
 * Space kept above the ground and the sea, metres: right beside the vehicle, more for every metre further away because bushes grow there, and at
 * most. What reaches into that space by less than `graze` is not in the way: otherwise the camera would go to and fro where it just gets past.
 */
const CLEARANCE = { least: 0.3, perMetre: 0.05, most: 1.5, sea: 1.2, graze: 0.5 };
/** And to the bodywork, metres: softly, and at least. This only matters in the corner between a tractor and its trailer when they are folded. */
const BODYWORK = { soft: 0.35, least: 0.15 };
/**
 * So many places on the way from the vehicle to the camera are checked for hills. The first is so far from the bodywork, metres, and each is by the
 * same factor further away than the one before: a kerb close by hides as much as a hill far away.
 */
const CHECKS = { count: 9, first: 0.9 };
/** The steepest that it looks down to see over a hill, radians. If that is not enough it comes closer. */
const HIGHEST = 1.2;
/** It begins to give way to a hill before the hill is in the way: this much earlier, radians. */
const SOFT = 0.05;
/** How promptly it goes up to look over something, and comes down again, 1/s, see Spring.ts. */
const PROMPT = { up: 9, down: 2.5 };
/** Space above the roof of a trailer that stands around, and over how many metres beside it the camera rises to that. */
const PARKED = { above: 0.6, beside: 2 };

export class OrbitCamera {
  /** Where the player has left it, for every vehicle. */
  private readonly stands = new Map<string, Stand>();
  private readonly shown: Stand = { round: 0, above: 0, far: 0 };
  private readonly outline: Outline;
  private readonly round = new Glide();
  private readonly above = new Glide();
  private readonly zoom = new Glide();
  private readonly rise = new Spring();
  private readonly nearer = new Spring();
  /** How far the corner of a folded truck pushes it out, metres. */
  private readonly pushed = new THREE.Vector3();
  private height = 0;

  constructor(private readonly origin: FloatingOrigin, private readonly ground: Ground) {
    this.outline = new Outline(origin);
  }

  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, wish: Wish, jump: boolean): void {
    const { outline, shown } = this;
    const { bodies, dash } = vehicle;
    const wanted = this.stand(vehicle, camera.aspect);
    const ease = (halfLife: number) => (jump ? 1 : damp(halfLife, dt));
    outline.update(dt, vehicle, EASE.turn * Math.min(1, shown.far / SOFT_FROM), jump);
    if (jump) for (const g of [this.round, this.above, this.zoom]) g.stop();

    // By hand it goes as far round for every pixel as if it went round a ball. Along a side it slides as well, so there it turns less.
    const pace = this.pace(wanted);
    const up = (wish.down - this.above.move(wish.y * TURN.above * wish.quick, dt)) * pace.above;
    wanted.round = wrapAngle(wanted.round + (wish.left - this.round.move(wish.x * TURN.round * wish.quick, dt)) * pace.round);
    // it does not go down into the ground, so nor does the hand: otherwise it would have to come all that way back up
    if (up < 0) wanted.above = Math.max(wanted.above + up, Math.min(wanted.above, this.lowest(vehicle, wanted)));
    else wanted.above = Math.min(wanted.above + up, ABOVE.most);
    const zoomed = NOTCH ** wish.wheel * 2 ** -this.zoom.move(wish.zoom / DOUBLES, dt);
    const most = FURTHEST.metres + FURTHEST.lengths * this.length;
    wanted.far = clamp((wanted.far + HEAD_START) * zoomed - HEAD_START, NEAREST, most);
    shown.round = wrapAngle(shown.round + wrapAngle(wanted.round - shown.round) * ease(EASE.hand));
    shown.above += (wanted.above - shown.above) * ease(EASE.hand);
    shown.far += (wanted.far - shown.far) * ease(EASE.hand);

    const { slide, look, box, reach } = this.place(shown);
    const at = outline.at(slide);
    const yaw = at.yaw + shown.round;
    const level = at.y + look;
    this.height += (level - this.height) * ease(EASE.height);
    const { x, z } = at;
    const hill = this.steepest(vehicle, x, z, yaw, Math.cos(shown.above) * reach);
    const higher = atLeastZero(Math.min(hill, HIGHEST) - shown.above, SOFT);
    const above = Math.min(ABOVE.most, shown.above + this.rise.to(higher, higher > this.rise.value ? PROMPT.up : PROMPT.down, dt, jump));
    const free = this.free(vehicle, x, z, yaw, above, reach);
    const closer = this.nearer.to(1 - free, 1 - free > this.nearer.value ? PROMPT.up : PROMPT.down, dt, jump);
    const length = Math.max(box + NEAREST, reach * (1 - closer));

    const across = Math.cos(above) * length;
    const [lx, lz] = [this.origin.toLocalX(x), this.origin.toLocalZ(z)];
    const from = camera.position.set(lx + Math.sin(yaw) * across, this.height + Math.sin(above) * length, lz + Math.cos(yaw) * across);
    const own = dash.truck?.trailer === 'off' ? bodies.slice(0, 1) : bodies;
    clear.copy(from);
    for (const b of own) pushOut(clear, b, BODYWORK.soft);
    from.add(this.pushed.lerp(clear.sub(from), ease(EASE.corner)));
    for (const b of own) pushOut(from, b, BODYWORK.least);
    from.y = Math.max(from.y, this.floor(vehicle, this.origin.toMapX(from.x), this.origin.toMapZ(from.z), from.y, 0));
    // to the point that it goes round; straight above that it keeps the side it came from
    const [dx, dz] = [from.x - lx, from.z - lz];
    const down = Math.atan2(from.y - this.height, Math.hypot(dx, dz));
    camera.quaternion.setFromEuler(angles.set(-down, across > OVERHEAD ? Math.atan2(dx, dz) : yaw, 0, 'YXZ'));
  }

  private stand({ name, dash }: Vehicle, aspect: number): Stand {
    let stand = this.stands.get(name);
    if (!stand) {
      const kind = dash.truck ? 'truck' : 'car';
      this.stands.set(name, (stand = { ...FIRST[kind], ...(aspect < NARROW.below ? { far: NARROW[kind] / aspect } : {}) }));
    }
    return stand;
  }

  /** From end to end of the vehicle, metres. */
  private get length(): number {
    return this.outline.long + 2 * this.outline.aside;
  }

  /**
   * What it looks at from there: so many metres ahead of the middle of the vehicle, and above it; and how far away from that the camera is.
   * The bodywork counts as a box with round edges that has the vehicle in it, so the camera never touches it: `box` is how far that reaches.
   */
  private place({ round, above, far }: Stand): { slide: number; look: number; box: number; reach: number } {
    const { long, aside, up } = this.outline;
    const near = 1 - smoothstep(SLIDES[0] * this.length, SLIDES[1] * this.length, far);
    const slide = (long / 2) * near * press(Math.cos(round) / Math.sin(SQUARE));
    const edge = Math.min(aside, up);
    const [low, high] = [Math.max(0, up - HUBS), up - edge];
    const wall = near * press(Math.sin(above) / Math.sin(CLIMB) - 1);
    const level = Math.cos(above) / aside;
    const box = ((level * Math.cos(round)) ** 4 + (level * Math.sin(round)) ** 4 + (Math.sin(above) / edge) ** 4) ** (-1 / 4) * 3 ** (1 / 4);
    return { slide, look: wall * (wall > 0 ? high : low), box, reach: box + far };
  }

  /** How much less than round a ball a hand should turn it here, 0 to 1, because it slides along at the same time. */
  private pace(stand: Stand): { round: number; above: number } {
    const at = (round: number, above: number): THREE.Vector3 => {
      const { slide, look, reach } = this.place({ round, above, far: stand.far });
      const { x, y, z, yaw } = this.outline.at(slide);
      const across = Math.cos(above) * reach;
      return new THREE.Vector3(x + Math.sin(yaw + round) * across, y + look + Math.sin(above) * reach, z + Math.cos(yaw + round) * across);
    };
    const { round, above } = stand;
    const { reach } = this.place(stand);
    const share = (from: THREE.Vector3, to: THREE.Vector3) => Math.min(1, (2 * STEP * reach) / Math.max(from.distanceTo(to), 1e-6));
    return { round: share(at(round - STEP, above), at(round + STEP, above)), above: share(at(round, above - STEP), at(round, above + STEP)) };
  }

  /** How low it can go there before it touches the ground, radians. */
  private lowest(vehicle: Vehicle, { round, far }: Stand): number {
    let [low, high] = [ABOVE.least, ABOVE.most];
    for (let k = 0; k < 12; k++) {
      const above = (low + high) / 2;
      const { slide, look, reach } = this.place({ round, above, far });
      const { x, y, z, yaw } = this.outline.at(slide);
      const across = Math.cos(above) * reach;
      const top = y + look + Math.sin(above) * reach;
      if (this.floor(vehicle, x + Math.sin(yaw + round) * across, z + Math.cos(yaw + round) * across, top, across) > top) low = above;
      else high = above;
    }
    return high;
  }

  /** How far from the point that it looks at those places are, metres, if the camera is `across` away from it. All of this is seen from above. */
  private *checks(across: number): Generator<number> {
    const first = this.outline.aside + CHECKS.first;
    for (let k = 0; k < CHECKS.count - 1 && first < across; k++) yield first * (across / first) ** (k / (CHECKS.count - 1));
    yield across;
  }

  /** How steeply it has to look down at the vehicle so that nothing in between hides it, radians. */
  private steepest(vehicle: Vehicle, x: number, z: number, yaw: number, across: number): number {
    let steepest = -Infinity;
    for (const far of this.checks(across)) {
      const top = this.floor(vehicle, x + Math.sin(yaw) * far, z + Math.cos(yaw) * far, this.height + far, far);
      steepest = Math.max(steepest, Math.atan2(top - this.height, Math.max(far, 0.1)));
    }
    return steepest;
  }

  /** How much of the way to the camera is free of hills, 0 to 1. */
  private free(vehicle: Vehicle, x: number, z: number, yaw: number, above: number, reach: number): number {
    const across = Math.cos(above) * reach;
    let before = 0;
    for (const far of this.checks(across)) {
      const y = this.height + Math.tan(above) * far;
      if (this.floor(vehicle, x + Math.sin(yaw) * far, z + Math.cos(yaw) * far, y, 0) > y + CLEARANCE.graze) return before / across;
      before = far;
    }
    return 1;
  }

  /** The lowest that a camera may be at a place, or that one may look past it, metres above the sea. `far` is how far that is from the vehicle. */
  private floor({ bodies, dash }: Vehicle, x: number, z: number, y: number, far: number): number {
    const { least, perMetre, most, sea } = CLEARANCE;
    const low = Math.max(this.ground.height(x, z, y) + Math.min(most, least + perMetre * far), sea);
    const parked = dash.truck?.trailer === 'off' ? bodies[1] : null;
    if (!parked) return low;
    const share = smoothstep(PARKED.beside, 0, this.beside(parked, x, z));
    return share > 0 ? Math.max(low, lerp(low, this.roof(parked) + PARKED.above, share)) : low;
  }

  /** How far a place is from a body, seen from above, metres. */
  private beside({ object, middle, width, length }: VehicleBody, x: number, z: number): number {
    point.set(this.origin.toLocalX(x), object.position.y, this.origin.toLocalZ(z));
    object.worldToLocal(point);
    return Math.hypot(Math.max(0, Math.abs(point.x) - width / 2), Math.max(0, Math.abs(point.z - middle.z) - length / 2));
  }

  private roof({ object, middle, height }: VehicleBody): number {
    return object.position.y + middle.y + height / 2;
  }
}

/** Moves a place out of the box round a body, and at least `far` metres away from it. */
function pushOut(place: THREE.Vector3, { object, middle, width, height, length, restHeight }: VehicleBody, far: number): void {
  const top = middle.y + height / 2;
  const p = object.worldToLocal(point.copy(place)).sub(centre.set(0, (top - restHeight) / 2, middle.z));
  const [x, y, z] = [Math.abs(p.x) - width / 2, Math.abs(p.y) - (top + restHeight) / 2, Math.abs(p.z) - length / 2];
  const outside = Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0));
  if (outside >= far) return;
  const nearest = Math.max(x, y, z); // of the walls, from inside
  if (outside > 0) push.set(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)).multiplyScalar((far - outside) / outside);
  else push.set(Number(x === nearest), Number(y === nearest), Number(z === nearest)).multiplyScalar(far - nearest);
  p.add(push.set(push.x * Math.sign(p.x), push.y * Math.sign(p.y), push.z * Math.sign(p.z)));
  object.localToWorld(place.copy(p.add(centre)));
}

/** Goes from -1 to 1 while `v` does, stays there beyond, and has no corner in between. */
const press = (v: number): number => v / (1 + v ** 4) ** (1 / 4);

const angles = new THREE.Euler();
const point = new THREE.Vector3();
const clear = new THREE.Vector3();
const centre = new THREE.Vector3();
const push = new THREE.Vector3();
