/**
 * Goes all the way round the vehicle, from close enough to look at a wheel to far enough to see it small in the landscape, and stays where
 * the player leaves it, as seen from the vehicle.
 *
 * A truck with its trailer is 22 m long. A camera that only went round its middle would be inside it most of the time, or far away. So
 * close to the vehicle the point that it looks at slides along: the camera walks along the sides, past every wheel, and round the ends. The same
 * way it goes up and down along the walls and over the roof. From far away it looks at the middle.
 *
 * Hills, houses, and a trailer that was left behind, are looked over from higher up, see Skyline.ts. It never comes closer because of them: a picture
 * that one leaves alone has to be calm. It works in MAP coordinates, so origin jumps pass unnoticed.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { Ground } from '../map/Ground';
import type { Vehicle, VehicleBody } from '../vehicles/Vehicle';
import { atLeastZero } from './common';
import { Glide } from './Glide';
import { Outline } from './Outline';
import { Skyline } from './Skyline';
import { Spring } from './Spring';
import type { Wish } from './Wish';

/**
 * Where the camera stands: how far round the vehicle, from straight ahead to the left, and how high above the level of what it looks
 * at, radians; how far away from the bodywork, metres; and how much higher the player wants it over hills than it has to be, radians. And how far to the
 * right of the middle of the picture the vehicle is, as a share of the way to its edge.
 */
interface Stand { round: number; above: number; far: number; lift: number; right: number }

/**
 * In the first picture the vehicle is so far to the right, because at the lower left of the page are the gauges. It gets to the middle while the player moves the
 * camera, and stays there: `within` so many radians that the hand turns it by, or four notches of the mouse wheel.
 */
const RIGHT = { first: 0.11, within: 0.5 };
/**
 * The first picture of a car, and of a truck: from the front corner on the driver's side. In a window that is hardly wider than high, or less than
 * that, all of the vehicle only fits in from further away: from this far where it is as wide as high.
 */
const FIRST = {
  car: { round: 0.62, above: 0.13, far: 4.2, lift: 0, right: RIGHT.first }, truck: { round: 0.52, above: 0.1, far: 9.5, lift: 0, right: RIGHT.first },
} satisfies Record<string, Stand>;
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
/** Half-lives in seconds: how softly it follows the player, the vehicle's turns and jolts, and OVER. Close by, it has to follow turns at once. */
const EASE = { hand: 0.045, turn: 0.28, height: 0.09, corner: 0.06, over: 0.08 };
const SOFT_FROM = 10;
/** It does not whirl round with a vehicle that spins: it goes round it no faster than so many radians, and metres, per second. */
const SWING = { radians: 0.6, metres: 5 };
/** The point that it looks at slides all the way when it is closer than the first share of the vehicle's length, and not at all beyond the second. */
const SLIDES = [0.12, 0.8] as const;
/** It gets to the end of a side when the camera looks at that from so far off the square, radians. */
const SQUARE = 0.42;
/** It looks at the foot of a wall from about level, at its middle from so far above that, and at its top from twice as far, radians. */
const CLIMB = 0.2;
/** The lowest point that it looks at from close by: the middle of the wheels, metres above the road. */
const HUBS = 0.4;
/** Space kept to the bodywork, metres: softly, and at least. This only matters in the corner between a tractor and its trailer when they are folded. */
const BODYWORK = { soft: 0.35, least: 0.15 };
/**
 * From close by it would run into the edge of the roof on its way up over a trailer that was left behind, and down again. So it moves away, the more the higher
 * it has to go for that: to at least so many metres when it is so many radians higher than the player wants it.
 */
const OVER = { metres: 3, radians: 0.5 };
/** Where the ground takes it by surprise it may come so much nearer than usual for a moment, metres. */
const DIP = 0.08;
/** It begins to give way to a hill before the hill is in the way: this much earlier, radians. */
const SOFT = 0.05;
/**
 * How promptly it goes up by itself to look over something, and comes down again, 1/s, see Spring.ts; and how promptly it does both while the player
 * moves it. After that it takes `calms` seconds until it is half way back to the first.
 */
const PROMPT = { up: 6, down: 3, moved: 15, calms: 0.2 };
/** A trailer that has just been in the way counts less by so many radians with every second, and by so many while the player moves the camera. */
const FORGETS = { passed: 0.25, moved: 20 };

export class OrbitCamera {
  /** Where the player has left it, for every vehicle. */
  private readonly stands = new Map<string, Stand>();
  private readonly shown: Stand = { round: 0, above: 0, far: 0, lift: 0, right: 0 };
  /** The vehicle as it is, and as it will be when a trailer that is coming off has gone. */
  private readonly outline: Outline;
  private readonly alone: Outline;
  private readonly skyline: Skyline;
  private readonly round = new Glide();
  private readonly above = new Glide();
  private readonly zoom = new Glide();
  /** How steeply it has to look down at the vehicle to see past everything in between, radians: strictly, and softly. */
  private steep = 0;
  private readonly rise = new Spring();
  /** How steeply it has to look down to see past a trailer that was left behind, or had to a moment ago, radians. */
  private saw = -Infinity;
  /** How much it has moved away for that, 0 to 1, see OVER. */
  private yields = 0;
  /** 1 while the player moves it, and then falling to 0. */
  private moved = 0;
  /** How far the corner of a folded truck, or the ground, pushes it out, metres. */
  private readonly pushed = new THREE.Vector3();
  private height = 0;

