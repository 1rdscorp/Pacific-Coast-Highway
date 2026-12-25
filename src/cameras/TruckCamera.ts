/**
 * Follows a truck. With the trailer on, both together are 22 m long and bend in the middle, so this works differently from the
 * camera behind a car:
 *
 * It hangs behind the end of the trailer, high enough to look over its roof onto the road, and swings round with the trailer. That
 * keeps the picture calm, and shows how close both sides run to the rails and the lines, whether it leans, and whether it folds. The
 * tractor, which turns seconds earlier, only turns the view: into the bend, by as much as it will have turned in a moment. In tight
 * bends the camera moves to the inner side, where the trailer cuts the corner. Backing up, it goes further back and up, because then
 * the end of the trailer goes first.
 *
 * Without the trailer it hangs behind the tractor. Hills, and a trailer that was left behind, are looked over from higher up.
 * It works in MAP coordinates, so origin jumps pass unnoticed.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { Vehicle, VehicleBody } from '../vehicles/Vehicle';
import { atLeastZero, yawOf } from './common';
import { Glance } from './Glance';
import { MouseLook } from './MouseLook';
import { Spring } from './Spring';
import type { Wish } from './Wish';

/** Half-lives in seconds: smaller follows more tightly. */
const EASE = { swing: 0.25, height: 0.1, tilt: 0.5, stretch: 0.6 };
/** Seconds in which it glides from one place to the other: when the trailer comes off or on, and when it starts or stops backing up. */
const GLIDE = { trailer: 3, backing: 1.8 };
/** How promptly it does the rest, 1/s, see Spring.ts: turns into a bend, moves to its inner side, goes up to look over something and comes down again. */
const PROMPT = { bend: 2.8, inside: 2.5, up: 6, down: 2.5 };
/** With the trailer on it is fixed to the middle of the whole truck, this high above the road, metres. */
const PIVOT = 3;
/**
 * In a tight bend it moves to the inner side, to see how the trailer cuts the corner: by this share of what tractor and trailer are
 * folded beyond `from`, and at most so far, radians. In easy bends it stays in the middle and shows the lines on both sides.
 */
