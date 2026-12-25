/**
 * The fifth wheel as one sees it: the plate on the tractor tips forwards and backwards with the trailer that lies on it. Without a
 * trailer its ramps hang down behind, ready for the next one. How it holds the trailer is worked out in parts/Hitch.ts.
 */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';
import { Turning } from './Turning';

/** The plate tips about a line across the tractor, straight under the kingpin, so far below its top, metres. */
const PIVOT = 0.085;
/** How far the ramps hang down when nothing lies on the plate, radians: 11 degrees. */
const HANGS = 0.19;
/** The front edge of a trailer presses the plate level on the last stretch before it is over the pivot, metres. */
const PRESSED = 0.3;

export class FifthWheel {
  private readonly plate: Turning | null = null;

  /** A model without a `fifth_wheel` is left as it is. */
  constructor(model: THREE.Object3D) {
    const plate = model.getObjectByName('fifth_wheel');
    if (!plate) return;
    model.attach(plate); // whatever it hangs on in the model, that may be turned
    this.plate = new Turning(plate, { at: new THREE.Vector3(0, PHYSICS.truck.fifthWheel.height - PIVOT, 0), along: new THREE.Vector3(1, 0, 0) });
  }

  /** Tips the plate. `away` is how far the kingpin is from its place in the plate, metres: 0 when the trailer is coupled. */
  show(tractor: THREE.Object3D, trailer: THREE.Object3D, away: number): void {
    if (!this.plate) return;
    // the plate can only tip about the axis across the tractor, however the trailer is turned
    up.set(0, 1, 0).applyQuaternion(trailer.quaternion).applyQuaternion(turn.copy(tractor.quaternion).invert());
    const lies = clamp((PHYSICS.trailer.kingpin + PRESSED - away) / PRESSED, 0, 1);
    this.plate.turn(lerp(-HANGS, Math.atan2(up.z, up.y), lies));
  }
}

const up = new THREE.Vector3();
const turn = new THREE.Quaternion();
