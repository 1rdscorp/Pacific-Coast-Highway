/**
 * Decides whether the instruments are drawn on the screen: speed and gears, the truck's gauges and the warning lamps. In most views they
 * are. From the driver's seat they go away as soon as the dashboard itself can be read. The player can switch them on or off everywhere.
 */
import * as THREE from 'three';
import type { CameraMode } from '../cameras/CameraRig';
import { latch } from '../ui/steady';
import type { Vehicle } from '../vehicles/Vehicle';

/**
 * The speedometer can be read when its needle is at least so long on the page from tip to tail, pixels, and until it is shorter than the second
 * number. Needles are about 7 cm long, so a figure of 1 cm on the dial is then 8 pixels high.
 */
const LEGIBLE = { on: 55, off: 51 };

export class DisplaySwitch {
  /** What the player has asked for, or null to leave it to the game. */
  private wish: boolean | null = null;
  /** What the game would do by itself, as of the last update. */
  private useful = true;
  private legible = false;
  /** Sees the dashboard from where the driver's eyes are at rest. Whoever turns round for a moment still knows where the speedometer is. */
  private readonly eyes = new THREE.PerspectiveCamera();

  /** Call at every frame, once the camera is in its place. `height` is that of the view on the page, pixels. */
  update(vehicle: Vehicle, view: CameraMode, camera: THREE.PerspectiveCamera, height: number): boolean {
    if (view === 'seat') {
      const { object, views, cockpit } = vehicle;
      this.eyes.position.copy(views.driver).applyQuaternion(object.quaternion).add(object.position);
      this.eyes.projectionMatrix.copy(camera.projectionMatrix);
      this.legible = latch(cockpit?.pixels(this.eyes, height) ?? 0, this.legible, LEGIBLE);
    }
    this.useful = view !== 'seat' || !this.legible;
    return this.wish ?? this.useful;
  }

  /** The player wants the opposite of what there is now. If that is what the game would do anyway, it decides again. */
  press(): boolean {
    const now = !(this.wish ?? this.useful);
    this.wish = now === this.useful ? null : now;
    return now;
  }
}