const INSIDE = { from: 0.06, share: 0.5, most: 0.18 };
/** Looks this many seconds of turning ahead in bends, up to a limit in radians: with the trailer on, and the tractor alone. */
const BEND_LOOK = { whole: { seconds: 1.7, most: 0.36 }, alone: { seconds: 0.6, most: 0.22 } };
/** A truck folded further than this is manoeuvring or jackknifed: where its tractor points then says little about where it goes. Radians. */
const FOLDED = [0.5, 1] as const;
/** Alone, the view aims this far above the point it is fixed to, metres. */
const AIM_ABOVE = 0.55;
/** It is this share further away at 30 m/s than standing still. */
const STRETCH = 0.1;
/** It never swings round faster than this, radians per second. */
const FASTEST = 1.2;
/** The road never tilts it further than this, radians. */
const STEEPEST = 0.3;
/** Space kept above the ground, where bushes grow, and above the roof of a trailer, metres. */
const CLEARANCE = { ground: 2.2, roof: 0.5 };
/** It begins to give way to a hill before the hill is in the way: this much earlier, radians. */
const SOFT = 0.1;
/** Places on the way back from the truck to the camera that are checked for hills. */
const CHECKS = [0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
/** The steepest it looks down at the truck to see over a hill, and over a trailer close behind the tractor, radians. */
const HIGHEST = { hill: 1.2, trailer: 0.6 };
/** Passing beside a trailer that was left behind, it begins to rise when it looks past it by less than this, metres. */
const BESIDE = 1.5;
/** The furthest that the view goes up and down, radians, and the most that stick and keys turn it: to the side, up and down. */
const LIMIT = { up: -0.3, down: 1.1 };
const GLANCE = { aside: 1.75, up: 0.2, down: 0.7 };

export class TruckCamera {
  private readonly look = new MouseLook(Math.PI, LIMIT.up, LIMIT.down);
  private readonly glance = new Glance();
  /** Looking back, from ahead of the truck and over its roof. */
  private lookingBack = false;
  /** Which way tractor and trailer point, and the camera. */
  private tractorYaw = 0;
  private trailerYaw = 0;
  private yaw = 0;
  private tilt = 0;
  private height = 0;
  private stretch = 0;
  /** How far the view is turned into a bend, how far the camera has moved to its inner side, and how much higher it has gone, radians. */
  private readonly bend = new Spring();
  private readonly inside = new Spring();
  private readonly rise = new Spring();
  /** 0 to 1, moving evenly from one end to the other: the trailer is on; the truck backs up. */
  private coupled = 1;
  private backing = 0;
  private on = true;
  /** From the front bumper to the end of the trailer, metres. */
  private long = 0;

  constructor(private readonly origin: FloatingOrigin, private readonly ground: Ground) {}

  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, wish: Wish, jump: boolean): void {
    const { views, speed, dash } = vehicle;
    const [tractor, trailer] = vehicle.bodies as [VehicleBody, VehicleBody];
    const hang = views.chaseTrailer!;
    const ease = (halfLife: number) => (jump ? 1 : damp(halfLife, dt));
    const glide = (now: number, to: boolean, seconds: number) => (jump ? Number(to) : clamp(now + (to ? dt : -dt) / seconds, 0, 1));
    const flip = jump || wish.back !== this.lookingBack; // looking back and ahead again is a cut
    this.lookingBack = wish.back;
    if (jump) this.look.reset();
    this.look.update(dt, wish, speed);
    this.glance.update(dt, wish, jump);
    const aside = this.look.yaw + this.glance.yaw(GLANCE.aside);
    const round = aside + (this.lookingBack ? Math.PI : 0);

    // while the legs of the trailer still move, nothing changes
    if (dash.truck && dash.truck.trailer !== 'busy') this.on = dash.truck.trailer === 'on';
    if (this.on) this.long = vehicle.tail + tractor.middle.z + tractor.length / 2;
    this.coupled = glide(this.coupled, this.on, GLIDE.trailer);
    this.backing = glide(this.backing, dash.selector === 'R', GLIDE.backing);
    const whole = smoothstep(0, 1, this.coupled);
    const back = smoothstep(0, 1, this.backing);

    const before = this.tractorYaw;
    this.tractorYaw = yawOf(tractor, before);
    this.trailerYaw = yawOf(trailer, this.trailerYaw);
    const turning = jump || dt <= 0 ? 0 : wrapAngle(this.tractorYaw - before) / dt;
    const fold = wrapAngle(this.tractorYaw - this.trailerYaw);
    const tight = Math.sign(fold) * Math.max(0, Math.abs(fold) - INSIDE.from);
    const inside = this.inside.to(clamp(tight * INSIDE.share, -INSIDE.most, INSIDE.most) * (1 - back), PROMPT.inside, dt, jump);
    const wanted = this.tractorYaw + wrapAngle(this.trailerYaw - inside - this.tractorYaw) * whole;
    this.yaw = jump ? wanted : this.yaw + clamp(wrapAngle(wanted - this.yaw) * ease(EASE.swing), -FASTEST * dt, FASTEST * dt);
    const seconds = lerp(BEND_LOOK.alone.seconds, BEND_LOOK.whole.seconds, whole);
    const most = lerp(BEND_LOOK.alone.most, BEND_LOOK.whole.most, whole);
    const sure = (1 - back) * (1 - whole * smoothstep(FOLDED[0], FOLDED[1], Math.abs(fold)));
    const bend = this.bend.to(clamp(turning * seconds, -most, most) * sure, PROMPT.bend, dt, jump);

    // the point it is fixed to: the middle of the whole truck, which lies on the trailer, or a point on the tractor
    const [front, rear] = [this.stands(tractor, a), this.stands(trailer, b)];
    const { x: tx, z: tz } = this.ahead(trailer, trailer.middle.z - trailer.length / 2 + this.long / 2, this.trailerYaw, c);
    const { x: ax, z: az } = this.ahead(tractor, views.chaseTarget.z, this.tractorYaw, d);
    const [x, z] = [lerp(ax, tx, whole), lerp(az, tz, whole)];
    const apart = Math.max(Math.hypot(front.x - rear.x, front.z - rear.z), 1);
    const slope = clamp((front.y - rear.y) / apart, -1, 1);
    const reaches = (tx - rear.x) * Math.sin(this.trailerYaw) + (tz - rear.z) * Math.cos(this.trailerYaw);
    const road = lerp(front.y, rear.y + slope * reaches, whole);
    const pitch = lerp(Math.asin(clamp(forward.set(0, 0, 1).applyQuaternion(tractor.object.quaternion).y, -1, 1)), Math.atan(slope), whole);
    this.tilt += (clamp(pitch, -STEEPEST, STEEPEST) - this.tilt) * ease(EASE.tilt);
    const level = road + lerp(views.chaseTarget.y + tractor.restHeight, PIVOT, whole);
    this.height += (level - this.height) * ease(EASE.height);

    // how far behind and above that point it hangs, and how steeply it looks down
    const far = lerp(views.chaseDistance, this.long / 2 + hang.behind, whole) + back * hang.backing.behind;
    const up = lerp(views.chaseHeight, hang.above - PIVOT, whole) + back * hang.backing.above;
    const down = lerp(Math.atan2(views.chaseHeight - AIM_ABOVE, views.chaseDistance), hang.down, whole) + back * hang.backing.down;
    this.stretch += (clamp(Math.abs(speed) / 30, 0, 1) * STRETCH - this.stretch) * ease(EASE.stretch);
    const length = Math.hypot(far, up) * (1 + this.stretch);
    const yaw = this.yaw + round;
    const nod = clamp(this.look.pitch + this.glance.pitch(GLANCE.down, GLANCE.up), LIMIT.up, LIMIT.down);
    const plain = Math.atan2(up, far) - this.tilt * Math.cos(round) + nod;
    const reach = Math.cos(plain) * length;
    const parked = this.overTrailer(x, z, yaw, reach, trailer);
    const higher = Math.max(
      atLeastZero(Math.min(this.overHills(x, z, yaw, reach), HIGHEST.hill) - plain, SOFT),
      atLeastZero(Math.min(parked.angle, HIGHEST.trailer) - plain, SOFT) * parked.share * (1 - whole),
    );

    const angle = plain + this.rise.to(higher, higher > this.rise.value ? PROMPT.up : PROMPT.down, dt, flip);
    const cx = x - Math.sin(yaw) * Math.cos(angle) * length;
    const cz = z - Math.cos(yaw) * Math.cos(angle) * length;
    let cy = this.height + Math.sin(angle) * length;
    cy = Math.max(cy, this.ground.height(cx, cz, cy) + CLEARANCE.ground / 2);
    camera.position.set(this.origin.toLocalX(cx), cy, this.origin.toLocalZ(cz));
    // wherever it had to go, the truck stays where it is in the picture
    const tip = Math.atan2(cy - this.height, Math.cos(angle) * length) + down - Math.atan2(up, far);
    const into = this.lookingBack ? 0 : bend * (1 - Math.min(1, Math.abs(aside) * 2));
    camera.quaternion.setFromEuler(angles.set(-Math.min(tip, 1.5), Math.PI + yaw + into, 0, 'YXZ'));
  }

  /** Where the origin of a body would be if it were on the road, map coordinates. */
  private stands({ object, restHeight }: VehicleBody, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.origin.toMapX(object.position.x), object.position.y - restHeight, this.origin.toMapZ(object.position.z));
  }

  /** A place so many metres ahead of the origin of a body, map coordinates. */
  private ahead({ object }: VehicleBody, metres: number, yaw: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.origin.toMapX(object.position.x) + Math.sin(yaw) * metres, 0, this.origin.toMapZ(object.position.z) + Math.cos(yaw) * metres);
  }

  /** How steeply it has to look down at the truck so that no hill in between hides it, radians. */
  private overHills(x: number, z: number, yaw: number, reach: number): number {
    let steepest = -Infinity;
    for (const share of CHECKS) {
      const far = share * reach;
      const top = this.ground.height(x - Math.sin(yaw) * far, z - Math.cos(yaw) * far, this.height + far) + CLEARANCE.ground;
      steepest = Math.max(steepest, Math.atan2(top - this.height, far));
    }
    return steepest;
  }

  /** The same for a trailer that stands around: over its nearest edge, and how much of that counts, 0 to 1. */
  private overTrailer(x: number, z: number, yaw: number, reach: number, trailer: VehicleBody): { angle: number; share: number } {
    const { object, middle, width, height, length } = trailer;
    const at = a.copy(middle).applyQuaternion(object.quaternion).add(object.position);
    const top = at.y + height / 2 + CLEARANCE.roof;
    const [sin, cos] = [Math.sin(this.trailerYaw), Math.cos(this.trailerYaw)];
    const [dx, dz] = [x - this.origin.toMapX(at.x), z - this.origin.toMapZ(at.z)];
    // to the left of its middle and ahead of it: where the truck is, and which way the camera lies from there
    const [left, ahead] = [dx * cos - dz * sin, dx * sin + dz * cos];
    const [aside, along] = [-Math.sin(yaw - this.trailerYaw), -Math.cos(yaw - this.trailerYaw)];
    const [q, r] = [within(left, aside, width / 2 + BESIDE), within(ahead, along, length / 2)];
    const [from, to] = [Math.max(q[0], r[0], 0), Math.min(q[1], r[1], reach)];
    if (from >= to) return { angle: 0, share: 0 };
    const [p0, p1] = [left + aside * from, left + aside * to];
    const past = p0 * p1 < 0 ? 0 : Math.min(Math.abs(p0), Math.abs(p1));
    return { angle: Math.atan2(top - this.height, Math.max(from, 0.5)), share: smoothstep(width / 2 + BESIDE, width / 2, past) };
  }
}

/** The part of a line, from and to, on which `at + way * t` is no further than `end` from 0. */
function within(at: number, way: number, end: number): [number, number] {
  if (Math.abs(way) < 1e-6) return Math.abs(at) < end ? [-Infinity, Infinity] : [Infinity, -Infinity];
  const [p, q] = [(-end - at) / way, (end - at) / way];
  return [Math.min(p, q), Math.max(p, q)];
}

const forward = new THREE.Vector3();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const d = new THREE.Vector3();
const angles = new THREE.Euler();
