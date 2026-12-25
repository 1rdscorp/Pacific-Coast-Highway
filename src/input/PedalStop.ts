/**
 * Finds out how far a gas pedal goes, from how it is used. Some lie on their stop well before the end of what they can tell: the one Logitech G920
 * whose readings somebody has published stops at 70 to 75% of it, and would never give full throttle.
 *
 * Nothing says that a pedal can go no further. But one that hits its stop gives itself away: it comes at full speed, stands still from one moment
 * to the next, and does so at the same place every time. A foot that stops by itself slows down first. So only presses like that count, only a few
 * alike, and only as long as the pedal has never been any further. If it ever goes further, that is the end at once.
 *
 * Somebody who has shown to the game how far the pedal goes may have pressed it only a little. So that end moves on as well when the pedal stands beyond
 * it. There one moment is not enough, because some old pedals crackle.
 *
 * This is not for brakes. They get harder and harder and have no stop, and a mistake would lock the wheels. How far a brake pedal goes, the player shows
 * to the game step by step: WheelSetup.ts.
 */

/** It has to come at this speed, in ways per second, and then stay within this share of its way for so many seconds. */
const HIT = { speed: 2.5, still: 0.015, seconds: 0.12 };
/** So many times, and never further apart than this: a stop gives way a little. */
const SURE = { times: 3, apart: 0.06 };
/** No pedal has its stop before the first of these, and one behind the second is as good as the end. */
const LIKELY = [0.6, 0.93] as const;
/** It has been let go below this. Only then the end is changed, so that nothing jumps under the foot. */
const LET_GO = 0.15;

export class PedalStop {
  /** What counts as all the way down, as a share of what the pedal can tell, or of what the player has shown. */
  end = 1;
  private furthest = 0;
  private before = 0;
  /** Where it stands or has just come by, whether it came there at full speed, and for how many seconds it has been there. */
  private place = 0;
  private fast = false;
  private stood = 0;
  /** Where it was stopped at full speed the last few times. */
  private hits: number[] = [];

  /** Once per frame, with how far it is down, as such a share. */
  update(dt: number, way: number): void {
    if (Math.abs(way - this.place) > HIT.still) {
      this.fast = way - this.before > HIT.speed * dt;
      this.place = way;
      this.stood = 0;
    } else {
      const stood = this.stood;
      this.stood += dt;
      if (this.fast && stood < HIT.seconds && this.stood >= HIT.seconds) this.hits = [...this.hits, way].slice(-SURE.times);
    }
    this.before = way;
    this.furthest = Math.max(this.furthest, way);
    if (this.end < 1 || (way > 1 && this.stood >= HIT.seconds)) this.end = Math.max(this.end, way);
    else if (way < LET_GO && this.isSure()) this.end = this.furthest;
  }

  private isSure(): boolean {
    const [least, most] = [Math.min(...this.hits), Math.max(...this.hits)];
    return this.hits.length === SURE.times && least > LIKELY[0] && this.furthest < LIKELY[1] && most - least < SURE.apart && this.furthest - most < HIT.still;
  }
}
