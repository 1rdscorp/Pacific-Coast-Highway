/** The vehicles that a player can choose. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { createSedan } from './Sedan';
import { createSupercar } from './Supercar';
import { createTruck } from './Truck';
import type { LoadName } from './truckSpec';
import type { Vehicle, VehicleContext } from './Vehicle';

export type VehicleId = 'car' | 'supercar' | 'truck-empty' | 'truck-full';

export interface VehicleChoice {
  id: VehicleId;
  name: string;
  note: string;
  /** Its files in the model library, so that they can be fetched early. */
  models: string[];
  create(physics: PhysicsWorld, ctx: VehicleContext): Promise<Vehicle>;
}

function truck(load: LoadName): VehicleChoice {
  const pounds = (PHYSICS.truck.mass + PHYSICS.trailer.loads[load].mass) / 0.45359;
  return {
    id: `truck-${load}`, name: `Truck, ${load}`, note: `${(Math.round(pounds / 100) * 100).toLocaleString('en-US')}\u00a0lb`, models: ['tractor', 'trailer'],
    create: (physics, ctx) => createTruck(physics, ctx, load),
  };
}

export const isTruck = (vehicle: VehicleId): boolean => vehicle.startsWith('truck');

export const VEHICLES: readonly VehicleChoice[] = [
  { id: 'car', name: 'Car', note: 'Sedan', models: ['sedan'], create: createSedan },
  { id: 'supercar', name: 'Supercar', note: 'V12', models: ['supercar'], create: createSupercar },
  truck('empty'),
  truck('full'),
];
