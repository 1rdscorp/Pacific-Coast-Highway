/**
 * Follows one axis of a device while the assistant asks for one thing after the other: where it lay, how far it has been, and whether it is still
 * now. Until a device is first moved it may say anything, mostly 0. So whatever an axis did before its first real reading is forgotten.
 */

/** An axis is still while it stays this near to one place. Cheap sensors tremble by a few percent of their way. */
const CALM = 0.05;
/** A leap this long from one frame to the next is no human movement, but the first real reading. */
const LEAP = 0.6;
/** It has turned back when it comes back this far. */
const TURNS = 0.25;
/** Let go, a pedal comes back to where it was before, up to this share of the way it has been pressed. */
const BACK = 0.3;

export class AxisTrack {
  /** Where it lay when everything had been let go. */
  lay = 0;
  /** Seconds for which it has been still, and the longest that it ever was. */
  still = 0;
  longest = 0;
  private around = 0;
  private awake = false;
  /** Where it was when this step began, and whether that was a real reading. */
  private from = 0;
  private sure = false;
  private low = 0;
  private high = 0;
  /** Which way it goes, and the place where it has turned back last, if it has. */
  private way = 0;
  private turned: number | null = null;

  /** `device` is its place in the browser's list, and `id` what sits there: some wheels come back as another one when their maker's software starts. */
  constructor(readonly device: number, readonly id: string, readonly axis: number, public value: number) {
    this.rests();
    this.begin();
  }

  /** Everything has been let go: this is where it lies. */
  rests(): void {
    this.lay = this.value;
  }

  /** The player is asked for something else. */
  begin(): void {
    this.from = this.low = this.high = this.value;
    this.sure = this.awake;
    this.way = 0;
    this.turned = null;
  }

  update(dt: number, value: number): void {
    const before = this.value;
    this.value = value;
    if (!this.awake && value !== before) {
      if (before === 0 || Math.abs(value - before) > LEAP) {
        this.rests();
        this.begin();
      }
      this.awake = true;
    }
    if (Math.abs(value - this.around) > CALM) {
      this.around = value;
      this.still = 0;
    } else this.still += dt;
    this.longest = Math.max(this.longest, this.still);
    this.low = Math.min(this.low, value);
    this.high = Math.max(this.high, value);
    if (this.way === 0) this.way = Math.abs(value - this.from) > TURNS ? Math.sign(value - this.from) : 0;
    const far = this.way > 0 ? this.high : this.low;
    if (this.way === 0 || (far - value) * this.way < TURNS) return;
    this.turned = far;
    this.way = -this.way;
    this.low = this.high = value; // the way back is measured from here
  }

  /** How far it is from where it lay, to the plus or the minus. */
  get off(): number {
    return this.value - this.lay;
  }

  /** How far it has moved since the step began. */
  get moved(): number {
    return Math.abs(this.value - this.from);
  }

  /** It has been pressed and let go again: where it rests, and the furthest it has been. */
  get pressed(): { rest: number; full: number } | null {
    const { turned, value, from } = this;
    if (turned === null || (this.sure && Math.abs(value - from) > BACK * Math.abs(turned - from))) return null;
    return { rest: value, full: turned };
  }
}
