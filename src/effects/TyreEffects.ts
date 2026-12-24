/** What the tyres leave behind: dark marks where they slide, dust from loose ground, a little smoke. */
import { PHYSICS } from '../config/physics';
import type { Vehicle } from '../vehicles/Vehicle';
import type { WorldContext } from '../world/context';
import { Dust } from './Dust';
import { SkidMarks } from './SkidMarks';

export class TyreEffects {
  readonly marks: SkidMarks;
  readonly dust: Dust;
  private vehicle: Vehicle | null = null;

  constructor(ctx: WorldContext) {
    this.marks = new SkidMarks(ctx);
    this.dust = new Dust(ctx);
  }

  /** Once per frame, after the vehicle has been moved. `dt` is 0 while the game is paused. */
  update(vehicle: Vehicle, dt: number): void {
    if (vehicle !== this.vehicle) this.jump();
    this.vehicle = vehicle;
    if (dt <= 0) return;
    this.marks.update(vehicle.tyres);
    this.dust.update(vehicle, Math.min(dt, PHYSICS.world.maxFrameSeconds)); // longer frames play in slow motion
  }

  /** The vehicle has been put somewhere else: no mark may join the two places. */
  jump(): void {
    this.marks.lift();
    this.dust.jump();
  }

  dispose(): void {
    this.marks.dispose();
    this.dust.dispose();
  }
}
