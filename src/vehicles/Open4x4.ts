/** The open 4x4: short and high, without a roof, on two beam axles that both have a locker. Its numbers are in config/physics.ts under `open4x4`. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { carPlan, createCar, type Car, type CarKind } from './Car';
import type { ModelPlan } from './checkModel';
import { solid } from './offroad/solidParts';
import type { VehicleContext } from './Vehicle';

const SKID = { friction: PHYSICS.open4x4.offroad.skidPlates };

export const OPEN_4X4: CarKind = {
  id: 'open4x4', name: 'Tarnwick Surfbird', numbers: PHYSICS.open4x4, gauges: 'open4x4', engine: 'open4x4', open: true,
  hull: [
    solid([[1.7, 0.86, 0.98, 1.13], [0.68, 0.88, 0.98, 1.17], [-1.9, 0.9, 0.98, 1.1]]),
    solid([[1.95, 0.7, 0.56, 0.73], [1.76, 0.86, 0.6, 1.0]]),
    solid([[0.7, 0.84, 0.575, 1.0], [-0.68, 0.84, 0.575, 1.0]]),
    solid([[-1.76, 0.88, 0.7, 1.08], [-1.934, 0.8, 0.72, 1.05]]),
    solid([[0.68, 0.72, 1.15, 1.18], [0.4, 0.7, 1.15, 1.72]]),
    solid([[-0.7, 0.74, 1.0, 1.1], [-0.4, 0.7, 1.7, 1.87], [-0.56, 0.7, 1.7, 1.87]]),
    solid([[-1.93, 0.4, 0.68, 1.48], [-2.26, 0.36, 0.72, 1.44]]),
    solid([[1.8, 0.38, 0.56, 0.8], [1.15, 0.38, 0.31, 0.8], [0.6, 0.5, 0.29, 0.8], [-0.75, 0.5, 0.29, 0.8], [-1.7, 0.38, 0.52, 0.8]], SKID),
  ],
};

export const open4x4Plan = (): ModelPlan => carPlan(OPEN_4X4);
export const createOpen4x4 = (physics: PhysicsWorld, ctx: VehicleContext): Promise<Car> => createCar(physics, ctx, OPEN_4X4);
