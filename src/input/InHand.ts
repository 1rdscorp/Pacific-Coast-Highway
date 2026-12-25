/**
 * Keys, gamepads and steering wheels may all be there at once. This decides which of them has hold of something, of the steering or of the
 * pedals: the one that was really moved last. A key has it for as long as it is down. Anything else has to move further than it trembles, from
 * where it was put down, so a wheel that merely lies there somewhat turned does not fight with the keys.
 */

/** What the player has in hand. */
export type Using = 'keys' | 'pad' | 'wheel';

/** Where a thing is, such as [throttle, brake], and how far it has to go for a movement. */
export interface Place { readonly at: readonly number[]; readonly step: number }
export type Places = ReadonlyMap<Using, Place>;

const apart = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0))));

export class InHand {
  holder: Using = 'keys';
  /** Where each of them was when it was last in use. */
  private readonly rests = new Map<Using, readonly number[]>();
  private readonly quiet = new Map<Using, number>();

  /** Once per frame. `key` is true while a key for this is down. */
  update(dt: number, key: boolean, places: Places): void {
    for (const kind of this.rests.keys()) if (!places.has(kind)) this.forget(kind);
    let taken: Using | null = null;
    for (const [kind, { at, step }] of places) {
      const rest = this.rests.get(kind);
      const moved = !!rest && apart(at, rest) > step;
      this.quiet.set(kind, moved ? 0 : (this.quiet.get(kind) ?? Infinity) + dt);
      if (moved || !rest) this.rests.set(kind, at);
      if (moved && !key) taken = kind;
    }
    if (key) this.holder = 'keys';
    else if (taken) this.holder = taken;
  }

  /** Something of this kind has just been plugged in. However it is held, that is no movement. */
  begin(kind: Using): void {
    this.rests.delete(kind);
  }

  /** Seconds since it was last moved. Infinity: never. */
  still(kind: Using): number {
    return this.quiet.get(kind) ?? Infinity;
  }

  private forget(kind: Using): void {
    this.rests.delete(kind);
    this.quiet.delete(kind);
    if (this.holder === kind) this.holder = 'keys';
  }
}
