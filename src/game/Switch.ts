/**
 * Something that is on the screen by itself where it helps, and that the player can switch on or off everywhere with a key: the instruments, and
 * the mirrors of the truck.
 */
export class Switch {
  /** What the player has asked for, or null to leave it to the game. */
  protected wish: boolean | null = null;

  /** `useful` is what the game would do by itself, as of the last update. */
  constructor(protected useful: boolean) {}

  protected get on(): boolean {
    return this.wish ?? this.useful;
  }

  /** The player wants the opposite of what there is now. If that is what the game would do anyway, it decides again. */
  press(): boolean {
    const now = !this.on;
    this.wish = now === this.useful ? null : now;
    return now;
  }

  /** From now on the game decides again. */
  forget(): void {
    this.wish = null;
  }
}
