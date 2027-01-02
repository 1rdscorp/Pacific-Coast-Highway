/** The open 4x4: short and high, without a roof, on two beam axles that both have a locker. Its numbers are in config/physics.ts under `open4x4`. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { box } from './boxes';
import { carPlan, createCar, type Car, type CarKind } from './Car';
import type { ModelPlan } from './checkModel';
import { housing, solid } from './offroad/solidParts';
import type { VehicleContext } from './Vehicle';

/** Skid plates, and the rails under the sills. */
const STEEL = { steel: true };

export const OPEN_4X4: CarKind = {
  id: 'open4x4', name: 'Tarnwick Surfbird', numbers: PHYSICS.open4x4, gauges: 'open4x4', engine: 'open4x4', open: true,
  // in other cars the driver sees only the mirror inside while he looks ahead. Here the one on his door is in sight as well, all the time, and they take turns
  mirrorsAtOnce: 1,
  hull: [
    // the fenders and the hood above the front wheels; the nose; the front bumper with its hooks
    solid([[1.76, 0.88, 0.97, 1.13], [0.66, 0.9, 0.97, 1.19], [0.42, 0.87, 0.97, 1.12]]),
    solid([[1.82, 0.8, 0.64, 1.09], [1.71, 0.88, 0.64, 1.12], [1.52, 0.89, 0.94, 1.12]]),
    solid([[2.0, 0.58, 0.56, 0.72], [1.94, 0.62, 0.56, 0.73], [1.74, 0.93, 0.6, 0.73]]),
    // the tub between the wheels, and the tubes beside its sills
    solid([[0.94, 0.9, 0.94, 1.05], [0.71, 0.89, 0.5, 1.05], [-0.71, 0.89, 0.5, 1.05], [-0.94, 0.9, 0.94, 1.05]]),
    solid([[0.7, 0.91, 0.395, 0.52], [-0.7, 0.91, 0.395, 0.52]], STEEL),
    // above the rear wheels; the tail; the rear bumper
    solid([[-0.6, 0.89, 0.92, 1.1], [-1.8, 0.89, 0.92, 1.14]]),
    solid([[-1.52, 0.89, 0.94, 1.12], [-1.72, 0.88, 0.6, 1.13], [-1.93, 0.84, 0.64, 1.1]]),
    solid([[-1.78, 0.9, 0.55, 0.64], [-1.99, 0.76, 0.5, 0.64], [-2.09, 0.5, 0.5, 0.64]]),
    // the windshield, the roof edge, and from the hoop down to the corners at the back
    solid([[0.7, 0.76, 1.14, 1.2], [0.36, 0.71, 1.14, 1.74]]),
    solid([[0.42, 0.7, 1.68, 1.76], [-0.42, 0.7, 1.74, 1.87], [-0.56, 0.7, 1.64, 1.87]]),
    solid([[-0.42, 0.74, 1.05, 1.86], [-0.6, 0.77, 1.05, 1.62], [-1.7, 0.82, 1.05, 1.14]]),
    solid([[-1.93, 0.42, 0.9, 1.26], [-2.26, 0.42, 0.9, 1.26], [-1.93, 0.2, 0.67, 1.5], [-2.26, 0.2, 0.67, 1.5]]), // the spare wheel
    solid([[1.76, 0.46, 0.6, 0.8], [0.9, 0.46, 0.48, 0.8], [-0.9, 0.46, 0.48, 0.8], [-1.9, 0.46, 0.58, 0.8]]), // the frame, where it goes up over the axles
    // plates of steel: below the engine and the gears, in front of the axle, and behind the rear one
    solid([[1.0, 0.34, 0.41, 0.75], [0.72, 0.34, 0.3, 0.75], [-0.42, 0.34, 0.29, 0.75], [-0.64, 0.34, 0.4, 0.75]], STEEL),
    solid([[1.9, 0.34, 0.56, 0.72], [1.56, 0.34, 0.47, 0.74]], STEEL),
    solid([[-1.6, 0.35, 0.56, 0.74], [-1.68, 0.35, 0.5, 0.74], [-1.85, 0.35, 0.51, 0.74], [-1.92, 0.35, 0.56, 0.74]], STEEL),
    // the differentials, which hang lowest
    housing('front', { ahead: 1.23, hub: 0.399, low: 0.274, aside: 0.25 }),
    housing('rear', { ahead: -1.23, hub: 0.4, low: 0.274 }),
  ],
  // the upper one reaches from the windshield over the seats to the end of the spare wheel: no sign and no dust lands on the driver
  boxes: [box(1.8, [0.56, 1.13], [-1.95, 1.93]), box(1.44, [0.7, 1.82], [-2.27, 0.6])],
};

export const open4x4Plan = (): ModelPlan => carPlan(OPEN_4X4);
export const createOpen4x4 = (physics: PhysicsWorld, ctx: VehicleContext): Promise<Car> => createCar(physics, ctx, OPEN_4X4);
