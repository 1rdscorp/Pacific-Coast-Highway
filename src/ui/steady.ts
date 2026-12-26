/** Keeps the instruments calm: numbers and lights do not flicker, and a flash that is too short to see is made longer. */

/** How far past the halfway point between two whole numbers a reading must go before the other one is shown. */
const SLACK = 0.1;

/** The whole number to show for `value` while `shown` is on display. */
export const steady = (value: number, shown: number): number => (Math.abs(value - shown) > 0.5 + SLACK ? Math.round(value) : shown);

/** A light that comes on when `value` reaches one level and stays on until it falls below a lower one. */
export const latch = (value: number, lit: boolean, level: { on: number; off: number }): boolean =>
  value >= (lit ? level.off : level.on);

/** A light that stays on for a while after its cause has gone. */
export class Afterglow {
  private left = 0;

  constructor(private readonly seconds: number) {}

  /** Call at every frame. Returns whether it is lit. */
  update(on: boolean, dt: number): boolean {
    this.left = on ? this.seconds : this.left - dt;
    return on || this.left > 0;
  }
}

/** A light that waits: it comes on when its cause has been there for so many seconds without a break, and goes out when that has been gone for so many. */
export class SlowLight {
  lit = false;
  private waited = 0;

  constructor(private readonly seconds: { on: number; off: number }) {}

  /** Call at every frame. With `atOnce` it does not wait, because everything is different all of a sudden. Returns whether it is lit. */
  update(on: boolean, dt: number, atOnce = false): boolean {
    this.waited = on === this.lit ? 0 : this.waited + dt;
    if (atOnce || this.waited >= (on ? this.seconds.on : this.seconds.off)) this.lit = on;
    return this.lit;
  }
}
