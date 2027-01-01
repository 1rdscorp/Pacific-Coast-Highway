/** The mid-size sedan. Its numbers are in config/physics.ts under `sedan`. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { carPlan, createCar, type Car, type CarKind } from './Car';
import type { Hull } from './carSpec';
import type { ModelPlan } from './checkModel';
import type { VehicleContext } from './Vehicle';

export const SEDAN: CarKind & { hull: Hull } = {
  id: 'sedan', name: 'Dovemont Whimbrel', numbers: PHYSICS.sedan, gauges: 'car', engine: 'sedan',
  hull: {
    nose: { outline: [[1, 0.62], [0.97, 0.79], [0.86, 0.9], [0.68, 0.962], [0.3, 1]], waist: 0.45, lift: 0.04, edges: [[0.93, 0.64, 0.6], [0.76, 0.55, 0.93]] },
    tail: { outline: [[1, 0.64], [0.95, 0.9], [0.87, 0.95], [0.7, 0.982], [0.35, 1]], waist: 0.5, lift: 0.05, edges: [[0.96, 0.63, 0.6], [0.94, 0.64, 0.85], [0.7, 0.735, 0.955]] },
    roof: [[0.74, 0.9, 0.05], [0.55, 0.96, 0.12], [0.5, 1, -0.17], [0.77, 0.87, -0.42], [0.55, 0.985, -0.44]],
  },
};

export type Sedan = Car;
export const sedanPlan = (): ModelPlan => carPlan(SEDAN);
export const createSedan = (physics: PhysicsWorld, ctx: VehicleContext): Promise<Car> => createCar(physics, ctx, SEDAN);
