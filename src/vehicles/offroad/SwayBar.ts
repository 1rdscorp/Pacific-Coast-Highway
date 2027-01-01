/**
 * The sway bar of a front axle that can be let go. Connected, it holds both wheels together and the body upright in bends. Let go, the axle can follow the rocks, one wheel high up and the other far
 * down.
 *
 * It opens by itself in the low range while the vehicle is slow. To close again, its two halves have to face each other: that is when both wheels are about level.
 */
import { PHYSICS } from '../../config/physics';
import { clamp } from '../../core/math';
import type { Wheel } from '../parts/Wheel';
import type { OffroadDash } from '../Vehicle';

const { opens, closes, level, seconds } = PHYSICS.offroad.swayBar;

export class SwayBar {
  /** How much of it is connected, 0 to 1. */
  private share = 1;
  private open = false;

  /** `front`: the left and the right wheel of its axle. `gives`: what it adds between them while it is connected, N/m. */
  constructor(private readonly gives: number, private readonly front: readonly [Wheel, Wheel], private readonly dash: Pick<OffroadDash, 'swayBar'>) {}

  /** Connected at once. */
  close(): void {
    this.open = false;
    this.share = 1;
    this.show();
  }

  /** Once per tick. */
  tick(dt: number, low: boolean, speed: number): void {
    const v = Math.abs(speed);
    const [left, right] = this.front;
    if (low && v < opens) this.open = true;
    else if (this.open && (!low || v > closes) && Math.abs(left.lift - right.lift) < level) this.open = false;
    this.share = clamp(this.share + (this.open ? -dt : dt) / seconds, 0, 1);
    this.show();
  }

  private show(): void {
    for (const w of this.front) w.bar = w.spec.antiRollBar - this.gives * (1 - this.share);
    this.dash.swayBar = !this.open;
  }
}
