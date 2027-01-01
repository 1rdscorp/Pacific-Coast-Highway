/** The best time on every trail with each vehicle, seconds. They are kept apart from the scores (Records.ts), so that neither can spoil the other. */
import { recall, remember } from '../core/remember';

/** Nobody is on a trail for longer than a day, seconds. */
const MOST = 86400;

export class Times {
  private readonly best = new Map<string, number>();

  constructor() {
    try {
      // anything can stand there
      const kept: unknown = JSON.parse(recall('trails') ?? '{}');
      if (kept && typeof kept === 'object') for (const [what, time] of Object.entries(kept)) if (typeof time === 'number' && time > 0 && time < MOST) this.best.set(what, time);
    } catch { /* it cannot be read */ }
  }

  of(what: string): number | null {
    return this.best.get(what) ?? null;
  }

  /** Tells whether this is the best so far. */
  add(what: string, seconds: number): boolean {
    if (seconds >= (this.of(what) ?? MOST)) return false;
    this.best.set(what, Math.round(seconds * 10) / 10);
    remember('trails', JSON.stringify(Object.fromEntries(this.best)));
    return true;
  }
}
