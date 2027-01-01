/**
 * Fixed to the vehicle just ahead of the windscreen, so it feels every bump and lean. Only in a 4x4, which rocks much more on a trail, the horizon stays as calm as for the driver. From there one cannot look back, so looking back
 * shows what a camera over the rear bumper sees: of the car, of the trailer, or of the tractor without one, whose plate it shows then.
 */
import * as THREE from 'three';
import type { Vehicle, VehicleBody } from '../vehicles/Vehicle';
import { CalmEyes } from './CalmEyes';
import { Glance } from './Glance';
import { MouseLook } from './MouseLook';
import type { Wish } from './Wish';

/** Radians the view tips down from straight ahead, unless the vehicle wants it otherwise. */
const TIP = 0.045;
/** The most that stick and keys turn the view: to the side, up and down, radians. */
const GLANCE = { aside: 1.3, up: 0.4, down: 0.5 };
/**
 * The camera at the back: this share of the way up from the road to the roof, so far behind the rear wall, metres, and how far it looks down,
 * radians. Of a tractor alone one wants to see the plate, which is right below.
 */
const TAIL = { up: 0.78, behind: 0.06, down: 0.32, downToPlate: 0.5 };

export class HoodCamera {
  private readonly look = new MouseLook(2.6, -0.6, 0.6);
  private readonly glance = new Glance();
  private readonly eyes = new CalmEyes();
  /** Where the camera at the back is. */
  private readonly tail = new THREE.Vector3();

  update(camera: THREE.PerspectiveCamera, dt: number, vehicle: Vehicle, wish: Wish, jump: boolean): void {
    const { views, bodies, dash } = vehicle;
    if (jump) this.look.reset();
    this.look.update(dt, wish, vehicle.speed);
    this.glance.update(dt, wish, jump);
    const yaw = this.look.yaw + this.glance.yaw(GLANCE.aside);
    const pitch = this.look.pitch + this.glance.pitch(GLANCE.down, GLANCE.up);
    const trailer = dash.truck?.trailer !== 'off' && bodies[1];
    const last = wish.back ? trailer || bodies[0]! : null;
    const { object } = last ?? vehicle;
    const from = last ? this.tail.set(0, height(last) * TAIL.up - last.restHeight, wall(last) - TAIL.behind) : views.hood;
    camera.position.copy(from).applyQuaternion(object.quaternion).add(object.position);
    // cameras look along their -z, vehicles drive along +z: hence the half turn, but not for looking back
    const down = !last ? views.hoodDown ?? TIP : dash.truck && !trailer ? TAIL.downToPlate : TAIL.down;
    turn.setFromEuler(angles.set(-down - pitch, (last ? 0 : Math.PI) + yaw, 0, 'YXZ'));
    camera.quaternion.copy(object.quaternion);
    if (dash.offroad) {
      if (dt > 0 || jump) this.eyes.update(dt, vehicle, jump);
      camera.quaternion.multiply(this.eyes.turn);
    }
    camera.quaternion.multiply(turn);
  }
}

/** From the road to the roof, metres. */
const height = (b: VehicleBody): number => b.middle.y + b.height / 2 + b.restHeight;

/** Where the rear wall is at that height. The frame of a tractor reaches further back, but lower down. */
function wall(b: VehicleBody): number {
  const at = height(b) * TAIL.up - b.restHeight;
  const high = (b.parts ?? []).filter((p) => p.y + p.height / 2 > at && p.width > b.width / 2);
  return high.length ? Math.min(...high.map((p) => p.z - p.length / 2)) : b.middle.z - b.length / 2;
}

const angles = new THREE.Euler();
const turn = new THREE.Quaternion();
