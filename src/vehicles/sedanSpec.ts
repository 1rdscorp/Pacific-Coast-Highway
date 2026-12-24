/** Works out what the parts of the sedan need from the numbers in config/physics.ts. */
import { PHYSICS } from '../config/physics';
import type { Tyre } from './parts/Tyre';
import type { WheelSpec } from './parts/Wheel';

const CAR = PHYSICS.sedan;
const G = PHYSICS.world.gravity;
/** Metres from the centre of mass forward to the front axle and back to the rear one, and forward to the point half way between. */
export const FRONT = CAR.wheelbase * (1 - CAR.weightOnFront);
export const REAR = CAR.wheelbase * CAR.weightOnFront;
export const MIDDLE = (FRONT - REAR) / 2;

/** Left and right front wheel, left and right rear wheel. */
export const wheelSpecs = (tyre: Tyre): WheelSpec[] => [wheelSpec(true, 1, tyre), wheelSpec(true, -1, tyre), wheelSpec(false, 1, tyre), wheelSpec(false, -1, tyre)];

function wheelSpec(front: boolean, side: 1 | -1, tyre: Tyre): WheelSpec {
  const { wheels, suspension, tires } = CAR;
  const axle = front ? suspension.front : suspension.rear;
  const track = front ? CAR.track.front : CAR.track.rear;
  const share = (CAR.mass * (front ? CAR.weightOnFront : 1 - CAR.weightOnFront)) / 2;
  const w = 2 * Math.PI * axle.rideFrequency;
  const critical = 2 * share * w;
  const weight = share * G;
  return {
    x: (side * track) / 2, y: wheels.radius - weight / wheels.spring - CAR.centerOfMassHeight, z: front ? FRONT : -REAR,
    steered: front, driven: CAR.drive === 'all' || CAR.drive === (front ? 'front' : 'rear'),
    brakeShare: (front ? CAR.brakes.front : 1 - CAR.brakes.front) / 2, parkingBrake: !front,
    tyre, radius: wheels.radius, width: wheels.width,
    mass: front ? wheels.mass.front : wheels.mass.rear, inertia: wheels.inertia, tyreSpring: wheels.spring, tyreDamping: wheels.damping,
    carcass: tires.carcass, trail: tires.trail, weight, spring: share * w * w,
    damping: { bump: critical * axle.bump, rebound: critical * axle.rebound, knee: suspension.knee, above: suspension.aboveKnee },
    travel: { up: axle.up, down: axle.down, stop: suspension.stop, rubber: suspension.rubber, metal: suspension.metal }, antiRollBar: axle.antiRollBar,
    jack: (-side * axle.rollCenter) / (track / 2), antiDive: front ? axle.antiDive : -axle.antiDive,
    toe: ((front ? side : -side) * axle.rollSteer) / (track / 2),
  };
}

/** Extra steering a bend needs, radians per m/s^2: the front tires carry more and run at larger angles than the rear ones. */
export function understeer(tyre: Tyre): number {
  const { suspension, steering, tires, wheelbase } = CAR;
  const front = CAR.weightOnFront;
  const [a, b] = [slipAngle(tyre, front), slipAngle(tyre, 1 - front)];
  return a - b + (tires.trail / wheelbase) * (a / front + b / (1 - front)) // the tires
    + steering.compliance * CAR.mass * front + (suspension.front.rollSteer + suspension.rear.rollSteer) * lean(); // and what gives way
}

/** How far the body leans on its springs, radians per m/s^2 of sideways pull. */
function lean(): number {
  const { suspension, track, weightOnFront } = CAR;
  const axle = (part: typeof suspension.front, share: number, width: number) =>
    ((CAR.mass * share * (2 * Math.PI * part.rideFrequency) ** 2) / 4 + part.antiRollBar) * width * width;
  const stiffness = axle(suspension.front, weightOnFront, track.front) + axle(suspension.rear, 1 - weightOnFront, track.rear);
  const arm = CAR.centerOfMassHeight - suspension.front.rollCenter * weightOnFront - suspension.rear.rollCenter * (1 - weightOnFront);
  return (CAR.mass * arm) / (stiffness - CAR.mass * G * arm);
}

/** Slip angle of an axle that carries this share of the weight, radians per m/s^2 of sideways pull. */
export function slipAngle(tyre: Tyre, share: number): number {
  const mass = CAR.mass * share;
  return mass / (2 * tyre.stiffAcross((mass * G) / 2, 'asphalt'));
}

/**
 * Outline of the solid body in public/models/vehicles/sedan.glb, in shares of half its width, its height and half its length:
 * how wide it is seen from above on the way to the end, and the edges on top of it as [across, up, along].
 */
const NOSE = { outline: [[1, 0.62], [0.97, 0.79], [0.86, 0.9], [0.68, 0.962], [0.3, 1]], waist: 0.45, lift: 0.04, edges: [[0.93, 0.64, 0.6], [0.76, 0.55, 0.93]] } as const;
const TAIL = { outline: [[1, 0.64], [0.95, 0.9], [0.87, 0.95], [0.7, 0.982], [0.35, 1]], waist: 0.5, lift: 0.05, edges: [[0.96, 0.63, 0.6], [0.94, 0.64, 0.85], [0.7, 0.735, 0.955]] } as const;
const ROOF = [[0.74, 0.9, 0.05], [0.55, 0.96, 0.12], [0.5, 1, -0.17], [0.77, 0.87, -0.42], [0.55, 0.985, -0.44]] as const;

/** Corners of the solid body, x, y, z, x, y, z..., standing on y = 0 around the middle. */
export function shell(): Float32Array {
  const { size: { width, height, length }, groundClearance: clearance } = CAR;
  const points: number[] = [];
  const add = (across: number, y: number, along: number): void => {
    for (const side of [1, -1]) points.push((side * across * width) / 2, y, (along * length) / 2);
  };
  for (const [end, way] of [[NOSE, 1], [TAIL, -1]] as const) {
    for (const [across, along] of end.outline) {
      add(across, clearance + (along > 0.9 ? end.lift : 0), along * way);
      add(across, end.waist * height, along * way);
    }
    for (const [across, up, along] of end.edges) add(across, up * height, along * way);
  }
  for (const [across, up, along] of ROOF) add(across, up * height, along);
  return new Float32Array(points);
}
