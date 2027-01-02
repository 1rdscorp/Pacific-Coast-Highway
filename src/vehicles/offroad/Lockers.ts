/**
 * The lockers: each makes both wheels of an axle turn as one, so that a wheel in the air cannot take all the turning away from the one that still stands on rock.
 *
 * They work in the low range only. The teeth find each other when both wheels turn nearly alike, so a wheel that spins has to come to rest first; until then the lamp blinks. Driven too fast they let
 * go, and come back in when it is slow again.
 */
import { PHYSICS } from '../../config/physics';
import { MPS_TO_MPH } from '../../core/math';
import type { Driveline } from '../parts/Driveline';
import type { OffroadDash } from '../Vehicle';

export interface LockerNumbers {
  /** How many axles have one: 1 is the rear axle, 2 both. */
  axles: 1 | 2;
  /** They go in below this speed, and let go above the other one, m/s. */
  below: number;
  letGo: number;
  /** Anti-lock brakes go on working while an axle is locked. */
  antiLock: boolean;
}

const { seconds } = PHYSICS.offroad.lockers;

export class Lockers {
  /** So many axles are to be locked: the rear one first. */
  wanted = 0;
  /** Driven too fast, they have let go until it is slow again. */
  private paused = false;
  /** Seconds until the motor that pushes them in has done its work. */
  private pushes = 0;
  private in = 0;

  constructor(private readonly n: LockerNumbers, private readonly driveline: Driveline, private readonly dash: Pick<OffroadDash, 'rearLocked' | 'frontLocked' | 'locking'>, private readonly meshes: () => void) {}

  /** The next one in the row: open, rear, rear and front, open again. Returns what the player is told. */
  next(speed: number, low: boolean): string {
    const { n } = this;
    if (!low) return 'Lockers work only in 4L: {driveMode}';
    const more = this.wanted < n.axles;
    if (more && Math.abs(speed) > n.below) return `Too fast for the lockers. Slow down below ${Math.round(n.below * MPS_TO_MPH)} mph.`;
    this.wanted = more ? this.wanted + 1 : 0;
    this.pushes = seconds;
    if (!this.wanted) return n.axles > 1 ? 'Both lockers off' : 'Rear locker off';
    if (this.wanted > 1) return 'Front locker on too: all four wheels turn as one. Steering gets heavy.';
    return `Rear locker on: both rear wheels turn as one${n.axles > 1 ? '. {lockers} again locks the front too.' : ''}`;
  }

  /** Open at once. */
  open(): void {
    this.wanted = this.in = this.pushes = 0;
    this.paused = false;
    this.driveline.unlock();
    this.show();
  }

  /** Once per tick, before the wheels are turned. */
  tick(dt: number, speed: number, low: boolean): void {
    const { n, driveline } = this;
    const v = Math.abs(speed);
    if (!low) this.wanted = 0;
    this.paused = v > n.letGo || (this.paused && v > n.below);
    this.pushes = Math.max(0, this.pushes - dt);
    const on = this.paused ? 0 : this.pushes > 0 ? Math.min(this.in, this.wanted) : this.wanted;
    driveline.lock.rear = on > 0;
    driveline.lock.front = on > 1;
    const { rear, front } = driveline.locked;
    const now = (rear ? 1 : 0) + (front ? 1 : 0);
    if (now !== this.in) {
      this.in = now;
      this.meshes();
    }
    this.show();
  }

  private show(): void {
    const { dash, driveline: { locked }, n } = this;
    dash.rearLocked = locked.rear;
    dash.frontLocked = n.axles > 1 ? locked.front : null;
    dash.locking = locked.rear !== this.wanted > 0 || locked.front !== this.wanted > 1;
  }
}
