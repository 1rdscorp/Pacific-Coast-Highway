/** Works out what the parts of the truck and its trailer need from the numbers in config/physics.ts. */
import { Vector3 } from 'three';
import { PHYSICS } from '../config/physics';
import { Tyre, type TyreNumbers } from './parts/Tyre';
import type { WheelSpec } from './parts/Wheel';

const { truck: TRUCK, trailer: TRAILER } = PHYSICS;
const G = PHYSICS.world.gravity;
export type LoadName = keyof typeof TRAILER.loads;

/** Metres from the tractor's centre of mass forward to its front axle, and back to the middle between its rear axles. */
export const FRONT = TRUCK.wheelbase * (1 - TRUCK.weightOnFront);
export const REAR = TRUCK.wheelbase * TRUCK.weightOnFront;
/** Where the kingpin sits in the plate, from the tractor's centre of mass. */
export const PLATE = new Vector3(0, TRUCK.fifthWheel.height - TRUCK.centerOfMassHeight, TRUCK.fifthWheel.ahead - REAR);

/** The same place from the trailer's centre of mass. */
export function kingpin(load: LoadName): Vector3 {
  const { onKingpin, centerOfMassHeight } = TRAILER.loads[load];
  return new Vector3(0, TRUCK.fifthWheel.height - centerOfMassHeight, TRAILER.wheelbase * (1 - onKingpin));
}

/** Newtons that the trailer rests on the tractor with. */
export const onPlate = (load: LoadName): number => TRAILER.loads[load].mass * TRAILER.loads[load].onKingpin * G;

/** What one end of a rear axle of the tractor carries on the road, newtons: with a trailer that presses on the plate this hard, or 0 without. */
export function driveWeight(plate: number): number {
  const { mass, weightOnFront, fifthWheel, wheelbase } = TRUCK;
  return (mass * (1 - weightOnFront) * G + plate * (1 - fifthWheel.ahead / wheelbase)) / 4;
}

/** The rubber of a front tyre, of two trailer tyres side by side, and of two drive tyres, whose lugs grip a little less. */
const { tires } = TRUCK;
const single = new Tyre(tires);
const two: TyreNumbers = { ...tires, nominalLoad: 2 * tires.nominalLoad };
const less = ({ across, along }: { across: number; along: number }, share: number) => ({ across: across * share, along: along * share });
const rib = new Tyre(two);
const lug = new Tyre({ ...two, grip: less(two.grip, tires.drive.grip), stiffness: less(two.stiffness, tires.drive.stiffness) });

type Axle = typeof TRUCK.suspension.rear & { stiffens?: { beyond: number; rollStiffness: number } };

interface Place { z: number; track: number; side: 1 | -1; weight: number; mass: number; inertia: number; suspension: Axle; dual: boolean }

function wheel({ z, track, side, weight, mass, inertia, suspension, dual }: Place, more: Pick<WheelSpec, 'steered' | 'driven' | 'air'>): WheelSpec {
  const { wheels, centerOfMassHeight } = TRUCK;
  const { knee, aboveKnee, stop, rubber, metal, air } = TRUCK.suspension;
  const tyres = dual ? 2 : 1;
  const tyreSpring = (more.steered ? wheels.spring.front : wheels.spring.rear) * tyres;
  /** Air springs that carry less than usual are softer. */
  const fullness = more.air ? (weight + air.outside) / (air.usual + air.outside) : 1;
  const { stiffens } = suspension;
  return {
    ...more, x: (side * track) / 2, y: wheels.radius - weight / tyreSpring - centerOfMassHeight, z,
    tyre: !dual ? single : more.driven ? lug : rib, radius: wheels.radius, width: wheels.width, ...(dual ? { dual: wheels.dual } : {}),
    mass, inertia, tyreSpring, tyreDamping: wheels.damping * tyres,
    carcass: { along: tires.carcass.along * tyres, across: tires.carcass.across * tyres }, trail: tires.trail, easier: tires.easier,
    weight, spring: suspension.spring * fullness,
    damping: { bump: suspension.bump, rebound: suspension.rebound, knee, above: aboveKnee },
    travel: { up: suspension.up, down: suspension.down, stop, rubber, metal },
    // Real springs sit closer together than the wheels, and links and bars twist: what both springs do at the wheels is taken off
    // the stiffness that was measured, and the rest is a bar, which may be less than nothing.
    antiRollBar: suspension.rollStiffness / track ** 2 - suspension.spring / 2, rollDamping: (suspension.rollDamping / track ** 2) * fullness,
    ...(stiffens ? { stiffens: { from: stiffens.beyond * track, more: (stiffens.rollStiffness - suspension.rollStiffness) / track ** 2 } } : {}),
    jack: (-side * suspension.rollCenter) / (track / 2), antiDive: suspension.antiDive,
    // a leaning body turns the front axle out of the bend and the others into it
    toe: ((more.steered ? side : -side) * suspension.rollSteer) / (track / 2),
  };
}

