/**
 * Everything of the traffic that is solid around the player, and what has to be done for it in every physics tick, in this order:
 *
 *   solid.before(vehicle)  vehicle.tick()  [everybody drives on, and `guide` for each body on its path]  solid.tick(dt)  crashes.beforeStep(vehicle)
 *   physics.step()
 *   vehicle.afterStep()  solid.afterStep(dt)  crashes.afterStep(vehicle, dt)
 *
 * Vehicles that are not needed wait here, switched off, until another one of their kind comes near.
 */
import { Vector3 } from 'three';
import type { Wetness } from '../conditions/Wetness';
import { MIX } from '../config/traffic';
import { TRAFFIC_MODELS, type TrafficModelId } from '../config/trafficModels';
import type { Ground } from '../map/Ground';
import type { Vehicle } from '../vehicles/Vehicle';
import type { PhysicsWorld } from './PhysicsWorld';
import { SolidVehicle } from './SolidVehicle';

/** A vehicle that is parked and asleep is woken when something that moves is this near, metres, and for every m/s of its speed one metre more. */
const WAKES = 15;
/** Within this distance bodies are told how fast the player comes closer, metres. */
const SEES = 25;
/** So many of a kind are made while the game loads: one of each, and one more for every 8 percent of all vehicles that are of this kind. */
const SHARE = 0.08;

export class SolidTraffic {
  /** Those that are switched on. */
  readonly vehicles = new Set<SolidVehicle>();
  private readonly waiting = new Map<string, SolidVehicle[]>();

  constructor(private readonly physics: PhysicsWorld, private readonly ground: Pick<Ground, 'sample'>, private readonly wetness: Wetness) {}

  /** Makes as many as will usually be needed. More are made when there are too few. */
  prepare(): void {
    const mix = (Object.entries(MIX) as [TrafficModelId, number][]).filter(([, share]) => share > 0);
    const all = mix.reduce((sum, [, share]) => sum + share, 0);
    for (const [id, share] of mix) {
      const { tows = null } = TRAFFIC_MODELS[id];
      for (let k = 0; k <= Math.floor(share / all / SHARE); k++) this.waitingFor(id, null).push(this.make(id, null));
      if (tows) this.waitingFor(id, tows).push(this.make(id, tows));
    }
  }

  private make(id: TrafficModelId, tows: TrafficModelId | null): SolidVehicle {
    return new SolidVehicle(this.physics, this.ground, this.wetness, id, tows);
  }

  private waitingFor(id: TrafficModelId, tows: TrafficModelId | null): SolidVehicle[] {
    const key = `${id} ${tows ?? ''}`;
    let list = this.waiting.get(key);
    if (!list) this.waiting.set(key, (list = []));
    return list;
  }

  /** One of this kind, with this trailer. It is still switched off, until it is placed. */
  take(id: TrafficModelId, tows: TrafficModelId | null): SolidVehicle {
    const vehicle = this.waitingFor(id, tows).pop() ?? this.make(id, tows);
    this.vehicles.add(vehicle);
    return vehicle;
  }

  /** It is not needed any more. */
  giveBack(vehicle: SolidVehicle): void {
    this.vehicles.delete(vehicle);
    vehicle.onLoose = null;
    vehicle.switchOff();
    if (!vehicle.sound) return vehicle.dispose();
    this.waitingFor(vehicle.id, vehicle.tows).push(vehicle);
  }

  /** Before the player's vehicle works out its tick. */
  before(vehicle: Vehicle): void {
    let near = false;
    for (const { bodies } of this.vehicles) {
      for (const body of bodies) {
        if (body.state === 'off') continue;
        const speed = body.velocity.length();
        for (const { rigid } of vehicle.bodies) {
          if (!rigid.isEnabled()) continue;
          const { x, y, z } = rigid.translation(point);
          gap.set(this.physics.toMapX(x), y, this.physics.toMapZ(z)).sub(body.at);
          const far = gap.length();
          near ||= body.state !== 'resting' && far < WAKES + speed;
          if (far < SEES) body.expect(-gap.divideScalar(far || 1).dot(seen.copy(rigid.linvel(point) as Vector3).sub(body.velocity)));
        }
      }
    }
    if (near) vehicle.disturb();
  }

  tick(dt: number): void {
    for (const vehicle of this.vehicles) vehicle.tick(dt);
  }

  afterStep(dt: number): void {
    for (const vehicle of this.vehicles) vehicle.afterStep(dt);
  }
}

const gap = new Vector3();
const seen = new Vector3();
const point = { x: 0, y: 0, z: 0 };
