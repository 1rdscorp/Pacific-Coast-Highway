/** The supercar: twelve cylinders behind the driver, who sits in the middle. Its numbers are in config/physics.ts under `supercar`. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { carPlan, createCar, type Car, type CarKind } from './Car';
import type { Hull } from './carSpec';
import type { ModelPlan } from './checkModel';
import type { VehicleContext } from './Vehicle';

export const SUPERCAR: CarKind & { hull: Hull } = {
  id: 'supercar', name: 'Lindenmoor Pratincole', numbers: PHYSICS.supercar, gauges: 'supercar', engine: 'supercar',
  hull: {
    nose: { outline: [[1, 0.6], [0.95, 0.78], [0.84, 0.89], [0.62, 0.965], [0.28, 1]], waist: 0.44, lift: 0.04, edges: [[0.92, 0.66, 0.6], [0.7, 0.55, 0.9]] },
    tail: { outline: [[1, 0.66], [0.97, 0.88], [0.9, 0.95], [0.7, 0.985], [0.35, 1]], waist: 0.55, lift: 0.08, edges: [[0.96, 0.74, 0.6], [0.88, 0.76, 0.92], [0.55, 0.77, 0.995]] },
    roof: [[0.55, 0.92, 0.42], [0.4, 0.97, 0.36], [0.42, 1, 0.1], [0.6, 0.93, -0.15], [0.35, 0.95, -0.4]],
  },
};

export const supercarPlan = (): ModelPlan => carPlan(SUPERCAR);
export const createSupercar = (physics: PhysicsWorld, ctx: VehicleContext): Promise<Car> => createCar(physics, ctx, SUPERCAR);
