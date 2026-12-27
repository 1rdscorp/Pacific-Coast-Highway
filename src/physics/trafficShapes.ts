/**
 * What the vehicles of the traffic are like for the physics engine: solid parts, weight, inertia and wheels, worked out from their sizes in config/trafficModels.ts and their weights in config/physics.ts.
 *
 * All parts are convex and have upright ends: sloping ones wedge under each other. Their undersides are higher than those of the models where a car could otherwise be caught under them, and trucks are
 * solid down to the bumper of a car all around.
 */
import { PHYSICS } from '../config/physics';
import { TRAFFIC_MODELS, type TrafficModelId } from '../config/trafficModels';
import { block, tractorShells, trailerShells } from '../vehicles/truckSpec';
import type { TrafficShape } from './TrafficBody';

/** Of a box that is full of the same stuff, real cars have this share of the inertia. */
const FULLNESS = 0.8;
/** A machine with its rider has far less at its corners than a box. */
const SLIM = 0.55;
/** The underside of cars, metres. The player's car and truck meet them with their bumpers. */
const CAR_FLOOR = 0.22;

/** Places along a vehicle are given in metres from its front bumper to the back. */
type Parts = (size: { width: number; height: number; length: number }) => number[][];

/** Bonnet and boot up to the waist, and on that the roof, from `glass` to `end` along the car. `waist` is a share of its height, `roof` how wide that is, as a share of its width, and `cut` takes off the corners, metres. */
const car = (glass: number, end: number, { waist = 0.62, roof = 0.78, cut = 0.3 } = {}): Parts => ({ width, height, length }) => [
  [...part(width, CAR_FLOOR, height * waist, 0, length, cut), ...part(width * roof, height - 0.05, height, glass, end, 0.15)],
];
/** One box from end to end. */
const box = (floor: number, cut: number): Parts => ({ width, height, length }) => [part(width, floor, height, 0, length, cut)];

const PARTS: Record<Exclude<TrafficModelId, 'semi' | 'trailer-semi'>, Parts> = {
  hatch: car(1.75, 3.95),
  sedan2: car(1.85, 3.5),
  convertible: car(1.75, 3.1),
  suv: car(1.65, 4.35),
  'suv-large': car(1.85, 5.15),
  pickup: car(1.95, 3.85, { waist: 0.71, cut: 0.18 }), // up to the rim of its bed
  van: car(1.3, 4.95),
  camper: car(1.45, 5.85, { waist: 0.42, roof: 0.88 }),
  'rv-a': box(0.35, 0.15),
  bus: box(0.35, 0.15),
  // the bed over the cab belongs to the box behind it
  'rv-c': ({ width, height, length }) => [
    [...part(width, 0.4, height, 1.5, length, 0.15), ...part(width, 2.1, height, 0.7, 2, 0.15)],
    [...part(width * 0.83, 0.35, 1.25, 0, 1.6, 0.25), ...part(width * 0.79, 1.9, 2.1, 1.1, 1.6, 0.1)],
  ],
  'box-truck': ({ width, height, length }) => [part(width, 0.45, height, 1.9, length, 0.1), part(width * 0.9, 0.4, 2.35, 0, 2, 0.25)],
  'dump-truck': ({ width, height, length }) => [
    part(width, 0.45, height, 3.1, length, 0.1),
    [...part(width * 0.95, 0.4, 1.75, 0, 3.2, 0.3), ...part(width * 0.95, 2.8, height - 0.05, 1.8, 3.2, 0.1)],
  ],
  // The tires, its bags and its grips: what it lies on when it has fallen over. The bars around its engine and the lower edges of the bags reach further out, and it would lie on them at 45 degrees, which
  // looks as if it leaned into a bend. So they may sink into the road by a hand's width, and it lies on its grips, with both tires on the ground
  motorcycle: ({ width, height, length }) => [
    [
      ...part(0.13, 0.01, 0.65, 0, length - 0.06, 0), ...part(0.46, 0.4, 0.72, 1.72, length, 0.05), ...part(width - 0.05, 0.9, 1.1, 0.9, 1.3, 0.1), ...part(width * 0.6, 1.1, height, 0.9, 1.5, 0.1),
    ],
  ],
  'trailer-travel': box(0.4, 0.12),
};

/** As `block`, with places from the front bumper to the back. */
function part(width: number, y0: number, y1: number, front: number, back: number, cut: number): number[] {
  return block(width, y0, y1, -back, -front, cut);
}

/** The same corners, `z` metres further ahead. */
function forward(points: ArrayLike<number>, z: number): Float32Array {
  return Float32Array.from(points, (v, k) => (k % 3 === 2 ? v + z : v));
}

/** The skirts between the wheels of tractor and trailer, along the trailer: from the front to the back, and from the road up, metres. */
const SKIRTS = { from: 4.3, to: 11.3, low: 0.47, high: 1.19 };

/** Those of the truck are the parts of the player's. They stand under the kingpin there, and the models have it at `hitch`. */
function shellsOf(id: TrafficModelId): Float32Array[] {
  const { ahead, hitch, width } = TRAFFIC_MODELS[id];
  if (id === 'semi') return tractorShells().map((s) => forward(s, hitch!.z));
  if (id === 'trailer-semi') {
    const skirts = part(width * 0.97, SKIRTS.low, SKIRTS.high, SKIRTS.from, SKIRTS.to, 0.1);
    return [...trailerShells().map((s) => forward(s, hitch!.z)), forward(skirts, ahead)];
  }
  return PARTS[id](TRAFFIC_MODELS[id]).map((s) => forward(s, ahead));
}

/** What a kind of vehicle is like as a solid body, by itself or with this trailer behind it. Its places are those of its model: from the point on the road half way between its first and its last axle. */
export function trafficShape(id: TrafficModelId, tows: TrafficModelId | null = null): TrafficShape {
  const { width, height, length, axles, track, drives, hitch } = TRAFFIC_MODELS[id];
  const { mass, center, front } = PHYSICS.traffic.vehicles[id];
  const k = (mass * (id === 'motorcycle' ? SLIM : FULLNESS)) / 12;
  /** What carries it, from the front to the back: the axles, and for a trailer first of all the vehicle that it hangs on. */
  const [first, rest] = drives ? [axles[0]!, axles.slice(1)] : [hitch!.z, axles];
  const middle = rest.reduce((sum, z) => sum + z, 0) / rest.length;
  /** A trailer presses on the hitch, and that weight goes to the wheels as well: kg, and the share of it that the first axle feels. */
  const pressed = tows ? PHYSICS.traffic.vehicles[tows].mass * PHYSICS.traffic.vehicles[tows].front : 0;
  const ahead = pressed && (hitch!.z - middle) / (first - middle);
  const pair = (z: number, share: number, apart: number, steers = false) => [1, -1].map((side) => ({ x: (side * apart) / 2, z, share: share / 2, steers }));
  const onFirst = front + (pressed * ahead) / mass;
  const onRest = 1 - front + (pressed * (1 - ahead)) / mass;
  return {
    mass, centre: { y: center, z: front * first + (1 - front) * middle },
    inertia: { pitch: k * (height ** 2 + length ** 2), yaw: k * (width ** 2 + length ** 2), roll: k * (width ** 2 + height ** 2) },
    shells: shellsOf(id),
    wheels: id === 'motorcycle' ? [] : [...(drives ? pair(first, onFirst, track[0], true) : []), ...rest.flatMap((z) => pair(z, onRest / rest.length, track[1]))],
  };
}
