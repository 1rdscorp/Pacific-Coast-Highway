/**
 * Looking around with the stick or the keys: the view turns as far as the stick is pushed, and comes back when it is let go. The camera
 * says how far that is at most.
 */
import { Spring } from './Spring';
import type { Wish } from './Wish';

/** How promptly the view follows, 1/s, see Spring.ts: most of the way takes a quarter of a second. */
const PROMPT = 13;

export class Glance {
  private readonly aside = new Spring();
  private readonly up = new Spring();

  update(dt: number, wish: Wish, jump: boolean): void {
    this.aside.to(wish.x, PROMPT * wish.quick, dt, jump);
    this.up.to(wish.y, PROMPT * wish.quick, dt, jump);
  }

  /** How far the view is turned, radians to the left. `left` and `right` are the most that it turns to either side. */
  yaw(left: number, right = left): number {
    return -this.aside.value * (this.aside.value > 0 ? right : left);
  }

  /** The same downwards. */
  pitch(down: number, up: number): number {
    return -this.up.value * (this.up.value > 0 ? up : down);
  }

  /** How far it is on its way to one side or the other, 0 to 1. */
  get share(): number {
    return Math.abs(this.aside.value);
  }
}