/** Left and right front wheel, then the pairs of the first and the second rear axle, each left and right. */
export function tractorWheels(load: LoadName): WheelSpec[] {
  const { mass, weightOnFront, fifthWheel, wheelbase, tandem, track, wheels, suspension } = TRUCK;
  const plate = onPlate(load);
  const front = (mass * weightOnFront * G + (plate * fifthWheel.ahead) / wheelbase) / 2;
  const specs = ([1, -1] as const).map((side) => wheel(
    { z: FRONT, track: track.front, side, weight: front, mass: wheels.mass.front, inertia: wheels.inertia.front, suspension: suspension.front, dual: false },
    { steered: true, driven: false },
  ));
  for (const end of [1, -1] as const) {
    for (const side of [1, -1] as const) {
      specs.push(wheel(
        { z: (end * tandem) / 2 - REAR, track: track.rear, side, weight: driveWeight(plate), mass: wheels.mass.rear, inertia: wheels.inertia.rear, suspension: suspension.rear, dual: true },
        { steered: false, driven: true, air: suspension.air },
      ));
    }
  }
  return specs;
}

/** The pairs of the trailer's first and second axle, each left and right. */
export function trailerWheels(load: LoadName): WheelSpec[] {
  const { wheelbase, tandem, track, wheels, suspension, loads } = TRAILER;
  const { mass, onKingpin, centerOfMassHeight } = loads[load];
  const weight = (mass * (1 - onKingpin) * G) / 4;
  return ([1, -1] as const).flatMap((end) => ([1, -1] as const).map((side) => {
    const spec = wheel(
      { z: (end * tandem) / 2 - wheelbase * onKingpin, track, side, weight, mass: wheels.mass, inertia: wheels.inertia, suspension, dual: true },
      { steered: false, driven: false, air: TRUCK.suspension.air },
    );
    return { ...spec, y: spec.y + TRUCK.centerOfMassHeight - centerOfMassHeight };
  }));
}

/** Slip angle of an axle group that carries this weight on this many wheels, radians per m/s^2 of sideways pull. */
const slipAngle = (weight: number, on: number, tyre: Tyre): number => weight / G / (on * tyre.stiffAcross(weight / on, 'asphalt'));

/** How the tractor turns with this load: extra steering it needs, radians per m/s^2 of sideways pull, and the angle of its rear axles. */
export function turning(load: LoadName): { understeer: number; rearSlip: number } {
  const [front, rear] = [2 * tractorWheels(load)[0]!.weight, 4 * driveWeight(onPlate(load))];
  const [a, b] = [slipAngle(front, 2, single), slipAngle(rear, 4, lug)];
  return { understeer: a - b + (TRUCK.steering.compliance * front) / G, rearSlip: b };
}

/** Corners of a box with its upright edges cut off, so that nothing catches on them: x, y, z, x, y, z... */
export function block(width: number, y0: number, y1: number, z0: number, z1: number, cut: number): number[] {
  const points: number[] = [];
  for (const [x, z] of [[width / 2, z0 + cut], [width / 2 - cut, z0], [width / 2 - cut, z1], [width / 2, z1 - cut]] as const) {
    for (const side of [1, -1]) for (const y of [y0, y1]) points.push(side * x, y, z);
  }
  return points;
}

/** The solid parts of the tractor, standing on y = 0 under the kingpin: hood, cab with sleeper, and the frame with the wheels. */
export function tractorShells(): Float32Array[] {
  const { size: { width, height }, bodywork, wheelbase, fifthWheel } = TRUCK;
  const { clearance, hood, frameTop, panels } = bodywork;
  const axle = wheelbase - fifthWheel.ahead;
  const [nose, glass, back, end] = [axle + bodywork.nose, axle - bodywork.windshield, axle - bodywork.cabBack, axle - bodywork.end];
  return [
    // the hood narrows and falls towards the front, above fenders as wide as the cab
    [...block(width, clearance, 1.15, glass, nose, 0.4), ...block(width * 0.7, 1.15, 1.6, glass, nose - 0.1, 0.25), ...block(width * 0.75, 1.6, hood, glass, glass + 0.6, 0.1)],
    // the roof rises from the windshield to the back of the sleeper
    [...block(panels.width, clearance, panels.top, back, glass - 0.3, 0.1), ...block(width, clearance, 2.7, back, glass - 1.2, 0.12), ...block(width * 0.86, clearance, 2.1, back, glass, 0.12), ...block(width * 0.9, 2.7, height, back, back + 0.8, 0.1), ...block(width * 0.8, 2.7, 3.3, back, glass - 1, 0.1)],
    // the end of the frame slopes down, so that the trailer can tip on its plate
    [...block(width, clearance, frameTop, -1, back + 0.1, 0.12), ...block(width, clearance, 0.74, end, back + 0.1, 0.12)],
  ].map((points) => new Float32Array(points));
}

/** The solid parts of the trailer, standing on y = 0 under the kingpin: the van, and its axles with the wheels and the bar at the back. */
export function trailerShells(): Float32Array[] {
  const { size, kingpin: setback, floor, clearance, wheelbase, tandem } = TRAILER;
  const { width, height, length } = size;
  const reach = tandem / 2 + TRUCK.wheels.radius;
  return [
    block(width, floor, height, setback - length, setback, 0.06),
    block(width * 0.98, clearance, floor, -wheelbase - reach, -wheelbase + reach, 0.12),
    block(width * 0.9, clearance + 0.1, floor, setback - length + 0.1, setback - length + 0.4, 0.05),
  ].map((points) => new Float32Array(points));
}
