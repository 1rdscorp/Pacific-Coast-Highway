/** The best score of every job and lesson, kept in the browser. */
import { recall, remember } from '../core/remember';

export class Records {
  private readonly best = new Map<string, number>();

  constructor() {
    try {
      // anything can stand there
      const kept: unknown = JSON.parse(recall('records') ?? '{}');
      if (kept && typeof kept === 'object') for (const [what, score] of Object.entries(kept)) if (typeof score === 'number' && score >= 0 && score <= 100) this.best.set(what, Math.round(score));
    } catch { /* it is no longer to be read */ }
  }

  of(what: string): number | null {
    return this.best.get(what) ?? null;
  }

  /** Tells whether this is the best so far. */
  add(what: string, score: number): boolean {
    if (score <= (this.of(what) ?? 0)) return false;
    this.best.set(what, score);
    remember('records', JSON.stringify(Object.fromEntries(this.best)));
    return true;
  }
}