  constructor(private readonly origin: FloatingOrigin, ground: Ground) {
    this.outline = new Outline(origin);
    this.alone = new Outline(origin, true);
    this.skyline = new Skyline(origin, ground);
  }

  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, wish: Wish, jump: boolean): void {
    const { outline, alone, skyline, shown, rise } = this;
    const { bodies, dash } = vehicle;
    const moves = !!(wish.left || wish.down || wish.wheel || wish.x || wish.y || wish.zoom);
    this.moved = moves ? 1 : this.moved * (1 - damp(PROMPT.calms, dt));
    const paused = dt <= 0 && !jump; // behind a menu only the player moves it, and that shows at once
    const atOnce = jump || (paused && moves);
    const ease = (halfLife: number) => (atOnce ? 1 : damp(halfLife, dt));
    for (const o of [outline, alone]) o.update(dt, vehicle, EASE.turn * Math.min(1, shown.far / SOFT_FROM), SWING.radians + SWING.metres / shown.far, jump);
    if (jump) for (const g of [this.round, this.above, this.zoom]) g.stop();
    const wanted = this.stand(vehicle, camera.aspect);
    this.move(wanted, wish, dt);
    shown.round = wrapAngle(shown.round + wrapAngle(wanted.round - shown.round) * ease(EASE.hand));
    for (const key of ['above', 'far', 'lift', 'right'] as const) shown[key] += (wanted[key] - shown[key]) * ease(EASE.hand);

    skyline.watch(dt, vehicle, outline.left, jump);
    /** How steeply it has to look past the trailer from so far away: at what it will look at in the end, or it would rise wherever the line leaves that. */
    const past = (far: number): number => {
      const { x, y, z, yaw, reach, back } = this.aim({ ...shown, far }, alone);
      return skyline.overTrailer({ x, y, z }, yaw + shown.round, reach, alone.aside, back);
    };
    if (jump && outline.left) rise.value = this.saw = past(Math.max(shown.far, OVER.metres)); // as if it had been there before
    this.yields += (outline.left * smoothstep(0, OVER.radians, Math.min(rise.value, this.saw) - shown.above) - this.yields) * ease(EASE.over);
    const far = this.distance(shown.far);
    const { x, y, z, yaw: ahead, reach } = this.aim({ ...shown, far }, outline);
    const yaw = ahead + shown.round;
    this.height += (y - this.height) * ease(EASE.height);
    let steep = skyline.over({ x, y: this.height, z }, yaw, reach, outline.aside);
    if (outline.left) {
      this.saw = Math.max(past(far), atOnce ? -Infinity : this.saw - lerp(FORGETS.passed, FORGETS.moved, this.moved) * dt);
      steep = lerp(steep, Math.max(steep, this.saw, skyline.trailerHides({ x, y: this.height, z }, yaw, reach, outline.aside, false)), outline.left);
    } else this.saw = -Infinity;
    if (paused) rise.value += steep - this.steep;
    else rise.to(steep, lerp(steep > rise.value ? PROMPT.up : PROMPT.down, PROMPT.moved, this.moved), dt, jump);
    this.steep = steep;
    const above = Math.min(ABOVE.most, shown.above + atLeastZero(rise.value + shown.lift - shown.above, SOFT));

    const across = Math.cos(above) * reach;
    const [lx, lz] = [this.origin.toLocalX(x), this.origin.toLocalZ(z)];
    const from = camera.position.set(lx + Math.sin(yaw) * across, this.height + Math.sin(above) * reach, lz + Math.cos(yaw) * across);
    const solid = dash.truck?.trailer === 'off' && outline.left === 1 ? bodies.slice(0, 1) : bodies;
    const floor = (at: THREE.Vector3): number => skyline.floor(this.origin.toMapX(at.x), this.origin.toMapZ(at.z), at.y);
    clear.copy(from);
    for (const b of solid) pushOut(clear, b, BODYWORK.soft);
    clear.y = Math.max(clear.y, floor(clear));
    from.add(this.pushed.lerp(clear.sub(from), ease(EASE.corner)));
    for (const b of solid) pushOut(from, b, BODYWORK.least);
    from.y = Math.max(from.y, floor(from) - DIP);
    // to the point that it goes round; straight above that it keeps the side it came from
    const [dx, dz] = [from.x - lx, from.z - lz];
    const down = Math.atan2(from.y - this.height, Math.hypot(dx, dz));
    const aside = Math.atan(shown.right * camera.aspect * Math.tan((camera.fov * Math.PI) / 360));
    camera.quaternion.setFromEuler(angles.set(-down, aside + (across > OVERHEAD ? Math.atan2(dx, dz) : yaw), 0, 'YXZ'));
  }

  /** What the player does. By hand it goes as far round for every pixel as if it went round a ball. Along a side it slides as well, so there it turns less. */
  private move(stand: Stand, wish: Wish, dt: number): void {
    const pace = this.pace(stand);
    const round = wish.left - this.round.move(wish.x * TURN.round * wish.quick, dt);
    const above = wish.down - this.above.move(wish.y * TURN.above * wish.quick, dt);
    const zoomed = NOTCH ** wish.wheel * 2 ** -this.zoom.move(wish.zoom / DOUBLES, dt);
    stand.right = Math.max(0, stand.right - (RIGHT.first / RIGHT.within) * (Math.abs(round) + Math.abs(above) + Math.abs(Math.log(zoomed))));
    stand.round = wrapAngle(stand.round + round * pace.round);
    const up = above * pace.above;
    // as far as a hill holds it up, the hand lifts it from there, and can take that back
    const held = smoothstep(-SOFT, SOFT, this.rise.value + stand.lift - stand.above);
    const lift = clamp(up * held, -stand.lift, ABOVE.most - stand.lift);
    stand.lift += lift;
    if (up > 0) stand.above = Math.min(stand.above + up, ABOVE.most);
    // it does not go down into the ground, so nor does the hand: otherwise it would have to come all that way back up
    else if (up < 0) stand.above = Math.max(stand.above + up, Math.min(stand.above + lift, this.lowest(stand)));
    if (zoomed === 1) return;
    const far = this.distance(stand.far); // it goes on from what the player sees
    const most = FURTHEST.metres + FURTHEST.lengths * (this.outline.long + 2 * this.outline.aside);
    stand.far = clamp((far + HEAD_START) * zoomed - HEAD_START, NEAREST, Math.max(far, most)); // without its trailer the truck is shorter
  }

  /** How far away it really is when the player wants it `far` away, metres. Only a trailer that it has to look over makes a difference. */
  private distance(far: number): number {
    return lerp(far, Math.max(far, OVER.metres), this.yields);
  }

  private stand({ name, dash }: Vehicle, aspect: number): Stand {
    let stand = this.stands.get(name);
    if (!stand) {
      const kind = dash.truck ? 'truck' : 'car';
      this.stands.set(name, (stand = { ...FIRST[kind], ...(aspect < NARROW.below ? { far: NARROW[kind] / aspect } : {}) }));
    }
    return stand;
  }

  /**
   * What it looks at from there, map coordinates; which way the vehicle points there; how far away from that the camera is, and how far it is from there back
   * to the end of the vehicle, metres. The bodywork counts as a box with round edges that has the vehicle in it, so the camera never touches it.
   */
  private aim({ round, above, far }: Stand, outline: Outline): { x: number; y: number; z: number; yaw: number; reach: number; back: number } {
    const { long, aside, up } = outline;
    const length = long + 2 * aside;
    const near = 1 - smoothstep(SLIDES[0] * length, SLIDES[1] * length, far);
    const ahead = (long / 2) * near * press(Math.cos(round) / Math.sin(SQUARE));
    const { x, y, z, yaw } = outline.at(ahead);
    const edge = Math.min(aside, up);
    const wall = near * press(Math.sin(above) / Math.sin(CLIMB) - 1);
    const level = Math.cos(above) / aside;
    const box = ((level * Math.cos(round)) ** 4 + (level * Math.sin(round)) ** 4 + (Math.sin(above) / edge) ** 4) ** (-1 / 4) * 3 ** (1 / 4);
    return { x, y: y + wall * (wall > 0 ? up - edge : Math.max(0, up - HUBS)), z, yaw, reach: box + far, back: length / 2 + ahead };
  }

  /** Where the camera is there, map coordinates. */
  private at(stand: Stand): THREE.Vector3 {
    const { x, y, z, yaw, reach } = this.aim(stand, this.outline);
    const across = Math.cos(stand.above) * reach;
    return new THREE.Vector3(x + Math.sin(yaw + stand.round) * across, y + Math.sin(stand.above) * reach, z + Math.cos(yaw + stand.round) * across);
  }

  /** How much less than round a ball a hand should turn it here, 0 to 1, because it slides along at the same time. */
  private pace(stand: Stand): { round: number; above: number } {
    const { round, above } = stand;
    const ball = 2 * STEP * this.aim(stand, this.outline).reach;
    const share = (from: Partial<Stand>, to: Partial<Stand>) => Math.min(1, ball / Math.max(this.at({ ...stand, ...from }).distanceTo(this.at({ ...stand, ...to })), 1e-6));
    return { round: share({ round: round - STEP }, { round: round + STEP }), above: share({ above: above - STEP }, { above: above + STEP }) };
  }

  /** How low it can go there before it touches the ground, radians. */
  private lowest(stand: Stand): number {
    let [low, high] = [ABOVE.least, ABOVE.most];
    for (let k = 0; k < 12; k++) {
      const above = (low + high) / 2;
      const { x, y, z } = this.at({ ...stand, above });
      if (this.skyline.floor(x, z, y, stand.far) > y) low = above;
      else high = above;
    }
    return high;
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
