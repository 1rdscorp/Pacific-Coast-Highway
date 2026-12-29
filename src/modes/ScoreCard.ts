/** A hundred points to begin with, and what they have been lost for. */
import { STARS } from '../config/modes';
import type { Line } from './types';

interface Entry { lost: number; times: number; most: number; says: (entry: { times: number; lost: number }) => string }

export class ScoreCard {
  private readonly entries = new Map<string, Entry>();

  /** `what` can cost points, no more than `most` in all. `says` tells in the end what happened. */
  constructor(rules: Record<string, { most?: number; says: Entry['says'] }>) {
    for (const [what, { most = 100, says }] of Object.entries(rules)) this.entries.set(what, { lost: 0, times: 0, most, says });
  }

  /** `times`: how often that has happened now, or how many seconds more it has gone on. */
  lose(what: string, points: number, times = 1): void {
    const entry = this.entries.get(what)!;
    entry.lost = Math.min(entry.most, entry.lost + Math.max(0, points));
    entry.times += times;
  }

  lost(what: string): number {
    return this.entries.get(what)!.lost;
  }

  /** Whole points: whoever has lost half a point has lost one. */
  get score(): number {
    let sum = 0;
    for (const { lost } of this.entries.values()) sum += whole(lost);
    return Math.max(0, 100 - sum);
  }

  get lines(): Line[] {
    return [...this.entries].map(([what, e]) => ({ what, says: e.says(e), lost: whole(e.lost) }));
  }
}

const whole = (points: number): number => Math.max(0, Math.ceil(points - 1e-6));

export const starsFor = (score: number, passed: boolean): number => (!passed ? 0 : score >= STARS.three ? 3 : score >= STARS.two ? 2 : 1);
