/**
 * Browsers allow no sound before the player has pressed a key or clicked, and some of them do not count the buttons of a gamepad. Whoever has nothing else in hand
 * would drive in silence and never know why. They are told what helps, once per visit.
 */

/** So long there has to be something that one cannot hear, seconds. A browser that does allow the sound needs a moment to start it. */
const SILENT = 3;

export class Silence {
  private seconds = 0;
  private said = false;

  /** Once per frame. `heldBack`: somebody drives, and the browser waits for a key or a click before they hear anything. Gives back what to say, if there is anything. */
  update(dt: number, heldBack: boolean): string | null {
    this.seconds = heldBack ? this.seconds + dt : 0;
    if (this.said || this.seconds < SILENT) return null;
    this.said = true;
    return 'Press a key on the keyboard, or click once, to turn on the sound';
  }
}
