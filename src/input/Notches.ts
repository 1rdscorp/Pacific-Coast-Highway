/**
 * Counts how far the wheel of the mouse was turned, in notches. Browsers tell very different things for that: a mouse on Windows or Linux sends 100
 * pixels or so for every notch, or 3 lines in Firefox. On a Mac a slow notch is only 4 pixels, and a quick one many more. And two fingers on a
 * touchpad send a few pixels many times a second, also for a while after they have been lifted. So the distance counts, not the number of events.
 */

/** Pixels, lines and pages that make a notch, in the order of WheelEvent.deltaMode. */
const NOTCH = [100, 3, 1] as const;
/** Two fingers that pinch move much less than two that swipe: every pixel counts so many times. Browsers tell of them as if Ctrl was held. */
const PINCH = 8;
/** An event that comes after so many milliseconds without one, and is not tiny, is a notch of a slow wheel. It counts at least so much. */
const ALONE = { after: 120, tiny: 0.03, least: 0.5 };

export class Notches {
  private last = -Infinity;

  /**
   * Notches towards the player, or away from him if it is less than 0. No event counts more than one. The mode has to be read before the distance:
   * Firefox gives lines only to pages that ask.
   */
  count({ deltaMode, deltaX, deltaY, ctrlKey, shiftKey, timeStamp }: WheelEvent): number {
    const alone = timeStamp - this.last > ALONE.after;
    this.last = timeStamp;
    const turned = (deltaY || (shiftKey ? deltaX : 0)) / (NOTCH[deltaMode] ?? NOTCH[0]); // with Shift held many browsers scroll sideways
    const far = Math.min(1, Math.abs(turned) * (ctrlKey ? PINCH : 1));
    return Math.sign(turned) * (alone && far > ALONE.tiny ? Math.max(ALONE.least, far) : far);
  }
}
