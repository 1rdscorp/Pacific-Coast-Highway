/** Works out what the parts of a car need from its numbers in config/physics.ts. */
import { PHYSICS } from '../config/physics';
import { Tyre } from './parts/Tyre';
import type { DrivelineNumbers } from './parts/Driveline';
import type { EnvelopeNumbers } from './parts/Envelope';
import type { WheelSpec } from './parts/Wheel';
import type { TirePressure } from './Vehicle';

type Sedan = typeof PHYSICS.sedan;
type Tires = Sedan['tires'];
type Wheels = Sedan['wheels'];
/** The numbers of a car. What stands under `rear` is different on the rear wheels: a sports car has wider ones there. */
export type CarNumbers = Omit<Sedan, 'tires' | 'wheels'> & {
  tires: Tires & { rear?: Partial<Pick<Tires, 'nominalLoad' | 'grip' | 'stiffness' | 'carcass' | 'floats'>> };
  wheels: Wheels & { rear?: Pick<Wheels, 'radius' | 'width' | 'inertia' | 'spring' | 'damping'> };
  /** What makes a 4x4 of it: tires that feel rocks, a transfer case, and beam axles whose springs and stops sit at these shares of the track. */
  rocks?: EnvelopeNumbers;
  transfer?: DrivelineNumbers;
  beams?: { front?: Beam; rear?: Beam };
  offroad?: OffroadNumbers;
};
/** What the driver of a 4x4 can switch, and how far it may lean. */
export interface OffroadNumbers {
  shape: 'suv' | 'open';
  lockers: number;
  psi: Record<TirePressure, number>;
  swayBar: boolean;
  skidPlates: number;
  marks: Record<'pitch' | 'roll', [close: number, tips: number]>;
}
export interface Beam { springs: number; stops: number }
const G = PHYSICS.world.gravity;

/** Metres from the centre of mass forward to the front axle and back to the rear one, and forward to the point half way between. */
export function axles({ wheelbase, weightOnFront }: CarNumbers): { front: number; rear: number; middle: number } {
  const [front, rear] = [wheelbase * (1 - weightOnFront), wheelbase * weightOnFront];
  return { front, rear, middle: (front - rear) / 2 };
}

/** The wheels of one axle. */
export const wheelsOf = ({ wheels }: CarNumbers, front: boolean): Omit<Wheels, 'mass'> => (front ? wheels : { ...wheels, ...wheels.rear });
/** The tires on the front and on the rear wheels. */
export function tyresOf({ tires }: CarNumbers): { front: Tyre; rear: Tyre } {
  const front = new Tyre(tires);
  return { front, rear: tires.rear ? new Tyre({ ...tires, ...tires.rear }) : front };
}
type Tyres = ReturnType<typeof tyresOf>;

/** Left and right front wheel, left and right rear wheel. */
export const wheelSpecs = (n: CarNumbers, tyres: Tyres): WheelSpec[] => [true, false].flatMap((front) => [1, -1].map((side) => wheelSpec(n, front, side as 1 | -1, front ? tyres.front : tyres.rear)));

function wheelSpec(CAR: CarNumbers, front: boolean, side: 1 | -1, tyre: Tyre): WheelSpec {
  const { wheels: { mass }, suspension } = CAR;
  const wheels = wheelsOf(CAR, front);
  const tires = front ? CAR.tires : { ...CAR.tires, ...CAR.tires.rear };
  const { front: FRONT, rear: REAR } = axles(CAR);
  const axle = front ? suspension.front : suspension.rear;
  const track = front ? CAR.track.front : CAR.track.rear;
  const share = (CAR.mass * (front ? CAR.weightOnFront : 1 - CAR.weightOnFront)) / 2;
  const w = 2 * Math.PI * axle.rideFrequency;
  const critical = 2 * share * w;
  const weight = share * G;
  const beam = front ? CAR.beams?.front : CAR.beams?.rear;
  return {
    x: (side * track) / 2, y: wheels.radius - weight / wheels.spring - CAR.centerOfMassHeight, z: front ? FRONT : -REAR,
    steered: front, driven: CAR.drive === 'all' || CAR.drive === (front ? 'front' : 'rear'),
    brakeShare: (front ? CAR.brakes.front : 1 - CAR.brakes.front) / 2, parkingBrake: !front,
    tyre, radius: wheels.radius, width: wheels.width,
    mass: front ? mass.front : mass.rear, inertia: wheels.inertia, tyreSpring: wheels.spring, tyreDamping: wheels.damping,
    carcass: tires.carcass, trail: tires.trail, weight, spring: share * w * w,
    damping: { bump: critical * axle.bump, rebound: critical * axle.rebound, knee: suspension.knee, above: suspension.aboveKnee },
    travel: { up: axle.up, down: axle.down, stop: suspension.stop, rubber: suspension.rubber, metal: suspension.metal },
    // springs that sit closer together than the wheels hold a leaning body less: the difference is a bar that may be less than nothing
    antiRollBar: beam ? axle.antiRollBar - (share * w * w * (1 - beam.springs ** 2)) / 2 : axle.antiRollBar,
    jack: (-side * axle.rollCenter) / (track / 2), antiDive: front ? axle.antiDive : -axle.antiDive,
    toe: ((front ? side : -side) * axle.rollSteer) / (track / 2),
    ...(CAR.rocks ? { envelope: CAR.rocks } : {}), ...(beam ? { beam: { stops: beam.stops } } : {}),
  };
}

