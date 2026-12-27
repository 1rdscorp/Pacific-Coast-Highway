/**
 * Files that nobody waits for, one after the other. One that is lost on the way goes to the end of the line, so that a single file that never comes does not keep the others away. When all that are left have been
 * lost in a row, it is probably the connection, and there is a pause before the next attempt.
 */
import { LostDownload } from './files';

/** Milliseconds. */
const PAUSE = 15_000;

export class WaitingLine<T> {
  /** So many have been lost since the last one has come. */
  private lost = 0;
  private from = 0;

  /** The first one of `waiting` is asked for first. */
  constructor(private readonly waiting: T[]) {}

  /** Nobody is left: all have come that ever will. */
  get empty(): boolean {
    return !this.waiting.length;
  }

  has(one: T): boolean {
    return this.waiting.includes(one);
  }

  /** Whose turn it is. During a pause it is nobody's. */
  get next(): T | null {
    return this.waiting.length && performance.now() >= this.from ? this.waiting[0]! : null;
  }

  /** The first one has come. */
  came(): void {
    this.waiting.shift();
    this.lost = 0;
  }

  /** The first one has not come, for this reason. Tells whether it has its turn again: a file that is missing or broken will not get better. */
  failed(why: unknown): boolean {
    const one = this.waiting.shift()!;
    if (!(why instanceof LostDownload)) return false;
    this.waiting.push(one);
    if (++this.lost >= this.waiting.length) {
      this.lost = 0;
      this.from = performance.now() + PAUSE;
    }
    return true;
  }

  /** There is a pause, because nothing has come any more. */
  get rests(): boolean {
    return performance.now() < this.from;
  }
}
