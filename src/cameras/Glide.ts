/** A movement that sets off and stops softly: for a view that a stick or a key turns at a speed. It gets equally far at any frame rate. */

/** Half-life of setting off and stopping, seconds. */
const SOFT = 0.05;

export class Glide {
  private speed = 0;

  /** Moves on by `dt` seconds towards the speed that is wanted. Returns how far it got. */
  move(wanted: number, dt: number): number {
    const left = Math.pow(0.5, dt / SOFT);
    const off = this.speed - wanted;
    this.speed = wanted + off * left;
    return wanted * dt + off * (1 - left) * (SOFT / Math.LN2);
  }

  stop(): void {
    this.speed = 0;
  }
}
