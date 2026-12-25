/**
 * Leaving the menu. A vehicle that was just chosen may still be on its way, and nobody wants to drive off in the old one. So this
 * remembers what the player asked for, and does it as soon as the vehicle is there.
 */
export class Departure<T> {
  private coming: Promise<T> | null = null;
  private wish: (() => void) | null = null;

  /**
   * Something has to arrive first. When several are asked for in a row, only the last one counts. `arrived` is told what is there
   * now and returns false if that is not good enough to leave with.
   */
  expect(coming: Promise<T>, arrived: (what: T) => boolean): void {
    this.coming = coming;
    void coming.then((what) => {
      if (this.coming !== coming) return;
      const { wish } = this;
      this.coming = this.wish = null;
      if (arrived(what)) wish?.();
    });
  }

  /** Leaves now, or later if something is still on its way. Returns whether it was now. */
  go(wish: () => void): boolean {
    if (this.coming) this.wish = wish;
    else wish();
    return !this.wish;
  }

  /** The player has turned to something else. */
  stay(): void {
    this.wish = null;
  }
}