/** Extra steering a bend needs, radians per m/s^2: the front tires carry more and run at larger angles than the rear ones. */
export function understeer(CAR: CarNumbers, tyres: Tyres): number {
  const { suspension, steering, tires, wheelbase } = CAR;
  const front = CAR.weightOnFront;
  const [a, b] = [slipAngle(CAR, tyres.front, front), slipAngle(CAR, tyres.rear, 1 - front)];
  return a - b + (tires.trail / wheelbase) * (a / front + b / (1 - front)) // the tires
    + steering.compliance * CAR.mass * front + (suspension.front.rollSteer + suspension.rear.rollSteer) * lean(CAR); // and what gives way
}

/** How far the body leans on its springs, radians per m/s^2 of sideways pull. */
function lean(CAR: CarNumbers): number {
  const { suspension, track, weightOnFront } = CAR;
  const axle = (part: typeof suspension.front, share: number, width: number) =>
    ((CAR.mass * share * (2 * Math.PI * part.rideFrequency) ** 2) / 4 + part.antiRollBar) * width * width;
  const stiffness = axle(suspension.front, weightOnFront, track.front) + axle(suspension.rear, 1 - weightOnFront, track.rear);
  const arm = CAR.centerOfMassHeight - suspension.front.rollCenter * weightOnFront - suspension.rear.rollCenter * (1 - weightOnFront);
  return (CAR.mass * arm) / (stiffness - CAR.mass * G * arm);
}

/** Slip angle of an axle that carries this share of the weight, radians per m/s^2 of sideways pull. */
export function slipAngle(CAR: CarNumbers, tyre: Tyre, share: number): number {
  const mass = CAR.mass * share;
  return mass / (2 * tyre.stiffAcross((mass * G) / 2, 'asphalt'));
}

/**
 * Outline of the solid body in the model of a car, in shares of half its width, its height and half its length. `nose` and `tail`: how wide it is seen from above on the way to the
 * end, [across, along]; how high its widest part reaches (`waist`) and how far the lower edge rises at the end (`lift`, metres); and the edges on top of it as [across, up, along].
 */
export interface Hull { nose: End; tail: End; roof: readonly (readonly [number, number, number])[] }
interface End { outline: readonly (readonly [number, number])[]; waist: number; lift: number; edges: readonly (readonly [number, number, number])[] }

/** Corners of the solid body, x, y, z, x, y, z..., standing on y = 0 around the middle. */
export function shell({ size: { width, height, length }, groundClearance: clearance }: CarNumbers, { nose, tail, roof }: Hull): Float32Array {
  const points: number[] = [];
  const add = (across: number, y: number, along: number): void => {
    for (const side of [1, -1]) points.push((side * across * width) / 2, y, (along * length) / 2);
  };
  for (const [end, way] of [[nose, 1], [tail, -1]] as const) {
    for (const [across, along] of end.outline) {
      add(across, clearance + (along > 0.9 ? end.lift : 0), along * way);
      add(across, end.waist * height, along * way);
    }
    for (const [across, up, along] of end.edges) add(across, up * height, along * way);
  }
  for (const [across, up, along] of roof) add(across, up * height, along);
  return new Float32Array(points);
}
