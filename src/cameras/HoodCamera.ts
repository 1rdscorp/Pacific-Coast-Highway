/** Fixed to the car just ahead of the windscreen, so it feels every bump and lean. */
import * as THREE from 'three';
import type { Vehicle } from '../vehicles/Vehicle';
import { MouseLook } from './MouseLook';

/** Radians the view tips down from straight ahead, unless the vehicle wants it otherwise. */
const TIP = 0.045;

export class HoodCamera {
  private readonly look = new MouseLook(2.6, -0.6, 0.6);

  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, drag: { dx: number; dy: number; held: boolean }, jump: boolean): void {
    if (jump) this.look.reset();
    this.look.update(dt, drag, vehicle.speed);
    const { object: car, views } = vehicle;
    camera.position.copy(views.hood).applyQuaternion(car.quaternion).add(car.position);
    // cameras look along their -z, cars drive along +z: hence the half turn
    turn.setFromEuler(angles.set(-(views.hoodDown ?? TIP) - this.look.pitch, Math.PI + this.look.yaw, 0, 'YXZ'));
    camera.quaternion.copy(car.quaternion).multiply(turn);
  }
}

const angles = new THREE.Euler();
const turn = new THREE.Quaternion();
