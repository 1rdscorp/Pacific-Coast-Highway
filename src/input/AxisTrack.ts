/**
 * Follows one axis of a device while the assistant asks for one thing after the other: where it lay, how far it has been, and whether it is still
 * now. Until a device is first moved it may say anything, mostly 0. So whatever an axis did before its first real reading is forgotten.
 */
import { damp } from '../core/math';
import { isIdlePad } from './parts';
import { Stay } from './Stay';

/** An axis is still while it stays this near to one place. Cheap sensors tremble by a few percent of their way. */
const CALM = 0.05;
/** Everything has been let go when it stays this near to one place on average: on most wheels that is a few degrees. */
const RESTS = 0.02;
/** A leap this long from one frame to the next is no human movement, but the first real reading. */
const LEAP = 0.6;
/** It has turned back when it comes back this far. */
const TURNS = 0.25;
/** Let go, a pedal comes back to where it was before, up to this share of the way it has been pressed. */
const BACK = 0.3;
/** It has left the place where it lay when it is this far from it: a quarter turn of a wheel that turns five times round. */
export const LEAST_TURN = 0.05;
/**
 * A turned wheel is held when it stays this near to one place on average, as a share of how far it is turned, but at least `least`. Somebody who turns
 * it slowly, or one that turns far, moves so little from one moment to the next that `CALM` would take it for still.
 */
const HELD = { share: 0.08, least: 0.004 };
/** The average follows what the sensor says with this half-life, seconds. */
const SMOOTH = 0.05;

export class AxisTrack {
  /** Where it lay when everything had been let go. */
  lay = 0;
  /** The longest that it was ever still, seconds. */
  longest = 0;
  private readonly stays = new Stay();
  private readonly rested = new Stay();
  private readonly holds = new Stay();
  /** Where it is on average. */
  private near = 0;
  private awake = false;
  /** It has only ever read -1, 0 and 1, as direction pads do that are two axes. */
  private stepped = true;
  /** It is a direction pad: it has been let go, and says so in a way that no wheel and no pedal does. */
  isPad = false;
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
    this.lies();
    this.begin();
  }

  /** Everything has been let go: this is where it lies. */
  lies(): void {
    this.lay = this.near = this.value;
    this.holds.begin(this.value);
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
    this.stepped &&= Number.isInteger(value);
    this.isPad ||= isIdlePad(value) || (this.stepped && before !== 0 && value === 0);
    if (!this.awake && value !== before) {
      if (before === 0 || Math.abs(value - before) > LEAP) {
        this.lies();
        this.begin();
      }
      this.awake = true;
    }
    this.near += (value - this.near) * damp(SMOOTH, dt);
    this.stays.update(dt, value, CALM);
    this.longest = Math.max(this.longest, this.still);
    this.rested.update(dt, this.near, RESTS);
    const out = Math.abs(this.off);
    if (out < LEAST_TURN) this.holds.begin(this.near);
    else this.holds.update(dt, this.near, Math.max(HELD.least, HELD.share * out));
    this.low = Math.min(this.low, value);
    this.high = Math.max(this.high, value);
    if (this.way === 0) this.way = Math.abs(value - this.from) > TURNS ? Math.sign(value - this.from) : 0;
    const far = this.way > 0 ? this.high : this.low;
    if (this.way === 0 || (far - value) * this.way < TURNS) return;
    this.turned = far;
    this.way = -this.way;
    this.low = this.high = value; // the way back is measured from here
  }

  /** Seconds for which it has been still, for which it has been let go, and for which it has been held away from where it lay. */
  get still(): number {
    return this.stays.seconds;
  }

  get rests(): number {
    return this.rested.seconds;
  }

  get held(): number {
    return this.holds.seconds;
  }

  /** How far it is from where it lay, to the plus or the minus. */
  get off(): number {
    return this.near - this.lay;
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
