/** Looking around by dragging the mouse: the view follows the drag, stays while the button is held, waits a moment, then eases back. */
import { clamp, damp } from '../core/math';
import type { Wish } from './Wish';

/** Seconds without dragging before the view starts to come back: on the move, and standing still. */
const WAIT = { driving: 1.2, parked: 5 };
/** Half-life of the return, seconds. */
const RETURN = 0.35;

export class MouseLook {
  /** Radians, added to the view's own direction. Positive yaw looks left, positive pitch down. */
  yaw = 0;
  pitch = 0;
  private idle = 0;

  constructor(private readonly maxYaw: number, private readonly minPitch: number, private readonly maxPitch: number) {}

  update(dt: number, wish: Wish, speed: number): void {
    if (wish.left || wish.down) {
      this.idle = 0;
      this.yaw = clamp(this.yaw + wish.left, -this.maxYaw, this.maxYaw);
      this.pitch = clamp(this.pitch + wish.down, this.minPitch, this.maxPitch);
      return;
    }
    this.idle = wish.held ? 0 : this.idle + dt;
    if (this.idle < (Math.abs(speed) > 1.5 ? WAIT.driving : WAIT.parked)) return;
    const back = 1 - damp(RETURN, dt);
    this.yaw *= back;
    this.pitch *= back;
  }

  reset(): void {
    this.yaw = this.pitch = 0;
  }
}
