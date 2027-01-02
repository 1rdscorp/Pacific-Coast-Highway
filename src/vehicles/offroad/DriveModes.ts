/**
 * The lever of the transfer case: two-wheel drive, all four wheels, or all four through the low range.
 *
 * 4H goes in while driving, as soon as both axles turn alike, and comes out at any speed. The low range is another pair of gears: for that the vehicle has to stand nearly still, and while they change
 * places nothing pulls. The brakes hold it for that second, which in life is the driver's foot.
 */
import { PHYSICS } from '../../config/physics';
import { MPS_TO_MPH } from '../../core/math';
import type { Driveline } from '../parts/Driveline';
import type { Drive, OffroadDash } from '../Vehicle';

export interface DriveModeNumbers {
  /** 4H goes in below this speed, m/s. */
  highBelow: number;
}

const { stands, seconds, shows } = PHYSICS.offroad.transfer;

export class DriveModes {
  /** What the driver has chosen. */
  drive: Drive = '2H';
  /** The brakes have to hold it: nothing else does while the gears of the low range change places. */
  holds = false;
  /** Seconds until they have, and for which the lamp goes on blinking at least. */
  private changes = 0;
  private blinks = 0;
  private in4 = false;

  constructor(private readonly n: DriveModeNumbers, private readonly driveline: Driveline, private readonly dash: Pick<OffroadDash, 'drive' | 'shifting'>, private readonly meshes: () => void) {}

  get low(): boolean {
    return this.drive === '4L';
  }

  /** The next one in the row: 2H, 4H, 4L and 2H again; while driving only to and fro between the first two. Returns what the player is told. */
  next(speed: number): string {
    const v = Math.abs(speed);
    const slow = v < stands;
    if (this.drive === '2H') {
      if (v > this.n.highBelow) return `Too fast for 4H. Slow down below ${Math.round((this.n.highBelow * MPS_TO_MPH) / 5) * 5} mph.`;
      this.choose('4H');
      return '4H: all four wheels pull. For dirt and gravel, not for dry pavement.';
    }
    if (this.drive === '4H') {
      this.choose(slow ? '4L' : '2H');
      return slow ? '4L: low gears, slow and strong. For rocks and steep hills.' : '2H: two-wheel drive. For 4L, stop first.';
    }
    if (!slow) return 'Stop first to leave 4L';
    this.choose('2H');
    return '2H: two-wheel drive, for the road';
  }

  private choose(drive: Drive): void {
    const gears = this.low !== (drive === '4L');
    this.drive = drive;
    this.changes = gears ? seconds : 0;
    this.blinks = drive === '2H' && !gears ? 0 : shows;
    this.holds = gears;
    this.in4 = this.driveline.four;
    this.driveline.range = gears ? 'N' : drive;
    this.show();
  }

  /** At once, as it is when a drive begins. */
  put(drive: Drive): void {
    this.drive = drive;
    this.driveline.put(drive);
    this.changes = this.blinks = 0;
    this.holds = false;
    this.in4 = drive !== '2H';
    this.show();
  }

  /** Once per tick, before the wheels are turned. */
  tick(dt: number): void {
    this.blinks = Math.max(0, this.blinks - dt);
    if (this.changes > 0) {
      this.changes -= dt;
      if (this.changes <= 0) {
        this.driveline.range = this.drive;
        this.holds = false;
        this.meshes();
      }
    } else if (this.driveline.four !== this.in4) {
      this.in4 = this.driveline.four;
      this.meshes();
    }
    this.show();
  }

  private show(): void {
    this.dash.drive = this.drive;
    this.dash.shifting = this.changes > 0 || this.blinks > 0 || this.driveline.four !== (this.drive !== '2H');
  }
}
