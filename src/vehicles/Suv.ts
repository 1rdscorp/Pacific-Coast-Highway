/** The SUV: a 4x4 on a frame, with a beam axle behind and a locker in it. Its numbers are in config/physics.ts under `suv`. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { carPlan, createCar, type Car, type CarKind } from './Car';
import type { ModelPlan } from './checkModel';
import { solid } from './offroad/solidParts';
import type { VehicleContext } from './Vehicle';

const SKID = { friction: PHYSICS.suv.offroad.skidPlates };

export const SUV: CarKind = {
  id: 'suv', name: 'Stavelock Crossbill', numbers: PHYSICS.suv, gauges: 'suv', engine: 'suv',
  hull: [
    solid([[2.15, 0.9, 0.95, 1.13], [0.85, 0.95, 0.95, 1.22], [-2.47, 0.94, 0.95, 1.22]]),
    solid([[0.85, 0.78, 1.2, 1.24], [0.25, 0.78, 1.2, 1.75], [-2.1, 0.78, 1.2, 1.79], [-2.4, 0.78, 1.2, 1.5]], { top: 0.84 }),
    solid([[2.285, 0.78, 0.58, 0.95], [1.93, 0.92, 0.52, 1.1]]),
    solid([[0.86, 0.93, 0.44, 0.96], [-0.86, 0.93, 0.44, 0.96]]),
    solid([[-1.9, 0.93, 0.56, 1.1], [-2.545, 0.85, 0.66, 1.05]]),
    solid([[2.2, 0.4, 0.53, 0.8], [1.72, 0.4, 0.31, 0.8], [0.7, 0.5, 0.285, 0.8], [-0.9, 0.5, 0.285, 0.8]], SKID),
  ],
};

export const suvPlan = (): ModelPlan => carPlan(SUV);
export const createSuv = (physics: PhysicsWorld, ctx: VehicleContext): Promise<Car> => createCar(physics, ctx, SUV);
