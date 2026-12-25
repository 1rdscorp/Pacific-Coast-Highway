/**
 * A number that goes wherever it is sent without a jerk, as if on a spring that never swings past its place. It takes the same way
 * at any frame rate.
 */
export class Spring {
  value = 0;
  private speed = 0;

  /** Moves on by `dt` seconds. A bigger `prompt` (1/s) gets there sooner: most of the way takes about 3 / prompt seconds. */
  to(wanted: number, prompt: number, dt: number, jump: boolean): number {
    const off = this.value - wanted;
    const left = jump ? 0 : Math.exp(-prompt * dt);
    const gain = (this.speed + prompt * off) * dt;
    this.value = wanted + (off + gain) * left;
    this.speed = (this.speed - prompt * gain) * left;
    return this.value;
  }
}
