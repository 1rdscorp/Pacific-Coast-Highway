/** The SUV: a 4x4 on a frame, with a beam axle behind and a locker in it. Its numbers are in config/physics.ts under `suv`. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { box } from './boxes';
import { carPlan, createCar, type Car, type CarKind } from './Car';
import type { ModelPlan } from './checkModel';
import { housing, solid } from './offroad/solidParts';
import type { VehicleContext } from './Vehicle';

/** Skid plates, and the rails under the sills. */
const STEEL = { steel: true };

export const SUV: CarKind = {
  id: 'suv', name: 'Stavelock Crossbill', numbers: PHYSICS.suv, gauges: 'suv', engine: 'suv',
  hull: [
    solid([[2.18, 0.88, 0.95, 1.12], [0.85, 0.95, 0.95, 1.22], [-2.47, 0.94, 0.95, 1.22]]),
    solid([[0.85, 0.86, 1.2, 1.24], [0.33, 0.86, 1.2, 1.76], [0.05, 0.88, 1.2, 1.84], [-2.05, 0.88, 1.2, 1.84], [-2.25, 0.85, 1.2, 1.76], [-2.43, 0.82, 1.2, 1.5]], { top: 0.84 }),
    solid([[2.32, 0.52, 0.59, 0.79], [2.27, 0.78, 0.57, 0.95], [1.93, 0.92, 0.52, 1.1]]),
    solid([[0.86, 0.93, 0.42, 0.96], [-0.86, 0.93, 0.42, 0.96]], STEEL),
    solid([[-1.62, 0.16, 0.46, 0.7], [-1.75, 0.33, 0.46, 0.7], [-2.22, 0.33, 0.46, 0.7], [-2.38, 0.16, 0.46, 0.7]]), // the spare wheel under its floor
    solid([[-1.9, 0.93, 0.485, 1.1], [-2.3, 0.9, 0.53, 1.1], [-2.55, 0.85, 0.59, 1.05]]),
    solid([[2.2, 0.4, 0.53, 0.8], [1.72, 0.4, 0.31, 0.8], [0.7, 0.5, 0.285, 0.8], [-0.9, 0.5, 0.285, 0.8]], STEEL),
    housing('rear', { ahead: -1.394, hub: 0.379, low: 0.244 }),
  ],
  boxes: [box(1.9, [0.5, 1.22], [-2.54, 2.34]), box(1.6, [0.9, 1.82], [-2.4, 0.6])],
};

export const suvPlan = (): ModelPlan => carPlan(SUV);
export const createSuv = (physics: PhysicsWorld, ctx: VehicleContext): Promise<Car> => createCar(physics, ctx, SUV);
