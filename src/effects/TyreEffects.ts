/** What the tyres leave behind: dark marks where they slide, dust from loose ground, a little smoke; and in the wet, spray, and tracks in the film of water. */
import { PHYSICS } from '../config/physics';
import type { Vehicle } from '../vehicles/Vehicle';
import type { WorldContext } from '../world/context';
import { Dust } from './Dust';
import { Sheets } from './Sheets';
import { SkidMarks } from './SkidMarks';
import { Spray } from './Spray';
import { WaterTracks } from './WaterTracks';

export class TyreEffects {
  readonly marks: SkidMarks;
  readonly tracks: WaterTracks;
  readonly dust: Dust;
  readonly spray: Spray;
  readonly sheets: Sheets;
  private vehicle: Vehicle | null = null;

  constructor(ctx: WorldContext) {
    this.marks = new SkidMarks(ctx);
    this.tracks = new WaterTracks(ctx);
    this.dust = new Dust(ctx);
    this.spray = new Spray(ctx);
    this.sheets = new Sheets(ctx);
  }

  /** Once per frame, after the vehicle has been moved. `dt` is 0 while the game is paused. */
  update(vehicle: Vehicle, dt: number): void {
    if (vehicle !== this.vehicle) this.jump();
    this.vehicle = vehicle;
    if (dt <= 0) return;
    this.marks.update(vehicle.tyres);
    const passed = Math.min(dt, PHYSICS.world.maxFrameSeconds); // longer frames play in slow motion
    this.tracks.update(vehicle.tyres, dt);
    this.dust.update(vehicle, passed);
    this.spray.update(vehicle, passed);
    this.sheets.update(vehicle, passed);
  }

  /** The vehicle has been put somewhere else: no mark may join the two places. */
  jump(): void {
    this.marks.lift();
    this.tracks.lift();
    this.dust.jump();
    this.spray.jump();
    this.sheets.jump();
  }

  dispose(): void {
    this.marks.dispose();
    this.tracks.dispose();
    this.dust.dispose();
    this.spray.dispose();
    this.sheets.dispose();
  }
}
