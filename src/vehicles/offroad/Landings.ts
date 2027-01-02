/**
 * When a wheel of a 4x4 comes down off a rock or a ledge, or runs up against one: all at once it carries far more than it did a moment ago. One hears that (sound/voices/Bumps.ts), and a gamepad lets one
 * feel it (input/Vibration.ts).
 */
import { LANDS } from '../../config/trailSounds';
import { ROUGH } from '../../config/voices';
import type { Vehicle } from '../Vehicle';

export class Landings {
  /** The 4x4 whose wheels these are: what each has carried lately, newtons, and how long ago it came down, seconds. */
  private of: Vehicle | null = null;
  private readonly carries = new Float32Array(4);
  private readonly since = new Float32Array(4);

  /** Once per frame. How much more the one carries that comes down hardest, newtons, or 0 if none does. */
  look(vehicle: Vehicle, dt: number): number {
    const { carries, since } = this;
    const { tyres } = vehicle;
    if (vehicle !== this.of) {
      this.of = vehicle;
      for (let k = 0; k < carries.length; k++) carries[k] = tyres[k]!.load;
    }
    const follows = 1 - Math.exp(-dt / LANDS.lately);
    let hardest = 0;
    for (let k = 0; k < carries.length; k++) {
      const { touching, load, surface } = tyres[k]!;
      const now = touching ? load : 0;
      const more = now - carries[k]!;
      carries[k]! += more * follows;
      since[k]! += dt;
      if (more < LANDS.least || since[k]! < LANDS.again || !ROUGH.inside[surface]) continue;
      since[k] = 0;
      hardest = Math.max(hardest, more);
    }
    return hardest;
  }

  /** It has been put down somewhere else. */
  forget(): void {
    this.of = null;
  }
}
