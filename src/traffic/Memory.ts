/** What somebody did in the last three seconds. Whoever drives behind only knows what was a moment ago: that is how long people take to react. */
import { TRAFFIC } from '../config/traffic';
import { clamp } from '../core/math';

const KEPT = 32;

/** Somebody or something that is in front: where its near end is along the lane of the one who looks, metres, how fast it goes that way, m/s, and how that changes, m/s^2. */
export interface Leader {
  readonly rear: number;
  readonly speed: number;
  readonly accel: number;
  readonly memory: Memory;
}

export class Memory {
  /** What was last asked for with `recall`. */
  rear = 0;
  speed = 0;
  accel = 0;
  private readonly rears = new Float64Array(KEPT);
  private readonly speeds = new Float32Array(KEPT);
  private readonly accels = new Float32Array(KEPT);
  private now = 0;

  /** Ten times a second. */
  add({ rear, speed, accel }: Omit<Leader, 'memory'>): void {
    this.now = (this.now + 1) % KEPT;
    this.rears[this.now] = rear;
    this.speeds[this.now] = speed;
    this.accels[this.now] = accel;
  }

  /** As if it had gone on like this for long. */
  settle({ rear, speed }: Omit<Leader, 'memory'>): void {
    for (let k = 0; k < KEPT; k++) this.rears[(this.now - k + KEPT) % KEPT] = rear - speed * k * TRAFFIC.think;
    this.speeds.fill(speed);
    this.accels.fill(0);
  }

  /** Where one takes it to be who last looked so many seconds ago, and thinks that it went on like that. Good until the next call. */
  recall(ago: number): this {
    const k = (this.now - clamp(Math.round(ago / TRAFFIC.think), 0, KEPT - 1) + KEPT) % KEPT;
    this.speed = this.speeds[k]!;
    this.accel = this.accels[k]!;
    this.rear = this.rears[k]! + this.speed * ago;
    return this;
  }
}
