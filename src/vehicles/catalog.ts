/** The vehicles that a player can choose. */
import { PHYSICS } from '../config/physics';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { createOpen4x4 } from './Open4x4';
import { createSedan } from './Sedan';
import { createSupercar } from './Supercar';
import { createSuv } from './Suv';
import { createTruck } from './Truck';
import type { LoadName } from './truckSpec';
import type { Vehicle, VehicleContext } from './Vehicle';

export type VehicleId = 'car' | 'supercar' | 'suv' | 'open4x4' | 'truck-empty' | 'truck-full';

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
export const is4x4 = (vehicle: VehicleId): boolean => vehicle === 'suv' || vehicle === 'open4x4';

export const VEHICLES: readonly VehicleChoice[] = [
  { id: 'car', name: 'Car', note: 'Sedan', models: ['sedan'], create: createSedan },
  { id: 'supercar', name: 'Supercar', note: 'V12', models: ['supercar'], create: createSupercar },
  { id: 'suv', name: 'SUV', note: '4x4 with a V6', models: ['suv'], create: createSuv },
  { id: 'open4x4', name: 'Open 4x4', note: 'Short, no roof', models: ['open4x4'], create: createOpen4x4 },
  truck('empty'),
  truck('full'),
];
